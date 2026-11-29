import { cookieNames, serializeCookie } from './cookies';
import { SESSION_LIMITS } from './session';

interface CookieDeps { secure: boolean }

export function sessionCookieHeader(deps: CookieDeps, id: string): string {
  return serializeCookie(cookieNames(deps.secure).session, id, { maxAge: SESSION_LIMITS.idleSeconds, secure: deps.secure, sameSite: 'Lax', httpOnly: true });
}

export function clearCookieHeader(name: string, secure: boolean): string {
  return serializeCookie(name, '', { maxAge: 0, secure, sameSite: 'Lax', httpOnly: true });
}
