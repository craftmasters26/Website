import { ModuleEditor } from '@/components/dashboard/ModuleEditor';
import { PageHeader } from '@/components/dashboard/ui';
import { ErrorState } from '@/components/ui/primitives';
import { loadGuildPage } from '@/lib/dashboard/server';
import { moduleTree } from '@/lib/dashboard/schema';

export default async function SettingsPage({ params }: { params: Promise<{ lang: string; guildId: string }> }) {
  const { lang, guildId } = await params; const g = await loadGuildPage(lang, guildId); const d = g.t.dash;
  if (!g.settings) return <ErrorState title={d.unavailable} body="" />;
  const dir = await g.deps.bot.directory(guildId);
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={d.settings} description={d.pageIntro.settings} />
      <ModuleEditor guildId={guildId} csrf={g.csrf} userId={g.userId} t={d} target="core" module="core" title={d.settings} enabled config={g.settings.core} tree={moduleTree('core')} directory={dir.ok ? dir.data : null} locked={false} usage={[]} />
    </div>
  );
}
