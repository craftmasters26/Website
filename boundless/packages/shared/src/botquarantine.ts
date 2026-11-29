import { DANGEROUS_PERMISSION_MASK } from './antinuke';
import { PERMISSION_BITS } from './permissions';

/**
 * Bot quarantine (Phase 3 item 2) as pure data and functions, so the bot, the API and the dashboard agree.
 * A bot that joins loses every permission until the server owner approves it. What it asked for is remembered here.
 */

export const BOTQ_LIMITS = {
  /** Bots that may wait for a decision at once. More than this is a flood: the extra bots are kicked. */
  maxPendingMax: 100,
  defaultMaxPending: 25,
  /** A pending record is forgotten after this long. The bot stays in the server with no permissions. */
  recordTtlDays: 30,
  /** At most this many owner DMs inside the window; the rest only go to the log channel. */
  dmBurst: { count: 5, windowSec: 600 },
  /** How long one approve or kick click may take before another click is let through. */
  claimMs: 30_000,
} as const;

export interface BotQuarantineSettings {
  /** DM the owner (with the buttons). When off, or when the DM fails, the buttons go to the log channel. */
  dmOwner: boolean;
  maxPending: number;
}

export const DEFAULT_BOTQ_SETTINGS: BotQuarantineSettings = { dmOwner: true, maxPending: BOTQ_LIMITS.defaultMaxPending };

/** Defensive read of stored settings: unknown or out-of-range values fall back to the defaults instead of throwing. */
export function normalizeBotQuarantineSettings(raw: unknown): BotQuarantineSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const max = o.maxPending;
  return {
    dmOwner: typeof o.dmOwner === 'boolean' ? o.dmOwner : DEFAULT_BOTQ_SETTINGS.dmOwner,
    maxPending: typeof max === 'number' && Number.isInteger(max) ? Math.min(BOTQ_LIMITS.maxPendingMax, Math.max(1, max)) : DEFAULT_BOTQ_SETTINGS.maxPending,
  };
}

// ------------------------------------------------------------------ permissions

/** The dangerous permissions, by name. The names are the keys of `PERMISSION_BITS` and of the `botq.perm.*` i18n keys. */
export const DANGEROUS_PERMISSION_NAMES = ['administrator', 'manageGuild', 'manageRoles', 'manageChannels', 'manageWebhooks', 'banMembers', 'kickMembers'] as const;
export type DangerousPermission = (typeof DANGEROUS_PERMISSION_NAMES)[number];

/** Which of the dangerous permissions `bits` holds, in a fixed order. */
export function dangerousPermissionsIn(bits: bigint): DangerousPermission[] {
  return DANGEROUS_PERMISSION_NAMES.filter((name) => (bits & PERMISSION_BITS[name] & DANGEROUS_PERMISSION_MASK) !== 0n);
}

/** How many permission bits are set. */
export function countPermissionBits(bits: bigint): number {
  let n = 0;
  for (let b = bits < 0n ? 0n : bits; b > 0n; b >>= 1n) if ((b & 1n) === 1n) n += 1;
  return n;
}

// ------------------------------------------------------------------ pending bots

/** `pending` is only seen while the strip is running (or if the bot died in the middle of it). */
export const STRIP_STATUSES = ['pending', 'done', 'not_needed', 'denied', 'error'] as const;
export type StripStatus = (typeof STRIP_STATUSES)[number];

export interface AlertMessage {
  channelId: string;
  messageId: string;
  /** `dm` is the owner's DM; `log` is the log channel (only when the buttons had to go there). */
  where: 'dm' | 'log';
}

/** A bot waiting for the owner. Stored as JSON in Redis for `BOTQ_LIMITS.recordTtlDays`. */
export interface PendingBot {
  guildId: string;
  botId: string;
  botName: string;
  addedAt: number;
  /** Who added it, from the audit log. Null when the audit log was not readable. */
  addedBy: string | null;
  /** The permission bits the bot's role had when it joined (decimal string, because bits can exceed 2^53). */
  requested: string;
  /** The bot's own (managed) role. */
  managedRoleId: string | null;
  /** Other roles that were taken from the bot and are given back on approval. */
  removedRoleIds: string[];
  strip: StripStatus;
  /** Messages that carry the buttons, so they can be updated when the decision is made. */
  messages: AlertMessage[];
}

const SNOWFLAKE = /^\d{15,25}$/;
const isId = (v: unknown): v is string => typeof v === 'string' && SNOWFLAKE.test(v);
const isStrip = (v: unknown): v is StripStatus => (STRIP_STATUSES as readonly unknown[]).includes(v);

/** Reads a stored record. Anything that does not look right gives null (the caller treats it as "not pending"). */
export function parsePendingBot(raw: string | null | undefined): PendingBot | null {
  if (!raw) return null;
  let o: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    o = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  const { guildId, botId, botName, addedAt, addedBy, requested, managedRoleId, removedRoleIds, strip, messages } = o;
  if (!isId(guildId) || !isId(botId) || typeof botName !== 'string' || typeof addedAt !== 'number') return null;
  if (typeof requested !== 'string' || !/^\d+$/.test(requested) || !isStrip(strip)) return null;
  if (addedBy !== null && !isId(addedBy)) return null;
  if (managedRoleId !== null && !isId(managedRoleId)) return null;
  if (!Array.isArray(removedRoleIds) || !removedRoleIds.every(isId) || !Array.isArray(messages)) return null;
  const msgs: AlertMessage[] = [];
  for (const m of messages) {
    const x = m as Record<string, unknown> | null;
    if (!x || !isId(x.channelId) || !isId(x.messageId) || (x.where !== 'dm' && x.where !== 'log')) return null;
    msgs.push({ channelId: x.channelId, messageId: x.messageId, where: x.where });
  }
  return { guildId, botId, botName, addedAt, addedBy, requested, managedRoleId, removedRoleIds: [...removedRoleIds] as string[], strip, messages: msgs };
}

// ------------------------------------------------------------------ buttons

export const BOTQ_ACTIONS = ['approve', 'kick'] as const;
export type BotQuarantineAction = (typeof BOTQ_ACTIONS)[number];

const ID_PREFIX = 'bnd:bq';
const ACTION_CODE: Record<BotQuarantineAction, string> = { approve: 'a', kick: 'k' };

/** The button id carries the server and the bot, because a button in the owner's DM has no server of its own. */
export function buildBotQuarantineId(action: BotQuarantineAction, guildId: string, botId: string): string {
  return `${ID_PREFIX}:${ACTION_CODE[action]}:${guildId}:${botId}`;
}

export function parseBotQuarantineId(customId: string): { action: BotQuarantineAction; guildId: string; botId: string } | null {
  const parts = customId.split(':');
  if (parts.length !== 5 || `${parts[0]}:${parts[1]}` !== ID_PREFIX) return null;
  const [, , code, guildId, botId] = parts;
  const action = code === 'a' ? 'approve' : code === 'k' ? 'kick' : null;
  if (!action || !isId(guildId) || !isId(botId)) return null;
  return { action, guildId, botId };
}
