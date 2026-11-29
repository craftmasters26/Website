import { createFileRoute } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { en } from "@/lib/boundless/copy";
import { BPage, Check } from "@/components/boundless/bits";

const P = en.pages;

export const Route = createFileRoute("/boundless/changelog")({
  head: () => seo({ title: `${P.changelog.title} · Boundless`, description: P.changelog.intro, path: "/boundless/changelog" }),
  component: Page,
});

function Page() {
  return (
    <BPage eyebrow="Boundless" title={P.changelog.title} intro={P.changelog.intro} narrow>
      <div className="space-y-10">
        {P.changelog.entries.map((e) => (
          <article key={e.version} className="border-t border-line pt-6">
            <div className="font-mono text-xs text-bone-faint">{e.version} · {e.date}</div>
            <h2 className="mt-1 text-lg font-semibold text-bone">{e.title}</h2>
            <ul className="mt-3 space-y-2">{e.items.map((i) => <Check key={i}>{i}</Check>)}</ul>
          </article>
        ))}
      </div>
    </BPage>
  );
}
