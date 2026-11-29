'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Sidebar, type SidebarGroup } from '@/components/ui/nav';
import { CommandPalette, Drawer, ToastProvider } from '@/components/ui/overlay';
import { Button } from '@/components/ui/primitives';

export interface ShellLabels { nav: string; search: string; searchEmpty: string; menu: string; close: string; dismiss: string; back: string }
export interface ShellHit { href: string; label: string; section: string }

/** Sidebar, search (Ctrl+K), phone drawer and the toast area for every dashboard page. */
export function DashboardShell({ groups, hits, labels, backHref, children }: { groups: SidebarGroup[]; hits: ShellHit[]; labels: ShellLabels; backHref: string; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [palette, setPalette] = useState(false);
  const [menu, setMenu] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { setMenu(false); }, [pathname]);
  const commands = hits.map((h) => ({ id: h.href, label: h.label, hint: h.section, run: () => { setPalette(false); router.push(h.href); } }));
  const sidebar = <Sidebar groups={groups} activeHref={pathname} label={labels.nav} />;
  return (
    <ToastProvider dismissLabel={labels.dismiss}>
      <div className="mx-auto flex w-full max-w-[90rem]">
        <aside className="sticky top-0 hidden h-screen shrink-0 lg:block">{sidebar}</aside>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3 border-b border-line px-4 py-3">
            <Button variant="secondary" className="lg:hidden" onClick={() => setMenu(true)} aria-label={labels.menu}>{labels.menu}</Button>
            <button type="button" onClick={() => setPalette(true)} className="flex min-h-[2.75rem] flex-1 items-center justify-between rounded-control border border-line px-3 text-left text-muted">
              <span>{labels.search}</span><kbd className="font-mono text-step--1">Ctrl K</kbd>
            </button>
            <a href={backHref} className="shrink-0 text-step--1 text-muted underline">{labels.back}</a>
          </div>
          <main className="px-4 pb-28 pt-6 sm:px-8">{children}</main>
        </div>
      </div>
      <Drawer open={menu} onClose={() => setMenu(false)} title={labels.menu} closeLabel={labels.close}>{sidebar}</Drawer>
      <CommandPalette commands={commands} open={palette} onClose={() => setPalette(false)} placeholder={labels.search} emptyLabel={labels.searchEmpty} />
    </ToastProvider>
  );
}
