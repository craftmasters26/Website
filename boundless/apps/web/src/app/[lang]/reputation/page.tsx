import { PageBody, PageHeader } from '@/components/marketing/Page';
import { buttonClass } from '@/lib/buttonClass';
import { getDict } from '@/lib/i18n';
import { localeFrom, pageMetadata, type LangParams } from '@/lib/page';
import { pagePath } from '@/lib/site';

export const generateMetadata = pageMetadata('reputation', (t) => ({ title: t.pages.reputation.title, description: t.pages.reputation.intro }));

export default async function Reputation({ params }: LangParams) {
  const locale = await localeFrom(params);
  const p = getDict(locale).pages.reputation;
  return (
    <>
      <PageHeader title={p.title} intro={p.intro} />
      <PageBody narrow>
        {p.blocks.map((b) => (<section key={b.h} className="border-t border-line py-6"><h2 className="text-step-2">{b.h}</h2><p className="mt-2 text-muted">{b.p}</p></section>))}
        <a href={pagePath(locale, 'appeal')} className={`${buttonClass('secondary', 'md')} mt-4`}>{p.cta}</a>
      </PageBody>
    </>
  );
}
