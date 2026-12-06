import { z } from 'zod';
import { LIMITS } from './limits';

/**
 * XP and levels (Phase 9 item 1). Pure rules only: the level curve, the settings, multipliers, anti-farm checks, level roles and the
 * level-up text, so the bot, the dashboard (15D) and the ChangeRequest processor (10C) agree. The bot side lives in `apps/bot/src/xp`.
 */
export const XP_LIMITS = {
  /** Highest level reachable. Keeps the level search and every number far below the 2^53 limit. */
  maxLevel: 1000,
  maxMultiplier: 5,
  minMultiplier: 0,
  multiplierRoles: 25,
  multiplierChannels: 25,
  ignoredChannels: 50,
  ignoredRoles: 50,
  /** One manual XP change, in either direction. */
  manualMax: 1_000_000,
  /** Rows accepted by one `/xp import`. */
  importMaxRows: 5000,
  importMaxBytes: 256 * 1024,
  levelUpTemplateMax: 500,
  /** Pending XP is written to Postgres this often, in batches (never per message). */
  flushIntervalMs: 10_000,
  flushBatch: 2000,
  /** Batches written per flush tick. One batch per tick capped the drain at flushBatch / flushIntervalMs = 200 changes/s per cluster, below the high-scenario peak of about 280/s (11B load test); 10 batches is 2,000/s. */
  flushRoundsPerTick: 10,
  /** Voice XP is awarded once per minute. */
  voiceTickMs: 60_000,
  /** Largest amount one message may ever add, after multipliers. */
  messageXpCeiling: 500,
  stateCacheMax: 50_000,
  stateCacheTtlMs: 30 * 60_000,
} as const;

/** What a new server gets until it sets its own text: "@user has reached level 3. GG!" (the picture is attached by default). */
export const DEFAULT_LEVEL_UP_MESSAGE = '{user} has reached level **{level}**. GG!';

export const LEVEL_UP_MODES = ['channel', 'dm', 'off'] as const;
export type LevelUpMode = (typeof LEVEL_UP_MODES)[number];
export const LEVEL_ROLE_MODES = ['stack', 'replace'] as const;
export type LevelRoleMode = (typeof LEVEL_ROLE_MODES)[number];

const snowflake = z.string().regex(/^\d{17,20}$/);
const multiplier = z.number().min(XP_LIMITS.minMultiplier).max(XP_LIMITS.maxMultiplier);

export const XpConfigSchema = z.object({
  message: z
    .object({
      min: z.number().int().min(0).max(100).default(15),
      max: z.number().int().min(0).max(100).default(25),
      cooldownSec: z.number().int().min(5).max(3600).default(60),
      /** Anti-farm: a message with fewer visible characters than this earns nothing. */
      minChars: z.number().int().min(0).max(100).default(3),
      /** Anti-farm: the same text from the same member again within this many seconds earns nothing. */
      duplicateWindowSec: z.number().int().min(0).max(3600).default(120),
    })
    .default({}),
  voice: z
    .object({
      enabled: z.boolean().default(true),
      perMinute: z.number().int().min(0).max(100).default(10),
      /** Anti-farm: a channel pays only while at least this many real people are in it. */
      minPeople: z.number().int().min(1).max(20).default(2),
      /** Anti-farm: muted or deafened members earn nothing. */
      requireUnmuted: z.boolean().default(true),
    })
    .default({}),
  multipliers: z
    .object({
      roles: z.array(z.object({ roleId: snowflake, multiplier })).max(XP_LIMITS.multiplierRoles).default([]),
      channels: z.array(z.object({ channelId: snowflake, multiplier })).max(XP_LIMITS.multiplierChannels).default([]),
    })
    .default({}),
  ignoredChannels: z.array(snowflake).max(XP_LIMITS.ignoredChannels).default([]),
  ignoredRoles: z.array(snowflake).max(XP_LIMITS.ignoredRoles).default([]),
  levelUp: z
    .object({
      mode: z.enum(LEVEL_UP_MODES).default('channel'),
      /** Where announcements go in `channel` mode. Empty: the channel the member was chatting in. */
      channelId: snowflake.nullable().default(null),
      message: z.string().max(XP_LIMITS.levelUpTemplateMax).default(DEFAULT_LEVEL_UP_MESSAGE),
      /** Attach the "Level-up!" picture (avatar, old level and new level) to the announcement. */
      card: z.boolean().default(true),
    })
    .default({}),
  levelRoles: z.array(z.object({ level: z.number().int().min(1).max(XP_LIMITS.maxLevel), roleId: snowflake })).max(LIMITS.levelRoles).default([]),
  levelRoleMode: z.enum(LEVEL_ROLE_MODES).default('stack'),
});
export type XpConfig = z.infer<typeof XpConfigSchema>;

