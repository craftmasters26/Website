/**
 * Channel stats counters (Phase 7 items 4 and 5). Pure rules only: kinds, name templates, number formatting, social source
 * checks and the feed value format, so the bot, the dashboard (15C), the ChangeRequest processor (10C) and the social workers
 * (8D) agree. The zod schemas live in moduleConfigs.ts. Counters are stored in the module config of each server.
 */
export const COUNTER_LIMITS = {
  /** The template leaves room for the number inside Discord's 100-character channel name. */
  templateMax: 90,
  nameMax: 100,
  sourceMax: 100,
  /**
   * Discord allows 2 name edits per channel per 10 minutes. One edit per channel every 6 minutes can never exceed that,
   * even when two clusters or a restart shift the timing a little.
   */
  renameMinIntervalMs: 6 * 60_000,
  /** A guild is looked at again this long after its last pass (a little more than the rename interval). */
  guildIntervalMs: 6 * 60_000 + 30_000,
  /** How often each cluster looks for guilds that are due. */
  tickMs: 30_000,
  /** At most this many guilds are processed per tick per cluster (spreads the renames out). */
  guildsPerTick: 40,
  /** Servers bigger than this keep their human and bot counters unchanged (listing every member would be too heavy). */
  botScanMaxMembers: 30_000,
  /** A social count older than this is treated as stale and not shown. */
  feedMaxAgeMs: 24 * 3_600_000,
  feedTtlSec: 7 * 86_400,
  /** After a denied rename (missing permission) the counter is tried again this long after. */
  deniedBackoffMs: 3_600_000,
  /** After a failed rename (Discord error) the counter is tried again this long after. */
  failedBackoffMs: 60_000,
} as const;

export const BASIC_COUNTER_KINDS = ['members', 'humans', 'bots', 'online', 'boosts', 'channels', 'roles'] as const;
export type BasicCounterKind = (typeof BASIC_COUNTER_KINDS)[number];

/** Sources a social counter can follow. Each count is delivered by the Phase 8 workers (see `SocialCounterFeed` in the bot). */
export const SOCIAL_COUNTER_PROVIDERS = ['youtube', 'twitch', 'x', 'instagram', 'tiktok', 'bluesky', 'kick', 'reddit'] as const;
export type SocialCounterProvider = (typeof SOCIAL_COUNTER_PROVIDERS)[number];

export const COUNTER_FORMATS = ['full', 'compact'] as const;
export type CounterFormat = (typeof COUNTER_FORMATS)[number];

export const PROVIDER_LABELS: Record<SocialCounterProvider, string> = {
  youtube: 'YouTube',
  twitch: 'Twitch',
  x: 'X',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  bluesky: 'Bluesky',
  kick: 'Kick',
  reddit: 'Reddit',
};

/** The number a social counter shows. */
export const PROVIDER_METRIC: Record<SocialCounterProvider, 'subscribers' | 'followers' | 'members'> = {
  youtube: 'subscribers',
  twitch: 'followers',
  x: 'followers',
  instagram: 'followers',
  tiktok: 'followers',
  bluesky: 'followers',
  kick: 'followers',
  reddit: 'members',
};

export interface BasicCounter {
  id: string;
  channelId: string;
  kind: BasicCounterKind;
  template: string;
  format: CounterFormat;
  createdBy: string;
  createdAt: number;
}
export interface SocialCounter {
  id: string;
  channelId: string;
  provider: SocialCounterProvider;
  /** Normalized account name (see `normalizeSocialSource`). */
  source: string;
  template: string;
  format: CounterFormat;
  createdBy: string;
  createdAt: number;
}

export type TemplateIssue = 'empty' | 'too_long' | 'no_count' | 'unknown_placeholder';

