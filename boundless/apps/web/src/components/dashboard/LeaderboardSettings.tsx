'use client';
import { useState } from 'react';
import { LB_LIMITS, normalizeSlug, parseInviteUrl, slugProblem, type LeaderboardSettingsView } from '@boundless/shared/leaderboard';
import { Button, Input, Toggle } from '@/components/ui/primitives';
import type { Dict } from '@/lib/i18n';
import { fill } from '@/lib/i18n';
import { apiFetch } from './clientApi';
import { SettingsGroup, SettingsRow } from './ui';

type T = Dict['leaderboard']['settings'];
type Phase = 'idle' | 'sending' | 'pending' | 'applied' | 'refused' | 'failed';

const PROBLEM_TEXT = (t: T): Record<string, string> => ({ length: t.slugLength, format: t.slugFormat, numeric: t.slugNumeric, reserved: t.slugReserved, taken: t.slugTaken });

/** Vanity address, public switch and Join button. Changes go out as a ChangeRequest and the bot's answer (applied or refused with a reason) is shown here. */
export function LeaderboardSettings({ guildId, csrf, initial, t, origin, publicPath }: { guildId: string; csrf: string; initial: LeaderboardSettingsView; t: T; origin: string; publicPath: string }) {
  const [isPublic, setIsPublic] = useState(initial.isPublic);
  const [showJoin, setShowJoin] = useState(initial.showJoin);
  const [slug, setSlug] = useState(initial.vanitySlug ?? '');
  const [invite, setInvite] = useState(initial.joinInvite ?? '');
  const [slugMsg, setSlugMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [reason, setReason] = useState('');

  const problems = PROBLEM_TEXT(t);

  async function checkSlug(): Promise<boolean> {
    const clean = normalizeSlug(slug);
    if (clean === '') { setSlugMsg(null); return true; }
    const local = slugProblem(clean);
    if (local) { setSlugMsg({ ok: false, text: problems[local] ?? t.slugFormat }); return false; }
    if (clean === initial.vanitySlug) { setSlugMsg({ ok: true, text: t.slugAvailable }); return true; }
    const r = await apiFetch<{ available: boolean; problem: string | null }>(`/api/guilds/${guildId}/leaderboard?slug=${encodeURIComponent(clean)}`);
    if (!r.ok) { setSlugMsg({ ok: false, text: t.failed }); return false; }
    setSlugMsg({ ok: r.data.available, text: r.data.available ? t.slugAvailable : problems[r.data.problem ?? 'taken'] ?? t.slugTaken });
    return r.data.available;
  }

  async function poll(requestId: string) {
    for (let i = 0; i < 40; i += 1) {
      await new Promise((r) => setTimeout(r, 1500));
      const r = await apiFetch<{ request: { status: 'pending' | 'applied' | 'refused'; refusalCode: string | null; refusalMessage: string | null } }>(`/api/guilds/${guildId}/requests/${encodeURIComponent(requestId)}`);
      if (!r.ok) { if (r.status === 401 || r.status === 404) break; continue; }
      if (r.data.request.status === 'applied') { setPhase('applied'); return; }
      if (r.data.request.status === 'refused') { setReason(r.data.request.refusalMessage ?? r.data.request.refusalCode ?? ''); setPhase('refused'); return; }
    }
    setPhase('failed');
  }

  async function save() {
    setInviteError(null);
    const patch: Record<string, unknown> = {};
    if (isPublic !== initial.isPublic) patch.isPublic = isPublic;
    if (showJoin !== initial.showJoin) patch.showJoin = showJoin;
    const cleanSlug = normalizeSlug(slug);
    if (cleanSlug !== (initial.vanitySlug ?? '')) {
      if (cleanSlug !== '' && !(await checkSlug())) return;
      patch.vanitySlug = cleanSlug === '' ? null : cleanSlug;
    }
    const cleanInvite = invite.trim();
    if (cleanInvite !== (initial.joinInvite ?? '')) {
      if (cleanInvite === '') patch.joinInvite = null;
      else { const url = parseInviteUrl(cleanInvite); if (!url) { setInviteError(t.inviteInvalid); return; } patch.joinInvite = url; }
    }
    if (Object.keys(patch).length === 0) return;
    setPhase('sending');
    const r = await apiFetch<{ request: { id: string } }>(`/api/guilds/${guildId}/requests`, { method: 'POST', csrf, body: { module: 'leaderboard', payload: { kind: 'module.config', patch } } });
    if (!r.ok) { setPhase('failed'); return; }
    setPhase('pending');
    await poll(r.data.request.id);
  }

  const busy = phase === 'sending' || phase === 'pending';
  const status = phase === 'pending' ? t.pending : phase === 'applied' ? t.applied : phase === 'refused' ? fill(t.refused, { reason }) : phase === 'failed' ? t.failed : phase === 'sending' ? t.saving : '';
  const cleanSlug = normalizeSlug(slug);

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <SettingsGroup>
        <SettingsRow label={t.publicLabel} control={<Toggle checked={isPublic} onChange={setIsPublic} label={t.publicLabel} hideLabel disabled={busy} />} />
        <SettingsRow label={t.joinLabel} control={<Toggle checked={showJoin} onChange={setShowJoin} label={t.joinLabel} hideLabel disabled={busy} />} />
      </SettingsGroup>
      <section className="flex flex-col gap-5 rounded-panel border border-line bg-surface p-4 shadow-card sm:p-5">
        <div className="grid gap-2">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1"><Input label={t.slugLabel} hint={t.slugHint} value={slug} maxLength={LB_LIMITS.slugMax} onChange={(e) => { setSlug(e.target.value); setSlugMsg(null); }} disabled={busy} autoComplete="off" spellCheck={false} {...(slugMsg && !slugMsg.ok ? { error: slugMsg.text } : {})} /></div>
            <Button variant="secondary" onClick={() => void checkSlug()} disabled={busy || cleanSlug === ''}>{t.slugCheck}</Button>
          </div>
          {slugMsg?.ok ? <p role="status" className="text-step--1 text-ok">{slugMsg.text}</p> : null}
          {cleanSlug !== '' && slugProblem(cleanSlug) === null ? <p className="break-all text-step--1 text-muted">{fill(t.slugUrl, { url: `${origin}${publicPath}/${cleanSlug}` })}</p> : null}
        </div>
        <Input label={t.joinInviteLabel} hint={t.joinInviteHint} value={invite} maxLength={200} onChange={(e) => setInvite(e.target.value)} disabled={busy} autoComplete="off" {...(inviteError ? { error: inviteError } : {})} />
      </section>
      <div className="flex flex-wrap items-center gap-4">
        <Button onClick={() => void save()} loading={busy}>{t.save}</Button>
        <p role="status" aria-live="polite" className={phase === 'refused' || phase === 'failed' ? 'text-step--1 text-danger' : phase === 'applied' ? 'text-step--1 text-ok' : 'text-step--1 text-muted'}>{status}</p>
      </div>
    </div>
  );
}
