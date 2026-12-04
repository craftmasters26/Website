'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Toggle } from '@/components/ui/primitives';
import { buttonClass } from '@/lib/buttonClass';
import type { Dict } from '@/lib/i18n';
import { useSubmit } from './useSubmit';

export interface ModuleCard { id: string; module: string; title: string; href: string; enabled: boolean; locked: boolean }
export interface CardSection { title: string; cards: ModuleCard[] }

/** The overview grid: every module with its on/off switch and a way into its settings. */
export function ModuleCards({ guildId, csrf, sections, t }: { guildId: string; csrf: string; sections: CardSection[]; t: Dict['dash'] }) {
  const router = useRouter();
  const labels = useMemo(() => ({ pending: t.pending, applied: t.applied, refused: t.refused, failed: t.failed, timeout: t.timeout, refusals: t.refusals as Record<string, string> }), [t]);
  const { submit, busy } = useSubmit(guildId, csrf, labels);
  // What was just clicked, shown until the bot answers.
  const [pending, setPending] = useState<Record<string, boolean>>({});
  async function toggle(card: ModuleCard, enabled: boolean) {
    setPending((p) => ({ ...p, [card.module]: enabled }));
    if ((await submit(card.module, { kind: 'module.enabled', enabled })) === 'applied') router.refresh();
    else setPending((p) => { const n = { ...p }; delete n[card.module]; return n; });
  }
  return (
    <div className="flex flex-col gap-8">
      {sections.map((s) => (
        <section key={s.title} aria-label={s.title}>
          <h2 className="mb-3 text-step-1 font-semibold">{s.title}</h2>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {s.cards.map((c) => {
              const on = pending[c.module] ?? c.enabled;
              return (
                <li key={c.id} className="flex flex-col gap-4 rounded-panel border border-line bg-surface p-4">
                  <div className="flex items-start justify-between gap-3">
                    <span className="font-semibold">{c.title}</span>
                    <Toggle checked={on} onChange={(next) => void toggle(c, next)} label={`${t.moduleOn}: ${c.title}`} hideLabel disabled={c.locked || busy} />
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-3">
                    <span className={on ? 'text-step--1 text-ok' : 'text-step--1 text-muted'}>{c.locked ? t.lockedShort : on ? t.on : t.off}</span>
                    <a className={buttonClass('secondary', 'sm')} href={c.href} aria-label={`${t.configure}: ${c.title}`}>{t.configure}</a>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
