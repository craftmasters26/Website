import { describe, expect, it } from 'vitest';
import { CATALOGS, LANGUAGE_NAMES, createTranslator, formatMessage, resolveLanguage } from '../src/i18n';
import { findI18nProblems, formatProblems, placeholdersOf } from '../src/i18n/check';
import { LIMITS, limitReachedMessage } from '../src/limits';

const LANGS = ['en', 'fr', 'es', 'de'] as const;
// Words that would suggest a paywall, in each language. Everything in Boundless is free.
// ("subscriptions" is not on the list: social alerts are legitimately subscriptions to a feed.)
const UPSELL = /premium|upgrade|paywall|mise à niveau|payant|de pago|kostenpflicht|bezahl/i;

describe('catalogs', () => {
  it('have no missing, extra, empty or mismatched-placeholder entries', () => {
    const problems = findI18nProblems(CATALOGS);
    expect(formatProblems(problems)).toBe('');
  });

  it('cover all four languages, each named in itself', () => {
    expect(Object.keys(CATALOGS).sort()).toEqual([...LANGS].sort());
    expect(Object.keys(LANGUAGE_NAMES).sort()).toEqual([...LANGS].sort());
  });

  it('never use upgrade or paywall wording', () => {
    for (const lang of LANGS) for (const [key, text] of Object.entries(CATALOGS[lang])) expect(text, `${lang} ${key}`).not.toMatch(UPSELL);
  });

  it('have a label for every fair-use limit', () => {
    for (const feature of Object.keys(LIMITS)) for (const lang of LANGS) expect(CATALOGS[lang][`limits.label.${feature}` as keyof typeof CATALOGS.en], `${lang} ${feature}`).toBeTruthy();
  });
});

describe('findI18nProblems', () => {
  const base = { 'a.hello': 'Hello {name}', 'a.bye': 'Bye' };
  it('reports a missing key, an extra key, an empty text and a placeholder mismatch', () => {
    const problems = findI18nProblems({ en: base, fr: { 'a.hello': 'Salut {nom}', 'a.extra': 'x' }, de: { 'a.hello': 'Hallo {name}', 'a.bye': ' ' } });
    const kinds = problems.map((p) => `${p.language}:${p.key}:${p.kind}`).sort();
    expect(kinds).toEqual(['de:a.bye:empty', 'fr:a.bye:missing', 'fr:a.extra:extra', 'fr:a.hello:placeholders']);
  });
  it('lists placeholders uniquely and sorted', () => {
    expect(placeholdersOf('{b} {a} {b}')).toEqual(['a', 'b']);
  });
});

describe('translator', () => {
  it('translates and fills placeholders per language', () => {
    expect(createTranslator('fr')('error.cooldown', { seconds: 4 })).toBe('Doucement ! Vous pourrez réutiliser cette commande dans 4 s.');
    expect(createTranslator('de')('confirm.cancel')).toBe('Abbrechen');
    expect(createTranslator('es')('pagination.page', { page: 2, pages: 5 })).toBe('Página 2 / 5');
  });
  it('falls back to English for unknown languages', () => {
    expect(createTranslator('xx')('confirm.cancel')).toBe('Cancel');
    expect(createTranslator(null)('confirm.cancel')).toBe('Cancel');
  });
  it('leaves a placeholder visible when its value is not given', () => {
    expect(formatMessage('Hi {name}, {x}', { name: 'Ana' })).toBe('Hi Ana, {x}');
  });
  it('resolves Discord and regional locales', () => {
    expect(resolveLanguage('fr-CA')).toBe('fr');
    expect(resolveLanguage('es-419')).toBe('es');
    expect(resolveLanguage('de_DE')).toBe('de');
    expect(resolveLanguage('en-US')).toBe('en');
    expect(resolveLanguage('ja')).toBe('en');
    expect(resolveLanguage(undefined)).toBe('en');
  });
});

describe('limitReachedMessage', () => {
  it('is localized and keeps the number', () => {
    expect(limitReachedMessage('activePolls')).toBe('You reached the maximum of 25 active polls for this server.');
    expect(limitReachedMessage('activePolls', createTranslator('es'))).toBe('Has alcanzado el máximo de 25 encuestas activas para este servidor.');
    expect(limitReachedMessage('starboards', createTranslator('de'))).toContain('5 Starboards');
  });
});
