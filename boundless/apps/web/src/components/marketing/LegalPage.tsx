import type { Dict } from '@/lib/i18n';
import { fill } from '@/lib/i18n';
import { PageBody, PageHeader } from './Page';

export interface LegalDoc { title: string; date: string; sections: ReadonlyArray<{ h: string; p: string }> }

export function LegalPage({ t, doc, vars = {} }: { t: Dict; doc: LegalDoc; vars?: Record<string, string> }) {
  return (
    <>
      <PageHeader title={doc.title} intro={fill(t.legal.updated, { date: doc.date })} />
      <PageBody narrow>
        <p className="mb-10 rounded-panel border border-warn/40 bg-warn/5 p-4 text-step--1">{t.legal.review}</p>
        <div className="flex flex-col gap-8">
          {doc.sections.map((s) => (
            <section key={s.h}>
              <h2 className="text-step-2">{s.h}</h2>
              <p className="mt-2 text-muted">{fill(s.p, vars)}</p>
            </section>
          ))}
        </div>
      </PageBody>
    </>
  );
}