/** A template is the channel name with `{count}` where the number goes, for example `Members: {count}`. */
export function validateTemplate(template: string): TemplateIssue[] {
  const text = template.trim();
  if (text.length === 0) return ['empty'];
  const issues: TemplateIssue[] = [];
  if (text.length > COUNTER_LIMITS.templateMax) issues.push('too_long');
  if (!text.includes('{count}')) issues.push('no_count');
  if ([...text.matchAll(/\{([^{}]*)\}/g)].some((m) => m[1] !== 'count')) issues.push('unknown_placeholder');
  return issues;
}

/** 1234 -> `1,234` (full) or `1.2K` (compact). Compact rounds down so 999999 never shows as `1000K`. */
export function formatCount(value: number, format: CounterFormat): string {
  const n = Math.max(0, Math.trunc(Number.isFinite(value) ? value : 0));
  if (format === 'full') return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const units: Array<[number, string]> = [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
  for (const [size, suffix] of units) {
    if (n >= size) {
      const tenths = Math.floor((n / size) * 10) / 10;
      return `${Number.isInteger(tenths) ? tenths.toFixed(0) : tenths.toFixed(1)}${suffix}`;
    }
  }
  return String(n);
}

/** The channel name for a value: the template with the number filled in, one line, at most 100 characters. */
export function renderCounterName(template: string, value: number, format: CounterFormat): string {
  const text = template.replace(/\{count\}/g, formatCount(value, format)).replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim();
  return [...text].slice(0, COUNTER_LIMITS.nameMax).join('');
}

/** Discord lower-cases text channel names and swaps spaces for dashes; this lets us compare a name with the one we wanted. */
export function sameChannelName(current: string, desired: string): boolean {
  const norm = (s: string): string => s.toLowerCase().replace(/[\s-]+/g, '-').trim();
  return norm(current) === norm(desired);
}

/** A short lowercase id for a counter (`a3f9k2`), easy to type in a command. */
export function newCounterId(random: () => number = Math.random): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let id = '';
  for (let i = 0; i < 6; i++) id += alphabet[Math.floor(random() * alphabet.length) % alphabet.length];
  return id;
}

const SOURCE_RULES: Record<SocialCounterProvider, { test: RegExp; lower: boolean; example: string }> = {
  youtube: { test: /^(UC[\w-]{22}|@[a-z0-9._-]{3,30})$/i, lower: false, example: '@channelname' },
  twitch: { test: /^[a-z0-9_]{4,25}$/, lower: true, example: 'streamername' },
  x: { test: /^[a-z0-9_]{1,15}$/, lower: true, example: 'accountname' },
  instagram: { test: /^[a-z0-9._]{1,30}$/, lower: true, example: 'accountname' },
  tiktok: { test: /^[a-z0-9._]{2,24}$/, lower: true, example: 'accountname' },
  bluesky: { test: /^(did:plc:[a-z0-9]{10,40}|[a-z0-9-]+(\.[a-z0-9-]+)+)$/, lower: true, example: 'name.bsky.social' },
  kick: { test: /^[a-z0-9_]{3,25}$/, lower: true, example: 'streamername' },
  reddit: { test: /^[a-z0-9_]{3,21}$/, lower: true, example: 'subredditname' },
};

export function sourceExample(provider: SocialCounterProvider): string {
  return SOURCE_RULES[provider].example;
}

/**
 * Cleans what a member typed (a leading `@`, `r/` or a pasted address are removed) and checks it fits the provider.
 * Returns null when it does not. YouTube accepts a channel id (`UC...`, case kept) or a `@handle`.
 */
