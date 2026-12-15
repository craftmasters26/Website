import { useState, type ReactNode } from "react";
import { Link, useParams } from "@tanstack/react-router";

const item = "flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-ink-muted hover:bg-surface-raised hover:text-ink";
const active = { className: "bg-surface-raised !text-accent" };

/** Sections of one server. They open the existing dashboard until each is ported. */
export const SECTIONS = [
  ["", "Overview", "Status and modules at a glance."],
  ["/sanctions", "Moderation", "Cases and sanctions."],
  ["/logs", "Logs", "What happened and when."],
  ["/settings", "Settings", "Configure Boundless."],
  ["/staff", "Staff", "Staff access."],
  ["/leaderboard", "Leaderboard", "Member engagement."],
] as const;

export function BoundlessDashboardLayout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { guildId } = useParams({ strict: false }) as { guildId?: string };
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8 lg:py-10">
      <div onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
        <button type="button" className="btn btn-outline w-full lg:hidden" aria-expanded={open} aria-controls="dash-nav" onClick={() => setOpen(!open)}>
          Dashboard menu
        </button>
        <nav id="dash-nav" aria-label="Dashboard" onClick={() => setOpen(false)} className={`${open ? "block" : "hidden"} mt-3 space-y-1 lg:sticky lg:top-24 lg:mt-0 lg:block`}>
          <Link to="/boundless/dashboard" activeOptions={{ exact: true }} activeProps={active} className={item}>Servers</Link>
          {guildId ? SECTIONS.map(([path, name]) => <a key={name} href={`/boundless/en/dashboard/${guildId}${path}`} className={`${item} pl-6`}>{name}</a>) : null}
          <Link to="/boundless/dashboard/support" activeProps={active} className={item}>Support and appeals</Link>
        </nav>
      </div>
      <div className="mt-6 min-w-0 lg:mt-0">{children}</div>
    </main>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold text-ink md:text-3xl">{title}</h1>
        <p className="mt-1 text-ink-muted">{description}</p>
      </div>
      {actions}
    </header>
  );
}
