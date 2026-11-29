export interface ErrorReport { time: string; name: string; message: string; digest?: string; method: string; path: string; routeType: string; release: string }

const DISCORD_TOKEN = /[A-Za-z0-9_-]{23,28}\.[A-Za-z0-9_-]{6,7}\.[A-Za-z0-9_-]{27,}/g;

/** Removes anything that could be a secret or a person from an error message before it is logged or sent anywhere. */
export function scrub(text: string): string {
  return text.replace(DISCORD_TOKEN, '[token]').replace(/Bearer\s+\S+/gi, 'Bearer [token]').replace(/\b\d{17,20}\b/g, '[id]').replace(/([?&][^=\s&]+)=[^\s&]*/g, '$1=[x]').slice(0, 300);
}

/** Only the route (no query string, ids replaced), the method and a scrubbed message. No headers, cookies, bodies or users. */
export function buildErrorReport(err: unknown, request: { path: string; method: string }, context: { routeType?: string }, now: Date = new Date(), release: string = process.env.RELEASE ?? 'dev'): ErrorReport {
  const e = err instanceof Error ? err : new Error(typeof err === 'string' ? err : 'unknown error');
  const digest = (err as { digest?: unknown } | null)?.digest;
  return {
    time: now.toISOString(), name: e.name.slice(0, 60), message: scrub(e.message), ...(typeof digest === 'string' ? { digest: digest.slice(0, 40) } : {}),
    method: request.method.slice(0, 10), path: (request.path.split('?')[0] ?? '').replace(/\d{15,22}/g, ':id').slice(0, 200), routeType: (context.routeType ?? 'unknown').slice(0, 30), release,
  };
}

/** One JSON line on stderr (Docker keeps it), and, when ERROR_REPORT_URL is an https address, a POST of the same object. Never throws. */
export async function reportError(report: ErrorReport, env: Record<string, string | undefined> = process.env, fetchFn: typeof fetch = fetch): Promise<void> {
  console.error(JSON.stringify({ msg: 'request error', ...report }));
  const url = env.ERROR_REPORT_URL;
  if (!url || !url.startsWith('https://')) return;
  try {
    await fetchFn(url, { method: 'POST', headers: { 'content-type': 'application/json', ...(env.ERROR_REPORT_TOKEN ? { authorization: `Bearer ${env.ERROR_REPORT_TOKEN}` } : {}) }, body: JSON.stringify({ service: 'boundless-web', ...report }), signal: AbortSignal.timeout(3000) });
  } catch { /* reporting must never break a request */ }
}
