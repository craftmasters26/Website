import type { Locale } from './i18n/config';
import { BASE_PATH } from './basePath';

/** The public origin only (https://boundlessproductions.org). Join it with pagePath()/docsHref(), which already carry the base path. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
/** The Boundless community and support server. */
export const SUPPORT_INVITE = process.env.NEXT_PUBLIC_SUPPORT_INVITE || 'https://discord.gg/unmtvJxR9h';
export const BOT_NAME = 'Boundless Bot';
export const PRODUCTIONS_NAME = 'Boundless Productions';

/**
 * The Boundless Bot's Discord application (client) ID. Paste it between the quotes, or set NEXT_PUBLIC_DISCORD_CLIENT_ID at
 * build time. Discord Developer Portal -> your application -> General Information -> Application ID.
 * Until one is set, "Add to Discord" opens the support server, so the button is never dead.
 */
const DEFAULT_CLIENT_ID = '';

/** Every public page slug under /{locale}. The empty string is the home page. Used by the sitemap, the footer and the tests. */
export const PAGE_SLUGS = ['', 'features', 'guide', 'commands', 'changelog', 'status', 'security', 'appeal', 'reputation', 'support', 'terms', 'privacy', 'cookies', 'legal-notice'] as const;
export type PageSlug = (typeof PAGE_SLUGS)[number];

/** Full path as the browser sees it, base path included: use for every href, canonical and sitemap URL. */
export function pagePath(locale: Locale, slug: PageSlug | string = ''): string {
  return slug ? `${BASE_PATH}/${locale}/${slug}` : `${BASE_PATH}/${locale}`;
}

/**
 * Permissions asked at invite time: what the modules need (moderation, anti-nuke restore, tickets, logs, voice tools), and nothing
 * more. Not Administrator. Override with NEXT_PUBLIC_DISCORD_PERMISSIONS (a decimal bitfield) if the bot's needs change.
 */
const INVITE_BITS = [0, 1, 2, 4, 5, 6, 7, 10, 11, 13, 14, 15, 16, 18, 20, 24, 27, 28, 29, 34, 38, 40] as const;
export const DEFAULT_INVITE_PERMISSIONS = INVITE_BITS.reduce((acc, bit) => acc | (1n << BigInt(bit)), 0n).toString();

export function addToDiscordUrl(clientId: string | undefined = process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID || DEFAULT_CLIENT_ID, permissions: string | undefined = process.env.NEXT_PUBLIC_DISCORD_PERMISSIONS): string {
  if (!clientId || !/^\d{15,22}$/.test(clientId)) return SUPPORT_INVITE;
  const perms = permissions && /^\d+$/.test(permissions) ? permissions : DEFAULT_INVITE_PERMISSIONS;
  const params = new URLSearchParams({ client_id: clientId, permissions: perms, scope: 'bot applications.commands' });
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}
