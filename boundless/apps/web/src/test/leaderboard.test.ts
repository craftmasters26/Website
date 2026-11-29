import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LB_LIMITS } from '@boundless/shared';
import { BOARD_TTL_MS, loadPublicBoard, parsePublicBoard, targetFromId, targetFromSlug, cleanQuery, type BoardResult } from '@/lib/leaderboardData';
import { TtlCache } from '@/lib/ttlCache';
import { LeaderboardView, boardHref } from '@/components/leaderboard/LeaderboardView';
import { getDict } from '@/lib/i18n';
import nextConfig from '../../next.config.mjs';
import { FakeBot, G1, U1 } from './helpers';

const HASH = 'a'.repeat(32);
const row = (rank: number, extra: Record<string, unknown> = {}) => ({ rank, userId: `${100000000000000000 + rank}`, xp: 1000 * rank, level: rank, name: `Member ${rank}`, ...extra });
const raw = (over: Record<string, unknown> = {}) => ({ public: true, guildId: G1, guildName: 'Cool Crew', icon: HASH, banner: null, slug: 'cool-crew', showJoin: false, joinUrl: null, page: 1, pageSize: 50, total: 3, pages: 1, rows: [row(1), row(2), row(3)], ...over });

describe('what a visitor may see', () => {
  it('shows nothing for a hidden board', () => { expect(parsePublicBoard(raw({ public: false })).status).toBe('hidden'); });
  it('drops opted-out members even if the bot sends them', () => {
    const r = parsePublicBoard(raw({ rows: [row(1), row(2, { optedOut: true }), row(3)] }));
    expect(r.status === 'ok' && r.board.rows.map((m) => m.rank)).toEqual([1, 3]);
  });
  it('shows the Join link only when the server turned it on, and only as a canonical discord.gg link', () => {
    const off = parsePublicBoard(raw({ showJoin: false, joinUrl: 'https://discord.gg/abc' }));
    expect(off.status === 'ok' && off.board.joinUrl).toBeNull();
    const on = parsePublicBoard(raw({ showJoin: true, joinUrl: 'https://discord.com/invite/abc123' }));
    expect(on.status === 'ok' && on.board.joinUrl).toBe('https://discord.gg/abc123');
    const evil = parsePublicBoard(raw({ showJoin: true, joinUrl: 'https://evil.example/x' }));
    expect(evil.status === 'ok' && evil.board.joinUrl).toBeNull();
  });
  it('rebuilds image URLs from hashes and ignores anything else', () => {
    const ok = parsePublicBoard(raw({ rows: [row(1, { avatar: HASH })] }));
    expect(ok.status === 'ok' && ok.board.iconUrl?.startsWith('https://cdn.discordapp.com/icons/')).toBe(true);
    expect(ok.status === 'ok' && ok.board.rows[0]?.avatarUrl?.startsWith('https://cdn.discordapp.com/avatars/')).toBe(true);
    const bad = parsePublicBoard(raw({ icon: 'https://evil.example/x.png', rows: [row(1, { avatar: '../../x' })] }));
    expect(bad.status === 'ok' && bad.board.iconUrl).toBeNull();
    expect(bad.status === 'ok' && bad.board.rows[0]?.avatarUrl).toBeNull();
  });
  it('cleans names and rejects a malformed answer', () => {
    const r = parsePublicBoard(raw({ rows: [row(1, { name: `  \u202eevil\u0000${'x'.repeat(80)}` })] }));
    const name = r.status === 'ok' ? r.board.rows[0]?.name ?? '' : '';
    expect(name.length).toBeLessThanOrEqual(40);
    expect(/[\u0000\u202e]/.test(name)).toBe(false);
    expect(parsePublicBoard({ nonsense: true }).status).toBe('unavailable');
    expect(parsePublicBoard(null).status).toBe('unavailable');
  });
  it('turns an unclaimable address into no target, so it never reaches the bot', () => {
    for (const s of ['admin', 'id', 'api', 'leaderboard', 'dashboard', 'ab', 'x'.repeat(40), 'a b', 'boundless-hq']) expect(targetFromSlug(s)).toBeNull();
    expect(targetFromSlug('Cool-Crew')).toEqual({ kind: 'slug', slug: 'cool-crew' });
    expect(targetFromId('123')).toBeNull();
    expect(targetFromId(G1)).toEqual({ kind: 'id', id: G1 });
  });
});

const clockCache = () => { const c = { t: 0 }; return { c, cache: new TtlCache<BoardResult>(3, () => c.t) }; };
const okBot = () => { const b = new FakeBot(); b.board = { ok: true, data: raw() }; return b; };

