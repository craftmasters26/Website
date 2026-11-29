import { z } from 'zod';
import { LIMITS } from './limits';
import { snowflake } from './config';

/**
 * Part 9E: starboard. Pure rules only (limits, settings, emoji matching, the post/update/remove decision and the board message
 * text), so the bot, the dashboard (15D) and the ChangeRequest processor (10C) agree. The stars and posts live in the database
 * (the bot's `starboard/store.ts`); the Discord side lives in `starboard/platform.ts`.
 */
export const STARBOARD_LIMITS = {
  thresholdMin: 1,
  thresholdMax: 100,
  thresholdDefault: 3,
  ignoredChannelsMax: 25,
  /** How much of the starred message goes into the board embed (Discord allows 4096). */
  contentMax: 1800,
  /** Stars and posts older than this are deleted. Starred messages older than this stop syncing edits and deletes. */
  keepDays: 180,
  /** `/starboard list` and the dashboard show at most this many boards (it equals the per-server limit). */
  boardsMax: LIMITS.starboards,
} as const;

export const NSFW_MODES = ['skip', 'allow'] as const;
export type NsfwMode = (typeof NSFW_MODES)[number];

export const BOARD_ID_PATTERN = /^[a-z0-9]{3,8}$/;

export const StarboardEntrySchema = z.object({
  id: z.string().regex(BOARD_ID_PATTERN),
  channelId: snowflake,
  /** A Unicode emoji, or a custom one as `<:name:id>` (or `<a:name:id>`). */
  emoji: z.string().min(1).max(64),
  threshold: z.number().int().min(STARBOARD_LIMITS.thresholdMin).max(STARBOARD_LIMITS.thresholdMax).default(STARBOARD_LIMITS.thresholdDefault),
  /** Whether the author's own star counts. Off by default: self-stars are ignored. */
  allowSelfStar: z.boolean().default(false),
  /** `skip`: messages from NSFW channels never get posted. `allow`: they do, but only when the board channel is NSFW too. */
  nsfw: z.enum(NSFW_MODES).default('skip'),
  /** Take the post down again when the count falls under the threshold. */
  removeBelow: z.boolean().default(true),
  ignoredChannels: z.array(snowflake).max(STARBOARD_LIMITS.ignoredChannelsMax).default([]),
});
export type StarboardEntry = z.infer<typeof StarboardEntrySchema>;

export const StarboardConfigSchema = z.object({ boards: z.array(StarboardEntrySchema).max(LIMITS.starboards).default([]) });
export type StarboardConfig = z.infer<typeof StarboardConfigSchema>;

/** Reads the stored boards one by one (a bad one is dropped, the rest keep working), with unique ids and unique emoji per channel. */
export function normalizeBoards(raw: unknown): StarboardEntry[] {
  const list = raw && typeof raw === 'object' && Array.isArray((raw as { boards?: unknown }).boards) ? ((raw as { boards: unknown[] }).boards) : [];
  const out: StarboardEntry[] = [];
  for (const b of list) {
    const p = StarboardEntrySchema.safeParse(b);
    if (p.success && out.length < LIMITS.starboards && !out.some((o) => o.id === p.data.id)) out.push(p.data);
  }
  return out;
}

const CUSTOM_EMOJI = /^<a?:[A-Za-z0-9_]{2,32}:(\d{17,20})>$/;

/** The key the gateway's emoji ({ id, name }) is compared with: `c:<id>` for custom emoji, the character itself otherwise. */
export function emojiKeyFromRaw(e: { id?: string | null; name?: string | null }): string | null {
  if (e.id) return `c:${e.id}`;
  return e.name && e.name.length > 0 ? e.name.replace(/\uFE0F/g, '') : null;
}

/** Reads what a person typed (a character, `<:name:id>`) into the stored form, or null when it is not an emoji. */
export function parseEmojiInput(text: string): { emoji: string; key: string } | null {
  const t = text.trim();
  const custom = CUSTOM_EMOJI.exec(t);
  if (custom) return { emoji: t, key: `c:${custom[1]}` };
  // eslint-disable-next-line no-misleading-character-class
  if (t.length > 0 && t.length <= 16 && /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[#*0-9]\uFE0F?\u20E3)/u.test(t)) return { emoji: t, key: t.replace(/\uFE0F/g, '') };
  return null;
}

/** The key of a stored emoji string (what `parseEmojiInput` produced). */
export function starboardEmojiKey(emoji: string): string | null {
  return parseEmojiInput(emoji)?.key ?? null;
}

export type BoardAction = 'none' | 'post' | 'update' | 'remove';
/**
 * What to do after a star was added or taken away. `count` already leaves out the author when self-stars are off.
 * A post that was deleted by hand (`removed`) is never posted again.
 */
export function decideBoardAction(i: { count: number; threshold: number; posted: boolean; removed: boolean; removeBelow: boolean; postedCount: number }): BoardAction {
  if (i.removed) return 'none';
  if (!i.posted) return i.count >= i.threshold ? 'post' : 'none';
  if (i.count < i.threshold && i.removeBelow) return 'remove';
  return i.count === i.postedCount ? 'none' : 'update';
}

/** The line above the embed on the board: the emoji, the count and a link back to the channel. */
export function boardLine(emoji: string, count: number, channelId: string): string {
  return `${emoji} **${count}** | <#${channelId}>`;
}

export function messageUrl(guildId: string, channelId: string, messageId: string): string {
  return `https://discord.com/channels/${guildId}/${channelId}/${messageId}`;
}

export type BoardIssue = 'channel' | 'emoji' | 'threshold' | 'duplicate';
/** Checks a board against the others: one board per emoji and board channel. */
export function validateBoard(input: { channelId: string; emoji: string; threshold: number }, others: readonly StarboardEntry[]): BoardIssue[] {
  const issues: BoardIssue[] = [];
  if (!/^\d{17,20}$/.test(input.channelId)) issues.push('channel');
  const key = starboardEmojiKey(input.emoji);
  if (!key) issues.push('emoji');
  if (!Number.isInteger(input.threshold) || input.threshold < STARBOARD_LIMITS.thresholdMin || input.threshold > STARBOARD_LIMITS.thresholdMax) issues.push('threshold');
  if (key && others.some((o) => o.channelId === input.channelId && starboardEmojiKey(o.emoji) === key)) issues.push('duplicate');
  return issues;
}

export function newBoardId(random: () => number = Math.random): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < 5; i++) id += chars[Math.floor(random() * chars.length)]!;
  return id;
}
