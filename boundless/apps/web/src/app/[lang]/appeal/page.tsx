import { AppealForm } from '@/components/marketing/AppealForm';
import { PageBody, PageHeader } from '@/components/marketing/Page';
import { getDict } from '@/lib/i18n';
import { localeFrom, pageMetadata, type LangParams } from '@/lib/page';

export const generateMetadata = pageMetadata('appeal', (t) => ({ title: t.pages.appeal.title, description: t.pages.appeal.intro }));

export default async function Appeal({ params }: LangParams) {
  const p = getDict(await localeFrom(params)).pages.appeal;
  return (<><PageHeader title={p.title} intro={p.intro} /><PageBody><AppealForm t={p} /></PageBody></>);
}
