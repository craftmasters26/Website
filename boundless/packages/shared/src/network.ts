/**
 * Multi-server network (Phase 5 item 5): servers owned by the SAME user link up to share bans and moderation logs.
 * Rules that keep it safe:
 *  - Consent from each server's owner: the owner of the first server makes a one-hour, single-use code; the owner of the other
 *    server types it in THEIR server. Nobody can be pulled into a network.
 *  - Same owner: every link is checked again each time something is shared. If a server changes owner the link stops working.
 *  - Each server chooses what it sends and what it applies (settings below). Nothing is applied from another server unless its owner allows it.
 *  - Only bans made through Boundless's moderation commands are shared, at a capped rate, so a hijacked moderator account cannot spread bans.
 * Pure rules only; the bot's `network/` folder does the Discord and database work.
 */
export const NETWORK_LIMITS = {
  nameMin: 3,
  nameMax: 40,
  membersMax: 10,
  networksPerOwnerMax: 3,
  inviteTtlSec: 3600,
  inviteCodeLength: 10,
  /** Wrong or right code attempts per server per hour: stops guessing. */
  joinAttemptsPerHour: 5,
  /** Bans one server may pass on to the network per hour. More are kept local and logged. */
  sharedBansPerHour: 20,
  reasonMax: 400,
  /** How long a server's membership is remembered in memory before it is read again. */
  membershipCacheMs: 60_000,
  ownerCacheSec: 300,
} as const;

/** No 0, O, 1, I, L: codes are typed by hand. 31 symbols, 10 long. */
export const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_PATTERN = new RegExp(`^[${INVITE_ALPHABET}]{${NETWORK_LIMITS.inviteCodeLength}}$`);

/** `pick(n)` must return a whole number from 0 to n-1 from a secure source (the bot passes crypto.randomInt). */
export function newInviteCode(pick: (n: number) => number): string {
  let out = '';
  for (let i = 0; i < NETWORK_LIMITS.inviteCodeLength; i++) out += INVITE_ALPHABET[pick(INVITE_ALPHABET.length)];
  return out;
}

/** What a person typed to a code, or null. Case, spaces and dashes do not matter. */
export function normalizeInviteCode(input: string): string | null {
  const clean = input.toUpperCase().replace(/[\s-]/g, '');
  return CODE_PATTERN.test(clean) ? clean : null;
}

export function cleanNetworkName(input: string): string | null {
  const name = input.replace(/\s+/g, ' ').trim();
  return name.length >= NETWORK_LIMITS.nameMin && name.length <= NETWORK_LIMITS.nameMax && !/[<@#`]/.test(name) ? name : null;
}

/** Moderation actions that appear in the network feed. Only `ban` and `unban` can also be applied in other servers. */
export const NETWORK_FEED_ACTIONS = ['ban', 'unban', 'kick', 'timeout', 'warn'] as const;
export type NetworkFeedAction = (typeof NETWORK_FEED_ACTIONS)[number];
export function isFeedAction(kind: string): kind is NetworkFeedAction {
  return (NETWORK_FEED_ACTIONS as readonly string[]).includes(kind);
}

export interface NetworkSettings {
  /** Pass on bans made here, so other servers can apply them. */
  shareBans: boolean;
  /** Apply bans that other servers pass on. */
  applyBans: boolean;
  shareUnbans: boolean;
  applyUnbans: boolean;
  /** Show this server's moderation actions in the other servers' network feed. */
  shareLogs: boolean;
  /** Show the other servers' actions in this server's network feed. */
  showLogs: boolean;
  /** Where the feed goes. Null means the server's main log channel. */
  logChannelId: string | null;
}

export const DEFAULT_NETWORK_SETTINGS: NetworkSettings = {
  shareBans: true,
  applyBans: true,
  shareUnbans: false,
  applyUnbans: false,
  shareLogs: true,
  showLogs: true,
  logChannelId: null,
};

export type SharePlan = 'apply' | 'log' | 'skip';

/** What a receiving server does with an action another server took: apply it, only show it in its feed, or ignore it. */
export function planShare(kind: NetworkFeedAction, source: NetworkSettings, target: NetworkSettings): SharePlan {
  if (kind === 'ban' && source.shareBans && target.applyBans) return 'apply';
  if (kind === 'unban' && source.shareUnbans && target.applyUnbans) return 'apply';
  return source.shareLogs && target.showLogs ? 'log' : 'skip';
}

/** Two servers may be linked only when the same known user owns both. */
export function sameOwner(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a === b;
}

/** A server's stored network settings with defaults filled in. Anything that is not a boolean (or a Discord id) falls back to the default. */
export function resolveNetworkSettings(raw: unknown): NetworkSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_NETWORK_SETTINGS;
  const bool = (k: keyof Omit<NetworkSettings, 'logChannelId'>): boolean => (typeof r[k] === 'boolean' ? (r[k] as boolean) : d[k]);
  return {
    shareBans: bool('shareBans'),
    applyBans: bool('applyBans'),
    shareUnbans: bool('shareUnbans'),
    applyUnbans: bool('applyUnbans'),
    shareLogs: bool('shareLogs'),
    showLogs: bool('showLogs'),
    logChannelId: typeof r.logChannelId === 'string' && /^\d{17,20}$/.test(r.logChannelId) ? r.logChannelId : null,
  };
}
