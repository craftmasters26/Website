import { PERMISSION_BITS } from './permissions';

/**
 * Anti-nuke detection rules (Phase 2 items 1 to 3), as pure data and functions so the bot, the API and the dashboard
 * agree. Detection works on Discord audit-log entries, which carry WHO did the action; the bot receives them over the
 * gateway (GUILD_AUDIT_LOG_ENTRY_CREATE), so attributing an action costs no REST call (see docs/capacity.md section 6).
 */

/** Audit-log event numbers (Discord API, stable). The bot's tests compare them with discord.js's `AuditLogEvent`. */
export const AUDIT_LOG_EVENT = {
  GUILD_UPDATE: 1,
  CHANNEL_CREATE: 10,
  CHANNEL_DELETE: 12,
  CHANNEL_OVERWRITE_CREATE: 13,
  CHANNEL_OVERWRITE_UPDATE: 14,
  CHANNEL_OVERWRITE_DELETE: 15,
  MEMBER_KICK: 20,
  MEMBER_PRUNE: 21,
  MEMBER_BAN_ADD: 22,
  MEMBER_UPDATE: 24,
  MEMBER_ROLE_UPDATE: 25,
  BOT_ADD: 28,
  ROLE_CREATE: 30,
  ROLE_UPDATE: 31,
  ROLE_DELETE: 32,
  WEBHOOK_CREATE: 50,
  WEBHOOK_UPDATE: 51,
  WEBHOOK_DELETE: 52,
  EMOJI_DELETE: 62,
  STICKER_DELETE: 92,
} as const;

export const NUKE_ACTIONS = [
  'channelCreate',
  'channelDelete',
  'channelOverwriteEdit',
  'roleCreate',
  'roleDelete',
  'rolePermissionEdit',
  'rolePositionEdit',
  'memberBan',
  'memberKick',
  'memberTimeout',
  'webhookCreate',
  'webhookEdit',
  'webhookDelete',
  'emojiDelete',
  'stickerDelete',
  'guildSettingsChange',
  'dangerousPermissionGrant',
  'botAdd',
] as const;
export type NukeAction = (typeof NUKE_ACTIONS)[number];

export const NUKE_PRESETS = ['strict', 'balanced', 'light'] as const;
export type NukePreset = (typeof NUKE_PRESETS)[number];

export interface Threshold {
  count: number;
  windowSec: number;
}
export interface ResolvedThreshold extends Threshold {
  enabled: boolean;
}

const t = (strict: number, balanced: number, light: number, windowSec: number): Record<NukePreset, Threshold> => ({
  strict: { count: strict, windowSec },
  balanced: { count: balanced, windowSec },
  light: { count: light, windowSec },
});

/**
 * Default thresholds: "count or more of this action by one person inside the window" triggers.
 * Strict reacts fastest and can catch a busy admin; light tolerates bulk work. `balanced` is the default.
 */
export const NUKE_PRESET_THRESHOLDS: Record<NukeAction, Record<NukePreset, Threshold>> = {
  channelCreate: t(3, 5, 10, 10),
  channelDelete: t(1, 2, 4, 10),
  channelOverwriteEdit: t(3, 6, 12, 10),
  roleCreate: t(3, 5, 10, 10),
  roleDelete: t(1, 2, 4, 10),
  rolePermissionEdit: t(2, 4, 8, 10),
  rolePositionEdit: t(3, 6, 12, 10),
  memberBan: t(2, 3, 6, 10),
  memberKick: t(2, 3, 6, 10),
  memberTimeout: t(3, 5, 10, 30),
  webhookCreate: t(2, 3, 6, 30),
  webhookEdit: t(3, 5, 10, 30),
  webhookDelete: t(3, 5, 10, 30),
  emojiDelete: t(3, 5, 10, 30),
  stickerDelete: t(3, 5, 10, 30),
  guildSettingsChange: t(2, 3, 5, 60),
  dangerousPermissionGrant: t(1, 2, 4, 60),
  botAdd: t(1, 1, 2, 60),
};

