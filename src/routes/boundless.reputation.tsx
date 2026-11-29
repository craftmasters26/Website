import { createFileRoute, Link } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { en } from "@/lib/boundless/copy";
import { BPage, Block } from "@/components/boundless/bits";

const P = en.pages;

export const Route = createFileRoute("/boundless/reputation")({
  head: () => seo({ title: `${P.reputation.title} · Boundless`, description: P.reputation.intro, path: "/boundless/reputation" }),
  component: Page,
});

function Page() {
  return (
    <BPage eyebrow="Boundless" title={P.reputation.title} intro={P.reputation.intro} narrow>
      <div className="space-y-8">{P.reputation.blocks.map((b) => (<Block key={b.h} h={b.h}><p>{b.p}</p></Block>))}</div>
      <p className="mt-10"><Link to="/boundless/support" className="btn btn-fill">{P.reputation.cta}</Link></p>
    </BPage>
  );
}
