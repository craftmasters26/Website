import type { Dict } from '@/lib/i18n';
import type { Locale } from '@/lib/i18n/config';
import { BASE_PATH } from '@/lib/basePath';
import { BOT_NAME, PRODUCTIONS_NAME, SITE_URL, pagePath } from '@/lib/site';
import { Logo } from './Logo';

const CONTACT: Record<string, string> = { en: 'Contact', fr: 'Contact', es: 'Contacto', de: 'Kontakt' };

export function Footer({ t, locale }: { t: Dict; locale: Locale }) {
  const groups = [
    { title: t.footer.product, links: [['features', t.nav.features], ['guide', t.nav.guide], ['commands', t.nav.commands], ['docs', t.nav.docs], ['changelog', t.nav.changelog], ['status', t.nav.status]] },
    { title: t.footer.help, links: [['support', t.nav.support], ['contact', CONTACT[locale] ?? 'Contact'], ['security', t.nav.security], ['appeal', t.footer.appeal], ['reputation', t.footer.reputation]] },
    { title: t.footer.legal, links: [['terms', t.footer.terms], ['privacy', t.footer.privacy], ['cookies', t.footer.cookies], ['legal-notice', t.footer.notice]] },
  ] as const;
  return (
    <footer className="mt-24 border-t border-line">
      <div className="mx-auto grid max-w-page gap-10 px-5 py-12 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div className="flex flex-col gap-3">
          <Logo name={BOT_NAME} />
          <p className="max-w-xs text-step--1 text-muted">{t.footer.rights}</p>
          <p className="max-w-xs text-step--1 text-muted">{t.footer.note}</p>
          <a href={SITE_URL} className="text-step--1 text-muted hover:text-ink">{PRODUCTIONS_NAME}</a>
        </div>
        {groups.map((g) => (
          <nav key={g.title} aria-label={g.title}>
            <p className="mb-3 font-semibold">{g.title}</p>
            <ul className="flex flex-col gap-2">
              {g.links.map(([slug, label]) => (<li key={slug}><a href={slug === 'contact' ? `${BASE_PATH}/contact` : pagePath(locale, slug)} className="text-muted hover:text-ink">{label}</a></li>))}
            </ul>
          </nav>
        ))}
      </div>
    </footer>
  );
}