export const THRESHOLD_LIMITS = { countMax: 100, windowMaxSec: 3600 } as const;

export interface ThresholdOverride {
  enabled?: boolean;
  count?: number;
  windowSec?: number;
}
/** The stored per-server settings of the antinuke module (the zod schema in moduleConfigs.ts mirrors this). */
export interface AntiNukeSettings {
  preset: NukePreset;
  overrides: Partial<Record<NukeAction, ThresholdOverride>>;
}

const isInt = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** Defensive read of stored settings: unknown or out-of-range values fall back to the defaults instead of throwing. */
export function normalizeSettings(raw: unknown): AntiNukeSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { preset?: unknown; overrides?: unknown };
  const preset = (NUKE_PRESETS as readonly unknown[]).includes(r.preset) ? (r.preset as NukePreset) : 'balanced';
  const overrides: AntiNukeSettings['overrides'] = {};
  const given = (r.overrides && typeof r.overrides === 'object' ? r.overrides : {}) as Record<string, unknown>;
  for (const action of NUKE_ACTIONS) {
    const o = given[action];
    if (!o || typeof o !== 'object') continue;
    const { enabled, count, windowSec } = o as ThresholdOverride;
    const clean: ThresholdOverride = {};
    if (typeof enabled === 'boolean') clean.enabled = enabled;
    if (isInt(count, 1, THRESHOLD_LIMITS.countMax)) clean.count = count;
    if (isInt(windowSec, 1, THRESHOLD_LIMITS.windowMaxSec)) clean.windowSec = windowSec;
    if (Object.keys(clean).length > 0) overrides[action] = clean;
  }
  return { preset, overrides };
}

/** Preset thresholds with the server's overrides applied. Every action is enabled unless an override turns it off. */
export function resolveThresholds(settings: AntiNukeSettings): Record<NukeAction, ResolvedThreshold> {
  const out = {} as Record<NukeAction, ResolvedThreshold>;
  for (const action of NUKE_ACTIONS) {
    const base = NUKE_PRESET_THRESHOLDS[action][settings.preset];
    const o = settings.overrides[action] ?? {};
    out[action] = { enabled: o.enabled ?? true, count: o.count ?? base.count, windowSec: o.windowSec ?? base.windowSec };
  }
  return out;
}

// ------------------------------------------------------------------ classification

/** Permissions that let someone take over or wreck a server. Granting any of them is a nuke signal. */
export const DANGEROUS_PERMISSION_MASK =
  PERMISSION_BITS.administrator |
  PERMISSION_BITS.manageGuild |
  PERMISSION_BITS.manageRoles |
  PERMISSION_BITS.manageChannels |
  PERMISSION_BITS.manageWebhooks |
  PERMISSION_BITS.banMembers |
  PERMISSION_BITS.kickMembers;

/** The audit-log fields detection needs, independent of discord.js. */
export interface AuditEntryLike {
  action: number;
  executorId: string | null;
  targetId?: string | null;
  changes: ReadonlyArray<{ key: string; old?: unknown; new?: unknown }>;
  /** For a prune: how many members were removed. */
  removedCount?: number;
  /** For a channel permission overwrite: the role or member the overwrite is about. */
  overwriteTargetId?: string | null;
}

export interface NukeSignal {
  action: NukeAction;
  /** How many times this entry counts (a prune of 40 members counts as many kicks). */
  weight: number;
}

export interface ClassifyContext {
  /** Permission bits of a role, from the gateway cache. Used to tell whether a role handed to a member is dangerous. */
  rolePermissions?(roleId: string): bigint | undefined;
}

const GUILD_SETTING_KEYS = ['name', 'icon_hash', 'vanity_url_code', 'verification_level'];
const MAX_WEIGHT = 100;

function toBits(value: unknown): bigint {
  if (typeof value === 'bigint') return value;
  if (typeof value !== 'string' && typeof value !== 'number') return 0n;
  try {
    return BigInt(value);
  } catch {
    return 0n;
  }
}

