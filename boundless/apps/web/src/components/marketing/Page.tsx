import type { ReactNode } from 'react';

/** Standard inner page: left-aligned title and intro, then content in a readable column or the full page width. */
export function PageHeader({ title, intro }: { title: string; intro?: string }) {
  return (
    <header className="mx-auto max-w-page px-5 pb-10 pt-14 md:pt-20">
      <h1 className="max-w-[18ch] text-step-4">{title}</h1>
      {intro ? <p className="mt-5 max-w-prose text-step-1 text-muted">{intro}</p> : null}
    </header>
  );
}

export function PageBody({ children, narrow }: { children: ReactNode; narrow?: boolean }) {
  return <div className={narrow ? 'mx-auto max-w-page px-5' : 'mx-auto max-w-page px-5'}><div className={narrow ? 'max-w-prose' : undefined}>{children}</div></div>;
}

export function JsonLd({ data }: { data: string }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: data }} />;
}
