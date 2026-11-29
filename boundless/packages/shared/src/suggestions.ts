import { z } from 'zod';
import { LIMITS } from './limits';
import { snowflake } from './config';

/**
 * Suggestions (extra module, after 11A). Pure rules only: limits, settings, text checks, the vote toggle and the review
 * transitions, so the bot, the dashboard and the ChangeRequest processor agree. Suggestions and votes live in the database
 * (the bot's `suggestions/store.ts`); the Discord side lives in `suggestions/platform.ts`.
 */
export const SUGGESTION_LIMITS = {
  textMin: 10,
  textMax: 1000,
  noteMax: 500,
  cooldownDefaultSec: 60,
  cooldownMaxSec: 86_400,
  /** Open suggestions per server (fair use, equal for every server). */
  openMax: LIMITS.openSuggestions,
  /** Reviewed suggestions older than this are deleted by the clean-up. */
  keepDays: 365,
} as const;

export const SUGGESTION_STATUSES = ['open', 'considering', 'approved', 'denied', 'implemented'] as const;
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number];
/** What a reviewer can set. `open` is only the starting state. */
export const REVIEW_STATUSES = ['considering', 'approved', 'denied', 'implemented'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const SuggestionsConfigSchema = z.object({
  /** Where new suggestions are posted. Null until `/suggestion setup`: the module then asks an admin to finish setup. */
  channelId: snowflake.nullable().default(null),
  /** Members may hide their name on a suggestion. Staff can still see who wrote it in the database. */
  allowAnonymous: z.boolean().default(true),
  cooldownSec: z.number().int().min(0).max(SUGGESTION_LIMITS.cooldownMaxSec).default(SUGGESTION_LIMITS.cooldownDefaultSec),
  /** Whether the author's own vote counts. Off by default: authors cannot vote on their own idea. */
  allowSelfVote: z.boolean().default(false),
  /** Send the author a message when their suggestion is reviewed. */
  dmAuthor: z.boolean().default(true),
});
export type SuggestionsConfig = z.infer<typeof SuggestionsConfigSchema>;
export const DEFAULT_SUGGESTION_SETTINGS: SuggestionsConfig = SuggestionsConfigSchema.parse({});

/** Reads stored settings; anything unreadable falls back to the defaults field by field. */
export function suggestionSettingsOf(raw: unknown): SuggestionsConfig {
  const whole = SuggestionsConfigSchema.safeParse(raw ?? {});
  if (whole.success) return whole.data;
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  for (const [k, schema] of Object.entries(SuggestionsConfigSchema.shape)) {
    const one = (schema as z.ZodTypeAny).safeParse(obj[k]);
    out[k] = one.success ? one.data : (DEFAULT_SUGGESTION_SETTINGS as Record<string, unknown>)[k];
  }
  return out as SuggestionsConfig;
}

const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
export const SUGGESTION_ID_PATTERN = /^[a-z0-9]{8}$/;
export function newSuggestionId(random: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < 8; i++) out += ID_ALPHABET[Math.floor(random() * ID_ALPHABET.length)];
  return out;
}

/** Vote buttons on a suggestion message: `sg:u:<id>` (up) and `sg:d:<id>` (down). Null for any other id. */
export const suggestionVoteId = (id: string, value: 1 | -1): string => `sg:${value === 1 ? 'u' : 'd'}:${id}`;
export function parseSuggestionComponentId(customId: string): { id: string; value: 1 | -1 } | null {
  const m = /^sg:([ud]):([a-z0-9]{8})$/.exec(customId);
  return m ? { id: m[2]!, value: m[1] === 'u' ? 1 : -1 } : null;
}

export type SuggestionTextIssue = 'too_short' | 'too_long';
/** Trims, drops control characters and collapses long blank runs. `@everyone` style pings are harmless inside embeds, so text is kept as written. */
export function cleanSuggestionText(raw: string): string {
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\n{3,}/g, '\n\n').trim();
}
export function checkSuggestionText(raw: string): { ok: true; text: string } | { ok: false; issue: SuggestionTextIssue } {
  const text = cleanSuggestionText(raw);
  if (text.length < SUGGESTION_LIMITS.textMin) return { ok: false, issue: 'too_short' };
  if (text.length > SUGGESTION_LIMITS.textMax) return { ok: false, issue: 'too_long' };
  return { ok: true, text };
}

/** Clicking the same button again takes the vote back; the other button switches it. */
export function nextVote(current: 1 | -1 | null, clicked: 1 | -1): 1 | -1 | null {
  return current === clicked ? null : clicked;
}

export interface VoteTally {
  up: number;
  down: number;
}
export const scoreOf = (t: VoteTally): number => t.up - t.down;
/** Share of up votes in percent (0 when nobody voted). */
export const approvalPercent = (t: VoteTally): number => (t.up + t.down === 0 ? 0 : Math.round((t.up / (t.up + t.down)) * 100));

/** Reviewing to the status it already has is refused; every other change is allowed (a reviewer may change their mind). */
export function canReview(from: SuggestionStatus, to: ReviewStatus): boolean {
  return from !== to;
}

export const STATUS_EMOJI: Record<SuggestionStatus, string> = { open: '💡', considering: '🤔', approved: '✅', denied: '❌', implemented: '🚀' };

/** Ownership of the vote: the author's own vote is ignored unless the server allows it. */
export function voteAllowed(authorId: string, voterId: string, allowSelfVote: boolean): boolean {
  return allowSelfVote || authorId !== voterId;
}
