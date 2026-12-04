import { z } from 'zod';
import { ChangeRequestInputSchema, parseRefusal, type ChangeRequestInput, type RefusalCode } from '@boundless/shared';
import type { Directory } from './dashboard/form';
import { signedHeaders } from './internalApi';
import { unwrap } from './stats';
import { usageFromConfig } from './usage';

/**
 * Everything the website asks of the bot's internal API, in one place. Every call is signed (HMAC), server-side only, and its
 * answer is validated before it is used. These paths are the CONTRACT between the website and `apps/api`: if a route in the bot
 * is named differently, change it here and nowhere else.
 */
export const BOT_ENDPOINTS = {
  installed: () => '/v1/guilds/installed',
  access: (g: string, u: string) => `/v1/guilds/${g}/access/${u}`,
  config: (g: string) => `/v1/guilds/${g}/config`,
  requests: (g: string) => `/v1/guilds/${g}/change-requests`,
  request: (g: string, id: string) => `/v1/guilds/${g}/change-requests/${encodeURIComponent(id)}`,
  resource: (g: string, name: string) => `/v1/guilds/${g}/${name}`,
  slugAvailable: () => '/v1/leaderboard/slug-available',
  directory: (g: string) => `/v1/guilds/${g}/directory`,
  publicBySlug: (slug: string) => `/v1/leaderboards/${encodeURIComponent(slug)}`,
  publicById: (id: string) => `/v1/guilds/${id}/leaderboard`,
} as const;

export type BotFailure = { ok: false; status: number; reason: 'not_configured' | 'unreachable' | 'bad_response' | 'status' };
export type BotResult<T> = { ok: true; data: T } | BotFailure;

export const GUILD_RESOURCES = ['logs', 'sanctions', 'backups', 'tickets', 'usage', 'leaderboard'] as const;
export type GuildResource = (typeof GUILD_RESOURCES)[number];

export const AccessViewSchema = z.object({
  canManage: z.boolean(), isOwner: z.boolean(), isSecurityRole: z.boolean().default(false),
  canManageProtected: z.boolean(), canEditWhitelist: z.boolean().default(false),
});
export type AccessView = z.infer<typeof AccessViewSchema>;

const RequestRaw = z.object({
  // The bot answers { id, requesterId, module, status: 'PENDING'|'APPLIED'|'REFUSED', refusalReason, createdAt, processedAt } (no `kind`).
  id: z.union([z.string(), z.number()]).transform(String), module: z.string().max(40), kind: z.string().max(40).default(''),
  status: z.string().transform((v) => v.toLowerCase()).pipe(z.enum(['pending', 'applied', 'refused'])),
  refusalReason: z.string().max(600).nullish(), refusal: z.string().max(600).nullish(),
  createdAt: z.union([z.string(), z.number()]).transform(String),
  processedAt: z.union([z.string(), z.number()]).nullish().transform((v) => (v == null ? null : String(v))),
  resolvedAt: z.union([z.string(), z.number()]).nullish().transform((v) => (v == null ? null : String(v))),
});
export interface RequestView { id: string; module: string; kind: string; status: 'pending' | 'applied' | 'refused'; refusalCode: RefusalCode | null; refusalMessage: string | null; createdAt: string; resolvedAt: string | null }
export function parseRequestView(raw: unknown): RequestView | null {
  const p = RequestRaw.safeParse(unwrap(raw));
  if (!p.success) return null;
  const refusalText = p.data.refusalReason ?? p.data.refusal;
  const r = refusalText ? parseRefusal(refusalText) : null;
  return { id: p.data.id, module: p.data.module, kind: p.data.kind, status: p.data.status, refusalCode: r?.code ?? null, refusalMessage: r?.message ?? null, createdAt: p.data.createdAt, resolvedAt: p.data.processedAt ?? p.data.resolvedAt };
}

const DirectorySchema = z.object({
  channels: z.array(z.object({ id: z.string().regex(/^\d{17,20}$/), name: z.string().max(100), type: z.number().int(), parentId: z.string().nullable(), position: z.number() })).max(1000),
  roles: z.array(z.object({ id: z.string().regex(/^\d{17,20}$/), name: z.string().max(100), color: z.number(), position: z.number(), managed: z.boolean() })).max(500),
});

export interface BotApi {
  /** Channel and role names for the pickers. Callers must have passed the access gate for this server. */
  directory(guildId: string): Promise<BotResult<Directory>>;
  installed(ids: readonly string[]): Promise<BotResult<string[]>>;
  access(guildId: string, userId: string): Promise<BotResult<AccessView>>;
  config(guildId: string): Promise<BotResult<unknown>>;
  createRequest(guildId: string, input: ChangeRequestInput): Promise<BotResult<RequestView>>;
  getRequest(guildId: string, id: string): Promise<BotResult<RequestView>>;
  listRequests(guildId: string, limit: number): Promise<BotResult<RequestView[]>>;
  resource(guildId: string, name: GuildResource, query: Record<string, string>): Promise<BotResult<unknown>>;
  slugAvailable(slug: string, guildId: string): Promise<BotResult<boolean>>;
  publicBoard(by: { slug: string } | { id: string }, query: Record<string, string>): Promise<BotResult<unknown>>;
}

