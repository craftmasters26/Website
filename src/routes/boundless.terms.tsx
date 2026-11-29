import { createFileRoute } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { en } from "@/lib/boundless/copy";
import { BPage, Block } from "@/components/boundless/bits";


export const Route = createFileRoute("/boundless/terms")({
  head: () => seo({ title: `${en.legal.terms.title} · Boundless`, description: en.legal.terms.title, path: "/boundless/terms" }),
  component: Page,
});

function Page() {
  const L = en.legal.terms;
  return (
    <BPage eyebrow="Legal" title={L.title} narrow>
      <p className="-mt-6 mb-8 font-mono text-xs text-bone-faint">{en.legal.updated.replace("{date}", L.date)}</p>
      <div className="space-y-8">{L.sections.map((s) => (<Block key={s.h} h={s.h}><p>{s.p}</p></Block>))}</div>
    </BPage>
  );
}
