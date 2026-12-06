import { clientIp, trustedHops } from './api/http';
import { isAllowedOrigin } from './security/origin';
import { signedHeaders } from './internalApi';

type Parsed = { ok: true; payload: Record<string, unknown> } | { ok: false; fields: Record<string, true> };
export interface IntakeOptions {
  /** Path on the bot API, e.g. /v1/appeals. */
  path: string;
  allow: (key: string) => boolean;
  parse: (raw: Record<string, unknown>) => Parsed;
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
  /**
   * Fallback delivery to a private Discord channel (incoming webhook) when the bot API is not configured, has no such
   * route, or is down. Uses BOUNDLESS_INTAKE_WEBHOOK_URL, then CONTACT_WEBHOOK_URL (the same webhook the website's forms use).
   */
  embed?: (payload: Record<string, unknown>) => { title: string; description: string; fields: Array<{ name: string; value: string; inline?: boolean }> };
}

const json = (body: unknown, status: number) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

/**
 * Public forms (appeal, report): same-site Origin, a rate limit keyed by the address read from the RIGHT of x-forwarded-for (the
 * left side is whatever the visitor typed), a small body, validation, then a signed POST to the bot API. Says "unavailable" honestly
 * when the bot API is not configured or does not know the route, instead of pretending to deliver.
 */
export async function handleIntake(request: Request, opts: IntakeOptions): Promise<Response> {
  const env = opts.env ?? process.env;
  const siteUrl = (env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  if (!isAllowedOrigin(request.headers.get('origin'), request.headers.get('host'), siteUrl)) return json({ error: 'forbidden' }, 403);
  if (!opts.allow(clientIp(request.headers, trustedHops(env)))) return json({ error: 'rate_limited' }, 429);

  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > 10_000) return json({ error: 'too_large' }, 413);
  let raw: unknown;
  try {
    const text = await request.text();
    if (text.length > 10_000) return json({ error: 'too_large' }, 413);
    raw = JSON.parse(text);
  } catch { return json({ error: 'invalid' }, 400); }
  const obj = (typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const parsed = opts.parse(obj);
  if (!parsed.ok) return json({ error: 'invalid', fields: parsed.fields }, 400);

  const fetchFn = opts.fetchFn ?? fetch;
  const viaWebhook = async (): Promise<Response> => {
    const url = (env.BOUNDLESS_INTAKE_WEBHOOK_URL || env.CONTACT_WEBHOOK_URL || '').trim();
    if (!opts.embed || !url) return json({ error: 'unavailable' }, 503);
    try {
      const e = opts.embed(parsed.payload);
      const res = await fetchFn(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'Boundless Bot', allowed_mentions: { parse: [] }, embeds: [{ ...e, color: 0x0959d4, timestamp: new Date().toISOString() }] }), signal: AbortSignal.timeout(6000) });
      return res.ok ? json({ ok: true }, 202) : json({ error: 'failed' }, 502);
    } catch { return json({ error: 'unavailable' }, 503); }
  };

  const base = env.BOUNDLESS_API_URL, secret = env.INTERNAL_API_SECRET;
  if (!base || !secret || secret.length < 32) return viaWebhook();
  const payload = JSON.stringify(parsed.payload);
  try {
    const res = await fetchFn(`${base.replace(/\/$/, '')}${opts.path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...signedHeaders(secret, 'POST', opts.path, payload) }, body: payload, signal: AbortSignal.timeout(5000) });
    if (res.status === 404 || res.status === 501 || res.status === 503) return viaWebhook();
    if (res.status === 400) return json({ error: 'invalid' }, 400);
    if (res.status === 429) return json({ error: 'rate_limited' }, 429);
    if (!res.ok) return json({ error: 'failed' }, 502);
    return json({ ok: true }, 202);
  } catch { return viaWebhook(); }
}
