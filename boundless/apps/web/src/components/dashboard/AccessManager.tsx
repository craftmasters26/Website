'use client';
import { useMemo, useState } from 'react';
import { Button, Input } from '@/components/ui/primitives';
import type { Dict } from '@/lib/i18n';
import { useSubmit } from './useSubmit';

const ID = /^\d{17,20}$/;

/** Security roles and trusted users. Owner only: everyone else sees the forms disabled. The bot enforces this again. */
export function AccessManager({ guildId, csrf, t, isOwner }: { guildId: string; csrf: string; t: Dict['dash']; isOwner: boolean }) {
  const labels = useMemo(() => ({ pending: t.pending, applied: t.applied, refused: t.refused, failed: t.failed, timeout: t.timeout, refusals: t.refusals as Record<string, string> }), [t]);
  const { submit, busy } = useSubmit(guildId, csrf, labels);
  const [role, setRole] = useState(''); const [user, setUser] = useState('');
  const roleOk = ID.test(role.trim()); const userOk = ID.test(user.trim());
  return (
    <div className="flex flex-col gap-8">
      <p className="text-muted">{t.staffIntro}</p>
      {!isOwner ? <p role="note" className="rounded-control border border-line p-3">{t.ownerOnly}</p> : null}
      <section className="flex flex-col gap-3">
        <Input label={t.roleId} value={role} inputMode="numeric" disabled={!isOwner} error={role && !roleOk ? t.valueInvalid : undefined} onChange={(e) => setRole(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" disabled={!isOwner || !roleOk || busy} onClick={() => void submit('access', { kind: 'securityRole.add', roleId: role.trim() })}>{t.addRole}</Button>
          <Button variant="secondary" disabled={!isOwner || !roleOk || busy} onClick={() => void submit('access', { kind: 'securityRole.remove', roleId: role.trim() })}>{t.removeRole}</Button>
        </div>
      </section>
      <section className="flex flex-col gap-3">
        <Input label={t.userId} value={user} inputMode="numeric" disabled={!isOwner} error={user && !userOk ? t.valueInvalid : undefined} onChange={(e) => setUser(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" disabled={!isOwner || !userOk || busy} onClick={() => void submit('access', { kind: 'trusted.add', userId: user.trim() })}>{t.addUser}</Button>
          <Button variant="secondary" disabled={!isOwner || !userOk || busy} onClick={() => void submit('access', { kind: 'trusted.remove', userId: user.trim() })}>{t.removeUser}</Button>
        </div>
      </section>
    </div>
  );
}
