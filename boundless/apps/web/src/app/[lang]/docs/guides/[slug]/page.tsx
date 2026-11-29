import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Blocks } from '@/components/docs/Blocks';
import { PageBody, PageHeader } from '@/components/marketing/Page';
import { GUIDES } from '@/lib/docs/content';
import { docsHref, getGuide } from '@/lib/docs/model';
import { getDict, LOCALES } from '@/lib/i18n';
import { localeFrom } from '@/lib/page';
import { buildMetadata } from '@/lib/seo';

type P = { params: Promise<{ lang: string; slug: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => LOCALES.flatMap((lang) => GUIDES.map((g) => ({ lang, slug: g.slug })));

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const locale = await localeFrom(params); const g = getGuide((await params).slug);
  if (!g) return {};
  return buildMetadata({ locale, slug: `docs/guides/${g.slug}`, title: g.title, description: g.summary, siteName: getDict(locale).meta.siteName });
}

export default async function Guide({ params }: P) {
  const locale = await localeFrom(params); const g = getGuide((await params).slug);
  if (!g) notFound();
  return (<><PageHeader title={g.title} intro={g.summary} /><PageBody narrow><Blocks blocks={g.body} /><p className="mt-10"><a className="underline underline-offset-4" href={docsHref(locale)}>← {getDict(locale).docs.labels.back}</a></p></PageBody></>);
}
