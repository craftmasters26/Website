import { z } from 'zod';
import { LIMITS } from './limits';
import { snowflake } from './config';

/**
 * Part 9E: achievements. Pure rules only (limits, settings, the built-in list, custom achievements, the streak rule and the unlock check),
 * so the bot, the dashboard (15D) and the ChangeRequest processor (10C) agree. Progress and unlocks live in the database
 * (the bot's `achievements/store.ts`).
 */
export const ACHIEVEMENT_LIMITS = {
  nameMax: 60,
  descriptionMax: 200,
  thresholdMax: 1_000_000_000,
  /** A member's messages count at most once per this long, so spamming does not unlock message achievements. */
  messageGapMs: 5_000,
  /** Members kept in memory per cluster; the least recently used are dropped (their progress is already saved or flushed). */
  cacheMax: 20_000,
  flushIntervalMs: 15_000,
  /** Progress older than this with no activity is deleted. Unlocks are kept. */
  keepProgressDays: 365,
  disabledMax: 50,
  /** How many achievements `/achievements` shows on one page. */
  pageSize: 8,
} as const;

/** What an achievement can count. `balance` is wallet plus bank, `streak` is days in a row with a message (UTC). */
export const ACHIEVEMENT_STATS = ['messages', 'level', 'invites', 'streak', 'balance', 'giveawayWins'] as const;
export type AchievementStat = (typeof ACHIEVEMENT_STATS)[number];
export type AchievementStats = Record<AchievementStat, number>;
export const EMPTY_ACHIEVEMENT_STATS: AchievementStats = { messages: 0, level: 0, invites: 0, streak: 0, balance: 0, giveawayWins: 0 };

export interface AchievementDef {
  id: string;
  stat: AchievementStat;
  threshold: number;
  custom: boolean;
  /** Only custom achievements carry their own text; built-in ones are named from the language files. */
  name?: string;
  description?: string;
}

const builtin = (stat: AchievementStat, thresholds: readonly number[]): AchievementDef[] => thresholds.map((threshold) => ({ id: `${stat}_${threshold}`, stat, threshold, custom: false }));
export const BUILTIN_ACHIEVEMENTS: readonly AchievementDef[] = [
  ...builtin('messages', [1, 100, 1000]),
  ...builtin('level', [5, 10, 25, 50]),
  ...builtin('invites', [1, 10, 50]),
  ...builtin('streak', [7, 30]),
  ...builtin('balance', [1000, 100_000]),
  ...builtin('giveawayWins', [1, 10]),
];

export const CUSTOM_ID_PATTERN = /^[a-z0-9_]{2,24}$/;

export const CustomAchievementSchema = z.object({
  id: z.string().regex(CUSTOM_ID_PATTERN),
  name: z.string().trim().min(1).max(ACHIEVEMENT_LIMITS.nameMax),
  description: z.string().trim().min(1).max(ACHIEVEMENT_LIMITS.descriptionMax),
  stat: z.enum(ACHIEVEMENT_STATS),
  threshold: z.number().int().min(1).max(ACHIEVEMENT_LIMITS.thresholdMax),
});
export type CustomAchievement = z.infer<typeof CustomAchievementSchema>;

export const ANNOUNCE_MODES = ['channel', 'dm', 'off'] as const;
export type AnnounceMode = (typeof ANNOUNCE_MODES)[number];

export const AchievementsConfigSchema = z.object({
  /** Where an unlock is announced. `channel` uses `channelId`, or the channel of the message that unlocked it when none is set. */
  announce: z.enum(ANNOUNCE_MODES).default('channel'),
  channelId: snowflake.nullable().default(null),
  /** Built-in achievements this server turned off. */
  disabled: z.array(z.string().max(40)).max(ACHIEVEMENT_LIMITS.disabledMax).default([]),
  custom: z.array(CustomAchievementSchema).max(LIMITS.customAchievements).default([]),
});
export type AchievementsConfig = z.infer<typeof AchievementsConfigSchema>;
export const DEFAULT_ACHIEVEMENTS_CONFIG: AchievementsConfig = { announce: 'channel', channelId: null, disabled: [], custom: [] };

/** Reads a stored config. A bad edit falls back to the defaults, except that valid custom achievements are kept one by one. */
export function normalizeAchievementsConfig(raw: unknown): AchievementsConfig {
  const parsed = AchievementsConfigSchema.safeParse(raw ?? {});
  if (parsed.success) return parsed.data;
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const custom: CustomAchievement[] = [];
  for (const c of Array.isArray(r.custom) ? r.custom : []) {
    const one = CustomAchievementSchema.safeParse(c);
    if (one.success && custom.length < LIMITS.customAchievements && !custom.some((x) => x.id === one.data.id)) custom.push(one.data);
  }
  return { ...DEFAULT_ACHIEVEMENTS_CONFIG, custom };
}

/** Every achievement that is on for this server: the built-in ones that were not turned off, then the custom ones. */
export function activeAchievements(config: AchievementsConfig): AchievementDef[] {
  const off = new Set(config.disabled);
  return [...BUILTIN_ACHIEVEMENTS.filter((a) => !off.has(a.id)), ...config.custom.map((c): AchievementDef => ({ ...c, custom: true }))];
}

/** The achievements whose goal is reached and that are not unlocked yet. */
export function newlyUnlocked(defs: readonly AchievementDef[], stats: AchievementStats, unlocked: ReadonlySet<string>): AchievementDef[] {
  return defs.filter((d) => !unlocked.has(d.id) && stats[d.stat] >= d.threshold);
}

/** Progress toward one achievement as a whole percentage (0 to 100). */
export function progressPercent(def: AchievementDef, stats: AchievementStats): number {
  return Math.max(0, Math.min(100, Math.floor((stats[def.stat] / def.threshold) * 100)));
}

const DAY_MS = 86_400_000;
/** The UTC day number of a time. */
export const dayNumber = (ms: number): number => Math.floor(ms / DAY_MS);

/** The streak after a message on `today`: unchanged on the same day, one more on the next day, back to 1 after a gap. */
export function nextStreak(lastDay: number | null, streak: number, today: number): number {
  if (lastDay === null || streak <= 0) return 1;
  if (today === lastDay) return streak;
  return today === lastDay + 1 ? streak + 1 : 1;
}

export type CustomIssue = 'id' | 'name' | 'description' | 'threshold' | 'duplicate' | 'builtin';
/** Checks a new custom achievement against the schema and the ids already taken (built-in ids can not be reused). */
export function validateCustomAchievement(input: unknown, existing: readonly { id: string }[]): { ok: true; value: CustomAchievement } | { ok: false; issues: CustomIssue[] } {
  const r = CustomAchievementSchema.safeParse(input);
  if (!r.success) {
    const issues = new Set<CustomIssue>();
    for (const i of r.error.issues) {
      const p = i.path[0];
      issues.add(p === 'name' ? 'name' : p === 'description' ? 'description' : p === 'threshold' ? 'threshold' : 'id');
    }
    return { ok: false, issues: [...issues] };
  }
  if (BUILTIN_ACHIEVEMENTS.some((b) => b.id === r.data.id)) return { ok: false, issues: ['builtin'] };
  if (existing.some((e) => e.id === r.data.id)) return { ok: false, issues: ['duplicate'] };
  return { ok: true, value: r.data };
}

/** A short id from a name (letters and digits, underscores between words). */
export function slugifyAchievementId(name: string): string {
  const base = name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24);
  return base.length >= 2 ? base : `${base}x`.padEnd(2, 'x');
}
