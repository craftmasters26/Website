/**
 * Boundless lives under one path of the company domain: https://boundlessproductions.org/boundless
 * Everything that builds a URL goes through here, so moving it (or serving it at the root) is one setting:
 * NEXT_PUBLIC_BASE_PATH ("" for the root, or "/boundless"). Next.js reads the same value for `basePath`.
 */
function clean(raw: string | undefined): string {
  const v = (raw ?? '/boundless').trim().replace(/\/+$/, '');
  if (v === '' || v === '/') return '';
  return v.startsWith('/') ? v : `/${v}`;
}

export const BASE_PATH = clean(process.env.NEXT_PUBLIC_BASE_PATH);

/** Puts the base path in front of an app-relative path ("/api/x" -> "/boundless/api/x"). Absolute URLs and paths already prefixed are left alone. */
export function withBase(path: string): string {
  if (!path.startsWith('/') || path.startsWith('//')) return path;
  if (BASE_PATH && (path === BASE_PATH || path.startsWith(`${BASE_PATH}/`) || path.startsWith(`${BASE_PATH}?`))) return path;
  return `${BASE_PATH}${path}`;
}

/** The reverse: "/boundless/en/features" -> "/en/features". */
export function stripBase(path: string): string {
  if (BASE_PATH && (path === BASE_PATH || path.startsWith(`${BASE_PATH}/`))) return path.slice(BASE_PATH.length) || '/';
  return path;
}
