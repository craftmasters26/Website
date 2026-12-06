import { signedHeaders } from "./internal-api.server";

/**
 * Shared plumbing for the Boundless Bot contact and appeal forms.
 * Delivery: a private Discord channel through an incoming webhook, the same way the Boundless Productions
 * partnership form works (BOUNDLESS_WEBHOOK_URL, falling back to CONTACT_WEBHOOK_URL). Appeals are also offered to the
 * bot's internal API first when it is configured and has the route, so they can land in the staff panel.
 */

export const clip = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

const buckets = new Map<string, number[]>();

/** Small in-memory per-key limiter: true when the call is allowed. */
export function allow(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    buckets.set(key, recent);
    return false;
  }
  recent.push(now);
  buckets.set(key, recent);
  return true;
}

export function webhookUrl(): string {
  return (process.env.BOUNDLESS_WEBHOOK_URL || process.env.CONTACT_WEBHOOK_URL || "").trim();
}

export interface Embed {
  title: string;
  description: string;
  color: number;
  fields: Array<{ name: string; value: string; inline?: boolean }>;
}

/** Posts an embed to the webhook. Returns false on any failure. */
export async function sendWebhook(username: string, embed: Embed): Promise<boolean> {
  const url = webhookUrl();
  if (!url) return false;
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      username,
      allowed_mentions: { parse: [] },
      embeds: [{ ...embed, timestamp: new Date().toISOString() }],
    }),
    signal: AbortSignal.timeout(6000),
  }).catch(() => null);
  return Boolean(res && res.ok);
}

/** Signed POST to the bot's internal API. true = accepted, false = not configured, missing route or down (use the webhook). */
export async function postToBotApi(path: string, payload: unknown): Promise<boolean> {
  const base = process.env.BOUNDLESS_API_URL;
  const secret = process.env.INTERNAL_API_SECRET;
  if (!base || !secret || secret.length < 32) return false;
  const body = JSON.stringify(payload);
  try {
    const res = await fetch(`${base.replace(/\/$/, "")}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...signedHeaders(secret, "POST", path, body) },
      body,
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
