'use client';
import { useId, useRef } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { cx } from '@/lib/cx';
import { nextTabIndex } from '@/lib/uiLogic';
export { nextTabIndex } from '@/lib/uiLogic';

/* ---------- Tabs: roving tabindex, Left/Right/Home/End ---------- */
export interface TabItem { id: string; label: string; panel: ReactNode }


export function Tabs({ items, value, onChange, label }: { items: readonly TabItem[]; value: string; onChange: (id: string) => void; label: string }) {
  const base = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const current = Math.max(0, items.findIndex((t) => t.id === value));
  function onKeyDown(e: KeyboardEvent) {
    const next = nextTabIndex(e.key, current, items.length);
    if (next === null) return;
    e.preventDefault();
    const item = items[next];
    if (item) { onChange(item.id); refs.current[next]?.focus(); }
  }
  return (
    <div>
      <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex gap-1 overflow-x-auto border-b border-line">
        {items.map((t, i) => (
          <button key={t.id} ref={(el) => { refs.current[i] = el; }} role="tab" type="button" id={`${base}-tab-${t.id}`} aria-selected={i === current} aria-controls={`${base}-panel-${t.id}`} tabIndex={i === current ? 0 : -1} onClick={() => onChange(t.id)}
            className={cx('-mb-px whitespace-nowrap border-b-2 px-4 py-3 font-semibold transition-colors duration-[var(--dur-fast)]', i === current ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink')}>{t.label}</button>
        ))}
      </div>
      {items.map((t, i) => (
        <div key={t.id} role="tabpanel" id={`${base}-panel-${t.id}`} aria-labelledby={`${base}-tab-${t.id}`} hidden={i !== current} tabIndex={0} className="pt-5">{i === current ? t.panel : null}</div>
      ))}
    </div>
  );
}

/* ---------- Sidebar: grouped links, current page marked with aria-current ---------- */
export interface SidebarItem { href: string; label: string; icon?: ReactNode }
export interface SidebarGroup { title: string; items: readonly SidebarItem[] }

export function Sidebar({ groups, activeHref, label }: { groups: readonly SidebarGroup[]; activeHref: string; label: string }) {
  return (
    <nav aria-label={label} className="flex w-64 flex-col gap-6 overflow-y-auto border-r border-line bg-surface p-4">
      {groups.map((g) => (
        <div key={g.title}>
          <p className="mb-2 px-3 text-step--1 font-semibold text-muted">{g.title}</p>
          <ul className="flex flex-col gap-0.5">
            {g.items.map((it) => {
              const current = it.href === activeHref;
              return (
                <li key={it.href}>
                  <a href={it.href} aria-current={current ? 'page' : undefined} className={cx('flex items-center gap-3 rounded-control px-3 py-2 transition-colors duration-[var(--dur-fast)]', current ? 'bg-raised font-semibold text-ink' : 'text-muted hover:bg-raised hover:text-ink')}>
                    {it.icon}{it.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/* ---------- Table: real <table>, caption for screen readers, scrolls sideways inside its own box ---------- */
export interface Column<Row> { key: string; header: string; render: (row: Row) => ReactNode; align?: 'left' | 'right' }

export function DataTable<Row>({ caption, columns, rows, rowKey, empty }: { caption: string; columns: ReadonlyArray<Column<Row>>; rows: readonly Row[]; rowKey: (row: Row) => string; empty?: ReactNode }) {
  if (rows.length === 0 && empty) return <>{empty}</>;
  return (
    <div className="overflow-x-auto rounded-panel border border-line">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-raised">
          <tr>{columns.map((c) => <th key={c.key} scope="col" className={cx('px-4 py-3 text-step--1 font-semibold', c.align === 'right' && 'text-right')}>{c.header}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} className="border-t border-line">
              {columns.map((c) => <td key={c.key} className={cx('px-4 py-3 align-top', c.align === 'right' && 'text-right')}>{c.render(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
