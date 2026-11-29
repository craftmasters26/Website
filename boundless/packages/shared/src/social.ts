/**
 * Social alerts core (Phase 8, part 8A). Pure rules only (no Node, no network): provider list, the shape of an upstream item and of
 * the message posted for it, error kinds, backoff, the circuit-breaker state machine, "what is new" detection and the health shapes.
 * The workers (apps/workers/src/social) use these; the dashboard (15C), the internal API (10C) and the staff panel (17B) read the health shapes.
 */

export const SOCIAL_PROVIDERS = ['reddit', 'twitch', 'x', 'youtube', 'rss', 'instagram', 'tiktok', 'bluesky', 'kick', 'podcast'] as const;
export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number];

export const SOCIAL_PROVIDER_LABELS: Record<SocialProvider, string> = {
  reddit: 'Reddit',
  twitch: 'Twitch',
  x: 'X',
  youtube: 'YouTube',
  rss: 'RSS',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  bluesky: 'Bluesky',
  kick: 'Kick',
  podcast: 'Podcasts',
};

export function isSocialProvider(value: unknown): value is SocialProvider {
  return typeof value === 'string' && (SOCIAL_PROVIDERS as readonly string[]).includes(value);
}

/** One upstream thing to watch: a subreddit, a channel, a feed. `sourceId` is the provider's normalized id (see the adapter's `validate`). */
export interface SocialSourceRef {
  provider: SocialProvider;
  sourceId: string;
}

export function sourceKey(ref: SocialSourceRef): string {
  return `${ref.provider}:${ref.sourceId}`;
}

export function parseSourceKey(key: string): SocialSourceRef | null {
  const at = key.indexOf(':');
  if (at <= 0) return null;
  const provider = key.slice(0, at);
  const sourceId = key.slice(at + 1);
  return isSocialProvider(provider) && sourceId ? { provider, sourceId } : null;
}

// ---------------------------------------------------------------- items and messages

export const SOCIAL_ITEM_KINDS = ['post', 'video', 'short', 'live', 'episode', 'story'] as const;
export type SocialItemKind = (typeof SOCIAL_ITEM_KINDS)[number];

/** What an adapter's `parse` returns for each new thing upstream. Provider-neutral. */
export interface SocialItem {
  /** Stable per source. The same upstream item must always give the same id (that is what stops duplicate posts). */
  id: string;
  kind: SocialItemKind;
  url: string;
  title: string;
  text?: string;
  author?: string;
  authorUrl?: string;
  imageUrl?: string;
  /** Epoch ms, or null when the provider gives no date. */
  publishedAt: number | null;
  nsfw: boolean;
  /** Small provider-specific facts (for example `duration`) that filters and templates may use later. */
  extra?: Record<string, string | number | boolean>;
}

export interface SocialEmbed {
  title?: string;
  url?: string;
  description?: string;
  /** 0xRRGGBB */
  color?: number;
  authorName?: string;
  authorUrl?: string;
  thumbnailUrl?: string;
  imageUrl?: string;
  footer?: string;
  /** Epoch ms */
  timestamp?: number;
}

/** What an adapter's `formatEvent` returns. Never carries mentions: the poster always sends `allowed_mentions: { parse: [] }`. */
export interface SocialMessage {
  content: string;
  embed?: SocialEmbed;
  /** One role to ping (a subscription option from part 8D). The poster allows exactly this role to be mentioned and nothing else. */
  pingRoleId?: string;
}

