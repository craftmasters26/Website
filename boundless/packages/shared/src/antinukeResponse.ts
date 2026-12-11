import { AUDIT_LOG_EVENT, DANGEROUS_PERMISSION_MASK, type AuditEntryLike, type ClassifyContext, type NukeAction } from './antinuke';
import { PERMISSION_BITS } from './permissions';

/**
 * Anti-nuke response and maintenance mode (Phase 2 items 4 and 7), as pure data and functions so the bot, the API and the
 * dashboard agree on them. The responder in the bot only gathers facts from Discord and carries out what `planResponse` says.
 */

// ------------------------------------------------------------------ settings

export const PUNISHMENTS = ['ban', 'kick'] as const;
export type Punishment = (typeof PUNISHMENTS)[number];

/** The response part of the stored `antinuke` module config (the zod schema in moduleConfigs.ts mirrors this). */
export interface ResponseSettings {
  punishment: Punishment;
  /** Undo the attacker's recent changes where possible. */
  revert: boolean;
  /** Start the restore job from the latest backup. */
  restore: boolean;
}
export const DEFAULT_RESPONSE_SETTINGS: ResponseSettings = { punishment: 'ban', revert: true, restore: true };

/** Defensive read of stored settings: unknown values fall back to the defaults instead of throwing. */
export function normalizeResponseSettings(raw: unknown): ResponseSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof ResponseSettings, unknown>>;
  return {
    punishment: (PUNISHMENTS as readonly unknown[]).includes(r.punishment) ? (r.punishment as Punishment) : DEFAULT_RESPONSE_SETTINGS.punishment,
    revert: typeof r.revert === 'boolean' ? r.revert : DEFAULT_RESPONSE_SETTINGS.revert,
    restore: typeof r.restore === 'boolean' ? r.restore : DEFAULT_RESPONSE_SETTINGS.restore,
  };
}

/** True when the permission bitfield grants `permission` (Administrator grants everything). */
export function hasPermission(bits: bigint, permission: bigint): boolean {
  return (bits & PERMISSION_BITS.administrator) !== 0n || (bits & permission) !== 0n;
}

// ------------------------------------------------------------------ revert

/** One undo step. Created while the attacker works, carried out after the attacker has been stopped. */
export type RevertOp =
  | { kind: 'deleteChannel'; id: string }
  | { kind: 'deleteRole'; id: string }
  | { kind: 'deleteWebhook'; id: string }
  | { kind: 'unban'; userId: string }
  | { kind: 'removeTimeout'; userId: string }
  | { kind: 'kickBot'; userId: string }
  | { kind: 'resetRolePermissions'; roleId: string; permissions: string }
  | { kind: 'removeMemberRoles'; userId: string; roleIds: string[] }
  | { kind: 'resetGuildSetting'; key: 'name' | 'verification_level'; value: string | number };

/** How long an attacker's recent changes stay available for undoing, and the most that one response will undo. */
export const REVERT_WINDOW_SEC = 600;
export const MAX_REVERT_OPS = 100;

const asId = (v: unknown): string | null => (typeof v === 'string' && /^\d{15,25}$/.test(v) ? v : null);

/**
 * What undoes this audit entry, if anything can. Deletions are not here: channels and roles that were deleted come back
 * through the restore job (part 2D), which has the backup. Kicks and emoji or sticker deletions cannot be undone at all.
 */
