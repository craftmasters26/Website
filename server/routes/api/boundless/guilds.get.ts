/**
 * GET /api/boundless/guilds: the Discord servers the signed-in user can manage, and whether Boundless is in each.
 * The Discord token stays on the server. The bot's access check is the authority once the bot is in a server.
 */
import { defineEventHandler, setResponseHeader, setResponseStatus } from "h3";
import { auth } from "@/lib/auth/server";
import { apiGet } from "../../../../src/lib/boundless/internal-api.server";

type Guild = { id: string; name: string; icon: string | null; owner: boolean; permissions: string };
export type BotState = "installed" | "absent" | "unknown";

const MANAGE = 0x8n | 0x20n; // Administrator | Manage Server
const cache = new Map<string, { at: number; body: unknown }>();

export default defineEventHandler(async (event) => {
  setResponseHeader(event, "cache-control", "no-store");
  const headers = event.req.headers;
  const session = await auth.api.getSession({ headers }).catch(() => null);
  if (!session) {
    setResponseStatus(event, 401);
    return { ok: false, reason: "signed_out" };
  }
  const hit = cache.get(session.user.id);
  if (hit && Date.now() - hit.at < 60_000) return hit.body;

  const accounts = await auth.api.listUserAccounts({ headers }).catch(() => []);
  const account = accounts.find((a) => a.providerId === "boundless-discord") ?? accounts.find((a) => a.providerId === "discord");
  const token = account ? await auth.api.getAccessToken({ body: { accountId: account.id }, headers }).catch(() => null) : null;
  const discord = (path: string) =>
    fetch(`https://discord.com/api/v10${path}`, {
      headers: { authorization: `Bearer ${token?.accessToken}` },
      signal: AbortSignal.timeout(5000),
    }).catch(() => null);

  if (!account || !token?.accessToken) {
    setResponseStatus(event, 403);
    return { ok: false, reason: "reauth" };
  }
  const listRes = await discord("/users/@me/guilds");
  if (listRes?.status === 401 || listRes?.status === 403) {
    setResponseStatus(event, 403);
    return { ok: false, reason: "reauth" };
  }
  if (!listRes?.ok) {
    setResponseStatus(event, 502);
    return { ok: false, reason: "discord" };
  }
  const managed = ((await listRes.json()) as Guild[]).filter((g) => g.owner || (BigInt(g.permissions) & MANAGE) !== 0n);

  const guilds: Array<{ id: string; name: string; icon: string | null; bot: BotState }> = [];
  for (let i = 0; i < managed.length; i += 5) {
    const batch = await Promise.all(
      managed.slice(i, i + 5).map(async (g) => {
        const res = await apiGet(`/v1/guilds/${g.id}/access/${account.accountId}`, (raw) => raw as object);
        // 404 = the bot cannot see the server. Any other failure is an outage, not "not installed".
        const bot: BotState = res.ok ? "installed" : res.status === 404 ? "absent" : "unknown";
        return { id: g.id, name: g.name, icon: g.icon, bot };
      }),
    );
    guilds.push(...batch);
  }
  guilds.sort((a, b) => Number(b.bot === "installed") - Number(a.bot === "installed") || a.name.localeCompare(b.name));
  const body = { ok: true, guilds };
  if (guilds.every((g) => g.bot !== "unknown")) cache.set(session.user.id, { at: Date.now(), body });
  return body;
});
