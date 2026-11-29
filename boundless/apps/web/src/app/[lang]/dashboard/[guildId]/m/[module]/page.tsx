import { notFound } from 'next/navigation';
import { LIMITS, LIMIT_LABELS } from '@boundless/shared';
import { ResourceTable } from '@/components/dashboard/ResourceTable';
import { EmbedBuilder } from '@/components/dashboard/EmbedBuilder';
import { ModuleEditor, type UsageRow } from '@/components/dashboard/ModuleEditor';
import { ErrorState } from '@/components/ui/primitives';
import { describeModule } from '@/lib/dashboard/describe';
import { moduleLocked } from '@/lib/dashboard/lock';
import { SOCIAL_SOURCES, getPage, pickTitle } from '@/lib/dashboard/registry';
import { loadGuildPage } from '@/lib/dashboard/server';
import { usageFromConfig } from '@/lib/usage';

export default async function ModulePage({ params }: { params: Promise<{ lang: string; guildId: string; module: string }> }) {
  const { lang, guildId, module } = await params;
  const page = getPage(module);
  if (!page || page.kind === 'leaderboard') return notFound();
  const g = await loadGuildPage(lang, guildId);
  const d = g.t.dash;
  if (!g.settings) return <ErrorState title={d.unavailable} body="" />;
  const entry = g.settings.modules[page.module] ?? { enabled: false, config: {} };
  const view = describeModule(page.module, entry.config);
  const counted = usageFromConfig(g.settings).items;
  const usage: UsageRow[] = page.kind === 'social'
    ? SOCIAL_SOURCES.map((s) => ({ label: pickTitle(s.title, g.locale), used: null, max: LIMITS.socialAlertsPerSource }))
    : (page.limits ?? []).map((f) => ({ label: LIMIT_LABELS[f], used: counted.find((c) => c.feature === f)?.used ?? null, max: LIMITS[f] }));
  const title = pickTitle(page.title, g.locale);
  const color = typeof entry.config.defaultColor === 'string' ? entry.config.defaultColor : '#5B8CFF';
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-step-3 font-bold">{title}</h1>
      {page.kind === 'social' ? <p className="max-w-prose text-muted">{d.socialIntro} {d.socialPending}</p> : null}
      <ModuleEditor guildId={guildId} csrf={g.csrf} t={d} target="module" module={page.module} title={title} enabled={entry.enabled} config={entry.config}
        fields={view.fields} complex={view.complex} locked={moduleLocked(page.module, g.access)} usage={usage}>
        {page.kind === 'embeds' ? <EmbedBuilder t={d} defaultColor={color} /> : null}
        {page.id === 'backups' ? (
          <ResourceTable guildId={guildId} resource="backups" locale={g.locale} caption={title} labels={{ loadMore: d.loadMore, noData: d.noData, loadFailed: d.loadFailed, search: d.search }}
            columns={[{ key: 'createdAt', header: d.cols.time }, { key: 'kind', header: d.cols.kind }, { key: 'status', header: d.cols.status }, { key: 'sizeBytes', header: d.cols.size }, { key: 'note', header: d.cols.note }]} />
        ) : null}
      </ModuleEditor>
    </div>
  );
}
