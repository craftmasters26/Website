/**
 * "Search anything" (Phase 7 item 3). Pure rules only: search types, limits, the settings, the safe-search decision and the
 * cleaning of text and links that come back from a provider (they are untrusted). The providers and the service live in the
 * bot (`apps/bot/src/search`). No zod here.
 */
export const SEARCH_TYPES = ['web', 'wiki', 'docs', 'images'] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];

export const SEARCH_LIMITS = {
  queryMin: 2,
  queryMax: 200,
  /** Results kept per search (one provider call asks for this many). */
  resultsMax: 10,
  perPage: 5,
  timeoutMs: 5_000,
  /** Identical searches are answered from Redis for this long, which protects the provider's quota. */
  cacheTtlSec: 600,
  /** One member: 5 searches per minute. One server: 40 per minute. */
  userMax: 5,
  userWindowMs: 60_000,
  guildMax: 40,
  guildWindowMs: 60_000,
  titleMax: 200,
  snippetMax: 300,
  urlMax: 500,
  /** A provider answer larger than this is thrown away. */
  responseMaxChars: 1_000_000,
} as const;

/** Sites that count as documentation for `type: docs`. The search is the web search limited to these. */
export const DOCS_SITES = [
  'developer.mozilla.org', 'docs.python.org', 'nodejs.org', 'learn.microsoft.com', 'docs.rs', 'doc.rust-lang.org', 'go.dev',
  'docs.oracle.com', 'kotlinlang.org', 'typescriptlang.org', 'react.dev', 'docs.docker.com', 'kubernetes.io', 'postgresql.org', 'discord.com', 'discordjs.guide',
] as const;

/** Wikipedia editions that match the bot's four languages. */
export const WIKI_HOSTS = { en: 'en.wikipedia.org', fr: 'fr.wikipedia.org', es: 'es.wikipedia.org', de: 'de.wikipedia.org' } as const;
export type WikiLang = keyof typeof WIKI_HOSTS;
export function wikiLangOf(language: string): WikiLang {
  return language in WIKI_HOSTS ? (language as WikiLang) : 'en';
}

export interface SearchResult {
  title: string;
  /** Always an https link, already safe to put inside a Markdown link. */
  url: string;
  snippet: string;
  /** For image searches: the picture to show (https). */
  image?: string;
}

export interface SearchSettings {
  /** The server's rule. On means results are filtered and a member cannot switch it off. */
  safeSearch: boolean;
  defaultType: SearchType;
}
export const DEFAULT_SEARCH_SETTINGS: SearchSettings = { safeSearch: true, defaultType: 'web' };

export function isSearchType(v: unknown): v is SearchType {
  return typeof v === 'string' && (SEARCH_TYPES as readonly string[]).includes(v);
}

export function searchSettingsOf(raw: unknown): SearchSettings {
  const r = (raw ?? {}) as { safeSearch?: unknown; defaultType?: unknown };
  return {
    safeSearch: typeof r.safeSearch === 'boolean' ? r.safeSearch : DEFAULT_SEARCH_SETTINGS.safeSearch,
    defaultType: isSearchType(r.defaultType) ? r.defaultType : DEFAULT_SEARCH_SETTINGS.defaultType,
  };
}

/**
 * Safe search is on when the server wants it, when the member asks for it, or when the search is for images in a channel that is
 * not age-restricted. Images in an age-restricted channel follow the server setting. Nobody can switch off a server's rule.
 */
export function effectiveSafe(input: { serverSafe: boolean; requested: boolean | null; type: SearchType; channelNsfw: boolean }): boolean {
  if (input.serverSafe || input.requested === true) return true;
  return input.type === 'images' && !input.channelNsfw;
}

export function normalizeQuery(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function docsQuery(query: string): string {
  return `${query} (${DOCS_SITES.map((s) => `site:${s}`).join(' OR ')})`;
}

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#039;': "'", '&#39;': "'", '&nbsp;': ' ' };

/** Plain text from a provider: tags removed, entities decoded, Markdown and mentions neutralized, cut to `max`. */
export function cleanSearchText(text: unknown, max: number): string {
  if (typeof text !== 'string') return '';
  let s = text.replace(/<[^>]*>/g, '').replace(/&(?:amp|lt|gt|quot|nbsp|#0?39);/g, (e) => ENTITIES[e] ?? e);
  // eslint-disable-next-line no-control-regex
  s = s.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/[\\*_~|`>[\]]/g, (c) => `\\${c}`).replace(/@/g, '@\u200b').replace(/<(?=[@#:a])/g, '<\u200b');
  return s.length > max ? `${s.slice(0, Math.max(0, max - 1)).trimEnd()}…` : s;
}

/** An https link that is safe inside `[text](url)`, or null. Plain http, other schemes and links with a password are refused. */
export function safeResultUrl(text: unknown): string | null {
  if (typeof text !== 'string' || text.length > SEARCH_LIMITS.urlMax) return null;
  try {
    const url = new URL(text.trim());
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return url.toString().replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\s/g, '%20');
  } catch {
    return null;
  }
}
