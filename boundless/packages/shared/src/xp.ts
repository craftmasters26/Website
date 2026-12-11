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
/** Level curves. `classic` is the original Boundless curve and stays the default so existing servers keep their levels. */
export const XP_CURVES = ['classic', 'linear', 'quadratic', 'exponential'] as const;
export type XpCurve = (typeof XP_CURVES)[number];
/** `random` pays a random amount per message, `perWord` pays per word of the message. */
export const MESSAGE_XP_MODES = ['random', 'perWord'] as const;
export type MessageXpMode = (typeof MESSAGE_XP_MODES)[number];
/** Who gets reaction XP: the person who reacts, the person whose message got the reaction, or both. */
export const REACTION_AWARDS = ['both', 'giver', 'receiver'] as const;
export type ReactionAward = (typeof REACTION_AWARDS)[number];
/** `block`: the listed channels earn nothing. `allow`: only the listed channels earn XP. */
export const CHANNEL_LIST_MODES = ['block', 'allow'] as const;
export type ChannelListMode = (typeof CHANNEL_LIST_MODES)[number];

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
      /** Messages earn XP at all. Off keeps voice, reactions and manual XP working. */
      enabled: z.boolean().default(true),
      /** `perWord`: every word pays `max` XP (capped by the per-message ceiling). */
      mode: z.enum(MESSAGE_XP_MODES).default('random'),
    })
    .default({}),
  formula: z
    .object({
      curve: z.enum(XP_CURVES).default('classic'),
      /** Scales the XP every level needs: 2 means twice as slow, 0.5 twice as fast. */
      multiplier: z.number().min(0.1).max(10).default(1),
      /** `null`: no limit beyond the global maximum. */
      maxLevel: z.number().int().min(1).max(XP_LIMITS.maxLevel).nullable().default(null),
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
      /** Optional range. `null` keeps the older behaviour: `perMinute` give or take 2. */
      min: z.number().int().min(0).max(100).nullable().default(null),
      max: z.number().int().min(0).max(100).nullable().default(null),
      /** Seconds between two payouts to the same member (the check runs once per minute, so values under 60 pay every minute). */
      cooldownSec: z.number().int().min(60).max(3600).default(60),
    })
    .default({}),
  reaction: z
    .object({
      enabled: z.boolean().default(false),
      awards: z.enum(REACTION_AWARDS).default('both'),
      min: z.number().int().min(0).max(100).default(5),
      max: z.number().int().min(0).max(100).default(10),
      cooldownSec: z.number().int().min(5).max(3600).default(300),
    })
    .default({}),
  multipliers: z
    .object({
      roles: z.array(z.object({ roleId: snowflake, multiplier })).max(XP_LIMITS.multiplierRoles).default([]),
      channels: z.array(z.object({ channelId: snowflake, multiplier })).max(XP_LIMITS.multiplierChannels).default([]),
    })
    .default({}),
  boosters: z
    .object({
      /** On: every matching role and channel booster adds up. Off: only the best role booster applies (times the channel's). */
      stack: z.boolean().default(false),
      /** Longer or picture-rich messages earn more. */
      effort: z
        .object({
          enabled: z.boolean().default(false),
          words: z.number().int().min(1).max(500).default(25),
          images: z.number().int().min(1).max(10).default(3),
          percent: z.number().int().min(1).max(400).default(10),
        })
        .default({}),
    })
    .default({}),
  ignoredChannels: z.array(snowflake).max(XP_LIMITS.ignoredChannels).default([]),
  ignoredChannelsMode: z.enum(CHANNEL_LIST_MODES).default('block'),
  ignoredRoles: z.array(snowflake).max(XP_LIMITS.ignoredRoles).default([]),
  restrictions: z
    .object({
      threads: z.boolean().default(true),
      forum: z.boolean().default(true),
      textInVoice: z.boolean().default(true),
      /** Commands run by members (from any bot) pay XP to the member who ran them. */
      slashCommands: z.boolean().default(false),
    })
    .default({}),
  autoReset: z.boolean().default(false),
  firstPlaceRoleId: snowflake.nullable().default(null),
  highlights: z
    .object({
      weekly: z.object({ enabled: z.boolean().default(false), channelId: snowflake.nullable().default(null) }).default({}),
      monthly: z.object({ enabled: z.boolean().default(false), channelId: snowflake.nullable().default(null) }).default({}),
    })
    .default({}),
  rankCard: z
    .object({
      accent: z.number().int().min(0).max(0xffffff).nullable().default(null),
      background: z.number().int().min(0).max(0xffffff).nullable().default(null),
    })
    .default({}),
  /** Server-owner-only switches (the dashboard only lets the owner change them). */
  management: z.object({ lockXpCommand: z.boolean().default(false), lockLeaderboardReset: z.boolean().default(false) }).default({}),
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

