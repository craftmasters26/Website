'use client';
import { cloneElement, createContext, isValidElement, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '@/lib/cx';
import { filterCommands, type Command } from '@/lib/uiLogic';
export { filterCommands, type Command } from '@/lib/uiLogic';
import { Button } from './primitives';
import { CheckIcon, AlertIcon, CrossIcon, InfoIcon, SearchIcon } from './icons';

/* ---------- Tooltip: opens on hover and on keyboard focus, closes on Escape ---------- */
export function Tooltip({ content, children }: { content: string; children: ReactElement<Record<string, unknown>> }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const child = isValidElement(children)
    ? cloneElement(children, { 'aria-describedby': id })
    : children;
  return (
    <span className="relative inline-flex" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={(e) => { if (e.key === 'Escape') setOpen(false); }}>
      {child}
      <span id={id} role="tooltip" hidden={!open} className="pointer-events-none absolute bottom-full left-1/2 z-50 mb-2 w-max max-w-[16rem] -translate-x-1/2 rounded-control border border-line bg-raised px-3 py-2 text-step--1 shadow-overlay">{content}</span>
    </span>
  );
}

/* ---------- Dialog plumbing shared by Modal and Drawer: focus trap, Escape, scroll lock, focus return ---------- */
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

function useDialog(open: boolean, onClose: () => void) {
  // A callback ref: the dialog is rendered through a Portal that mounts one render after `open` turns true, so the element is not
  // there yet when this effect first runs. Waiting for it is what lets focus move in and the Tab trap work.
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  useEffect(() => {
    if (!open || !node) return;
    const previous = document.activeElement as HTMLElement | null;
    const first = node.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? node).focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); return; }
      if (e.key !== 'Tab' || !node) return;
      const items = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) { e.preventDefault(); return; }
      const firstItem = items[0] as HTMLElement;
      const lastItem = items[items.length - 1] as HTMLElement;
      if (e.shiftKey && document.activeElement === firstItem) { e.preventDefault(); lastItem.focus(); }
      else if (!e.shiftKey && document.activeElement === lastItem) { e.preventDefault(); firstItem.focus(); }
    }
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('keydown', onKey, true); document.body.style.overflow = overflow; previous?.focus(); };
  }, [open, node]);
  return setNode;
}

interface DialogProps { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; closeLabel?: string }

