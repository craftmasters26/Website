import { ResourceTable } from '@/components/dashboard/ResourceTable';
import { loadGuildPage } from '@/lib/dashboard/server';

export default async function SanctionsPage({ params }: { params: Promise<{ lang: string; guildId: string }> }) {
  const { lang, guildId } = await params; const g = await loadGuildPage(lang, guildId); const d = g.t.dash;
  return (
    <div className="flex flex-col gap-6"><h1 className="text-step-3 font-bold">{d.sanctions}</h1>
      <ResourceTable guildId={guildId} resource="sanctions" locale={g.locale} caption={d.sanctions} filter={{ param: 'userId', label: d.userId }} labels={{ loadMore: d.loadMore, noData: d.noData, loadFailed: d.loadFailed, search: d.search }}
        columns={[{ key: 'createdAt', header: d.cols.time }, { key: 'type', header: d.cols.type }, { key: 'userId', header: d.cols.user }, { key: 'moderatorId', header: d.cols.actor }, { key: 'reason', header: d.cols.reason }]} />
    </div>
  );
}
