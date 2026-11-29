'use client';
import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/primitives';
import { searchDocs } from '@/lib/docs/search';
import type { DocEntry, DocSection } from '@/lib/docs/model';

export interface DocsSearchLabels { label: string; placeholder: string; results: string; none: string; sections: Record<DocSection, string> }

/** Filters a prebuilt index in the browser. The full lists on the page stay in the HTML, so the docs work without scripts too. */
export function DocsSearch({ entries, labels }: { entries: DocEntry[]; labels: DocsSearchLabels }) {
  const [query, setQuery] = useState('');
  const hits = useMemo(() => searchDocs(entries, query), [entries, query]);
  const active = query.trim() !== '';
  return (
    <div role="search" className="max-w-prose">
      <label htmlFor="docs-search" className="block text-step-0 font-semibold">{labels.label}</label>
      <input id="docs-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={labels.placeholder} autoComplete="off" maxLength={80}
        className="mt-2 w-full rounded-control border border-edge bg-surface px-4 py-3 text-step-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent" />
      <p aria-live="polite" className="mt-3 text-step--1 text-muted">{active ? (hits.length === 0 ? labels.none : labels.results.replace('{count}', String(hits.length))) : ''}</p>
      {active && hits.length > 0 ? (
        <ul className="mt-2 flex flex-col divide-y divide-line rounded-panel border border-line">
          {hits.map((h) => (
            <li key={h.id} className="p-4">
              <div className="flex flex-wrap items-center gap-2"><a href={h.href} className="font-semibold underline-offset-4 hover:underline">{h.title}</a><Badge>{labels.sections[h.section]}</Badge></div>
              <p className="mt-1 text-muted">{h.summary}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
