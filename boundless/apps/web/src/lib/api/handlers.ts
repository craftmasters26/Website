import { ChangeRequestInputSchema, fixedModuleFor, getModule, isProtectedModule, moduleMatchesPayload } from '@boundless/shared';
import { BASE_PATH } from '../basePath';
import { z } from 'zod';
import type { AccessView, GuildResource } from '../botApi';
import { GUILD_RESOURCES } from '../botApi';
import { clearCookieHeader, sessionCookieHeader } from '../auth/cookieHeaders';
import { cookieNames, parseCookies, serializeCookie } from '../auth/cookies';
import { SNOWFLAKE, canManageGuild, splitGuilds, type GuildLists } from '../auth/guilds';
import { OAuthError, buildAuthorizeUrl, exchangeCode, fetchGuilds, fetchIdentity, newOAuthState, packOAuthState, revokeToken, safeReturnTo, unpackOAuthState } from '../auth/oauth';
import { SESSION_LIMITS, type SessionData } from '../auth/session';
import { POLICIES, rateLimit, type Policy } from '../security/ratelimit';
import { isAllowedOrigin } from '../security/origin';
import { pkceChallenge, safeEqual } from '../security/tokens';
import { slugProblem, normalizeSlug } from '@boundless/shared';
import type { Deps } from './deps';
import { apiError, clientIp, json, readJson, redirect, zodProblems } from './http';
import { CreateRequestBodySchema, RESOURCE_QUERIES, normalizeLeaderboardPatch } from './schemas';

export interface Authed { id: string; session: SessionData; setCookie: string | null }

const unavailable = () => apiError('unavailable', 503);

function withCookie(res: Response, authed: Authed | null): Response {
  if (authed?.setCookie) res.headers.append('set-cookie', authed.setCookie);
  return res;
}

async function limitByIp(deps: Deps, req: Request, bucket: string, policy: Policy): Promise<Response | null> {
  const r = await rateLimit(deps.kv, bucket, clientIp(req.headers, deps.hops), policy, deps.now());
  return r.allowed ? null : apiError('rate_limited', 429, {}, { 'retry-after': String(r.retryAfterSeconds) });
}

/**
 * Session + CSRF + rate limit for every signed-in route. Reads need a session. Writes also need a same-site Origin and the
 * session's CSRF token in `x-csrf-token`.
 */
export async function authenticate(deps: Deps, req: Request, write: boolean): Promise<Authed | Response> {
  const limited = await limitByIp(deps, req, write ? 'w-ip' : 'r-ip', write ? POLICIES.write : POLICIES.read);
  if (limited) return limited;
  const names = cookieNames(deps.secure);
  const resolved = await deps.sessions.resolve(parseCookies(req.headers.get('cookie'))[names.session]);
  if (!resolved) return apiError('unauthenticated', 401);
  const authed: Authed = { id: resolved.id, session: resolved.session, setCookie: resolved.rotated ? sessionCookieHeader(deps, resolved.id) : null };
  if (write) {
    if (!isAllowedOrigin(req.headers.get('origin'), req.headers.get('host'), deps.siteUrl)) return withCookie(apiError('origin', 403), authed);
    const token = req.headers.get('x-csrf-token') ?? '';
    if (!token || !safeEqual(token, resolved.session.csrf)) return withCookie(apiError('csrf', 403), authed);
    const perUser = await rateLimit(deps.kv, 'w-user', resolved.session.userId, POLICIES.write, deps.now());
    if (!perUser.allowed) return withCookie(apiError('rate_limited', 429, {}, { 'retry-after': String(perUser.retryAfterSeconds) }), authed);
  }
  return authed;
}

export type GuildAuth = { ok: true; access: AccessView } | { ok: false; status: 404 | 503 };

/**
 * The IDOR gate for every guild route. Two independent checks: the server is in the Discord list this session holds and the person
 * can manage it, AND the bot confirms live that the person may manage it. Anything else is a plain 404, so a stranger cannot
 * tell "no such server" from "not yours".
 */
