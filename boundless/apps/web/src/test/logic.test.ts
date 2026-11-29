import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import commands from '@/data/commands.json';
import { createLimiter, isSameOrigin, validateAppeal } from '@/lib/appeal';
import { describeUsage, isLocked, statusText } from '@/lib/featureRow';
import { parseHealth } from '@/lib/health';
import { signatureFor, signedHeaders } from '@/lib/internalApi';
import { alternates, faqJsonLd, jsonLdString, sitemapEntries } from '@/lib/seo';
import { DEFAULT_INVITE_PERMISSIONS, PAGE_SLUGS, addToDiscordUrl, pagePath } from '@/lib/site';
import { formatCount, parseStats, unwrap } from '@/lib/stats';
import { filterCommandRows, filterCommands, nextTabIndex } from '@/lib/uiLogic';
import { LOCALES } from '@/lib/i18n';

describe('feature row logic', () => {
  it('describes usage as used / max', () => { expect(describeUsage(3, 25).label).toBe('3 / 25'); });
  it('flags near and at the limit', () => { expect(describeUsage(20, 25).nearLimit).toBe(true); expect(describeUsage(25, 25).atLimit).toBe(true); expect(describeUsage(2, 25).atLimit).toBe(false); });
  it('clamps bad numbers', () => { expect(describeUsage(-4, 10).label).toBe('0 / 10'); expect(describeUsage(1, 0).ratio).toBe(1); });
  it('locks only protected modules the user cannot change', () => { expect(isLocked(true, false)).toBe(true); expect(isLocked(true, true)).toBe(false); expect(isLocked(false, false)).toBe(false); });
  it('gives screen-reader text for every status', () => { expect(statusText({ kind: 'enabled' })).toBe('Enabled'); expect(statusText({ kind: 'disabled' })).toBe('Disabled'); expect(statusText({ kind: 'count', used: 3, max: 25 })).toBe('3 of 25 used'); });
});

describe('ui logic', () => {
  const cmds = [{ id: '1', label: 'Anti-raid', hint: 'Protection', run: () => undefined }, { id: '2', label: 'Polls', run: () => undefined }];
  it('filters palette commands by every word, ignoring hyphens', () => { expect(filterCommands(cmds, 'anti raid').map((c) => c.id)).toEqual(['1']); expect(filterCommands(cmds, '')).toHaveLength(2); expect(filterCommands(cmds, 'zzz')).toHaveLength(0); });
  it('moves tab focus with arrows, Home and End and wraps', () => { expect(nextTabIndex('ArrowRight', 2, 3)).toBe(0); expect(nextTabIndex('ArrowLeft', 0, 3)).toBe(2); expect(nextTabIndex('Home', 2, 3)).toBe(0); expect(nextTabIndex('End', 0, 3)).toBe(2); expect(nextTabIndex('a', 0, 3)).toBeNull(); });
});

describe('commands data', () => {
  const rows = commands as Parameters<typeof filterCommandRows>[0];
  it('has the full command list with unique names', () => { expect(rows.length).toBeGreaterThanOrEqual(60); expect(new Set(rows.map((r) => r.name)).size).toBe(rows.length); });
  it('puts known commands in the right category', () => { expect(rows.find((r) => r.name === 'antinuke')?.category).toBe('protection'); expect(rows.find((r) => r.name === 'poll')?.category).toBe('utilities'); expect(rows.find((r) => r.name === 'alerts')?.category).toBe('social'); });
  it('marks prefix commands as text commands', () => { expect(rows.find((r) => r.name === 'help')?.text).toBe(true); });
  it('filters by search and category', () => { expect(filterCommandRows(rows, '/ban', 'all').some((r) => r.name === 'ban')).toBe(true); expect(filterCommandRows(rows, '', 'social').every((r) => r.category === 'social')).toBe(true); expect(filterCommandRows(rows, 'qqqqzz', 'all')).toHaveLength(0); });
});

describe('seo', () => {
  it('lists every page in every language in the sitemap', () => { expect(sitemapEntries()).toHaveLength(PAGE_SLUGS.length * LOCALES.length); });
  it('links translations and x-default', () => { const a = alternates('guide', 'fr'); expect(Object.keys(a.languages ?? {}).sort()).toEqual(['de', 'en', 'es', 'fr', 'x-default']); expect(String(a.canonical)).toMatch(/\/fr\/guide$/); });
  it('has no pricing or premium page', () => { expect(PAGE_SLUGS.some((s) => /pric|premium|billing/.test(s))).toBe(false); });
  it('builds language paths', () => { expect(pagePath('de')).toBe('/boundless/de'); expect(pagePath('es', 'status')).toBe('/boundless/es/status'); });
  it('escapes < in JSON-LD so it cannot close the script tag', () => { expect(jsonLdString(faqJsonLd([{ q: '</script>', a: 'x' }]))).not.toContain('</script>'); });
});

