'use client';
import { useState } from 'react';
import { withBase } from '@/lib/basePath';
import { Button, ErrorState, Textarea } from '@/components/ui/primitives';

const MESSAGES: Record<string, string> = {
  not_setup: 'This server has not set up appeals.',
  not_punished: 'You are not banned from this server, so there is nothing to appeal.',
  dupe: 'You already sent an appeal. Please wait for the moderators to answer.',
  blacklisted: 'The moderators of this server no longer accept appeals from you.',
  no_server: 'Boundless is not in that server, or could not be reached. Try again later.',
  timeout: 'The server did not answer in time. Try again later.',
  unavailable: 'Appeals are temporarily unavailable. Try again later.',
  invalid: 'Write between 30 and 1000 characters.',
};

/** The appeal of a banned member. They are signed in with Discord, so only who they are is sent: the text and the server. */
export function ServerAppealForm({ serverId, csrf, serverName }: { serverId: string; csrf: string; serverName: string }) {
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<'idle' | 'sending' | 'sent' | { error: string }>('idle');
  const short = text.trim().length < 30;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (short) return setPhase({ error: MESSAGES.invalid as string });
    setPhase('sending');
    try {
      const res = await fetch(withBase('/api/appeal/server'), { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify({ serverId, text }) });
      if (res.status === 202) return setPhase('sent');
      const out = (await res.json().catch(() => ({}))) as { error?: string };
      setPhase({ error: MESSAGES[out.error ?? ''] ?? 'The appeal could not be sent. Try again.' });
    } catch {
      setPhase({ error: 'The appeal could not be sent. Try again.' });
    }
  }
  if (phase === 'sent') return <div role="status" className="rounded-panel border border-ok/50 bg-ok/5 p-6"><h2 className="text-step-2">Appeal sent</h2><p className="mt-2 text-muted">The moderators of {serverName} will read it. If they accept it, Boundless sends you a message.</p></div>;
  return (
    <form onSubmit={submit} noValidate className="flex max-w-prose flex-col gap-5">
      <Textarea label="Why should the ban be lifted?" hint="Between 30 and 1000 characters. Be honest and specific." value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} />
      {typeof phase === 'object' ? <ErrorState title="Appeal" body={phase.error} /> : null}
      <div><Button type="submit" size="lg" loading={phase === 'sending'} disabled={phase === 'sending'}>{phase === 'sending' ? 'Sending' : 'Send appeal'}</Button></div>
    </form>
  );
}
