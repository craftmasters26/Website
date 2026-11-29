import { PageBody, PageHeader } from '@/components/marketing/Page';
import { getDict } from '@/lib/i18n';
import { localeFrom, pageMetadata, type LangParams } from '@/lib/page';

export const generateMetadata = pageMetadata('security', (t) => ({ title: t.pages.security.title, description: t.pages.security.intro }));

export default async function Security({ params }: LangParams) {
  const p = getDict(await localeFrom(params)).pages.security;
  return (
    <>
      <PageHeader title={p.title} intro={p.intro} />
      <PageBody narrow>
        <ul>
          {p.tips.map((tip) => (<li key={tip.h} className="border-t border-line py-6"><h2 className="text-step-1">{tip.h}</h2><p className="mt-2 text-muted">{tip.p}</p></li>))}
        </ul>
      </PageBody>
    </>
  );
}
