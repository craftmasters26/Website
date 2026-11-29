import { ResourceTable } from '@/components/dashboard/ResourceTable';
import { loadGuildPage } from '@/lib/dashboard/server';

export default async function LogsPage({ params }: { params: Promise<{ lang: string; guildId: string }> }) {
  const { lang, guildId } = await params; const g = await loadGuildPage(lang, guildId); const d = g.t.dash;
  return (
    <div className="flex flex-col gap-6"><h1 className="text-step-3 font-bold">{d.logs}</h1>
      <ResourceTable guildId={guildId} resource="logs" locale={g.locale} caption={d.logs} labels={{ loadMore: d.loadMore, noData: d.noData, loadFailed: d.loadFailed, search: d.search }}
        columns={[{ key: 'createdAt', header: d.cols.time }, { key: 'module', header: d.cols.module }, { key: 'action', header: d.cols.action }, { key: 'actorId', header: d.cols.actor }]} />
    </div>
  );
}
