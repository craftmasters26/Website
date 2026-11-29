import commandsData from '@/data/commands.json';
import { LIMIT_LABELS, getLimit } from '@boundless/shared';
import { PAGES, SECTIONS, pageIsProtected, pickTitle, type PageDef } from '@/lib/dashboard/registry';
import type { Dict } from '@/lib/i18n';
import type { Locale } from '@/lib/i18n/config';
import { LOCALES } from '@/lib/i18n/config';
import { SITE_URL, pagePath } from '@/lib/site';
import type { SitemapEntry } from '@/lib/seo';
import { FAQ, GUIDES, MODULE_SUMMARY, TROUBLESHOOTING } from './content';

export type DocSection = 'guides' | 'modules' | 'commands' | 'faq' | 'troubleshooting';
export interface DocEntry { id: string; section: DocSection; title: string; summary: string; href: string; keywords: string }
export interface CommandDoc { name: string; description: string; subcommands: string[]; text: boolean; category: string }

export const COMMANDS: readonly CommandDoc[] = commandsData as CommandDoc[];
export const getCommand = (name: string): CommandDoc | undefined => COMMANDS.find((c) => c.name === name);
export const getGuide = (slug: string) => GUIDES.find((g) => g.slug === slug);
export const getModulePage = (id: string): PageDef | undefined => PAGES.find((p) => p.id === id);

export const docsHref = (locale: Locale, path = ''): string => pagePath(locale, path ? `docs/${path}` : 'docs');

export function moduleFacts(page: PageDef, locale: Locale) {
  const section = SECTIONS.find((s) => s.id === page.section);
  return {
    title: pickTitle(page.title, locale),
    sectionTitle: section ? pickTitle(section.title, locale) : '',
    summary: MODULE_SUMMARY[page.id] ?? '',
    protectedModule: pageIsProtected(page),
    limits: (page.limits ?? []).map((f) => ({ label: LIMIT_LABELS[f], max: getLimit(f) })),
  };
}

/** Everything the documentation search can find, in the visitor's language for titles and section names. */
export function buildDocsIndex(locale: Locale, t: Dict): DocEntry[] {
  const out: DocEntry[] = [];
  for (const g of GUIDES) out.push({ id: `guide-${g.slug}`, section: 'guides', title: g.title, summary: g.summary, href: docsHref(locale, `guides/${g.slug}`), keywords: g.keywords });
  for (const p of PAGES) {
    const f = moduleFacts(p, locale);
    out.push({ id: `module-${p.id}`, section: 'modules', title: f.title, summary: f.summary, href: docsHref(locale, `modules/${p.id}`), keywords: `${p.keywords ?? ''} ${p.id} ${f.sectionTitle}` });
  }
  for (const c of COMMANDS) out.push({ id: `command-${c.name}`, section: 'commands', title: `/${c.name}`, summary: c.description, href: docsHref(locale, `commands/${c.name}`), keywords: `${c.subcommands.join(' ')} ${t.pages.commands.categories[c.category as keyof typeof t.pages.commands.categories] ?? ''}` });
  FAQ.forEach((f, i) => out.push({ id: `faq-${i + 1}`, section: 'faq', title: f.q, summary: f.a.slice(0, 140), href: `${docsHref(locale, 'faq')}#faq-${i + 1}`, keywords: f.a }));
  TROUBLESHOOTING.forEach((x, i) => out.push({ id: `ts-${i + 1}`, section: 'troubleshooting', title: x.problem, summary: x.cause, href: `${docsHref(locale, 'troubleshooting')}#ts-${i + 1}`, keywords: x.fix }));
  return out;
}

/** Every docs path below /docs (no language), used by the sitemap and the static page generators. */
export function docsPaths(): string[] {
  return ['', 'faq', 'troubleshooting', ...GUIDES.map((g) => `guides/${g.slug}`), ...PAGES.map((p) => `modules/${p.id}`), ...COMMANDS.map((c) => `commands/${c.name}`)];
}

export function docsSitemapEntries(): SitemapEntry[] {
  const out: SitemapEntry[] = [];
  for (const path of docsPaths()) {
    const languages: Record<string, string> = {};
    for (const l of LOCALES) languages[l] = `${SITE_URL}${docsHref(l, path)}`;
    for (const l of LOCALES) out.push({ url: `${SITE_URL}${docsHref(l, path)}`, changeFrequency: 'monthly', priority: path === '' ? 0.7 : 0.4, alternates: { languages } });
  }
  return out;
}
