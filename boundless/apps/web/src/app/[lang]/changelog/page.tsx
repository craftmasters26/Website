import { PageBody, PageHeader } from '@/components/marketing/Page';
import { getDict } from '@/lib/i18n';
import type { Metadata } from 'next';
import { localeFrom, pageMetadata, type LangParams } from '@/lib/page';
import { SITE_URL, pagePath } from '@/lib/site';

const baseMetadata = pageMetadata('changelog', (t) => ({ title: t.pages.changelog.title, description: t.pages.changelog.intro }));

/** Same as every page, plus the RSS feed as an alternate link so feed readers can find it. */
export async function generateMetadata(props: LangParams): Promise<Metadata> {
  const base = await baseMetadata(props);
  const locale = await localeFrom(props.params);
  return { ...base, alternates: { ...base.alternates, types: { 'application/rss+xml': `${SITE_URL}${pagePath(locale, 'changelog')}/rss.xml` } } };
}

export default async function Changelog({ params }: LangParams) {
  const locale = await localeFrom(params);
  const p = getDict(locale).pages.changelog;
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' });
  return (
    <>
      <PageHeader title={p.title} intro={p.intro} />
      <PageBody narrow>
        {p.entries.map((e) => (
          <article key={e.version} className="grid gap-2 border-t border-line py-8 md:grid-cols-[10rem_1fr] md:gap-8">
            <div><p className="font-mono font-semibold">{e.version}</p><time dateTime={e.date} className="text-step--1 text-muted">{fmt.format(new Date(e.date))}</time></div>
            <div><h2 className="text-step-2">{e.title}</h2><ul className="mt-3 list-disc pl-5 text-muted marker:text-accent">{e.items.map((i) => (<li key={i} className="mt-1">{i}</li>))}</ul></div>
          </article>
        ))}
      </PageBody>
    </>
  );
}
