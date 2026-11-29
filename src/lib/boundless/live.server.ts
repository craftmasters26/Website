import { apiGet } from "./internal-api.server";

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const unwrap = (raw: unknown): unknown => (isObj(raw) && "data" in raw ? raw.data : raw);
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

export interface PublicStats { servers: number; members: number | null; attacksBlocked: number; levelsEarned: number }
export interface HealthView { ok: boolean; databaseOk: boolean; cacheOk: boolean; clustersUp: number; clustersExpected: number; avgPingMs: number | null; pendingRequests: number | null }

/** Reduces the bot API's /v1/stats to the four public numbers. Anything unexpected becomes null (the page then says "unavailable"). */
export function parseStats(raw: unknown): PublicStats | null {
  const r = unwrap(raw);
  if (!isObj(r) || !isCount(r.servers) || !isCount(r.attacksBlocked) || !isCount(r.levelsEarned)) return null;
  const members = isCount(r.members) ? r.members : null;
  return { servers: r.servers, members, attacksBlocked: r.attacksBlocked, levelsEarned: r.levelsEarned };
}

/** Reduces /v1/health to what is safe to show publicly: no versions, process ids or memory figures. */
export function parseHealth(raw: unknown): HealthView | null {
  const r = unwrap(raw);
  if (!isObj(r)) return null;
  const cl = isObj(r.clusters) ? r.clusters : null;
  return {
    ok: r.ok === true,
    databaseOk: isObj(r.database) ? r.database.ok === true : false,
    cacheOk: isObj(r.redis) ? r.redis.ok === true : false,
    clustersUp: cl && typeof cl.healthyClusters === "number" ? cl.healthyClusters : 0,
    clustersExpected: cl && typeof cl.expectedClusters === "number" ? cl.expectedClusters : 0,
    avgPingMs: cl && typeof cl.avgPingMs === "number" && cl.avgPingMs >= 0 ? Math.round(cl.avgPingMs) : null,
    pendingRequests: isObj(r.changeRequests) && typeof r.changeRequests.pending === "number" ? r.changeRequests.pending : null,
  };
}

// Tiny in-memory cache so a crowd of visitors is one request to the bot, not one each.
const cache = new Map<string, { at: number; value: unknown }>();
async function cached<T>(key: string, ttlMs: number, load: () => Promise<T | null>): Promise<T | null> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T | null;
  const value = await load();
  if (value !== null) cache.set(key, { at: Date.now(), value });
  return value ?? (hit ? (hit.value as T) : null);
}

export const getStats = () => cached("stats", 120_000, async () => { const r = await apiGet("/v1/stats", parseStats); return r.ok ? r.data : null; });
export const getHealth = () => cached("health", 30_000, async () => { const r = await apiGet("/v1/health", parseHealth); return r.ok ? r.data : null; });
