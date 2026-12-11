import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ServerAppealForm } from '@/components/marketing/ServerAppealForm';
import { PageBody, PageHeader } from '@/components/marketing/Page';
import { buttonClass } from '@/lib/buttonClass';
import { localeFrom } from '@/lib/page';
import { getPageSession } from '@/lib/auth/server';
import { pagePath } from '@/lib/site';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Appeal a ban', robots: { index: false, follow: false } };

export default async function ServerAppeal({ params }: { params: Promise<{ lang: string; guildId: string }> }) {
  const { guildId } = await params;
  const locale = await localeFrom(params);
  if (!/^\d{17,20}$/.test(guildId)) notFound();
  const here = pagePath(locale, `appeal/server/${guildId}`);
  const s = await getPageSession();
  return (
    <>
      <PageHeader title="Appeal a ban" intro="Ask the moderators of the server to lift your ban. Sign in with Discord so they know the appeal is really yours." />
      <PageBody>
        {s ? <ServerAppealForm serverId={guildId} csrf={s.session.csrf} serverName={s.session.guilds.find((g) => g.id === guildId)?.name ?? 'the server'} />
          : <Link className={buttonClass('primary', 'lg')} href={`/api/auth/login?returnTo=${encodeURIComponent(here)}`}>Sign in with Discord</Link>}
      </PageBody>
    </>
  );
}
