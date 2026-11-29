import { ModuleEditor } from '@/components/dashboard/ModuleEditor';
import { ErrorState } from '@/components/ui/primitives';
import { loadGuildPage } from '@/lib/dashboard/server';
import { CoreConfigSchema, describeConfigFields } from '@boundless/shared';

export default async function SettingsPage({ params }: { params: Promise<{ lang: string; guildId: string }> }) {
  const { lang, guildId } = await params; const g = await loadGuildPage(lang, guildId); const d = g.t.dash;
  if (!g.settings) return <ErrorState title={d.unavailable} body="" />;
  const { fields } = describeConfigFields(CoreConfigSchema, g.settings.core);
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-step-3 font-bold">{d.settings}</h1>
      <ModuleEditor guildId={guildId} csrf={g.csrf} t={d} target="core" module="core" title={d.settings} enabled config={g.settings.core} fields={fields} complex={[]} locked={false} usage={[]} />
    </div>
  );
}
