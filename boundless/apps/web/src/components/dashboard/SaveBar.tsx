'use client';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/primitives';
import type { Dict } from '@/lib/i18n';
import { SAVE_SLOT_ID } from './save-slot';

/**
 * The "unsaved changes" bar every settings page shows. It floats at the bottom of the content column (never under the sidebar) and,
 * because it renders into the shell's save slot, two bars on one page stack instead of covering each other. Outside the shell it
 * falls back to a fixed bar. It renders nothing on the server: the bar only exists once something has been edited.
 */
export function SaveBar({ t, message, busy, saveDisabled, onSave, onDiscard }: { t: Dict['dash']; message?: string; busy: boolean; saveDisabled?: boolean; onSave: () => void; onDiscard: () => void }) {
  const [slot, setSlot] = useState<HTMLElement | null | undefined>(undefined);
  useEffect(() => { setSlot(document.getElementById(SAVE_SLOT_ID)); }, []);
  if (slot === undefined) return null;
  const bar = (
    <div role="region" aria-label={t.unsaved} className="fade-in pointer-events-auto flex w-full max-w-3xl flex-wrap items-center gap-x-4 gap-y-3 rounded-panel border border-edge/50 bg-raised/95 px-4 py-3 shadow-overlay backdrop-blur">
      <p className="flex min-w-0 flex-1 basis-48 items-center gap-2.5 text-step--1 font-semibold">
        <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-warn" />
        <span className="min-w-0">{message ?? t.unsaved}</span>
      </p>
      <div className="ml-auto flex shrink-0 gap-2">
        <Button variant="secondary" onClick={onDiscard} disabled={busy}>{t.discard}</Button>
        <Button variant="primary" onClick={onSave} loading={busy} disabled={busy || Boolean(saveDisabled)}>{busy ? t.saving : t.save}</Button>
      </div>
    </div>
  );
  return slot ? createPortal(bar, slot) : <div className="fixed inset-x-3 bottom-3 z-40 flex justify-center">{bar}</div>;
}
