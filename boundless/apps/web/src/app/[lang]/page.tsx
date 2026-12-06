import { DocsSearch } from '@/components/docs/DocsSearch';
import { PageBody, PageHeader } from '@/components/marketing/Page';
import { GUIDES } from '@/lib/docs/content';
import { COMMANDS, buildDocsIndex, docsHref } from '@/lib/docs/model';
import { PAGES, SECTIONS, pickTitle } from '@/lib/dashboard/registry';
import { getDict } from '@/lib/i18n';
import { localeFrom, pageMetadata, type LangParams } from '@/lib/page';

export const generateMetadata = pageMetadata('docs', (t) => ({ title: t.docs.title, description: t.docs.intro }));

export default async function Docs({ params }: LangParams) {
  const locale = await localeFrom(params);
  const t = getDict(locale);
  const d = t.docs;
  const link = 'underline-offset-4 hover:underline';
  // List links get padding so each touch target is at least 24px tall (Lighthouse target-size).
  const tap = 'inline-block px-1 py-2 underline-offset-4 hover:underline';
  return (
    <>
      <PageHeader title={d.title} intro={d.intro} />
      <PageBody>
        <p className="mb-8 text-step--1 text-muted">{d.languageNote}</p>
        <DocsSearch entries={buildDocsIndex(locale, t)} labels={{ label: d.searchLabel, placeholder: d.searchPlaceholder, results: d.results, none: d.none, sections: d.sections }} />
        <section className="mt-12 border-t border-line pt-6"><h2 className="text-step-2">{d.sections.guides}</h2><p className="mt-1 text-muted">{d.sectionIntro.guides}</p>
          <ul className="mt-4 grid gap-2 md:grid-cols-2">{GUIDES.map((g) => (<li key={g.slug}><a className={`font-semibold ${link}`} href={docsHref(locale, `guides/${g.slug}`)}>{g.title}</a><p className="text-muted">{g.summary}</p></li>))}</ul></section>
        <section className="mt-10 border-t border-line pt-6"><h2 className="text-step-2">{d.sections.modules}</h2><p className="mt-1 text-muted">{d.sectionIntro.modules}</p>
          {SECTIONS.map((s) => (<div key={s.id} className="mt-5"><h3 className="text-step-1">{pickTitle(s.title, locale)}</h3><ul className="mt-2 flex flex-wrap gap-x-4">{PAGES.filter((p) => p.section === s.id).map((p) => (<li key={p.id}><a className={tap} href={docsHref(locale, `modules/${p.id}`)}>{pickTitle(p.title, locale)}</a></li>))}</ul></div>))}</section>
        <section className="mt-10 border-t border-line pt-6"><h2 className="text-step-2">{d.sections.commands}</h2><p className="mt-1 text-muted">{d.sectionIntro.commands}</p>
          <ul className="mt-4 flex flex-wrap gap-x-3 font-mono text-step--1">{COMMANDS.map((c) => (<li key={c.name}><a className={tap} href={docsHref(locale, `commands/${c.name}`)}>/{c.name}</a></li>))}</ul></section>
        <section className="mt-10 grid gap-6 border-t border-line pt-6 md:grid-cols-2">
          <div><h2 className="text-step-2"><a className={link} href={docsHref(locale, 'faq')}>{d.sections.faq}</a></h2><p className="mt-1 text-muted">{d.sectionIntro.faq}</p></div>
          <div><h2 className="text-step-2"><a className={link} href={docsHref(locale, 'troubleshooting')}>{d.sections.troubleshooting}</a></h2><p className="mt-1 text-muted">{d.sectionIntro.troubleshooting}</p></div>
        </section>
      </PageBody>
    </>
  );
}
