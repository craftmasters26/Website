import { createFileRoute, Link } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { en } from "@/lib/boundless/copy";
import { BPage } from "@/components/boundless/bits";

const P = en.pages;

export const Route = createFileRoute("/boundless/guide")({
  head: () => seo({ title: `${P.guide.title} · Boundless`, description: P.guide.intro, path: "/boundless/guide" }),
  component: Page,
});

function Page() {
  return (
    <BPage eyebrow="Boundless" title={P.guide.title} intro={P.guide.intro} narrow>
      <ol className="space-y-6">
        {P.guide.steps.map((s, i) => (
          <li key={s.title} className="flex gap-4">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line-bright font-mono text-sm text-azure-bright">{i + 1}</span>
            <div>
              <h2 className="font-semibold text-bone">{s.title}</h2>
              <p className="mt-1 text-[14.5px] leading-7 text-bone-dim">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-10 border-t border-line pt-6 text-[14.5px] text-bone-dim">
        <strong className="text-bone">{P.guide.tipTitle}</strong> {P.guide.tipBody}{" "}
        <Link to="/boundless/commands" className="text-azure-bright underline underline-offset-2">{P.commands.title}</Link>
      </p>
    </BPage>
  );
}
