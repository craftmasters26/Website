export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i <= 0) continue;
    const name = part.slice(0, i).trim();
    if (!(name in out)) out[name] = part.slice(i + 1).trim();
  }
  return out;
}

export interface CookieOptions { maxAge?: number; httpOnly?: boolean; secure?: boolean; sameSite?: 'Lax' | 'Strict'; path?: string }

const SAFE_VALUE = /^[A-Za-z0-9._~-]*$/;

/** Throws on a value that could break out of the header, so a bug can never inject a second cookie or header. */
export function serializeCookie(name: string, value: string, o: CookieOptions = {}): string {
  if (!/^[A-Za-z0-9_-]+$/.test(name) || !SAFE_VALUE.test(value)) throw new Error('unsafe cookie');
  const parts = [`${name}=${value}`, `Path=${o.path ?? '/'}`, `SameSite=${o.sameSite ?? 'Lax'}`];
  if (o.httpOnly !== false) parts.push('HttpOnly');
  if (o.secure) parts.push('Secure');
  if (o.maxAge !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(o.maxAge))}`);
  return parts.join('; ');
}

/** `__Host-` cookies (HTTPS only, no Domain, Path=/) in production; plain names on http://localhost. */
export function cookieNames(secure: boolean): { session: string; oauth: string } {
  return secure ? { session: '__Host-bnd_session', oauth: '__Host-bnd_oauth' } : { session: 'bnd_session', oauth: 'bnd_oauth' };
}