export async function authorizeGuild(deps: Deps, session: SessionData, guildId: string): Promise<GuildAuth> {
  if (!SNOWFLAKE.test(guildId)) return { ok: false, status: 404 };
  const g = session.guilds.find((x) => x.id === guildId);
  if (!g || !canManageGuild(g)) return { ok: false, status: 404 };
  const r = await deps.bot.access(guildId, session.userId);
  if (!r.ok) return { ok: false, status: r.status === 404 || r.status === 403 ? 404 : 503 };
  return r.data.canManage ? { ok: true, access: r.data } : { ok: false, status: 404 };
}

async function guildGate(deps: Deps, authed: Authed, guildId: string): Promise<AccessView | Response> {
  const g = await authorizeGuild(deps, authed.session, guildId);
  if (g.ok) return g.access;
  return withCookie(g.status === 404 ? apiError('not_found', 404) : unavailable(), authed);
}

const avatarUrl = (id: string, hash: string | null) => (hash && SNOWFLAKE.test(id) ? `https://cdn.discordapp.com/avatars/${id}/${hash}.png?size=64` : null);

// ---------- login flow ----------

export async function authLogin(deps: Deps, req: Request): Promise<Response> {
  const limited = await limitByIp(deps, req, 'auth', POLICIES.auth);
  if (limited) return limited;
  if (!deps.oauth) return unavailable();
  const st = newOAuthState(safeReturnTo(new URL(req.url).searchParams.get('returnTo')));
  const cookie = serializeCookie(cookieNames(deps.secure).oauth, packOAuthState(deps.secret, st), { maxAge: 600, secure: deps.secure, sameSite: 'Lax' });
  return redirect(buildAuthorizeUrl(deps.oauth, { state: st.state, challenge: pkceChallenge(st.verifier) }), [['set-cookie', cookie]]);
}

export async function authCallback(deps: Deps, req: Request): Promise<Response> {
  const limited = await limitByIp(deps, req, 'auth', POLICIES.auth);
  if (limited) return limited;
  const names = cookieNames(deps.secure);
  const clearOauth = clearCookieHeader(names.oauth, deps.secure);
  const fail = (why: 'denied' | 'failed') => redirect(`${deps.siteUrl}${BASE_PATH}/dashboard?error=${why}`, [['set-cookie', clearOauth]]);
  if (!deps.oauth) return unavailable();
  const url = new URL(req.url);
  if (url.searchParams.get('error')) return fail('denied');
  const cookies = parseCookies(req.headers.get('cookie'));
  const st = unpackOAuthState(deps.secret, cookies[names.oauth]);
  const code = url.searchParams.get('code') ?? '';
  const state = url.searchParams.get('state') ?? '';
  if (!st || !code || code.length > 512 || !state || !safeEqual(state, st.state)) return fail('failed');
  try {
    const token = await exchangeCode(deps.oauth, code, st.verifier, deps.fetchFn);
    const [identity, guilds] = await Promise.all([fetchIdentity(token.accessToken, deps.fetchFn), fetchGuilds(token.accessToken, deps.fetchFn)]);
    const previous = cookies[names.session];
    if (previous) await deps.sessions.destroy(previous); // never reuse an id from before login (session fixation)
    const created = await deps.sessions.create({ userId: identity.id, username: identity.username, avatar: identity.avatar, guilds, accessToken: token.accessToken, tokenExpiresInSeconds: token.expiresIn });
    return redirect(`${deps.siteUrl}${st.returnTo.startsWith(`${BASE_PATH}/`) ? st.returnTo : `${BASE_PATH}/dashboard`}`, [['set-cookie', sessionCookieHeader(deps, created.id)], ['set-cookie', clearOauth]]);
  } catch (e) {
    if (!(e instanceof OAuthError)) console.error(JSON.stringify({ msg: 'oauth callback failed', err: e instanceof Error ? e.name : 'unknown' }));
    return fail('failed');
  }
}

