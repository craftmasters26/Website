import type { Dict } from '@/lib/i18n';
import type { Locale } from '@/lib/i18n/config';
import { BOT_NAME, addToDiscordUrl, pagePath } from '@/lib/site';
import { buttonClass } from '@/lib/buttonClass';
import { Logo } from './Logo';
import { LangSwitcher, MobileNav, ThemeToggle } from './Controls';

export function Header({ t, locale }: { t: Dict; locale: Locale }) {
  const links = [
    { href: pagePath(locale, 'dashboard'), label: t.nav.dashboard },
    { href: pagePath(locale, 'features'), label: t.nav.features },
    { href: pagePath(locale, 'guide'), label: t.nav.guide },
    { href: pagePath(locale, 'commands'), label: t.nav.commands },
    { href: pagePath(locale, 'docs'), label: t.nav.docs },
    { href: pagePath(locale, 'security'), label: t.nav.security },
    { href: pagePath(locale, 'status'), label: t.nav.status },
    { href: pagePath(locale, 'support'), label: t.nav.support },
  ];
  const add = addToDiscordUrl();
  const tools = <LangSwitcher locale={locale} label={t.nav.language} />;
  const theme = <ThemeToggle labelLight={t.nav.themeLight} labelDark={t.nav.themeDark} />;
  return (
    <header className="relative z-30 border-b border-line">
      <div className="mx-auto flex h-16 max-w-[90rem] items-center justify-between gap-4 px-5">
        <a href={pagePath(locale)} aria-label={`${BOT_NAME}: ${t.nav.home}`}><Logo name={BOT_NAME} /></a>
        <nav aria-label={t.nav.primary} className="hidden xl:block">
          <ul className="flex items-center gap-1">
            {links.map((l) => (<li key={l.href}><a href={l.href} className="whitespace-nowrap rounded-control px-2 py-2 text-muted transition-colors hover:text-ink">{l.label}</a></li>))}
          </ul>
        </nav>
        <div className="flex items-center gap-2">
          {theme}
          <div className="hidden items-center gap-2 xl:flex">
            {tools}
            <a href={add} className={buttonClass('primary', 'sm', 'whitespace-nowrap')}>{t.nav.addToDiscord}</a>
          </div>
          <MobileNav links={links} menuLabel={t.nav.menu} closeLabel={t.nav.closeMenu} navLabel={t.nav.primary}>
          {tools}
          <a href={add} className={buttonClass('primary', 'md')}>{t.nav.addToDiscord}</a>
          </MobileNav>
        </div>
      </div>
    </header>
  );
}