/** The level formula of a config, in the shape the curve functions take. */
export const formulaOf = (cfg: Pick<XpConfig, 'formula'>): XpFormula => ({ curve: cfg.formula.curve, multiplier: cfg.formula.multiplier, maxLevel: cfg.formula.maxLevel });

/** Voice XP range per payout: the explicit `min`/`max` when set, otherwise `perMinute` give or take 2 (the original behaviour). */
export function voiceRange(v: Pick<XpConfig['voice'], 'perMinute' | 'min' | 'max'>): { min: number; max: number } {
  if (v.min !== null || v.max !== null) {
    const lo = v.min ?? v.max ?? 0;
    const hi = v.max ?? v.min ?? 0;
    return { min: Math.min(lo, hi), max: Math.max(lo, hi) };
  }
  return { min: Math.max(0, v.perMinute - 2), max: v.perMinute + 2 };
}

/** Reads a stored module config. Anything invalid falls back to the defaults, so a bad edit never stops XP from working. */
export function normalizeXpConfig(raw: unknown): XpConfig {
  const parsed = XpConfigSchema.safeParse(raw ?? {});
  const cfg = parsed.success ? parsed.data : XpConfigSchema.parse({});
  if (cfg.message.max < cfg.message.min) return { ...cfg, message: { ...cfg.message, max: cfg.message.min } };
  return cfg;
}

// ---------------------------------------------------------------- the curve

export interface XpFormula {
  curve: XpCurve;
  multiplier: number;
  maxLevel: number | null;
}
export const DEFAULT_XP_FORMULA: XpFormula = { curve: 'classic', multiplier: 1, maxLevel: null };

/** One level never needs more than this, so even a 1000-level exponential curve stays far below 2^53. */
const STEP_CEILING = 1_000_000_000;

/** The highest level this formula reaches. */
export function maxLevelOf(f: XpFormula = DEFAULT_XP_FORMULA): number {
  return Math.min(XP_LIMITS.maxLevel, Math.max(1, Math.floor(f.maxLevel ?? XP_LIMITS.maxLevel)));
}

/** XP needed to go from `level` to `level + 1`. */
export function xpToNext(level: number, f: XpFormula = DEFAULT_XP_FORMULA): number {
  const l = Math.max(0, Math.floor(level));
  let base: number;
  switch (f.curve) {
    case 'linear':
      base = 100 + 100 * l;
      break;
    case 'quadratic':
      base = 50 * (l + 1) * (l + 1);
      break;
    case 'exponential':
      base = 100 * 1.15 ** Math.min(l, 200);
      break;
    default:
      base = 5 * l * l + 50 * l + 100;
  }
  return Math.min(STEP_CEILING, Math.max(1, Math.round(base * f.multiplier)));
}

