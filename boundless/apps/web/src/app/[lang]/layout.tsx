import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { RootShell } from '@/components/RootShell';
import { Footer } from '@/components/marketing/Footer';
import { Header } from '@/components/marketing/Header';
import { BASE_PATH } from '@/lib/basePath';
import { getDict } from '@/lib/i18n';
import { localeFrom } from '@/lib/page';
import { SITE_URL } from '@/lib/site';

export const metadata: Metadata = { metadataBase: new URL(SITE_URL), icons: { icon: `${BASE_PATH}/favicon.svg` } };

/** The frame of every page: language, header, content, footer. */
export default async function LangLayout({ children, params }: { children: ReactNode; params: Promise<{ lang: string }> }) {
  const locale = await localeFrom(params);
  const t = getDict(locale);
  return (
    <RootShell lang={locale}>
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-surface focus:px-4 focus:py-2">{t.nav.skip}</a>
      <Header t={t} locale={locale} />
      <div id="content">{children}</div>
      <Footer t={t} locale={locale} />
    </RootShell>
  );
}
