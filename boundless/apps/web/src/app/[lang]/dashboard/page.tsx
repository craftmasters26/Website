import { History, Layers, ShieldCheck } from 'lucide-react';
import { ModuleCards } from '@/components/dashboard/ModuleCards';
import { PageHeader, SectionHeader, StatCard, StatusBadge } from '@/components/dashboard/ui';
import { EmptyState, ErrorState } from '@/components/ui/primitives';
import { moduleLocked } from '@/lib/dashboard/lock';
import { PAGES, SECTIONS, getPage, pickTitle } from '@/lib/dashboard/registry';
import { loadGuildPage } from '@/lib/dashboard/server';
import type { Locale } from '@/lib/i18n';

type Row = Record<string, unknown>;
const when = (v: unknown, locale: string): string => { const d = new Date(String(v ?? '')); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(locale); };
/** The page's own title when the id names a dashboard page, otherwise the id as the bot sent it. */
const moduleName = (id: unknown, locale: Locale, fallback: string): string => { const raw = String(id ?? ''); const page = getPage(raw); return page ? pickTitle(page.title, locale) : raw === 'core' ? fallback : raw; };

export default async function Overview({ params }: { params: Promise<{ lang: string; guildId: string }> }) {
  const { lang, guildId } = await params;
  const g = await loadGuildPage(lang, guildId);
  const d = g.t.dash;
  if (!g.settings) return <ErrorState title={d.unavailable} body="" />;
  const sections = SECTIONS.map((s) => ({
    id: s.id,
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

  // Numbers shown at the top come straight from the settings and requests the bot returned.
  const all = sections.flatMap((s) => s.cards);
  const protection = sections.find((s) => s.id === 'protection')?.cards ?? [];
  const pendingCount = reqs.ok ? reqs.data.filter((r) => r.status === 'pending').length : null;

  return (
    <div className="flex flex-col gap-10">
      <PageHeader title={d.overview} description={d.pageIntro.overview} />
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <StatCard label={d.modulesOn} value={<>{all.filter((c) => c.enabled).length}<span className="text-step-0 font-medium text-muted"> / {all.length}</span></>} icon={<Layers size={16} />} />
        <StatCard label={pickTitle(SECTIONS[0]!.title, g.locale)} value={<>{protection.filter((c) => c.enabled).length}<span className="text-step-0 font-medium text-muted"> / {protection.length}</span></>} hint={d.modulesOn} icon={<ShieldCheck size={16} />} />
        <StatCard label={d.statusPending} value={pendingCount ?? '–'} hint={d.requests} icon={<History size={16} />} />
      </div>
      <ModuleCards guildId={guildId} csrf={g.csrf} sections={sections} t={d} />
      <div className="grid gap-8 lg:grid-cols-2">
        <section aria-labelledby="i">
          <SectionHeader id="i" title={d.incidents} />
          {incidents.length === 0 ? <EmptyState icon title={d.noData} body="" /> : (
            <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface shadow-card">
              {incidents.map((r, i) => (
                <li key={String(r.id ?? i)} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
                  <span className="min-w-0 break-words text-step--1"><span className="font-semibold">{moduleName(r.module, g.locale, d.settings)}</span><span className="text-muted"> · {String(r.action ?? '')}</span></span>
                  <span className="text-step--1 text-muted">{when(r.createdAt, g.locale)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="r">
          <SectionHeader id="r" title={d.requests} />
          {!reqs.ok || reqs.data.length === 0 ? <EmptyState icon title={d.noRequests} body="" /> : (
            <ul className="divide-y divide-line overflow-hidden rounded-panel border border-line bg-surface shadow-card">
              {reqs.data.map((r) => (
                <li key={r.id} className="flex flex-col gap-1.5 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                    <span className="min-w-0 break-words text-step--1 font-semibold">{moduleName(r.module, g.locale, d.settings)}</span>
                    <StatusBadge status={r.status}>{r.status === 'applied' ? d.applied : r.status === 'refused' ? d.refused : d.statusPending}</StatusBadge>
                  </div>
                  <span className="text-step--1 text-muted">{when(r.createdAt, g.locale)}</span>
                  {r.status === 'refused' ? <span className="text-step--1 text-muted">{(r.refusalCode && (d.refusals as Record<string, string>)[r.refusalCode]) || r.refusalMessage}</span> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
