/**
 * `/diagnostic` (Phase 10 item 3): pure checks. The bot gathers `DiagnosticFacts` from Discord and the settings; this file decides
 * what is wrong and which i18n keys explain the fix. No discord.js, no I/O, so the same checks can run in the dashboard or API later.
 *
 * Every issue has a stable id. The text lives in the catalogs: `diag.issue.<id>` (what is wrong) and `diag.fix.<id>` (exactly what to do).
 */
import { getModule, PRIVILEGED_INTENTS, type IntentName } from './modules';
import type { GuildConfig } from './config';

// ------------------------------------------------------------------ permissions

/** Discord permission bits used here. Kept as bigint literals so this file needs no discord.js. */
export const DISCORD_PERMISSION_BITS = {
  KickMembers: 1n << 1n,
  BanMembers: 1n << 2n,
  Administrator: 1n << 3n,
  ManageChannels: 1n << 4n,
  ManageGuild: 1n << 5n,
  AddReactions: 1n << 6n,
  ViewAuditLog: 1n << 7n,
  ViewChannel: 1n << 10n,
  SendMessages: 1n << 11n,
  ManageMessages: 1n << 13n,
  EmbedLinks: 1n << 14n,
  ReadMessageHistory: 1n << 16n,
  MoveMembers: 1n << 24n,
  ManageNicknames: 1n << 27n,
  ManageRoles: 1n << 28n,
  ManageWebhooks: 1n << 29n,
  ModerateMembers: 1n << 40n,
} as const;
export type PermissionName = keyof typeof DISCORD_PERMISSION_BITS;

/** Permissions a module needs server-wide to do its job. `Administrator` covers everything, so it is never listed. */
export const MODULE_PERMISSIONS: Readonly<Record<string, readonly PermissionName[]>> = {
  antinuke: ['ViewAuditLog', 'BanMembers', 'ManageRoles', 'ManageChannels', 'ManageGuild', 'ManageWebhooks'],
  antiraid: ['ManageGuild', 'ManageRoles', 'KickMembers', 'ModerateMembers'],
  antispam: ['ManageMessages', 'ModerateMembers'],
  antiwebhook: ['ManageWebhooks'],
  botquarantine: ['ManageRoles', 'KickMembers'],
  verification: ['ManageRoles', 'ManageChannels', 'KickMembers'],
  staffguard: ['ManageRoles'],
  antiimpersonation: ['ManageNicknames', 'KickMembers'],
  automod: ['ManageMessages', 'ModerateMembers', 'KickMembers', 'BanMembers'],
  backups: ['ManageRoles', 'ManageChannels', 'ManageWebhooks'],
  logging: ['ViewAuditLog'],
  network: ['BanMembers'],
  moderation: ['KickMembers', 'BanMembers', 'ModerateMembers', 'ManageMessages', 'ManageNicknames'],
  reactionroles: ['ManageRoles', 'AddReactions'],
  tickets: ['ManageChannels', 'ManageRoles'],
  welcome: ['ManageRoles'],
  invitetracker: ['ManageGuild'],
  statscounters: ['ManageChannels'],
  tempchannels: ['ManageChannels', 'MoveMembers'],
  xp: ['ManageRoles'],
  birthdays: ['ManageRoles'],
  giveaways: ['ManageRoles'],
};

/** What the bot needs in a channel where it posts (log channels, the verification panel). */
export const CHANNEL_POST_PERMISSIONS: readonly PermissionName[] = ['ViewChannel', 'SendMessages', 'EmbedLinks'];

export function hasAdministrator(bits: bigint): boolean {
  return (bits & DISCORD_PERMISSION_BITS.Administrator) !== 0n;
}

/** The names in `need` that `have` lacks. Administrator has everything. */
export function missingPermissions(have: bigint, need: readonly PermissionName[]): PermissionName[] {
  if (hasAdministrator(have)) return [];
  return need.filter((name) => (have & DISCORD_PERMISSION_BITS[name]) === 0n);
}

export interface PermissionOverwrite {
  id: string;
  /** 0 = role, 1 = member (Discord's numbering). */
  type: number;
  allow: bigint;
  deny: bigint;
}

/**
 * The permissions the bot really has in one channel (Discord's documented order): server-wide permissions, then the @everyone
 * overwrite, then the combined overwrites of the bot's roles, then the bot's own member overwrite. Administrator wins over everything.
 * `guildId` is also the @everyone role id.
 */
