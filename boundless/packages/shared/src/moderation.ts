/**
 * Moderation rules that need no Discord and no database: durations, who may act on whom, purge filters, channel lock bits.
 * The bot (apps/bot/src/moderation) and the future dashboard (15B) both import these, so a rule lives in one place.
 */

export const MOD_LIMITS = {
  /** Discord's own ceiling for a member timeout. */
  timeoutMaxMs: 28 * 24 * 3600_000,
  timeoutMinMs: 60_000,
  /** A temporary ban lasts from one minute to one year. */
  tempbanMinMs: 60_000,
  tempbanMaxMs: 365 * 24 * 3600_000,
  reasonMax: 400,
  evidenceMaxLinks: 3,
  evidenceLinkMax: 300,
  appealUrlMax: 300,
  /** One purge deletes at most this many messages (Discord's bulk delete takes 100 at a time). */
  purgeMax: 100,
  /** Discord refuses to bulk delete messages older than 14 days. */
  bulkDeleteMaxAgeMs: 14 * 24 * 3600_000,
  slowmodeMaxSec: 21_600,
  banDeleteDaysMax: 7,
  historyPageSize: 8,
  noteMax: 500,
  nicknameMax: 32,
} as const;

/** Types this part writes to `Sanction.type`. Notes are kept there too, so `/history` and `/case` see one list. */
export const MOD_ACTIONS = ['warn', 'timeout', 'kick', 'ban', 'softban', 'tempban', 'unban', 'nickname', 'note'] as const;
export type ModAction = (typeof MOD_ACTIONS)[number];
/** Actions that remove the member from the server: the DM must go out before them (no shared server afterwards). */
export const REMOVING_ACTIONS: readonly ModAction[] = ['kick', 'ban', 'softban', 'tempban'];

export const DEFAULT_MODERATION_SETTINGS = {
  dmUser: true,
  appealUrl: null as string | null,
  logChannelId: null as string | null,
  requireReason: false,
  banDeleteDays: 0,
} as const;

const UNIT_MS: Record<string, number> = { s: 1000, m: 60_000, h: 3600_000, d: 86_400_000, w: 7 * 86_400_000 };

/** `30m`, `2h`, `3d`, `1w`, `1d12h`. Returns null for anything else (no zero, no negatives, no bare numbers). */
export function parseDuration(text: string): number | null {
  const clean = text.trim().toLowerCase().replace(/\s+/g, '');
  if (!/^(\d{1,6}[smhdw])+$/.test(clean)) return null;
  let total = 0;
  for (const m of clean.matchAll(/(\d{1,6})([smhdw])/g)) total += Number(m[1]) * (UNIT_MS[m[2] as string] as number);
  return total > 0 && Number.isSafeInteger(total) ? total : null;
}

/** `1d 12h`, `30m`. Rounds down to whole seconds, shows at most the two biggest units. */
export function formatDuration(ms: number): string {
  let rest = Math.max(0, Math.floor(ms / 1000));
  const parts: string[] = [];
  for (const [unit, size] of [['w', 604_800], ['d', 86_400], ['h', 3600], ['m', 60], ['s', 1]] as const) {
    const n = Math.floor(rest / size);
    if (n > 0) parts.push(`${n}${unit}`);
    rest -= n * size;
    if (parts.length === 2) break;
  }
  return parts.join(' ') || '0s';
}

export type DurationCheck = { ok: true; ms: number } | { ok: false; reason: 'invalid' | 'range' };

export function checkDuration(text: string, minMs: number, maxMs: number): DurationCheck {
  const ms = parseDuration(text);
  if (ms === null) return { ok: false, reason: 'invalid' };
  return ms < minMs || ms > maxMs ? { ok: false, reason: 'range' } : { ok: true, ms };
}

/** Reasons and notes: trimmed, control characters removed, cut to size. Empty becomes null. */
export function cleanText(text: string | null | undefined, max: number): string | null {
  if (!text) return null;
  // eslint-disable-next-line no-control-regex
  const clean = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  return clean ? clean.slice(0, max) : null;
}

