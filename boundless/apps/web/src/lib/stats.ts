import { apiGet } from './internalApi';

export interface PublicStats { servers: number; members: number | null; attacksBlocked: number; levelsEarned: number; generatedAt: string }

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** Validates the `/v1/stats` body. Returns null for anything unexpected, so the page shows "unavailable" instead of wrong numbers. */
export function parseStats(raw: unknown): PublicStats | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (!isCount(r.servers) || !isCount(r.attacksBlocked) || !isCount(r.levelsEarned)) return null;
  if (r.members !== null && r.members !== undefined && !isCount(r.members)) return null;
  return { servers: r.servers, members: (r.members as number | null | undefined) ?? null, attacksBlocked: r.attacksBlocked, levelsEarned: r.levelsEarned, generatedAt: typeof r.generatedAt === 'string' ? r.generatedAt : new Date(0).toISOString() };
}

/** The API wraps results as `{ ok: true, data }` in some routes and returns the object directly in others; accept both. */
export function unwrap(raw: unknown): unknown {
  if (typeof raw === 'object' && raw !== null && 'data' in raw) return (raw as { data: unknown }).data;
  return raw;
}

export async function getPublicStats(): Promise<PublicStats | null> {
  const res = await apiGet('/v1/stats', (raw) => parseStats(unwrap(raw)));
  return res.ok ? res.data : null;
}

/** Compact count for the hero: 1 234 567 becomes "1.2M". Locale-aware digits through Intl. */
export function formatCount(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}
