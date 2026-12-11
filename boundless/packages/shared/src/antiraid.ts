import { hasPermission, type BotFacts } from './antinukeResponse';
import { PERMISSION_BITS } from './permissions';

/**
 * Anti-raid rules (Phase 3 item 1) as pure data and functions, so the bot, the API and the dashboard agree.
 * The bot gathers facts from Discord and carries out what these functions decide.
 */

// ------------------------------------------------------------------ settings

export const RAID_PRESETS = ['strict', 'balanced', 'light'] as const;
export type RaidPreset = (typeof RAID_PRESETS)[number];

/** "count or more humans joining inside the window" is a join wave. Strict reacts fastest. */
export const RAID_PRESET_THRESHOLDS: Record<RaidPreset, { count: number; windowSec: number }> = {
  strict: { count: 4, windowSec: 10 },
  balanced: { count: 7, windowSec: 10 },
  light: { count: 12, windowSec: 10 },
};

export const RAID_LIMITS = {
  joinCountMax: 100,
  joinWindowMaxSec: 300,
  cooldownMinMin: 5,
  cooldownMaxMin: 1440,
  /** Discord lets invites stay paused for at most 24 hours. */
  maxLockdownMinMax: 1440,
  timeoutMinMax: 1440,
  youngAgeMaxHours: 720,
  coordinatedMinMembers: { min: 3, max: 20 },
  coordinatedWindowSec: { min: 10, max: 300 },
} as const;

export const YOUNG_MODES = ['off', 'lockdown', 'always'] as const;
export type YoungMode = (typeof YOUNG_MODES)[number];
/** `block` bans the account (they cannot rejoin until unbanned); `kick` lets them try again later. */
export const YOUNG_ACTIONS = ['kick', 'block'] as const;
export type YoungAction = (typeof YOUNG_ACTIONS)[number];
export const LOCKDOWN_VERIFICATION_LEVELS = ['high', 'veryHigh'] as const;

/** Discord verification levels (API values). */
export const VERIFICATION_LEVEL = { none: 0, low: 1, medium: 2, high: 3, veryHigh: 4 } as const;

export interface RaidSettings {
  preset: RaidPreset;
  joinCount: number | null;
  joinWindowSec: number | null;
  lockdown: {
    raiseVerification: boolean;
    verificationLevel: (typeof LOCKDOWN_VERIFICATION_LEVELS)[number];
    pauseInvites: boolean;
    restrictEveryone: boolean;
    timeoutNewMembers: boolean;
    timeoutMinutes: number;
    /** Quiet time after the last suspicious join before the server unlocks by itself. */
    cooldownMin: number;
    /** A lockdown never lasts longer than this, however long the raid goes on. */
    maxMinutes: number;
  };
  youngAccounts: { mode: YoungMode; action: YoungAction; minAgeHours: number };
  coordinated: { enabled: boolean; minMembers: number; windowSec: number };
}

export const DEFAULT_RAID_SETTINGS: RaidSettings = {
  preset: 'balanced',
  joinCount: null,
  joinWindowSec: null,
  lockdown: { raiseVerification: true, verificationLevel: 'high', pauseInvites: true, restrictEveryone: true, timeoutNewMembers: false, timeoutMinutes: 60, cooldownMin: 15, maxMinutes: 180 },
  youngAccounts: { mode: 'lockdown', action: 'kick', minAgeHours: 72 },
  coordinated: { enabled: true, minMembers: 4, windowSec: 60 },
};

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const bool = (v: unknown, d: boolean): boolean => (typeof v === 'boolean' ? v : d);
const oneOf = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly unknown[]).includes(v) ? (v as T) : d);
const int = (v: unknown, min: number, max: number, d: number): number => (typeof v === 'number' && Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : d);
const intOrNull = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isInteger(v) ? Math.min(max, Math.max(min, v)) : null);

