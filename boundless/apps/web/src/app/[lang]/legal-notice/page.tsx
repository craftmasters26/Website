import { LegalPage } from '@/components/marketing/LegalPage';
import { getDict } from '@/lib/i18n';
import { localeFrom, pageMetadata, type LangParams } from '@/lib/page';

export const generateMetadata = pageMetadata('legal-notice', (t) => ({ title: t.legal.notice.title, description: t.legal.notice.title }));

export default async function LegalNotice({ params }: LangParams) {
  const t = getDict(await localeFrom(params));
  const none = t.legal.notice.notConfigured;
  return <LegalPage t={t} doc={t.legal.notice} vars={{ operator: process.env.NEXT_PUBLIC_OPERATOR_NAME || none, contact: process.env.NEXT_PUBLIC_CONTACT_EMAIL || none }} />;
}
