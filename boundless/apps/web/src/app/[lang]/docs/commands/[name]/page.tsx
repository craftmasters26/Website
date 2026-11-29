import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageBody, PageHeader } from '@/components/marketing/Page';
import { Badge } from '@/components/ui/primitives';
import { COMMANDS, docsHref, getCommand } from '@/lib/docs/model';
import { getDict, LOCALES } from '@/lib/i18n';
import { localeFrom } from '@/lib/page';
import { buildMetadata } from '@/lib/seo';

type P = { params: Promise<{ lang: string; name: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => LOCALES.flatMap((lang) => COMMANDS.map((c) => ({ lang, name: c.name })));

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const locale = await localeFrom(params); const c = getCommand((await params).name);
  if (!c) return {};
  return buildMetadata({ locale, slug: `docs/commands/${c.name}`, title: `/${c.name}`, description: c.description, siteName: getDict(locale).meta.siteName });
}

export default async function CommandDoc({ params }: P) {
  const locale = await localeFrom(params); const c = getCommand((await params).name);
  if (!c) notFound();
  const t = getDict(locale); const l = t.docs.labels;
  const category = t.pages.commands.categories[c.category as keyof typeof t.pages.commands.categories] ?? c.category;
  const usage = [`/${c.name}`, ...c.subcommands.map((s) => `/${c.name} ${s}`)];
  return (
    <>
      <PageHeader title={`/${c.name}`} intro={c.description} />
      <PageBody narrow>
        <p className="flex flex-wrap items-center gap-2"><Badge>{category}</Badge><Badge tone={c.text ? 'info' : 'neutral'}>{c.text ? l.textCommand : l.slashOnly}</Badge></p>
        <section className="mt-8"><h2 className="text-step-2">{l.usage}</h2><ul className="mt-3 flex flex-col gap-1 font-mono text-step--1">{usage.map((u) => (<li key={u}>{u}</li>))}</ul></section>
        <p className="mt-10"><a className="underline underline-offset-4" href={docsHref(locale)}>← {l.back}</a></p>
      </PageBody>
    </>
  );
}