/** Defensive read of stored settings: unknown or out-of-range values fall back to the defaults instead of throwing. */
export function normalizeRaidSettings(raw: unknown): RaidSettings {
  const r = obj(raw);
  const l = obj(r.lockdown);
  const y = obj(r.youngAccounts);
  const c = obj(r.coordinated);
  const D = DEFAULT_RAID_SETTINGS;
  const maxMinutes = int(l.maxMinutes, 15, RAID_LIMITS.maxLockdownMinMax, D.lockdown.maxMinutes);
  return {
    preset: oneOf(RAID_PRESETS, r.preset, D.preset),
    joinCount: intOrNull(r.joinCount, 2, RAID_LIMITS.joinCountMax),
    joinWindowSec: intOrNull(r.joinWindowSec, 1, RAID_LIMITS.joinWindowMaxSec),
    lockdown: {
      raiseVerification: bool(l.raiseVerification, D.lockdown.raiseVerification),
      verificationLevel: oneOf(LOCKDOWN_VERIFICATION_LEVELS, l.verificationLevel, D.lockdown.verificationLevel),
      pauseInvites: bool(l.pauseInvites, D.lockdown.pauseInvites),
      restrictEveryone: bool(l.restrictEveryone, D.lockdown.restrictEveryone),
      timeoutNewMembers: bool(l.timeoutNewMembers, D.lockdown.timeoutNewMembers),
      timeoutMinutes: int(l.timeoutMinutes, 1, RAID_LIMITS.timeoutMinMax, D.lockdown.timeoutMinutes),
      cooldownMin: Math.min(maxMinutes, int(l.cooldownMin, RAID_LIMITS.cooldownMinMin, RAID_LIMITS.cooldownMaxMin, D.lockdown.cooldownMin)),
      maxMinutes,
    },
    youngAccounts: {
      mode: oneOf(YOUNG_MODES, y.mode, D.youngAccounts.mode),
      action: oneOf(YOUNG_ACTIONS, y.action, D.youngAccounts.action),
      minAgeHours: int(y.minAgeHours, 1, RAID_LIMITS.youngAgeMaxHours, D.youngAccounts.minAgeHours),
    },
    coordinated: {
      enabled: bool(c.enabled, D.coordinated.enabled),
      minMembers: int(c.minMembers, RAID_LIMITS.coordinatedMinMembers.min, RAID_LIMITS.coordinatedMinMembers.max, D.coordinated.minMembers),
      windowSec: int(c.windowSec, RAID_LIMITS.coordinatedWindowSec.min, RAID_LIMITS.coordinatedWindowSec.max, D.coordinated.windowSec),
    },
  };
}

export function resolveJoinThreshold(s: RaidSettings): { count: number; windowSec: number } {
  const p = RAID_PRESET_THRESHOLDS[s.preset];
  return { count: s.joinCount ?? p.count, windowSec: s.joinWindowSec ?? p.windowSec };
}

// ------------------------------------------------------------------ joins and coordination

/** What is remembered about one join, for a minute or two. No message text, nothing beyond what Discord shows everyone. */
export interface JoinRecord {
  userId: string;
  username: string;
  /** Avatar hash, or null for the default avatar. */
  avatar: string | null;
  /** When the account was created (ms). */
  createdAt: number;
  /** When it joined (ms). */
  joinedAt: number;
  /** Invite code used, when it could be told. */
  invite: string | null;
}

export const COORDINATION_SIGNALS = ['similarNames', 'sameAvatar', 'defaultAvatars', 'sameInvite', 'sameSecond'] as const;
export type CoordinationSignal = (typeof COORDINATION_SIGNALS)[number];

export interface CoordinatedFinding {
  signal: CoordinationSignal;
  userIds: string[];
  /** What they share: the normalized name stem, the avatar hash, the invite code, the second. */
  evidence: string;
}

const HOMOGLYPHS: Record<string, string> = { '0': 'o', '1': 'l', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };

/**
 * A name reduced to what a person would call "the same name": accents folded, a trailing number or underscore run dropped
 * (`raider1`, `raider_2`), then look-alike symbols turned into letters (`r4ider` and `raider` meet).
 */
export function nameSkeleton(name: string): string {
  const folded = name
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}@$!]+$/u, '');
  let out = '';
  for (const ch of folded) out += HOMOGLYPHS[ch] ?? ch;
  return out.replace(/[^\p{L}]+/gu, '');
}

const STEM_PREFIX = 6;

function largestGroup(records: readonly JoinRecord[], keyOf: (r: JoinRecord) => string | null): { key: string; members: JoinRecord[] } | null {
  const groups = new Map<string, JoinRecord[]>();
  for (const r of records) {
    const k = keyOf(r);
    if (!k) continue;
    const list = groups.get(k);
    if (list) list.push(r);
    else groups.set(k, [r]);
  }
  let best: { key: string; members: JoinRecord[] } | null = null;
  for (const [k, members] of groups) if (!best || members.length > best.members.length) best = { key: k, members };
  return best;
}

/**
 * Finds groups of recent joins that look like one operator: similar usernames, the same avatar, mostly default avatars, the
 * same invite code, the same join second. A finding needs at least `minMembers` different accounts. The window is applied here
 * so old records never count.
 */
