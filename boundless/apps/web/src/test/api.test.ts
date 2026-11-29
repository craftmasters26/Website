import { describe, expect, it } from 'vitest';
import * as h from '@/lib/api/handlers';
import { SESSION_LIMITS } from '@/lib/auth/session';
import { ChangeRequestInputSchema } from '@boundless/shared';
import { ADMIN, G1, G2, MANAGE_GUILD, SITE, U1, adminAccess, cfgPatch, get, harness, manager, ownerAccess, post, signIn } from './helpers';

const json = async (r: Response) => (await r.json()) as Record<string, any>;
const NOT_MINE = G2;

describe('IDOR: a user cannot read or change a server they do not manage', () => {
  it('needs a session', async () => {
    const x = harness();
    expect((await h.guildsList(x.deps, get('/api/guilds'))).status).toBe(401);
    expect((await h.guildConfig(x.deps, get(`/api/guilds/${G1}/config`), G1)).status).toBe(401);
  });
  it('answers 404, and never asks the bot, for a server missing from the person\'s own list', async () => {
    const x = harness();
    const s = await signIn(x, [manager(G1)]);
    const r = await h.guildConfig(x.deps, get(`/api/guilds/${NOT_MINE}/config`, s.cookie), NOT_MINE);
    expect(r.status).toBe(404);
    expect(x.bot.calls).toHaveLength(0);
  });
  it('answers 404 when the person is in the server but lacks Manage Server', async () => {
    const x = harness();
    const s = await signIn(x, [{ id: G1, name: 'S', icon: null, owner: false, permissions: (1n << 13n).toString() }]);
    expect((await h.guildConfig(x.deps, get(`/api/guilds/${G1}/config`, s.cookie), G1)).status).toBe(404);
    expect(x.bot.calls).toHaveLength(0);
  });
  it('answers 404 when the bot says the live permission is gone', async () => {
    const x = harness();
    x.bot.accessFor = () => ({ ok: true, data: { ...adminAccess, canManage: false } });
    const s = await signIn(x, [manager(G1)]);
    expect((await h.guildConfig(x.deps, get(`/api/guilds/${G1}/config`, s.cookie), G1)).status).toBe(404);
  });
  it('gives the same answer for "not yours" and "does not exist"', async () => {
    const x = harness();
    const s = await signIn(x, [manager(G1)]);
    const a = await h.guildConfig(x.deps, get('/api/x', s.cookie), NOT_MINE);
    const b = await h.guildConfig(x.deps, get('/api/x', s.cookie), 'not-an-id');
    expect(await json(a)).toEqual(await json(b));
  });
  it('shows 503, not 404, when the bot cannot be reached', async () => {
    const x = harness();
    x.bot.unavailable = true;
    const s = await signIn(x, [manager(G1)]);
    expect((await h.guildConfig(x.deps, get('/x', s.cookie), G1)).status).toBe(503);
  });
  it('lets a manager read, and every read route is covered by the same gate', async () => {
    const x = harness();
    const s = await signIn(x, [manager(G1)]);
    expect((await h.guildConfig(x.deps, get('/x', s.cookie), G1)).status).toBe(200);
    for (const name of ['logs', 'sanctions', 'backups', 'tickets', 'usage', 'leaderboard']) {
      expect((await h.guildResource(x.deps, get('/x', s.cookie), NOT_MINE, name)).status).toBe(404);
      expect((await h.guildResource(x.deps, get('/x', s.cookie), G1, name)).status).toBe(200);
    }
    expect((await h.requestList(x.deps, get('/x', s.cookie), NOT_MINE)).status).toBe(404);
    expect((await h.requestGet(x.deps, get('/x', s.cookie), NOT_MINE, 'req_1')).status).toBe(404);
  });
});

