import { describe, expect, it } from 'vitest';
import { DOCS_SITES, cleanSearchText, docsQuery, effectiveSafe, normalizeQuery, safeResultUrl, searchSettingsOf, wikiLangOf } from '../src/search';

describe('safe search decision', () => {
  const base = { serverSafe: false, requested: null as boolean | null, type: 'web' as const, channelNsfw: false };
  it('server rule wins and members can only tighten it', () => {
    expect(effectiveSafe({ ...base, serverSafe: true, requested: false })).toBe(true);
    expect(effectiveSafe({ ...base, requested: true })).toBe(true);
    expect(effectiveSafe(base)).toBe(false);
  });
  it('images stay safe outside age-restricted channels', () => {
    expect(effectiveSafe({ ...base, type: 'images' })).toBe(true);
    expect(effectiveSafe({ ...base, type: 'images', channelNsfw: true })).toBe(false);
    expect(effectiveSafe({ ...base, type: 'images', channelNsfw: true, serverSafe: true })).toBe(true);
  });
});

describe('cleaning provider output', () => {
  it('strips tags, decodes entities, neutralizes markdown and mentions', () => {
    const out = cleanSearchText('Hello <span class="x">*world*</span> &amp; @everyone [click](http://x) <@123>', 200);
    expect(out).not.toContain('<span');
    expect(out).toContain('\\*world\\*');
    expect(out).toContain('&');
    expect(out).not.toContain('@everyone');
    expect(out).toContain('@\u200beveryone');
    expect(out).toContain('\\[click\\]');
    expect(out).not.toContain('<@');
  });
  it('cuts to the maximum and handles non-strings', () => {
    expect(cleanSearchText('x'.repeat(50), 10)).toHaveLength(10);
    expect(cleanSearchText(undefined, 10)).toBe('');
    expect(cleanSearchText('a\u202eb\u0000c', 10)).toBe('a b c');
  });
  it('keeps https links only and escapes brackets', () => {
    expect(safeResultUrl('https://en.wikipedia.org/wiki/Foo_(bar)')).toBe('https://en.wikipedia.org/wiki/Foo_%28bar%29');
    expect(safeResultUrl('http://example.com')).toBeNull();
    expect(safeResultUrl('javascript:alert(1)')).toBeNull();
    expect(safeResultUrl('https://u:p@example.com')).toBeNull();
    expect(safeResultUrl(42)).toBeNull();
  });
});

describe('queries and settings', () => {
  it('normalizes whitespace and control characters', () => {
    expect(normalizeQuery('  a\n\tb   c\u0000d ')).toBe('a b c d');
  });
  it('limits docs searches to the docs sites', () => {
    const q = docsQuery('promise all');
    expect(q.startsWith('promise all (')).toBe(true);
    expect(q).toContain(`site:${DOCS_SITES[0]}`);
  });
  it('has safe defaults and picks a Wikipedia edition', () => {
    expect(searchSettingsOf(undefined)).toEqual({ safeSearch: true, defaultType: 'web' });
    expect(searchSettingsOf({ safeSearch: false, defaultType: 'nope' })).toEqual({ safeSearch: false, defaultType: 'web' });
    expect(wikiLangOf('de')).toBe('de');
    expect(wikiLangOf('xx')).toBe('en');
  });
});