export function channelPermissions(input: { guildId: string; botUserId: string; botRoleIds: readonly string[]; basePermissions: bigint; overwrites: readonly PermissionOverwrite[] }): bigint {
  if (hasAdministrator(input.basePermissions)) return ~0n & ((1n << 64n) - 1n);
  let perms = input.basePermissions;
  const everyone = input.overwrites.find((o) => o.type === 0 && o.id === input.guildId);
  if (everyone) perms = (perms & ~everyone.deny) | everyone.allow;
  const roleIds = new Set(input.botRoleIds);
  let allow = 0n;
  let deny = 0n;
  for (const o of input.overwrites) {
    if (o.type === 0 && o.id !== input.guildId && roleIds.has(o.id)) {
      allow |= o.allow;
      deny |= o.deny;
    }
  }
  perms = (perms & ~deny) | allow;
  const member = input.overwrites.find((o) => o.type === 1 && o.id === input.botUserId);
  if (member) perms = (perms & ~member.deny) | member.allow;
  return perms;
}

export const PERMISSION_LABELS: Readonly<Record<PermissionName, string>> = {
  KickMembers: 'Kick Members',
  BanMembers: 'Ban Members',
  Administrator: 'Administrator',
  ManageChannels: 'Manage Channels',
  ManageGuild: 'Manage Server',
  AddReactions: 'Add Reactions',
  ViewAuditLog: 'View Audit Log',
  ViewChannel: 'View Channel',
  SendMessages: 'Send Messages',
  ManageMessages: 'Manage Messages',
  EmbedLinks: 'Embed Links',
  ReadMessageHistory: 'Read Message History',
  MoveMembers: 'Move Members',
  ManageNicknames: 'Manage Nicknames',
  ManageRoles: 'Manage Roles',
  ManageWebhooks: 'Manage Webhooks',
  ModerateMembers: 'Timeout Members',
};

export function formatPermissionList(names: readonly PermissionName[]): string {
  return names.map((n) => PERMISSION_LABELS[n]).join(', ');
}

// ------------------------------------------------------------------ what to look at

/** A channel the settings point at. The bot probes each one and reports unreachable ones. */
export interface ChannelTarget {
  channelId: string;
  /** Module id that uses it (`core` for the main log channel). Shown to the admin so they know what breaks. */
  module: string;
  /** True when the channel must hold the verification panel (also needs Read Message History). */
  needs: readonly PermissionName[];
}

/**
 * Every channel the current settings send messages to, one entry per (channel, module). Only modules that are on count,
 * and a log category that is switched off is ignored. The main log channel is always checked.
 */
export function channelTargets(config: GuildConfig): ChannelTarget[] {
  const out: ChannelTarget[] = [];
  const seen = new Set<string>();
  const add = (channelId: unknown, module: string, needs: readonly PermissionName[] = CHANNEL_POST_PERMISSIONS): void => {
    if (typeof channelId !== 'string' || !/^\d{17,20}$/.test(channelId)) return;
    const k = `${channelId}:${module}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ channelId, module, needs });
  };
  const on = (id: string): boolean => config.modules[id]?.enabled === true;
  const cfg = (id: string): Record<string, unknown> => config.modules[id]?.config ?? {};

  add(config.core.logChannelId, 'core');
  if (on('logging')) {
    const cats = (cfg('logging').categories ?? {}) as Record<string, { enabled?: boolean; channelId?: string | null } | undefined>;
    for (const route of Object.values(cats)) if (route && route.enabled !== false) add(route.channelId, 'logging');
  }
  if (on('automod')) add(cfg('automod').logChannelId, 'automod');
  if (on('moderation')) add(cfg('moderation').logChannelId, 'moderation');
  if (on('network')) add(cfg('network').logChannelId, 'network');
  if (on('tickets')) add(cfg('tickets').logChannelId, 'tickets');
  if (on('verification')) add(cfg('verification').channelId, 'verification', [...CHANNEL_POST_PERMISSIONS, 'ReadMessageHistory']);
  if (on('welcome')) {
    const w = cfg('welcome') as { welcome?: { enabled?: boolean; channelId?: string | null }; goodbye?: { enabled?: boolean; channelId?: string | null } };
    if (w.welcome?.enabled !== false) add(w.welcome?.channelId, 'welcome');
    if (w.goodbye?.enabled !== false) add(w.goodbye?.channelId, 'welcome');
  }
  return out;
}

/** Roles that enabled modules must be able to give or take away. The bot's top role has to sit above each of them. */
export interface ManagedRoleTarget {
  roleId: string;
  module: string;
}

export function managedRoleTargets(config: GuildConfig): ManagedRoleTarget[] {
  const out: ManagedRoleTarget[] = [];
  const seen = new Set<string>();
  const add = (roleId: unknown, module: string): void => {
    if (typeof roleId !== 'string' || !/^\d{17,20}$/.test(roleId)) return;
    const k = `${roleId}:${module}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ roleId, module });
  };
  const on = (id: string): boolean => config.modules[id]?.enabled === true;
  const cfg = (id: string): Record<string, unknown> => config.modules[id]?.config ?? {};
  if (on('verification')) {
    add(cfg('verification').unverifiedRoleId, 'verification');
    add(cfg('verification').verifiedRoleId, 'verification');
  }
  if (on('welcome')) for (const id of (cfg('welcome').autoRoleIds as unknown[] | undefined) ?? []) add(id, 'welcome');
  return out;
}

