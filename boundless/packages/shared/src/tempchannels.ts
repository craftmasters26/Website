/**
 * Temporary channels (Phase 7 item 6): "join to create" voice channels. Pure rules only (name templates, limits, the record the bot
 * keeps for each live channel, who becomes owner next), so the bot, the dashboard (15C) and the ChangeRequest processor (10C) agree.
 * The zod schema lives in moduleConfigs.ts. Generators are stored in the module config of each server.
 */
export const TEMP_CHANNEL_LIMITS = {
  /** The template leaves room for the member name inside Discord's 100-character channel name. */
  templateMax: 90,
  nameMax: 100,
  userLimitMax: 99,
  /** Each member can own one temporary channel at a time; joining a generator again moves them back to it. */
  maxOwnedPerMember: 1,
  /** Safety cap on live temporary channels per server (protects against a flood of joins). */
  maxLivePerGuild: 50,
  /** A member can trigger a new channel at most this often. */
  spawnCooldownMs: 5_000,
  /** An empty channel is deleted after this short pause (a member who reconnects quickly keeps it). */
  emptyDeleteDelayMs: 5_000,
  /** Discord allows 2 renames per channel per 10 minutes; one every 5 minutes can never exceed that. */
  renameIntervalMs: 5 * 60_000,
  /** How often each cluster looks for leftovers (channels deleted by hand, empty channels after a restart). */
  sweepIntervalMs: 5 * 60_000,
  /** A channel younger than this is not deleted by the sweep (it may be filling up right now). */
  sweepMinAgeMs: 30_000,
  recordTtlSec: 30 * 86_400,
} as const;

export const DEFAULT_TEMP_TEMPLATE = "{user}'s channel";
export const FALLBACK_TEMP_NAME = 'Temporary channel';

export interface TempGenerator {
  id: string;
  /** The "join to create" voice channel. */
  channelId: string;
  /** Where new channels go (default: the same category as the generator). */
  categoryId: string | null;
  template: string;
  /** 0 = no limit. */
  userLimit: number;
  createdBy: string;
  createdAt: number;
}

export type TempTemplateIssue = 'empty' | 'too_long' | 'unknown_placeholder';

/** A template is the channel name with optional `{user}` (the owner's name) and `{count}` (a running number) in it. */
export function validateTempTemplate(template: string): TempTemplateIssue[] {
  const text = template.trim();
  if (text.length === 0) return ['empty'];
  const issues: TempTemplateIssue[] = [];
  if ([...text].length > TEMP_CHANNEL_LIMITS.templateMax) issues.push('too_long');
  if ([...text.matchAll(/\{([^{}]*)\}/g)].some((m) => m[1] !== 'user' && m[1] !== 'count')) issues.push('unknown_placeholder');
  return issues;
}

/** Makes what a member typed safe as a channel name: one line, no control characters, at most 100 characters. Null when nothing is left. */
export function sanitizeChannelName(input: string): string | null {
  // eslint-disable-next-line no-control-regex -- control characters are exactly what is removed
  const text = [...input.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028\u2029\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/ {2,}/g, ' ').trim()].slice(0, TEMP_CHANNEL_LIMITS.nameMax).join('').trim();
  return text.length > 0 ? text : null;
}

export function renderTempName(template: string, vars: { user: string; count: number }): string {
  const filled = template.replace(/\{user\}/g, sanitizeChannelName(vars.user) ?? 'member').replace(/\{count\}/g, String(vars.count));
  return sanitizeChannelName(filled) ?? FALLBACK_TEMP_NAME;
}

export function clampUserLimit(n: number): number {
  return Number.isFinite(n) ? Math.max(0, Math.min(TEMP_CHANNEL_LIMITS.userLimitMax, Math.trunc(n))) : 0;
}

/** What the bot remembers about a live temporary channel. */
export interface TempChannelRecord {
  channelId: string;
  ownerId: string;
  generatorId: string;
  createdAt: number;
}
export function encodeTempRecord(r: TempChannelRecord): string {
  return JSON.stringify(r);
}
export function parseTempRecord(raw: string | null | undefined): TempChannelRecord | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(raw) as Partial<TempChannelRecord>;
    if (typeof o.channelId !== 'string' || typeof o.ownerId !== 'string' || typeof o.generatorId !== 'string' || typeof o.createdAt !== 'number') return null;
    return { channelId: o.channelId, ownerId: o.ownerId, generatorId: o.generatorId, createdAt: o.createdAt };
  } catch {
    return null;
  }
}

/** When the owner leaves and others stay, the first of them (in the order Discord lists them) becomes owner. */
export function pickNextOwner(memberIds: readonly string[], leavingId: string): string | null {
  return memberIds.find((id) => id !== leavingId) ?? null;
}

export const TEMP_GENERATOR_ID = /^[a-z0-9]{4,8}$/;
const isSnowflake = (v: unknown): v is string => typeof v === 'string' && /^\d{15,25}$/.test(v);

/** Reads the stored module config and keeps the generators that are still valid. Never throws. */
export function normalizeTempGenerators(raw: unknown): TempGenerator[] {
  const list = (raw as { generators?: unknown } | null | undefined)?.generators;
  if (!Array.isArray(list)) return [];
  const out: TempGenerator[] = [];
  const seen = new Set<string>();
  for (const e of list as Array<Record<string, unknown>>) {
    if (!e || typeof e !== 'object') continue;
    if (typeof e.id !== 'string' || !TEMP_GENERATOR_ID.test(e.id) || !isSnowflake(e.channelId) || seen.has(e.channelId)) continue;
    if (typeof e.template !== 'string' || validateTempTemplate(e.template).length > 0) continue;
    seen.add(e.channelId);
    out.push({
      id: e.id,
      channelId: e.channelId,
      categoryId: isSnowflake(e.categoryId) ? e.categoryId : null,
      template: e.template,
      userLimit: typeof e.userLimit === 'number' ? clampUserLimit(e.userLimit) : 0,
      createdBy: isSnowflake(e.createdBy) ? e.createdBy : '0',
      createdAt: typeof e.createdAt === 'number' ? e.createdAt : 0,
    });
  }
  return out;
}
export function rawTempGenerators(raw: unknown): unknown[] {
  const list = (raw as { generators?: unknown } | null | undefined)?.generators;
  return Array.isArray(list) ? list.filter((x) => !!x && typeof x === 'object') : [];
}
export function newGeneratorId(random: () => number = Math.random): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let id = '';
  for (let i = 0; i < 6; i++) id += alphabet[Math.floor(random() * alphabet.length) % alphabet.length];
  return id;
}