const prefixCache = new Map<string, Float64Array>();
/** Running totals for levels 0..maxLevel of a formula (the level cap is applied by the callers). Cached: the table is tiny. */
function prefix(f: XpFormula): Float64Array {
  const key = `${f.curve}:${f.multiplier}`;
  const hit = prefixCache.get(key);
  if (hit) return hit;
  const table = new Float64Array(XP_LIMITS.maxLevel + 1);
  for (let l = 1; l <= XP_LIMITS.maxLevel; l++) table[l] = (table[l - 1] ?? 0) + xpToNext(l - 1, f);
  if (prefixCache.size >= 64) prefixCache.delete(prefixCache.keys().next().value as string);
  prefixCache.set(key, table);
  return table;
}

/** Total XP at which `level` starts (level 0 starts at 0). */
export function totalXpForLevel(level: number, f: XpFormula = DEFAULT_XP_FORMULA): number {
  const l = Math.min(maxLevelOf(f), Math.max(0, Math.floor(level)));
  return prefix(f)[l] ?? 0;
}

/** The level a total XP amount reaches. Binary search, so it is exact and fast for any amount. */
export function levelFromXp(xp: number, f: XpFormula = DEFAULT_XP_FORMULA): number {
  const total = Math.max(0, Math.floor(xp));
  const table = prefix(f);
  let lo = 0;
  let hi = maxLevelOf(f);
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if ((table[mid] ?? Infinity) <= total) lo = mid;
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

export function levelProgress(xp: number, f: XpFormula = DEFAULT_XP_FORMULA): LevelProgress {
  const total = Math.max(0, Math.floor(xp));
  const level = levelFromXp(total, f);
  const needed = xpToNext(level, f);
  const capped = level >= maxLevelOf(f);
  const into = capped ? needed : total - totalXpForLevel(level, f);
  return { level, into, needed, fraction: capped ? 1 : Math.min(1, into / needed) };
}

// ---------------------------------------------------------------- gains

/** A whole number between `min` and `max` inclusive. `rand` returns [0, 1). */
export function rollXp(min: number, max: number, rand: () => number = Math.random): number {
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  return lo + Math.floor(rand() * (hi - lo + 1));
}

/**
 * The multiplier for one gain. Without stacking: the best role multiplier the member has (not a product: stacking roles must not
 * explode) times the channel multiplier. With `boosters.stack`: every matching booster adds its bonus (1.2 and 1.5 give 1.7).
 * Either way the result is capped, and a channel set to 0 means "no XP".
 */
export function computeMultiplier(cfg: Pick<XpConfig, 'multipliers'> & { boosters?: Pick<XpConfig['boosters'], 'stack'> }, memberRoleIds: readonly string[], channelId: string | null): number {
  const matching = cfg.multipliers.roles.filter((r) => memberRoleIds.includes(r.roleId)).map((r) => r.multiplier);
  const channel = channelId ? cfg.multipliers.channels.find((c) => c.channelId === channelId)?.multiplier : undefined;
  if (cfg.boosters?.stack) {
    if (channel === 0) return 0;
    const bonus = [...matching, ...(channel === undefined ? [] : [channel])].reduce((sum, m) => sum + (m - 1), 0);
    return Math.min(XP_LIMITS.maxMultiplier, Math.max(0, 1 + bonus));
  }
  const role = matching.length === 0 ? 1 : Math.max(...matching);
  return Math.min(XP_LIMITS.maxMultiplier, role * (channel ?? 1));
}

/** The extra multiplier for a long or picture-rich message (1 when the booster is off or the message is plain). */
export function effortMultiplier(cfg: Pick<XpConfig['boosters'], 'effort'>, words: number, images: number): number {
  const e = cfg.effort;
  if (!e.enabled) return 1;
  return words >= e.words || images >= e.images ? 1 + e.percent / 100 : 1;
}

/** How many words a message has (runs of non-space characters). */
export function wordCount(text: string): number {
  const m = text.trim().match(/\S+/gu);
  return m ? m.length : 0;
}

/** The base XP of one message before multipliers, for the chosen mode. */
export function messageBaseXp(cfg: Pick<XpConfig, 'message'>, words: number, rand: () => number = Math.random): number {
  if (cfg.message.mode === 'perWord') return Math.max(0, words) * Math.max(cfg.message.max, 0);
  return rollXp(cfg.message.min, cfg.message.max, rand);
}

/** Applies a multiplier to a base gain. Rounds to the nearest whole XP, capped by the ceiling. Zero stays zero. */
export function applyMultiplier(base: number, mult: number): number {
  if (base <= 0 || mult <= 0) return 0;
  return Math.min(XP_LIMITS.messageXpCeiling, Math.max(1, Math.round(base * mult)));
}

/** The kind of place a message was sent in. */
export type XpChannelKind = 'text' | 'thread' | 'forum' | 'voiceText';

/** Do the "where" switches allow XP in this kind of channel? */
export function isChannelKindAllowed(cfg: Pick<XpConfig, 'restrictions'>, kind: XpChannelKind): boolean {
  if (kind === 'thread') return cfg.restrictions.threads;
  if (kind === 'forum') return cfg.restrictions.forum;
  if (kind === 'voiceText') return cfg.restrictions.textInVoice;
  return true;
}

/**
 * True when the member or channel is excluded from XP by the settings. `parentId` is the channel's category (or a thread's channel).
 * In `allow` mode an empty list excludes nothing, so switching the mode on before adding channels never silences the server.
 */
export function isXpExcluded(cfg: Pick<XpConfig, 'ignoredChannels' | 'ignoredRoles'> & { ignoredChannelsMode?: ChannelListMode }, memberRoleIds: readonly string[], channelId: string | null, parentId: string | null = null): boolean {
  const listed = (channelId !== null && cfg.ignoredChannels.includes(channelId)) || (parentId !== null && cfg.ignoredChannels.includes(parentId));
  if (cfg.ignoredChannelsMode === 'allow') {
    if (cfg.ignoredChannels.length > 0 && !listed) return true;
  } else if (listed) return true;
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

/** A role handed out by the level that was just reached, for the `{earned:...}` tag. */
export interface EarnedRole {
  name: string;
  mention: string;
}

export interface LevelUpVars {
  /** How the member is mentioned (`<@id>`). */
  user: string;
  level: number;
  xp: number;
  server: string;
  /** The member's display name (for `{user.name}`). Falls back to the mention. */
  name?: string;
  earned?: readonly EarnedRole[];
}

/**
 * Fills the level-up text. Tags: `{user}` and `{user.mention}`, `{user.name}`, `{level}` and `{user.level}`, `{xp}` and `{user.xp}`, `{server}`,
 * and `{earned:text}`, which shows its text once for every role the member just earned (use `{name}` and `{mention}` inside it) and nothing
 * when no role was earned. Unknown names stay as typed.
 */
export function renderLevelUpMessage(template: string, vars: LevelUpVars): string {
  const earned = vars.earned ?? [];
  const withEarned = template.replace(/\{earned:((?:[^{}]|\{[^{}]*\})*)\}/g, (_m, inner: string) =>
    earned.map((r) => inner.replace(/\{name\}/g, r.name).replace(/\{mention\}/g, r.mention)).join(' '),
  );
  const values: Record<string, string> = {
    user: vars.user,
    'user.mention': vars.user,
    'user.name': vars.name ?? vars.user,
    level: String(vars.level),
    'user.level': String(vars.level),
    xp: String(vars.xp),
    'user.xp': String(vars.xp),
    server: vars.server,
  };
  return withEarned.replace(/\{(user\.mention|user\.name|user\.level|user\.xp|user|level|xp|server)\}/g, (_m, name: string) => values[name] ?? _m);
}

// ---------------------------------------------------------------- manual tools

export type ManualOp = 'give' | 'remove' | 'set';

/** The new total after a manual change. Never below 0 and never above the last level's XP. */
export function applyManual(current: number, op: ManualOp, amount: number, f: XpFormula = DEFAULT_XP_FORMULA): number {
  const cap = totalXpForLevel(maxLevelOf(f), f);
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
