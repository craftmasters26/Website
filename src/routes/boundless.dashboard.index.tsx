import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { boundlessInviteUrl } from "@/lib/site";
import { dashboardCopy as t } from "@/lib/boundless/copy";
import { PageHeader } from "@/components/boundless/dashboard-layout";
import { CardSkeletons, Notice } from "@/components/boundless/states";

export const Route = createFileRoute("/boundless/dashboard/")({ component: Page });

type Guild = { id: string; name: string; icon: string | null; bot: "installed" | "absent" | "unknown" };
type State = { kind: "loading" | "signed_out" | "reauth" | "error" } | { kind: "ready"; guilds: Guild[] };

const LOGIN = "/api/login/discord?next=/boundless/dashboard";
const button = "btn btn-outline";

function inviteFor(id: string) {
  const url = boundlessInviteUrl();
  return url.includes("/oauth2/") ? `${url}&guild_id=${id}` : url;
}

function Page() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const res = await fetch("/api/boundless/guilds");
      const body = await res.json();
      if (body.ok) setState({ kind: "ready", guilds: body.guilds });
      else setState({ kind: body.reason === "signed_out" || body.reason === "reauth" ? body.reason : "error" });
    } catch {
      setState({ kind: "error" });
    }
  }, []);
  useEffect(() => void load(), [load]);
  const [query, setQuery] = useState("");
  const all = state.kind === "ready" ? state.guilds : [];
  const shown = all.filter((g) => g.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <>
      <PageHeader title={t.title} description={t.intro} actions={state.kind === "ready" ? <button type="button" className="btn btn-ghost" onClick={() => void load()}>Refresh</button> : null} />
      {state.kind === "loading" ? <CardSkeletons label={t.loading} /> : null}
      {state.kind === "signed_out" || state.kind === "reauth" ? (
        <Notice action={<a className="btn btn-fill" href={LOGIN}>{t.signIn}</a>}>{state.kind === "reauth" ? t.reauth : t.signInText}</Notice>
      ) : null}
      {state.kind === "error" ? <Notice tone="danger" action={<button type="button" className={button} onClick={() => void load()}>{t.retry}</button>}>{t.error}</Notice> : null}
      {state.kind === "ready" && all.length === 0 ? <Notice action={<a className="btn btn-fill" href={boundlessInviteUrl()}>{t.add}</a>}>{t.empty}</Notice> : null}
      {all.length > 6 ? (
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search servers" aria-label="Search servers" className="field mb-3 min-h-12 w-full !text-base" />
      ) : null}
      {all.length > 0 && shown.length === 0 ? <Notice>No server matches that name.</Notice> : null}
      <ul className="grid gap-3 md:grid-cols-2">
        {shown.map((g) => (
          <li key={g.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-4">
            {g.icon ? (
              <img src={`https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=80`} alt="" width={40} height={40} className="rounded-full" />
            ) : (
              <span aria-hidden="true" className="grid size-10 place-items-center rounded-full border border-line">{g.name.charAt(0)}</span>
            )}
            <span className="min-w-0 flex-1 break-words font-semibold text-ink">{g.name}</span>
            {g.bot === "installed" ? <Link className={button} to="/boundless/dashboard/$guildId" params={{ guildId: g.id }}>{t.open}</Link> : null}
            {g.bot === "absent" ? <a className={button} href={inviteFor(g.id)}>{t.add}</a> : null}
            {g.bot === "unknown" ? <span className="text-sm text-warning">{t.unknown}</span> : null}
          </li>
        ))}
      </ul>
    </>
  );
}