export function analyzeJoins(records: readonly JoinRecord[], opts: { minMembers: number; windowSec: number; now: number }): CoordinatedFinding[] {
  const since = opts.now - opts.windowSec * 1000;
  const seen = new Set<string>();
  const recent = records.filter((r) => r.joinedAt >= since && !seen.has(r.userId) && seen.add(r.userId));
  if (recent.length < opts.minMembers) return [];
  const out: CoordinatedFinding[] = [];
  const push = (signal: CoordinationSignal, group: { key: string; members: JoinRecord[] } | null): void => {
    if (group && group.members.length >= opts.minMembers) out.push({ signal, userIds: group.members.map((m) => m.userId), evidence: group.key });
  };

  // A stem needs some length, or every two-letter name would match.
  const stemGroup = largestGroup(recent, (r) => {
    const s = nameSkeleton(r.username);
    return s.length >= 4 ? s : null;
  });
  const prefixGroup = largestGroup(recent, (r) => {
    const s = nameSkeleton(r.username);
    return s.length >= STEM_PREFIX ? s.slice(0, STEM_PREFIX) : null;
  });
  push('similarNames', (stemGroup?.members.length ?? 0) >= (prefixGroup?.members.length ?? 0) ? stemGroup : prefixGroup);
  push('sameAvatar', largestGroup(recent, (r) => r.avatar));
  // Default avatars are normal for new accounts, so they only count when nearly everyone in the window has one.
  const defaults = recent.filter((r) => r.avatar === null);
  if (defaults.length >= opts.minMembers && defaults.length / recent.length >= 0.8) {
    out.push({ signal: 'defaultAvatars', userIds: defaults.map((m) => m.userId), evidence: `${defaults.length}/${recent.length}` });
  }
  push('sameInvite', largestGroup(recent, (r) => r.invite));
  push('sameSecond', largestGroup(recent, (r) => String(Math.floor(r.joinedAt / 1000))));
  return out;
}

/** The accounts named by any finding, once each. */
export function flaggedUserIds(findings: readonly CoordinatedFinding[]): string[] {
  return [...new Set(findings.flatMap((f) => f.userIds))];
}

// ------------------------------------------------------------------ invite attribution

/** Which invite code a join used: the one code whose use count went up. More than one, or none, means we cannot tell. */
export function attributeInvite(before: ReadonlyMap<string, number>, after: ReadonlyMap<string, number>): string | null {
  const grew: string[] = [];
  for (const [code, uses] of after) if (uses > (before.get(code) ?? 0)) grew.push(code);
  // A one-use invite disappears when it is used up: a code that vanished counts as a use.
  for (const code of before.keys()) if (!after.has(code)) grew.push(code);
  return grew.length === 1 ? grew[0]! : null;
}

// ------------------------------------------------------------------ young accounts

export type YoungVerdict = 'allow' | 'kick' | 'block';

export function youngAccountVerdict(s: RaidSettings['youngAccounts'], accountCreatedAt: number, now: number, locked: boolean): YoungVerdict {
  if (s.mode === 'off') return 'allow';
  if (s.mode === 'lockdown' && !locked) return 'allow';
  return now - accountCreatedAt < s.minAgeHours * 3_600_000 ? s.action : 'allow';
}

// ------------------------------------------------------------------ lockdown plan

/**
 * What a lockdown takes away from @everyone. Nothing that stops people talking: only what raiders abuse (pinging everyone,
 * invite spam, link and file spam, outside emoji, thread spam, renaming themselves to look like staff).
 */
export const LOCKDOWN_EVERYONE_STRIP: bigint =
  (1n << 0n) | // create invite
  (1n << 14n) | // embed links
  (1n << 15n) | // attach files
  (1n << 17n) | // mention everyone
  (1n << 18n) | // use external emoji
  (1n << 26n) | // change nickname
  (1n << 35n) | // create public threads
  (1n << 36n) | // create private threads
  (1n << 37n) | // use external stickers
  (1n << 38n); // send messages in threads

export const LOCKDOWN_STEPS = ['verification', 'invites', 'everyone'] as const;
export type LockdownStep = (typeof LOCKDOWN_STEPS)[number];
export type LockdownSkip = 'disabled' | 'missing_permission' | 'already_set' | 'nothing_to_remove';

export interface LockdownPlan {
  verification: { run: true; level: number } | { run: false; reason: LockdownSkip };
  invites: { run: true } | { run: false; reason: LockdownSkip };
  everyone: { run: true; strip: bigint } | { run: false; reason: LockdownSkip };
}

export interface LockdownFacts {
  bot: BotFacts;
  verificationLevel: number;
  everyonePermissions: bigint;
}

