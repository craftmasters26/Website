'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangePayload } from '@boundless/shared';
import { useToast } from '@/components/ui/overlay';
import { apiFetch } from './clientApi';

export interface SubmitLabels { pending: string; applied: string; refused: string; failed: string; timeout: string; refusals: Record<string, string> }
interface RequestViewJson { id: string; status: 'pending' | 'applied' | 'refused'; refusalCode: string | null; refusalMessage: string | null }
export type Outcome = 'applied' | 'refused' | 'failed' | 'timeout';

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Sends one ChangeRequest and follows it until the bot decides (pending, applied or refused with the reason). The browser never
 * changes a server: it only asks, and the bot re-checks the person's live rights before it applies anything.
 */
export function useSubmit(guildId: string, csrf: string, labels: SubmitLabels) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const submit = useCallback(async (module: string, payload: ChangePayload): Promise<Outcome> => {
    setBusy(true);
    try {
      const made = await apiFetch<{ request: RequestViewJson }>(`/api/guilds/${guildId}/requests`, { method: 'POST', csrf, body: { module, payload } });
      if (!made.ok) {
        const text = labels.refusals[made.error] ?? labels.failed;
        toast.push({ tone: 'error', title: labels.refused, body: text });
        return made.status === 403 ? 'refused' : 'failed';
      }
      toast.push({ tone: 'info', title: labels.pending });
      let view = made.data.request;
      for (let i = 0; i < 40 && view.status === 'pending' && alive.current; i++) {
        await sleep(1500);
        const next = await apiFetch<{ request: RequestViewJson }>(`/api/guilds/${guildId}/requests/${encodeURIComponent(view.id)}`);
        if (next.ok) view = next.data.request;
      }
      if (view.status === 'applied') { toast.push({ tone: 'success', title: labels.applied }); return 'applied'; }
      if (view.status === 'refused') {
        toast.push({ tone: 'error', title: labels.refused, body: (view.refusalCode === 'invalid_config' && view.refusalMessage) || (view.refusalCode && labels.refusals[view.refusalCode]) || view.refusalMessage || labels.failed });
        return 'refused';
      }
      toast.push({ tone: 'info', title: labels.timeout });
      return 'timeout';
    } finally {
      if (alive.current) setBusy(false);
    }
  }, [guildId, csrf, labels, toast]);

  return { submit, busy };
}
