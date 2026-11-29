import { notFound, redirect } from 'next/navigation';
import { LeaderboardSettings } from '@/components/dashboard/LeaderboardSettings';
import { PageBody, PageHeader } from '@/components/marketing/Page';
import { ErrorState } from '@/components/ui/primitives';
import { authorizeGuild } from '@/lib/api/handlers';
import { getPageSession } from '@/lib/auth/server';
import { getDict } from '@/lib/i18n';
import { localeFrom } from '@/lib/page';
import { SITE_URL, pagePath } from '@/lib/site';
import { DEFAULT_LEADERBOARD_SETTINGS, type LeaderboardSettingsView } from '@boundless/shared/leaderboard';
import { z } from 'zod';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  const t = getDict(await localeFrom(params));
  return { title: t.leaderboard.settings.title, robots: { index: false, follow: false } };
}

const Settings = z.object({ isPublic: z.boolean(), vanitySlug: z.string().nullable(), joinInvite: z.string().nullable(), showJoin: z.boolean() });

export default async function LeaderboardSettingsPage({ params }: { params: Promise<{ lang: string; guildId: string }> }) {
  const { guildId } = await params;
  const locale = await localeFrom(params);
  const t = getDict(locale);
  const s = await getPageSession();
  if (!s) redirect(`/api/auth/login?returnTo=${encodeURIComponent(pagePath(locale, `dashboard/${guildId}/leaderboard`))}`);
  const gate = await authorizeGuild(s.deps, s.session, guildId);
  if (!gate.ok) { if (gate.status === 404) notFound(); return <div className="mx-auto max-w-page px-5 py-16"><ErrorState title={t.auth.manageTitle} body={t.auth.unavailable} /></div>; }
  const r = await s.deps.bot.resource(guildId, 'leaderboard', {});
  const parsed = r.ok ? Settings.safeParse(r.data) : null;
  const initial: LeaderboardSettingsView = parsed?.success ? parsed.data : DEFAULT_LEADERBOARD_SETTINGS; // only used when the settings loaded
  return (
    <>
      <PageHeader title={t.leaderboard.settings.title} intro={t.leaderboard.settings.intro} />
      <PageBody>
        {!r.ok || !parsed?.success ? <ErrorState title={t.leaderboard.unavailableTitle} body={t.leaderboard.unavailableBody} /> : (
          <LeaderboardSettings guildId={guildId} csrf={s.session.csrf} initial={initial} t={t.leaderboard.settings} origin={SITE_URL} publicPath={pagePath(locale, 'leaderboard')} />
        )}
      </PageBody>
    </>
  );
}
