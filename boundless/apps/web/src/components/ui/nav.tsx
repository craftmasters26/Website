'use client';
import { useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { cx } from '@/lib/cx';
import { nextTabIndex } from '@/lib/uiLogic';
import { ChevronDownIcon } from './icons';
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

/* ---------- Sidebar: grouped links, optional icons, collapsible groups, current page marked with aria-current ---------- */
export interface SidebarItem { href: string; label: string; icon?: ReactNode }
export interface SidebarGroup {
  title: string;
  items: readonly SidebarItem[];
  /** A collapsible group folds under its title. The group holding the current page always starts open. */
  collapsible?: boolean;
}

interface SidebarProps {
  groups: readonly SidebarGroup[];
  activeHref: string;
  label: string;
  /** Shown above the links (logo, server). */
  header?: ReactNode;
  /** Shown below the links, pinned. */
  footer?: ReactNode;
  /** Called when a link is chosen: the phone menu uses it to close itself, including when the link points at the current page. */
  onNavigate?: () => void;
  /** Replaces the default width and border, for example to fill a drawer. */
  className?: string;
}

function SidebarGroupView({ group, activeHref, onNavigate }: { group: SidebarGroup; activeHref: string; onNavigate?: () => void }) {
  const listId = useId();
  const hasCurrent = group.items.some((it) => it.href === activeHref);
  const [folded, setFolded] = useState<boolean | null>(null);
  const open = !group.collapsible || (folded === null ? hasCurrent : !folded);
  return (
    <div>
      {group.collapsible ? (
        <button type="button" aria-expanded={open} aria-controls={listId} onClick={() => setFolded(open)}
          className="flex min-h-[2.25rem] w-full items-center justify-between gap-2 rounded-control px-3 py-1.5 text-left text-step--1 font-semibold text-muted transition-colors duration-[var(--dur-fast)] hover:text-ink">
          <span className="min-w-0 truncate">{group.title}</span>
          <ChevronDownIcon width={16} height={16} className={cx('shrink-0 transition-transform duration-[var(--dur-base)] motion-reduce:transition-none', !open && '-rotate-90')} />
        </button>
      ) : (
        <p className="px-3 py-1.5 text-step--1 font-semibold text-muted">{group.title}</p>
      )}
      <div className={cx('grid transition-[grid-template-rows] duration-[var(--dur-base)] ease-out motion-reduce:transition-none', open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
        <ul id={listId} inert={!open} className="flex min-h-0 flex-col gap-0.5 overflow-hidden px-0.5 py-0.5">
          {group.items.map((it) => {
            const current = it.href === activeHref;
            return (
              <li key={it.href}>
                <a href={it.href} aria-current={current ? 'page' : undefined} onClick={onNavigate}
                  className={cx('group relative flex min-h-[2.5rem] items-center gap-3 rounded-control px-3 py-2 text-step--1 transition-colors duration-[var(--dur-fast)] max-lg:min-h-11',
                    current ? 'bg-accent/10 font-semibold text-ink' : 'text-muted hover:bg-raised hover:text-ink')}>
                  {current ? <span aria-hidden className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-accent" /> : null}
                  {it.icon ? <span aria-hidden className={cx('shrink-0 transition-colors duration-[var(--dur-fast)]', current ? 'text-accent' : 'text-muted group-hover:text-ink')}>{it.icon}</span> : null}
                  <span className="min-w-0 break-words leading-snug">{it.label}</span>
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

export function Sidebar({ groups, activeHref, label, header, footer, onNavigate, className }: SidebarProps) {
  return (
    <nav aria-label={label} className={cx('flex h-full min-h-0 flex-col bg-surface', className ?? 'w-64 border-r border-line')}>
      {header}
      <div className="quiet-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-3 py-4">
        {groups.map((g) => <SidebarGroupView key={g.title} group={g} activeHref={activeHref} {...(onNavigate ? { onNavigate } : {})} />)}
      </div>
      {footer}
    </nav>
  );
}

/* ---------- Table: a real <table> from 1280px up (it needs the room); below that every row becomes a labelled card, so nothing needs sideways scrolling ---------- */
export interface Column<Row> {
  key: string;
  header: string;
  render: (row: Row) => ReactNode;
  align?: 'left' | 'right';
  /** Identifiers and codes: monospace. In the table they stay on one line; on phones they may break anywhere so a long id never widens the page. */
  mono?: boolean;
  /** Keep the value on one line in the table (timestamps). */
  nowrap?: boolean;
}

export function DataTable<Row>({ caption, columns, rows, rowKey, empty }: { caption: string; columns: ReadonlyArray<Column<Row>>; rows: readonly Row[]; rowKey: (row: Row) => string; empty?: ReactNode }) {
  if (rows.length === 0 && empty) return <>{empty}</>;
  const cellClass = (c: Column<Row>) => cx(c.align === 'right' && 'text-right', c.mono && 'font-mono text-muted', (c.mono || c.nowrap) ? 'whitespace-nowrap' : 'min-w-[14rem]');
  return (
    <>
      <div role="region" aria-label={caption} tabIndex={0} className="quiet-scroll hidden overflow-x-auto rounded-panel border border-line bg-surface shadow-card xl:block">
        <table className="w-full border-collapse text-left text-step--1">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-raised/60">
            <tr>{columns.map((c) => <th key={c.key} scope="col" className={cx('whitespace-nowrap px-4 py-3 font-semibold text-muted', c.align === 'right' && 'text-right')}>{c.header}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={rowKey(r)} className="border-t border-line transition-colors duration-[var(--dur-fast)] hover:bg-raised/40">
                {columns.map((c) => <td key={c.key} className={cx('px-4 py-3 align-top', cellClass(c))}>{c.render(r)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul aria-label={caption} className="grid gap-3 md:grid-cols-2 xl:hidden">
        {rows.map((r) => (
          <li key={rowKey(r)} className="rounded-panel border border-line bg-surface p-4 shadow-card">
            <dl className="grid grid-cols-[minmax(4.5rem,6.5rem)_minmax(0,1fr)] gap-x-3 gap-y-2 text-step--1">
              {columns.map((c) => (
                <div key={c.key} className="contents">
                  <dt className="font-semibold text-muted">{c.header}</dt>
                  <dd className={cx('min-w-0 break-words', c.mono && 'break-all font-mono text-muted')}>{c.render(r)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
