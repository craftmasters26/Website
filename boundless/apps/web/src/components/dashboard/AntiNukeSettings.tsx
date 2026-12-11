'use client';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { GUARD_LIMITS, NUKE_LIMIT_GROUPS, type GuardSettings, type NukeLimitGroup } from '@boundless/shared';
import { Badge, Button } from '@/components/ui/primitives';
import type { Dict } from '@/lib/i18n';
import { changedKeys } from '@/lib/dashboard/form';
import { NumField, ChipPicker } from './XpSettings';
import { Check, Field, Panel, setIn } from './ProtectionUi';
import { useSubmit } from './useSubmit';

/**
 * The Anti-nuke page: General settings (status, auto quarantine) and one card per watched event with its minute limit, hour limit
 * and heat per action. Burst thresholds, the response and the undo/restore switches stay on the same page, below, in the generic form.
 */

interface Props {
  guildId: string;
  csrf: string;
  userId: string;
  t: Dict['dash'];
  enabled: boolean;
  /** Anti-nuke is a protected module: only the owner or a security role may change it. */
  locked: boolean;
  config: GuardSettings;
  note?: string;
  children?: ReactNode;
}

const GROUPS: Record<NukeLimitGroup, { title: string; sentence: string; unit: string }> = {
  kicksBans: { title: 'Kicks & Bans', sentence: 'Monitor kicks and bans.', unit: 'Kicks/Bans' },
  roleCreations: { title: 'Role Creations', sentence: 'Monitor role creations.', unit: 'Roles' },
  roleDeletions: { title: 'Role Deletions', sentence: 'Monitor role deletions.', unit: 'Roles' },
  channelCreations: { title: 'Channel Creations', sentence: 'Monitor channel creations.', unit: 'Channels' },
  channelDeletions: { title: 'Channel Deletions', sentence: 'Monitor channel deletions.', unit: 'Channels' },
  webhookCreations: { title: 'Webhook Creations', sentence: 'Monitor webhook creations.', unit: 'Webhooks' },
  webhookDeletions: { title: 'Webhook Deletions', sentence: 'Monitor webhook deletions.', unit: 'Webhooks' },
};

