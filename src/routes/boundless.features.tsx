import { createFileRoute } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { en } from "@/lib/boundless/copy";
import { BPage, Check } from "@/components/boundless/bits";

const P = en.pages;

export const Route = createFileRoute("/boundless/features")({
  head: () => seo({ title: `${P.features.title} · Boundless`, description: P.features.intro, path: "/boundless/features" }),
  component: Page,
});

function Page() {
  return (
    <BPage eyebrow="Boundless" title={P.features.title} intro={P.features.intro}>
      <div className="grid gap-6 md:grid-cols-2">
        {P.features.groups.map((g) => (
          <section key={g.title} className="rounded-xl border border-line bg-void-raised p-6">
            <h2 className="text-lg font-semibold text-bone">{g.title}</h2>
            <ul className="mt-4 space-y-2">{g.items.map((i) => <Check key={i}>{i}</Check>)}</ul>
          </section>
        ))}
      </div>
    </BPage>
  );
}
