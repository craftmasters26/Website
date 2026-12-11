'use client';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  LOG_EVENT_CATEGORIES,
  LOG_LIMITS,
  LOG_TYPE_CATEGORIES,
  createTranslator,
  kindsOfCategory,
  type LogCategory,
  type LogEventCategory,
  type LogEventKind,
  type LogTypeCategory,
  type LoggingSettings as Settings,
  type MessageKey,
} from '@boundless/shared';
import { FeatureRow } from '@/components/ui/FeatureRow';
import { Badge, Button, Toggle } from '@/components/ui/primitives';
import type { Dict } from '@/lib/i18n';
import { changedKeys, channelChoices, roleChoices, type Directory } from '@/lib/dashboard/form';
import { Card, ChipPicker, Group, IdSelect, ToggleCard } from './XpSettings';
import { useSubmit } from './useSubmit';

/**
 * The Logging page. Two parts, like the bot's `/logs` command:
 *  - "Log types": modules that write their own entries (reports, appeals, AutoMod, anti-nuke...). Each has a switch and a channel.
 *  - "Server events": every event Boundless can log, grouped. Each group has a switch and a channel, and every event in it has
 *    a checkbox of its own.
 * It edits the same `logging` module config as the generic form; every change goes out as a ChangeRequest.
 */

interface Props {
  guildId: string;
  csrf: string;
  userId: string;
  t: Dict['dash'];
  enabled: boolean;
  /** Always complete (the server runs it through `normalizeLoggingSettings`). */
  config: Settings;
  directory: Directory | null;
  locked: boolean;
  note?: string;
}

const TEXT = {
  title: 'Event logging',
  typesTitle: 'Log types',
  typesDesc: 'Add a channel for each kind of log you want. A type with no channel sends to the main log channel (Settings), except reports and appeals, which need a channel of their own.',
  eventsTitle: 'Server events',
  eventsDesc: 'Choose which events are logged. A group can be sent to its own channel; without one it uses the main log channel.',
  channel: 'Channel',
  mainChannel: 'Main log channel',
  needsChannel: 'Pick a channel or this type will not work.',
  all: 'Select all',
  none: 'Select none',
  selected: '{n} of {total} on',
  ignoreTitle: 'Ignore lists',
  ignoreDesc: 'Events from these channels, from members with these roles, and from bots are not logged.',
  ignoredChannels: 'Ignored channels',
  ignoredRoles: 'Ignored roles',
  ignoreBots: 'Ignore events caused by bots',
  ignoreBotsDesc: 'Messages sent or deleted by bots are left out.',
  auditNote: 'Prune, permission overwrites, pins, webhooks, scheduled events and voice disconnects come from the audit log. Boundless needs the View Audit Log permission to log them.',
} as const;

const TYPE_TEXT: Record<LogTypeCategory, { title: string; desc: string }> = {
  reports: { title: 'Reports', desc: 'Message reports by your members will go to this channel where you and your moderators can interact and deal with them (right-click a message, then Apps, then Report message).' },
  appeals: { title: 'Appeals', desc: 'Ban/timeout appeals will be sent to this channel where you and moderators can approve, deny, or deny and blacklist.' },
  automod: { title: 'Automod logs', desc: "All of Boundless's AutoMod actions will be sent to this channel." },
  antinuke: { title: 'Antinuke logs', desc: "All of Boundless's anti-nuke actions will be sent to this channel." },
  verification: { title: 'Verification logs', desc: "All of Boundless's verification results will be sent to this channel." },
  joingate: { title: 'Joingate logs', desc: "Logs of Boundless's join filters (new accounts turned away) will go to this channel." },
  joinraid: { title: 'Joinraid logs', desc: 'Join raid triggers and results will be sent to this channel.' },
  panic: { title: 'Panic mode logs', desc: 'Lockdowns started by hand with /lockdown, and their results, will be sent to this channel.' },
  modcommands: { title: "Moderation commands' logs", desc: 'Results of moderation actions by your moderators using Boundless commands (ban, kick, timeout, purge...).' },
};
const NEEDS_CHANNEL: readonly LogCategory[] = ['reports', 'appeals'];

