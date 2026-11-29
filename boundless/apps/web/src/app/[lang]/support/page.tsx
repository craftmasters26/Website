import { ReportForm } from '@/components/marketing/ReportForm';
import { PageBody, PageHeader } from '@/components/marketing/Page';
import { CheckIcon } from '@/components/ui/icons';
import { buttonClass } from '@/lib/buttonClass';
import { getDict } from '@/lib/i18n';
import { localeFrom, pageMetadata, type LangParams } from '@/lib/page';
import { SUPPORT_INVITE } from '@/lib/site';

export const generateMetadata = pageMetadata('support', (t) => ({ title: t.pages.support.title, description: t.pages.support.intro }));

export default async function Support({ params }: LangParams) {
  const dict = getDict(await localeFrom(params));
  const p = dict.pages.support;
  return (
    <>
      <PageHeader title={p.title} intro={p.intro} />
      <PageBody narrow>
        {SUPPORT_INVITE ? <a href={SUPPORT_INVITE} className={buttonClass('primary', 'lg')} rel="noopener">{p.join}</a> : null}
        <section className="mt-10 border-t border-line pt-6">
          <h2 className="text-step-2">{p.include.h}</h2>
          <ul className="mt-4 flex flex-col gap-3">{p.include.items.map((i) => (<li key={i} className="flex gap-3 text-muted"><CheckIcon className="mt-1 shrink-0 text-ok" />{i}</li>))}</ul>
        </section>
        <section className="mt-10 border-t border-line pt-6"><h2 className="text-step-2">{p.security.h}</h2><p className="mt-2 text-muted">{p.security.p}</p></section>
        <section aria-labelledby="report-h" className="mt-10 border-t border-line pt-6"><h2 id="report-h" className="text-step-2">{dict.report.title}</h2><p className="mt-2 text-muted">{dict.report.intro}</p><ReportForm t={dict.report} /></section>
      </PageBody>
    </>
  );
}
