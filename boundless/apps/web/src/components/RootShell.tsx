import type { ReactNode } from 'react';
import { body, display } from '@/lib/fonts';
import '@/app/globals.css';

/** Runs before first paint so the saved theme (shared with the main website) is applied, dark by default, without a flash. */
const THEME_SCRIPT = "try{var t=localStorage.getItem('bp-theme')||localStorage.getItem('bnd_theme');if(t!=='light'&&t!=='dark'){t='dark'}document.documentElement.dataset.theme=t}catch(e){}";

export function RootShell({ lang, children }: { lang: string; children: ReactNode }) {
  return (
    <html lang={lang} data-theme="dark" suppressHydrationWarning className={`${display.variable} ${body.variable}`}>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body>{children}</body>
    </html>
  );
}
