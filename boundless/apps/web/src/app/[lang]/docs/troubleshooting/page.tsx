import { Inline } from '@/components/docs/Blocks';
import { PageBody, PageHeader } from '@/components/marketing/Page';
import { TROUBLESHOOTING } from '@/lib/docs/content';
import { docsHref } from '@/lib/docs/model';
import { getDict } from '@/lib/i18n';
import { localeFrom, pageMetadata, type LangParams } from '@/lib/page';

export const generateMetadata = pageMetadata('docs/troubleshooting', (t) => ({ title: t.docs.sections.troubleshooting, description: t.docs.sectionIntro.troubleshooting }));

export default async function TroubleshootingPage({ params }: LangParams) {
  const locale = await localeFrom(params); const d = getDict(locale).docs;
  return (
    <>
      <PageHeader title={d.sections.troubleshooting} intro={d.sectionIntro.troubleshooting} />
      <PageBody narrow>
        {TROUBLESHOOTING.map((x, i) => (
          <article key={x.problem} id={`ts-${i + 1}`} className="border-t border-line py-6">
            <h2 className="text-step-1">{x.problem}</h2>
            <p className="mt-2 text-muted"><strong className="text-fg">{d.labels.cause}: </strong><Inline text={x.cause} /></p>
            <p className="mt-2 text-muted"><strong className="text-fg">{d.labels.fix}: </strong><Inline text={x.fix} /></p>
          </article>
        ))}
        <p className="mt-8"><a className="underline underline-offset-4" href={docsHref(locale)}>← {d.labels.back}</a></p>
      </PageBody>
    </>
  );
}
