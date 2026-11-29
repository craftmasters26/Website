import { LegalPage } from '@/components/marketing/LegalPage';
import { getDict } from '@/lib/i18n';
import { localeFrom, pageMetadata, type LangParams } from '@/lib/page';

export const generateMetadata = pageMetadata('cookies', (t) => ({ title: t.legal.cookies.title, description: t.legal.cookies.title }));

export default async function Page({ params }: LangParams) {
  const t = getDict(await localeFrom(params));
  return <LegalPage t={t} doc={t.legal.cookies} />;
}