describe('invite link', () => {
  it('does not ask for Administrator', () => { expect((BigInt(DEFAULT_INVITE_PERMISSIONS) & 8n) === 0n).toBe(true); });
  it('builds an OAuth link with the bot scopes', () => { const u = new URL(addToDiscordUrl('123456789012345678', undefined)); expect(u.searchParams.get('scope')).toBe('bot applications.commands'); expect(u.searchParams.get('client_id')).toBe('123456789012345678'); });
  it('refuses a malformed client id', () => { expect(addToDiscordUrl('abc', undefined)).not.toContain('discord.com/oauth2'); });
});

describe('stats and health parsing', () => {
  it('accepts a good stats body and a wrapped one', () => { const body = { servers: 10, members: null, attacksBlocked: 2, levelsEarned: 5, generatedAt: '2026-11-27T00:00:00.000Z' }; expect(parseStats(body)?.servers).toBe(10); expect(parseStats(unwrap({ ok: true, data: body }))?.members).toBeNull(); });
  it('rejects wrong types instead of showing wrong numbers', () => { expect(parseStats({ servers: '10', attacksBlocked: 1, levelsEarned: 1 })).toBeNull(); expect(parseStats(null)).toBeNull(); expect(parseStats({ servers: -1, attacksBlocked: 1, levelsEarned: 1 })).toBeNull(); });
  it('formats counts compactly', () => { expect(formatCount(1234567, 'en')).toBe('1.2M'); });
  it('reduces health to public fields only', () => { const h = parseHealth({ ok: true, database: { ok: true, ms: 3 }, redis: { ok: true }, clusters: { healthyClusters: 2, expectedClusters: 2, avgPingMs: 41.6, clusters: [{ pid: 1, rssMb: 900 }] }, changeRequests: { pending: 4 } }); expect(h).toEqual({ ok: true, databaseOk: true, cacheOk: true, clustersUp: 2, clustersExpected: 2, avgPingMs: 42, pendingRequests: 4 }); expect(parseHealth('x')).toBeNull(); });
});

describe('internal API signing', () => {
  it('matches the documented HMAC scheme', () => {
    const parts = { timestamp: '1700000000000', nonce: 'abcdefabcdefabcdef', method: 'get', pathAndQuery: '/v1/stats', body: '' };
    const expected = createHmac('sha256', 's'.repeat(32)).update(`1700000000000\nabcdefabcdefabcdef\nGET\n/v1/stats\n${createHash('sha256').update('').digest('hex')}`).digest('hex');
    expect(signatureFor('s'.repeat(32), parts)).toBe(expected);
  });
  it('sends timestamp, nonce and signature headers with a fresh nonce', () => { const a = signedHeaders('s'.repeat(32), 'GET', '/v1/stats'); const b = signedHeaders('s'.repeat(32), 'GET', '/v1/stats'); expect(Object.keys(a).sort()).toEqual(['x-bnd-nonce', 'x-bnd-signature', 'x-bnd-timestamp']); expect(a['x-bnd-nonce']).not.toBe(b['x-bnd-nonce']); expect(a['x-bnd-nonce']).toMatch(/^[A-Za-z0-9_-]{16,64}$/); });
});

describe('appeal validation', () => {
  const ok = { userId: '123456789012345678', serverId: '', reason: 'x'.repeat(40) };
  it('accepts a valid appeal with no server', () => { expect(validateAppeal(ok)).toEqual({}); });
  it('flags a bad user id, bad server id and short reason', () => { expect(validateAppeal({ ...ok, userId: '12' }).userId).toBe(true); expect(validateAppeal({ ...ok, serverId: 'abc' }).serverId).toBe(true); expect(validateAppeal({ ...ok, reason: 'short' }).reason).toBe(true); });
  it('limits requests per key within a window', () => { let t = 0; const allow = createLimiter(2, 1000, () => t); expect([allow('a'), allow('a'), allow('a')]).toEqual([true, true, false]); expect(allow('b')).toBe(true); t = 1500; expect(allow('a')).toBe(true); });
  it('requires the Origin host to match the Host header', () => { expect(isSameOrigin('https://x.test', 'x.test')).toBe(true); expect(isSameOrigin('https://evil.test', 'x.test')).toBe(false); expect(isSameOrigin(null, 'x.test')).toBe(false); });
});

import { BASE_PATH, withBase, stripBase } from '@/lib/basePath';
describe('base path (served at /boundless)', () => {
  it('defaults to /boundless', () => { expect(BASE_PATH).toBe('/boundless'); });
  it('prefixes app paths once and leaves absolute URLs alone', () => {
    expect(withBase('/api/report')).toBe('/boundless/api/report');
    expect(withBase('/boundless/en')).toBe('/boundless/en');
    expect(withBase('https://discord.com/x')).toBe('https://discord.com/x');
    expect(withBase('//evil.test')).toBe('//evil.test');
  });
  it('strips it again', () => { expect(stripBase('/boundless/en/features')).toBe('/en/features'); expect(stripBase('/boundless')).toBe('/'); expect(stripBase('/other')).toBe('/other'); });
});
