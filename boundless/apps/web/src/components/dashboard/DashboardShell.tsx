'use client';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ArrowLeft, Menu, Search } from 'lucide-react';
import { LogoMark } from '@/components/marketing/Logo';
import { Sidebar, type SidebarGroup } from '@/components/ui/nav';
import { CommandPalette, Drawer, ToastProvider } from '@/components/ui/overlay';
import { Kbd } from '@/components/ui/primitives';
import { withBase } from '@/lib/basePath';
import type { NavGroup } from '@/lib/dashboard/nav';
import { ModuleIcon } from './module-icons';
import { SAVE_SLOT_ID } from './save-slot';

export interface ShellLabels { nav: string; search: string; searchEmpty: string; menu: string; close: string; dismiss: string; back: string; skip: string }
export interface ShellHit { href: string; label: string; section: string }
export interface ShellGuild { name: string; iconUrl: string | null }

/** Widths live in one place: the sidebar, and the save bar that must stay clear of it. */
const SIDEBAR = 'lg:w-60 xl:w-64';
const SLOT_OFFSET = 'lg:left-60 xl:left-64';

function ServerBadge({ guild }: { guild: ShellGuild }) {
  const initial = Array.from(guild.name.trim())[0]?.toUpperCase() ?? '?';
  return guild.iconUrl
    // eslint-disable-next-line @next/next/no-img-element -- a tiny Discord CDN icon (allowed by the CSP); next/image is not configured for remote hosts
    ? <img src={guild.iconUrl} alt="" width={32} height={32} loading="lazy" className="h-8 w-8 shrink-0 rounded-control bg-raised object-cover" />
    : <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-control bg-raised text-step--1 font-bold text-muted">{initial}</span>;
}

/** Sidebar, top bar with search (Ctrl+K), phone drawer and the toast and save areas for every dashboard page. */
export function DashboardShell({ groups, hits, labels, backHref, brandName, guild, children }: { groups: NavGroup[]; hits: ShellHit[]; labels: ShellLabels; backHref: string; brandName: string; guild: ShellGuild | null; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [palette, setPalette] = useState(false);
  const [menu, setMenu] = useState(false);
  // usePathname() leaves out the base path (/boundless) that every href carries, so put it back before comparing.
  const active = withBase(pathname).replace(/\/+$/, '');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(true); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { setMenu(false); }, [pathname]);
  const commands = useMemo(() => hits.map((h) => ({ id: h.href, label: h.label, hint: h.section, run: () => { setPalette(false); router.push(h.href); } })), [hits, router]);
  const sidebarGroups = useMemo<SidebarGroup[]>(() => groups.map((g, i) => ({
    title: g.title,
    // The overview and the closing tools group stay open; the module sections can fold.
    collapsible: i > 0 && i < groups.length - 1,
    items: g.items.map((it) => ({ href: it.href, label: it.label, icon: <ModuleIcon id={it.icon} /> })),
  })), [groups]);
  const home = groups[0]?.items[0]?.href ?? backHref;

  const header = (
    <div className="shrink-0 border-b border-line px-4 pb-4 pt-4">
      <a href={home} className="flex items-center gap-2.5 rounded-control font-display text-step-0 font-bold tracking-tight"><LogoMark size={26} /><span className="min-w-0 truncate">{brandName}</span></a>
      {guild ? (
        <div className="mt-4 flex items-center gap-3 rounded-control border border-line bg-raised/40 p-2.5">
          <ServerBadge guild={guild} />
          <div className="min-w-0">
            <p className="truncate text-step--1 font-semibold leading-tight">{guild.name}</p>
            <a href={backHref} className="inline-flex items-center gap-1 text-step--1 text-muted transition-colors hover:text-ink"><ArrowLeft aria-hidden size={12} />{labels.back}</a>
          </div>
        </div>
      ) : null}
    </div>
  );

  return (
    <ToastProvider dismissLabel={labels.dismiss} placement="top">
      <a href="#dashboard-main" className="skip-link">{labels.skip}</a>
      <div className="flex w-full">
        {/* The aside stretches the full height of the page; the navigation inside it sticks to the screen. */}
        <aside className={`hidden shrink-0 border-r border-line bg-surface lg:block ${SIDEBAR}`}>
          <div className="sticky top-0 h-dvh"><Sidebar groups={sidebarGroups} activeHref={active} label={labels.nav} header={header} className="w-full" /></div>
        </aside>
        <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
          <div className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-bg/85 px-3 backdrop-blur supports-[backdrop-filter]:bg-bg/70 sm:px-4 lg:px-6">
            <button type="button" onClick={() => setMenu(true)} aria-label={labels.nav} title={labels.nav} aria-haspopup="dialog" aria-expanded={menu}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-ink transition-colors hover:bg-raised lg:hidden"><Menu aria-hidden size={20} /></button>
            <a href={backHref} aria-label={labels.back} title={labels.back}
              className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-control px-2.5 text-step--1 text-muted transition-colors hover:bg-raised hover:text-ink sm:px-3"><ArrowLeft aria-hidden size={18} /><span className="hidden sm:inline">{labels.back}</span></a>
            {guild ? <p className="hidden min-w-0 items-center gap-2 truncate border-l border-line pl-3 text-step--1 font-semibold sm:flex"><span className="truncate">{guild.name}</span></p> : null}
            <div className="min-w-0 flex-1" />
            <button type="button" onClick={() => setPalette(true)} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" title={labels.search}
              className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-3 rounded-control border border-transparent px-2.5 text-muted transition-colors hover:bg-raised hover:text-ink md:w-64 md:justify-between md:border-edge md:bg-surface md:px-3 lg:w-72">
              <span className="flex min-w-0 items-center gap-2"><Search aria-hidden size={18} className="shrink-0" /><span className="truncate text-step--1 max-md:sr-only">{labels.search}</span></span>
              <span aria-hidden className="hidden shrink-0 md:inline-flex"><Kbd>Ctrl K</Kbd></span>
            </button>
          </div>
          <main id="dashboard-main" tabIndex={-1} className="mx-auto w-full max-w-[68rem] flex-1 px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-6 focus:outline-none sm:px-6 lg:px-8 lg:pt-8">{children}</main>
        </div>
      </div>
      <div id={SAVE_SLOT_ID} className={`pointer-events-none fixed inset-x-0 bottom-0 z-40 flex flex-col items-center gap-2 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] ${SLOT_OFFSET}`} />
      <Drawer open={menu} onClose={() => setMenu(false)} title={labels.nav} closeLabel={labels.close} side="left">
        <Sidebar groups={sidebarGroups} activeHref={active} label={labels.nav} header={header} onNavigate={() => setMenu(false)} className="w-full" />
      </Drawer>
      <CommandPalette commands={commands} open={palette} onClose={() => setPalette(false)} placeholder={labels.search} emptyLabel={labels.searchEmpty} />
    </ToastProvider>
  );
}
