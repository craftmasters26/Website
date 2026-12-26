import { useEffect } from "react";
import { createRootRoute, HeadContent, Outlet, Scripts, useRouterState } from "@tanstack/react-router";
import { AuthProvider } from "@/lib/auth/provider";
import { SiteHeader, SiteFooter } from "@/components/site-header";
import { BoundlessHeader, BoundlessFooter } from "@/components/boundless/boundless-chrome";
import { DocumentTitle } from "@/components/document-title";
import { NotFound } from "@/components/not-found";
import { COMPANY_PATHS, SkipLink } from "@/components/bp-layout";
import AdBanner from "@/components/AdBanner";
import { useCatalogAutoSync } from "@/lib/catalog-live";
import { installErrorReporter } from "@/lib/error-reporter";
import { AuthErrorBanner } from "@/components/auth-error-banner";
import { installImageFallback } from "@/lib/img-fallback";
import { installClickTracking } from "@/lib/track";
import appCss from "../styles.css?url";
import { SITE_URL } from "@/lib/site";

const OG_DESCRIPTION =
  "Boundless Productions is an independent studio making games and Discord bots. Home of BleachDex and Boundless Bot, with Scattered Stars in development.";

// Runs before first paint so there is no flash of the wrong theme.
const THEME_INIT = `try{var t=localStorage.getItem("bp-theme");if(t!=="light"&&t!=="dark"){t=/^\\/boundless(\\/|$)/.test(location.pathname)?"dark":"light"}document.documentElement.dataset.theme=t}catch(e){}`;

// Optional privacy-friendly analytics (Umami). Nothing loads unless both build-time vars are set.
const UMAMI_SRC = (import.meta.env.VITE_UMAMI_SRC as string | undefined)?.trim();
const UMAMI_ID = (import.meta.env.VITE_UMAMI_ID as string | undefined)?.trim();

/** Ads never appear on account, payment, legal or admin pages. */
const NO_AD = /^\/(bleachdex\/(admin|checkout|premium|owned|privacy|terms|contact)|boundless)(\/|$)/;

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Boundless Productions — Games & Discord Bots" },
      { name: "theme-color", content: "#ffffff" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Boundless Productions" },
      { property: "og:title", content: "Boundless Productions" },
      { property: "og:description", content: OG_DESCRIPTION },
      { property: "og:url", content: SITE_URL },
      { property: "og:image", content: `${SITE_URL}/og.jpg?v=2` },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "google-adsense-account", content: "ca-pub-4630325130876570" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Boundless Productions" },
      { name: "twitter:description", content: OG_DESCRIPTION },
      { name: "twitter:image", content: `${SITE_URL}/og.jpg?v=2` },
      {
        name: "description",
        content:
          "Boundless Productions is an independent studio making games and Discord bots — including BleachDex, where souls spawn in your server.",
      },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32.png" },
      { rel: "icon", type: "image/png", sizes: "128x128", href: "/favicon.png" },
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Fraunces:wght@600;700&family=Manrope:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap",
      },
    ],
    // AdSense loader, in <head> on every page so Google can verify the site.
    scripts: [
      {
        src: "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4630325130876570",
        async: true,
        crossOrigin: "anonymous",
      },
    ],
  }),
  scripts: () => [
    { children: THEME_INIT },
    ...(UMAMI_SRC && UMAMI_ID ? [{ src: UMAMI_SRC, defer: true, "data-website-id": UMAMI_ID }] : []),
  ],
  notFoundComponent: NotFound,
  component: RootDocument,
});

function RootDocument() {
  useCatalogAutoSync();
  useEffect(() => {
    installImageFallback();
    installErrorReporter();
    installClickTracking();
  }, []);
  // The company pages (/, /about, /projects, /contact-us) have its own header/footer and no ad slot;
  // every other route keeps the BleachDex chrome.
  const isCompanyHome = useRouterState({
    select: (s) => COMPANY_PATHS.includes(s.location.pathname.replace(/\/+$/, "") || "/"),
  });
  // /boundless/* is the Boundless bot's section: its own header and footer, never the BleachDex ones.
  const isBoundless = useRouterState({ select: (s) => /^\/boundless(\/|$)/.test(s.location.pathname) });
  // Client-side navigation: Boundless is dark unless the visitor has chosen a theme.
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem("bp-theme"); } catch { /* private mode */ }
    if (saved === "light" || saved === "dark") return;
    document.documentElement.dataset.theme = isBoundless ? "dark" : "light";
    window.dispatchEvent(new Event("bp-theme"));
  }, [isBoundless]);
  const showAd = useRouterState({ select: (s) => !NO_AD.test(s.location.pathname) });
  return (
    <html lang="en" data-theme="light" className="antialiased" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <SkipLink />
        <AuthProvider>
          <DocumentTitle />
          {isCompanyHome ? (
            <Outlet />
          ) : (
            <div className="site-bg">
              <div className="relative z-10 flex min-h-screen flex-col">
                {isBoundless ? <BoundlessHeader /> : <SiteHeader />}
                <AuthErrorBanner />
                <div id="content" tabIndex={-1} className="flex-1 outline-none">
                  <Outlet />
                </div>
                {showAd ? (
                  <div className="mx-auto w-full max-w-6xl px-4 py-6">
                    <AdBanner />
                  </div>
                ) : null}
                {isBoundless ? <BoundlessFooter /> : <SiteFooter />}
              </div>
            </div>
          )}
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  );
}
