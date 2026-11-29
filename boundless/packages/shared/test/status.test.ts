import { describe, it, expect } from 'vitest';
import { summarizeClusters, type ClusterStatus } from '../src/status';

const mk = (id: number, over: Partial<ClusterStatus> = {}): ClusterStatus => ({
  id, shards: [id * 2, id * 2 + 1], guilds: 100, pingMs: 40, ready: true, uptimeSec: 10, rssMb: 300, heapMb: 150, pid: 1, version: '0.1.0', ts: 1_000_000, ...over,
});

describe('summarizeClusters', () => {
  it('is ok when every expected cluster is fresh and ready', () => {
    const s = summarizeClusters([mk(0), mk(1)], 2, 1_010_000);
    expect(s.ok).toBe(true);
    expect(s.totalGuilds).toBe(200);
    expect(s.totalShards).toBe(4);
    expect(s.avgPingMs).toBe(40);
  });
  it('reports stale, unready and missing clusters', () => {
    const s = summarizeClusters([mk(0), mk(1, { ts: 900_000 }), mk(2, { ready: false })], 4, 1_010_000);
    expect(s.ok).toBe(false);
    expect(s.healthyClusters).toBe(1);
    expect(s.missing).toEqual([3]);
  });
  it('adds up events per second and finds the largest memory use', () => {
    const s = summarizeClusters([mk(0, { eventsPerSec: 120.5, rssMb: 410 }), mk(1, { eventsPerSec: 80, rssMb: 650 }), mk(2)], 3, 1_010_000);
    expect(s.totalEventsPerSec).toBe(200.5);
    expect(s.maxRssMb).toBe(650);
  });
});
