import { ModuleCards } from '@/components/dashboard/ModuleCards';
import { Badge, EmptyState, ErrorState } from '@/components/ui/primitives';
import { moduleLocked } from '@/lib/dashboard/lock';
import { PAGES, SECTIONS, pickTitle } from '@/lib/dashboard/registry';
import { loadGuildPage } from '@/lib/dashboard/server';

type Row = Record<string, unknown>;
const when = (v: unknown, locale: string): string => { const d = new Date(String(v ?? '')); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(locale); };

export default async function Overview({ params }: { params: Promise<{ lang: string; guildId: string }> }) {
  const { lang, guildId } = await params;
  const g = await loadGuildPage(lang, guildId);
  const d = g.t.dash;
  if (!g.settings) return <ErrorState title={d.unavailable} body="" />;
  const sections = SECTIONS.map((s) => ({
    title: pickTitle(s.title, g.locale),
    cards: PAGES.filter((p) => p.section === s.id).map((p) => ({
      id: p.id, module: p.module, title: pickTitle(p.title, g.locale),
      href: p.id === 'leaderboard' ? `${g.base}/leaderboard` : `${g.base}/m/${p.id}`,
      enabled: g.settings?.modules[p.module]?.enabled ?? false, locked: moduleLocked(p.module, g.access),
    })),
  }));
  const [reqs, nuke, raid] = await Promise.all([g.deps.bot.listRequests(guildId, 8), g.deps.bot.resource(guildId, 'logs', { module: 'antinuke', limit: '5' }), g.deps.bot.resource(guildId, 'logs', { module: 'antiraid', limit: '5' })]);
  const items = (r: { ok: boolean; data?: unknown }): Row[] => { const x = r.ok ? (r.data as { items?: unknown } | null) : null; return x && Array.isArray(x.items) ? (x.items as Row[]) : []; };
  const incidents = [...items(nuke), ...items(raid)].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 6);
  return (
    <div className="flex flex-col gap-10">
      <h1 className="text-step-3 font-bold">{d.overview}</h1>
      <ModuleCards guildId={guildId} csrf={g.csrf} sections={sections} t={d} />
      <section aria-labelledby="i"><h2 id="i" className="mb-3 text-step-1 font-semibold">{d.incidents}</h2>
        {incidents.length === 0 ? <EmptyState title={d.noData} body="" /> : <ul className="flex flex-col gap-2">{incidents.map((r, i) => <li key={String(r.id ?? i)} className="flex justify-between gap-3 border-b border-line py-2"><span>{String(r.module ?? '')} · {String(r.action ?? '')}</span><span className="text-muted">{when(r.createdAt, g.locale)}</span></li>)}</ul>}</section>
      <section aria-labelledby="r"><h2 id="r" className="mb-3 text-step-1 font-semibold">{d.requests}</h2>
        {!reqs.ok || reqs.data.length === 0 ? <EmptyState title={d.noRequests} body="" /> : <ul className="flex flex-col gap-2">{reqs.data.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2">
            <span>{r.module}</span>
            <span className="flex items-center gap-3"><Badge tone={r.status === 'applied' ? 'ok' : r.status === 'refused' ? 'danger' : 'warn'}>{r.status === 'applied' ? d.applied : r.status === 'refused' ? d.refused : d.pending.replace('…', '')}</Badge><span className="text-muted">{when(r.createdAt, g.locale)}</span></span>
            {r.status === 'refused' ? <span className="w-full text-step--1 text-muted">{(r.refusalCode && (d.refusals as Record<string, string>)[r.refusalCode]) || r.refusalMessage}</span> : null}
          </li>))}</ul>}</section>
    </div>
  );
}
