import { PageBody, PageHeader } from '@/components/marketing/Page';
import { Badge, type BadgeTone } from '@/components/ui/primitives';
import { fill, getDict } from '@/lib/i18n';
import { getNotices } from '@/lib/announcements';
import { getHealth } from '@/lib/health';
import { localeFrom, pageMetadata, type LangParams } from '@/lib/page';

export const revalidate = 30;
export const generateMetadata = pageMetadata('status', (t) => ({ title: t.pages.status.title, description: t.pages.status.intro }));

export default async function Status({ params }: LangParams) {
  const locale = await localeFrom(params);
  const p = getDict(locale).pages.status;
  const [h, notices] = await Promise.all([getHealth(), getNotices()]);
  const nt = p.notices;
  const noticeTone: Record<string, BadgeTone> = { info: 'info', incident: 'danger', maintenance: 'warn' };
  const dateFmt = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short', timeZone: 'UTC' });
  const overall = h === null ? 'unknown' : h.ok ? 'ok' : 'degraded';
  const tone: Record<string, BadgeTone> = { ok: 'ok', degraded: 'warn', unknown: 'neutral' };
  const yn = (up: boolean): [string, BadgeTone] => (up ? [p.value.up, 'ok'] : [p.value.down, 'danger']);
  const rows: Array<[string, string, BadgeTone]> = h === null ? [] : [
    [p.rows.clusters, fill(p.value.of, { up: h.clustersUp, total: h.clustersExpected }), h.clustersExpected > 0 && h.clustersUp === h.clustersExpected ? 'ok' : 'warn'],
    [p.rows.ping, h.avgPingMs === null ? p.value.unknown : fill(p.value.ms, { ms: h.avgPingMs }), h.avgPingMs === null ? 'neutral' : 'info'],
    [p.rows.database, ...yn(h.databaseOk)],
    [p.rows.cache, ...yn(h.cacheOk)],
    ...(h.pendingRequests === null ? [] : [[p.rows.requests, String(h.pendingRequests), 'neutral'] as [string, string, BadgeTone]]),
  ];
  return (
    <>
      <PageHeader title={p.title} intro={p.intro} />
      <PageBody narrow>
        <p role="status" className="flex items-center gap-3 text-step-2 font-display font-bold"><Badge tone={tone[overall] ?? 'neutral'}>{overall === 'ok' ? '✓' : overall === 'degraded' ? '!' : '?'}</Badge>{p.overall[overall]}</p>
        {notices !== null ? (
          <section aria-labelledby="notices-h" className="mt-8">
            <h2 id="notices-h" className="text-step-1">{nt.title}</h2>
            {notices.length === 0 ? <p className="mt-2 text-muted">{nt.none}</p> : notices.map((n) => (
              <article key={n.id} className="mt-4 rounded-panel border border-line p-5">
                <p className="flex items-center gap-3"><Badge tone={noticeTone[n.kind] ?? 'neutral'}>{nt.kind[n.kind]}</Badge><span className="font-display font-bold">{n.title}</span></p>
                <p className="mt-2 whitespace-pre-line text-muted">{n.body}</p>
                {n.endsAt ? <p className="mt-2 text-step--1 text-muted">{fill(nt.until, { date: dateFmt.format(new Date(n.endsAt)) })} UTC</p> : null}
              </article>
            ))}
          </section>
        ) : null}
        {h === null ? <p className="mt-6 rounded-panel border border-dashed border-line p-6 text-muted">{p.unavailable}</p> : (
          <dl className="mt-8 border-t border-line">
            {rows.map(([label, value, rowTone]) => (<div key={label} className="flex items-center justify-between gap-4 border-b border-line py-4"><dt>{label}</dt><dd><Badge tone={rowTone}>{value}</Badge></dd></div>))}
          </dl>
        )}
      </PageBody>
    </>
  );
}
