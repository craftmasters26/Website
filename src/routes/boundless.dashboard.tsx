import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { boundlessInviteUrl } from "@/lib/site";
import { dashboardCopy as t } from "@/lib/boundless/copy";
import { BPage } from "@/components/boundless/bits";

export const Route = createFileRoute("/boundless/dashboard")({
  head: () => seo({ title: `${t.title} · Boundless`, description: t.intro, path: "/boundless/dashboard" }),
  component: Page,
});

type Guild = { id: string; name: string; icon: string | null; bot: "installed" | "absent" | "unknown" };
type State = { kind: "loading" | "signed_out" | "reauth" | "error" } | { kind: "ready"; guilds: Guild[] };

const LOGIN = "/api/login/discord?next=/boundless/dashboard";
const button = "inline-flex min-h-11 items-center rounded-lg border border-line px-4 text-sm font-semibold text-bone hover:border-azure-bright";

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

  return (
    <BPage eyebrow="Boundless" title={t.title} intro={t.intro} narrow>
      <div aria-live="polite" className="space-y-3 text-bone-dim">
        {state.kind === "loading" ? <p>{t.loading}</p> : null}
        {state.kind === "signed_out" || state.kind === "reauth" ? (
          <>
            <p>{state.kind === "reauth" ? t.reauth : t.signInText}</p>
            <a className={button} href={LOGIN}>{t.signIn}</a>
          </>
        ) : null}
        {state.kind === "error" ? (
          <>
            <p>{t.error}</p>
            <button type="button" className={button} onClick={() => void load()}>{t.retry}</button>
          </>
        ) : null}
        {state.kind === "ready" && state.guilds.length === 0 ? <p>{t.empty}</p> : null}
        {state.kind === "ready" ? (
          <ul className="space-y-3">
            {state.guilds.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line p-4">
                {g.icon ? (
                  <img src={`https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=80`} alt="" width={40} height={40} className="rounded-full" />
                ) : (
                  <span aria-hidden="true" className="grid size-10 place-items-center rounded-full border border-line">{g.name.charAt(0)}</span>
                )}
                <span className="min-w-0 flex-1 truncate font-semibold text-bone">{g.name}</span>
                {g.bot === "installed" ? <a className={button} href={`/boundless/en/dashboard/${g.id}`}>{t.open}</a> : null}
                {g.bot === "absent" ? <a className={button} href={inviteFor(g.id)}>{t.add}</a> : null}
                {g.bot === "unknown" ? <span className="text-sm">{t.unknown}</span> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </BPage>
  );
}
