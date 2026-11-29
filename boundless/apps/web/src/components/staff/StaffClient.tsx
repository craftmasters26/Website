'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { apiFetch } from '@/components/dashboard/clientApi';
import { Button, ErrorState, Input, Select, Textarea } from '@/components/ui/primitives';

/** Staff tools are English only (internal). Each action posts to /api/staff/... with the session's CSRF token, then refreshes the page. */
function useStaffPost(csrf: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function post(path: string, body: Record<string, unknown>): Promise<boolean> {
    setBusy(true); setError(null);
    const r = await apiFetch(`/api/staff/${path}`, { method: 'POST', csrf, body });
    setBusy(false);
    if (r.ok) { router.refresh(); return true; }
    setError(r.status === 409 ? 'Someone else already handled this. Refresh the page.' : r.status === 400 ? 'The bot refused the input. Check the fields.' : r.status === 429 ? 'Too many actions. Wait a moment.' : 'Could not reach the bot. Try again.');
    return false;
  }
  return { busy, error, post };
}

const Err = ({ message }: { message: string | null }) => (message ? <p role="alert" className="mt-2 text-danger">{message}</p> : null);

export function DecideForm({ id, csrf }: { id: string; csrf: string }) {
  const { busy, error, post } = useStaffPost(csrf);
  const [note, setNote] = useState('');
  return (
    <div className="mt-4 flex flex-col gap-3">
      <Textarea label="Note (optional, kept with the decision)" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
      <div className="flex gap-3">
        <Button loading={busy} onClick={() => void post(`appeals/${id}/decide`, { decision: 'accept', note })}>Accept and lift blacklist</Button>
        <Button variant="secondary" loading={busy} onClick={() => void post(`appeals/${id}/decide`, { decision: 'deny', note })}>Deny</Button>
      </div>
      <Err message={error} />
    </div>
  );
}

export function ResolveForm({ id, csrf }: { id: string; csrf: string }) {
  const { busy, error, post } = useStaffPost(csrf);
  const [note, setNote] = useState('');
  return (
    <div className="mt-4 flex flex-col gap-3">
      <Textarea label="Note (optional)" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} />
      <div><Button loading={busy} onClick={() => void post(`reports/${id}/resolve`, { note })}>Mark resolved</Button></div>
      <Err message={error} />
    </div>
  );
}

export function ReenableButton({ provider, sourceId, csrf }: { provider: string; sourceId: string; csrf: string }) {
  const { busy, error, post } = useStaffPost(csrf);
  return (<div><Button size="sm" variant="secondary" loading={busy} onClick={() => void post('sources/reenable', { provider, sourceId })}>Turn back on</Button><Err message={error} /></div>);
}

export function EndButton({ id, csrf }: { id: string; csrf: string }) {
  const { busy, error, post } = useStaffPost(csrf);
  return (<div><Button size="sm" variant="secondary" loading={busy} onClick={() => void post(`announcements/${id}/end`, {})}>End now</Button><Err message={error} /></div>);
}

export function AnnouncementForm({ csrf }: { csrf: string }) {
  const { busy, error, post } = useStaffPost(csrf);
  const [v, setV] = useState({ kind: 'info', title: '', body: '', endsAt: '' });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const ends = v.endsAt ? new Date(v.endsAt).toISOString() : undefined;
    if (await post('announcements', { kind: v.kind, title: v.title, body: v.body, ...(ends ? { endsAt: ends } : {}) })) setV({ kind: 'info', title: '', body: '', endsAt: '' });
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="flex max-w-prose flex-col gap-4">
      <Select label="Kind" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value })} options={[{ value: 'info', label: 'Notice' }, { value: 'incident', label: 'Incident' }, { value: 'maintenance', label: 'Maintenance' }]} />
      <Input label="Title" value={v.title} maxLength={120} onChange={(e) => setV({ ...v, title: e.target.value })} />
      <Textarea label="Message" value={v.body} maxLength={2000} onChange={(e) => setV({ ...v, body: e.target.value })} />
      <Input label="Ends at (optional, your local time)" hint="Leave empty to keep it until you end it. At most 90 days." type="datetime-local" value={v.endsAt} onChange={(e) => setV({ ...v, endsAt: e.target.value })} />
      {error ? <ErrorState title="Not published" body={error} /> : null}
      <div><Button type="submit" loading={busy} disabled={v.title.trim().length < 3 || v.body.trim().length < 1}>Publish on the status page</Button></div>
    </form>
  );
}
