import { z } from 'zod';
import { LB_LIMITS, clampPage, normalizeSlug, parseInviteUrl, slugProblem, levelProgress, type LevelProgress } from '@boundless/shared';
import type { BotApi } from './botApi';
import { SNOWFLAKE } from './auth/guilds';
import { TtlCache } from './ttlCache';

export type LbTarget = { kind: 'slug'; slug: string } | { kind: 'id'; id: string };

export interface PublicMember {
  rank: number; userId: string; xp: number; level: number; name: string | null; avatarUrl: string | null; progress: LevelProgress;
}
export interface PublicBoard {
  guildId: string; name: string; iconUrl: string | null; bannerUrl: string | null; slug: string | null; joinUrl: string | null;
  page: number; pageSize: number; total: number; pages: number; rows: PublicMember[];
}
export type BoardResult = { status: 'ok'; board: PublicBoard } | { status: 'hidden' } | { status: 'unavailable' };

const Hash = /^(a_)?[a-f0-9]{32}$/;
const cleanName = (s: string | null | undefined): string | null => {
  const t = (s ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 40);
  return t === '' ? null : t;
};

const Row = z.object({
  rank: z.number().int().min(1), userId: z.string().regex(SNOWFLAKE), xp: z.number().int().min(0), level: z.number().int().min(0),
  name: z.string().max(200).nullish(), avatar: z.string().nullish(), optedOut: z.boolean().optional(),
});
const Raw = z.object({
  public: z.boolean().default(true), guildId: z.string().regex(SNOWFLAKE), guildName: z.string().max(200).default(''), icon: z.string().nullish(), banner: z.string().nullish(),
  slug: z.string().nullish(), showJoin: z.boolean().default(true), joinUrl: z.string().nullish(),
  page: z.number().int().min(1), pageSize: z.number().int().min(1).max(100), total: z.number().int().min(0), pages: z.number().int().min(0), rows: z.array(z.unknown()).max(100),
});

/**
 * Turns the bot's answer into what a visitor may see. The site does not trust the answer to be clean:
 * a hidden leaderboard shows nothing, opted-out members are dropped even if sent, the Join link only appears when the
 * server switched it on and only as a canonical discord.gg link, and every image URL is rebuilt from a hash on Discord's CDN.
 */
export function parsePublicBoard(raw: unknown): BoardResult {
  const p = Raw.safeParse(raw);
  if (!p.success) return { status: 'unavailable' };
  const d = p.data;
  if (!d.public) return { status: 'hidden' };
  const rows: PublicMember[] = [];
  for (const r of d.rows) {
    const row = Row.safeParse(r);
    if (!row.success || row.data.optedOut === true) continue;
    const a = row.data.avatar;
    rows.push({
      rank: row.data.rank, userId: row.data.userId, xp: row.data.xp, level: row.data.level, name: cleanName(row.data.name),
      avatarUrl: a && Hash.test(a) ? `https://cdn.discordapp.com/avatars/${row.data.userId}/${a}.png?size=64` : null, progress: levelProgress(row.data.xp),
    });
  }
  return {
    status: 'ok',
    board: {
      guildId: d.guildId, name: cleanName(d.guildName) ?? '', slug: d.slug && slugProblem(d.slug) === null ? d.slug : null,
      iconUrl: d.icon && Hash.test(d.icon) ? `https://cdn.discordapp.com/icons/${d.guildId}/${d.icon}.png?size=128` : null,
      bannerUrl: d.banner && Hash.test(d.banner) ? `https://cdn.discordapp.com/banners/${d.guildId}/${d.banner}.png?size=600` : null,
      joinUrl: d.showJoin && d.joinUrl ? parseInviteUrl(d.joinUrl) : null,
      page: d.page, pageSize: d.pageSize, total: d.total, pages: d.pages, rows,
    },
  };
}

/** The search text sent to the bot: trimmed, control characters removed, at most 32 characters. */
export const cleanQuery = (q: string | undefined): string => (q ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 32);

/** `/leaderboard/{slug}` target, or null when the slug can never exist (so bad addresses never reach the bot). */
export function targetFromSlug(slug: string): LbTarget | null {
  const s = normalizeSlug(slug);
  return slugProblem(s) === null ? { kind: 'slug', slug: s } : null;
}
export const targetFromId = (id: string): LbTarget | null => (SNOWFLAKE.test(id) ? { kind: 'id', id } : null);

/** A few seconds for a hidden board and for failures (so hiding takes effect quickly), thirty for a normal page. */
export const BOARD_TTL_MS = { ok: 30_000, hidden: 10_000, unavailable: 0 } as const;

export const boardCache = new TtlCache<BoardResult>(500);

export async function loadPublicBoard(bot: BotApi, target: LbTarget, pageParam: string | undefined, qParam: string | undefined, cache: TtlCache<BoardResult> = boardCache): Promise<BoardResult & { page: number; q: string }> {
  const asNumber = Number(pageParam ?? '1');
  const page = clampPage(Number.isFinite(asNumber) ? asNumber : 1);
  const q = cleanQuery(qParam);
  const key = `${target.kind}:${target.kind === 'slug' ? target.slug : target.id}:${page}:${q.toLowerCase()}`;
  const result = await cache.getOrLoad(key, (v) => BOARD_TTL_MS[v.status], async () => {
    const query: Record<string, string> = { page: String(page), pageSize: String(LB_LIMITS.pageSize) };
    if (q) query.q = q;
    const r = await bot.publicBoard(target.kind === 'slug' ? { slug: target.slug } : { id: target.id }, query);
    if (r.ok) return parsePublicBoard(r.data);
    return r.status === 404 ? ({ status: 'hidden' } as BoardResult) : ({ status: 'unavailable' } as BoardResult);
  });
  return { ...result, page, q };
}