function Portal({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(children, document.body) : null;
}

export function Modal({ open, onClose, title, children, footer, closeLabel = 'Close' }: DialogProps) {
  const ref = useDialog(open, onClose);
  const titleId = useId();
  if (!open) return null;
  return (
    <Portal>
      <div className="fixed inset-0 z-50 grid place-items-center p-4">
        <div aria-hidden className="absolute inset-0 bg-bg/80 backdrop-blur-sm" onClick={onClose} />
        <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className="pop-in relative w-full max-w-lg rounded-sheet border border-line bg-surface p-6 shadow-overlay">
          <h2 id={titleId} className="mb-3 text-step-2">{title}</h2>
          <div className="text-muted">{children}</div>
          <div className="mt-6 flex justify-end gap-3">{footer ?? <Button variant="secondary" onClick={onClose}>{closeLabel}</Button>}</div>
        </div>
      </div>
    </Portal>
  );
}

interface DrawerProps extends DialogProps {
  /** Which edge the panel slides from. The default (right) is the original behavior; the dashboard menu uses left. */
  side?: 'left' | 'right';
}

export function Drawer({ open, onClose, title, children, footer, closeLabel = 'Close', side = 'right' }: DrawerProps) {
  const ref = useDialog(open, onClose);
  const titleId = useId();
  if (!open) return null;
  const left = side === 'left';
  return (
    <Portal>
      <div className="fixed inset-0 z-50">
        <div aria-hidden className="fade-in absolute inset-0 bg-bg/70 backdrop-blur-[2px]" onClick={onClose} />
        <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
          className={cx('absolute inset-y-0 flex w-full flex-col overscroll-contain bg-surface shadow-overlay',
            left ? 'slide-in-left left-0 max-w-[min(20rem,88vw)] border-r border-line pl-[env(safe-area-inset-left)]' : 'slide-in-right right-0 max-w-md border-l border-line pr-[env(safe-area-inset-right)]')}>
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
            <h2 id={titleId} className="text-step-1">{title}</h2>
            <button type="button" onClick={onClose} aria-label={closeLabel} title={closeLabel} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-muted transition-colors hover:bg-raised hover:text-ink"><CrossIcon /></button>
          </div>
          <div className="quiet-scroll min-h-0 flex-1 overflow-y-auto">{children}</div>
          {footer ? <div className="flex justify-end gap-3 border-t border-line p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div> : null}
        </div>
      </div>
    </Portal>
  );
}

/* ---------- Toasts: an action keeps one name through the flow ("Saved" after "Save") ---------- */
export type ToastTone = 'info' | 'success' | 'error';
export interface ToastInput { title: string; body?: string; tone?: ToastTone }
interface ToastItem extends ToastInput { id: number }
interface ToastApi { push: (toast: ToastInput) => void }
const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>.');
  return ctx;
}

export function ToastProvider({ children, dismissLabel = 'Dismiss', placement = 'bottom' }: { children: ReactNode; dismissLabel?: string; /** `top` keeps notices clear of a bar pinned to the bottom of the screen (the dashboard's save bar). */ placement?: 'top' | 'bottom' }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const next = useRef(1);
  const dismiss = useCallback((id: number) => setItems((all) => all.filter((t) => t.id !== id)), []);
  const push = useCallback((toast: ToastInput) => {
    const id = next.current++;
    setItems((all) => [...all.slice(-3), { ...toast, id }]);
    // Errors stay until dismissed so the reason can be read; other toasts leave on their own.
    if (toast.tone !== 'error') window.setTimeout(() => dismiss(id), 5000);
  }, [dismiss]);
  const api = useMemo(() => ({ push }), [push]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className={cx('pointer-events-none fixed right-[max(1rem,env(safe-area-inset-right))] z-[60] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2', placement === 'top' ? 'top-[calc(env(safe-area-inset-top)+4rem)]' : 'bottom-[max(1rem,env(safe-area-inset-bottom))]')} role="region" aria-label="Notifications">
        {items.map((t) => (
          <div key={t.id} role={t.tone === 'error' ? 'alert' : 'status'} className="pop-in pointer-events-auto flex items-start gap-3 rounded-panel border border-line bg-raised p-4 shadow-overlay">
            <span className={cx('mt-0.5', t.tone === 'success' && 'text-ok', t.tone === 'error' && 'text-danger', (!t.tone || t.tone === 'info') && 'text-info')}>
              {t.tone === 'success' ? <CheckIcon /> : t.tone === 'error' ? <AlertIcon /> : <InfoIcon />}
            </span>
            <div className="min-w-0 flex-1"><p className="font-semibold">{t.title}</p>{t.body ? <p className="text-step--1 text-muted">{t.body}</p> : null}</div>
            <button type="button" onClick={() => dismiss(t.id)} className="-my-1 -mr-1 shrink-0 rounded-control px-2 py-1.5 text-step--1 text-muted transition-colors hover:bg-surface hover:text-ink">{dismissLabel}</button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/* ---------- Command palette: Ctrl/Cmd+K, type to filter, arrows to move, Enter to run ---------- */


export function CommandPalette({ commands, open, onClose, placeholder = 'Search', emptyLabel = 'Nothing matches.' }: { commands: readonly Command[]; open: boolean; onClose: () => void; placeholder?: string; emptyLabel?: string }) {
  const ref = useDialog(open, onClose);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const listId = useId();
  const results = useMemo(() => filterCommands(commands, query), [commands, query]);
  useEffect(() => { if (open) { setQuery(''); setIndex(0); } }, [open]);
  if (!open) return null;
  const active = results[index];
  return (
    <Portal>
      <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[10vh] sm:pt-[15vh]">
        <div aria-hidden className="absolute inset-0 bg-bg/80 backdrop-blur-sm" onClick={onClose} />
        <div ref={ref} role="dialog" aria-modal="true" aria-label={placeholder} tabIndex={-1} className="pop-in relative w-full max-w-xl overflow-hidden rounded-sheet border border-line bg-surface shadow-overlay">
          <div className="flex items-center gap-3 border-b border-line px-4">
            <SearchIcon className="text-muted" />
            <input autoFocus role="combobox" aria-expanded="true" aria-controls={listId} aria-activedescendant={active ? `${listId}-${active.id}` : undefined} value={query} placeholder={placeholder} aria-label={placeholder}
              onChange={(e) => { setQuery(e.target.value); setIndex(0); }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => Math.min(i + 1, results.length - 1)); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
                else if (e.key === 'Enter' && active) { e.preventDefault(); onClose(); active.run(); }
              }}
              className="h-14 flex-1 bg-transparent text-step-1 placeholder:text-muted focus:outline-none" />
          </div>
          <ul id={listId} role="listbox" className="max-h-80 overflow-y-auto p-2">
            {results.length === 0 ? <li className="px-3 py-6 text-center text-muted">{emptyLabel}</li> : results.map((c, i) => (
              <li key={c.id} id={`${listId}-${c.id}`} role="option" aria-selected={i === index} onMouseEnter={() => setIndex(i)} onClick={() => { onClose(); c.run(); }}
                className={cx('flex cursor-pointer items-center justify-between rounded-control px-3 py-2.5', i === index && 'bg-raised')}>
                <span>{c.label}</span>{c.hint ? <span className="text-step--1 text-muted">{c.hint}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Portal>
  );
}
