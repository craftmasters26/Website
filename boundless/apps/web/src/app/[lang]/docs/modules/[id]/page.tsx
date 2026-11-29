import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageBody, PageHeader } from '@/components/marketing/Page';
import { Badge } from '@/components/ui/primitives';
import { docsHref, getModulePage, moduleFacts } from '@/lib/docs/model';
import { PAGES } from '@/lib/dashboard/registry';
import { getDict, LOCALES } from '@/lib/i18n';
import { localeFrom } from '@/lib/page';
import { buildMetadata } from '@/lib/seo';
import { pagePath } from '@/lib/site';

type P = { params: Promise<{ lang: string; id: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => LOCALES.flatMap((lang) => PAGES.map((p) => ({ lang, id: p.id })));

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const locale = await localeFrom(params); const page = getModulePage((await params).id);
  if (!page) return {};
  const f = moduleFacts(page, locale);
  return buildMetadata({ locale, slug: `docs/modules/${page.id}`, title: f.title, description: f.summary, siteName: getDict(locale).meta.siteName });
}

export default async function ModuleDoc({ params }: P) {
  const locale = await localeFrom(params); const page = getModulePage((await params).id);
  if (!page) notFound();
  const f = moduleFacts(page, locale); const l = getDict(locale).docs.labels;
  return (
    <>
      <PageHeader title={f.title} intro={f.summary} />
      <PageBody narrow>
        <p className="flex flex-wrap items-center gap-2"><Badge>{f.sectionTitle}</Badge><Badge tone="ok">{l.free}</Badge></p>
        {f.protectedModule ? <p className="mt-6 rounded-panel border border-line bg-surface-2 p-4">{l.protectedNote}</p> : null}
        {f.limits.length > 0 ? (<section className="mt-8"><h2 className="text-step-2">{l.limits}</h2><ul className="mt-3 flex flex-col gap-1 text-muted">{f.limits.map((x) => (<li key={x.label}>{x.label}: <span className="font-mono">{x.max}</span></li>))}</ul></section>) : null}
        <p className="mt-8"><a className="font-semibold underline underline-offset-4" href={pagePath(locale, 'dashboard')}>{l.openDashboard}</a></p>
        <p className="mt-6"><a className="underline underline-offset-4" href={docsHref(locale)}>← {l.back}</a></p>
      </PageBody>
    </>
  );
}
