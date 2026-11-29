import { createFileRoute } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { en } from "@/lib/boundless/copy";
import { BPage } from "@/components/boundless/bits";
import { useEffect, useState } from "react";

const P = en.pages;

export const Route = createFileRoute("/boundless/status")({
  head: () => seo({ title: `${P.status.title} · Boundless`, description: P.status.intro, path: "/boundless/status" }),
  component: Page,
});

interface Health { ok: boolean; databaseOk: boolean; cacheOk: boolean; clustersUp: number; clustersExpected: number; avgPingMs: number | null; pendingRequests: number | null }

function Page() {
  const S = P.status;
  const [state, setState] = useState<{ health: Health | null; checkedAt: string } | "loading" | "error">("loading");
  useEffect(() => {
    let alive = true;
    const load = () => fetch("/api/boundless/status").then((r) => r.json()).then((d) => { if (alive) setState(d); }).catch(() => { if (alive) setState("error"); });
    void load();
    const t = setInterval(load, 30_000);
    return () => { alive = false; clearInterval(t); };
  }, []);
  const h = typeof state === "object" ? state.health : null;
  const overall = h ? (h.ok && h.databaseOk && h.cacheOk && h.clustersUp >= h.clustersExpected ? S.overall.ok : S.overall.degraded) : S.overall.unknown;
  const yes = (ok: boolean) => (ok ? S.value.up : S.value.down);
  const rows: Array<[string, string]> = h ? [
    [S.rows.clusters, S.value.of.replace("{up}", String(h.clustersUp)).replace("{total}", String(h.clustersExpected))],
    [S.rows.ping, h.avgPingMs === null ? S.value.unknown : S.value.ms.replace("{ms}", String(h.avgPingMs))],
    [S.rows.database, yes(h.databaseOk)],
    [S.rows.cache, yes(h.cacheOk)],
    [S.rows.requests, h.pendingRequests === null ? S.value.unknown : String(h.pendingRequests)],
  ] : [];
  return (
    <BPage eyebrow="Boundless" title={S.title} intro={S.intro} narrow>
      <div className="rounded-xl border border-line bg-void-raised p-6" aria-live="polite">
        <div className="text-xl font-semibold text-bone">{state === "loading" ? "…" : overall}</div>
        {rows.length ? (
          <dl className="mt-5 divide-y divide-line">
            {rows.map(([k, v]) => (<div key={k} className="flex justify-between py-2 text-[14.5px]"><dt className="text-bone-dim">{k}</dt><dd className="font-mono text-bone">{v}</dd></div>))}
          </dl>
        ) : state !== "loading" ? <p className="mt-3 text-[14px] text-bone-dim">{S.unavailable}</p> : null}
        {typeof state === "object" ? <p className="mt-4 font-mono text-xs text-bone-faint">{S.checked.replace("{time}", new Date(state.checkedAt).toLocaleTimeString())}</p> : null}
      </div>
    </BPage>
  );
}
