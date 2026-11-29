import { cookies } from 'next/headers';
import { getDeps, type Deps } from '../api/deps';
import { cookieNames } from './cookies';
import type { SessionData } from './session';

/** The signed-in session for a server component, or null. Server components cannot set cookies, so ids are not rotated here. */
export async function getPageSession(): Promise<{ deps: Deps; id: string; session: SessionData } | null> {
  try {
    const deps = await getDeps();
    const jar = await cookies();
    const resolved = await deps.sessions.resolve(jar.get(cookieNames(deps.secure).session)?.value, { rotate: false });
    return resolved ? { deps, id: resolved.id, session: resolved.session } : null;
  } catch {
    return null;
  }
}
