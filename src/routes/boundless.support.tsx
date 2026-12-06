import { createFileRoute, Link } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { en } from "@/lib/boundless/copy";
import { BPage, Block, Check } from "@/components/boundless/bits";
import { BOUNDLESS_SERVER_INVITE } from "@/lib/site";

const P = en.pages;

export const Route = createFileRoute("/boundless/support")({
  head: () => seo({ title: `${P.support.title} · Boundless Bot`, description: P.support.intro, path: "/boundless/support" }),
  component: Page,
});

function Page() {
  return (
    <BPage eyebrow="Boundless Bot" title={P.support.title} intro={P.support.intro} narrow>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <a href={BOUNDLESS_SERVER_INVITE} className="btn btn-fill" target="_blank" rel="noreferrer">{P.support.join}</a>
        <Link to="/boundless/contact" className="btn btn-outline">Contact us</Link>
        <Link to="/boundless/appeal" className="btn btn-outline">{P.appeal.title}</Link>
      </div>
      <div className="mt-10 space-y-8">
        <Block h={P.support.include.h}><ul className="space-y-2">{P.support.include.items.map((i) => <Check key={i}>{i}</Check>)}</ul></Block>
        <Block h={P.support.security.h}><p>{P.support.security.p}</p></Block>
      </div>
    </BPage>
  );
}
