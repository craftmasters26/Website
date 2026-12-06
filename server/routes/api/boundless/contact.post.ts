/**
 * POST /api/boundless/contact: the Boundless Bot contact form. Forwards the message to the private Discord channel
 * behind the webhook (BOUNDLESS_WEBHOOK_URL, or CONTACT_WEBHOOK_URL which the partnership form already uses).
 * Honeypot field and a per-IP rate limit.
 */
import { defineEventHandler, getRequestIP, readBody, setResponseStatus } from "h3";
import { allow, clip, sendWebhook, webhookUrl } from "../../../../src/lib/boundless/intake.server";

export default defineEventHandler(async (event) => {
  if (!webhookUrl()) {
    setResponseStatus(event, 503);
    return { ok: false, error: "The contact form is not available right now. Please use our Discord server." };
  }
  const ip = getRequestIP(event, { xForwardedFor: true }) ?? "unknown";
  if (!allow(`contact:${ip}`, 3, 10 * 60 * 1000)) {
    setResponseStatus(event, 429);
    return { ok: false, error: "Too many messages. Please try again in a few minutes." };
  }

  const body = (await readBody(event).catch(() => ({}))) as Record<string, unknown>;
  if (clip(body.website, 50)) return { ok: true }; // honeypot: pretend success

  const name = clip(body.name, 80);
  const email = clip(body.email, 120);
  const topic = clip(body.topic, 40) || "General";
  const serverId = clip(body.serverId, 22);
  const message = clip(body.message, 1500);
  if (!name || message.length < 10 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    setResponseStatus(event, 400);
    return { ok: false, error: "Please fill in your name, a valid email and a message (10+ characters)." };
  }
  if (serverId && !/^\d{17,20}$/.test(serverId)) {
    setResponseStatus(event, 400);
    return { ok: false, error: "The server ID should be 17 to 20 digits, or leave it empty." };
  }

  const ok = await sendWebhook("Boundless Bot contact", {
    title: `Boundless Bot: ${topic}`,
    description: message,
    color: 0x0959d4,
    fields: [
      { name: "Name", value: name, inline: true },
      { name: "Email", value: email, inline: true },
      ...(serverId ? [{ name: "Server ID", value: serverId, inline: true }] : []),
    ],
  });
  if (!ok) {
    setResponseStatus(event, 502);
    return { ok: false, error: "Could not send your message. Please use our Discord server instead." };
  }
  return { ok: true };
});
