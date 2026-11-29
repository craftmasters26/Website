'use client';
import { useMemo, useState } from 'react';
import { Badge, Input } from '@/components/ui/primitives';
import { cx } from '@/lib/cx';
import { filterCommandRows, type CommandRow } from '@/lib/uiLogic';
export type { CommandRow } from '@/lib/uiLogic';

export interface CommandLabels { searchLabel: string; all: string; count: string; none: string; subcommands: string; text: string; categories: Record<string, string> }


export function CommandsBrowser({ rows, labels }: { rows: CommandRow[]; labels: CommandLabels }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const shown = useMemo(() => filterCommandRows(rows, query, category), [rows, query, category]);
  const cats = ['all', ...Object.keys(labels.categories)];
  return (
    <div>
      <div className="grid gap-4 md:grid-cols-[minmax(0,24rem)_1fr] md:items-end">
        <Input label={labels.searchLabel} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="/ban, tickets, welcome" />
        <div role="group" aria-label={labels.searchLabel} className="flex flex-wrap gap-2">
          {cats.map((c) => (
            <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}
              className={cx('h-10 rounded-full border px-4 font-semibold transition-colors', category === c ? 'border-accent bg-accent text-on-accent' : 'border-line text-muted hover:text-ink')}>
              {c === 'all' ? labels.all : labels.categories[c]}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-6 text-step--1 text-muted" role="status" aria-live="polite">{labels.count.replace('{count}', String(shown.length))}</p>
      {shown.length === 0 ? <p className="mt-6 rounded-panel border border-dashed border-line p-6 text-muted">{labels.none}</p> : (
        <ul className="mt-4 border-t border-line">
          {shown.map((r) => (
            <li key={r.name} className="grid gap-2 border-b border-line py-4 md:grid-cols-[14rem_1fr]">
              <p className="font-mono font-semibold">/{r.name}</p>
              <div>
                <p>{r.description}</p>
                {r.subcommands.length > 0 || r.text ? (
                  <p className="mt-2 flex flex-wrap items-center gap-1.5">
                    {r.text ? <Badge tone="accent">{labels.text}</Badge> : null}
                    {r.subcommands.length > 0 ? <span className="sr-only">{labels.subcommands}:</span> : null}
                    {r.subcommands.slice(0, 10).map((s) => (<code key={s} className="rounded border border-line px-1.5 py-0.5 text-step--1 text-muted">{s}</code>))}
                    {r.subcommands.length > 10 ? <span className="text-step--1 text-muted">+{r.subcommands.length - 10}</span> : null}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