describe('CSRF and write protection', () => {
  const body = cfgPatch('leaderboard', { isPublic: true });
  it('refuses a write with no token, a wrong token, no Origin or a foreign Origin', async () => {
    const x = harness();
    const s = await signIn(x, [manager(G1)]);
    const path = `/api/guilds/${G1}/requests`;
    expect(await json(await h.requestCreate(x.deps, post(path, body, { cookie: s.cookie }), G1))).toEqual({ error: 'csrf' });
    expect((await h.requestCreate(x.deps, post(path, body, { cookie: s.cookie, csrf: 'wrong' }), G1)).status).toBe(403);
    expect(await json(await h.requestCreate(x.deps, post(path, body, { cookie: s.cookie, csrf: s.csrf, origin: null }), G1))).toEqual({ error: 'origin' });
    expect(await json(await h.requestCreate(x.deps, post(path, body, { cookie: s.cookie, csrf: s.csrf, origin: 'https://evil.test' }), G1))).toEqual({ error: 'origin' });
    expect(x.bot.created).toHaveLength(0);
  });
  it("one session's token does not work for another session", async () => {
    const x = harness();
    const a = await signIn(x, [manager(G1)]);
    const b = await signIn(x, [manager(G1)]);
    expect((await h.requestCreate(x.deps, post(`/api/guilds/${G1}/requests`, body, { cookie: a.cookie, csrf: b.csrf }), G1)).status).toBe(403);
  });
  it('accepts a correct write and takes the requester from the session, never from the body', async () => {
    const x = harness();
    const s = await signIn(x, [manager(G1)]);
    const r = await h.requestCreate(x.deps, post(`/api/guilds/${G1}/requests`, body, { cookie: s.cookie, csrf: s.csrf }), G1);
    expect(r.status).toBe(202);
    expect(x.bot.created[0]?.input.requesterId).toBe(U1);
    const smuggled = { ...body, requesterId: '999999999999999999' };
    expect((await h.requestCreate(x.deps, post(`/api/guilds/${G1}/requests`, smuggled, { cookie: s.cookie, csrf: s.csrf }), G1)).status).toBe(400);
  });
  it('rejects a wrong content type, an oversized body and bad JSON', async () => {
    const x = harness();
    const s = await signIn(x, [manager(G1)]);
    const p = `/api/guilds/${G1}/requests`;
    expect((await h.requestCreate(x.deps, post(p, body, { cookie: s.cookie, csrf: s.csrf, type: 'text/plain' }), G1)).status).toBe(415);
    expect((await h.requestCreate(x.deps, post(p, null, { cookie: s.cookie, csrf: s.csrf, raw: JSON.stringify({ a: 'x'.repeat(50_000) }) }), G1)).status).toBe(413);
    expect((await h.requestCreate(x.deps, post(p, null, { cookie: s.cookie, csrf: s.csrf, raw: '{nope' }), G1)).status).toBe(400);
  });
});

describe('who may change what', () => {
  it('stops a manager who is not owner or security role from changing a protected module', async () => {
    const x = harness();
    const s = await signIn(x, [manager(G1, 'S', ADMIN)]);
    const r = await h.requestCreate(x.deps, post(`/api/guilds/${G1}/requests`, { module: 'antinuke', payload: { kind: 'module.enabled', enabled: false } }, { cookie: s.cookie, csrf: s.csrf }), G1);
    expect(r.status).toBe(403);
    expect(await json(r)).toEqual({ error: 'protected_module' });
    expect(x.bot.created).toHaveLength(0);
  });
  it('lets the owner change it, and still hands the request to the bot to re-check', async () => {
    const x = harness();
    x.bot.accessFor = () => ({ ok: true, data: ownerAccess });
    const s = await signIn(x, [manager(G1, 'S', '0', true)]);
    const r = await h.requestCreate(x.deps, post(`/api/guilds/${G1}/requests`, { module: 'antinuke', payload: { kind: 'module.enabled', enabled: false } }, { cookie: s.cookie, csrf: s.csrf }), G1);
    expect(r.status).toBe(202);
    expect(ChangeRequestInputSchema.safeParse(x.bot.created[0]?.input).success).toBe(true);
  });
  it('keeps the trusted list and security roles owner-only', async () => {
    const x = harness();
    const s = await signIn(x, [manager(G1, 'S', ADMIN)]);
    const r = await h.requestCreate(x.deps, post(`/api/guilds/${G1}/requests`, { module: 'access', payload: { kind: 'trusted.add', userId: '555555555555555555' } }, { cookie: s.cookie, csrf: s.csrf }), G1);
    expect(await json(r)).toEqual({ error: 'owner_only' });
  });
  it('rejects unknown modules and a module that does not fit the kind of change', async () => {
    const x = harness();
    const s = await signIn(x, [manager(G1)]);
    const send = (b: unknown) => h.requestCreate(x.deps, post(`/api/guilds/${G1}/requests`, b, { cookie: s.cookie, csrf: s.csrf }), G1);
    expect((await send({ module: 'nosuchmodule', payload: { kind: 'module.enabled', enabled: true } })).status).toBe(400);
    expect((await send({ module: 'core', payload: { kind: 'module.enabled', enabled: true } })).status).toBe(400);
    expect((await send({ module: 'xp', payload: { kind: 'bogus' } })).status).toBe(400);
    expect(x.bot.created).toHaveLength(0);
  });
  it('does not forward a reserved vanity address, and forwards a clean lower-case one', async () => {
    const x = harness();
    const s = await signIn(x, [manager(G1)]);
    const send = (b: unknown) => h.requestCreate(x.deps, post(`/api/guilds/${G1}/requests`, b, { cookie: s.cookie, csrf: s.csrf }), G1);
    const bad = await send(cfgPatch('leaderboard', { vanitySlug: 'Admin' }));
    expect(bad.status).toBe(400);
    expect((await json(bad)).problem).toBe('reserved');
    expect(x.bot.created).toHaveLength(0);
    expect((await send(cfgPatch('leaderboard', { vanitySlug: 'Cool-Crew' }))).status).toBe(202);
    expect((x.bot.created[0]?.input.payload as { patch: Record<string, unknown> }).patch.vanitySlug).toBe('cool-crew');
  });
});

