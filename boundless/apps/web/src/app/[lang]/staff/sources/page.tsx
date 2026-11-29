import { ReenableButton } from '@/components/staff/StaffClient';
import { Badge, EmptyState, ErrorState } from '@/components/ui/primitives';
import { SourcesView } from '@/lib/staff/api';
import { loadStaffPage } from '@/lib/staff/server';

type SP = { searchParams: Promise<{ filter?: string }>; params: Promise<{ lang: string }> };
const FILTERS = ['problem', 'disabled', 'all'];

export default async function Sources({ params, searchParams }: SP) {
  const s = await loadStaffPage((await params).lang);
  const f = (await searchParams).filter ?? 'problem';
  const filter = FILTERS.includes(f) ? f : 'problem';
  const r = await s.api.get('/v1/staff/sources', { actor: s.actor, filter }, SourcesView);
  const here = `${s.base}/sources`;
  const dt = (v: string | null) => (v ? v.replace('T', ' ').slice(0, 16) : 'never');
  return (
    <section aria-labelledby="h">
      <h2 id="h" className="text-step-2">Social sources</h2>
      {r.ok ? <p className="mt-3 flex flex-wrap gap-2"><Badge tone="ok">{r.data.totals.active} active</Badge><Badge tone="warn">{r.data.totals.failing} failing</Badge><Badge tone="danger">{r.data.totals.disabled} disabled</Badge></p> : null}
      <p className="mt-3 flex flex-wrap gap-2">{FILTERS.map((x) => (<a key={x} href={`${here}?filter=${x}`} aria-current={x === filter ? 'page' : undefined} className={`rounded-control border px-3 py-1 text-step--1 ${x === filter ? 'border-accent' : 'border-line'}`}>{x}</a>))}</p>
      {!r.ok ? <div className="mt-6"><ErrorState title="Could not load sources" body="The bot API did not answer or sent something unexpected." /></div>
        : r.data.items.length === 0 ? <div className="mt-6"><EmptyState title="No sources here" body="Nothing is failing right now." /></div>
        : (
          <div className="mt-6 overflow-x-auto"><table className="w-full text-left text-step--1"><caption className="sr-only">Social sources, worst first</caption>
            <thead><tr className="border-b border-line"><th scope="col" className="py-2 pr-4">Source</th><th scope="col" className="pr-4">Status</th><th scope="col" className="pr-4">Failures</th><th scope="col" className="pr-4">Last success (UTC)</th><th scope="col" className="pr-4">Last error</th><th scope="col"><span className="sr-only">Action</span></th></tr></thead>
            <tbody>{r.data.items.map((x) => (
              <tr key={`${x.provider}/${x.sourceId}`} className="border-b border-line align-top">
                <th scope="row" className="py-3 pr-4 font-normal"><span className="font-semibold">{x.provider}</span><br /><span className="font-mono">{x.displayName ?? x.sourceId}</span></th>
                <td className="pr-4"><Badge tone={x.status === 'disabled' ? 'danger' : x.failures > 0 ? 'warn' : 'ok'}>{x.status}</Badge></td>
                <td className="pr-4">{x.failures}</td><td className="pr-4">{dt(x.lastSuccessAt)}</td>
                <td className="max-w-xs pr-4 break-words">{x.disabledReason ?? x.lastError ?? ''}</td>
                <td>{x.status === 'disabled' || x.failures > 0 ? <ReenableButton provider={x.provider} sourceId={x.sourceId} csrf={s.csrf} /> : null}</td>
              </tr>))}</tbody></table></div>
        )}
    </section>
  );
}
