/** Supported website languages. Same four as the bot (`LANGUAGES` in the shared package), kept here so the edge middleware stays dependency-free. */
export const LOCALES = ['en', 'fr', 'es', 'de'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';
export const LOCALE_COOKIE = 'bnd_lang';
export const LOCALE_NAMES: Record<Locale, string> = { en: 'English', fr: 'Français', es: 'Español', de: 'Deutsch' };
/** hreflang / Open Graph locale codes. */
export const OG_LOCALES: Record<Locale, string> = { en: 'en_US', fr: 'fr_FR', es: 'es_ES', de: 'de_DE' };

export function isLocale(value: string | undefined | null): value is Locale {
  return value !== undefined && value !== null && (LOCALES as readonly string[]).includes(value);
}

/** Maps `fr-CA`, `de_DE`, `ES` and similar to a supported locale, or null. */
export function normalizeLocale(input: string | undefined | null): Locale | null {
  const base = (input ?? '').trim().toLowerCase().split(/[-_]/)[0] ?? '';
  return isLocale(base) ? base : null;
}

/** Picks the best locale from an Accept-Language header, honoring q-values. English when nothing matches. */
export function negotiateLocale(acceptLanguage: string | null | undefined): Locale {
  if (!acceptLanguage) return DEFAULT_LOCALE;
  const ranked = acceptLanguage
    .split(',')
    .map((part, order) => {
      const [tag = '', ...params] = part.trim().split(';');
      const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
      const weight = q ? Number.parseFloat(q.slice(2)) : 1;
      return { tag, weight: Number.isFinite(weight) ? weight : 0, order };
    })
    .filter((x) => x.tag && x.weight > 0)
    .sort((a, b) => b.weight - a.weight || a.order - b.order);
  for (const { tag } of ranked) {
    const hit = normalizeLocale(tag);
    if (hit) return hit;
  }
  return DEFAULT_LOCALE;
}
