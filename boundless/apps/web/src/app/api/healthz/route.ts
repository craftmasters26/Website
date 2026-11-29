export const dynamic = 'force-dynamic';

/** Liveness for the container health check and uptime monitors. Touches nothing else on purpose: it answers even when the bot API is down. */
export function GET(): Response {
  return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