describe('read routes', () => {
  it('accepts only known query strings and sane limits', async () => {
    const x = harness();
    const s = await signIn(x, [manager(G1)]);
    const q = (p: string, name = 'logs') => h.guildResource(x.deps, get(`/api/guilds/${G1}/${name}${p}`, s.cookie), G1, name);
    expect((await q('?limit=50&module=antinuke')).status).toBe(200);
    expect((await q('?limit=500')).status).toBe(400);
    expect((await q('?evil=1')).status).toBe(400);
    expect((await q('?cursor=../../x')).status).toBe(400);
    expect((await q('', 'secrets')).status).toBe(404);
  });
  it('checks vanity availability: reserved words are refused before the bot is asked', async () => {
    const x = harness();
    x.bot.slugTaken.add('taken-one');
    const s = await signIn(x, [manager(G1)]);
    const check = async (slug: string) => json(await h.guildResource(x.deps, get(`/x?slug=${slug}`, s.cookie), G1, 'leaderboard'));
    expect(await check('dashboard')).toMatchObject({ available: false, problem: 'reserved' });
    expect(x.bot.calls.includes('slugAvailable')).toBe(false);
    expect(await check('taken-one')).toMatchObject({ available: false, problem: 'taken' });
    expect(await check('free-one')).toMatchObject({ available: true });
  });
  it('rejects a malformed request id', async () => {
    const x = harness();
    const s = await signIn(x, [manager(G1)]);
    expect((await h.requestGet(x.deps, get('/x', s.cookie), G1, '../etc')).status).toBe(404);
    expect((await h.requestGet(x.deps, get('/x', s.cookie), G1, 'req_1')).status).toBe(200);
  });
  it('lists only servers with the bot for management and the rest for invites', async () => {
    const x = harness();
    const s = await signIn(x, [manager(G1), manager(G2), { id: '444444444444444444', name: 'x', icon: null, owner: false, permissions: '0' }]);
    const r = await json(await h.guildsList(x.deps, get('/api/guilds', s.cookie)));
    expect(r.manageable.map((g: { id: string }) => g.id)).toEqual([G1]);
    expect(r.invitable.map((g: { id: string }) => g.id)).toEqual([G2]);
    expect(x.bot.installedAsked[0]).toEqual([G1, G2]);
  });
  it('limits reads per address', async () => {
    const x = harness();
    const s = await signIn(x, [manager(G1)]);
    let last = 200; let retry: string | null = null;
    for (let i = 0; i < 125; i += 1) { const r = await h.authSession(x.deps, get('/api/auth/session', s.cookie)); last = r.status; retry = r.headers.get('retry-after'); }
    expect(last).toBe(429);
    expect(Number(retry)).toBeGreaterThan(0);
  });
  it('never puts the Discord token or the bot secret in a session answer', async () => {
    const x = harness();
    const s = await signIn(x, [manager(G1)]);
    const text = await (await h.authSession(x.deps, get('/api/auth/session', s.cookie))).text();
    expect(text).not.toContain('tok_');
    expect(text).not.toContain('tokenEnc');
    expect(text).toContain(s.csrf);
  });
  it('replaces the cookie when the session id rotates', async () => {
    const x = harness();
    const s = await signIn(x, [manager(G1)]);
    x.clock.t += (SESSION_LIMITS.rotateSeconds + 1) * 1000;
    const r = await h.authSession(x.deps, get('/api/auth/session', s.cookie));
    const c = r.headers.get('set-cookie') ?? '';
    expect(c).toContain('__Host-bnd_session=');
    expect(c).toContain('HttpOnly');
    expect(c.includes(s.id)).toBe(false);
  });
});

const discord = (u: string): unknown => {
  if (u.endsWith('/oauth2/token')) return { access_token: 'tok_' + 'z'.repeat(20), expires_in: 604800, scope: 'identify guilds' };
  if (u.endsWith('/users/@me')) return { id: U1, username: 'tester', global_name: 'Tester', avatar: null };
  if (u.endsWith('/users/@me/guilds')) return [{ id: G1, name: 'Mine', icon: null, owner: true, permissions: '0' }];
  return undefined;
};

