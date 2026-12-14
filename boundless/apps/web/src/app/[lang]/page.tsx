import { DecideForm } from '@/components/staff/StaffClient';
import { Badge, EmptyState, ErrorState } from '@/components/ui/primitives';
import { AppealsPage } from '@/lib/staff/api';
import { loadStaffPage } from '@/lib/staff/server';

type SP = { searchParams: Promise<{ status?: string; cursor?: string }>; params: Promise<{ lang: string }> };
const STATUSES = ['PENDING', 'ACCEPTED', 'DENIED', 'ALL'];

export default async function Appeals({ params, searchParams }: SP) {
  const s = await loadStaffPage((await params).lang);
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status ?? '') ? (sp.status as string) : 'PENDING';
  const cursor = /^\d{1,18}$/.test(sp.cursor ?? '') ? (sp.cursor as string) : null;
  const r = await s.api.get('/v1/staff/appeals', { actor: s.actor, status, limit: '25', ...(cursor ? { cursor } : {}) }, AppealsPage);
  const dt = (v: string | null) => (v ? v.replace('T', ' ').slice(0, 16) + ' UTC' : '');
  return (
    <section aria-labelledby="h">
      <h2 id="h" className="text-step-2">Blacklist appeals</h2>
      <p className="mt-3 flex flex-wrap gap-2">{STATUSES.map((x) => (<a key={x} href={`${s.base}?status=${x}`} aria-current={x === status ? 'page' : undefined} className={`rounded-control border px-3 py-1 text-step--1 ${x === status ? 'border-accent' : 'border-line'}`}>{x.toLowerCase()}</a>))}</p>
      {!r.ok ? <div className="mt-6"><ErrorState title="Could not load appeals" body={r.status === 503 ? 'The bot API did not answer.' : 'The bot API refused or sent something unexpected.'} /></div>
        : r.data.items.length === 0 ? <div className="mt-6"><EmptyState title="No appeals here" body="Nothing matches this filter." /></div>
        : r.data.items.map((a) => (
          <article key={a.id} className="mt-6 rounded-panel border border-line p-5">
            <p className="flex flex-wrap items-center gap-3"><Badge tone={a.status === 'PENDING' ? 'warn' : a.status === 'ACCEPTED' ? 'ok' : 'neutral'}>{a.status.toLowerCase()}</Badge><span className="font-mono text-step--1">#{a.id} · user {a.userId}{a.serverId ? ` · server ${a.serverId}` : ''}</span><span className="text-step--1 text-muted">{dt(a.createdAt)}</span></p>
            <p className="mt-3 whitespace-pre-wrap">{a.reason}</p>
            {a.status === 'PENDING' ? <DecideForm id={a.id} csrf={s.csrf} /> : <p className="mt-3 text-step--1 text-muted">Decided by {a.decidedBy ?? 'unknown'} on {dt(a.decidedAt)}{a.note ? `: ${a.note}` : ''}</p>}
          </article>
        ))}
      {r.ok && r.data.nextCursor ? <p className="mt-6"><a className="underline underline-offset-4" href={`${s.base}?status=${status}&cursor=${r.data.nextCursor}`}>Older appeals</a></p> : null}
    </section>
  );
}
