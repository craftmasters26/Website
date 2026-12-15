import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { jsonLd, seo } from "@/lib/seo";
import { boundlessInviteUrl } from "@/lib/site";
import { en } from "@/lib/boundless/copy";
import { Check } from "@/components/boundless/bits";

const H = en.home;

export const Route = createFileRoute("/boundless/")({
  head: () => ({
    ...seo({ title: `Boundless: ${en.meta.tagline}`, description: en.meta.description, path: "/boundless" }),
    scripts: [jsonLd({ "@context": "https://schema.org", "@type": "SoftwareApplication", name: "Boundless", applicationCategory: "CommunicationApplication", operatingSystem: "Discord", description: en.meta.description, offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } })],
  }),
  component: Home,
});

interface Stats { servers: number; members: number | null; attacksBlocked: number; levelsEarned: number }
const fmt = (n: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);

function LiveStats() {
  const [stats, setStats] = useState<Stats | null | "loading">("loading");
  useEffect(() => {
    let alive = true;
    fetch("/api/boundless/stats").then((r) => r.json()).then((d: { stats: Stats | null }) => { if (alive) setStats(d.stats); }).catch(() => { if (alive) setStats(null); });
    return () => { alive = false; };
  }, []);
  if (stats === "loading")
    return (
      <div aria-hidden="true" className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-20 rounded-xl bg-void-raised motion-safe:animate-pulse" />)}
      </div>
    );
  if (!stats) return <p className="mt-8 text-[13px] text-bone-faint">{H.stats.unavailable}</p>;
  const items: Array<[string, number | null]> = [[H.stats.servers, stats.servers], [H.stats.members, stats.members], [H.stats.attacks, stats.attacksBlocked], [H.stats.levels, stats.levelsEarned]];
  return (
    <dl className="mt-10 grid grid-cols-2 gap-4 md:grid-cols-4" aria-label={H.statsLabel}>
      {items.filter(([, v]) => v !== null).map(([k, v]) => (
        <div key={k} className="rounded-xl border border-line bg-void-raised p-4">
          <dd className="font-serif text-3xl font-bold text-bone">{fmt(v as number)}</dd>
          <dt className="mt-1 text-[13px] text-bone-dim">{k}</dt>
        </div>
      ))}
    </dl>
  );
}

function Home() {
  const add = boundlessInviteUrl();
  const hero = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = hero.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <main className="page-enter">
      <section className="py-10 md:py-24">
        <div className="wrap">
          <h1 className="max-w-3xl font-serif text-balance text-[2rem] font-bold leading-tight text-bone md:text-6xl">{H.heroTitle}</h1>
          <p className="mt-5 max-w-2xl text-[16px] leading-8 text-bone-dim">{H.heroBody}</p>
          <div ref={hero} className="mt-8 flex flex-col gap-3 sm:flex-row">
            <a href={add} className="btn btn-fill" target="_blank" rel="noreferrer">{H.ctaAdd}</a>
            <Link to="/boundless/commands" className="btn btn-outline">{en.nav.commands}</Link>
          </div>
          <LiveStats />
        </div>
      </section>

      <section className="border-t border-line py-10 md:py-14">
        <div className="wrap grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {H.sections.map((s) => (
            <article key={s.id} id={s.id} className="rounded-xl border border-line bg-void-raised p-6">
              <h2 className="text-lg font-semibold text-bone">{s.title}</h2>
              <p className="mt-2 text-[14.5px] text-bone-dim">{s.body}</p>
              <ul className="mt-4 space-y-2">{s.points.map((p) => <Check key={p}>{p}</Check>)}</ul>
            </article>
          ))}
        </div>
      </section>

      <section className="border-t border-line py-10 md:py-14">
        <div className="wrap">
          <h2 className="font-serif text-3xl font-bold text-bone">{H.stepsTitle}</h2>
          <ol className="mt-8 grid gap-6 md:grid-cols-3">
            {H.steps.map((s, i) => (
              <li key={s.title} className="rounded-xl border border-line p-6">
                <span className="font-mono text-sm text-azure-bright">0{i + 1}</span>
                <h3 className="mt-2 font-semibold text-bone">{s.title}</h3>
                <p className="mt-1 text-[14.5px] text-bone-dim">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="border-t border-line py-10 md:py-14">
        <div className="wrap max-w-3xl">
          <h2 className="font-serif text-3xl font-bold text-bone">{H.freeTitle}</h2>
          <p className="mt-3 text-[15.5px] leading-7 text-bone-dim">{H.freeBody}</p>
          <ul className="mt-5 space-y-2">{H.freePoints.map((p) => <Check key={p}>{p}</Check>)}</ul>
        </div>
      </section>

      <section className="border-t border-line py-10 md:py-14">
        <div className="wrap max-w-3xl">
          <h2 className="font-serif text-3xl font-bold text-bone">{H.faqTitle}</h2>
          <div className="mt-6 divide-y divide-line">
            {H.faq.map((f) => (
              <details key={f.q} className="group py-4">
                <summary className="cursor-pointer font-semibold text-bone">{f.q}</summary>
                <p className="mt-2 text-[14.5px] leading-7 text-bone-dim">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="border-t border-line py-16 text-center">
        <div className="wrap">
          <h2 className="font-serif text-3xl font-bold text-bone">{H.closingTitle}</h2>
          <a href={add} className="btn btn-fill mt-6 inline-flex" target="_blank" rel="noreferrer">{H.ctaAdd}</a>
        </div>
      </section>
      {stuck ? (
        <div className="sticky bottom-0 z-20 h-0 md:hidden">
          <div className="absolute inset-x-0 bottom-0 border-t border-line bg-void px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
            <a href={add} className="btn btn-fill w-full" target="_blank" rel="noreferrer">{H.ctaAdd}</a>
          </div>
        </div>
      ) : null}
    </main>
  );
}
