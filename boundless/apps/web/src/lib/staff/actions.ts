import { z } from 'zod';
import type { Deps } from '../api/deps';
import { authenticate } from '../api/handlers';
import { apiError, json, readJson, zodProblems } from '../api/http';
import { isStaffUser } from './ids';
import type { StaffApi } from './api';

const note = z.string().max(1000).optional();
interface Action { pattern: RegExp; botPath: (id: string) => string; schema: z.ZodTypeAny }

/** The only things the staff panel can do. Anything else is a 404. `.strict()` rejects extra fields, including an `actor` sent by the browser. */
export const STAFF_ACTIONS: readonly Action[] = [
  { pattern: /^appeals\/(\d{1,18})\/decide$/, botPath: (id) => `/v1/staff/appeals/${id}/decide`, schema: z.object({ decision: z.enum(['accept', 'deny']), note }).strict() },
  { pattern: /^reports\/(\d{1,18})\/resolve$/, botPath: (id) => `/v1/staff/reports/${id}/resolve`, schema: z.object({ note }).strict() },
  { pattern: /^sources\/reenable$/, botPath: () => '/v1/staff/sources/reenable', schema: z.object({ provider: z.string().regex(/^[a-z0-9_-]{2,32}$/i), sourceId: z.string().min(1).max(200) }).strict() },
  { pattern: /^announcements$/, botPath: () => '/v1/staff/announcements', schema: z.object({ kind: z.enum(['info', 'incident', 'maintenance']), title: z.string().trim().min(3).max(120), body: z.string().trim().min(1).max(2000), endsAt: z.string().max(40).optional() }).strict() },
  { pattern: /^announcements\/(\d{1,18})\/end$/, botPath: (id) => `/v1/staff/announcements/${id}/end`, schema: z.object({}).strict() },
];

/**
 * POST /api/staff/...: session, same-site Origin, CSRF token and rate limit (the same `authenticate` as every other write), then the
 * staff allow-list (a plain 404 for anyone else), then a strict body check. The bot API checks the allow-list again.
 */
export async function staffAction(deps: Deps, api: StaffApi, req: Request, segments: string[], env: Record<string, string | undefined> = process.env): Promise<Response> {
  const path = segments.join('/');
  let found: { action: Action; id: string } | null = null;
  for (const action of STAFF_ACTIONS) { const m = action.pattern.exec(path); if (m) { found = { action, id: m[1] ?? '' }; break; } }
  if (!found) return apiError('not_found', 404);

  const a = await authenticate(deps, req, true);
  if (a instanceof Response) return a;
  const done = (res: Response): Response => { if (a.setCookie) res.headers.append('set-cookie', a.setCookie); return res; };
  if (!isStaffUser(a.session.userId, env)) return done(apiError('not_found', 404));

  const body = await readJson(req);
  if (!body.ok) return done(body.response);
  const parsed = found.action.schema.safeParse(body.value);
  if (!parsed.success) return done(apiError('invalid', 400, { problems: zodProblems(parsed.error) }));

  const r = await api.post(found.action.botPath(found.id), { ...(parsed.data as Record<string, unknown>), actor: a.session.userId });
  if (r.ok) return done(json({ ok: true }));
  if (r.status === 400) return done(apiError('invalid', 400));
  if (r.status === 403 || r.status === 404) return done(apiError('not_found', 404));
  if (r.status === 409) return done(apiError('conflict', 409));
  if (r.status === 429) return done(apiError('rate_limited', 429));
  return done(apiError('unavailable', 503));
}
