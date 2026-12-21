import { AccessManager } from '@/components/dashboard/AccessManager';
import { PageHeader } from '@/components/dashboard/ui';
import { loadGuildPage } from '@/lib/dashboard/server';

export default async function StaffPage({ params }: { params: Promise<{ lang: string; guildId: string }> }) {
  const { lang, guildId } = await params; const g = await loadGuildPage(lang, guildId);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={g.t.dash.staff} description={g.t.dash.staffIntro} />
      <AccessManager guildId={guildId} csrf={g.csrf} t={g.t.dash} isOwner={g.access.isOwner} />
    </div>
  );
}
