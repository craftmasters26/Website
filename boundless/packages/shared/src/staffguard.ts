import { DANGEROUS_PERMISSION_MASK } from './antinuke';
import { STAFF_PERMISSION_MASK } from './permissions';

/**
 * Staff guard (Phase 3 item 3) as pure data and functions, so the bot, the API and the dashboard agree.
 * Idea: a sensitive role given to a risky account (new account, just joined, or flagged) is taken back at once and reported.
 */

export const STAFFGUARD_LIMITS = {
  sensitiveRolesMax: 25,
  exemptUsersMax: 25,
  accountAgeDaysMax: 365,
  memberAgeHoursMax: 720,
  /** One alert per member inside this window; the role is still taken back every time. */
  alertCooldownSec: 600,
  /** A role change in the audit log counts as "this grant" when it is no older than this. */
  grantLookbackMs: 120_000,
} as const;

export interface StaffGuardSettings {
  /** Roles that are always sensitive, whatever permissions they hold. */
  sensitiveRoleIds: string[];
  /** Also treat any role with a staff or dangerous permission as sensitive. */
  autoDetect: boolean;
  /** An account younger than this many days is risky. */
  minAccountAgeDays: number;
  /** A member who joined this server less than this many hours ago has no history here and is risky. */
  minMemberAgeHours: number;
  /** Accounts on the Boundless blacklist are risky. */
  checkFlagged: boolean;
  /** Also DM the server owner (the log channel is always told). */
  notifyOwner: boolean;
  /** Members who may receive sensitive roles whatever their age (the owner's own vouching list). */
  exemptUserIds: string[];
}

export const DEFAULT_STAFFGUARD_SETTINGS: StaffGuardSettings = {
  sensitiveRoleIds: [],
  autoDetect: true,
  minAccountAgeDays: 30,
  minMemberAgeHours: 72,
  checkFlagged: true,
  notifyOwner: true,
  exemptUserIds: [],
};

const SNOWFLAKE = /^\d{15,25}$/;

/** Keeps valid snowflakes only, once each, up to `max`. */
export function cleanIdList(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const v of raw) if (typeof v === 'string' && SNOWFLAKE.test(v) && !out.includes(v)) out.push(v);
  return out.slice(0, max);
}

function intIn(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === 'number' && Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : fallback;
}

/** Defensive read of stored settings: unknown or out-of-range values fall back to the defaults instead of throwing. */
export function normalizeStaffGuardSettings(raw: unknown): StaffGuardSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_STAFFGUARD_SETTINGS;
  return {
    sensitiveRoleIds: cleanIdList(o.sensitiveRoleIds, STAFFGUARD_LIMITS.sensitiveRolesMax),
    autoDetect: typeof o.autoDetect === 'boolean' ? o.autoDetect : d.autoDetect,
    minAccountAgeDays: intIn(o.minAccountAgeDays, 0, STAFFGUARD_LIMITS.accountAgeDaysMax, d.minAccountAgeDays),
    minMemberAgeHours: intIn(o.minMemberAgeHours, 0, STAFFGUARD_LIMITS.memberAgeHoursMax, d.minMemberAgeHours),
    checkFlagged: typeof o.checkFlagged === 'boolean' ? o.checkFlagged : d.checkFlagged,
    notifyOwner: typeof o.notifyOwner === 'boolean' ? o.notifyOwner : d.notifyOwner,
    exemptUserIds: cleanIdList(o.exemptUserIds, STAFFGUARD_LIMITS.exemptUsersMax),
  };
}

// ------------------------------------------------------------------ which roles are sensitive

/** Permissions that make a role sensitive when `autoDetect` is on: every staff permission plus every dangerous one. */
export const SENSITIVE_PERMISSION_MASK = STAFF_PERMISSION_MASK | DANGEROUS_PERMISSION_MASK;

export interface RoleFacts {
  id: string;
  permissions: bigint;
  /** A role made by an integration or a bot. People cannot be given these, so they are never sensitive here. */
  managed: boolean;
}

