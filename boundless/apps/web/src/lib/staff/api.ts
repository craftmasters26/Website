import { z } from 'zod';
import { signedHeaders } from '../internalApi';
import { unwrap } from '../stats';

export type StaffResult<T> = { ok: true; data: T } | { ok: false; status: number };
export interface StaffApi {
  get<T>(path: string, query: Record<string, string>, schema: z.ZodType<T>): Promise<StaffResult<T>>;
  post(path: string, body: Record<string, unknown>): Promise<StaffResult<unknown>>;
}

/** Signed server-to-server calls to the bot API's staff routes. The staff user id always comes from the session, never from the browser. */
export function createStaffApi(env: Record<string, string | undefined> = process.env, fetchFn: typeof fetch = fetch): StaffApi {
  const base = env.BOUNDLESS_API_URL, secret = env.INTERNAL_API_SECRET;
  async function call(method: 'GET' | 'POST', path: string, query: Record<string, string>, body?: Record<string, unknown>): Promise<StaffResult<unknown>> {
    if (!base || !secret || secret.length < 32) return { ok: false, status: 503 };
    const qs = new URLSearchParams(Object.entries(query).sort(([a], [b]) => a.localeCompare(b))).toString();
    const pathAndQuery = qs ? `${path}?${qs}` : path;
    const payload = body === undefined ? '' : JSON.stringify(body);
    try {
      const res = await fetchFn(`${base.replace(/\/$/, '')}${pathAndQuery}`, { method, cache: 'no-store', signal: AbortSignal.timeout(5000), headers: { accept: 'application/json', ...(payload ? { 'content-type': 'application/json' } : {}), ...signedHeaders(secret, method, pathAndQuery, payload) }, ...(payload ? { body: payload } : {}) });
      if (!res.ok) return { ok: false, status: res.status };
      return { ok: true, data: unwrap(await res.json().catch(() => ({}))) };
    } catch { return { ok: false, status: 503 }; }
  }
  return {
    async get(path, query, schema) {
      const r = await call('GET', path, query);
      if (!r.ok) return r;
      const parsed = schema.safeParse(r.data);
      return parsed.success ? { ok: true, data: parsed.data } : { ok: false, status: 502 };
    },
    post: (path, body) => call('POST', path, {}, body),
  };
}

const iso = z.string().nullable();
export const AppealsPage = z.object({ items: z.array(z.object({ id: z.string(), userId: z.string(), serverId: z.string().nullable(), reason: z.string(), status: z.string(), note: z.string().nullable(), decidedBy: z.string().nullable(), createdAt: iso, decidedAt: iso })), nextCursor: z.string().nullable() });
export const ReportsPage = z.object({ items: z.array(z.object({ id: z.string(), kind: z.string(), targetId: z.string().nullable(), reason: z.string(), contact: z.string().nullable(), status: z.string(), note: z.string().nullable(), resolvedBy: z.string().nullable(), createdAt: iso, resolvedAt: iso })), nextCursor: z.string().nullable() });
export const SourcesView = z.object({ totals: z.object({ active: z.number(), disabled: z.number(), failing: z.number() }), items: z.array(z.object({ provider: z.string(), sourceId: z.string(), displayName: z.string().nullable(), status: z.string(), failures: z.number(), lastError: z.string().nullable(), lastPolledAt: iso, lastSuccessAt: iso, disabledAt: iso, disabledReason: z.string().nullable() })) });
export const AnnouncementsView = z.object({ items: z.array(z.object({ id: z.string(), kind: z.string(), title: z.string(), body: z.string(), createdBy: z.string(), createdAt: iso, endsAt: iso, endedAt: iso, endedBy: z.string().nullable() })) });
