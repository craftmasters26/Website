import { AUDIT_LOG_EVENT, DANGEROUS_PERMISSION_MASK, grantsDangerous, type AuditEntryLike, type NukeAction } from './antinuke';
import { revertOpsFor, type RevertOp } from './antinukeResponse';
import { PERMISSION_BITS } from './permissions';
import { cleanIdList } from './staffguard';

/**
 * Anti-nuke "guard" settings: per-event limits per minute and per hour, heat per action, auto quarantine, member prunes and the
 * vanity-URL guard. They sit next to the burst thresholds in `antinuke.ts` (the preset) and never loosen them: a server is
 * caught by whichever of the two notices first.
 */

export const NUKE_LIMIT_GROUPS = ['kicksBans', 'roleCreations', 'roleDeletions', 'channelCreations', 'channelDeletions', 'webhookCreations', 'webhookDeletions'] as const;
export type NukeLimitGroup = (typeof NUKE_LIMIT_GROUPS)[number];

/** The actions that count towards each group. */
export const LIMIT_GROUP_ACTIONS: Record<NukeLimitGroup, readonly NukeAction[]> = {
  kicksBans: ['memberKick', 'memberBan'],
  roleCreations: ['roleCreate'],
  roleDeletions: ['roleDelete'],
  channelCreations: ['channelCreate'],
  channelDeletions: ['channelDelete'],
  webhookCreations: ['webhookCreate'],
  webhookDeletions: ['webhookDelete'],
};

export function limitGroupOf(action: NukeAction): NukeLimitGroup | null {
  for (const g of NUKE_LIMIT_GROUPS) if (LIMIT_GROUP_ACTIONS[g].includes(action)) return g;
  return null;
}

export const GUARD_LIMITS = {
  minuteMax: 100,
  hourMax: 1_000,
  heatMax: 100,
  whitelistMax: 50,
  /** Everyone's heat reaches this. */
  heatTrigger: 100,
  /** Heat cooled per minute. 10 means a full 100 takes ten minutes to cool, so slow, steady damage still adds up. */
  heatCoolPerMinute: 10,
  /** Roles held by at least this share of members count as "main roles" for the public-role guard. */
  mainRoleShare: 0.5,
} as const;

export interface NukeLimit {
  enabled: boolean;
  /** This many in one minute is an attack. */
  minuteLimit: number;
  /** This many in one hour is an attack. */
  hourLimit: number;
  /** Heat added per action (percent of the 100 that triggers a response). */
  heat: number;
}

export interface QuarantineSettings {
  enabled: boolean;
  /** Also watch roles nobody holds yet (not only roles in use). */
  strictMode: boolean;
  /** Also watch a dangerous role being handed to another member. */
  strictMemberRole: boolean;
  /** Protect @everyone and the main roles from dangerous permissions. Trusted users are not exempt here: only the owner is. */
  monitorPublicRoles: boolean;
  /** Protect @everyone and the main roles from dangerous channel permissions. */
  monitorChannelPermissions: boolean;
  /** People who may hand out dangerous permissions (on top of the owner and the trusted users). */
  whitelistUserIds: string[];
}

export interface GuardSettings {
  limits: Record<NukeLimitGroup, NukeLimit>;
  /** Count a member prune as many kicks. */
  detectPrunes: boolean;
  /** Anyone who changes the server's vanity URL is punished. */
  guardVanity: boolean;
  quarantine: QuarantineSettings;
}

const lim = (enabled: boolean, minuteLimit: number, hourLimit: number, heat: number): NukeLimit => ({ enabled, minuteLimit, hourLimit, heat });

export const DEFAULT_NUKE_LIMITS: Record<NukeLimitGroup, NukeLimit> = {
  kicksBans: lim(true, 5, 15, 20),
  roleCreations: lim(true, 5, 15, 10),
  roleDeletions: lim(true, 3, 10, 25),
  channelCreations: lim(true, 4, 12, 16),
  channelDeletions: lim(true, 3, 8, 25),
  webhookCreations: lim(false, 3, 10, 15),
  webhookDeletions: lim(false, 3, 8, 10),
};

export const DEFAULT_QUARANTINE: QuarantineSettings = {
  enabled: false,
  strictMode: false,
  strictMemberRole: false,
  monitorPublicRoles: false,
  monitorChannelPermissions: false,
  whitelistUserIds: [],
};

