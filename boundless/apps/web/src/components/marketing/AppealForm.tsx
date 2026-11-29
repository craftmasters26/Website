'use client';
import { useState } from 'react';
import { withBase } from '@/lib/basePath';
import type { Dict } from '@/lib/i18n';
import { Button, ErrorState, Input, Textarea } from '@/components/ui/primitives';
import { validateAppeal, type AppealErrors } from '@/lib/appeal';

type Phase = { name: 'idle' } | { name: 'sending' } | { name: 'sent' } | { name: 'error'; message: string };

export function AppealForm({ t }: { t: Dict['pages']['appeal'] }) {
  const [values, setValues] = useState({ userId: '', serverId: '', reason: '' });
  const [errors, setErrors] = useState<AppealErrors>({});
  const [phase, setPhase] = useState<Phase>({ name: 'idle' });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = validateAppeal(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setPhase({ name: 'sending' });
    try {
      const res = await fetch(withBase('/api/appeal'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(values) });
      if (res.status === 202) { setPhase({ name: 'sent' }); return; }
      setPhase({ name: 'error', message: res.status === 503 ? t.errors.unavailable : t.errors.failed });
    } catch {
      setPhase({ name: 'error', message: t.errors.failed });
    }
  }

  if (phase.name === 'sent') {
    return <div role="status" className="rounded-panel border border-ok/50 bg-ok/5 p-6"><h2 className="text-step-2">{t.sent}</h2><p className="mt-2 text-muted">{t.sentBody}</p></div>;
  }
  return (
    <form onSubmit={submit} noValidate className="flex max-w-prose flex-col gap-5">
      <Input label={t.fields.userId} hint={t.fields.userIdHint} inputMode="numeric" autoComplete="off" value={values.userId} error={errors.userId ? t.errors.userId : undefined} onChange={(e) => setValues({ ...values, userId: e.target.value })} />
      <Input label={t.fields.serverId} inputMode="numeric" autoComplete="off" value={values.serverId} error={errors.serverId ? t.errors.server : undefined} onChange={(e) => setValues({ ...values, serverId: e.target.value })} />
      <Textarea label={t.fields.reason} hint={t.fields.reasonHint} value={values.reason} maxLength={2000} error={errors.reason ? t.errors.reason : undefined} onChange={(e) => setValues({ ...values, reason: e.target.value })} />
      {phase.name === 'error' ? <ErrorState title={t.title} body={phase.message} /> : null}
      <div><Button type="submit" size="lg" loading={phase.name === 'sending'}>{phase.name === 'sending' ? t.fields.sending : t.fields.submit}</Button></div>
    </form>
  );
}
