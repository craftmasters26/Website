import { createFileRoute } from "@tanstack/react-router";
import { seo } from "@/lib/seo";
import { en } from "@/lib/boundless/copy";
import { BPage, Block } from "@/components/boundless/bits";
import { CONTACT_EMAIL } from "@/lib/site";


export const Route = createFileRoute("/boundless/legal-notice")({
  head: () => seo({ title: `${en.legal.notice.title} · Boundless`, description: en.legal.notice.title, path: "/boundless/legal-notice" }),
  component: Page,
});

const OPERATOR = ((import.meta.env.VITE_OPERATOR_NAME as string | undefined) ?? "Boundless Productions").trim();

function Page() {
  const L = en.legal.notice;
  const fill = (p: string) => p.replace("{operator}", OPERATOR).replace("{contact}", CONTACT_EMAIL || L.notConfigured);
  return (
    <BPage eyebrow="Legal" title={L.title} narrow>
      <p className="-mt-6 mb-8 font-mono text-xs text-bone-faint">{en.legal.updated.replace("{date}", L.date)}</p>
      <div className="space-y-8">{L.sections.map((s) => (<Block key={s.h} h={s.h}><p>{fill(s.p)}</p></Block>))}</div>
    </BPage>
  );
}