// ------------------------------------------------------------------ facts and issues

export type DiagnosticSeverity = 'error' | 'warning' | 'info';

export const DIAGNOSTIC_ISSUE_IDS = [
  'cannot_inspect',
  'roles_above_bot',
  'danger_above_bot',
  'missing_permissions',
  'missing_intents',
  'intent_not_approved',
  'channel_missing',
  'channel_no_access',
  'no_log_channel',
  'verification_incomplete',
  'backup_none',
  'backup_stale',
  'backup_auto_off',
  'no_security_role',
] as const;
export type DiagnosticIssueId = (typeof DIAGNOSTIC_ISSUE_IDS)[number];

export interface DiagnosticIssue {
  id: DiagnosticIssueId;
  severity: DiagnosticSeverity;
  /** The module the problem hurts, when there is one. */
  module: string | null;
  /** Values for the `{placeholders}` of the two messages. */
  vars: Record<string, string | number>;
}

export interface ChannelProbe {
  channelId: string;
  module: string;
  needs: readonly PermissionName[];
  /** False: the channel was deleted or the bot cannot see it at all. */
  exists: boolean;
  /** The bot's permissions in the channel (null when it does not exist). */
  permissions: bigint | null;
}

export interface DiagnosticFacts {
  now: number;
  /** Module ids that are switched on. */
  enabledModules: readonly string[];
  /** Null when the bot could not read its own member or the role list. Role and permission checks are then skipped, with one `cannot_inspect` issue. */
  bot: { topRolePosition: number; permissions: bigint } | null;
  /** Roles the enabled modules must manage, with their position. A role that no longer exists has `position: null`. */
  managedRoles: ReadonlyArray<{ roleId: string; name: string | null; position: number | null; module: string; managed: boolean }>;
  /** Up to a few names of ordinary roles above the bot's top role that carry powerful permissions. */
  powerfulRolesAbove: readonly string[];
  /** Intent names the running client asked for. */
  activeIntents: readonly string[];
  /** Whether Discord has approved each privileged intent for this application. Null = unknown (not read yet). */
  privilegedApproved: Partial<Record<IntentName, boolean>> | null;
  channels: readonly ChannelProbe[];
  /** True when a log channel is set anywhere (main channel or any enabled category route). */
  hasLogChannel: boolean;
  backups: { auto: boolean; intervalMin: number; latestAt: number | null };
  hasSecurityRole: boolean;
  verification: { enabled: boolean; configured: boolean };
}

/** An automatic backup is "late" once it is older than this many intervals (a few missed runs are normal during an attack freeze). */
export const BACKUP_STALE_INTERVALS = 3;
/** Minimum age (minutes) before a backup counts as stale, so a 5-minute interval does not warn after 15 minutes. */
export const BACKUP_STALE_MIN_MINUTES = 60;

const SEVERITY_ORDER: Record<DiagnosticSeverity, number> = { error: 0, warning: 1, info: 2 };

function formatAge(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 120) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  return hours < 72 ? `${hours} h` : `${Math.round(hours / 24)} d`;
}