export function isSensitiveRole(role: RoleFacts, settings: StaffGuardSettings): boolean {
  if (role.managed) return false;
  if (settings.sensitiveRoleIds.includes(role.id)) return true;
  return settings.autoDetect && (role.permissions & SENSITIVE_PERMISSION_MASK) !== 0n;
}

// ------------------------------------------------------------------ which accounts are risky

export type RiskFinding = { signal: 'flagged' } | { signal: 'new_account'; days: number } | { signal: 'new_member'; hours: number };

export interface RiskFacts {
  /** Account creation time (ms). */
  createdAt: number;
  /** When the member joined this server (ms). Null when Discord did not say. */
  joinedAt: number | null;
  flagged: boolean;
}

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

/** Why an account counts as risky. Empty means it is not. */
export function assessRisk(facts: RiskFacts, settings: StaffGuardSettings, now: number): RiskFinding[] {
  const out: RiskFinding[] = [];
  if (settings.checkFlagged && facts.flagged) out.push({ signal: 'flagged' });
  const accountAge = now - facts.createdAt;
  if (settings.minAccountAgeDays > 0 && accountAge < settings.minAccountAgeDays * DAY_MS) out.push({ signal: 'new_account', days: Math.max(0, Math.floor(accountAge / DAY_MS)) });
  if (facts.joinedAt !== null && settings.minMemberAgeHours > 0) {
    const stay = now - facts.joinedAt;
    if (stay < settings.minMemberAgeHours * HOUR_MS) out.push({ signal: 'new_member', hours: Math.max(0, Math.floor(stay / HOUR_MS)) });
  }
  return out;
}

// ------------------------------------------------------------------ what was added, and by whom

/**
 * The roles a member gained. When the previous state is unknown (Discord did not give us the old member), `known` is false and
 * every current role is a candidate: the caller then needs the audit log to prove a grant before it acts.
 */
export function addedRoles(oldRoleIds: readonly string[] | null, roleIds: readonly string[]): { roleIds: string[]; known: boolean } {
  if (oldRoleIds === null) return { roleIds: [...roleIds], known: false };
  const before = new Set(oldRoleIds);
  return { roleIds: roleIds.filter((id) => !before.has(id)), known: true };
}

/** The slice of an audit-log entry this module reads (REST shape). */
export interface RoleAuditEntry {
  id: string;
  action_type: number;
  user_id: string | null;
  target_id: string | null;
  changes?: Array<{ key: string; new_value?: unknown }>;
}

export const MEMBER_ROLE_UPDATE_ACTION = 25;
const DISCORD_EPOCH = 1_420_070_400_000n;

/** When a snowflake was made (ms). Audit-log entry ids are snowflakes, so this is when the change happened. */
export function snowflakeTime(id: string): number {
  try {
    return Number((BigInt(id) >> 22n) + DISCORD_EPOCH);
  } catch {
    return 0;
  }
}

/** Who gave `roleId` to `userId`, from recent audit entries. Null when no entry shows the grant. `grantorId` is null if Discord omitted it. */
export function findRoleGrant(entries: readonly RoleAuditEntry[], userId: string, roleId: string, now: number): { grantorId: string | null } | null {
  let best: { at: number; grantorId: string | null } | null = null;
  for (const e of entries) {
    if (e.action_type !== MEMBER_ROLE_UPDATE_ACTION || e.target_id !== userId) continue;
    const at = snowflakeTime(e.id);
    if (now - at > STAFFGUARD_LIMITS.grantLookbackMs) continue;
    const added = e.changes?.some((c) => c.key === '$add' && Array.isArray(c.new_value) && c.new_value.some((r) => (r as { id?: unknown } | null)?.id === roleId));
    if (added && (!best || at > best.at)) best = { at, grantorId: e.user_id };
  }
  return best ? { grantorId: best.grantorId } : null;
}
