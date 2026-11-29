'use client';
import { useState } from 'react';
import { withBase } from '@/lib/basePath';
import type { Dict } from '@/lib/i18n';
import { Button, ErrorState, Input, Select, Textarea } from '@/components/ui/primitives';
import { REPORT_KINDS, validateReport, type ReportErrors } from '@/lib/report';

type Phase = { name: 'idle' } | { name: 'sending' } | { name: 'sent' } | { name: 'error'; message: string };

export function ReportForm({ t }: { t: Dict['report'] }) {
  const [v, setV] = useState({ kind: 'user', targetId: '', reason: '', contact: '' });
  const [errors, setErrors] = useState<ReportErrors>({});
  const [phase, setPhase] = useState<Phase>({ name: 'idle' });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = validateReport(v);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setPhase({ name: 'sending' });
    try {
      const res = await fetch(withBase('/api/report'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(v) });
      if (res.status === 202) { setPhase({ name: 'sent' }); return; }
      setPhase({ name: 'error', message: res.status === 503 ? t.errors.unavailable : t.errors.failed });
    } catch { setPhase({ name: 'error', message: t.errors.failed }); }
  }
  if (phase.name === 'sent') return <div role="status" className="rounded-panel border border-ok/50 bg-ok/5 p-6"><h3 className="text-step-1">{t.sent}</h3><p className="mt-2 text-muted">{t.sentBody}</p></div>;
  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="mt-4 flex max-w-prose flex-col gap-5">
      <Select label={t.fields.kind} value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value })} options={REPORT_KINDS.map((k) => ({ value: k, label: t.fields.kinds[k] }))} />
      <Input label={t.fields.target} hint={t.fields.targetHint} inputMode="numeric" autoComplete="off" value={v.targetId} error={errors.targetId ? t.errors.target : undefined} onChange={(e) => setV({ ...v, targetId: e.target.value })} />
      <Textarea label={t.fields.reason} hint={t.fields.reasonHint} value={v.reason} maxLength={2000} error={errors.reason ? t.errors.reason : undefined} onChange={(e) => setV({ ...v, reason: e.target.value })} />
      <Input label={t.fields.contact} hint={t.fields.contactHint} autoComplete="off" value={v.contact} maxLength={200} onChange={(e) => setV({ ...v, contact: e.target.value })} />
      {phase.name === 'error' ? <ErrorState title={t.title} body={phase.message} /> : null}
      <div><Button type="submit" size="lg" loading={phase.name === 'sending'}>{phase.name === 'sending' ? t.fields.sending : t.fields.submit}</Button></div>
    </form>
  );
}
