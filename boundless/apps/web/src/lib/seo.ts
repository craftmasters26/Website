import type { Metadata } from 'next';
import { BASE_PATH } from './basePath';
import { OG_LOCALES, LOCALES, type Locale } from './i18n/config';
import { PAGE_SLUGS, SITE_URL, pagePath, type PageSlug } from './site';

/** hreflang map for one page: every language plus x-default (English). */
export function alternates(slug: PageSlug | string, locale: Locale): NonNullable<Metadata['alternates']> {
  const languages: Record<string, string> = {};
  for (const l of LOCALES) languages[l] = `${SITE_URL}${pagePath(l, slug)}`;
  languages['x-default'] = `${SITE_URL}${pagePath('en', slug)}`;
  return { canonical: `${SITE_URL}${pagePath(locale, slug)}`, languages };
}

export interface PageMetaInput { locale: Locale; slug: PageSlug | string; title: string; description: string; siteName: string; noindex?: boolean }

export function buildMetadata({ locale, slug, title, description, siteName, noindex }: PageMetaInput): Metadata {
  const url = `${SITE_URL}${pagePath(locale, slug)}`;
  const fullTitle = slug === '' ? `${siteName}: ${title}` : `${title} | ${siteName}`;
  return {
    title: fullTitle,
    description,
    alternates: alternates(slug, locale),
    robots: noindex ? { index: false, follow: false } : { index: true, follow: true },
    openGraph: { type: 'website', url, title: fullTitle, description, siteName, locale: OG_LOCALES[locale], alternateLocale: LOCALES.filter((l) => l !== locale).map((l) => OG_LOCALES[l]), images: [{ url: `${SITE_URL}${BASE_PATH}/og.svg`, width: 1200, height: 630, alt: siteName }] },
    twitter: { card: 'summary_large_image', title: fullTitle, description, images: [`${SITE_URL}/og.svg`] },
  };
}

export interface SitemapEntry { url: string; lastModified?: string; changeFrequency: 'daily' | 'weekly' | 'monthly' | 'yearly'; priority: number; alternates: { languages: Record<string, string> } }

const FREQUENCY: Partial<Record<PageSlug, SitemapEntry['changeFrequency']>> = { '': 'weekly', status: 'daily', changelog: 'weekly', commands: 'weekly', terms: 'yearly', privacy: 'yearly', cookies: 'yearly', 'legal-notice': 'yearly' };

/** One entry per language per page, each linking to its translations. */
export function sitemapEntries(lastModified?: string): SitemapEntry[] {
  const out: SitemapEntry[] = [];
  for (const slug of PAGE_SLUGS) {
    const languages: Record<string, string> = {};
    for (const l of LOCALES) languages[l] = `${SITE_URL}${pagePath(l, slug)}`;
    for (const l of LOCALES) {
      out.push({ url: `${SITE_URL}${pagePath(l, slug)}`, lastModified, changeFrequency: FREQUENCY[slug] ?? 'monthly', priority: slug === '' ? 1 : slug === 'features' || slug === 'guide' ? 0.8 : 0.5, alternates: { languages } });
    }
  }
  return out;
}

/** JSON-LD for the home page: the organization, the website and the software application, with the price stated as free. */
export function homeJsonLd(locale: Locale, description: string): Record<string, unknown>[] {
  return [
    { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Boundless', url: `${SITE_URL}${pagePath(locale)}`, inLanguage: locale },
    { '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Boundless', applicationCategory: 'CommunicationApplication', operatingSystem: 'Discord', description, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, url: `${SITE_URL}${pagePath(locale)}` },
  ];
}

export function faqJsonLd(items: ReadonlyArray<{ q: string; a: string }>): Record<string, unknown> {
  return { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: items.map((i) => ({ '@type': 'Question', name: i.q, acceptedAnswer: { '@type': 'Answer', text: i.a } })) };
}

/** Escapes `<` so a string inside JSON-LD can never close the script tag. */
export function jsonLdString(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