describe('caching and abuse protection', () => {
  it('asks the bot once for repeated views inside the cache time, then again after it', async () => {
    const { c, cache } = clockCache(); const bot = okBot();
    const t = { kind: 'slug', slug: 'cool-crew' } as const;
    await loadPublicBoard(bot, t, '1', undefined, cache);
    await loadPublicBoard(bot, t, '1', undefined, cache);
    expect(bot.boardCalls).toBe(1);
    c.t += BOARD_TTL_MS.ok + 1;
    await loadPublicBoard(bot, t, '1', undefined, cache);
    expect(bot.boardCalls).toBe(2);
  });
  it('shares one upstream call between simultaneous visitors', async () => {
    const { cache } = clockCache(); const bot = okBot();
    const t = { kind: 'id', id: G1 } as const;
    await Promise.all([1, 2, 3, 4, 5].map(() => loadPublicBoard(bot, t, '1', undefined, cache)));
    expect(bot.boardCalls).toBe(1);
  });
  it('hides a board quickly after the server turns it off', async () => {
    const { c, cache } = clockCache(); const bot = okBot();
    const t = { kind: 'slug', slug: 'cool-crew' } as const;
    expect((await loadPublicBoard(bot, t, '1', undefined, cache)).status).toBe('ok');
    bot.board = { ok: true, data: raw({ public: false }) };
    c.t += BOARD_TTL_MS.ok + 1;
    expect((await loadPublicBoard(bot, t, '1', undefined, cache)).status).toBe('hidden');
    expect(BOARD_TTL_MS.ok).toBeLessThanOrEqual(30_000);
  });
  it('never caches a failure', async () => {
    const { cache } = clockCache(); const bot = new FakeBot();
    bot.board = { ok: false, status: 503, reason: 'unreachable' };
    const t = { kind: 'slug', slug: 'cool-crew' } as const;
    expect((await loadPublicBoard(bot, t, '1', undefined, cache)).status).toBe('unavailable');
    bot.board = { ok: true, data: raw() };
    expect((await loadPublicBoard(bot, t, '1', undefined, cache)).status).toBe('ok');
  });
  it('treats a 404 from the bot as hidden', async () => {
    const { cache } = clockCache(); const bot = new FakeBot();
    expect((await loadPublicBoard(bot, { kind: 'slug', slug: 'nope-nope' }, '1', undefined, cache)).status).toBe('hidden');
  });
  it('keeps the cache bounded and caps the page number and search text', async () => {
    const { cache } = clockCache(); const bot = okBot();
    for (let i = 1; i <= 10; i += 1) await loadPublicBoard(bot, { kind: 'id', id: G1 }, String(i), undefined, cache);
    expect(cache.size).toBeLessThanOrEqual(3);
    const r = await loadPublicBoard(bot, { kind: 'id', id: G1 }, '999999', 'x'.repeat(100), cache);
    expect(r.page).toBe(LB_LIMITS.maxPage);
    expect(r.q).toHaveLength(32);
    expect((await loadPublicBoard(bot, { kind: 'id', id: G1 }, 'abc', undefined, cache)).page).toBe(1);
    expect(cleanQuery('  a\u0000b ')).toBe('a b');
  });
});

const view = (over: Record<string, unknown> = {}, q = '') => {
  const r = parsePublicBoard(raw(over));
  if (r.status !== 'ok') throw new Error('bad fixture');
  return renderToStaticMarkup(createElement(LeaderboardView, { board: r.board, q, t: getDict('en').leaderboard, basePath: '/en/leaderboard/cool-crew', locale: 'en' }));
};

describe('leaderboard page', () => {
  it('shows the server, the top three, rank cards and a search form', () => {
    const html = view();
    expect(html).toContain('Cool Crew');
    expect(html).toContain('Top members');
    expect(html).toContain('Level 3');
    expect(html).toContain('role="search"');
    expect(html).toContain('role="progressbar"');
  });
  it('shows the Join button only when the server enabled it', () => {
    expect(view()).not.toContain('Join this server');
    const on = view({ showJoin: true, joinUrl: 'https://discord.gg/abc123' });
    expect(on).toContain('Join this server');
    expect(on).toContain('rel="noopener noreferrer nofollow"');
  });
  it('does not render an opted-out member, and escapes names', () => {
    const html = view({ rows: [row(1, { name: 'Visible' }), row(2, { name: 'Hidden', optedOut: true }), row(3, { name: '<script>alert(1)</script>' })] });
    expect(html).toContain('Visible');
    expect(html).not.toContain('Hidden');
    expect(html).not.toContain('<script>alert');
  });
  it('shows an empty state, and links to the next page with the search kept', () => {
    expect(view({ rows: [], total: 0 })).toContain('Nobody has earned XP here yet.');
    expect(boardHref('/en/leaderboard/x', 2, 'bob')).toBe('/en/leaderboard/x?q=bob&page=2');
    expect(boardHref('/en/leaderboard/x', 1, '')).toBe('/en/leaderboard/x');
    expect(view({ pages: 3, total: 150 })).toContain('rel="next"');
  });
});

describe('security headers', () => {
  it('sets a strict CSP and never sends CORS headers', async () => {
    const rules = await (nextConfig as { headers: () => Promise<Array<{ source: string; headers: Array<{ key: string; value: string }> }>> }).headers();
    const all = rules.flatMap((r) => r.headers);
    const csp = all.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("connect-src 'self'");
    expect(all.some((h) => h.key.toLowerCase().startsWith('access-control-'))).toBe(false);
    expect(all.some((h) => h.key === 'X-Frame-Options' && h.value === 'DENY')).toBe(true);
    expect(rules.some((r) => r.source === '/api/:path*' && r.headers.some((h) => h.value === 'no-store'))).toBe(true);
    expect(U1.length).toBe(18);
  });
});
