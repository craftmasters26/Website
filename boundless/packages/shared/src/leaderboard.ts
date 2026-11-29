/**
 * Part 9B: rules for the public leaderboard (vanity slug, join invite, page shape). Pure, shared by the bot, the internal API and the website.
 */

export const LB_LIMITS = {
  slugMin: 3,
  slugMax: 32,
  /** Members per public page. */
  pageSize: 50,
  /** Deepest page the public site serves (stops scrapers from walking the whole table). */
  maxPage: 200,
} as const;

/** Words nobody can claim: site routes, system words and anything that could pass for the project itself. Lower case. */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  'id', 'api', 'admin', 'administrator', 'dashboard', 'login', 'logout', 'auth', 'oauth', 'callback', 'features', 'feature', 'guide',
  'commands', 'command', 'changelog', 'status', 'security', 'appeal', 'appeals', 'reputation', 'support', 'terms', 'privacy', 'cookies',
  'legal', 'docs', 'doc', 'about', 'help', 'discord', 'everyone', 'here', 'www', 'static', 'assets', 'favicon', 'robots', 'sitemap',
  'leaderboard', 'leaderboards', 'settings', 'premium', 'pricing', 'plans', 'billing', 'invite', 'invites', 'add', 'bot', 'bots', 'staff',
  'null', 'undefined', 'new', 'edit', 'delete', 'me', 'search', 'public', 'health', 'metrics', 'rss', 'feed', 'home', 'index', 'app',
  'vanity', 'free', 'mod', 'mods', 'moderator', 'owner', 'official', 'system', 'root', 'test', 'demo', 'server', 'servers', 'user', 'users',
]);

export type SlugProblem = 'length' | 'format' | 'numeric' | 'reserved';

/** Trims and lower-cases. Nothing else is rewritten, so what the admin sees is what gets stored. */
export function normalizeSlug(input: string): string {
  return input.trim().toLowerCase();
}

const SLUG_FORMAT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Null when the slug is allowed. Letters, digits and single hyphens only, 3 to 32 long, not all digits, not reserved, not containing "boundless". */
export function slugProblem(slug: string): SlugProblem | null {
  if (slug.length < LB_LIMITS.slugMin || slug.length > LB_LIMITS.slugMax) return 'length';
  if (!SLUG_FORMAT.test(slug)) return 'format';
  if (/^\d+$/.test(slug)) return 'numeric';
  if (RESERVED_SLUGS.has(slug) || slug.includes('boundless')) return 'reserved';
  return null;
}

/**
 * Accepts an invite code or a link on discord.gg, discord.com/invite or discordapp.com/invite and returns the canonical
 * `https://discord.gg/code`, or null. Never fetches anything and never keeps any other URL.
 */
export function parseInviteUrl(input: string): string | null {
  const text = input.trim();
  const code = /^[A-Za-z0-9-]{2,32}$/;
  if (code.test(text)) return `https://discord.gg/${text}`;
  const m = /^(?:https?:\/\/)?(?:www\.)?(?:discord\.gg|discord(?:app)?\.com\/invite)\/([A-Za-z0-9-]{2,32})\/?(?:[?#].*)?$/i.exec(text);
  return m ? `https://discord.gg/${m[1] as string}` : null;
}

export interface LeaderboardSettingsView {
  isPublic: boolean;
  vanitySlug: string | null;
  joinInvite: string | null;
  showJoin: boolean;
}

export const DEFAULT_LEADERBOARD_SETTINGS: LeaderboardSettingsView = { isPublic: false, vanitySlug: null, joinInvite: null, showJoin: false };

export interface PublicLeaderboardRow {
  rank: number;
  userId: string;
  xp: number;
  level: number;
}

/** What the website gets. `joinUrl` is only set when the server turned the Join button on. Opted-out members never appear. */
export interface PublicLeaderboard {
  guildId: string;
  slug: string | null;
  joinUrl: string | null;
  page: number;
  pageSize: number;
  total: number;
  pages: number;
  rows: PublicLeaderboardRow[];
}

/** The page number to serve: whole, at least 1, at most the public maximum. */
export function clampPage(page: number): number {
  if (!Number.isFinite(page)) return 1;
  return Math.min(LB_LIMITS.maxPage, Math.max(1, Math.floor(page)));
}
