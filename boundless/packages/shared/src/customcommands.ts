import { neutralizeMassMentions } from './automations';

/**
 * Custom commands (Phase 5 item 4): text or embed replies a server defines itself, answered to a text command (`!name args`).
 * Pure rules live here (validation, variables, access checks) so the bot, the dashboard and the ChangeRequest processor agree.
 * No zod in this file: the stored shape is checked in moduleConfigs.ts with `validateCustomCommand`.
 */
export const CC_LIMITS = {
  nameMax: 32,
  contentMax: 2000,
  titleMax: 256,
  descriptionMax: 4000,
  /** Longest argument text a reply may echo back. */
  argsMax: 1500,
  cooldownMaxSec: 86_400,
  defaultCooldownSec: 5,
  rolesMax: 10,
  channelsMax: 25,
  randomChoicesMax: 25,
  randomMax: 1_000_000,
} as const;

export const CC_TYPES = ['text', 'embed'] as const;
export type CustomCommandType = (typeof CC_TYPES)[number];

/** Lowercase letters, digits, `_` and `-`; same alphabet the text-command parser accepts. */
export const CC_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const SNOWFLAKE = /^\d{17,20}$/;

export interface CustomCommand {
  /** Unique per server and also the text the member types. */
  name: string;
  enabled: boolean;
  type: CustomCommandType;
  /** The reply text, or the embed description. Variables are filled in when it runs. */
  content: string;
  /** Embed only. */
  title: string | null;
  /** Embed only: 0 to 0xFFFFFF. */
  color: number | null;
  /** Seconds the same member waits before using this command again. */
  cooldownSec: number;
  /** Empty means everyone. Otherwise the member needs at least one of these roles. */
  roleIds: string[];
  /** Empty means every channel. */
  channelIds: string[];
  createdBy: string | null;
  createdAt: number;
}

export type CustomCommandIssue = 'name' | 'type' | 'content' | 'title' | 'color' | 'cooldown' | 'roles' | 'channels';

export function validateCustomCommand(c: CustomCommand): CustomCommandIssue[] {
  const issues: CustomCommandIssue[] = [];
  if (typeof c.name !== 'string' || !CC_NAME_PATTERN.test(c.name)) issues.push('name');
  if (!CC_TYPES.includes(c.type)) issues.push('type');
  const max = c.type === 'embed' ? CC_LIMITS.descriptionMax : CC_LIMITS.contentMax;
  if (typeof c.content !== 'string' || c.content.trim().length === 0 || c.content.length > max) issues.push('content');
  if (c.title !== null && (typeof c.title !== 'string' || c.title.length === 0 || c.title.length > CC_LIMITS.titleMax)) issues.push('title');
  if (c.color !== null && (!Number.isInteger(c.color) || c.color < 0 || c.color > 0xffffff)) issues.push('color');
  if (!Number.isInteger(c.cooldownSec) || c.cooldownSec < 0 || c.cooldownSec > CC_LIMITS.cooldownMaxSec) issues.push('cooldown');
  if (!Array.isArray(c.roleIds) || c.roleIds.length > CC_LIMITS.rolesMax || c.roleIds.some((r) => !SNOWFLAKE.test(r))) issues.push('roles');
  if (!Array.isArray(c.channelIds) || c.channelIds.length > CC_LIMITS.channelsMax || c.channelIds.some((r) => !SNOWFLAKE.test(r))) issues.push('channels');
  return issues;
}

/** The raw stored list (whatever is in the config), for counting. Unreadable rows still count: nobody can dodge the limit by storing junk. */
export function rawCustomCommands(raw: unknown): unknown[] {
  const list = (raw as { commands?: unknown } | null | undefined)?.commands;
  return Array.isArray(list) ? list : [];
}

/** Valid commands only. A row that cannot be read is ignored here (and left alone in storage). Duplicate names keep the first. */
export function normalizeCustomCommands(raw: unknown): CustomCommand[] {
  const seen = new Set<string>();
  const out: CustomCommand[] = [];
  for (const row of rawCustomCommands(raw)) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Partial<CustomCommand>;
    const c: CustomCommand = {
      name: typeof r.name === 'string' ? r.name : '',
      enabled: r.enabled !== false,
      type: (r.type ?? 'text') as CustomCommandType,
      content: typeof r.content === 'string' ? r.content : '',
      title: r.title ?? null,
      color: r.color ?? null,
      cooldownSec: r.cooldownSec ?? CC_LIMITS.defaultCooldownSec,
      roleIds: r.roleIds ?? [],
      channelIds: r.channelIds ?? [],
      createdBy: r.createdBy ?? null,
      createdAt: r.createdAt ?? 0,
    };
    if (validateCustomCommand(c).length > 0 || seen.has(c.name)) continue;
    seen.add(c.name);
    out.push(c);
  }
  return out;
}

