/** Browser-side calls to this site's own API. Every state-changing call carries the session's CSRF token. Same-origin only. */
import { withBase } from '@/lib/basePath';

export interface ApiOk<T> { ok: true; status: number; data: T }
export interface ApiFail { ok: false; status: number; error: string; body: Record<string, unknown> }

export async function apiFetch<T>(path: string, init: { method?: 'GET' | 'POST'; csrf?: string; body?: unknown } = {}): Promise<ApiOk<T> | ApiFail> {
  try {
    const res = await fetch(withBase(path), {
      method: init.method ?? 'GET', credentials: 'same-origin', cache: 'no-store',
      headers: { accept: 'application/json', ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(init.csrf ? { 'x-csrf-token': init.csrf } : {}) },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return res.ok ? { ok: true, status: res.status, data: body as T } : { ok: false, status: res.status, error: typeof body.error === 'string' ? body.error : 'failed', body };
  } catch {
    return { ok: false, status: 0, error: 'network', body: {} };
  }
}
