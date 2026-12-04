import { z } from 'zod';
import { BASE_PATH } from '../basePath';
import { randomToken, signValue, verifySigned } from '../security/tokens';
import type { GuildSummary } from './session';

export interface OAuthConfig { clientId: string; clientSecret: string; redirectUri: string }

export class OAuthError extends Error {
  constructor(readonly step: 'token' | 'identity' | 'guilds', message: string) { super(message); }
}

export function oauthConfigFromEnv(env: Record<string, string | undefined>, siteUrl: string): OAuthConfig | null {
  const clientId = env.DISCORD_CLIENT_ID ?? env.NEXT_PUBLIC_DISCORD_CLIENT_ID;
  const clientSecret = env.DISCORD_CLIENT_SECRET;
  if (!clientId || !/^\d{15,22}$/.test(clientId) || !clientSecret) return null;
  return { clientId, clientSecret, redirectUri: env.DISCORD_REDIRECT_URI || `${siteUrl}${BASE_PATH}/api/auth/callback` };
}

export const OAUTH_SCOPES = 'identify guilds';

export function buildAuthorizeUrl(cfg: OAuthConfig, p: { state: string; challenge: string }): string {
  const q = new URLSearchParams({
    client_id: cfg.clientId, redirect_uri: cfg.redirectUri, response_type: 'code', scope: OAUTH_SCOPES,
    state: p.state, code_challenge: p.challenge, code_challenge_method: 'S256', prompt: 'none',
  });
  return `https://discord.com/oauth2/authorize?${q.toString()}`;
}

/** Only a path on this site. Anything that could leave the site (`//host`, `/\host`, `https://...`, control characters) becomes the default. */
export function safeReturnTo(input: string | null | undefined, fallback = '/dashboard'): string {
  if (!input || input.length > 200) return fallback;
  if (!input.startsWith('/') || input.startsWith('//') || input.includes('\\') || /[\u0000-\u001f\u007f]/.test(input)) return fallback;
  try {
    const u = new URL(input, 'http://x.invalid');
    return u.host === 'x.invalid' ? `${u.pathname}${u.search}` : fallback;
  } catch { return fallback; }
}

export interface OAuthState { state: string; verifier: string; returnTo: string }

export function newOAuthState(returnTo: string): OAuthState {
  return { state: randomToken(24), verifier: randomToken(48), returnTo: safeReturnTo(returnTo) };
}

/** What goes in the short-lived cookie that carries state across the Discord redirect. Signed, so it cannot be forged. */
export function packOAuthState(secret: string, s: OAuthState): string {
  return signValue(secret, Buffer.from(JSON.stringify([s.state, s.verifier, s.returnTo])).toString('base64url'));
}

export function unpackOAuthState(secret: string, cookie: string | undefined): OAuthState | null {
  if (!cookie) return null;
  const value = verifySigned(secret, cookie);
  if (!value) return null;
  try {
    const parsed = z.tuple([z.string(), z.string(), z.string()]).parse(JSON.parse(Buffer.from(value, 'base64url').toString('utf8')));
    return { state: parsed[0], verifier: parsed[1], returnTo: safeReturnTo(parsed[2]) };
  } catch { return null; }
}

type FetchFn = typeof fetch;
const API = 'https://discord.com/api/v10';
const timeout = () => AbortSignal.timeout(6000);

export async function exchangeCode(cfg: OAuthConfig, code: string, verifier: string, fetchFn: FetchFn = fetch): Promise<{ accessToken: string; expiresIn: number }> {
  const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: cfg.redirectUri, client_id: cfg.clientId, client_secret: cfg.clientSecret, code_verifier: verifier });
  const res = await fetchFn(`${API}/oauth2/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body, signal: timeout() });
  if (!res.ok) throw new OAuthError('token', `token exchange failed (${res.status})`);
  const parsed = z.object({ access_token: z.string().min(10), expires_in: z.number().int().positive(), scope: z.string().optional() }).safeParse(await res.json());
  if (!parsed.success) throw new OAuthError('token', 'unexpected token response');
  return { accessToken: parsed.data.access_token, expiresIn: parsed.data.expires_in };
}

const Snowflake = z.string().regex(/^\d{17,20}$/);

export async function fetchIdentity(token: string, fetchFn: FetchFn = fetch): Promise<{ id: string; username: string; avatar: string | null }> {
  const res = await fetchFn(`${API}/users/@me`, { headers: { authorization: `Bearer ${token}` }, signal: timeout() });
  if (!res.ok) throw new OAuthError('identity', `identity failed (${res.status})`);
  const p = z.object({ id: Snowflake, username: z.string().max(100), global_name: z.string().max(100).nullish(), avatar: z.string().nullish() }).safeParse(await res.json());
  if (!p.success) throw new OAuthError('identity', 'unexpected identity response');
  return { id: p.data.id, username: (p.data.global_name ?? p.data.username).slice(0, 80), avatar: p.data.avatar && /^(a_)?[a-f0-9]{32}$/.test(p.data.avatar) ? p.data.avatar : null };
}

export async function fetchGuilds(token: string, fetchFn: FetchFn = fetch): Promise<GuildSummary[]> {
  const res = await fetchFn(`${API}/users/@me/guilds`, { headers: { authorization: `Bearer ${token}` }, signal: timeout() });
  if (!res.ok) throw new OAuthError('guilds', `guild list failed (${res.status})`);
  const Item = z.object({ id: Snowflake, name: z.string().max(200), icon: z.string().nullish(), owner: z.boolean().optional(), permissions: z.string().regex(/^\d{1,20}$/).optional() });
  const list = z.array(z.unknown()).max(1000).safeParse(await res.json());
  if (!list.success) throw new OAuthError('guilds', 'unexpected guild response');
  const out: GuildSummary[] = [];
  for (const raw of list.data) {
    const g = Item.safeParse(raw);
    if (g.success) out.push({ id: g.data.id, name: g.data.name, icon: g.data.icon && /^(a_)?[a-f0-9]{32}$/.test(g.data.icon) ? g.data.icon : null, owner: g.data.owner === true, permissions: g.data.permissions ?? '0' });
  }
  return out;
}

/** Best effort: a failure here never blocks logout. */
export async function revokeToken(cfg: OAuthConfig, token: string, fetchFn: FetchFn = fetch): Promise<void> {
  try {
    await fetchFn(`${API}/oauth2/token/revoke`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token, token_type_hint: 'access_token', client_id: cfg.clientId, client_secret: cfg.clientSecret }), signal: timeout() });
  } catch { /* ignore */ }
}
