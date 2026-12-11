'use client';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { AUTOMOD_MODES, HEAT_LIMITS, type AutoModMode, type HeatConfig, type HeatFilters } from '@boundless/shared';
import { Badge, Button, Select, Toggle } from '@/components/ui/primitives';
import type { Dict } from '@/lib/i18n';
import { changedKeys } from '@/lib/dashboard/form';
import { NumField } from './XpSettings';
import { ActionSelect, Check, DurationField, Field, Panel, SoonPanel, Tabs, setIn } from './ProtectionUi';
import { useSubmit } from './useSubmit';

/**
 * The AutoMod page: General settings (status, auto timeouts, heat), Auto lockdown, and the Anti-spam filters in tabs
 * (text, mentions, attachments, links). It edits the `automod` module's heat settings, and switches the `antispam` and
 * `antiwebhook` modules, like the other dashboard pages: every change goes out as a ChangeRequest.
 * The classic rules and the strike ladder stay on the same page, below, in the generic form (`children`).
 */

interface Props {
  guildId: string;
  csrf: string;
  userId: string;
  t: Dict['dash'];
  enabled: boolean;
  antispamEnabled: boolean;
  antiwebhookEnabled: boolean;
  /** The antispam and antiwebhook modules are protected: only the owner or a security role may switch them. */
  protectedLocked: boolean;
  /** Always complete (the server runs it through `normalizeHeatConfig`). */
  config: HeatConfig;
  locked: boolean;
  note?: string;
  children?: ReactNode;
}

type FilterTab = 'text' | 'mentions' | 'attachments' | 'links';
const HEAT_KEYS = ['mode', 'heat', 'autoTimeouts', 'filters', 'autoLockdown'] as const;
const MODE_LABEL: Record<AutoModMode, string> = { heat: 'Heat System', ladder: 'Strike ladder (classic)' };

const pct = (n: number | null, d: number): number => (n === null || !Number.isFinite(n) ? d : n);

