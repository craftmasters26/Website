import { notFound } from 'next/navigation';
import { LIMITS, LIMIT_LABELS, normalizeGuardSettings, normalizeHeatConfig, normalizeLoggingSettings, normalizeXpConfig } from '@boundless/shared';
import { ResourceTable } from '@/components/dashboard/ResourceTable';
import { EmbedBuilder } from '@/components/dashboard/EmbedBuilder';
import { ModuleEditor, type UsageRow } from '@/components/dashboard/ModuleEditor';
import { XpSettings } from '@/components/dashboard/XpSettings';
import { GiveawaySettings } from '@/components/dashboard/GiveawaySettings';
import { normalizeGiveawaysConfig } from '@boundless/shared/giveaways';
import { LoggingSettings } from '@/components/dashboard/LoggingSettings';
import { AutoModSettings } from '@/components/dashboard/AutoModSettings';
import { AntiNukeSettings } from '@/components/dashboard/AntiNukeSettings';
import { PageHeader } from '@/components/dashboard/ui';
import { ErrorState } from '@/components/ui/primitives';
import { hideKeys, moduleTree } from '@/lib/dashboard/schema';
import { moduleLocked } from '@/lib/dashboard/lock';
import { SECTIONS, SOCIAL_SOURCES, getPage, pickTitle } from '@/lib/dashboard/registry';
import { loadGuildPage } from '@/lib/dashboard/server';
import { usageFromConfig } from '@/lib/usage';
import { pagePath } from '@/lib/site';

export default async function ModulePage({ params }: { params: Promise<{ lang: string; guildId: string; module: string }> }) {
  const { lang, guildId, module } = await params;
  const page = getPage(module);
  if (!page || page.kind === 'leaderboard') return notFound();
  const g = await loadGuildPage(lang, guildId);
  const d = g.t.dash;
  if (!g.settings) return <ErrorState title={d.unavailable} body="" />;
  const entry = g.settings.modules[page.module] ?? { enabled: false, config: {} };
  const dir = await g.deps.bot.directory(guildId);
  const notes = d.publishNotes as Record<string, string | undefined>;
  const counted = usageFromConfig(g.settings).items;
  const usage: UsageRow[] = page.kind === 'social'
    ? SOCIAL_SOURCES.map((s) => ({ label: pickTitle(s.title, g.locale), used: null, max: LIMITS.socialAlertsPerSource }))
    : (page.limits ?? []).map((f) => ({ label: LIMIT_LABELS[f], used: counted.find((c) => c.feature === f)?.used ?? null, max: LIMITS[f] }));
  const title = pickTitle(page.title, g.locale);
  const eyebrow = pickTitle(SECTIONS.find((x) => x.id === page.section)?.title ?? page.title, g.locale);
  const color = typeof entry.config.defaultColor === 'string' ? entry.config.defaultColor : '#5B8CFF';
  if (page.id === 'xp') {
    // The leveling page has its own layout (cards for formula, XP sources, boosters, restrictions...) instead of the generic form.
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={title} eyebrow={eyebrow} />
        <XpSettings key={page.id} guildId={guildId} csrf={g.csrf} userId={g.userId} t={d} enabled={entry.enabled} config={normalizeXpConfig(entry.config)} tree={moduleTree('xp')}
          directory={dir.ok ? dir.data : null} locked={moduleLocked(page.module, g.access)} isOwner={g.access.isOwner} note={notes[page.module]}
          leaderboardHref={pagePath(g.locale, `leaderboard/id/${guildId}`)} leaderboardSettingsHref={`${g.base}/leaderboard`} />
      </div>
    );
  }
  if (page.id === 'giveaways') {
    // Giveaways have their own page: server settings, the message counter, templates and the full "create giveaway" form.
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={title} eyebrow={eyebrow} />
        <GiveawaySettings key={page.id} guildId={guildId} csrf={g.csrf} t={d} enabled={entry.enabled} config={normalizeGiveawaysConfig(entry.config)}
          directory={dir.ok ? dir.data : null} locked={moduleLocked(page.module, g.access)} note={notes[page.module]} />
      </div>
    );
  }
  if (page.id === 'logging') {
    // Logging has its own page: log types with a channel each, and a checkbox per server event.
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={title} eyebrow={eyebrow} />
        <LoggingSettings key={page.id} guildId={guildId} csrf={g.csrf} userId={g.userId} t={d} enabled={entry.enabled} config={normalizeLoggingSettings(entry.config)}
          directory={dir.ok ? dir.data : null} locked={moduleLocked(page.module, g.access)} note={notes[page.module]} />
      </div>
    );
  }
  if (page.id === 'automod' || page.id === 'antinuke') {
    // Protection pages with their own layout. The settings they do not draw (classic rules, strike ladder, burst thresholds) stay in the generic form below them.
    const isAuto = page.id === 'automod';
    const hidden = isAuto ? ['mode', 'heat', 'autoTimeouts', 'filters', 'autoLockdown'] : ['limits', 'detectPrunes', 'guardVanity', 'quarantine'];
    const classic = (
      <ModuleEditor key={`${page.id}-classic`} guildId={guildId} csrf={g.csrf} userId={g.userId} t={d} target="module" module={page.module} title={title} enabled={entry.enabled} config={entry.config}
        tree={hideKeys(moduleTree(page.module), hidden)} directory={dir.ok ? dir.data : null} locked={moduleLocked(page.module, g.access)} usage={usage} compact />
    );
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={title} eyebrow={eyebrow} />
        {isAuto ? (
          <AutoModSettings key={page.id} guildId={guildId} csrf={g.csrf} userId={g.userId} t={d} enabled={entry.enabled} config={normalizeHeatConfig(entry.config)}
            antispamEnabled={g.settings.modules.antispam?.enabled === true} antiwebhookEnabled={g.settings.modules.antiwebhook?.enabled === true}
            protectedLocked={moduleLocked('antispam', g.access)} locked={moduleLocked(page.module, g.access)} note={notes[page.module]}>{classic}</AutoModSettings>
        ) : (
          <AntiNukeSettings key={page.id} guildId={guildId} csrf={g.csrf} userId={g.userId} t={d} enabled={entry.enabled} config={normalizeGuardSettings(entry.config)}
            locked={moduleLocked(page.module, g.access)} note={notes[page.module]}>{classic}</AntiNukeSettings>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={title} eyebrow={eyebrow} description={page.kind === 'social' ? `${d.socialIntro} ${d.socialPending}` : undefined} />
      <ModuleEditor key={page.id} guildId={guildId} csrf={g.csrf} userId={g.userId} t={d} target="module" module={page.module} title={title} enabled={entry.enabled} config={entry.config}
        tree={moduleTree(page.module)} directory={dir.ok ? dir.data : null} note={notes[page.module]} locked={moduleLocked(page.module, g.access)} usage={usage}>
        {page.kind === 'embeds' ? <EmbedBuilder t={d} defaultColor={color} /> : null}
        {page.id === 'backups' ? (
          <ResourceTable guildId={guildId} resource="backups" locale={g.locale} caption={title} labels={{ loadMore: d.loadMore, noData: d.noData, loadFailed: d.loadFailed, search: d.search, retry: d.retry }}
            columns={[{ key: 'createdAt', header: d.cols.time }, { key: 'kind', header: d.cols.kind }, { key: 'status', header: d.cols.status }, { key: 'sizeBytes', header: d.cols.size }, { key: 'note', header: d.cols.note }]} />
        ) : null}
      </ModuleEditor>
    </div>
  );
}
