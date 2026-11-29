/** Heartbeat each bot cluster writes to Redis every 10s (TTL 30s). The manager's /status aggregates them. */
export interface ClusterStatus {
  id: number;
  shards: number[];
  guilds: number;
  /** Members across this cluster's servers (sum of Discord member counts). Absent in older heartbeats. */
  members?: number;
  pingMs: number;
  ready: boolean;
  uptimeSec: number;
  rssMb: number;
  heapMb: number;
  /** Gateway packets per second over the last 30 s. Absent in heartbeats from older versions. */
  eventsPerSec?: number;
  pid: number;
  version: string;
  ts: number;
}

export interface StatusSummary {
  ok: boolean;
  expectedClusters: number;
  healthyClusters: number;
  totalGuilds: number;
  /** Sum over clusters that reported it; 0 when none did. */
  totalMembers: number;
  totalShards: number;
  avgPingMs: number;
  /** Sum over all clusters that reported. */
  totalEventsPerSec: number;
  /** Largest resident memory of any cluster: the number to compare with the memory budget in docs/capacity.md. */
  maxRssMb: number;
  clusters: Array<ClusterStatus & { healthy: boolean; ageMs: number }>;
  missing: number[];
}

/** A cluster is healthy if it is ready and its heartbeat is fresher than `staleAfterMs`. */
export function summarizeClusters(statuses: readonly ClusterStatus[], expectedClusters: number, now: number, staleAfterMs = 45_000): StatusSummary {
  const clusters = [...statuses]
    .sort((a, b) => a.id - b.id)
    .map((s) => ({ ...s, ageMs: now - s.ts, healthy: s.ready && now - s.ts <= staleAfterMs }));
  const healthy = clusters.filter((c) => c.healthy);
  const seen = new Set(clusters.map((c) => c.id));
  const missing: number[] = [];
  for (let i = 0; i < expectedClusters; i++) if (!seen.has(i)) missing.push(i);
  const pings = healthy.map((c) => c.pingMs).filter((p) => p >= 0);
  return {
    ok: expectedClusters > 0 && healthy.length === expectedClusters,
    expectedClusters,
    healthyClusters: healthy.length,
    totalGuilds: clusters.reduce((n, c) => n + c.guilds, 0),
    totalMembers: clusters.reduce((n, c) => n + (c.members ?? 0), 0),
    totalShards: clusters.reduce((n, c) => n + c.shards.length, 0),
    totalEventsPerSec: Math.round(clusters.reduce((n, c) => n + (c.eventsPerSec ?? 0), 0) * 10) / 10,
    maxRssMb: clusters.reduce((m, c) => Math.max(m, c.rssMb), 0),
    avgPingMs: pings.length ? Math.round(pings.reduce((a, b) => a + b, 0) / pings.length) : -1,
    clusters,
    missing,
  };
}
