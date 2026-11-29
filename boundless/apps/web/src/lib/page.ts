import { notFound } from 'next/navigation';
import { isLocale, type Locale } from './i18n/config';

export type LangParams = { params: Promise<{ lang: string }> };

/** Reads the `[lang]` segment and 404s on anything that is not a supported language. */
export async function localeFrom(params: LangParams['params']): Promise<Locale> {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return lang;
}

import type { Metadata } from 'next';
import { getDict, type Dict } from './i18n';
import { buildMetadata } from './seo';

/** Builds a page's `generateMetadata` from its slug and a picker for the title and description in the dictionary. */
export function pageMetadata(slug: string, pick: (t: Dict) => { title: string; description: string }) {
  return async function generateMetadata({ params }: LangParams): Promise<Metadata> {
    const locale = await localeFrom(params);
    const t = getDict(locale);
    const { title, description } = pick(t);
    return buildMetadata({ locale, slug, title, description, siteName: t.meta.siteName });
  };
}
