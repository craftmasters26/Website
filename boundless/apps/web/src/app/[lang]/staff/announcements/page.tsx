import { AnnouncementForm, EndButton } from '@/components/staff/StaffClient';
import { Badge, EmptyState, ErrorState } from '@/components/ui/primitives';
import { AnnouncementsView } from '@/lib/staff/api';
import { loadStaffPage } from '@/lib/staff/server';

export default async function Announcements({ params }: { params: Promise<{ lang: string }> }) {
  const s = await loadStaffPage((await params).lang);
  const r = await s.api.get('/v1/staff/announcements', { actor: s.actor }, AnnouncementsView);
  const dt = (v: string | null) => (v ? v.replace('T', ' ').slice(0, 16) + ' UTC' : '');
  return (
    <section aria-labelledby="h">
      <h2 id="h" className="text-step-2">Announcements</h2>
      <p className="mt-2 max-w-prose text-muted">Shown on the public status page while active. Use "incident" for a problem and "maintenance" for planned work.</p>
      <div className="mt-6"><AnnouncementForm csrf={s.csrf} /></div>
      <h3 className="mt-12 text-step-1">Recent</h3>
      {!r.ok ? <div className="mt-4"><ErrorState title="Could not load announcements" body="The bot API did not answer or sent something unexpected." /></div>
        : r.data.items.length === 0 ? <div className="mt-4"><EmptyState title="Nothing yet" body="Published announcements appear here." /></div>
        : r.data.items.map((a) => {
          const active = a.endedAt === null && (a.endsAt === null || Date.parse(a.endsAt) > Date.now());
          return (
            <article key={a.id} className="mt-4 rounded-panel border border-line p-5">
              <p className="flex flex-wrap items-center gap-3"><Badge tone={active ? 'ok' : 'neutral'}>{active ? 'active' : 'ended'}</Badge><Badge>{a.kind}</Badge><span className="font-semibold">{a.title}</span></p>
              <p className="mt-2 whitespace-pre-wrap text-muted">{a.body}</p>
              <p className="mt-2 text-step--1 text-muted">By {a.createdBy} on {dt(a.createdAt)}{a.endsAt ? ` · ends ${dt(a.endsAt)}` : ''}{a.endedAt ? ` · ended ${dt(a.endedAt)} by ${a.endedBy ?? 'unknown'}` : ''}</p>
              {active ? <div className="mt-3"><EndButton id={a.id} csrf={s.csrf} /></div> : null}
            </article>
          );
        })}
    </section>
  );
}