export function normalizeSocialSource(provider: SocialCounterProvider, raw: string): string | null {
  let text = raw.trim();
  if (text.length === 0 || text.length > COUNTER_LIMITS.sourceMax) return null;
  text = text.replace(/^https?:\/\/(www\.|m\.)?[^/]+\//i, '');
  if (provider === 'reddit') text = text.replace(/^\/?r\//i, '');
  else if (provider !== 'youtube') text = text.replace(/^@/, '');
  text = text.replace(/[/?#].*$/, '');
  const rule = SOURCE_RULES[provider];
  if (provider === 'youtube' && text.startsWith('@')) text = text.toLowerCase();
  const value = rule.lower ? text.toLowerCase() : text;
  return rule.test.test(value) ? value : null;
}

/** Redis keys of the hand-over between the bot's counters and the social workers (part 8D). One definition, so both sides agree. */
export const COUNTER_DEMAND_KEY = 'bnd:socialcounters:demand';
export const counterFeedKey = (provider: string, source: string): string => `bnd:socialcounters:feed:${provider}:${source}`;
/** The providers whose follower count the workers can read. Kick, Twitch and TikTok have no public way to read it (see docs/social-alerts.md), so those counters stay on "waiting". */
export const COUNTER_FEED_PROVIDERS = ['youtube', 'reddit', 'x', 'instagram', 'bluesky'] as const satisfies readonly SocialCounterProvider[];

/** What the Phase 8 workers write for a source: the count and when it was read. */
export interface FeedValue {
  value: number;
  at: number;
}
export function encodeFeedValue(v: FeedValue): string {
  return JSON.stringify({ v: Math.max(0, Math.trunc(v.value)), at: Math.trunc(v.at) });
}
export function parseFeedValue(raw: string | null | undefined): FeedValue | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as { v?: unknown; at?: unknown };
    if (typeof o.v !== 'number' || !Number.isFinite(o.v) || o.v < 0 || o.v > 1e12) return null;
    if (typeof o.at !== 'number' || !Number.isFinite(o.at) || o.at <= 0) return null;
    return { value: Math.trunc(o.v), at: Math.trunc(o.at) };
  } catch {
    return null;
  }
}
export function isFeedStale(v: FeedValue, now: number): boolean {
  return now - v.at > COUNTER_LIMITS.feedMaxAgeMs;
}

/** Reads a stored module config and keeps the entries that are still valid. Never throws. */
function entries(raw: unknown): Array<Record<string, unknown>> {
  const list = (raw as { counters?: unknown } | null | undefined)?.counters;
  return Array.isArray(list) ? list.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : [];
}
const isId = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{4,8}$/.test(v);
const isSnowflake = (v: unknown): v is string => typeof v === 'string' && /^\d{15,25}$/.test(v);
const isFormat = (v: unknown): v is CounterFormat => COUNTER_FORMATS.includes(v as CounterFormat);

function common(e: Record<string, unknown>): { id: string; channelId: string; template: string; format: CounterFormat; createdBy: string; createdAt: number } | null {
  if (!isId(e.id) || !isSnowflake(e.channelId) || typeof e.template !== 'string' || validateTemplate(e.template).length > 0) return null;
  return {
    id: e.id,
    channelId: e.channelId,
    template: e.template,
    format: isFormat(e.format) ? e.format : 'full',
    createdBy: isSnowflake(e.createdBy) ? e.createdBy : '0',
    createdAt: typeof e.createdAt === 'number' ? e.createdAt : 0,
  };
}

export function rawCounters(raw: unknown): unknown[] {
  return entries(raw);
}
export function normalizeBasicCounters(raw: unknown): BasicCounter[] {
  const out: BasicCounter[] = [];
  for (const e of entries(raw)) {
    const c = common(e);
    if (c && BASIC_COUNTER_KINDS.includes(e.kind as BasicCounterKind)) out.push({ ...c, kind: e.kind as BasicCounterKind });
  }
  return out;
}
export function normalizeSocialCounters(raw: unknown): SocialCounter[] {
  const out: SocialCounter[] = [];
  for (const e of entries(raw)) {
    const c = common(e);
    if (!c || !SOCIAL_COUNTER_PROVIDERS.includes(e.provider as SocialCounterProvider) || typeof e.source !== 'string') continue;
    const source = normalizeSocialSource(e.provider as SocialCounterProvider, e.source);
    if (source) out.push({ ...c, provider: e.provider as SocialCounterProvider, source });
  }
  return out;
}

/** Channel types a counter may use (Discord channel type numbers): text, voice, category, announcement, stage. */
export const COUNTER_CHANNEL_TYPES = [0, 2, 4, 5, 13] as const;