/** Only https links, no credentials, no spaces. Used for evidence and for appeal links, which end up in a DM. */
export function cleanHttpsUrl(text: string | null | undefined, max: number): string | null {
  if (!text) return null;
  const raw = text.trim();
  if (raw.length === 0 || raw.length > max) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.')) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Splits `link link link` into valid https links. Returns null when any piece is not one (the command then refuses). */
export function parseEvidence(text: string | null | undefined): string[] | null {
  if (!text || !text.trim()) return [];
  const pieces = text.trim().split(/\s+/);
  if (pieces.length > MOD_LIMITS.evidenceMaxLinks) return null;
  const out: string[] = [];
  for (const piece of pieces) {
    const url = cleanHttpsUrl(piece, MOD_LIMITS.evidenceLinkMax);
    if (!url) return null;
    out.push(url);
  }
  return out;
}

export interface MemberFacts {
  userId: string;
  isOwner: boolean;
  /** Position of the highest role. Null when the user is not in the server. */
  highestRole: number | null;
}

export type ModBlock = 'self' | 'bot' | 'owner' | 'hierarchy' | 'bot_hierarchy' | 'not_member';

/**
 * Who may act on whom. The owner outranks everyone; otherwise the actor's highest role must be above the target's, and so must the
 * bot's (Discord refuses the call otherwise, and a clear message beats a failed call). `needsMember` is true for actions that only
 * make sense on someone who is in the server (timeout, kick, nickname). Ban and unban work on anyone.
 */
export function moderationBlock(actor: MemberFacts, target: MemberFacts, bot: MemberFacts, opts: { needsMember: boolean; needsBot: boolean }): ModBlock | null {
  if (target.userId === actor.userId) return 'self';
  if (target.userId === bot.userId) return 'bot';
  if (target.isOwner) return 'owner';
  if (target.highestRole === null) return opts.needsMember ? 'not_member' : null;
  if (!actor.isOwner && (actor.highestRole ?? -1) <= target.highestRole) return 'hierarchy';
  if (opts.needsBot && (bot.highestRole ?? -1) <= target.highestRole) return 'bot_hierarchy';
  return null;
}

export interface PurgeMessage {
  id: string;
  authorId: string;
  authorIsBot: boolean;
  content: string;
  attachmentCount: number;
  pinned: boolean;
  createdAt: number;
}
export interface PurgeFilter {
  userId?: string | null;
  botsOnly?: boolean;
  contains?: string | null;
  hasLinks?: boolean;
  hasAttachments?: boolean;
}

const LINK = /https?:\/\/\S+|discord\.gg\/\S+/i;

/**
 * Picks what a purge deletes from the newest messages (newest first). All given filters must match. Pinned messages are never
 * touched, and messages older than 14 days are counted as skipped because Discord cannot bulk delete them.
 */
export function selectPurgeTargets(messages: readonly PurgeMessage[], filter: PurgeFilter, amount: number, now: number): { ids: string[]; skippedOld: number } {
  const needle = filter.contains?.toLowerCase() ?? null;
  const ids: string[] = [];
  let skippedOld = 0;
  for (const m of messages) {
    if (ids.length >= amount) break;
    if (m.pinned) continue;
    if (filter.userId && m.authorId !== filter.userId) continue;
    if (filter.botsOnly && !m.authorIsBot) continue;
    if (needle && !m.content.toLowerCase().includes(needle)) continue;
    if (filter.hasLinks && !LINK.test(m.content)) continue;
    if (filter.hasAttachments && m.attachmentCount === 0) continue;
    if (now - m.createdAt > MOD_LIMITS.bulkDeleteMaxAgeMs) {
      skippedOld += 1;
      continue;
    }
    ids.push(m.id);
  }
  return { ids, skippedOld };
}

/** Permission bits (as Discord sends them, decimal strings) a lock takes away from @everyone in one channel. */
const SEND_MESSAGES = 1n << 11n;
const ADD_REACTIONS = 1n << 6n;
const SEND_IN_THREADS = 1n << 38n;
export const LOCK_BITS = SEND_MESSAGES | ADD_REACTIONS | SEND_IN_THREADS;

/** The @everyone overwrite after a lock or unlock. Keeps every other bit the server already set; unlock clears the deny, it never grants. */
export function computeLockOverwrite(existing: { allow: string; deny: string } | null, lock: boolean): { allow: string; deny: string } {
  const allow = BigInt(existing?.allow ?? '0');
  const deny = BigInt(existing?.deny ?? '0');
  return lock ? { allow: String(allow & ~LOCK_BITS), deny: String(deny | LOCK_BITS) } : { allow: String(allow), deny: String(deny & ~LOCK_BITS) };
}