/** Runs every check. Errors first, then warnings, then notes; within a severity the order is stable. */
export function runDiagnostic(facts: DiagnosticFacts): DiagnosticIssue[] {
  const issues: DiagnosticIssue[] = [];
  const enabled = new Set(facts.enabledModules);
  const isProt = (m: string): boolean => getModule(m)?.protected === true;
  const sev = (m: string): DiagnosticSeverity => (isProt(m) ? 'error' : 'warning');
  const push = (id: DiagnosticIssueId, severity: DiagnosticSeverity, module: string | null, vars: Record<string, string | number> = {}): void => {
    issues.push({ id, severity, module, vars });
  };

  // --- bot role position and server-wide permissions
  if (!facts.bot) {
    push('cannot_inspect', 'error', null);
  } else {
    const { topRolePosition, permissions } = facts.bot;
    const above = facts.managedRoles.filter((r) => r.position !== null && !r.managed && r.position >= topRolePosition);
    if (above.length > 0) {
      const names = [...new Set(above.map((r) => r.name ?? r.roleId))];
      push('roles_above_bot', 'error', above[0]!.module, { roles: names.slice(0, 5).join(', '), count: names.length, rolePosition: topRolePosition });
    }
    if (enabled.has('antinuke') && facts.powerfulRolesAbove.length > 0) {
      push('danger_above_bot', 'warning', 'antinuke', { roles: facts.powerfulRolesAbove.slice(0, 5).join(', '), count: facts.powerfulRolesAbove.length });
    }
    for (const moduleId of [...enabled].sort()) {
      const need = MODULE_PERMISSIONS[moduleId];
      if (!need) continue;
      const missing = missingPermissions(permissions, need);
      if (missing.length > 0) push('missing_permissions', sev(moduleId), moduleId, { module: moduleId, permissions: formatPermissionList(missing) });
    }
  }

  // --- gateway intents of the modules that are on
  const needed = new Set<IntentName>();
  for (const moduleId of enabled) for (const i of getModule(moduleId)?.intents ?? []) needed.add(i);
  const active = new Set(facts.activeIntents);
  const lacking = [...needed].filter((i) => !active.has(i)).sort();
  if (lacking.length > 0) push('missing_intents', 'error', null, { intents: lacking.join(', ') });
  if (facts.privilegedApproved) {
    const off = PRIVILEGED_INTENTS.filter((i) => needed.has(i) && facts.privilegedApproved?.[i] === false);
    if (off.length > 0) push('intent_not_approved', 'error', null, { intents: off.join(', ') });
  }

  // --- channels the settings point at
  for (const probe of facts.channels) {
    if (!probe.exists || probe.permissions === null) {
      push('channel_missing', sev(probe.module === 'core' ? 'logging' : probe.module), probe.module, { channel: `<#${probe.channelId}>`, where: probe.module });
      continue;
    }
    const missing = missingPermissions(probe.permissions, probe.needs);
    if (missing.length > 0) push('channel_no_access', sev(probe.module === 'core' ? 'logging' : probe.module), probe.module, { channel: `<#${probe.channelId}>`, where: probe.module, permissions: formatPermissionList(missing) });
  }
  const protectedOn = [...enabled].filter(isProt);
  if (!facts.hasLogChannel && (enabled.has('logging') || protectedOn.length > 0)) {
    push('no_log_channel', 'warning', 'logging', {});
  }

  // --- verification
  if (facts.verification.enabled && !facts.verification.configured) push('verification_incomplete', 'error', 'verification');

  // --- backups
  const protectionWithoutBackups = enabled.has('antinuke') && !enabled.has('backups');
  if (enabled.has('backups')) {
    const { latestAt, intervalMin, auto } = facts.backups;
    if (latestAt === null) {
      push('backup_none', enabled.has('antinuke') ? 'error' : 'warning', 'backups');
    } else if (auto) {
      const age = facts.now - latestAt;
      const limit = Math.max(BACKUP_STALE_INTERVALS * intervalMin, BACKUP_STALE_MIN_MINUTES) * 60_000;
      if (age > limit) push('backup_stale', enabled.has('antinuke') ? 'error' : 'warning', 'backups', { age: formatAge(age), interval: intervalMin });
    }
    if (!auto && enabled.has('antinuke')) push('backup_auto_off', 'warning', 'backups');
  } else if (protectionWithoutBackups) {
    push('backup_none', 'warning', 'backups', {});
  }

  // --- who can manage protected modules
  if (protectedOn.length > 0 && !facts.hasSecurityRole) push('no_security_role', 'info', null, { count: protectedOn.length });

  return issues.map((issue, index) => ({ issue, index })).sort((a, b) => SEVERITY_ORDER[a.issue.severity] - SEVERITY_ORDER[b.issue.severity] || a.index - b.index).map((x) => x.issue);
}

/** Intent names every enabled module needs together (`requiredIntents()` is the same for all modules; this one respects what is switched on). */
export function intentsForModules(enabledModules: readonly string[]): IntentName[] {
  const set = new Set<IntentName>();
  for (const id of enabledModules) for (const i of getModule(id)?.intents ?? []) set.add(i);
  return [...set].sort();
}

export function issueMessageKey(id: DiagnosticIssueId): `diag.issue.${DiagnosticIssueId}` {
  return `diag.issue.${id}`;
}
export function fixMessageKey(id: DiagnosticIssueId): `diag.fix.${DiagnosticIssueId}` {
  return `diag.fix.${id}`;
}