/** Why a member may not use a command here, or null when allowed. Empty restriction lists mean "everyone" and "everywhere". */
export function accessDenied(c: Pick<CustomCommand, 'enabled' | 'roleIds' | 'channelIds'>, channelId: string, memberRoleIds: readonly string[]): 'disabled' | 'channel' | 'role' | null {
  if (!c.enabled) return 'disabled';
  if (c.channelIds.length > 0 && !c.channelIds.includes(channelId)) return 'channel';
  if (c.roleIds.length > 0 && !c.roleIds.some((r) => memberRoleIds.includes(r))) return 'role';
  return null;
}

export interface CommandVars {
  userId: string;
  userName: string;
  server: string;
  channelId: string;
  /** What the member typed after the command name, split into words. */
  args: readonly string[];
}

const VARIABLE = /\{(user\.name|user\.id|user|server|channel|args\.[1-9]|args|random(?::[^{}]{1,200})?)\}/g;

/** A whole number from `min-max` (both inside 0..randomMax), or null when the text is not that. */
function parseRange(text: string): { min: number; max: number } | null {
  const m = /^(\d{1,7})-(\d{1,7})$/.exec(text.trim());
  if (!m) return null;
  const min = Number(m[1]);
  const max = Number(m[2]);
  return min <= max && max <= CC_LIMITS.randomMax ? { min, max } : null;
}

/**
 * Fills in the variables. It makes one pass, so text a member typed (`{args}`) is never read as a variable itself.
 *  `{user}` mention, `{user.name}`, `{user.id}`, `{server}`, `{channel}` mention, `{args}` everything typed, `{args.1}` to `{args.9}` one word,
 *  `{random}` 1 to 100, `{random:1-6}` a number in a range, `{random:red|green|blue}` one of the choices.
 * Unknown names and malformed `{random:...}` stay as written. The result can never ping @everyone or @here.
 */
export function renderCommand(template: string, v: CommandVars, random: () => number = Math.random, maxLength: number = CC_LIMITS.contentMax): string {
  const pickInt = (min: number, max: number): number => min + Math.floor(random() * (max - min + 1));
  const out = template.replace(VARIABLE, (whole: string, name: string) => {
    switch (name) {
      case 'user':
        return `<@${v.userId}>`;
      case 'user.name':
        return v.userName;
      case 'user.id':
        return v.userId;
      case 'server':
        return v.server;
      case 'channel':
        return `<#${v.channelId}>`;
      case 'args':
        return v.args.join(' ').slice(0, CC_LIMITS.argsMax);
    }
    if (name.startsWith('args.')) return (v.args[Number(name.slice(5)) - 1] ?? '').slice(0, CC_LIMITS.argsMax);
    if (name === 'random') return String(pickInt(1, 100));
    const spec = name.slice('random:'.length);
    const range = parseRange(spec);
    if (range) return String(pickInt(range.min, range.max));
    const choices = spec.split('|').map((s) => s.trim()).filter(Boolean);
    if (choices.length >= 2 && choices.length <= CC_LIMITS.randomChoicesMax) return choices[pickInt(0, choices.length - 1)]!;
    return whole;
  });
  return neutralizeMassMentions(out).slice(0, maxLength);
}

/** A name that is free to use as a custom command: valid shape, not a built-in command or alias (the bot passes the built-in names it knows). */
export function checkNewName(raw: string, builtIn: (name: string) => boolean, existing: readonly string[]): { ok: true; name: string } | { ok: false; reason: 'name' | 'reserved' | 'exists' } {
  const name = raw.trim().toLowerCase();
  if (!CC_NAME_PATTERN.test(name)) return { ok: false, reason: 'name' };
  if (builtIn(name)) return { ok: false, reason: 'reserved' };
  if (existing.includes(name)) return { ok: false, reason: 'exists' };
  return { ok: true, name };
}