export function revertOpsFor(entry: AuditEntryLike, ctx: ClassifyContext = {}): RevertOp[] {
  const A = AUDIT_LOG_EVENT;
  const target = asId(entry.targetId);
  const change = (key: string) => entry.changes.find((c) => c.key === key);
  switch (entry.action) {
    case A.CHANNEL_CREATE:
      return target ? [{ kind: 'deleteChannel', id: target }] : [];
    case A.ROLE_CREATE:
      return target ? [{ kind: 'deleteRole', id: target }] : [];
    case A.WEBHOOK_CREATE:
      return target ? [{ kind: 'deleteWebhook', id: target }] : [];
    case A.MEMBER_BAN_ADD:
      return target ? [{ kind: 'unban', userId: target }] : [];
    case A.BOT_ADD:
      return target ? [{ kind: 'kickBot', userId: target }] : [];
    case A.MEMBER_UPDATE:
      return target && change('communication_disabled_until')?.new ? [{ kind: 'removeTimeout', userId: target }] : [];
    case A.ROLE_UPDATE: {
      const p = change('permissions');
      const old = p?.old;
      return target && p && (typeof old === 'string' || typeof old === 'number') ? [{ kind: 'resetRolePermissions', roleId: target, permissions: String(old) }] : [];
    }
    case A.MEMBER_ROLE_UPDATE: {
      const added = change('$add')?.new;
      const ids = Array.isArray(added) ? added.map((r) => String((r as { id?: unknown }).id ?? '')) : [];
      const dangerous = ids.filter((id) => ((ctx.rolePermissions?.(id) ?? 0n) & DANGEROUS_PERMISSION_MASK) !== 0n);
      return target && dangerous.length > 0 ? [{ kind: 'removeMemberRoles', userId: target, roleIds: dangerous }] : [];
    }
    case A.GUILD_UPDATE: {
      const out: RevertOp[] = [];
      const name = change('name')?.old;
      if (typeof name === 'string' && name.length > 0) out.push({ kind: 'resetGuildSetting', key: 'name', value: name });
      const level = change('verification_level')?.old;
      if (typeof level === 'number') out.push({ kind: 'resetGuildSetting', key: 'verification_level', value: level });
      return out;
    }
    default:
      return [];
  }
}

// ------------------------------------------------------------------ restore

/** Actions whose damage a backup can repair. Bans, kicks, timeouts, webhooks, bots and emoji (no image data) are not part of a backup. */
const RESTORABLE: ReadonlySet<NukeAction> = new Set<NukeAction>([
  'channelDelete',
  'channelOverwriteEdit',
  'roleDelete',
  'rolePermissionEdit',
  'rolePositionEdit',
  'guildSettingsChange',
]);
export const needsRestore = (action: NukeAction): boolean => RESTORABLE.has(action);

// ------------------------------------------------------------------ plan

export type StepId = 'strip' | 'punish' | 'revert' | 'restore';
export type SkipReason =
  | 'unknownActor'
  | 'attackerAbove'
  | 'missingManageRoles'
  | 'missingBan'
  | 'missingKick'
  | 'notMember'
  | 'disabled'
  | 'nothingToDo'
  | 'noRestoreNeeded';
/** Why a step that was tried did not work. */
export type FailReason = 'discordDenied' | 'error';
export type ReasonCode = SkipReason | FailReason;

/** What the bot can do in this server (from the gateway cache). */
export interface BotFacts {
  permissions: bigint;
  /** Position of the bot's highest role. Discord only lets the bot act on members whose highest role is below this. */
  topPosition: number;
}
/** The attacker as Discord shows them right now. `present: false` means they already left or were removed. */
export interface TargetFacts {
  present: boolean;
  isBot: boolean;
  topPosition: number;
  /** Their roles, @everyone excluded. `managed` roles (bot and integration roles) cannot be removed by anyone. */
  roles: ReadonlyArray<{ id: string; position: number; managed: boolean }>;
}

export type StripPlan = { run: true; removeRoleIds: string[]; keepRoleIds: string[] } | { run: false; reason: SkipReason };
export type PunishPlan = { run: true; kind: Punishment; fellBackFrom?: Punishment } | { run: false; reason: SkipReason };
export interface ResponsePlan {
  strip: StripPlan;
  punish: PunishPlan;
  revert: { run: boolean; reason?: SkipReason };
  restore: { run: boolean; reason?: SkipReason };
}

export interface PlanInput {
  action: NukeAction;
  actorId: string | null;
  settings: ResponseSettings;
  bot: BotFacts;
  /** Null when the actor is unknown. */
  target: TargetFacts | null;
}

/**
 * The edge cases of Phase 2 item 7 live here, so they are all testable without Discord:
 *  - bot role too low / attacker above the bot: roles cannot be stripped and the member cannot be banned or kicked;
 *    everything else (revert, alert, restore) still runs and the alert says how to fix it;
 *  - missing permissions: a missing Ban Members falls back to kick; a missing Manage Roles skips the strip;
 *  - attacker already left: a ban still works (Discord bans by id), a kick does not;
 *  - unknown actor (role reorders): nobody to act on, so only alert and restore.
 */