async function endSession(deps: Deps, req: Request, everywhere: boolean): Promise<Response> {
  const a = await authenticate(deps, req, true);
  const clear = { 'set-cookie': clearCookieHeader(cookieNames(deps.secure).session, deps.secure) };
  if (a instanceof Response) return a.status === 401 ? json({ ok: true }, 200, clear) : a;
  const token = deps.sessions.accessToken(a.session);
  if (everywhere) await deps.sessions.destroyAll(a.session.userId); else await deps.sessions.destroy(a.id);
  if (token && deps.oauth) await revokeToken(deps.oauth, token, deps.fetchFn);
  return json({ ok: true }, 200, clear);
}
export const authLogout = (deps: Deps, req: Request) => endSession(deps, req, false);
export const authLogoutAll = (deps: Deps, req: Request) => endSession(deps, req, true);

export async function authSession(deps: Deps, req: Request): Promise<Response> {
  const a = await authenticate(deps, req, false);
  if (a instanceof Response) return a;
  const s = a.session;
  return withCookie(json({ user: { id: s.userId, username: s.username, avatarUrl: avatarUrl(s.userId, s.avatar) }, csrf: s.csrf }), a);
}

// ---------- server list ----------

export async function refreshGuilds(deps: Deps, authed: Authed): Promise<SessionData> {
  const s = authed.session;
  const token = deps.sessions.accessToken(s);
  if (!token || deps.now() - s.lastGuildRefresh < SESSION_LIMITS.guildRefreshSeconds * 1000) return s;
  try {
    const next: SessionData = { ...s, guilds: await fetchGuilds(token, deps.fetchFn), lastGuildRefresh: deps.now() };
    await deps.sessions.save(authed.id, next);
    return next;
  } catch { return s; }
}

/** Servers the person can manage that have Boundless (manage), and ones without it (invite). Shared by the API route and the dashboard page. */
export async function loadGuildLists(deps: Deps, session: SessionData): Promise<GuildLists | null> {
  const candidates = session.guilds.filter(canManageGuild).slice(0, 200).map((g) => g.id);
  const r = candidates.length === 0 ? { ok: true as const, data: [] as string[] } : await deps.bot.installed(candidates);
  return r.ok ? splitGuilds(session.guilds, new Set(r.data)) : null;
}

export async function guildsList(deps: Deps, req: Request): Promise<Response> {
  const a = await authenticate(deps, req, false);
  if (a instanceof Response) return a;
  const session = new URL(req.url).searchParams.get('refresh') === '1' ? await refreshGuilds(deps, a) : a.session;
  const lists = await loadGuildLists(deps, session);
  return withCookie(lists ? json(lists) : unavailable(), a);
}

// ---------- per-server routes ----------

export async function guildConfig(deps: Deps, req: Request, guildId: string): Promise<Response> {
  const a = await authenticate(deps, req, false);
  if (a instanceof Response) return a;
  const gate = await guildGate(deps, a, guildId);
  if (gate instanceof Response) return gate;
  const r = await deps.bot.config(guildId);
  return withCookie(r.ok ? json({ config: r.data, access: gate }) : r.status === 404 ? apiError('not_found', 404) : unavailable(), a);
}

export async function guildResource(deps: Deps, req: Request, guildId: string, name: string): Promise<Response> {
  if (!(GUILD_RESOURCES as readonly string[]).includes(name)) return apiError('not_found', 404);
  const resource = name as GuildResource;
  const a = await authenticate(deps, req, false);
  if (a instanceof Response) return a;
  const gate = await guildGate(deps, a, guildId);
  if (gate instanceof Response) return gate;
  const parsed = RESOURCE_QUERIES[resource].safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return withCookie(apiError('invalid', 400, { problems: zodProblems(parsed.error) }), a);
  const query: Record<string, string> = {};
  for (const [k, v] of Object.entries(parsed.data)) if (v !== undefined) query[k] = v;

  if (resource === 'leaderboard' && query.slug !== undefined) {
    const limited = await rateLimit(deps.kv, 'slug', a.session.userId, POLICIES.slugCheck, deps.now());
    if (!limited.allowed) return withCookie(apiError('rate_limited', 429, {}, { 'retry-after': String(limited.retryAfterSeconds) }), a);
    const slug = normalizeSlug(query.slug);
    const problem = slugProblem(slug);
    if (problem) return withCookie(json({ available: false, slug, problem }), a);
    const r = await deps.bot.slugAvailable(slug, guildId);
    return withCookie(r.ok ? json({ available: r.data, slug, problem: r.data ? null : 'taken' }) : unavailable(), a);
  }
  const r = await deps.bot.resource(guildId, resource, query);
  return withCookie(r.ok ? json({ data: r.data }) : r.status === 404 ? apiError('not_found', 404) : unavailable(), a);
}

