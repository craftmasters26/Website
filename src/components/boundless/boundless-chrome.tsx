import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Menu, X } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { BotMark } from "@/components/boundless/bot-mark";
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

/** The Boundless Bot logo: sun-on-horizon mark plus the name. Never the company atom, never just "Boundless". */
function BotBrand() {
  return (
    <Link
      to="/boundless"
      className="flex shrink-0 items-center gap-2.5 text-bone no-underline"
      aria-label="Boundless Bot home"
    >
      <span className="flex size-9 items-center justify-center rounded-lg border border-line-bright bg-[#0b1020] text-white" aria-hidden="true">
        <BotMark size={26} />
      </span>
      <span className="font-serif text-[18px] font-bold leading-none sm:text-[20px]">Boundless Bot</span>
    </Link>
  );
}

/** Header for every /boundless page (BleachDex has its own in site-header.tsx). */
export function BoundlessHeader() {
  const [open, setOpen] = useState(false);
  const cls = "whitespace-nowrap rounded-md px-3 py-2 text-[13.5px] text-bone-dim hover:text-bone";

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-void/85 backdrop-blur">
      <div className="wrap flex h-16 items-center justify-between gap-3">
        <BotBrand />
        <nav className="hidden items-center gap-0.5 xl:flex" aria-label="Boundless Bot">
          {LINKS.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className={cls}
              activeOptions={{ exact: l.to === "/boundless" }}
              activeProps={{ className: `${cls} !text-bone` }}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />
          {/* .btn is unlayered CSS, so Tailwind's plain `hidden` loses to it: the ! forces the utility to win. */}
          <a href={DASHBOARD} className="btn btn-outline !hidden !px-4 !py-2 md:!inline-flex">
            {en.nav.dashboard}
          </a>
          <a
            href={boundlessInviteUrl()}
            className="btn btn-fill !hidden !px-4 !py-2 md:!inline-flex"
            target="_blank"
            rel="noreferrer"
          >
            {en.nav.addToDiscord}
          </a>
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-lg border border-line-bright text-bone xl:hidden"
            aria-label={open ? en.nav.closeMenu : en.nav.menu}
            aria-expanded={open}
            aria-controls="bb-mobile-nav"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
          </button>
        </div>
      </div>
      {open ? (
        <nav
          id="bb-mobile-nav"
          className="max-h-[calc(100dvh-4rem)] overflow-y-auto border-t border-line bg-void px-5 py-4 xl:hidden"
          aria-label="Boundless Bot mobile"
        >
          <div className="mx-auto flex max-w-xl flex-col gap-1">
            {LINKS.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                className="rounded-lg px-3 py-3 text-[15px] text-bone-dim hover:bg-void-raised hover:text-bone"
                activeOptions={{ exact: l.to === "/boundless" }}
                activeProps={{ className: "rounded-lg bg-void-raised px-3 py-3 text-[15px] text-bone" }}
                onClick={() => setOpen(false)}
              >
                {l.label}
              </Link>
            ))}
            <a href={DASHBOARD} className="btn btn-outline mt-3 w-full">
              {en.nav.dashboard}
            </a>
            <a
              href={boundlessInviteUrl()}
              className="btn btn-fill mt-2 w-full"
              target="_blank"
              rel="noreferrer"
            >
              {en.nav.addToDiscord}
            </a>
          </div>
        </nav>
      ) : null}
    </header>
  );
}

export function BoundlessFooter() {
  const link = "hover:text-azure-bright";
  return (
    <footer className="border-t border-line py-11">
      <div className="wrap flex flex-wrap items-start justify-between gap-8">
        <div className="max-w-sm">
          <div className="flex items-center gap-2.5 font-serif text-[18px] font-bold text-bone">
            <span className="flex size-8 items-center justify-center rounded-lg border border-line-bright bg-[#0b1020] text-white" aria-hidden="true">
              <BotMark size={22} />
            </span>
            Boundless Bot
          </div>
          <p className="mt-3 text-[13px] text-bone-faint">
            {en.footer.note} {en.footer.rights}
          </p>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-bone-dim">
          <Link to="/boundless/contact" className={link}>Contact</Link>
          <Link to="/boundless/appeal" className={link}>Appeal</Link>
          <Link to="/boundless/security" className={link}>{en.nav.security}</Link>
          <Link to="/boundless/reputation" className={link}>{en.footer.reputation}</Link>
          <Link to="/boundless/terms" className={link}>{en.footer.terms}</Link>
          <Link to="/boundless/privacy" className={link}>{en.footer.privacy}</Link>
          <Link to="/boundless/cookies" className={link}>{en.footer.cookies}</Link>
          <Link to="/boundless/legal-notice" className={link}>{en.footer.notice}</Link>
          <a href={SITE_URL} className={link}>Boundless Productions</a>
        </div>
      </div>
    </footer>
  );
}