export const SOCIAL_TEXT_LIMITS = { content: 2000, title: 256, description: 4000, authorName: 256, footer: 2048 } as const;

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1))}…`;
}

/** Cuts every field to Discord's limits so one long post can never make Discord refuse the message. */
export function clampSocialMessage(message: SocialMessage): SocialMessage {
  const out: SocialMessage = { content: clip(message.content, SOCIAL_TEXT_LIMITS.content), ...(message.pingRoleId ? { pingRoleId: message.pingRoleId } : {}) };
  const e = message.embed;
  if (e) {
    out.embed = {
      ...e,
      ...(e.title !== undefined ? { title: clip(e.title, SOCIAL_TEXT_LIMITS.title) } : {}),
      ...(e.description !== undefined ? { description: clip(e.description, SOCIAL_TEXT_LIMITS.description) } : {}),
      ...(e.authorName !== undefined ? { authorName: clip(e.authorName, SOCIAL_TEXT_LIMITS.authorName) } : {}),
      ...(e.footer !== undefined ? { footer: clip(e.footer, SOCIAL_TEXT_LIMITS.footer) } : {}),
    };
  }
  return out;
}

// ---------------------------------------------------------------- errors

/**
 * Why an upstream call failed. The kind decides who is blamed:
 * - `not_found`, `bad_data`: this source is the problem (counts toward turning the source off).
 * - `rate_limited`, `auth`, `upstream`, `network`: the provider is the problem (feeds the provider's circuit breaker, never turns a source off).
 */
export type SocialErrorKind = 'not_found' | 'rate_limited' | 'auth' | 'upstream' | 'network' | 'bad_data';

export class SocialError extends Error {
  constructor(
    readonly kind: SocialErrorKind,
    message: string,
    /** For `rate_limited`: how long the provider asked us to wait. */
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'SocialError';
  }
}

export function isProviderLevel(kind: SocialErrorKind): boolean {
  return kind === 'rate_limited' || kind === 'auth' || kind === 'upstream' || kind === 'network';
}

const NETWORK_CODES = new Set(['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'UND_ERR_CONNECT_TIMEOUT']);

/** Turns anything an adapter throws into a `SocialError`. Unknown errors are blamed on the source (a parsing bug must not trip the whole provider). */
export function toSocialError(err: unknown): SocialError {
  if (err instanceof SocialError) return err;
  const e = err as { name?: unknown; code?: unknown; message?: unknown } | null;
  const message = typeof e?.message === 'string' ? e.message : 'unknown error';
  if (e?.name === 'AbortError' || e?.name === 'TimeoutError' || (typeof e?.code === 'string' && NETWORK_CODES.has(e.code))) return new SocialError('network', message);
  return new SocialError('bad_data', message);
}

// ---------------------------------------------------------------- reliability numbers

/** One place to tune. */
export const SOCIAL_RELIABILITY = {
  /** First retry delay after a failure; doubles each time up to the maximum. */
  baseBackoffMs: 60_000,
  maxBackoffMs: 3_600_000,
  /** Random spread added to every schedule so sources do not all come due in the same second (fraction of the delay). */
  jitter: 0.1,
  /** A source is turned off after this many failures in a row that are its own fault. */
  disableAfterFailures: 10,
  /** A source shows as "failing" from this many failures in a row. */
  failingFrom: 3,
  /** A subscription is turned off after this many refused posts in a row (missing permissions). */
  disableSubscriptionAfterDenied: 5,
  breaker: { failureThreshold: 5, cooldownMs: 30_000, maxCooldownMs: 600_000, probeTimeoutMs: 60_000 },
  /** How many item ids are remembered per source to recognise what was already seen. */
  seenKept: 200,
  /** More than this many new items in one poll: only the newest are posted (the rest are marked seen). */
  maxNewPerPoll: 5,
  /** An item older than this is never posted as new, even if its id was forgotten. */
  maxItemAgeMs: 2 * 86_400_000,
} as const;

/** Exponential backoff for the n-th failure in a row (1 = first). `rand` returns 0..1. */
export function backoffMs(failures: number, rand: () => number = Math.random): number {
  const n = Math.max(1, Math.floor(failures));
  const base = Math.min(SOCIAL_RELIABILITY.maxBackoffMs, SOCIAL_RELIABILITY.baseBackoffMs * 2 ** (n - 1));
  return Math.round(base * (1 + SOCIAL_RELIABILITY.jitter * rand()));
}

/** A regular schedule with a little spread. */
export function withJitter(ms: number, rand: () => number = Math.random): number {
  return Math.round(ms * (1 + SOCIAL_RELIABILITY.jitter * rand()));
}

// ---------------------------------------------------------------- circuit breaker (one per provider)

export interface BreakerState {
  state: 'closed' | 'open' | 'half_open';
  /** Provider-level failures in a row while closed. */
  failures: number;
  openedAt: number;
  cooldownMs: number;
  /** How many times in a row the breaker opened without a success between (makes the cooldown grow). */
  trips: number;
  /** When the single half-open probe was let through. */
  probeAt: number;
}

export const CLOSED_BREAKER: BreakerState = { state: 'closed', failures: 0, openedAt: 0, cooldownMs: 0, trips: 0, probeAt: 0 };

export function normalizeBreaker(raw: unknown): BreakerState {
  const r = raw as Partial<BreakerState> | null;
  if (!r || typeof r !== 'object' || (r.state !== 'closed' && r.state !== 'open' && r.state !== 'half_open')) return { ...CLOSED_BREAKER };
  const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
  return { state: r.state, failures: n(r.failures), openedAt: n(r.openedAt), cooldownMs: n(r.cooldownMs), trips: n(r.trips), probeAt: n(r.probeAt) };
}

/** May a call go to the provider now? When open and the cooldown is over, exactly one probe call is let through (half-open). */
export function breakerGate(b: BreakerState, now: number): { allow: boolean; next: BreakerState; waitMs: number } {
  if (b.state === 'closed') return { allow: true, next: b, waitMs: 0 };
  if (b.state === 'open') {
    const wait = b.openedAt + b.cooldownMs - now;
    if (wait > 0) return { allow: false, next: b, waitMs: wait };
    return { allow: true, next: { ...b, state: 'half_open', probeAt: now }, waitMs: 0 };
  }
  // half_open: one probe at a time; if it never reported back, allow another after a timeout
  const waitProbe = b.probeAt + SOCIAL_RELIABILITY.breaker.probeTimeoutMs - now;
  if (waitProbe > 0) return { allow: false, next: b, waitMs: waitProbe };
  return { allow: true, next: { ...b, probeAt: now }, waitMs: 0 };
}

export function breakerSuccess(): BreakerState {
  return { ...CLOSED_BREAKER };
}

function openBreaker(b: BreakerState, now: number, minCooldownMs: number): BreakerState {
  const { cooldownMs, maxCooldownMs } = SOCIAL_RELIABILITY.breaker;
  const trips = b.trips + 1;
  const grown = Math.min(maxCooldownMs, cooldownMs * 2 ** (trips - 1));
  return { state: 'open', failures: b.failures, openedAt: now, cooldownMs: Math.max(grown, Math.min(minCooldownMs, maxCooldownMs)), trips, probeAt: 0 };
}

/** A provider-level failure. A rate-limit answer opens the breaker at once for the time the provider asked; a failed probe re-opens it longer. */
export function breakerFailure(b: BreakerState, now: number, kind: SocialErrorKind, retryAfterMs = 0): BreakerState {
  // Calls that were already in flight when the breaker opened report back later: they change nothing (no longer cooldown, no extra trip).
  if (b.state === 'open') return b;
  if (kind === 'rate_limited') return openBreaker(b, now, retryAfterMs);
  if (b.state === 'half_open') return openBreaker(b, now, 0);
  const failures = b.failures + 1;
  if (failures >= SOCIAL_RELIABILITY.breaker.failureThreshold) return openBreaker({ ...b, failures }, now, 0);
  return { ...b, failures };
}

// ---------------------------------------------------------------- what is new

export interface SocialSourceState {
  /** False until the first successful poll. That poll only records what exists; it never posts (a new alert must not flood the channel). */
  initialized: boolean;
  /** Ids already seen, newest first, capped. */
  seen: string[];
  /** Adapter-owned bookmark (an ETag, a "since" id, a page token). */
  cursor?: string;
}

export function emptySourceState(): SocialSourceState {
  return { initialized: false, seen: [] };
}

export function normalizeSourceState(raw: unknown): SocialSourceState {
  const r = raw as Partial<SocialSourceState> | null;
  if (!r || typeof r !== 'object') return emptySourceState();
  const seen = Array.isArray(r.seen) ? r.seen.filter((x): x is string => typeof x === 'string').slice(0, SOCIAL_RELIABILITY.seenKept) : [];
  return { initialized: r.initialized === true, seen, ...(typeof r.cursor === 'string' ? { cursor: r.cursor } : {}) };
}

export interface DiffResult {
  /** New items to post, oldest first. */
  fresh: SocialItem[];
  state: SocialSourceState;
  /** True for the first poll of a source (nothing posted). */
  baseline: boolean;
  /** New items skipped because there were more than `maxNewPerPoll`. */
  dropped: number;
}

/** Decides what is new. Pure: the same input always gives the same answer, which is what makes restarts safe. */
export function diffNewItems(items: readonly SocialItem[], state: SocialSourceState, now: number): DiffResult {
  const unique = new Map<string, SocialItem>();
  for (const item of items) if (item.id && !unique.has(item.id)) unique.set(item.id, item);
  const known = new Set(state.seen);
  const unseen = [...unique.values()].filter((i) => !known.has(i.id));
  const remember = (ids: string[]): string[] => [...ids, ...state.seen].slice(0, SOCIAL_RELIABILITY.seenKept);

  if (!state.initialized) {
    return { fresh: [], state: { ...state, initialized: true, seen: remember([...unique.keys()]) }, baseline: true, dropped: 0 };
  }

  const recent = unseen.filter((i) => i.publishedAt === null || now - i.publishedAt <= SOCIAL_RELIABILITY.maxItemAgeMs);
  // Oldest first. Items without a date keep the order the provider gave them (stable sort, treated as "now").
  const ordered = recent.map((item, index) => ({ item, index })).sort((a, b) => (a.item.publishedAt ?? now) - (b.item.publishedAt ?? now) || a.index - b.index).map((x) => x.item);
  const dropped = Math.max(0, ordered.length - SOCIAL_RELIABILITY.maxNewPerPoll);
  const fresh = ordered.slice(dropped);
  return { fresh, state: { ...state, seen: remember(unseen.map((i) => i.id)) }, baseline: false, dropped };
}

// ---------------------------------------------------------------- subscriptions

export type SubscriptionDisableReason = 'source_disabled' | 'channel_gone' | 'missing_permissions';

/** One server's request to follow one source in one channel. Filters, templates and pings (part 8D) live in `options`. */
export interface SocialSubscription {
  id: string;
  guildId: string;
  provider: SocialProvider;
  sourceId: string;
  channelId: string;
  enabled: boolean;
  disabledReason: SubscriptionDisableReason | null;
  /** Refused posts in a row. */
  failures: number;
  options: Record<string, unknown>;
  createdBy: string;
  createdAt: number;
}

// ---------------------------------------------------------------- health (read by the dashboard, the API and the staff panel)

export type SourceStatus = 'healthy' | 'failing' | 'disabled';

export function sourceStatus(status: 'active' | 'disabled', failures: number): SourceStatus {
  if (status === 'disabled') return 'disabled';
  return failures >= SOCIAL_RELIABILITY.failingFrom ? 'failing' : 'healthy';
}

export interface SocialProviderHealth {
  provider: SocialProvider;
  /** False when no adapter is registered for this provider yet. */
  available: boolean;
  breaker: 'closed' | 'open' | 'half_open';
  /** When an open breaker lets the next probe through (epoch ms), else null. */
  retryAt: number | null;
  sources: number;
  failing: number;
  disabled: number;
}

export interface SocialProblemSource {
  provider: SocialProvider;
  sourceId: string;
  displayName: string | null;
  status: SourceStatus;
  failures: number;
  lastError: string | null;
  lastSuccessAt: number | null;
  nextPollAt: number;
  disabledAt: number | null;
  disabledReason: string | null;
  subscribers: number;
}

export interface SocialHealth {
  generatedAt: number;
  providers: SocialProviderHealth[];
  problems: SocialProblemSource[];
}