type FetchFn = typeof fetch;

/** The real client. `fetchFn` is injectable for tests. */
export function createHttpBotApi(env: Record<string, string | undefined> = process.env, fetchFn: FetchFn = fetch): BotApi {
  const base = env.BOUNDLESS_API_URL;
  const secret = env.INTERNAL_API_SECRET;

  async function call<T>(method: 'GET' | 'POST', path: string, query: Record<string, string>, body: unknown, parse: (raw: unknown) => T | null, revalidate?: number): Promise<BotResult<T>> {
    if (!base || !secret || secret.length < 32) return { ok: false, status: 503, reason: 'not_configured' };
    const qs = new URLSearchParams(Object.entries(query).sort(([a], [b]) => a.localeCompare(b))).toString();
    const pathAndQuery = qs ? `${path}?${qs}` : path;
    const payload = body === undefined ? '' : JSON.stringify(body);
    try {
      const init: RequestInit & { next?: { revalidate: number } } = {
        method, headers: { accept: 'application/json', ...(payload ? { 'content-type': 'application/json' } : {}), ...signedHeaders(secret, method, pathAndQuery, payload) },
        signal: AbortSignal.timeout(5000), ...(payload ? { body: payload } : {}),
        ...(revalidate === undefined ? { cache: 'no-store' as const } : { next: { revalidate } }),
      };
      const res = await fetchFn(`${base.replace(/\/$/, '')}${pathAndQuery}`, init);
      if (!res.ok) return { ok: false, status: res.status, reason: 'status' };
      const parsed = parse(await res.json());
      return parsed === null ? { ok: false, status: 502, reason: 'bad_response' } : { ok: true, data: parsed };
    } catch {
      return { ok: false, status: 503, reason: 'unreachable' };
    }
  }

  const usageFromBot = async (g: string): Promise<BotResult<unknown>> => {
    const c = await call('GET', BOT_ENDPOINTS.config(g), {}, undefined, (raw) => unwrap(raw) ?? null);
    return c.ok ? { ok: true, data: usageFromConfig(c.data) } : c;
  };
  const ids = z.array(z.string().regex(/^\d{17,20}$/)).max(1000);
  return {
    directory: (g) => call('GET', BOT_ENDPOINTS.directory(g), {}, undefined, (raw) => { const p = DirectorySchema.safeParse(unwrap(raw)); return p.success ? p.data : null; }),
    installed: (list) => call('POST', BOT_ENDPOINTS.installed(), {}, { ids: list }, (raw) => {
      const u = unwrap(raw);
      const p = ids.safeParse(typeof u === 'object' && u !== null && 'installed' in u ? (u as { installed: unknown }).installed : u);
      return p.success ? p.data : null;
    }),
    access: (g, u) => call('GET', BOT_ENDPOINTS.access(g, u), {}, undefined, (raw) => { const p = AccessViewSchema.safeParse(unwrap(raw)); return p.success ? p.data : null; }),
    config: (g) => call('GET', BOT_ENDPOINTS.config(g), {}, undefined, (raw) => unwrap(raw) ?? null),
    createRequest: (g, input) => call('POST', BOT_ENDPOINTS.requests(g), {}, ChangeRequestInputSchema.parse(input), (raw) => parseRequestView({ module: input.module, ...(typeof unwrap(raw) === 'object' && unwrap(raw) !== null ? (unwrap(raw) as object) : {}) })),
    getRequest: (g, id) => call('GET', BOT_ENDPOINTS.request(g, id), {}, undefined, parseRequestView),
    listRequests: (g, limit) => call('GET', BOT_ENDPOINTS.requests(g), { limit: String(limit) }, undefined, (raw) => {
      const u = unwrap(raw);
      const list = Array.isArray(u) ? u : typeof u === 'object' && u !== null && Array.isArray((u as { items?: unknown }).items) ? (u as { items: unknown[] }).items : null;
      if (list === null) return null;
      return list.map(parseRequestView).filter((v): v is RequestView => v !== null);
    }),
    resource: (g, name, query) => name === 'usage' ? usageFromBot(g) : call('GET', BOT_ENDPOINTS.resource(g, name), query, undefined, (raw) => unwrap(raw) ?? null),
    slugAvailable: (slug, g) => call('GET', BOT_ENDPOINTS.slugAvailable(), { slug, guildId: g }, undefined, (raw) => {
      const u = unwrap(raw);
      return typeof u === 'object' && u !== null && typeof (u as { available?: unknown }).available === 'boolean' ? (u as { available: boolean }).available : null;
    }),
    publicBoard: (by, query) => call('GET', 'slug' in by ? BOT_ENDPOINTS.publicBySlug(by.slug) : BOT_ENDPOINTS.publicById(by.id), query, undefined, (raw) => unwrap(raw) ?? null, 30),
  };
}
