'use client';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Badge, EmptyState, ErrorState, Button, Input } from '@/components/ui/primitives';
import { DataTable } from '@/components/ui/nav';
import { apiFetch } from './clientApi';
import { ListSkeleton } from './ui';

export interface Col { key: string; header: string }
type Row = Record<string, unknown>;
interface Page { items: Row[]; nextCursor: string | null }

const pageOf = (raw: unknown): Page | null => {
  const d = (typeof raw === 'object' && raw !== null && 'data' in raw ? (raw as { data: unknown }).data : raw) as { items?: unknown; nextCursor?: unknown } | null;
  return d && Array.isArray(d.items) ? { items: d.items as Row[], nextCursor: typeof d.nextCursor === 'string' ? d.nextCursor : null } : null;
};
function cell(key: string, v: unknown, locale: string): string {
  if (v === null || v === undefined) return '';
  if (/At$/.test(key) && (typeof v === 'string' || typeof v === 'number')) { const d = new Date(v); return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString(locale); }
  if (key === 'sizeBytes') return `${Math.max(1, Math.round(Number(v) / 1024))} KB`;
  return typeof v === 'object' ? JSON.stringify(v).slice(0, 200) : String(v).slice(0, 300);
}

const BADGE_KEYS = new Set(['module', 'type', 'kind']);
function render(key: string, v: unknown, locale: string): ReactNode {
  const text = cell(key, v, locale);
  return BADGE_KEYS.has(key) && text ? <Badge>{text}</Badge> : text;
}

/** Read-only, paged list of logs, sanctions, backups or tickets. Values render as text (escaped by React). */
export function ResourceTable({ guildId, resource, columns, locale, caption, labels, filter }: {
  guildId: string; resource: 'logs' | 'sanctions' | 'backups' | 'tickets'; columns: Col[]; locale: string; caption: string;
  labels: { loadMore: string; noData: string; loadFailed: string; search: string; retry: string };
  filter?: { param: string; label: string };
}) {
  const [rows, setRows] = useState<Row[]>([]); const [cursor, setCursor] = useState<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading'); const [q, setQ] = useState('');
  const load = useCallback(async (after: string | null, reset: boolean) => {
    const qs = new URLSearchParams({ limit: '25' }); if (after) qs.set('cursor', after);
    if (filter && /^\d{17,20}$/.test(q.trim())) qs.set(filter.param, q.trim());
    if (resource === 'backups') qs.delete('limit');
    const r = await apiFetch<unknown>(`/api/guilds/${guildId}/${resource}?${resource === 'backups' ? '' : qs.toString()}`);
    const page = r.ok ? pageOf(r.data) : null;
    if (!page) { setState('error'); return; }
    setRows((old) => (reset ? page.items : [...old, ...page.items])); setCursor(page.nextCursor); setState('ready');
  }, [guildId, resource, q, filter]);
  useEffect(() => { setState('loading'); void load(null, true); }, [load]);

  const retry = <Button variant="secondary" onClick={() => { setState('loading'); void load(null, true); }}>{labels.retry}</Button>;
  return (
    <div className="flex flex-col gap-4">
      {filter ? <div className="max-w-sm"><Input label={filter.label} value={q} onChange={(e) => setQ(e.target.value)} inputMode="numeric" autoComplete="off" /></div> : null}
      {state === 'loading' ? <ListSkeleton label={caption} /> : state === 'error' ? <ErrorState title={labels.loadFailed} body="" action={retry} /> : rows.length === 0 ? <EmptyState icon title={labels.noData} body="" /> : (
        <DataTable caption={caption} rows={rows} rowKey={(r) => String(r.id ?? JSON.stringify(r))}
          columns={columns.map((c) => ({ key: c.key, header: c.header, mono: /Id$/.test(c.key), nowrap: c.key === 'createdAt', render: (r: Row) => render(c.key, r[c.key], locale) }))} />
      )}
      {cursor ? <div className="flex justify-center"><Button variant="secondary" onClick={() => void load(cursor, false)}>{labels.loadMore}</Button></div> : null}
    </div>
  );
}