export function defaultGuardSettings(): GuardSettings {
  return {
    limits: Object.fromEntries(NUKE_LIMIT_GROUPS.map((g) => [g, { ...DEFAULT_NUKE_LIMITS[g] }])) as Record<NukeLimitGroup, NukeLimit>,
    detectPrunes: true,
    guardVanity: false,
    quarantine: { ...DEFAULT_QUARANTINE, whitelistUserIds: [] },
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
const int = (v: unknown, min: number, max: number, d: number): number => (typeof v === 'number' && Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : d);

/** Defensive read of the guard part of the stored `antinuke` config. Never throws. */
export function normalizeGuardSettings(raw: unknown): GuardSettings {
  const d = defaultGuardSettings();
  const r = isRecord(raw) ? raw : {};
  const given = isRecord(r.limits) ? r.limits : {};
  const limits = {} as Record<NukeLimitGroup, NukeLimit>;
  for (const g of NUKE_LIMIT_GROUPS) {
    const o = isRecord(given[g]) ? (given[g] as Record<string, unknown>) : {};
    const base = d.limits[g];
    const minuteLimit = int(o.minuteLimit, 1, GUARD_LIMITS.minuteMax, base.minuteLimit);
    // An hour allows at least as many as a minute.
    const hourLimit = Math.max(minuteLimit, int(o.hourLimit, 1, GUARD_LIMITS.hourMax, base.hourLimit));
    limits[g] = { enabled: bool(o.enabled, base.enabled), minuteLimit, hourLimit, heat: int(o.heat, 0, GUARD_LIMITS.heatMax, base.heat) };
  }
  const q = isRecord(r.quarantine) ? r.quarantine : {};
  return {
    limits,
    detectPrunes: bool(r.detectPrunes, d.detectPrunes),
    guardVanity: bool(r.guardVanity, d.guardVanity),
    quarantine: {
      enabled: bool(q.enabled, d.quarantine.enabled),
      strictMode: bool(q.strictMode, d.quarantine.strictMode),
      strictMemberRole: bool(q.strictMemberRole, d.quarantine.strictMemberRole),
      monitorPublicRoles: bool(q.monitorPublicRoles, d.quarantine.monitorPublicRoles),
      monitorChannelPermissions: bool(q.monitorChannelPermissions, d.quarantine.monitorChannelPermissions),
      whitelistUserIds: cleanIdList(q.whitelistUserIds, GUARD_LIMITS.whitelistMax),
    },
  };
}

// ---------------------------------------------------------------- heat

export interface NukeHeat {
  heat: number;
  at: number;
}

/** Heat now, after cooling. */
export function coolNukeHeat(state: NukeHeat | null, now: number): NukeHeat {
  if (!state || state.heat <= 0) return { heat: 0, at: now };
  const minutes = Math.max(0, now - state.at) / 60_000;
  return { heat: Math.max(0, Math.round((state.heat - minutes * GUARD_LIMITS.heatCoolPerMinute) * 1000) / 1000), at: now };
}

/** Cools, then adds. Returns the new heat. */
export function addNukeHeat(state: NukeHeat | null, amount: number, now: number): NukeHeat {
  const cooled = coolNukeHeat(state, now);
  return { heat: Math.round((cooled.heat + Math.max(0, amount)) * 1000) / 1000, at: now };
}

export const nukeHeatTtlMs = (state: NukeHeat): number => Math.ceil((state.heat / GUARD_LIMITS.heatCoolPerMinute) * 60_000) + 60_000;

// ---------------------------------------------------------------- auto quarantine

/** Dangerous permissions in a channel overwrite (a channel version of `DANGEROUS_PERMISSION_MASK`). */
export const DANGEROUS_CHANNEL_MASK = PERMISSION_BITS.manageChannels | PERMISSION_BITS.manageRoles | PERMISSION_BITS.manageWebhooks | PERMISSION_BITS.mentionEveryone;

export type QuarantineKind = 'role' | 'memberRole' | 'publicRole' | 'channelPermission';

export interface QuarantineFinding {
  kind: QuarantineKind;
  /** Public-role findings are not excused by the whitelist or the trusted list. Only the owner and the bot are exempt. */
  ignoresWhitelist: boolean;
  /** The undo steps for this one change (never the actor's other work). */
  revert: RevertOp[];
}

export interface QuarantineContext {
  guildId: string;
  /** Permission bits of a role from the gateway cache. */
  rolePermissions(roleId: string): bigint | undefined;
  /** How many members hold a role, or undefined when unknown. */
  roleMemberCount(roleId: string): number | undefined;
  /** Members in the server (for "main roles"). */
  memberCount: number;
}

const toBits = (v: unknown): bigint => {
  if (typeof v === 'bigint') return v;
  if (typeof v !== 'string' && typeof v !== 'number') return 0n;
  try {
    return BigInt(v);
  } catch {
    return 0n;
  }
};

/** @everyone, or a role most members hold. */
export function isPublicRole(roleId: string, ctx: Pick<QuarantineContext, 'guildId' | 'roleMemberCount' | 'memberCount'>): boolean {
  if (roleId === ctx.guildId) return true;
  const held = ctx.roleMemberCount(roleId);
  return held !== undefined && ctx.memberCount > 0 && held / ctx.memberCount >= GUARD_LIMITS.mainRoleShare;
}

const asId = (v: unknown): string | null => (typeof v === 'string' && /^\d{15,25}$/.test(v) ? v : null);

/**
 * What an audit entry means for auto quarantine: zero or more findings. Pure. The caller decides who is exempt
 * (see `ignoresWhitelist`) and carries out the quarantine.
 */
export function quarantineFindings(entry: AuditEntryLike, q: QuarantineSettings, ctx: QuarantineContext): QuarantineFinding[] {
  if (!q.enabled) return [];
  const A = AUDIT_LOG_EVENT;
  const change = (key: string) => entry.changes.find((c) => c.key === key);
  const out: QuarantineFinding[] = [];
  switch (entry.action) {
    case A.ROLE_CREATE:
    case A.ROLE_UPDATE: {
      const p = change('permissions');
      const target = asId(entry.targetId);
      if (!p || !target || !grantsDangerous(entry.action === A.ROLE_CREATE ? 0n : p.old, p.new)) break;
      const revert = entry.action === A.ROLE_UPDATE ? revertOpsFor(entry, { rolePermissions: ctx.rolePermissions }) : [{ kind: 'deleteRole', id: target } as RevertOp];
      if (q.monitorPublicRoles && isPublicRole(target, ctx)) out.push({ kind: 'publicRole', ignoresWhitelist: true, revert });
      else if (q.strictMode || (ctx.roleMemberCount(target) ?? 0) > 0) out.push({ kind: 'role', ignoresWhitelist: false, revert });
      break;
    }
    case A.MEMBER_ROLE_UPDATE: {
      if (!q.strictMemberRole) break;
      const added = change('$add')?.new;
      const ids = Array.isArray(added) ? added.map((r) => String((r as { id?: unknown }).id ?? '')) : [];
      if (ids.some((id) => ((ctx.rolePermissions(id) ?? 0n) & DANGEROUS_PERMISSION_MASK) !== 0n)) {
        out.push({ kind: 'memberRole', ignoresWhitelist: false, revert: revertOpsFor(entry, { rolePermissions: ctx.rolePermissions }) });
      }
      break;
    }
    case A.CHANNEL_OVERWRITE_CREATE:
    case A.CHANNEL_OVERWRITE_UPDATE: {
      if (!q.monitorChannelPermissions) break;
      const who = asId(entry.overwriteTargetId);
      const allow = change('allow');
      if (!who || !allow || !isPublicRole(who, ctx)) break;
      if ((toBits(allow.new) & DANGEROUS_CHANNEL_MASK & ~toBits(allow.old)) !== 0n) out.push({ kind: 'channelPermission', ignoresWhitelist: true, revert: [] });
      break;
    }
    default:
      break;
  }
  return out;
}

/** Who a finding may not touch: the owner and the bot always; the whitelist and trusted users unless the finding ignores them. */
export function isQuarantineExempt(
  finding: Pick<QuarantineFinding, 'ignoresWhitelist'>,
  actorId: string,
  who: { ownerId: string; selfId: string | null; trustedUserIds: readonly string[]; whitelistUserIds: readonly string[] },
): boolean {
  if (actorId === who.ownerId || actorId === who.selfId) return true;
  if (finding.ignoresWhitelist) return false;
  return who.trustedUserIds.includes(actorId) || who.whitelistUserIds.includes(actorId);
}

/** Does a guild update change the vanity URL? */
export const changesVanity = (entry: AuditEntryLike): boolean => entry.action === AUDIT_LOG_EVENT.GUILD_UPDATE && entry.changes.some((c) => c.key === 'vanity_url_code');
