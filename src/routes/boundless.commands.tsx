import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { BPage } from "@/components/boundless/bits";
import commands from "@/lib/boundless/commands.json";

const INTRO = "Every Boundless slash command. Tap one for details.";

export const Route = createFileRoute("/boundless/commands")({
  head: () => seo({ title: "Commands · Boundless", description: INTRO, path: "/boundless/commands" }),
  component: Page,
});

const categories = [...new Set(commands.map((c) => c.category))];
const label = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Page() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [copied, setCopied] = useState("");
  const q = query.trim().toLowerCase().replace(/^\//, "");
  const shown = commands.filter(
    (c) => (category === "all" || c.category === category) && `${c.name} ${c.description} ${c.subcommands.join(" ")}`.toLowerCase().includes(q),
  );
  async function copy(name: string) {
    try {
      await navigator.clipboard.writeText(`/${name}`);
      setCopied(name);
    } catch {
      setCopied("");
    }
  }
  return (
    <BPage title="Commands" intro={INTRO} narrow>
      <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search commands" aria-label="Search commands" className="field min-h-12 w-full !text-base" />
      <div role="group" aria-label="Category" className="mt-3 flex flex-wrap gap-2">
        {["all", ...categories].map((c) => (
          <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} className={`btn ${category === c ? "btn-fill" : "btn-outline"} !px-4 !py-2 text-sm`}>
            {label(c)}
          </button>
        ))}
      </div>
      <p aria-live="polite" className="mt-4 text-sm text-bone-faint">
        {shown.length === 0 ? "No commands match. Try a shorter word or choose All." : `${shown.length} commands`}
      </p>
      {categories.filter((cat) => shown.some((c) => c.category === cat)).map((cat) => (
      <section key={cat} aria-label={label(cat)}>
      <h2 className="mt-6 text-lg font-semibold text-bone">{label(cat)}</h2>
      <ul className="mt-2 divide-y divide-line">
        {shown.filter((c) => c.category === cat).map((c) => (
          <li key={c.name}>
            <details>
              <summary className="min-h-11 cursor-pointer py-3">
                <span className="font-semibold text-bone">/{c.name}</span>
                <span className="mt-1 block text-[14.5px] leading-6 text-bone-dim">{c.description}</span>
              </summary>
              <div className="space-y-3 pb-4 text-sm text-bone-dim">
                {c.subcommands.length > 0 ? <p className="break-words">Subcommands: {c.subcommands.join(", ")}</p> : null}
                <p>{c.text ? "Also works with the server prefix." : "Slash command only."}</p>
                <button type="button" onClick={() => void copy(c.name)} className="btn btn-outline !px-4 !py-2">
                  {copied === c.name ? "Copied" : `Copy /${c.name}`}
                </button>
              </div>
            </details>
          </li>
        ))}
      </ul>
      </section>
      ))}
    </BPage>
  );
}
