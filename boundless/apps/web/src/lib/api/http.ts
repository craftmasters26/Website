import { z } from 'zod';

const BASE_HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } as const;

export function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), { status, headers: { ...BASE_HEADERS, 'content-type': 'application/json; charset=utf-8', ...extra } });
}

export type ApiErrorCode =
  | 'unauthenticated' | 'forbidden' | 'not_found' | 'invalid' | 'rate_limited' | 'csrf' | 'origin' | 'unavailable' | 'internal' | 'too_large' | 'owner_only' | 'protected_module' | 'conflict';

export function apiError(code: ApiErrorCode, status: number, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}): Response {
  return json({ error: code, ...extra }, status, headers);
}

export function redirect(location: string, extraHeaders: Array<[string, string]> = []): Response {
  const h = new Headers({ location, 'cache-control': 'no-store' });
  for (const [k, v] of extraHeaders) h.append(k, v);
  return new Response(null, { status: 302, headers: h });
}

/**
 * The client address. `x-forwarded-for` is only trusted from the right: `hops` is how many proxies of yours sit in front of
 * the site (default 1). With hops = 0 the header is ignored, so a visitor cannot pick their own rate-limit bucket.
 */
export function clientIp(headers: Headers, hops = 1): string {
  if (hops <= 0) return 'unknown';
  const parts = (headers.get('x-forwarded-for') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const ip = parts[parts.length - hops] ?? parts[0] ?? 'unknown';
  return /^[0-9a-fA-F:.]{3,45}$/.test(ip) ? ip : 'unknown';
}

export const trustedHops = (env: Record<string, string | undefined> = process.env): number => {
  const n = Number(env.TRUSTED_PROXY_HOPS ?? '1');
  return Number.isInteger(n) && n >= 0 && n <= 5 ? n : 1;
};

export const MAX_BODY_BYTES = 40_000;

/** Reads a JSON body with a hard size cap, even without a Content-Length header. */
export async function readJson(req: Request, maxBytes = MAX_BODY_BYTES): Promise<{ ok: true; value: unknown } | { ok: false; response: Response }> {
  const type = req.headers.get('content-type') ?? '';
  if (!type.toLowerCase().startsWith('application/json')) return { ok: false, response: apiError('invalid', 415) };
  const declared = Number(req.headers.get('content-length') ?? '0');
  if (declared > maxBytes) return { ok: false, response: apiError('too_large', 413) };
  const text = await req.text();
  if (new TextEncoder().encode(text).length > maxBytes) return { ok: false, response: apiError('too_large', 413) };
  try { return { ok: true, value: JSON.parse(text) }; } catch { return { ok: false, response: apiError('invalid', 400) }; }
}

/** Zod errors become a short list of `path: message`, never the received value. */
export function zodProblems(error: z.ZodError): string[] {
  return error.issues.slice(0, 10).map((i) => `${i.path.join('.') || 'body'}: ${i.message}`.slice(0, 200));
}
