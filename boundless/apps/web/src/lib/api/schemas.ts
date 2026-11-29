import { z } from 'zod';
import { ChangePayloadSchema, normalizeSlug, parseInviteUrl, slugProblem, type SlugProblem } from '@boundless/shared';
import type { GuildResource } from '../botApi';

/** What the browser may send to open a request. `requesterId` and the guild are NOT here: they come from the session and the URL. */
export const CreateRequestBodySchema = z.object({
  module: z.string().min(1).max(40).regex(/^[a-z][a-z0-9_-]*$/, 'not a module id'),
  payload: ChangePayloadSchema,
}).strict();

const Cursor = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const Limit = z.string().regex(/^\d{1,3}$/).refine((v) => Number(v) >= 1 && Number(v) <= 100, 'limit is 1 to 100');
const Snowflake = z.string().regex(/^\d{17,20}$/);

/** The only query strings each read route accepts. Anything else is rejected, so nothing unexpected reaches the bot. */
export const RESOURCE_QUERIES: Record<GuildResource, z.ZodType<Record<string, string | undefined>>> = {
  logs: z.object({ module: z.string().regex(/^[a-z][a-z0-9_-]{0,30}$/).optional(), cursor: Cursor.optional(), limit: Limit.optional() }).strict(),
  sanctions: z.object({ userId: Snowflake.optional(), type: z.string().regex(/^[a-z]{2,20}$/).optional(), cursor: Cursor.optional(), limit: Limit.optional() }).strict(),
  backups: z.object({}).strict(),
  tickets: z.object({ status: z.enum(['open', 'closed']).optional(), cursor: Cursor.optional(), limit: Limit.optional() }).strict(),
  usage: z.object({}).strict(),
  leaderboard: z.object({ slug: z.string().max(64).optional() }).strict(),
};

export const LeaderboardPatchSchema = z.object({
  isPublic: z.boolean().optional(),
  vanitySlug: z.string().max(64).nullable().optional(),
  joinInvite: z.string().max(200).nullable().optional(),
  showJoin: z.boolean().optional(),
}).strict();

export type LeaderboardPatchResult = { ok: true; patch: Record<string, unknown> } | { ok: false; field: 'vanitySlug' | 'joinInvite' | 'patch'; problem: SlugProblem | 'invite' | 'empty' };

/** Cleans a leaderboard settings patch: slugs are lower-cased and checked against the reserved list, invites become canonical `discord.gg` links. */
export function normalizeLeaderboardPatch(input: unknown): LeaderboardPatchResult {
  const parsed = LeaderboardPatchSchema.safeParse(input);
  if (!parsed.success || Object.keys(parsed.data).length === 0) return { ok: false, field: 'patch', problem: 'empty' };
  const out: Record<string, unknown> = { ...parsed.data };
  if (typeof parsed.data.vanitySlug === 'string') {
    const slug = normalizeSlug(parsed.data.vanitySlug);
    const problem = slugProblem(slug);
    if (problem) return { ok: false, field: 'vanitySlug', problem };
    out.vanitySlug = slug;
  }
  if (typeof parsed.data.joinInvite === 'string') {
    const url = parseInviteUrl(parsed.data.joinInvite);
    if (!url) return { ok: false, field: 'joinInvite', problem: 'invite' };
    out.joinInvite = url;
  }
  return { ok: true, patch: out };
}
