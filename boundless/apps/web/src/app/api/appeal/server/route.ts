import { authenticate } from '@/lib/api/handlers';
import { apiError, json } from '@/lib/api/http';
import { run } from '@/lib/api/run';
import { signedHeaders } from '@/lib/internalApi';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * A banned member's appeal to one server. The person must be signed in with Discord: the user id sent to the bot is the
 * session's, never one typed into the form, so nobody can appeal for somebody else. The bot checks the ban itself.
 */
export const POST = (req: Request) => run(async (deps) => {
  const a = await authenticate(deps, req, true);
  if (a instanceof Response) return a;
  let raw: Record<string, unknown> = {};
  try { const text = await req.text(); if (text.length > 10_000) return apiError('invalid', 413); raw = JSON.parse(text) as Record<string, unknown>; } catch { return apiError('invalid', 400); }
  const serverId = String(raw.serverId ?? '').trim();
  const text = String(raw.text ?? '').trim();
  if (!/^\d{17,20}$/.test(serverId) || text.length < 30 || text.length > 1000) return apiError('invalid', 400);
  const base = process.env.BOUNDLESS_API_URL, secret = process.env.INTERNAL_API_SECRET;
  if (!base || !secret || secret.length < 32) return json({ error: 'unavailable' }, 503);
  const path = `/v1/guilds/${serverId}/ban-appeals`;
  const body = JSON.stringify({ userId: a.session.userId, text });
  try {
    const res = await fetch(`${base.replace(/\/$/, '')}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...signedHeaders(secret, 'POST', path, body) }, body, signal: AbortSignal.timeout(12_000) });
    const out = (await res.json().catch(() => ({}))) as { reason?: string };
    if (res.status === 202) return json({ ok: true }, 202);
    if (res.status === 404) return json({ error: 'no_server' }, 404);
    if (res.status === 409) return json({ error: typeof out.reason === 'string' ? out.reason : 'failed' }, 409);
    return json({ error: 'unavailable' }, 503);
  } catch { return json({ error: 'unavailable' }, 503); }
});
