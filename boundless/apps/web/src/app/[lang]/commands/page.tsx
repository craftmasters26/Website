import { CommandsBrowser, type CommandRow } from '@/components/marketing/CommandsBrowser';
import { PageBody, PageHeader } from '@/components/marketing/Page';
import commands from '@/data/commands.json';
import { getDict } from '@/lib/i18n';
import { localeFrom, pageMetadata, type LangParams } from '@/lib/page';

export const generateMetadata = pageMetadata('commands', (t) => ({ title: t.pages.commands.title, description: t.pages.commands.intro }));

export default async function Commands({ params }: LangParams) {
  const p = getDict(await localeFrom(params)).pages.commands;
  return (
    <>
      <PageHeader title={p.title} intro={p.intro} />
      <PageBody><CommandsBrowser rows={commands as CommandRow[]} labels={p} /></PageBody>
    </>
  );
}
