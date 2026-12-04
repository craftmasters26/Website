import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Menu, X } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { SITE_URL, boundlessInviteUrl } from "@/lib/site";
import { en } from "@/lib/boundless/copy";

const LINKS = [
  { to: "/boundless", label: "Home" },
  { to: "/boundless/features", label: "Features" },
  { to: "/boundless/guide", label: "Guide" },
  { to: "/boundless/commands", label: "Commands" },
  { to: "/boundless/changelog", label: "Changelog" },
  { to: "/boundless/status", label: "Status" },
  { to: "/boundless/support", label: "Support" },
] as const;

/** The dashboard is the separate Next.js app (boundless/ folder): a plain link, not a router Link. */
const DASHBOARD = "/boundless/en/dashboard";

/** Header for every /boundless page (BleachDex has its own in site-header.tsx). */
export function BoundlessHeader() {
  const [open, setOpen] = useState(false);
  const cls = "rounded-md px-3 py-2 text-[13.5px] text-bone-dim hover:text-bone";
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-void/85 backdrop-blur">
      <div className="wrap flex h-16 items-center justify-between gap-4">
        <Link to="/boundless" className="font-display text-lg font-bold text-bone">Boundless</Link>
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Boundless">
          {LINKS.map((l) => (
            <Link key={l.to} to={l.to} className={cls} activeOptions={{ exact: l.to === "/boundless" }} activeProps={{ className: `${cls} !text-bone` }}>{l.label}</Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <a href={DASHBOARD} className="btn hidden sm:inline-flex">{en.nav.dashboard}</a>
          <a href={boundlessInviteUrl()} className="btn btn-fill hidden sm:inline-flex" target="_blank" rel="noreferrer">{en.nav.addToDiscord}</a>
          <button type="button" className="lg:hidden" aria-label={open ? en.nav.closeMenu : en.nav.menu} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
      {open ? (
        <nav className="wrap flex flex-col gap-1 border-t border-line py-3 lg:hidden" aria-label="Boundless mobile">
          {LINKS.map((l) => (<Link key={l.to} to={l.to} className={cls} onClick={() => setOpen(false)}>{l.label}</Link>))}
          <a href={DASHBOARD} className="btn mt-2">{en.nav.dashboard}</a>
          <a href={boundlessInviteUrl()} className="btn btn-fill mt-2" target="_blank" rel="noreferrer">{en.nav.addToDiscord}</a>
        </nav>
      ) : null}
    </header>
  );
}

export function BoundlessFooter() {
  const link = "hover:text-azure-bright";
  return (
    <footer className="border-t border-line py-11">
      <div className="wrap flex flex-wrap items-start justify-between gap-6">
        <div className="max-w-sm">
          <div className="font-display font-bold text-bone">Boundless</div>
          <p className="mt-2 text-[13px] text-bone-faint">{en.footer.note} {en.footer.rights}</p>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-bone-dim">
          <Link to="/boundless/security" className={link}>{en.nav.security}</Link>
          <Link to="/boundless/reputation" className={link}>{en.footer.reputation}</Link>
          <Link to="/boundless/terms" className={link}>{en.footer.terms}</Link>
          <Link to="/boundless/privacy" className={link}>{en.footer.privacy}</Link>
          <Link to="/boundless/cookies" className={link}>{en.footer.cookies}</Link>
          <Link to="/boundless/legal-notice" className={link}>{en.footer.notice}</Link>
          <a href={SITE_URL} className={link}>Boundless Production</a>
        </div>
      </div>
    </footer>
  );
}
