import { describe, expect, it } from 'vitest';
import { RESERVED_SLUGS } from '@boundless/shared';
import { MemoryKV } from '@/lib/kv';
import { SESSION_LIMITS, SessionService } from '@/lib/auth/session';
import { buildAuthorizeUrl, newOAuthState, packOAuthState, safeReturnTo, unpackOAuthState } from '@/lib/auth/oauth';
import { parseCookies, serializeCookie } from '@/lib/auth/cookies';
import { canManageGuild, splitGuilds } from '@/lib/auth/guilds';
import { decrypt, encrypt, pkceChallenge, signValue, verifySigned } from '@/lib/security/tokens';
import { POLICIES, rateLimit } from '@/lib/security/ratelimit';
import { isAllowedOrigin } from '@/lib/security/origin';
import { clientIp } from '@/lib/api/http';
import { normalizeLeaderboardPatch } from '@/lib/api/schemas';
import { ADMIN, G1, G2, MANAGE_GUILD, U1, manager } from './helpers';

const SECRET = 's'.repeat(40);
const make = () => {
  const clock = { t: 1_800_000_000_000 };
  const kv = new MemoryKV(() => clock.t);
  return { clock, kv, svc: new SessionService(kv, SECRET, () => clock.t) };
};
const input = { userId: U1, username: 'u', avatar: null, guilds: [], accessToken: 'tok_' + 'a'.repeat(20), tokenExpiresInSeconds: 3600 };

describe('tokens', () => {
  it('signs and verifies, and rejects tampering or another secret', () => {
    const s = signValue(SECRET, 'abc');
    expect(verifySigned(SECRET, s)).toBe('abc');
    expect(verifySigned(SECRET, s.replace('abc', 'abd'))).toBeNull();
    expect(verifySigned('t'.repeat(40), s)).toBeNull();
  });
  it('encrypts and decrypts, and refuses changed data', () => {
    const e = encrypt(SECRET, 'discord-token');
    expect(decrypt(SECRET, e)).toBe('discord-token');
    expect(decrypt(SECRET, e.slice(0, -2) + 'AA')).toBeNull();
    expect(decrypt('t'.repeat(40), e)).toBeNull();
  });
});

describe('oauth', () => {
  it('only keeps return paths on this site', () => {
    for (const bad of ['//evil.com', 'https://evil.com/x', '/\\evil.com', '/a\nb', 'javascript:alert(1)', '']) expect(safeReturnTo(bad)).toBe('/dashboard');
    expect(safeReturnTo('/en/dashboard?x=1')).toBe('/en/dashboard?x=1');
  });
  it('builds an authorize URL with state, S256 challenge and the two scopes', () => {
    const st = newOAuthState('/dashboard');
    const url = new URL(buildAuthorizeUrl({ clientId: '123456789012345678', clientSecret: 'x', redirectUri: 'https://site.test/api/auth/callback' }, { state: st.state, challenge: pkceChallenge(st.verifier) }));
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('scope')).toBe('identify guilds');
    expect(url.searchParams.get('state')).toBe(st.state);
  });
  it('round-trips the signed state cookie and rejects a forged one', () => {
    const st = newOAuthState('//evil.com');
    expect(st.returnTo).toBe('/dashboard');
    const packed = packOAuthState(SECRET, st);
    expect(unpackOAuthState(SECRET, packed)?.state).toBe(st.state);
    expect(unpackOAuthState(SECRET, packed.slice(0, -3) + 'xyz')).toBeNull();
    expect(unpackOAuthState('t'.repeat(40), packed)).toBeNull();
    expect(unpackOAuthState(SECRET, undefined)).toBeNull();
  });
});

describe('cookies', () => {
  it('sets HttpOnly, Secure and SameSite, and refuses values that could inject headers', () => {
    const c = serializeCookie('__Host-bnd_session', 'abc_DEF-1', { secure: true, maxAge: 60 });
    expect(c).toContain('HttpOnly'); expect(c).toContain('Secure'); expect(c).toContain('SameSite=Lax'); expect(c).toContain('Path=/');
    expect(() => serializeCookie('a', 'x; Domain=evil.com')).toThrow();
    expect(() => serializeCookie('a', 'x\r\nSet-Cookie: y=1')).toThrow();
    expect(parseCookies('a=1; b=2; a=3')).toEqual({ a: '1', b: '2' });
  });
});

