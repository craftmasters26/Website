import { PageBody, PageHeader } from '@/components/marketing/Page';
import { getDict } from '@/lib/i18n';
import { localeFrom, pageMetadata, type LangParams } from '@/lib/page';
import { pagePath } from '@/lib/site';

export const generateMetadata = pageMetadata('guide', (t) => ({ title: t.pages.guide.title, description: t.pages.guide.intro }));

export default async function Guide({ params }: LangParams) {
  const locale = await localeFrom(params);
  const p = getDict(locale).pages.guide;
  return (
    <>
      <PageHeader title={p.title} intro={p.intro} />
      <PageBody narrow>
        <ol className="flex flex-col">
          {p.steps.map((s, i) => (
            <li key={s.title} className="grid grid-cols-[2.5rem_1fr] gap-4 border-t border-line py-7">
              <span aria-hidden className="font-display text-step-2 font-bold text-accent">{i + 1}</span>
              <div><h2 className="text-step-1">{s.title}</h2><p className="mt-2 text-muted">{s.body}</p></div>
            </li>
          ))}
        </ol>
        <p className="mt-6 border-t border-line pt-6"><strong>{p.tipTitle}</strong> <span className="text-muted">{p.tipBody}</span> <a className="font-semibold underline underline-offset-4" href={pagePath(locale, 'commands')}>{getDict(locale).nav.commands}</a></p>
      </PageBody>
    </>
  );
}
