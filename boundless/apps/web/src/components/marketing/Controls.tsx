'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { LOCALES, LOCALE_NAMES, type Locale } from '@/lib/i18n/config';
import { cx } from '@/lib/cx';
import { BASE_PATH } from '@/lib/basePath';
import { MenuIcon, MoonIcon, SunIcon, GlobeIcon } from '@/components/ui/icons';

/** Swaps the language segment in the current path. Plain links, so it works without scripts and search engines can follow them. */
export function LangSwitcher({ locale, label }: { locale: Locale; label: string }) {
  const pathname = usePathname() ?? `/${locale}`;
  const rest = pathname.split('/').slice(2).join('/');
  return (
    <nav aria-label={label} className="flex items-center gap-1">
      <GlobeIcon className="text-muted" />
      <ul className="flex">
        {LOCALES.map((l) => (
          <li key={l}>
            <a href={`${BASE_PATH}/${l}${rest ? `/${rest}` : ''}`} hrefLang={l} lang={l} aria-current={l === locale ? 'true' : undefined} title={LOCALE_NAMES[l]}
              className={cx('rounded-control px-2 py-1.5 text-step--1 font-semibold uppercase', l === locale ? 'bg-raised text-ink' : 'text-muted hover:text-ink')}>{l}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function ThemeToggle({ labelLight, labelDark }: { labelLight: string; labelDark: string }) {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'); }, []);
  function flip() {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('bp-theme', next); } catch { /* private mode: the choice just lasts for this visit */ }
    setTheme(next);
  }
  return (
    <button type="button" onClick={flip} aria-label={theme === 'dark' ? labelLight : labelDark} className="inline-flex h-10 w-10 items-center justify-center rounded-control text-muted hover:bg-raised hover:text-ink">
      {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}

export interface NavLink { href: string; label: string }

export function MobileNav({ links, menuLabel, closeLabel, navLabel, children }: { links: NavLink[]; menuLabel: string; closeLabel: string; navLabel: string; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  return (
    <div className="xl:hidden">
      <button type="button" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((o) => !o)} className="inline-flex h-10 items-center gap-2 rounded-control px-3 font-semibold hover:bg-raised">
        <MenuIcon /><span className="max-sm:sr-only">{open ? closeLabel : menuLabel}</span>
      </button>
      {open ? (
        <nav id="mobile-nav" aria-label={navLabel} className="absolute inset-x-0 top-full z-40 border-b border-line bg-bg px-5 pb-5 pt-2">
          <ul className="flex flex-col">
            {links.map((l) => (<li key={l.href}><a href={l.href} className="block border-b border-line py-3 text-step-1 font-semibold">{l.label}</a></li>))}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-3">{children}</div>
        </nav>
      ) : null}
    </div>
  );
}