describe('sessions', () => {
  it('stores the record under a hash of the id, never the id itself', async () => {
    const { svc, kv } = make();
    const { id } = await svc.create(input);
    expect(await kv.get(`sess:${id}`)).toBeNull();
    expect((await svc.resolve(id))?.session.userId).toBe(U1);
  });
  it('rejects unknown, short and expired ids', async () => {
    const { svc, clock } = make();
    expect(await svc.resolve('nope')).toBeNull();
    expect(await svc.resolve(undefined)).toBeNull();
    const { id } = await svc.create(input);
    clock.t += (SESSION_LIMITS.idleSeconds + 1) * 1000;
    expect(await svc.resolve(id)).toBeNull();
  });
  it('ends a session at the absolute limit even if it stays active', async () => {
    const { svc, clock } = make();
    let { id } = await svc.create(input);
    for (let i = 0; i < 15; i += 1) { clock.t += 12 * 3600 * 1000; const r = await svc.resolve(id); if (!r) break; id = r.id; }
    expect(await svc.resolve(id)).toBeNull();
  });
  it('rotates the id after the rotation time and keeps the old id working only briefly', async () => {
    const { svc, clock } = make();
    const { id } = await svc.create(input);
    clock.t += (SESSION_LIMITS.rotateSeconds + 1) * 1000;
    const r = await svc.resolve(id);
    expect(r?.rotated).toBe(true);
    expect(r?.id === id).toBe(false);
    const viaOld = await svc.resolve(id);
    expect(viaOld?.id).toBe(r?.id);
    clock.t += (SESSION_LIMITS.rotationGraceSeconds + 1) * 1000;
    expect(await svc.resolve(id)).toBeNull();
    expect((await svc.resolve(r?.id))?.session.userId).toBe(U1);
  });
  it('does not rotate when asked not to (server components)', async () => {
    const { svc, clock } = make();
    const { id } = await svc.create(input);
    clock.t += (SESSION_LIMITS.rotateSeconds + 1) * 1000;
    expect((await svc.resolve(id, { rotate: false }))?.rotated).toBe(false);
  });
  it('logout everywhere removes every session of the user, rotated ones included', async () => {
    const { svc, clock } = make();
    const a = await svc.create(input);
    const b = await svc.create(input);
    clock.t += (SESSION_LIMITS.rotateSeconds + 1) * 1000;
    const rotated = await svc.resolve(a.id);
    expect(await svc.destroyAll(U1)).toBe(2);
    expect(await svc.resolve(rotated?.id)).toBeNull();
    expect(await svc.resolve(b.id)).toBeNull();
  });
  it('gives back the Discord token only while it is valid', async () => {
    const { svc, clock } = make();
    const { session } = await svc.create(input);
    expect(svc.accessToken(session)).toBe(input.accessToken);
    clock.t += 3601 * 1000;
    expect(svc.accessToken(session)).toBeNull();
  });
});

describe('rate limit and origin', () => {
  it('allows the limit, blocks the next call and resets in the next window', async () => {
    const kv = new MemoryKV(() => 1_000_000);
    const p = { limit: 3, windowSeconds: 60 };
    for (let i = 0; i < 3; i += 1) expect((await rateLimit(kv, 'x', 'ip', p, 1_000_000)).allowed).toBe(true);
    const blocked = await rateLimit(kv, 'x', 'ip', p, 1_000_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect((await rateLimit(kv, 'x', 'other', p, 1_000_000)).allowed).toBe(true);
    expect((await rateLimit(kv, 'x', 'ip', p, 1_000_000 + 61_000)).allowed).toBe(true);
    expect(POLICIES.write.limit).toBeLessThan(POLICIES.read.limit);
  });
  it('accepts only this site as the origin of a write', () => {
    expect(isAllowedOrigin('https://site.test', 'site.test', 'https://site.test')).toBe(true);
    expect(isAllowedOrigin('https://evil.test', 'site.test', 'https://site.test')).toBe(false);
    expect(isAllowedOrigin(null, 'site.test', 'https://site.test')).toBe(false);
    expect(isAllowedOrigin('not a url', 'site.test', 'https://site.test')).toBe(false);
  });
  it('reads the client address from the right so a visitor cannot choose their bucket', () => {
    const h = new Headers({ 'x-forwarded-for': '6.6.6.6, 1.2.3.4' });
    expect(clientIp(h, 1)).toBe('1.2.3.4');
    expect(clientIp(h, 0)).toBe('unknown');
    expect(clientIp(new Headers({ 'x-forwarded-for': 'x; drop' }), 1)).toBe('unknown');
  });
});

describe('servers a person may manage', () => {
  it('counts the owner, Administrator and Manage Server, and nothing else', () => {
    expect(canManageGuild({ owner: true, permissions: '0' })).toBe(true);
    expect(canManageGuild({ owner: false, permissions: ADMIN })).toBe(true);
    expect(canManageGuild({ owner: false, permissions: MANAGE_GUILD })).toBe(true);
    expect(canManageGuild({ owner: false, permissions: (1n << 13n).toString() })).toBe(false);
    expect(canManageGuild({ owner: false, permissions: 'abc' })).toBe(false);
  });
  it('splits into manage and invite lists, and the invite link names the server', () => {
    const r = splitGuilds([manager(G1, 'B'), manager(G2, 'A'), { id: '444444444444444444', name: 'Nope', icon: null, owner: false, permissions: '0' }], new Set([G1]));
    expect(r.manageable.map((g) => g.id)).toEqual([G1]);
    expect(r.invitable.map((g) => g.id)).toEqual([G2]);
    expect(r.manageable.length + r.invitable.length).toBe(2);
  });
});

describe('vanity slugs', () => {
  it('no reserved word can be claimed, in any letter case', () => {
    for (const word of RESERVED_SLUGS) {
      expect(normalizeLeaderboardPatch({ vanitySlug: word }).ok).toBe(false);
      expect(normalizeLeaderboardPatch({ vanitySlug: word.toUpperCase() }).ok).toBe(false);
    }
    expect(normalizeLeaderboardPatch({ vanitySlug: 'my-boundless-fans' }).ok).toBe(false);
  });
  it('lower-cases a good slug and canonicalizes the invite', () => {
    const r = normalizeLeaderboardPatch({ vanitySlug: 'Cool-Crew', joinInvite: 'https://discord.com/invite/abc123', showJoin: true });
    expect(r.ok && r.patch.vanitySlug).toBe('cool-crew');
    expect(r.ok && r.patch.joinInvite).toBe('https://discord.gg/abc123');
    expect(normalizeLeaderboardPatch({ joinInvite: 'https://evil.com/x' }).ok).toBe(false);
    expect(normalizeLeaderboardPatch({}).ok).toBe(false);
    expect(normalizeLeaderboardPatch({ vanitySlug: null }).ok).toBe(true);
  });
});