/** True when `next` holds a dangerous permission that `previous` did not. */
export function grantsDangerous(previous: unknown, next: unknown): boolean {
  return (toBits(next) & DANGEROUS_PERMISSION_MASK & ~toBits(previous)) !== 0n;
}

/** Turns one audit-log entry into zero or more anti-nuke signals. Pure. */
export function classifyAuditEntry(entry: AuditEntryLike, ctx: ClassifyContext = {}): NukeSignal[] {
  const out: NukeSignal[] = [];
  const add = (action: NukeAction, weight = 1): void => void out.push({ action, weight });
  const change = (key: string) => entry.changes.find((c) => c.key === key);
  const A = AUDIT_LOG_EVENT;

  switch (entry.action) {
    case A.CHANNEL_CREATE:
      add('channelCreate');
      break;
    case A.CHANNEL_DELETE:
      add('channelDelete');
      break;
    case A.CHANNEL_OVERWRITE_CREATE:
    case A.CHANNEL_OVERWRITE_UPDATE:
    case A.CHANNEL_OVERWRITE_DELETE:
      add('channelOverwriteEdit');
      break;
    case A.ROLE_CREATE: {
      add('roleCreate');
      const p = change('permissions');
      if (p && grantsDangerous(0n, p.new)) add('dangerousPermissionGrant');
      break;
    }
    case A.ROLE_DELETE:
      add('roleDelete');
      break;
    case A.ROLE_UPDATE: {
      const p = change('permissions');
      if (p) {
        add('rolePermissionEdit');
        if (grantsDangerous(p.old, p.new)) add('dangerousPermissionGrant');
      }
      break;
    }
    case A.MEMBER_KICK:
      add('memberKick');
      break;
    case A.MEMBER_PRUNE:
      add('memberKick', Math.max(1, Math.min(entry.removedCount ?? 1, MAX_WEIGHT)));
      break;
    case A.MEMBER_BAN_ADD:
      add('memberBan');
      break;
    case A.MEMBER_UPDATE: {
      const until = change('communication_disabled_until');
      if (until && until.new) add('memberTimeout'); // a value means a timeout was applied; empty means it was lifted
      break;
    }
    case A.MEMBER_ROLE_UPDATE: {
      const added = change('$add')?.new;
      const ids = Array.isArray(added) ? added.map((r) => String((r as { id?: unknown }).id ?? '')) : [];
      if (ids.some((id) => ((ctx.rolePermissions?.(id) ?? 0n) & DANGEROUS_PERMISSION_MASK) !== 0n)) add('dangerousPermissionGrant');
      break;
    }
    case A.BOT_ADD:
      add('botAdd');
      break;
    case A.WEBHOOK_CREATE:
      add('webhookCreate');
      break;
    case A.WEBHOOK_UPDATE:
      add('webhookEdit');
      break;
    case A.WEBHOOK_DELETE:
      add('webhookDelete');
      break;
    case A.EMOJI_DELETE:
      add('emojiDelete');
      break;
    case A.STICKER_DELETE:
      add('stickerDelete');
      break;
    case A.GUILD_UPDATE:
      if (entry.changes.some((c) => GUILD_SETTING_KEYS.includes(c.key))) add('guildSettingsChange');
      break;
    default:
      break;
  }
  return out;
}

// ------------------------------------------------------------------ whitelist

/** Whitelisted actors are never counted: the server owner, trusted users, and the bot itself. Other bots are NOT exempt unless trusted. */
export function isNukeExempt(actorId: string, who: { ownerId: string; trustedUserIds: readonly string[]; selfId: string | null }): boolean {
  return actorId === who.ownerId || actorId === who.selfId || who.trustedUserIds.includes(actorId);
}

/** What the detector reports when someone crosses a threshold. `actorId` is null for signals Discord does not attribute (role reorders). */
export interface Detection {
  guildId: string;
  actorId: string | null;
  action: NukeAction;
  count: number;
  threshold: Threshold;
  at: number;
  /** What noticed it. Missing means the burst thresholds. */
  via?: 'burst' | 'minute' | 'hour' | 'heat' | 'vanity' | 'quarantine';
}
