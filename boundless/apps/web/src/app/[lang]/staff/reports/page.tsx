import { ResolveForm } from '@/components/staff/StaffClient';
import { Badge, EmptyState, ErrorState } from '@/components/ui/primitives';
import { ReportsPage } from '@/lib/staff/api';
import { loadStaffPage } from '@/lib/staff/server';

type SP = { searchParams: Promise<{ status?: string; cursor?: string }>; params: Promise<{ lang: string }> };
const STATUSES = ['OPEN', 'RESOLVED', 'ALL'];

export default async function Reports({ params, searchParams }: SP) {
  const s = await loadStaffPage((await params).lang);
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status ?? '') ? (sp.status as string) : 'OPEN';
  const cursor = /^\d{1,18}$/.test(sp.cursor ?? '') ? (sp.cursor as string) : null;
  const r = await s.api.get('/v1/staff/reports', { actor: s.actor, status, limit: '25', ...(cursor ? { cursor } : {}) }, ReportsPage);
  const dt = (v: string | null) => (v ? v.replace('T', ' ').slice(0, 16) + ' UTC' : '');
  const here = `${s.base}/reports`;
  return (
    <section aria-labelledby="h">
      <h2 id="h" className="text-step-2">Reports</h2>
      <p className="mt-3 flex flex-wrap gap-2">{STATUSES.map((x) => (<a key={x} href={`${here}?status=${x}`} aria-current={x === status ? 'page' : undefined} className={`rounded-control border px-3 py-1 text-step--1 ${x === status ? 'border-accent' : 'border-line'}`}>{x.toLowerCase()}</a>))}</p>
      {!r.ok ? <div className="mt-6"><ErrorState title="Could not load reports" body={r.status === 503 ? 'The bot API did not answer.' : 'The bot API refused or sent something unexpected.'} /></div>
        : r.data.items.length === 0 ? <div className="mt-6"><EmptyState title="No reports here" body="Nothing matches this filter." /></div>
        : r.data.items.map((x) => (
          <article key={x.id} className="mt-6 rounded-panel border border-line p-5">
            <p className="flex flex-wrap items-center gap-3"><Badge tone={x.status === 'OPEN' ? 'warn' : 'ok'}>{x.status.toLowerCase()}</Badge><Badge>{x.kind}</Badge><span className="font-mono text-step--1">#{x.id}{x.targetId ? ` · target ${x.targetId}` : ''}</span><span className="text-step--1 text-muted">{dt(x.createdAt)}</span></p>
            <p className="mt-3 whitespace-pre-wrap">{x.reason}</p>
            {x.contact ? <p className="mt-2 text-step--1 text-muted">Contact given: {x.contact}</p> : null}
            {x.status === 'OPEN' ? <ResolveForm id={x.id} csrf={s.csrf} /> : <p className="mt-3 text-step--1 text-muted">Resolved by {x.resolvedBy ?? 'unknown'} on {dt(x.resolvedAt)}{x.note ? `: ${x.note}` : ''}</p>}
          </article>
        ))}
      {r.ok && r.data.nextCursor ? <p className="mt-6"><a className="underline underline-offset-4" href={`${here}?status=${status}&cursor=${r.data.nextCursor}`}>Older reports</a></p> : null}
    </section>
  );
}
