import { LegalPage } from '@/components/marketing/LegalPage';
import { getDict } from '@/lib/i18n';
import { localeFrom, pageMetadata, type LangParams } from '@/lib/page';

export const generateMetadata = pageMetadata('terms', (t) => ({ title: t.legal.terms.title, description: t.legal.terms.title }));

export default async function Page({ params }: LangParams) {
  const t = getDict(await localeFrom(params));
  return <LegalPage t={t} doc={t.legal.terms} />;
}