export function planResponse(input: PlanInput): ResponsePlan {
  const { settings, bot, target, actorId } = input;
  const restore: ResponsePlan['restore'] = !settings.restore
    ? { run: false, reason: 'disabled' }
    : needsRestore(input.action)
      ? { run: true }
      : { run: false, reason: 'noRestoreNeeded' };

  if (actorId === null || target === null) {
    return { strip: { run: false, reason: 'unknownActor' }, punish: { run: false, reason: 'unknownActor' }, revert: { run: false, reason: 'unknownActor' }, restore };
  }

  const above = target.present && target.topPosition >= bot.topPosition;
  const canBan = hasPermission(bot.permissions, PERMISSION_BITS.banMembers);
  const canKick = hasPermission(bot.permissions, PERMISSION_BITS.kickMembers);

  let strip: StripPlan;
  if (!target.present) strip = { run: false, reason: 'notMember' };
  else if (above) strip = { run: false, reason: 'attackerAbove' };
  else if (!hasPermission(bot.permissions, PERMISSION_BITS.manageRoles)) strip = { run: false, reason: 'missingManageRoles' };
  else {
    const removable = target.roles.filter((r) => !r.managed && r.position < bot.topPosition).map((r) => r.id);
    strip = removable.length === 0 ? { run: false, reason: 'nothingToDo' } : { run: true, removeRoleIds: removable, keepRoleIds: target.roles.filter((r) => !removable.includes(r.id)).map((r) => r.id) };
  }

  const banPossible = canBan && !above; // banning someone who already left has no hierarchy
  const kickPossible = canKick && target.present && !above;
  let punish: PunishPlan;
  if (settings.punishment === 'ban') {
    if (banPossible) punish = { run: true, kind: 'ban' };
    else if (kickPossible) punish = { run: true, kind: 'kick', fellBackFrom: 'ban' };
    else punish = { run: false, reason: above ? 'attackerAbove' : 'missingBan' };
  } else if (kickPossible) punish = { run: true, kind: 'kick' };
  else punish = { run: false, reason: !target.present ? 'notMember' : above ? 'attackerAbove' : 'missingKick' };

  return { strip, punish, revert: settings.revert ? { run: true } : { run: false, reason: 'disabled' }, restore };
}

// ------------------------------------------------------------------ maintenance mode

export const MAINTENANCE_LIMITS = { defaultMinutes: 30, maxMinutes: 120, maxActors: 10 } as const;

/**
 * Bulk cleanup of channels, roles, webhooks and emoji is what maintenance mode allows. Bans, kicks, timeouts, bot additions,
 * dangerous permission grants and server settings changes are never suspended: they are not cleanup, and an attacker who
 * knows maintenance is on must not get free rein.
 */
export const MAINTENANCE_SUSPENDABLE: ReadonlySet<NukeAction> = new Set<NukeAction>([
  'channelCreate',
  'channelDelete',
  'channelOverwriteEdit',
  'roleCreate',
  'roleDelete',
  'rolePermissionEdit',
  'rolePositionEdit',
  'webhookCreate',
  'webhookEdit',
  'webhookDelete',
  'emojiDelete',
  'stickerDelete',
]);

export interface MaintenanceState {
  /** Epoch milliseconds when it ends by itself. */
  until: number;
  enabledBy: string;
  /** Only these people are covered. Null means everyone who is not blocked by the rule above. */
  actorIds: string[] | null;
}

export function clampMinutes(minutes: number | undefined): number {
  const m = typeof minutes === 'number' && Number.isFinite(minutes) ? Math.floor(minutes) : MAINTENANCE_LIMITS.defaultMinutes;
  return Math.min(Math.max(m, 1), MAINTENANCE_LIMITS.maxMinutes);
}

export function normalizeMaintenance(raw: unknown): MaintenanceState | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { until?: unknown; enabledBy?: unknown; actorIds?: unknown };
  if (typeof r.until !== 'number' || typeof r.enabledBy !== 'string') return null;
  const actorIds = Array.isArray(r.actorIds) ? r.actorIds.filter((x): x is string => typeof x === 'string') : null;
  return { until: r.until, enabledBy: r.enabledBy, actorIds };
}

/** True when this action by this person is currently allowed to pass without counting. `actorId` null is an unattributed signal (alert only). */
export function maintenanceCovers(state: MaintenanceState | null, action: NukeAction, actorId: string | null, now: number): boolean {
  if (!state || state.until <= now) return false;
  if (!MAINTENANCE_SUSPENDABLE.has(action)) return false;
  if (actorId === null || state.actorIds === null) return true;
  return state.actorIds.includes(actorId);
}
