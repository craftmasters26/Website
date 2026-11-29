import { LegalPage } from '@/components/marketing/LegalPage';
import { getDict } from '@/lib/i18n';
import { localeFrom, pageMetadata, type LangParams } from '@/lib/page';

export const generateMetadata = pageMetadata('privacy', (t) => ({ title: t.legal.privacy.title, description: t.legal.privacy.title }));

export default async function Page({ params }: LangParams) {
  const t = getDict(await localeFrom(params));
  return <LegalPage t={t} doc={t.legal.privacy} />;
}