describe('sign-in flow', () => {
  const start = async (x: ReturnType<typeof harness>, returnTo = '/boundless/en/dashboard') => {
    const r = await h.authLogin(x.deps, get(`/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`));
    const url = new URL(r.headers.get('location') ?? 'http://x');
    const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
    return { r, url, cookie };
  };
  it('sends the person to Discord with state and PKCE, and sets a short-lived signed cookie', async () => {
    const x = harness();
    const { r, url } = await start(x);
    expect(r.status).toBe(302);
    expect(url.host).toBe('discord.com');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(r.headers.get('set-cookie')).toContain('Max-Age=600');
  });
  it('completes login, sets an HttpOnly Secure session and goes back to the page the person came from', async () => {
    const x = harness(discord);
    const { url, cookie } = await start(x);
    const cb = await h.authCallback(x.deps, get(`/api/auth/callback?code=abc&state=${url.searchParams.get('state')}`, cookie));
    expect(cb.status).toBe(302);
    expect(cb.headers.get('location')).toBe(`${SITE}/boundless/en/dashboard`);
    const all = cb.headers.getSetCookie().join('\n');
    expect(all).toContain('__Host-bnd_session=');
    expect(all).toContain('HttpOnly');
    expect(all).toContain('Secure');
  });
  it('refuses a wrong state, a missing cookie or a missing code, and creates no session', async () => {
    const x = harness(discord);
    const { url, cookie } = await start(x);
    for (const req of [get(`/api/auth/callback?code=abc&state=wrong`, cookie), get(`/api/auth/callback?code=abc&state=${url.searchParams.get('state')}`), get(`/api/auth/callback?state=${url.searchParams.get('state')}`, cookie)]) {
      const r = await h.authCallback(x.deps, req);
      expect(r.headers.get('location')).toBe(`${SITE}/boundless/dashboard?error=failed`);
      expect(r.headers.getSetCookie().some((c) => c.startsWith('__Host-bnd_session=') && !c.includes('Max-Age=0'))).toBe(false);
    }
    expect(x.fetched).toHaveLength(0);
  });
  it('treats Discord denial as a cancel and an unreachable Discord as a failure', async () => {
    const x = harness();
    const { cookie } = await start(x);
    expect((await h.authCallback(x.deps, get('/api/auth/callback?error=access_denied', cookie))).headers.get('location')).toBe(`${SITE}/boundless/dashboard?error=denied`);
    const { url, cookie: c2 } = await start(x);
    expect((await h.authCallback(x.deps, get(`/api/auth/callback?code=abc&state=${url.searchParams.get('state')}`, c2))).headers.get('location')).toBe(`${SITE}/boundless/dashboard?error=failed`);
  });
  it('never redirects off the site, whatever returnTo says', async () => {
    const x = harness(discord);
    const { url, cookie } = await start(x, '//evil.com/steal');
    const cb = await h.authCallback(x.deps, get(`/api/auth/callback?code=abc&state=${url.searchParams.get('state')}`, cookie));
    expect(cb.headers.get('location')).toBe(`${SITE}/boundless/dashboard`);
  });
  it('drops a session id from before login (fixation)', async () => {
    const x = harness(discord);
    const old = await signIn(x, [manager(G1)]);
    const { url, cookie } = await start(x);
    await h.authCallback(x.deps, get(`/api/auth/callback?code=abc&state=${url.searchParams.get('state')}`, `${cookie}; ${old.cookie}`));
    expect(await x.deps.sessions.resolve(old.id)).toBeNull();
  });
});

describe('logout', () => {
  it('ends this session only, and clears the cookie', async () => {
    const x = harness();
    const a = await signIn(x, [manager(G1)]);
    const b = await signIn(x, [manager(G1)]);
    const r = await h.authLogout(x.deps, post('/api/auth/logout', {}, { cookie: a.cookie, csrf: a.csrf }));
    expect(r.status).toBe(200);
    expect(r.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(await x.deps.sessions.resolve(a.id)).toBeNull();
    expect(await x.deps.sessions.resolve(b.id)).not.toBeNull();
  });
  it('logout everywhere ends every session of the user', async () => {
    const x = harness();
    const a = await signIn(x, [manager(G1)]);
    const b = await signIn(x, [manager(G1)]);
    await h.authLogoutAll(x.deps, post('/api/auth/logout-all', {}, { cookie: a.cookie, csrf: a.csrf }));
    expect(await x.deps.sessions.resolve(a.id)).toBeNull();
    expect(await x.deps.sessions.resolve(b.id)).toBeNull();
  });
  it('needs the CSRF token, so another site cannot log a person out', async () => {
    const x = harness();
    const a = await signIn(x, [manager(G1)]);
    expect((await h.authLogout(x.deps, post('/api/auth/logout', {}, { cookie: a.cookie }))).status).toBe(403);
    expect(await x.deps.sessions.resolve(a.id)).not.toBeNull();
  });
  it('is harmless without a session', async () => {
    const x = harness();
    expect((await h.authLogout(x.deps, post('/api/auth/logout', {}))).status).toBe(200);
  });
});

void MANAGE_GUILD;