export function planLockdown(settings: RaidSettings['lockdown'], facts: LockdownFacts): LockdownPlan {
  const manageGuild = hasPermission(facts.bot.permissions, PERMISSION_BITS.manageGuild);
  const manageRoles = hasPermission(facts.bot.permissions, PERMISSION_BITS.manageRoles);

  const wanted = VERIFICATION_LEVEL[settings.verificationLevel];
  const verification: LockdownPlan['verification'] = !settings.raiseVerification
    ? { run: false, reason: 'disabled' }
    : !manageGuild
      ? { run: false, reason: 'missing_permission' }
      : facts.verificationLevel >= wanted
        ? { run: false, reason: 'already_set' }
        : { run: true, level: wanted };

  const invites: LockdownPlan['invites'] = !settings.pauseInvites ? { run: false, reason: 'disabled' } : !manageGuild ? { run: false, reason: 'missing_permission' } : { run: true };

  const strip = facts.everyonePermissions & LOCKDOWN_EVERYONE_STRIP;
  const everyone: LockdownPlan['everyone'] = !settings.restrictEveryone ? { run: false, reason: 'disabled' } : !manageRoles ? { run: false, reason: 'missing_permission' } : strip === 0n ? { run: false, reason: 'nothing_to_remove' } : { run: true, strip };

  return { verification, invites, everyone };
}

// ------------------------------------------------------------------ lockdown state

export const LOCKDOWN_TRIGGERS = ['wave', 'coordinated', 'manual', 'mentions'] as const;
export type LockdownTrigger = (typeof LOCKDOWN_TRIGGERS)[number];

/** Kept in Redis while a server is locked. It holds what to put back, so an unlock works after a restart. */
export interface LockdownState {
  id: string;
  guildId: string;
  trigger: LockdownTrigger;
  /** Who started it: a user id for a manual lockdown, null for an automatic one. */
  startedBy: string | null;
  startedAt: number;
  endsAt: number;
  /** The hard end: `endsAt` never goes past it. */
  limitAt: number;
  restore: {
    verificationLevel: number | null;
    /** The level the lockdown set, so an unlock only undoes its own change. */
    verificationRaisedTo: number | null;
    /** @everyone permission bits that were removed, as a decimal string. */
    everyoneStripped: string | null;
    invitesPaused: boolean;
  };
  joins: number;
  youngRemoved: number;
  timedOut: number;
  flagged: number;
  signals: CoordinationSignal[];
}

/** The new end time when the raid goes on: a full cooldown from now, never past the hard limit. */
/** Number of bits set in a permission field (how many permissions a lockdown removed). */
export function countBits(v: bigint): number {
  let n = 0;
  for (let x = v; x > 0n; x >>= 1n) if ((x & 1n) === 1n) n++;
  return n;
}

export function extendedEnd(state: Pick<LockdownState, 'endsAt' | 'limitAt'>, now: number, cooldownMin: number): number {
  return Math.min(state.limitAt, Math.max(state.endsAt, now + cooldownMin * 60_000));
}

export function parseLockdownState(raw: string | null): LockdownState | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Partial<LockdownState>;
    if (typeof s.id !== 'string' || typeof s.guildId !== 'string' || typeof s.endsAt !== 'number' || typeof s.startedAt !== 'number' || !s.restore) return null;
    return {
      id: s.id,
      guildId: s.guildId,
      trigger: (LOCKDOWN_TRIGGERS as readonly unknown[]).includes(s.trigger) ? (s.trigger as LockdownTrigger) : 'manual',
      startedBy: typeof s.startedBy === 'string' ? s.startedBy : null,
      startedAt: s.startedAt,
      endsAt: s.endsAt,
      limitAt: typeof s.limitAt === 'number' ? s.limitAt : s.endsAt,
      restore: {
        verificationLevel: typeof s.restore.verificationLevel === 'number' ? s.restore.verificationLevel : null,
        verificationRaisedTo: typeof s.restore.verificationRaisedTo === 'number' ? s.restore.verificationRaisedTo : null,
        everyoneStripped: typeof s.restore.everyoneStripped === 'string' ? s.restore.everyoneStripped : null,
        invitesPaused: s.restore.invitesPaused === true,
      },
      joins: s.joins ?? 0,
      youngRemoved: s.youngRemoved ?? 0,
      timedOut: s.timedOut ?? 0,
      flagged: s.flagged ?? 0,
      signals: Array.isArray(s.signals) ? (s.signals.filter((x) => (COORDINATION_SIGNALS as readonly unknown[]).includes(x)) as CoordinationSignal[]) : [],
    };
  } catch {
    return null;
  }
}
