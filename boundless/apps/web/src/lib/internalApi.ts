import { createHash, createHmac, randomBytes } from 'node:crypto';

/**
 * Signed server-to-server calls to the Boundless internal API (apps/api). Same scheme as `signRequest` in the API:
 * hex(HMAC-SHA256(secret, `${timestampMs}\n${nonce}\n${METHOD}\n${pathAndQuery}\n${sha256hex(body)}`)), sent in
 * x-bnd-timestamp, x-bnd-nonce and x-bnd-signature. Server-side only: the secret never reaches the browser.
 */
export function signatureFor(secret: string, parts: { timestamp: string; nonce: string; method: string; pathAndQuery: string; body: string }): string {
  const bodyHash = createHash('sha256').update(parts.body).digest('hex');
  return createHmac('sha256', secret).update(`${parts.timestamp}\n${parts.nonce}\n${parts.method.toUpperCase()}\n${parts.pathAndQuery}\n${bodyHash}`).digest('hex');
}

export function signedHeaders(secret: string, method: string, pathAndQuery: string, body = '', now: number = Date.now(), nonce: string = randomBytes(16).toString('hex')): Record<string, string> {
  const timestamp = String(now);
  return { 'x-bnd-timestamp': timestamp, 'x-bnd-nonce': nonce, 'x-bnd-signature': signatureFor(secret, { timestamp, nonce, method, pathAndQuery, body }) };
}

export interface ApiResult<T> { ok: true; data: T }
export interface ApiFailure { ok: false; reason: 'not_configured' | 'unreachable' | 'bad_response' | 'status' }

/** GET a path on the internal API. Never throws: the website must keep working when the API is down. */
export async function apiGet<T>(pathAndQuery: string, parse: (raw: unknown) => T | null, revalidateSeconds = 120): Promise<ApiResult<T> | ApiFailure> {
  const base = process.env.BOUNDLESS_API_URL;
  const secret = process.env.INTERNAL_API_SECRET;
  if (!base || !secret || secret.length < 32) return { ok: false, reason: 'not_configured' };
  try {
    const res = await fetch(`${base.replace(/\/$/, '')}${pathAndQuery}`, {
      method: 'GET',
      headers: { accept: 'application/json', ...signedHeaders(secret, 'GET', pathAndQuery) },
      signal: AbortSignal.timeout(4000),
      next: { revalidate: revalidateSeconds },
    } as RequestInit);
    if (!res.ok) return { ok: false, reason: 'status' };
    const parsed = parse(await res.json());
    return parsed === null ? { ok: false, reason: 'bad_response' } : { ok: true, data: parsed };
  } catch {
    return { ok: false, reason: 'unreachable' };
  }
}
