import { createFileRoute } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { en } from "@/lib/boundless/copy";
import { BPage } from "@/components/boundless/bits";
import { useMemo, useState } from "react";
import raw from "@/lib/boundless/commands.json";

const P = en.pages;

export const Route = createFileRoute("/boundless/commands")({
  head: () => seo({ title: `${P.commands.title} · Boundless`, description: P.commands.intro, path: "/boundless/commands" }),
  component: Page,
});

interface Cmd { name: string; description: string; subcommands: string[]; text: boolean; category: string }
const COMMANDS = raw as unknown as Cmd[];
const CATS = Object.keys(P.commands.categories) as Array<keyof typeof P.commands.categories>;

function Page() {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return COMMANDS.filter((c) => (cat === "all" || c.category === cat) && (!needle || `${c.name} ${c.description} ${c.subcommands.join(" ")}`.toLowerCase().includes(needle)));
  }, [q, cat]);
  const chip = (on: boolean) => `rounded-full border px-3 py-1 text-[13px] ${on ? "border-azure-bright text-bone" : "border-line text-bone-dim hover:text-bone"}`;
  return (
    <BPage eyebrow="Boundless" title={P.commands.title} intro={P.commands.intro}>
      <label className="block">
        <span className="sr-only">{P.commands.searchLabel}</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={P.commands.searchLabel} className="w-full max-w-md rounded-md border border-line bg-void-raised px-3 py-2 text-bone" />
      </label>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Category">
        <button type="button" className={chip(cat === "all")} onClick={() => setCat("all")}>{P.commands.all}</button>
        {CATS.map((c) => (<button key={c} type="button" className={chip(cat === c)} onClick={() => setCat(c)}>{P.commands.categories[c]}</button>))}
      </div>
      <p className="mt-4 font-mono text-xs text-bone-faint" aria-live="polite">{P.commands.count.replace("{count}", String(list.length))}</p>
      {list.length === 0 ? <p className="mt-6 text-bone-dim">{P.commands.none}</p> : (
        <ul className="mt-6 grid gap-3 md:grid-cols-2">
          {list.map((c) => (
            <li key={c.name} className="rounded-lg border border-line bg-void-raised p-4">
              <div className="flex items-center justify-between gap-3">
                <code className="font-mono text-[14px] text-azure-bright">/{c.name}</code>
                {c.text ? <span className="font-mono text-[11px] text-bone-faint">{P.commands.text}</span> : null}
              </div>
              <p className="mt-1 text-[14px] text-bone-dim">{c.description}</p>
              {c.subcommands.length ? <p className="mt-2 font-mono text-[12px] text-bone-faint">{P.commands.subcommands}: {c.subcommands.join(", ")}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </BPage>
  );
}
