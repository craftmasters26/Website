import { describe, expect, it } from 'vitest';
import { FAQ, GUIDES, MODULE_SUMMARY, TROUBLESHOOTING } from '@/lib/docs/content';
import { COMMANDS, buildDocsIndex, docsPaths, docsSitemapEntries, getCommand } from '@/lib/docs/model';
import { searchDocs, tokenize } from '@/lib/docs/search';
import { PAGES } from '@/lib/dashboard/registry';
import { getDict, LOCALES } from '@/lib/i18n';
import { parseNotices } from '@/lib/announcements';
import { buildRss, xmlEscape } from '@/lib/rss';

const en = getDict('en');
const index = buildDocsIndex('en', en);

describe('documentation covers everything (Phase 17 criterion: every command appears in the docs)', () => {
  it('has a docs entry and a page path for every command', () => {
    expect(COMMANDS.length).toBeGreaterThan(30);
    for (const c of COMMANDS) {
      expect(index.some((e) => e.section === 'commands' && e.title === `/${c.name}`), c.name).toBe(true);
      expect(docsPaths()).toContain(`commands/${c.name}`);
    }
  });
  it('has a summary for every dashboard page and no summary for a page that does not exist', () => {
    for (const p of PAGES) expect(MODULE_SUMMARY[p.id]?.length ?? 0, p.id).toBeGreaterThan(20);
    for (const id of Object.keys(MODULE_SUMMARY)) expect(PAGES.some((p) => p.id === id), id).toBe(true);
  });
  it('only mentions slash commands that exist', () => {
    const text = JSON.stringify([GUIDES, FAQ, TROUBLESHOOTING]);
    const named = [...text.matchAll(/`\/([a-z][a-z-]*)(?: [a-z-]+)*`/g)].map((m) => m[1] as string);
    expect(named.length).toBeGreaterThan(3);
    for (const n of named) expect(getCommand(n), `/${n} is not a real command`).toBeDefined();
  });
  it('gives every entry a unique link', () => {
    const hrefs = index.map((e) => e.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
  it('is in the sitemap in all four languages with alternates, and the staff area is not', () => {
    const entries = docsSitemapEntries();
    expect(entries.length).toBe(docsPaths().length * LOCALES.length);
    expect(entries.every((e) => /^https?:\/\//.test(e.url) && Object.keys(e.alternates.languages).length === LOCALES.length)).toBe(true);
    expect(entries.some((e) => /\/staff(\/|$)/.test(e.url))).toBe(false);
  });
});

describe('documentation search', () => {
  it('finds a command by its name, first', () => {
    const c = COMMANDS[0]!;
    expect(searchDocs(index, c.name)[0]?.title).toBe(`/${c.name}`);
    expect(searchDocs(index, `/${c.name}`)[0]?.title).toBe(`/${c.name}`);
  });
  it('needs every word to match, ignores case and accents, and returns nothing for an empty query', () => {
    expect(searchDocs(index, 'anti-nuke restore').length).toBeGreaterThan(0);
    expect(searchDocs(index, 'ANTINUKE').slice(0, 2).map((e) => e.id).sort()).toEqual(['command-antinuke', 'module-antinuke']);
    expect(searchDocs(index, 'zzzzqqqq')).toEqual([]);
    expect(searchDocs(index, 'antinuke zzzzqqqq')).toEqual([]);
    expect(searchDocs(index, '   ')).toEqual([]);
    expect(tokenize('Sécurité, ÉTAT!')).toEqual(['securite', 'etat']);
  });
  it('finds FAQ and troubleshooting answers and respects the limit', () => {
    expect(searchDocs(index, 'role too low').some((e) => e.section === 'troubleshooting')).toBe(true);
    expect(searchDocs(index, 'free').some((e) => e.section === 'faq')).toBe(true);
    expect(searchDocs(index, 'a', 5).length).toBeLessThanOrEqual(5);
  });
  it('uses module titles in the visitor language', () => {
    const fr = buildDocsIndex('fr', getDict('fr'));
    const m = fr.find((e) => e.id === 'module-antiraid');
    expect(m?.title).not.toBe(index.find((e) => e.id === 'module-antiraid')?.title);
  });
});

describe('changelog RSS', () => {
  it('escapes markup and control characters', () => {
    expect(xmlEscape(`<a href="x">Tom & 'Jerry'</a>\u0001`)).toBe('&lt;a href=&quot;x&quot;&gt;Tom &amp; &apos;Jerry&apos;&lt;/a&gt;');
  });
  it('builds RSS 2.0, newest first, with a self link, and never lets item text become markup', () => {
    const xml = buildRss({ title: 'T & Co', description: 'd', link: 'https://x.test/changelog', self: 'https://x.test/changelog/rss.xml', language: 'en' }, [
      { guid: 'a', title: 'old', link: 'https://x.test', date: '2026-01-01', description: 'x' },
      { guid: 'b', title: '<script>alert(1)</script>', link: 'https://x.test', date: '2026-11-28', description: 'y' },
    ]);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<rss version="2.0"');
    expect(xml).toContain('<title>T &amp; Co</title>');
    expect(xml).not.toContain('<script>');
    expect(xml.indexOf('&lt;script&gt;')).toBeLessThan(xml.indexOf('<title>old</title>'));
    expect(xml).toContain('<pubDate>Sat, 28 Nov 2026 00:00:00 GMT</pubDate>');
    expect(xml).toContain('rel="self"');
  });
  it('has the 0.2.0 entry in every language, with the same number of entries', () => {
    const counts = LOCALES.map((l) => getDict(l).pages.changelog.entries.length);
    expect(new Set(counts).size).toBe(1);
    for (const l of LOCALES) expect(getDict(l).pages.changelog.entries[0]?.version).toBe('0.2.0');
  });
});

describe('status announcements parser', () => {
  it('keeps valid notices and drops malformed ones', () => {
    const out = parseNotices({ data: { items: [{ id: '1', kind: 'incident', title: 'Delays', body: 'Late.', endsAt: '2026-12-01T00:00:00.000Z' }, { id: '2', kind: 'ad', title: 'x', body: 'y' }, { id: 3 }, null] } });
    expect(out).toEqual([{ id: '1', kind: 'incident', title: 'Delays', body: 'Late.', endsAt: '2026-12-01T00:00:00.000Z' }]);
  });
  it('returns null for the wrong shape and trims long text', () => {
    expect(parseNotices({ nope: 1 })).toBeNull();
    expect(parseNotices('x')).toBeNull();
    expect(parseNotices({ items: [{ id: '1', kind: 'info', title: 't'.repeat(500), body: 'b'.repeat(5000), endsAt: 'garbage' }] })?.[0]).toMatchObject({ endsAt: null });
    expect(parseNotices({ items: [{ id: '1', kind: 'info', title: 't'.repeat(500), body: 'b'.repeat(5000) }] })?.[0]?.title).toHaveLength(120);
  });
});
