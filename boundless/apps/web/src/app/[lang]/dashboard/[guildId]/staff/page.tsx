import { AccessManager } from '@/components/dashboard/AccessManager';
import { loadGuildPage } from '@/lib/dashboard/server';

export default async function StaffPage({ params }: { params: Promise<{ lang: string; guildId: string }> }) {
  const { lang, guildId } = await params; const g = await loadGuildPage(lang, guildId);
  return <div className="flex flex-col gap-6"><h1 className="text-step-3 font-bold">{g.t.dash.staff}</h1><AccessManager guildId={guildId} csrf={g.csrf} t={g.t.dash} isOwner={g.access.isOwner} /></div>;
}
