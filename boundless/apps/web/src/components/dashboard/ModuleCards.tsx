'use client';
import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { Toggle } from '@/components/ui/primitives';
import { buttonClass } from '@/lib/buttonClass';
import { cx } from '@/lib/cx';
import type { Dict } from '@/lib/i18n';
import { ModuleIcon } from './module-icons';
import { SectionHeader, StatusBadge } from './ui';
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
    <div className="flex flex-col gap-10">
      {sections.map((s) => {
        const onCount = s.cards.filter((c) => pending[c.module] ?? c.enabled).length;
        return (
          <section key={s.title} aria-label={s.title}>
            <SectionHeader title={s.title} aside={<span className="tabular-nums">{onCount} / {s.cards.length} {t.on.toLowerCase()}</span>} />
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16.5rem),1fr))] gap-3">
              {s.cards.map((c) => {
                const on = pending[c.module] ?? c.enabled;
                return (
                  <li key={c.id} className={cx('group flex min-w-0 flex-col gap-4 rounded-panel border border-line bg-surface p-4 shadow-card transition-colors duration-[var(--dur-base)] focus-within:border-edge hover:border-edge')}>
                    <div className="flex items-start gap-3">
                      <span aria-hidden className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-control transition-colors duration-[var(--dur-base)]', on ? 'bg-accent/10 text-accent' : 'bg-raised text-muted')}><ModuleIcon id={c.id} size={20} /></span>
                      <div className="min-w-0 flex-1">
                        <h3 className="break-words text-step-0 font-semibold leading-snug">{c.title}</h3>
                        <div className="mt-1.5">
                          {c.locked ? <StatusBadge status="locked">{t.lockedShort}</StatusBadge> : <StatusBadge status={on ? 'on' : 'off'}>{on ? t.on : t.off}</StatusBadge>}
                        </div>
                      </div>
                      <Toggle checked={on} onChange={(next) => void toggle(c, next)} label={`${t.moduleOn}: ${c.title}`} hideLabel disabled={c.locked || busy} />
                    </div>
                    <a className={buttonClass('secondary', 'sm', 'mt-auto w-full justify-between')} href={c.href} aria-label={`${t.configure}: ${c.title}`}>
                      {t.configure}<ArrowRight aria-hidden size={16} className="transition-transform duration-[var(--dur-fast)] group-hover:translate-x-0.5 motion-reduce:transition-none" />
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
