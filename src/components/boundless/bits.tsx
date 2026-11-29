import type { ReactNode } from "react";

export function BPage({ eyebrow, title, intro, children, narrow }: { eyebrow?: string; title: string; intro?: string; children?: ReactNode; narrow?: boolean }) {
  return (
    <main className="page-enter py-14 md:py-20">
      <div className={`wrap ${narrow ? "max-w-3xl" : ""}`}>
        {eyebrow ? <div className="font-mono text-[11.5px] uppercase tracking-[0.08em] text-ember-bright">{eyebrow}</div> : null}
        <h1 className="mt-3 font-display text-4xl font-bold text-bone md:text-5xl">{title}</h1>
        {intro ? <p className="mt-4 max-w-2xl text-[15.5px] leading-7 text-bone-dim">{intro}</p> : null}
        <div className="mt-10">{children}</div>
      </div>
    </main>
  );
}

export function Block({ h, children }: { h: string; children: ReactNode }) {
  return (
    <section className="border-t border-line pt-6">
      <h2 className="text-lg font-semibold text-bone">{h}</h2>
      <div className="mt-3 space-y-3 text-[14.5px] leading-7 text-bone-dim">{children}</div>
    </section>
  );
}

export function Check({ children }: { children: ReactNode }) {
  return (
    <li className="flex gap-2 text-[14.5px] leading-6 text-bone-dim">
      <span aria-hidden="true" className="mt-0.5 text-azure-bright">&#10003;</span>
      <span>{children}</span>
    </li>
  );
}