export function AutoModSettings(p: Props) {
  const router = useRouter();
  const { t } = p;
  const labels = useMemo(() => ({ pending: t.pending, applied: t.applied, refused: t.refused, failed: t.failed, timeout: t.timeout, refusals: t.refusals as Record<string, string> }), [t]);
  const { submit, busy } = useSubmit(p.guildId, p.csrf, labels);
  const [draft, setDraft] = useState<HeatConfig>(p.config);
  const [enabled, setEnabled] = useState(p.enabled);
  const [antispam, setAntispam] = useState(p.antispamEnabled);
  const [webhooks, setWebhooks] = useState(p.antiwebhookEnabled);
  const [tab, setTab] = useState<FilterTab>('text');
  const saved = JSON.stringify(p.config);
  useEffect(() => { setEnabled(p.enabled); setAntispam(p.antispamEnabled); setWebhooks(p.antiwebhookEnabled); }, [p.enabled, p.antispamEnabled, p.antiwebhookEnabled]);
  useEffect(() => { setDraft(JSON.parse(saved) as HeatConfig); }, [saved]);

  const patch = changedKeys(p.config as unknown as Record<string, unknown>, draft as unknown as Record<string, unknown>);
  const dirty = Object.keys(patch).length > 0 || enabled !== p.enabled || antispam !== p.antispamEnabled || webhooks !== p.antiwebhookEnabled;
  const off = p.locked || busy;
  const protectedOff = p.protectedLocked || busy;
  const heatMode = draft.mode === 'heat';

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function save() {
    let ok = true;
    if (enabled !== p.enabled) ok = (await submit('automod', { kind: 'module.enabled', enabled })) === 'applied';
    if (ok && antispam !== p.antispamEnabled) ok = (await submit('antispam', { kind: 'module.enabled', enabled: antispam })) === 'applied';
    if (ok && webhooks !== p.antiwebhookEnabled) ok = (await submit('antiwebhook', { kind: 'module.enabled', enabled: webhooks })) === 'applied';
    if (ok && Object.keys(patch).length > 0) ok = (await submit('automod', { kind: 'module.config', patch })) === 'applied';
    if (ok) router.refresh();
  }
  const discard = () => { setDraft(p.config); setEnabled(p.enabled); setAntispam(p.antispamEnabled); setWebhooks(p.antiwebhookEnabled); };

  const set = (path: readonly string[], value: unknown): void => setDraft((d) => setIn(d, path, value));
  const c = draft;
  const f = c.filters;
  const dis = off || !heatMode;
  const autoFor = (caps = false): number => (caps ? c.autoTimeouts.capMinutes : c.autoTimeouts.regularMinutes);

  /** The three fields every filter ends with: what happens, and for how long. */
  const punish = (path: readonly string[], p2: { action: HeatFilters['emojis']['action']; durationMinutes: number }, caps = false): ReactNode => (
    <>
      <ActionSelect value={p2.action} disabled={dis} onChange={(v) => set([...path, 'action'], v)} />
      <DurationField value={p2.durationMinutes} autoMinutes={p2.action === 'timeout' ? autoFor(caps) : undefined} disabled={dis || p2.action !== 'timeout'} onChange={(v) => set([...path, 'durationMinutes'], v)} />
    </>
  );
  const heatField = (path: readonly string[], value: number, label = 'Heat Added', hint = 'How much heat one hit adds. A member is punished when their heat reaches the maximum.'): ReactNode => (
    <Field label={label} hint={hint}><NumField label={label} value={value} min={0} max={HEAT_LIMITS.heatPerHitMax} int={false} disabled={dis} onChange={(v) => set(path, pct(v, 0))} /></Field>
  );
  const filterPanel = (title: string, key: 'regularMessage' | 'emojis' | 'newLines' | 'zalgo' | 'suspicion' | 'inactiveChannel' | 'inviteLinks', status: string, extra?: ReactNode) => (
    <Panel title={title}>
      <Field label="Status"><Check label={status} checked={f[key].enabled} disabled={dis} onChange={(v) => set(['filters', key, 'enabled'], v)} /></Field>
      {heatField(['filters', key, 'heat'], f[key].heat)}
      {extra}
      {punish(['filters', key], f[key])}
    </Panel>
  );
  const kindPanel = (title: ReactNode, group: 'mentions' | 'attachments', key: string, sentence: string, kind: { enabled: boolean; heat: number }) => (
    <Panel title={title}>
      <Field label="Status"><Check label={sentence} checked={kind.enabled} disabled={dis} onChange={(v) => set(['filters', group, key, 'enabled'], v)} /></Field>
      {heatField(['filters', group, key, 'heat'], kind.heat)}
    </Panel>
  );

  return (
    <div className="flex flex-col gap-12">
      {p.note ? <p role="note" className="rounded-control border border-info/50 bg-info/5 p-3">{p.note}</p> : null}
      {p.locked ? <p className="rounded-control border border-warn/50 bg-warn/5 p-3">{t.lockedBody}</p> : null}

      {/* ---------------------------------------------------------- general settings */}
      <section aria-label="General settings" className="flex flex-col gap-5">
        <div className="text-center"><p className="text-step--1 uppercase tracking-widest text-muted">AutoMod</p><h2 className="text-step-3 font-bold">General Settings</h2></div>
        {!heatMode ? <p role="note" className="rounded-control border border-info/50 bg-info/5 p-3">The Heat System is off. Pick <strong>Heat System</strong> as the AutoMod Mode to use the auto timeouts, heat settings and filters below. Until then the classic rules and strike ladder (at the bottom of this page) are in charge.</p> : null}
        <div className="grid gap-5 lg:grid-cols-3">
          <Panel title="Status">
            <Field label="AutoMod Status">
              <div className="flex flex-col gap-3">
                <Check label="Use the automod module." checked={enabled} disabled={off} onChange={setEnabled} />
                <hr className="border-line" />
                <Check label="Use the anti spam." checked={antispam} disabled={protectedOff} onChange={setAntispam} hint="The Heat System's filters belong to anti spam, so it has to be on." />
                <Check label="Monitor unwhitelisted webhooks." checked={webhooks} disabled={protectedOff} onChange={setWebhooks} />
              </div>
            </Field>
            <Select label="AutoMod Mode" value={c.mode} disabled={off} options={AUTOMOD_MODES.map((m) => ({ value: m, label: MODE_LABEL[m] }))} onChange={(e) => set(['mode'], e.target.value)} />
            {p.protectedLocked ? <p className="text-step--1 text-muted">Anti spam and webhooks can only be switched by the server owner or a security role.</p> : null}
          </Panel>

          <Panel title="Auto Timeouts">
            <Field label="Status"><Check label="Use the auto timeouts." checked={c.autoTimeouts.enabled} disabled={dis} onChange={(v) => set(['autoTimeouts', 'enabled'], v)} /></Field>
            <DurationField label="Regular Strike Duration" value={c.autoTimeouts.regularMinutes} disabled={dis || !c.autoTimeouts.enabled} onChange={(v) => set(['autoTimeouts', 'regularMinutes'], Math.max(1, v))} />
            <DurationField label="CAP Strike Duration" value={c.autoTimeouts.capMinutes} disabled={dis || !c.autoTimeouts.enabled} onChange={(v) => set(['autoTimeouts', 'capMinutes'], Math.max(1, v))} />
            <hr className="border-line" />
            <Check label="Multiply timeouts." checked={c.autoTimeouts.multiply} disabled={dis || !c.autoTimeouts.enabled} onChange={(v) => set(['autoTimeouts', 'multiply'], v)} hint="Every repeat punishment inside 24 hours lasts longer than the one before." />
            <Field label="Multiplier Percentage" hint="150 makes each repeat one and a half times as long as the one before.">
              <NumField label="Multiplier Percentage" value={c.autoTimeouts.multiplierPercent} min={HEAT_LIMITS.multiplierMinPercent} max={HEAT_LIMITS.multiplierMaxPercent} disabled={dis || !c.autoTimeouts.enabled || !c.autoTimeouts.multiply} onChange={(v) => set(['autoTimeouts', 'multiplierPercent'], pct(v, 150))} />
            </Field>
          </Panel>

          <Panel title="Heat Settings">
            <Field label="Max Heat" hint="The heat a member must reach to be punished."><NumField label="Max Heat" value={c.heat.maxHeat} min={HEAT_LIMITS.maxHeatMin} max={HEAT_LIMITS.maxHeatMax} disabled={dis} onChange={(v) => set(['heat', 'maxHeat'], pct(v, 100))} /></Field>
            <Field label="Heat Degradation (every second)" hint="How much heat every member loses each second, in percent of the maximum."><NumField label="Heat Degradation (every second)" value={c.heat.degradationPerSec} min={0} max={HEAT_LIMITS.degradationMax} int={false} disabled={dis} onChange={(v) => set(['heat', 'degradationPerSec'], pct(v, 5))} /></Field>
            <Field label="Heat reset" hint="Off: a punished member keeps the heat they have, so their next message is punished again.">
              <Check label="Set current heat to 0% after punishment." checked={c.heat.resetAfterPunishment} disabled={dis} onChange={(v) => set(['heat', 'resetAfterPunishment'], v)} />
            </Field>
          </Panel>
        </div>
      </section>

      {/* ---------------------------------------------------------- auto lockdown */}
      <section aria-label="Auto lockdown" className="flex flex-col gap-5">
        <div className="text-center"><h2 className="text-step-2 font-bold uppercase tracking-wide">Auto Lockdown</h2></div>
        <div className="mx-auto w-full max-w-sm">
          <Panel title="General">
            <Field label="Auto Lockdown Status"><Check label="Use the auto lockdown module." checked={c.autoLockdown.enabled} disabled={off} onChange={(v) => set(['autoLockdown', 'enabled'], v)} /></Field>
          </Panel>
        </div>
        <div className="grid gap-5 lg:grid-cols-3">
          <Panel title="Mentions Lockdown">
            <Field label="Mentions Trigger Status"><Check label="Use the mentions auto lockdown trigger." checked={c.autoLockdown.mentions.enabled} disabled={off || !c.autoLockdown.enabled} onChange={(v) => set(['autoLockdown', 'mentions', 'enabled'], v)} /></Field>
            <Field label="Trigger Count" hint="This many mentions in the whole server start a lockdown."><NumField label="Trigger Count" value={c.autoLockdown.mentions.count} min={2} max={HEAT_LIMITS.lockdownMentionsMax} disabled={off || !c.autoLockdown.enabled} onChange={(v) => set(['autoLockdown', 'mentions', 'count'], pct(v, 50))} /></Field>
            <Field label="Trigger Count History" hint="...inside this many seconds."><NumField label="Trigger Count History (seconds)" value={c.autoLockdown.mentions.windowSec} min={1} max={HEAT_LIMITS.lockdownWindowMaxSec} disabled={off || !c.autoLockdown.enabled} onChange={(v) => set(['autoLockdown', 'mentions', 'windowSec'], pct(v, 3))} /></Field>
            <p className="text-step--1 text-muted">The lockdown itself (what it locks, for how long) is set on the Anti-raid page.</p>
          </Panel>
          <SoonPanel title="Strikes Lockdown" />
          <SoonPanel title="Joinraid Lockdown" />
        </div>
      </section>

      {/* ---------------------------------------------------------- anti spam filters */}
      <section aria-label="Anti spam filters" className="flex flex-col gap-5">
        <div className="text-center"><p className="text-step--1 uppercase tracking-widest text-muted">Anti spam</p><h2 className="text-step-3 font-bold">Filters</h2></div>
        {!antispam ? <p role="note" className="rounded-control border border-warn/50 bg-warn/5 p-3 text-center">Anti spam is off, so these filters do nothing. Switch it on in the Status panel above.</p> : null}
        <div className="flex justify-center"><Tabs value={tab} onChange={setTab} items={[{ id: 'text', label: 'Text Message Filters' }, { id: 'mentions', label: 'Mention Filters' }, { id: 'attachments', label: 'Attachment Filters' }, { id: 'links', label: 'Link Filters' }]} /></div>

        {tab === 'text' ? (
          <div className="grid gap-5 lg:grid-cols-3">
            {filterPanel('Regular Message', 'regularMessage', 'Consider normal messages.')}
            <Panel title="Similar Message">
              <Field label="Status"><Check label="Consider similar messages." checked={f.similarMessage.enabled} disabled={dis} onChange={(v) => set(['filters', 'similarMessage', 'enabled'], v)} /></Field>
              {heatField(['filters', 'similarMessage', 'heat'], f.similarMessage.heat)}
              <Field label="Similarity Ratio" hint="How alike two messages in a row must be, from 0.1 to 1."><NumField label="Similarity Ratio" value={f.similarMessage.ratio} min={0.1} max={1} int={false} step={0.05} disabled={dis} onChange={(v) => set(['filters', 'similarMessage', 'ratio'], pct(v, 0.8))} /></Field>
              {punish(['filters', 'similarMessage'], f.similarMessage)}
            </Panel>
            {filterPanel('Emojis', 'emojis', 'Consider emojis in messages.')}
            {filterPanel('New Lines', 'newLines', 'Consider newlines in messages.')}
            {filterPanel('Zalgo', 'zalgo', 'Consider zalgo characters in messages.')}
            <Panel title="Characters">
              <Field label="Status"><Check label="Consider characters in messages." checked={f.characters.enabled} disabled={dis} onChange={(v) => set(['filters', 'characters', 'enabled'], v)} /></Field>
              <Field label="Heat Added (LOWERCASE)" hint="Heat for every lowercase letter."><NumField label="Heat Added (LOWERCASE)" value={f.characters.lowerHeat} min={0} max={100} int={false} step={0.01} disabled={dis} onChange={(v) => set(['filters', 'characters', 'lowerHeat'], pct(v, 0.08))} /></Field>
              <Field label="Heat Added (UPPERCASE)" hint="Heat for every capital letter. Shouting uses the CAP strike duration."><NumField label="Heat Added (UPPERCASE)" value={f.characters.upperHeat} min={0} max={100} int={false} step={0.01} disabled={dis} onChange={(v) => set(['filters', 'characters', 'upperHeat'], pct(v, 0.12))} /></Field>
              {punish(['filters', 'characters'], f.characters, true)}
            </Panel>
            {filterPanel('Suspicion', 'suspicion', 'Consider messages sent by suspicious members.')}
            {filterPanel('Inactive Channel', 'inactiveChannel', 'Consider messages in an inactive channel.', (
              <Field label="Inactive messages" hint="A channel with this many messages or fewer in the last hour counts as inactive."><NumField label="Inactive messages" value={f.inactiveChannel.inactiveMessages} min={1} max={HEAT_LIMITS.inactiveMessagesMax} disabled={dis} onChange={(v) => set(['filters', 'inactiveChannel', 'inactiveMessages'], pct(v, 10))} /></Field>
            ))}
          </div>
        ) : null}

        {tab === 'mentions' ? (
          <div className="flex flex-col gap-5">
            <div className="mx-auto w-full max-w-sm">
              <Panel title="General">
                <Field label="Status"><Check label="Consider mentions found in messages." checked={f.mentions.enabled} disabled={dis} onChange={(v) => set(['filters', 'mentions', 'enabled'], v)} /></Field>
                {punish(['filters', 'mentions'], f.mentions)}
                <Field label="Hour Cap" hint="More pings than this in one hour are punished at once, whatever the heat."><NumField label="Hour Cap (pings)" value={f.mentions.hourCap} min={1} max={HEAT_LIMITS.hourCapMax} disabled={dis} onChange={(v) => set(['filters', 'mentions', 'hourCap'], pct(v, 20))} /></Field>
              </Panel>
            </div>
            <div className="grid gap-5 lg:grid-cols-3">
              {kindPanel('@User Mentions', 'mentions', 'user', 'Consider @user mentions.', f.mentions.user)}
              {kindPanel('@Role Mentions', 'mentions', 'role', 'Consider @role mentions.', f.mentions.role)}
              {kindPanel('@Everyone Mentions', 'mentions', 'everyone', 'Consider @everyone or @here mentions.', f.mentions.everyone)}
            </div>
          </div>
        ) : null}

        {tab === 'attachments' ? (
          <div className="grid gap-5 lg:grid-cols-3">
            <Panel title="General">
              <Field label="Status"><Check label="Consider attachments found in messages." checked={f.attachments.enabled} disabled={dis} onChange={(v) => set(['filters', 'attachments', 'enabled'], v)} /></Field>
              {punish(['filters', 'attachments'], f.attachments)}
            </Panel>
            {kindPanel('Embeds', 'attachments', 'embeds', 'Consider embed messages.', f.attachments.embeds)}
            {kindPanel('Images', 'attachments', 'images', 'Consider image messages.', f.attachments.images)}
            {kindPanel('Files', 'attachments', 'files', 'Consider file messages.', f.attachments.files)}
            {kindPanel('Links', 'attachments', 'links', 'Consider links in messages.', f.attachments.links)}
            {kindPanel('Stickers', 'attachments', 'stickers', 'Consider stickers in messages.', f.attachments.stickers)}
          </div>
        ) : null}

        {tab === 'links' ? (
          <div className="grid gap-5 lg:grid-cols-3">
            {filterPanel('Invite Links', 'inviteLinks', 'Track invite links of other servers sent in the server.')}
            <Panel title="Malicious Links">
              <Field label="Status">
                <div className="flex flex-col gap-3">
                  <Check label="Detect bad websites found in messages." checked={f.maliciousLinks.badWebsites} disabled={dis} onChange={(v) => set(['filters', 'maliciousLinks', 'badWebsites'], v)} />
                  <Check label="Detect Nitro/Steam scam links found in messages." checked={f.maliciousLinks.scamLinks} disabled={dis} onChange={(v) => set(['filters', 'maliciousLinks', 'scamLinks'], v)} />
                </div>
              </Field>
              {heatField(['filters', 'maliciousLinks', 'heat'], f.maliciousLinks.heat)}
              {punish(['filters', 'maliciousLinks'], f.maliciousLinks)}
            </Panel>
            <Panel title="NSFW Links">
              <Field label="Status">
                <div className="flex flex-col gap-3">
                  <Check label="Detect NSFW websites sent in messages." checked={f.nsfwLinks.detect} disabled={dis} onChange={(v) => set(['filters', 'nsfwLinks', 'detect'], v)} />
                  <Check label="Crawl shortener links to detect NSFW websites." checked={f.nsfwLinks.crawlShorteners} disabled={dis || !f.nsfwLinks.detect} onChange={(v) => set(['filters', 'nsfwLinks', 'crawlShorteners'], v)} hint="Boundless asks a link shortener where it leads (one step, no page is opened)." />
                </div>
              </Field>
              {heatField(['filters', 'nsfwLinks', 'heat'], f.nsfwLinks.heat)}
              {punish(['filters', 'nsfwLinks'], f.nsfwLinks)}
              <p className="text-step--1 text-muted">Matches well-known adult sites. Add other domains with the <em>links</em> rule below.</p>
            </Panel>
          </div>
        ) : null}
      </section>

      {/* ---------------------------------------------------------- classic rules and the ladder */}
      {p.children ? (
        <details className="rounded-panel border border-line bg-surface p-5">
          <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-step-1 font-semibold">Classic rules and strike ladder <Badge tone="neutral">Advanced</Badge></summary>
          <p className="mb-6 mt-2 text-muted">Bad words, link lists, image scanning, exemptions, the log channel and the strike ladder. In Heat mode the heat filters replace the spam, duplicate, mention, invite, phishing, capitals, emoji and zalgo rules; everything else here keeps working.</p>
          {p.children}
        </details>
      ) : null}

      {dirty ? (
        <div role="region" aria-label={t.unsaved} className="fixed inset-x-0 bottom-0 z-40 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-5 py-3 shadow-lg">
          <p className="font-semibold">{t.unsaved}</p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={discard} disabled={busy}>{t.discard}</Button>
            <Button variant="primary" onClick={() => void save()} loading={busy} disabled={busy || (p.locked && enabled !== p.enabled)}>{busy ? t.saving : t.save}</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
