'use client';
import { useState } from 'react';
import { Button } from '@/components/ui/primitives';
import { apiFetch } from './clientApi';

export function SignOut({ csrf, labels }: { csrf: string; labels: { logout: string; logoutAll: string } }) {
  const [busy, setBusy] = useState(false);
  async function end(path: string) {
    setBusy(true);
    await apiFetch(path, { method: 'POST', csrf });
    window.location.assign(window.location.pathname);
  }
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" size="sm" disabled={busy} onClick={() => void end('/api/auth/logout')}>{labels.logout}</Button>
      <Button variant="ghost" size="sm" disabled={busy} onClick={() => void end('/api/auth/logout-all')}>{labels.logoutAll}</Button>
    </div>
  );
}
