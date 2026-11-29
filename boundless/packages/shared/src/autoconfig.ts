import { z } from 'zod';
import { snowflake } from './config';

/**
 * `/autoconfig` (Phase 10 item 1): three ready-made protection levels. The plan below is data, so tests can check every patch
 * against the module schemas and the dashboard can show the same list later. Nothing here talks to Discord.
 */
export const AUTOCONFIG_LEVELS = ['light', 'balanced', 'strict'] as const;
export type AutoconfigLevel = (typeof AUTOCONFIG_LEVELS)[number];

export const AUTOCONFIG_LOG_CHANNEL = 'boundless-logs';
export const AUTOCONFIG_SECURITY_ROLE = 'Boundless Security';

export interface PlanItem {
  module: string;
  enabled: boolean;
  /** Shallow-merged into the module's config (nested objects are sent whole). */
  patch: Record<string, unknown>;
}

const TIMEOUT_5 = { strikes: 3, action: 'timeout', timeoutMinutes: 60 } as const;

/** The module settings each level applies, in the order they are applied. Verification is separate: it needs Discord channels and roles. */
export function autoconfigPlan(level: AutoconfigLevel): PlanItem[] {
  const base: PlanItem[] = [
    { module: 'logging', enabled: true, patch: {} },
    { module: 'backups', enabled: true, patch: { auto: true, intervalMin: level === 'light' ? 60 : level === 'balanced' ? 30 : 10, beforeRisky: true } },
    { module: 'antinuke', enabled: true, patch: { preset: level, punishment: level === 'light' ? 'kick' : 'ban', revert: true, restore: true } },
    { module: 'antiraid', enabled: true, patch: level === 'strict' ? { preset: 'strict', youngAccounts: { mode: 'lockdown', action: 'kick', minAgeHours: 72 } } : { preset: level } },
    { module: 'botquarantine', enabled: true, patch: {} },
  ];
  if (level === 'light') return base;
  const more: PlanItem[] = [
    {
      module: 'automod',
      enabled: true,
      patch:
        level === 'strict'
          ? {
              decayMinutes: 1440,
              dmUser: true,
              ladder: [{ strikes: 1, action: 'delete', timeoutMinutes: 0 }, { strikes: 2, action: 'warn', timeoutMinutes: 0 }, { ...TIMEOUT_5 }, { strikes: 5, action: 'kick', timeoutMinutes: 0 }, { strikes: 7, action: 'ban', timeoutMinutes: 0 }],
            }
          : { dmUser: true },
    },
    { module: 'antispam', enabled: true, patch: {} },
    { module: 'antiwebhook', enabled: true, patch: {} },
    { module: 'staffguard', enabled: true, patch: { autoDetect: true, notifyOwner: true, minAccountAgeDays: level === 'strict' ? 30 : 7 } },
    { module: 'antiimpersonation', enabled: true, patch: { action: level === 'strict' ? 'rename' : 'alert', actOn: 'high', checkAvatars: true } },
  ];
  return [...base, ...more];
}

/** The verification setup a level asks for: none for light, the button for balanced, the image captcha (and removal on failure) for strict. */
export function autoconfigVerification(level: AutoconfigLevel): { mode: 'button' | 'captcha'; extra: Record<string, unknown> } | null {
  if (level === 'light') return null;
  if (level === 'balanced') return { mode: 'button', extra: {} };
  return { mode: 'captcha', extra: { kickOnFailure: true, kickOnTimeout: true, timeoutMinutes: 30 } };
}

const BeforeSchema = z.object({ enabled: z.boolean(), config: z.record(z.string(), z.unknown()) });

/** What `/autoconfig undo` needs: the state before the FIRST run, and what the runs created. Kept as the `autoconfig` module's config. */
export const AutoconfigSnapshotSchema = z.object({
  level: z.enum(AUTOCONFIG_LEVELS),
  at: z.number().int().min(0),
  by: snowflake,
  modules: z.record(z.string(), BeforeSchema),
  /** The server's main log channel before the first run (`null` = none). Absent: the first run did not touch it. */
  logChannelBefore: snowflake.nullable().optional(),
  created: z.object({
    roleIds: z.array(snowflake).max(10).default([]),
    channelIds: z.array(snowflake).max(10).default([]),
    securityRoleIds: z.array(snowflake).max(10).default([]),
  }),
});
export type AutoconfigSnapshot = z.infer<typeof AutoconfigSnapshotSchema>;

export const SNAPSHOT_JSON_MAX = 150_000;

export const AutoconfigConfigSchema = z.object({
  last: AutoconfigSnapshotSchema.nullable()
    .refine((s) => s === null || JSON.stringify(s).length <= SNAPSHOT_JSON_MAX, 'the undo snapshot is too large')
    .default(null),
});
export type AutoconfigConfig = z.infer<typeof AutoconfigConfigSchema>;

const union = (a: string[], b: string[]): string[] => [...new Set([...a, ...b])];

/**
 * A second run must not overwrite the undo data of the first (that would make "undo" go back to the first run's result, not to
 * the server as it was). The ORIGINAL "before" of each module wins; created things add up; level and time come from the newest run.
 */
export function mergeSnapshots(prev: AutoconfigSnapshot | null, next: AutoconfigSnapshot): AutoconfigSnapshot {
  if (!prev) return next;
  const logBefore = prev.logChannelBefore !== undefined ? prev.logChannelBefore : next.logChannelBefore;
  return {
    level: next.level,
    at: next.at,
    by: next.by,
    modules: { ...next.modules, ...prev.modules },
    ...(logBefore !== undefined ? { logChannelBefore: logBefore } : {}),
    created: {
      roleIds: union(prev.created.roleIds, next.created.roleIds),
      channelIds: union(prev.created.channelIds, next.created.channelIds),
      securityRoleIds: union(prev.created.securityRoleIds, next.created.securityRoleIds),
    },
  };
}

/** Slash commands that manage what `/config` cannot edit in a menu (lists, panels, rules). Shown next to a module. */
export const MODULE_COMMAND_HINTS: Readonly<Record<string, string>> = {
  antinuke: '/antinuke',
  backups: '/backup',
  antiraid: '/raid',
  verification: '/verification',
  staffguard: '/staffguard',
  automod: '/automod',
  logging: '/logs',
  moderation: '/case',
  automations: '/automation',
  customcommands: '/customcommand',
  network: '/network',
  reactionroles: '/reactionroles',
  tickets: '/ticketpanel',
  welcome: '/welcome',
  invitetracker: '/invites',
  polls: '/poll',
  embeds: '/embed',
  search: '/searchsettings',
  statscounters: '/counters',
  socialcounters: '/socialcounters',
  tempchannels: '/tempchannels',
  timedmessages: '/timedmessage',
  socialalerts: '/alerts',
  birthdays: '/birthday',
  economy: '/economy-admin',
  giveaways: '/giveaway',
  achievements: '/achievementsadmin',
  starboard: '/starboard',
  suggestions: '/suggestion',
  xp: '/xp',
  leaderboard: '/lbsettings',
  personalizer: '/personalize',
  prefix: '/prefix',
};
