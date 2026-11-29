import { PageBody, PageHeader } from '@/components/marketing/Page';
import { FeatureRow } from '@/components/ui/FeatureRow';
import { getDict } from '@/lib/i18n';
import { localeFrom, pageMetadata, type LangParams } from '@/lib/page';

export const generateMetadata = pageMetadata('features', (t) => ({ title: t.pages.features.title, description: t.pages.features.intro }));

export default async function Features({ params }: LangParams) {
  const t = getDict(await localeFrom(params));
  const p = t.pages.features;
  return (
    <>
      <PageHeader title={p.title} intro={p.intro} />
      <PageBody>
        {p.groups.map((g) => (
          <section key={g.title} aria-labelledby={`g-${g.title}`} className="grid gap-4 border-t border-line py-10 md:grid-cols-[1fr_2fr] md:gap-12">
            <h2 id={`g-${g.title}`} className="text-step-3">{g.title}</h2>
            <div>{g.items.map((item) => (<FeatureRow key={item} label={item} status={{ kind: 'enabled' }} labels={{ enabled: t.ui.toggleOn, disabled: t.ui.toggleOff, usage: '{used}/{max}', locked: '' }} />))}</div>
          </section>
        ))}
      </PageBody>
    </>
  );
}
