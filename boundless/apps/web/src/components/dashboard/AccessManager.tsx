'use client';
import { useMemo, useState } from 'react';
import { Info, ShieldCheck, UserCheck } from 'lucide-react';
import { Button, Input } from '@/components/ui/primitives';
import type { Dict } from '@/lib/i18n';
import { SettingsGroup } from './ui';
import { useSubmit } from './useSubmit';

const ID = /^\d{17,20}$/;

/** Security roles and trusted users. Owner only: everyone else sees the forms disabled. The bot enforces this again. */
export function AccessManager({ guildId, csrf, t, isOwner }: { guildId: string; csrf: string; t: Dict['dash']; isOwner: boolean }) {
  const labels = useMemo(() => ({ pending: t.pending, applied: t.applied, refused: t.refused, failed: t.failed, timeout: t.timeout, refusals: t.refusals as Record<string, string> }), [t]);
  const { submit, busy } = useSubmit(guildId, csrf, labels);
  const [role, setRole] = useState(''); const [user, setUser] = useState('');
  const roleOk = ID.test(role.trim()); const userOk = ID.test(user.trim());
  return (
    <div className="flex flex-col gap-6">
      {!isOwner ? <p role="note" className="flex items-start gap-2.5 rounded-control border border-info/50 bg-info/5 p-3 text-step--1"><Info aria-hidden size={16} className="mt-0.5 shrink-0 text-info" />{t.ownerOnly}</p> : null}
      <div className="grid gap-6 lg:grid-cols-2">
        <SettingsGroup id="sec-roles" title={t.securityRoles} icon={<ShieldCheck size={16} />}>
          <div className="flex flex-col gap-4 py-4">
            <Input label={t.roleId} value={role} inputMode="numeric" autoComplete="off" disabled={!isOwner} error={role && !roleOk ? t.valueInvalid : undefined} onChange={(e) => setRole(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" disabled={!isOwner || !roleOk || busy} onClick={() => void submit('access', { kind: 'securityRole.add', roleId: role.trim() })}>{t.addRole}</Button>
              <Button variant="secondary" disabled={!isOwner || !roleOk || busy} onClick={() => void submit('access', { kind: 'securityRole.remove', roleId: role.trim() })}>{t.removeRole}</Button>
            </div>
          </div>
        </SettingsGroup>
        <SettingsGroup id="trusted" title={t.trustedUsers} icon={<UserCheck size={16} />}>
          <div className="flex flex-col gap-4 py-4">
            <Input label={t.userId} value={user} inputMode="numeric" autoComplete="off" disabled={!isOwner} error={user && !userOk ? t.valueInvalid : undefined} onChange={(e) => setUser(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" disabled={!isOwner || !userOk || busy} onClick={() => void submit('access', { kind: 'trusted.add', userId: user.trim() })}>{t.addUser}</Button>
              <Button variant="secondary" disabled={!isOwner || !userOk || busy} onClick={() => void submit('access', { kind: 'trusted.remove', userId: user.trim() })}>{t.removeUser}</Button>
            </div>
          </div>
        </SettingsGroup>
      </div>
    </div>
  );
}