const GROUP_TEXT: Record<LogEventCategory, string> = {
  messages: 'Messages',
  members: 'Members',
  roles: 'Roles',
  channels: 'Channels and threads',
  voice: 'Voice',
  invites: 'Invites',
  bans: 'Bans',
  webhooks: 'Webhooks',
  emojis: 'Emojis and stickers',
  server: 'Server and scheduled events',
  bots: 'Bots',
  config: 'Boundless settings',
};

const en = createTranslator('en');
const eventLabel = (kind: LogEventKind): string => en(`log.event.${kind}` as MessageKey);

export function LoggingSettings(p: Props) {
  const router = useRouter();
  const { t } = p;
  const labels = useMemo(() => ({ pending: t.pending, applied: t.applied, refused: t.refused, failed: t.failed, timeout: t.timeout, refusals: t.refusals as Record<string, string> }), [t]);
  const { submit, busy } = useSubmit(p.guildId, p.csrf, labels);
  const [draft, setDraft] = useState<Settings>(p.config);
  const [enabled, setEnabled] = useState(p.enabled);
  const saved = JSON.stringify(p.config);
  useEffect(() => { setEnabled(p.enabled); }, [p.enabled]);
  useEffect(() => { setDraft(JSON.parse(saved) as Settings); }, [saved]);

  const patch = changedKeys(p.config as unknown as Record<string, unknown>, draft as unknown as Record<string, unknown>);
  const dirty = Object.keys(patch).length > 0 || enabled !== p.enabled;
  const off = p.locked || busy;
  const missingChannel = NEEDS_CHANNEL.filter((c) => draft.categories[c].enabled && !draft.categories[c].channelId);
  const blocked = p.locked;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function save() {
    let ok = true;
    if (enabled !== p.enabled) ok = (await submit('logging', { kind: 'module.enabled', enabled })) === 'applied';
    if (ok && Object.keys(patch).length > 0) ok = (await submit('logging', { kind: 'module.config', patch })) === 'applied';
    if (ok) router.refresh();
  }
  const discard = () => { setDraft(p.config); setEnabled(p.enabled); };

  const setRoute = (c: LogCategory, part: Partial<Settings['categories'][LogCategory]>): void =>
    setDraft((d) => ({ ...d, categories: { ...d.categories, [c]: { ...d.categories[c], ...part } } }));
  /** Only "off" is kept in the map: a kind that is missing is on. */
  const setKinds = (kinds: readonly LogEventKind[], on: boolean): void =>
    setDraft((d) => {
      const events = { ...d.events };
      for (const k of kinds) if (on) delete events[k]; else events[k] = false;
      return { ...d, events };
    });

  const dir = p.directory;
  const textChannels = dir ? channelChoices(dir, 'text') : null;
  const anyChannels = dir ? channelChoices(dir, 'any') : null;
  const roles = dir ? roleChoices(dir) : null;

  return (
    <div className="flex flex-col gap-10">
      <section aria-label={t.moduleOn}>
        <FeatureRow label={TEXT.title} description={p.locked ? t.lockedBody : 'Turns the server-event logs on. The log types below work on their own.'} status={enabled ? { kind: 'enabled' } : { kind: 'disabled' }} locked={p.locked}
          labels={{ enabled: t.on, disabled: t.off, usage: '{used} / {max}', locked: t.locked }}
          control={<Toggle checked={enabled} onChange={setEnabled} label={t.moduleOn} hideLabel disabled={p.locked || busy} />} />
      </section>
      {p.note ? <p role="note" className="rounded-control border border-info/50 bg-info/5 p-3">{p.note}</p> : null}
      {p.directory ? null : <p className="text-step--1 text-warn">{t.noDirectory}</p>}

      {/* ---------------------------------------------------------- log types */}
      <Group title={TEXT.typesTitle} desc={TEXT.typesDesc}>
        <div className="grid gap-4 lg:grid-cols-2">
          {LOG_TYPE_CATEGORIES.map((c) => {
            const route = draft.categories[c];
            const needs = NEEDS_CHANNEL.includes(c) && route.enabled && !route.channelId;
            return (
              <ToggleCard key={c} title={TYPE_TEXT[c].title} desc={TYPE_TEXT[c].desc} checked={route.enabled} onChange={(v) => setRoute(c, { enabled: v })} disabled={off}>
                <IdSelect label={TEXT.channel} value={route.channelId} onChange={(v) => setRoute(c, { channelId: v })} choices={textChannels} none={NEEDS_CHANNEL.includes(c) ? '—' : TEXT.mainChannel} disabled={off || !route.enabled} t={t} />
                {needs ? <p role="alert" className="text-step--1 text-warn">{TEXT.needsChannel}</p> : null}
              </ToggleCard>
            );
          })}
        </div>
      </Group>

      {/* ---------------------------------------------------------- server events */}
      <Group title={TEXT.eventsTitle} desc={TEXT.eventsDesc}>
        <p className="text-step--1 text-muted">{TEXT.auditNote}</p>
        <div className="grid gap-4 lg:grid-cols-2">
          {LOG_EVENT_CATEGORIES.map((c) => {
            const route = draft.categories[c];
            const kinds = kindsOfCategory(c);
            const on = kinds.filter((k) => draft.events[k] !== false).length;
            return (
              <Card key={c} title={GROUP_TEXT[c]} desc={TEXT.selected.replace('{n}', String(on)).replace('{total}', String(kinds.length))}
                right={<Toggle checked={route.enabled} onChange={(v) => setRoute(c, { enabled: v })} label={GROUP_TEXT[c]} hideLabel disabled={off} />}>
                <IdSelect label={TEXT.channel} value={route.channelId} onChange={(v) => setRoute(c, { channelId: v })} choices={textChannels} none={TEXT.mainChannel} disabled={off || !route.enabled} t={t} />
                <fieldset className="flex flex-col gap-2" disabled={off || !route.enabled}>
                  <legend className="sr-only">{GROUP_TEXT[c]}</legend>
                  <div className="flex gap-2">
                    <Button variant="secondary" disabled={off || !route.enabled} onClick={() => setKinds(kinds, true)}>{TEXT.all}</Button>
                    <Button variant="secondary" disabled={off || !route.enabled} onClick={() => setKinds(kinds, false)}>{TEXT.none}</Button>
                  </div>
                  <ul className="grid gap-1 sm:grid-cols-2">
                    {kinds.map((k) => (
                      <li key={k}>
                        <label className="flex cursor-pointer items-center gap-2 rounded-control px-2 py-1.5 hover:bg-raised">
                          <input type="checkbox" className="h-4 w-4 accent-[var(--accent,#5b8cff)]" checked={draft.events[k] !== false} onChange={(e) => setKinds([k], e.target.checked)} disabled={off || !route.enabled} />
                          <span className="text-step--1">{eventLabel(k)}</span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </fieldset>
              </Card>
            );
          })}
        </div>
      </Group>

      {/* ---------------------------------------------------------- ignore lists */}
      <Group title={TEXT.ignoreTitle} desc={TEXT.ignoreDesc}>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={TEXT.ignoredChannels} right={<Badge tone="neutral">{draft.ignoredChannelIds.length}/{LOG_LIMITS.ignoredChannelsMax}</Badge>}>
            <ChipPicker label={TEXT.ignoredChannels} value={draft.ignoredChannelIds} onChange={(v) => setDraft((d) => ({ ...d, ignoredChannelIds: v }))} choices={anyChannels} max={LOG_LIMITS.ignoredChannelsMax} disabled={off} t={t} />
          </Card>
          <Card title={TEXT.ignoredRoles} right={<Badge tone="neutral">{draft.ignoredRoleIds.length}/{LOG_LIMITS.ignoredRolesMax}</Badge>}>
            <ChipPicker label={TEXT.ignoredRoles} value={draft.ignoredRoleIds} onChange={(v) => setDraft((d) => ({ ...d, ignoredRoleIds: v }))} choices={roles} max={LOG_LIMITS.ignoredRolesMax} disabled={off} t={t} />
          </Card>
          <ToggleCard title={TEXT.ignoreBots} desc={TEXT.ignoreBotsDesc} checked={draft.ignoreBots} onChange={(v) => setDraft((d) => ({ ...d, ignoreBots: v }))} disabled={off} />
        </div>
      </Group>

      {dirty ? (
        <div role="region" aria-label={t.unsaved} className="fixed inset-x-0 bottom-0 z-40 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-5 py-3 shadow-lg">
          <p className="font-semibold">{missingChannel.length > 0 ? `${t.unsaved} ${TEXT.needsChannel}` : t.unsaved}</p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={discard} disabled={busy}>{t.discard}</Button>
            <Button variant="primary" onClick={() => void save()} loading={busy} disabled={blocked || busy}>{busy ? t.saving : t.save}</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
