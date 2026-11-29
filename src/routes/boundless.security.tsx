import { createFileRoute } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { en } from "@/lib/boundless/copy";
import { BPage, Block } from "@/components/boundless/bits";

const P = en.pages;

export const Route = createFileRoute("/boundless/security")({
  head: () => seo({ title: `${P.security.title} · Boundless`, description: P.security.intro, path: "/boundless/security" }),
  component: Page,
});

function Page() {
  return (
    <BPage eyebrow="Boundless" title={P.security.title} intro={P.security.intro} narrow>
      <div className="space-y-8">{P.security.tips.map((t) => (<Block key={t.h} h={t.h}><p>{t.p}</p></Block>))}</div>
    </BPage>
  );
}
