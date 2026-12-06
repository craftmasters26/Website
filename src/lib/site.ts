/**
 * Single source of truth for the site's public address.
 *
 * Set VITE_SITE_URL (e.g. https://boundlessproductions.org) in the .env used when
 * you run `npm run build` on the VPS. Switching to your real domain later =
 * change that one value, rebuild.
 */
const raw = (import.meta.env.VITE_SITE_URL as string | undefined)?.trim();
export const SITE_URL = (raw || "https://boundlessproductions.org").replace(/\/+$/, "");
export const SITE_HOST = new URL(SITE_URL).host;

/**
 * Each product lives under a path on the main domain: boundlessproductions.org/Product.
 * Change VITE_BLEACHDEX_URL if the address ever moves.
 */
const rawBleachdex = (import.meta.env.VITE_BLEACHDEX_URL as string | undefined)?.trim();
export const BLEACHDEX_URL = (rawBleachdex || "https://boundlessproductions.org/bleachdex").replace(/\/+$/, "");
export const BLEACHDEX_HOST = new URL(BLEACHDEX_URL).host;

/** Public studio contact address. Optional: set VITE_CONTACT_EMAIL and it appears on the Contact page. */
export const CONTACT_EMAIL = ((import.meta.env.VITE_CONTACT_EMAIL as string | undefined) ?? "").trim();

/** Boundless (the Discord admin bot) lives at boundlessproductions.org/boundless, the same way BleachDex lives at /bleachdex. */
const rawBoundless = (import.meta.env.VITE_BOUNDLESS_URL as string | undefined)?.trim();
export const BOUNDLESS_URL = (rawBoundless || "https://boundlessproductions.org/boundless").replace(/\/+$/, "");

/** Permissions the modules need (moderation, anti-nuke restore, tickets, logs, voice tools) and nothing more. Not Administrator. Same bits as the bot's invite. */
const BOUNDLESS_BITS = [0, 1, 2, 4, 5, 6, 7, 10, 11, 13, 14, 15, 16, 18, 20, 24, 27, 28, 29, 34, 38, 40] as const;
const DEFAULT_BOUNDLESS_PERMISSIONS = BOUNDLESS_BITS.reduce((acc, bit) => acc | (BigInt(1) << BigInt(bit)), BigInt(0)).toString();

/** The Boundless community and support server. */
export const BOUNDLESS_SERVER_INVITE = "https://discord.gg/unmtvJxR9h";

/**
 * The Boundless Bot's Discord application (client) ID. Paste it between the quotes, or set VITE_BOUNDLESS_CLIENT_ID in the
 * environment. Discord Developer Portal -> your application -> General Information -> Application ID.
 * Until one is set, "Add to Discord" opens the support server so the button is never dead.
 */
const BOUNDLESS_CLIENT_ID = "1566035316312121387";

/** Discord "Add to Discord" link for the Boundless bot. */
export function boundlessInviteUrl(): string {
  const id = (((import.meta.env.VITE_BOUNDLESS_CLIENT_ID as string | undefined) ?? "").trim() || BOUNDLESS_CLIENT_ID).trim();
  if (!/^\d{15,22}$/.test(id)) return BOUNDLESS_SERVER_INVITE;
  const p = new URLSearchParams({ client_id: id, permissions: ((import.meta.env.VITE_BOUNDLESS_PERMISSIONS as string | undefined) ?? "").trim() || DEFAULT_BOUNDLESS_PERMISSIONS, scope: "bot applications.commands" });
  return `https://discord.com/oauth2/authorize?${p.toString()}`;
}
