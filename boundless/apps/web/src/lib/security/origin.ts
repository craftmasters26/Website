/**
 * CSRF layer one: a state-changing request must come from this site. Browsers always send `Origin` on POST, so a missing
 * Origin is refused. The host must match the request host or the configured site URL. (Layer two is the per-session token.)
 */
export function isAllowedOrigin(origin: string | null, requestHost: string | null, siteUrl: string): boolean {
  if (!origin) return false;
  let host: string;
  try { host = new URL(origin).host.toLowerCase(); } catch { return false; }
  let siteHost = '';
  try { siteHost = new URL(siteUrl).host.toLowerCase(); } catch { /* no site URL configured */ }
  return host === (requestHost ?? '').toLowerCase() || (siteHost !== '' && host === siteHost);
}
