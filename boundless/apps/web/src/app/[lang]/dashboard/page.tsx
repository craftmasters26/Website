import type { Metadata } from 'next';
import { SignOut } from '@/components/dashboard/SignOut';
import { PageBody, PageHeader } from '@/components/marketing/Page';
import { Card, EmptyState, ErrorState } from '@/components/ui/primitives';
import { buttonClass } from '@/lib/buttonClass';
import { loadGuildLists, refreshGuilds } from '@/lib/api/handlers';
import { getPageSession } from '@/lib/auth/server';
import type { GuildView } from '@/lib/auth/guilds';
import { withBase } from '@/lib/basePath';
import { fill, getDict } from '@/lib/i18n';
import { localeFrom, type LangParams } from '@/lib/page';
import { pagePath } from '@/lib/site';

export const metadata: Metadata = { title: 'Dashboard | Boundless', robots: { index: false, follow: false } };

function Server({ guild, href, action, primary }: { guild: GuildView; href: string; action: string; primary?: boolean }) {
  return (
    <li>
      <Card className="flex h-full flex-col items-center gap-3 text-center">
        {guild.iconUrl
          ? <img src={guild.iconUrl} alt="" width={72} height={72} className="h-[72px] w-[72px] rounded-full" />
          : <span aria-hidden className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-raised text-step-2 font-bold">{guild.name.slice(0, 1).toUpperCase()}</span>}
        <span className="w-full truncate font-semibold">{guild.name}</span>
        <a className={buttonClass(primary ? 'primary' : 'secondary', 'sm', 'mt-auto')} href={href}>{action}</a>
      </Card>
    </li>
  );
}

const GRID = 'mt-4 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4';

/** The server picker: sign in with Discord, then choose a server to set up or one to add the bot to. */
export default async function Servers({ params, searchParams }: LangParams & { searchParams: Promise<{ error?: string }> }) {
  const locale = await localeFrom(params);
  const t = getDict(locale);
  const a = t.auth;
  const s = await getPageSession();
  if (!s) {
    const { error } = await searchParams;
    return (
      <>
        <PageHeader title={a.loginTitle} intro={a.loginIntro} />
        <PageBody>
          {error ? <p role="alert" className="mb-4 text-danger">{error === 'denied' ? a.errorDenied : a.errorFailed}</p> : null}
          <a className={buttonClass('primary', 'lg')} href={withBase(`/api/auth/login?returnTo=${encodeURIComponent(pagePath(locale, 'dashboard'))}`)}>{a.loginButton}</a>
        </PageBody>
      </>
    );
  }
  // A server added a moment ago should show up on reload (the refresh is rate limited inside).
  const session = await refreshGuilds(s.deps, { id: s.id, session: s.session, setCookie: null });
  const lists = await loadGuildLists(s.deps, session);
  return (
    <>
      <PageHeader title={a.manageTitle} intro={a.manageIntro} />
      <PageBody>
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted">{fill(a.signedInAs, { name: session.username })}</p>
          <SignOut csrf={session.csrf} labels={{ logout: a.logout, logoutAll: a.logoutAll }} />
        </div>
        {!lists ? <ErrorState title={a.unavailable} body="" /> : (
          <>
            {lists.manageable.length === 0 ? <EmptyState title={a.noServers} body="" /> : (
              <ul className={GRID}>{lists.manageable.map((g) => <Server key={g.id} guild={g} href={pagePath(locale, `dashboard/${g.id}`)} action={a.manage} primary />)}</ul>
            )}
            {lists.invitable.length > 0 ? (
              <section className="mt-12">
                <h2 className="text-step-2">{a.inviteTitle}</h2><p className="text-muted">{a.inviteIntro}</p>
                <ul className={GRID}>{lists.invitable.map((g) => <Server key={g.id} guild={g} href={g.inviteUrl} action={a.invite} />)}</ul>
              </section>
            ) : null}
          </>
        )}
      </PageBody>
    </>
  );
}
