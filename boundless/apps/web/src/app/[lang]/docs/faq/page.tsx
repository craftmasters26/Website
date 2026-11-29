import { Inline } from '@/components/docs/Blocks';
import { JsonLd, PageBody, PageHeader } from '@/components/marketing/Page';
import { FAQ } from '@/lib/docs/content';
import { docsHref } from '@/lib/docs/model';
import { getDict } from '@/lib/i18n';
import { localeFrom, pageMetadata, type LangParams } from '@/lib/page';
import { faqJsonLd, jsonLdString } from '@/lib/seo';

export const generateMetadata = pageMetadata('docs/faq', (t) => ({ title: t.docs.sections.faq, description: t.docs.sectionIntro.faq }));

export default async function FaqPage({ params }: LangParams) {
  const locale = await localeFrom(params); const d = getDict(locale).docs;
  return (
    <>
      <PageHeader title={d.sections.faq} intro={d.sectionIntro.faq} />
      <JsonLd data={jsonLdString(faqJsonLd(FAQ.map((f) => ({ q: f.q, a: f.a.replace(/`/g, '') }))))} />
      <PageBody narrow>
        <dl>{FAQ.map((f, i) => (<div key={f.q} id={`faq-${i + 1}`} className="border-t border-line py-5"><dt className="text-step-1 font-semibold">{f.q}</dt><dd className="mt-2 text-muted"><Inline text={f.a} /></dd></div>))}</dl>
        <p className="mt-8"><a className="underline underline-offset-4" href={docsHref(locale)}>← {d.labels.back}</a></p>
      </PageBody>
    </>
  );
}
