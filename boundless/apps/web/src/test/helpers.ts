import type { Directory } from '@/lib/dashboard/form';
import type { AccessView, BotApi, BotResult, GuildResource, RequestView } from '@/lib/botApi';
import { makeDeps, type Deps } from '@/lib/api/deps';
import { MemoryKV } from '@/lib/kv';
import type { GuildSummary } from '@/lib/auth/session';
import type { ChangeRequestInput } from '@boundless/shared';

export const SITE = 'https://site.test';
export const U1 = '111111111111111111';
export const G1 = '222222222222222222';
export const G2 = '333333333333333333';
export const MANAGE_GUILD = (1n << 5n).toString();
export const ADMIN = (1n << 3n).toString();

export const manager = (id: string, name = 'Server', permissions = MANAGE_GUILD, owner = false): GuildSummary => ({ id, name, icon: null, owner, permissions });

export const ownerAccess: AccessView = { canManage: true, isOwner: true, isSecurityRole: false, canManageProtected: true, canEditWhitelist: true };
export const adminAccess: AccessView = { canManage: true, isOwner: false, isSecurityRole: false, canManageProtected: false, canEditWhitelist: false };

export class FakeBot implements BotApi {
  calls: string[] = [];
  created: Array<{ guildId: string; input: ChangeRequestInput }> = [];
  accessFor: (g: string, u: string) => BotResult<AccessView> = () => ({ ok: true, data: adminAccess });
  installedIds: string[] = [G1];
  installedAsked: string[][] = [];
  unavailable = false;
  board: BotResult<unknown> = { ok: false, status: 404, reason: 'status' };
  boardCalls = 0;
  slugTaken = new Set<string>();
  async installed(ids: readonly string[]) { this.calls.push('installed'); this.installedAsked.push([...ids]); return this.unavailable ? ({ ok: false, status: 503, reason: 'unreachable' } as const) : ({ ok: true, data: ids.filter((i) => this.installedIds.includes(i)) } as const); }
  async access(g: string, u: string) { this.calls.push('access'); return this.unavailable ? ({ ok: false, status: 503, reason: 'unreachable' } as const) : this.accessFor(g, u); }
  async config(g: string) { this.calls.push('config'); return { ok: true, data: { guildId: g, modules: {} } } as const; }
  async createRequest(guildId: string, input: ChangeRequestInput): Promise<BotResult<RequestView>> {
    this.calls.push('createRequest'); this.created.push({ guildId, input });
    return { ok: true, data: { id: 'req_1', module: input.module, kind: input.payload.kind, status: 'pending', refusalCode: null, refusalMessage: null, createdAt: '2026-11-28T00:00:00Z', resolvedAt: null } };
  }
  async getRequest(_g: string, id: string): Promise<BotResult<RequestView>> { this.calls.push('getRequest'); return { ok: true, data: { id, module: 'leaderboard', kind: 'module.config', status: 'applied', refusalCode: null, refusalMessage: null, createdAt: 'x', resolvedAt: 'y' } }; }
  async listRequests(): Promise<BotResult<RequestView[]>> { this.calls.push('listRequests'); return { ok: true, data: [] }; }
  async resource(_g: string, name: GuildResource, query: Record<string, string>) { this.calls.push(`resource:${name}:${JSON.stringify(query)}`); return { ok: true, data: { name, query } } as const; }
  async slugAvailable(slug: string) { this.calls.push('slugAvailable'); return { ok: true, data: !this.slugTaken.has(slug) } as const; }
  async directory(): Promise<BotResult<Directory>> { this.calls.push('directory'); return { ok: true, data: { channels: [], roles: [] } }; }
  async publicBoard() { this.boardCalls += 1; return this.board; }
}

export interface Harness { deps: Deps; bot: FakeBot; kv: MemoryKV; clock: { t: number }; fetched: string[] }

export function harness(fetchImpl?: (url: string) => unknown): Harness {
  const clock = { t: 1_800_000_000_000 };
  const kv = new MemoryKV(() => clock.t);
  const bot = new FakeBot();
  const fetched: string[] = [];
  const fetchFn = (async (url: string | URL | Request) => {
    const u = String(url);
    fetched.push(u);
    const body = fetchImpl ? fetchImpl(u) : undefined;
    return body === undefined ? new Response('no', { status: 500 }) : new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const deps = makeDeps({ SESSION_SECRET: 's'.repeat(40), NEXT_PUBLIC_SITE_URL: SITE, DISCORD_CLIENT_ID: '123456789012345678', DISCORD_CLIENT_SECRET: 'secret', TRUSTED_PROXY_HOPS: '1' }, kv, bot, fetchFn, () => clock.t);
  return { deps, bot, kv, clock, fetched };
}

/** Creates a session directly and returns the Cookie header for it. */
export async function signIn(h: Harness, guilds: GuildSummary[], userId = U1): Promise<{ cookie: string; csrf: string; id: string }> {
  const { id, session } = await h.deps.sessions.create({ userId, username: 'tester', avatar: null, guilds, accessToken: 'tok_' + 'x'.repeat(20), tokenExpiresInSeconds: 604800 });
  return { cookie: `__Host-bnd_session=${id}`, csrf: session.csrf, id };
}

export function get(path: string, cookie?: string, ip = '9.9.9.9'): Request {
  return new Request(`${SITE}${path}`, { headers: { ...(cookie ? { cookie } : {}), 'x-forwarded-for': ip, host: 'site.test' } });
}

export function post(path: string, body: unknown, o: { cookie?: string; csrf?: string; origin?: string | null; type?: string | null; raw?: string } = {}): Request {
  const headers: Record<string, string> = { 'x-forwarded-for': '9.9.9.9', host: 'site.test' };
  if (o.cookie) headers.cookie = o.cookie;
  if (o.csrf) headers['x-csrf-token'] = o.csrf;
  if (o.origin !== null) headers.origin = o.origin ?? SITE;
  if (o.type !== null) headers['content-type'] = o.type ?? 'application/json';
  return new Request(`${SITE}${path}`, { method: 'POST', headers, body: o.raw ?? JSON.stringify(body) });
}

export const cfgPatch = (module: string, patch: Record<string, unknown>) => ({ module, payload: { kind: 'module.config', patch } });
