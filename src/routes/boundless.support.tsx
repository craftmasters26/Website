import { createFileRoute } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { en } from "@/lib/boundless/copy";
import { BPage, Block, Check } from "@/components/boundless/bits";

const P = en.pages;

export const Route = createFileRoute("/boundless/support")({
  head: () => seo({ title: `${P.support.title} · Boundless`, description: P.support.intro, path: "/boundless/support" }),
  component: Page,
});

const SUPPORT = "https://discord.gg/RNp5d5TGPD";

function Page() {
  return (
    <BPage eyebrow="Boundless" title={P.support.title} intro={P.support.intro} narrow>
      <a href={SUPPORT} className="btn btn-fill" target="_blank" rel="noreferrer">{P.support.join}</a>
      <div className="mt-10 space-y-8">
        <Block h={P.support.include.h}><ul className="space-y-2">{P.support.include.items.map((i) => <Check key={i}>{i}</Check>)}</ul></Block>
        <Block h={P.support.security.h}><p>{P.support.security.p}</p></Block>
      </div>
    </BPage>
  );
}