export function AntiNukeSettings(p: Props) {
  const router = useRouter();
  const { t } = p;
  const labels = useMemo(() => ({ pending: t.pending, applied: t.applied, refused: t.refused, failed: t.failed, timeout: t.timeout, refusals: t.refusals as Record<string, string> }), [t]);
  const { submit, busy } = useSubmit(p.guildId, p.csrf, labels);
  const [draft, setDraft] = useState<GuardSettings>(p.config);
  const [enabled, setEnabled] = useState(p.enabled);
  const saved = JSON.stringify(p.config);
  useEffect(() => { setEnabled(p.enabled); }, [p.enabled]);
  useEffect(() => { setDraft(JSON.parse(saved) as GuardSettings); }, [saved]);

  const patch = changedKeys(p.config as unknown as Record<string, unknown>, draft as unknown as Record<string, unknown>);
  const dirty = Object.keys(patch).length > 0 || enabled !== p.enabled;
  const off = p.locked || busy;
  const q = draft.quarantine;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function save() {
    let ok = true;
    if (enabled !== p.enabled) ok = (await submit('antinuke', { kind: 'module.enabled', enabled })) === 'applied';
    if (ok && Object.keys(patch).length > 0) ok = (await submit('antinuke', { kind: 'module.config', patch })) === 'applied';
    if (ok) router.refresh();
  }
  const discard = () => { setDraft(p.config); setEnabled(p.enabled); };
  const set = (path: readonly string[], value: unknown): void => setDraft((d) => setIn(d, path, value));
  const num = (v: number | null, d: number): number => (v === null || !Number.isFinite(v) ? d : v);

  return (
    <div className="flex flex-col gap-12">
      {p.note ? <p role="note" className="rounded-control border border-info/50 bg-info/5 p-3">{p.note}</p> : null}
      {p.locked ? <p className="rounded-control border border-warn/50 bg-warn/5 p-3">{t.lockedBody}</p> : null}

      <section aria-label="General settings" className="flex flex-col gap-5">
        <div className="text-center"><h2 className="text-step-3 font-bold">General Settings</h2></div>
        <div className="grid gap-5 lg:grid-cols-2">
          <Panel title="Status">
            <Field label="Anti Nuke Status">
              <div className="flex flex-col gap-3">
                <Check label="Use the antinuke module." checked={enabled} disabled={off} onChange={setEnabled} />
                <hr className="border-line" />
                <Check label="Detect and react to member prunes." checked={draft.detectPrunes} disabled={off} onChange={(v) => set(['detectPrunes'], v)} hint="A prune counts as one kick for every member it removes." />
                <Check label="Have Boundless guard your server's vanity url." checked={draft.guardVanity} disabled={off} onChange={(v) => set(['guardVanity'], v)} hint="Anyone who changes the vanity URL is punished. Discord does not let a bot change it back." />
              </div>
            </Field>
          </Panel>

          <Panel title="Auto Quarantine">
            <Field label="Status"><Check label="Use the auto quarantine module." checked={q.enabled} disabled={off} onChange={(v) => set(['quarantine', 'enabled'], v)} hint="Someone who hands a dangerous permission to a role loses their roles, and that change is undone." /></Field>
            <Field label="Strict Mode"><Check label="Punish unauthorized admins giving dangerous perms to any role in the server." checked={q.strictMode} disabled={off || !q.enabled} onChange={(v) => set(['quarantine', 'strictMode'], v)} hint="Off: only roles that members already hold are watched." /></Field>
            <Field label="Strict Member Role Addition"><Check label="Punish unauthorized admins giving dangerous perms to other members." checked={q.strictMemberRole} disabled={off || !q.enabled} onChange={(v) => set(['quarantine', 'strictMemberRole'], v)} /></Field>
            <Field label="Monitor Public Roles"><Check label="Protect @everyone and main roles from getting dangerous permissions." checked={q.monitorPublicRoles} disabled={off || !q.enabled} onChange={(v) => set(['quarantine', 'monitorPublicRoles'], v)} hint="Trusted users are not excused here: only the server owner may do this." /></Field>
            <Field label="Monitor Channel Permissions"><Check label="Protect @everyone and main roles from getting dangerous CHANNEL permissions." checked={q.monitorChannelPermissions} disabled={off || !q.enabled} onChange={(v) => set(['quarantine', 'monitorChannelPermissions'], v)} /></Field>
            <hr className="border-line" />
            <Field label="Quarantine Whitelist" hint="These people may hand out dangerous permissions. The owner and trusted users already may (except on public roles).">
              <ChipPicker label="Add user id" value={q.whitelistUserIds} onChange={(v) => set(['quarantine', 'whitelistUserIds'], v)} choices={null} max={GUARD_LIMITS.whitelistMax} disabled={off || !q.enabled} t={t} />
            </Field>
          </Panel>
        </div>
      </section>

      <section aria-label="Monitored events" className="flex flex-col gap-5">
        <div className="text-center">
          <h2 className="text-step-2 font-bold uppercase tracking-wide">Monitored Events</h2>
          <p className="mx-auto max-w-prose text-muted">Someone who goes over the minute limit or the hour limit, or whose heat reaches 100%, is stopped. Heat cools by {GUARD_LIMITS.heatCoolPerMinute}% every minute. These work next to the burst thresholds below: whichever notices first acts.</p>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {NUKE_LIMIT_GROUPS.map((g) => {
            const l = draft.limits[g];
            const meta = GROUPS[g];
            const lock = off || !l.enabled;
            return (
              <Panel key={g} title={<span className="flex items-center gap-2">{meta.title}{g === 'webhookCreations' || g === 'webhookDeletions' ? <Badge tone="neutral">Off by default</Badge> : null}</span>}>
                <Field label="Status"><Check label={meta.sentence} checked={l.enabled} disabled={off} onChange={(v) => set(['limits', g, 'enabled'], v)} /></Field>
                <Field label="Minute Limit" hint={`This many ${meta.unit.toLowerCase()} in one minute is an attack.`}><NumField label={`Minute Limit (${meta.unit})`} value={l.minuteLimit} min={1} max={GUARD_LIMITS.minuteMax} disabled={lock} onChange={(v) => set(['limits', g, 'minuteLimit'], num(v, 1))} /></Field>
                <Field label="Hour Limit" hint={`This many ${meta.unit.toLowerCase()} in one hour is an attack. At least the minute limit.`}><NumField label={`Hour Limit (${meta.unit})`} value={l.hourLimit} min={Math.max(1, l.minuteLimit)} max={GUARD_LIMITS.hourMax} disabled={lock} onChange={(v) => set(['limits', g, 'hourLimit'], num(v, 1))} /></Field>
                <Field label="Heat Per Action" hint="Each action adds this much heat to the person who did it (percent of the 100 that triggers a response).">
                  <NumField label="Heat Per Action (%)" value={l.heat} min={0} max={GUARD_LIMITS.heatMax} disabled={lock} onChange={(v) => set(['limits', g, 'heat'], num(v, 0))} />
                </Field>
              </Panel>
            );
          })}
        </div>
      </section>

      {p.children ? (
        <details className="rounded-panel border border-line bg-surface p-5">
          <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-step-1 font-semibold">Burst thresholds and response <Badge tone="neutral">Advanced</Badge></summary>
          <p className="mb-6 mt-2 text-muted">The preset and per-action thresholds for fast attacks, what happens to the attacker (ban or kick), and whether Boundless undoes their changes and restores from the latest backup.</p>
          {p.children}
        </details>
      ) : null}

      {dirty ? (
        <div role="region" aria-label={t.unsaved} className="fixed inset-x-0 bottom-0 z-40 flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-5 py-3 shadow-lg">
          <p className="font-semibold">{t.unsaved}</p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={discard} disabled={busy}>{t.discard}</Button>
            <Button variant="primary" onClick={() => void save()} loading={busy} disabled={busy || p.locked}>{busy ? t.saving : t.save}</Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
