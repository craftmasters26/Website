import { describe, expect, it } from 'vitest';
import { en } from '@/lib/i18n/en';
import { getDict, fill, LOCALES, negotiateLocale, normalizeLocale } from '@/lib/i18n';

type Shape = string | Shape[] | { [k: string]: Shape };
function shapeDiff(a: Shape, b: Shape, at = ''): string[] {
  if (typeof a === 'string' || typeof b === 'string') return typeof a === typeof b ? [] : [`${at}: type`];
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return [`${at}: list length`];
    return a.flatMap((x, i) => shapeDiff(x, b[i] as Shape, `${at}[${i}]`));
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].flatMap((k) => (k in a && k in b ? shapeDiff(a[k] as Shape, b[k] as Shape, `${at}.${k}`) : [`${at}.${k}: missing`]));
}
function strings(v: Shape): string[] { return typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : Object.values(v).flatMap(strings); }
const placeholders = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');

describe('dictionaries', () => {
  for (const l of LOCALES.filter((x) => x !== 'en')) {
    it(`${l} has the same keys and list lengths as en`, () => { expect(shapeDiff(en as Shape, getDict(l) as unknown as Shape)).toEqual([]); });
    it(`${l} has no empty strings and the same placeholders as en`, () => {
      const a = strings(en as Shape); const b = strings(getDict(l) as unknown as Shape);
      expect(b.every((s) => s.trim().length > 0)).toBe(true);
      a.forEach((s, i) => expect(placeholders(b[i] as string)).toBe(placeholders(s)));
    });
  }
  it('no paywall wording in any language', () => {
    const bad = /upgrade|paywall|pricing|premium|subscribe|checkout|stripe/i;
    for (const l of LOCALES) expect(strings(getDict(l) as unknown as Shape).filter((s) => bad.test(s))).toEqual([]);
  });
  it('fill leaves unknown placeholders visible', () => { expect(fill('{a} and {b}', { a: 1 })).toBe('1 and {b}'); });
});

describe('locale negotiation', () => {
  it('normalizes region tags', () => { expect(normalizeLocale('fr-CA')).toBe('fr'); expect(normalizeLocale('de_DE')).toBe('de'); expect(normalizeLocale('ja')).toBeNull(); });
  it('honors q-values', () => { expect(negotiateLocale('de;q=0.4, es;q=0.9, en;q=0.1')).toBe('es'); });
  it('falls back to English', () => { expect(negotiateLocale(null)).toBe('en'); expect(negotiateLocale('ja,zh;q=0.8')).toBe('en'); });
});