/** Reads a stored module config. Anything invalid falls back to the defaults, so a bad edit never stops XP from working. */
export function normalizeXpConfig(raw: unknown): XpConfig {
  const parsed = XpConfigSchema.safeParse(raw ?? {});
  const cfg = parsed.success ? parsed.data : XpConfigSchema.parse({});
  if (cfg.message.max < cfg.message.min) return { ...cfg, message: { ...cfg.message, max: cfg.message.min } };
  return cfg;
}

// ---------------------------------------------------------------- the curve

/** XP needed to go from `level` to `level + 1`. */
export function xpToNext(level: number): number {
  const l = Math.max(0, Math.floor(level));
  return 5 * l * l + 50 * l + 100;
}

/** Total XP at which `level` starts (level 0 starts at 0). */
export function totalXpForLevel(level: number): number {
  const l = Math.min(XP_LIMITS.maxLevel, Math.max(0, Math.floor(level)));
  if (l === 0) return 0;
  return (5 * (l - 1) * l * (2 * l - 1)) / 6 + (50 * l * (l - 1)) / 2 + 100 * l;
}

/** The level a total XP amount reaches. Binary search, so it is exact and fast for any amount. */
export function levelFromXp(xp: number): number {
  const total = Math.max(0, Math.floor(xp));
  let lo = 0;
  let hi = XP_LIMITS.maxLevel;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (totalXpForLevel(mid) <= total) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export interface LevelProgress {
  level: number;
  /** XP earned inside the current level. */
  into: number;
  /** XP the current level needs in total. */
  needed: number;
  /** 0 to 1. */
  fraction: number;
}

export function levelProgress(xp: number): LevelProgress {
  const total = Math.max(0, Math.floor(xp));
  const level = levelFromXp(total);
  const into = total - totalXpForLevel(level);
  const needed = xpToNext(level);
  return { level, into, needed, fraction: level >= XP_LIMITS.maxLevel ? 1 : Math.min(1, into / needed) };
}

// ---------------------------------------------------------------- gains

/** A whole number between `min` and `max` inclusive. `rand` returns [0, 1). */
export function rollXp(min: number, max: number, rand: () => number = Math.random): number {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return lo + Math.floor(rand() * (hi - lo + 1));
}

/**
 * The multiplier for one gain. The best role multiplier the member has (not a product: stacking roles must not explode) times the
 * channel multiplier, capped. A channel or role set to 0 means "no XP" too.
 */
export function computeMultiplier(cfg: Pick<XpConfig, 'multipliers'>, memberRoleIds: readonly string[], channelId: string | null): number {
  let role = 1;
  let best = false;
  for (const r of cfg.multipliers.roles) {
    if (!memberRoleIds.includes(r.roleId)) continue;
    if (!best || r.multiplier > role) role = r.multiplier;
    best = true;
  }
  const channel = channelId ? cfg.multipliers.channels.find((c) => c.channelId === channelId)?.multiplier ?? 1 : 1;
  return Math.min(XP_LIMITS.maxMultiplier, role * channel);
}

/** Applies a multiplier to a base gain. Rounds to the nearest whole XP, capped by the ceiling. Zero stays zero. */
export function applyMultiplier(base: number, mult: number): number {
  if (base <= 0 || mult <= 0) return 0;
  return Math.min(XP_LIMITS.messageXpCeiling, Math.max(1, Math.round(base * mult)));
}

/** True when the member or channel is excluded from XP by the settings. `parentId` is the channel's category, if any. */
export function isXpExcluded(cfg: Pick<XpConfig, 'ignoredChannels' | 'ignoredRoles'>, memberRoleIds: readonly string[], channelId: string | null, parentId: string | null = null): boolean {
  if (channelId && cfg.ignoredChannels.includes(channelId)) return true;
  if (parentId && cfg.ignoredChannels.includes(parentId)) return true;
  return cfg.ignoredRoles.some((r) => memberRoleIds.includes(r));
}

/** Characters that count toward the minimum length: letters, digits and symbols, not spaces or invisible characters. */
export function visibleLength(text: string): number {
  return Array.from(text.replace(/[\s\u200B-\u200F\u2060\uFEFF]/gu, '')).length;
}

/** A stable short form of a message for the duplicate check (case, spacing and surrounding punctuation ignored). */
export function messageFingerprint(text: string): string {
  const cleaned = text.toLowerCase().replace(/[\s\u200B-\u200F\u2060\uFEFF]+/gu, ' ').trim();
  let h = 2166136261; // FNV-1a: small and fast, this is not a security hash
  for (const ch of cleaned) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return `${cleaned.length}:${h.toString(36)}`;
}

// ---------------------------------------------------------------- level roles

export interface RoleChange {
  add: string[];
  remove: string[];
}

/**
 * Which level roles a member should gain and lose when their level becomes `level`. `stack` keeps every role up to the level;
 * `replace` keeps only the highest one. Roles the member is not supposed to hold are listed in `remove` only when
 * `memberRoleIds` is known, so we never ask Discord to remove a role the member does not have.
 */
export function levelRoleChanges(levelRoles: XpConfig['levelRoles'], mode: LevelRoleMode, level: number, memberRoleIds: readonly string[]): RoleChange {
  const earned = [...levelRoles].filter((r) => r.level <= level).sort((a, b) => a.level - b.level);
  const keep = new Set((mode === 'replace' ? earned.slice(-1) : earned).map((r) => r.roleId));
  const all = new Set(levelRoles.map((r) => r.roleId));
  const add = [...keep].filter((id) => !memberRoleIds.includes(id));
  const remove = [...all].filter((id) => !keep.has(id) && memberRoleIds.includes(id));
  return { add, remove };
}

// ---------------------------------------------------------------- text

/** Fills `{user}`, `{level}`, `{xp}`, `{server}`. Unknown names stay as typed. */
export function renderLevelUpMessage(template: string, vars: { user: string; level: number; xp: number; server: string }): string {
  return template.replace(/\{(user|level|xp|server)\}/g, (_m, name: 'user' | 'level' | 'xp' | 'server') => String(vars[name]));
}

// ---------------------------------------------------------------- manual tools

export type ManualOp = 'give' | 'remove' | 'set';

/** The new total after a manual change. Never below 0 and never above the last level's XP. */
export function applyManual(current: number, op: ManualOp, amount: number): number {
  const cap = totalXpForLevel(XP_LIMITS.maxLevel);
  const a = Math.min(XP_LIMITS.manualMax, Math.max(0, Math.floor(amount)));
  const next = op === 'give' ? current + a : op === 'remove' ? current - a : a;
  return Math.min(cap, Math.max(0, next));
}

export interface ImportRow {
  userId: string;
  xp: number;
}

/**
 * Reads an import file: JSON (`[{"userId":"123","xp":4000}]` or `{"123":4000}`) or lines of `userId,xp` (a header line is skipped).
 * Bad rows are counted, not fatal. Duplicate users keep the last row.
 */
export function parseXpImport(text: string): { rows: ImportRow[]; skipped: number; truncated: boolean } {
  const out = new Map<string, number>();
  let skipped = 0;
  const take = (id: unknown, xp: unknown): void => {
    const uid = typeof id === 'string' || typeof id === 'number' ? String(id).trim() : '';
    const n = typeof xp === 'number' ? xp : typeof xp === 'string' && /^\d{1,15}$/.test(xp.trim()) ? Number(xp.trim()) : NaN;
    if (!/^\d{17,20}$/.test(uid) || !Number.isFinite(n) || n < 0) {
      skipped++;
      return;
    }
    out.set(uid, Math.min(totalXpForLevel(XP_LIMITS.maxLevel), Math.floor(n)));
  };
  const body = text.trim();
  if (body.startsWith('[') || body.startsWith('{')) {
    try {
      const data: unknown = JSON.parse(body);
      if (Array.isArray(data)) for (const r of data) take((r as { userId?: unknown })?.userId, (r as { xp?: unknown })?.xp);
      else if (data && typeof data === 'object') for (const [k, v] of Object.entries(data)) take(k, v);
    } catch {
      return { rows: [], skipped: 1, truncated: false };
    }
  } else {
    let first = true;
    for (const line of body.split(/\r?\n/)) {
      const parts = line.split(/[,;\t ]+/).filter(Boolean);
      if (parts.length === 0) continue;
      const isFirst = first;
      first = false;
      if (isFirst && /^[a-z]/i.test(parts[0] ?? '')) continue; // a header line ("userId,xp") is not an error
      if (parts.length < 2) {
        skipped++;
        continue;
      }
      take(parts[0], parts[1]);
    }
  }
  const all = [...out].map(([userId, xp]) => ({ userId, xp }));
  return { rows: all.slice(0, XP_LIMITS.importMaxRows), skipped, truncated: all.length > XP_LIMITS.importMaxRows };
}
