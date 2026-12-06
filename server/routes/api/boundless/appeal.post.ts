/**
 * POST /api/boundless/appeal: the Boundless Bot blacklist appeal form.
 * Tries the bot's internal API first (so the appeal shows up in the staff panel) and falls back to the Discord
 * webhook, so an appeal is never silently lost. Honeypot field and a per-IP rate limit.
 */
import { defineEventHandler, getRequestIP, readBody, setResponseStatus } from "h3";
import { allow, clip, postToBotApi, sendWebhook, webhookUrl } from "../../../../src/lib/boundless/intake.server";

const SNOWFLAKE = /^\d{17,20}$/;

export default defineEventHandler(async (event) => {
  const ip = getRequestIP(event, { xForwardedFor: true }) ?? "unknown";
  if (!allow(`appeal:${ip}`, 5, 60 * 60 * 1000)) {
    setResponseStatus(event, 429);
    return { ok: false, error: "Too many appeals from this connection. Please try again later." };
  }

  const body = (await readBody(event).catch(() => ({}))) as Record<string, unknown>;
  if (clip(body.website, 50)) return { ok: true }; // honeypot: pretend success

  const userId = clip(body.userId, 30);
  const serverId = clip(body.serverId, 30);
  const reason = clip(body.reason, 2000);
  const contact = clip(body.contact, 120);
  const fields: Record<string, true> = {};
  if (!SNOWFLAKE.test(userId)) fields.userId = true;
  if (serverId && !SNOWFLAKE.test(serverId)) fields.serverId = true;
  if (reason.length < 30) fields.reason = true;
  if (Object.keys(fields).length > 0) {
    setResponseStatus(event, 400);
    return { ok: false, error: "Please check the highlighted fields.", fields };
  }

  if (await postToBotApi("/v1/appeals", { userId, serverId: serverId || null, reason })) return { ok: true };

  if (!webhookUrl()) {
    setResponseStatus(event, 503);
    return { ok: false, error: "Appeals are not available right now. Please open a ticket in our Discord server." };
  }
  const ok = await sendWebhook("Boundless Bot appeal", {
    title: "Blacklist appeal",
    description: reason,
    color: 0xd97706,
    fields: [
      { name: "User ID", value: userId, inline: true },
      { name: "Server ID", value: serverId || "none", inline: true },
      { name: "Contact", value: contact || "none given", inline: true },
    ],
  });
  if (!ok) {
    setResponseStatus(event, 502);
    return { ok: false, error: "Could not send your appeal. Please open a ticket in our Discord server." };
  }
  return { ok: true };
});