const RequestId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

export async function requestCreate(deps: Deps, req: Request, guildId: string): Promise<Response> {
  const a = await authenticate(deps, req, true);
  if (a instanceof Response) return a;
  const gate = await guildGate(deps, a, guildId);
  if (gate instanceof Response) return gate;
  const body = await readJson(req);
  if (!body.ok) return withCookie(body.response, a);
  const parsed = CreateRequestBodySchema.safeParse(body.value);
  if (!parsed.success) return withCookie(apiError('invalid', 400, { problems: zodProblems(parsed.error) }), a);
  const { module, payload } = parsed.data;

  if (!moduleMatchesPayload(module, payload.kind)) return withCookie(apiError('invalid', 400, { problems: ['module does not fit this kind of change'] }), a);
  if (fixedModuleFor(payload.kind) === null && !getModule(module)) return withCookie(apiError('invalid', 400, { problems: ['unknown module'] }), a);

  // Early refusals. The bot repeats every one of these against live Discord data, so this is a courtesy, not the control.
  const accessEdit = payload.kind.startsWith('securityRole.') || payload.kind.startsWith('trusted.');
  if (accessEdit && !gate.isOwner) return withCookie(apiError('owner_only', 403), a);
  if (isProtectedModule(module) && !gate.canManageProtected) return withCookie(apiError('protected_module', 403), a);

  if (module === 'leaderboard' && payload.kind === 'module.config') {
    const lb = normalizeLeaderboardPatch(payload.patch);
    if (!lb.ok) return withCookie(apiError('invalid', 400, { field: lb.field, problem: lb.problem }), a);
    payload.patch = lb.patch;
  }

  const input = ChangeRequestInputSchema.safeParse({ requesterId: a.session.userId, module, payload });
  if (!input.success) return withCookie(apiError('invalid', 400, { problems: zodProblems(input.error) }), a);
  const r = await deps.bot.createRequest(guildId, input.data);
  if (r.ok) return withCookie(json({ request: r.data }, 202), a);
  if (r.status === 429) return withCookie(apiError('rate_limited', 429), a);
  if (r.status === 400 || r.status === 409 || r.status === 422) return withCookie(apiError('invalid', 400), a);
  return withCookie(r.status === 404 ? apiError('not_found', 404) : unavailable(), a);
}

export async function requestList(deps: Deps, req: Request, guildId: string): Promise<Response> {
  const a = await authenticate(deps, req, false);
  if (a instanceof Response) return a;
  const gate = await guildGate(deps, a, guildId);
  if (gate instanceof Response) return gate;
  const r = await deps.bot.listRequests(guildId, 20);
  return withCookie(r.ok ? json({ requests: r.data }) : unavailable(), a);
}

export async function requestGet(deps: Deps, req: Request, guildId: string, requestId: string): Promise<Response> {
  const a = await authenticate(deps, req, false);
  if (a instanceof Response) return a;
  const gate = await guildGate(deps, a, guildId);
  if (gate instanceof Response) return gate;
  if (!RequestId.safeParse(requestId).success) return withCookie(apiError('not_found', 404), a);
  const r = await deps.bot.getRequest(guildId, requestId);
  return withCookie(r.ok ? json({ request: r.data }) : r.status === 404 ? apiError('not_found', 404) : unavailable(), a);
}

