import { apiGet } from './internalApi';
import { unwrap } from './stats';

export type NoticeKind = 'info' | 'incident' | 'maintenance';
export interface Notice { id: string; kind: NoticeKind; title: string; body: string; endsAt: string | null }
const KINDS: readonly string[] = ['info', 'incident', 'maintenance'];
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Public notices from the bot API. Anything that is not the expected shape is dropped; text is later rendered as text only. */
export function parseNotices(raw: unknown): Notice[] | null {
  const body = unwrap(raw);
  const list = isObj(body) && Array.isArray(body.items) ? body.items : null;
  if (!list) return null;
  const out: Notice[] = [];
  for (const r of list.slice(0, 10)) {
    if (!isObj(r) || typeof r.id !== 'string' || typeof r.title !== 'string' || typeof r.body !== 'string' || typeof r.kind !== 'string' || !KINDS.includes(r.kind)) continue;
    const ends = typeof r.endsAt === 'string' && !Number.isNaN(Date.parse(r.endsAt)) ? r.endsAt : null;
    out.push({ id: r.id.slice(0, 20), kind: r.kind as NoticeKind, title: r.title.slice(0, 120), body: r.body.slice(0, 2000), endsAt: ends });
  }
  return out;
}

/** null = the bot API could not be reached (the status page then shows no announcements section at all). */
export async function getNotices(): Promise<Notice[] | null> {
  const res = await apiGet('/v1/announcements', parseNotices, 30);
  return res.ok ? res.data : null;
}
