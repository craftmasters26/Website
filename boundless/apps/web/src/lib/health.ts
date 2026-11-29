import { apiGet } from './internalApi';
import { unwrap } from './stats';

export interface HealthView {
  ok: boolean;
  databaseOk: boolean;
  cacheOk: boolean;
  clustersUp: number;
  clustersExpected: number;
  avgPingMs: number | null;
  pendingRequests: number | null;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Reduces `/v1/health` to what is safe to show publicly. No versions, process ids or memory figures leave the server. */
export function parseHealth(raw: unknown): HealthView | null {
  if (!isObj(raw)) return null;
  const db = isObj(raw.database) ? raw.database.ok === true : false;
  const cache = isObj(raw.redis) ? raw.redis.ok === true : false;
  const cl = isObj(raw.clusters) ? raw.clusters : null;
  const up = cl && typeof cl.healthyClusters === 'number' ? cl.healthyClusters : 0;
  const expected = cl && typeof cl.expectedClusters === 'number' ? cl.expectedClusters : 0;
  const ping = cl && typeof cl.avgPingMs === 'number' && cl.avgPingMs >= 0 ? Math.round(cl.avgPingMs) : null;
  const cr = isObj(raw.changeRequests) && typeof raw.changeRequests.pending === 'number' ? raw.changeRequests.pending : null;
  return { ok: raw.ok === true, databaseOk: db, cacheOk: cache, clustersUp: up, clustersExpected: expected, avgPingMs: ping, pendingRequests: cr };
}

export async function getHealth(): Promise<HealthView | null> {
  const res = await apiGet('/v1/health', (raw) => parseHealth(unwrap(raw)), 30);
  return res.ok ? res.data : null;
}
