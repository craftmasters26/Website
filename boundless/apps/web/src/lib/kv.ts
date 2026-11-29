/**
 * Small key-value interface over Redis. Sessions, rate limits and caches only need these seven calls, so tests use the
 * in-memory version and production uses Redis (`REDIS_URL`). In production there is no silent fallback to memory:
 * a missing Redis means the auth routes answer 503 instead of keeping sessions in one process.
 */
export interface KV {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  del(...keys: string[]): Promise<void>;
  /** Adds one and returns the new count. The expiry is set when the key is created. */
  incr(key: string, ttlSeconds: number): Promise<number>;
  sadd(key: string, member: string, ttlSeconds: number): Promise<void>;
  srem(key: string, member: string): Promise<void>;
  smembers(key: string): Promise<string[]>;
}

/** Only the ioredis calls used here, so the real client fits and fakes stay small. */
export interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: 'EX', seconds: number): Promise<unknown>;
  del(...keys: string[]): Promise<number>;
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
  sadd(key: string, ...members: string[]): Promise<number>;
  srem(key: string, ...members: string[]): Promise<number>;
  smembers(key: string): Promise<string[]>;
}

export function createRedisKV(r: RedisLike): KV {
  return {
    get: (k) => r.get(k),
    set: async (k, v, ttl) => { await r.set(k, v, 'EX', ttl); },
    del: async (...keys) => { if (keys.length > 0) await r.del(...keys); },
    incr: async (k, ttl) => { const n = await r.incr(k); if (n === 1) await r.expire(k, ttl); return n; },
    sadd: async (k, m, ttl) => { await r.sadd(k, m); await r.expire(k, ttl); },
    srem: async (k, m) => { await r.srem(k, m); },
    smembers: (k) => r.smembers(k),
  };
}

/** In-memory KV with a clock you can move. For tests and `npm run dev` without Redis. Never used in production. */
export class MemoryKV implements KV {
  private readonly values = new Map<string, { v: string; exp: number }>();
  private readonly sets = new Map<string, { m: Set<string>; exp: number }>();
  constructor(private readonly now: () => number = Date.now) {}
  private live<T extends { exp: number }>(map: Map<string, T>, key: string): T | undefined {
    const e = map.get(key);
    if (e && e.exp <= this.now()) { map.delete(key); return undefined; }
    return e;
  }
  async get(key: string): Promise<string | null> { return this.live(this.values, key)?.v ?? null; }
  async set(key: string, value: string, ttl: number): Promise<void> { this.values.set(key, { v: value, exp: this.now() + ttl * 1000 }); }
  async del(...keys: string[]): Promise<void> { for (const k of keys) { this.values.delete(k); this.sets.delete(k); } }
  async incr(key: string, ttl: number): Promise<number> {
    const e = this.live(this.values, key);
    const n = (e ? Number(e.v) : 0) + 1;
    this.values.set(key, { v: String(n), exp: e ? e.exp : this.now() + ttl * 1000 });
    return n;
  }
  async sadd(key: string, member: string, ttl: number): Promise<void> {
    const e = this.live(this.sets, key) ?? { m: new Set<string>(), exp: 0 };
    e.m.add(member); e.exp = this.now() + ttl * 1000; this.sets.set(key, e);
  }
  async srem(key: string, member: string): Promise<void> { this.live(this.sets, key)?.m.delete(member); }
  async smembers(key: string): Promise<string[]> { return [...(this.live(this.sets, key)?.m ?? [])]; }
}

let shared: Promise<KV> | null = null;
let memoryFallback: MemoryKV | null = null;

/** One KV per process. Redis when `REDIS_URL` is set; memory only outside production. */
export function getKV(env: Record<string, string | undefined> = process.env): Promise<KV> {
  if (shared) return shared;
  const url = env.REDIS_URL;
  if (url) {
    shared = (async () => {
      const mod = await import('ioredis');
      const Redis = mod.default;
      const client = new Redis(url, { maxRetriesPerRequest: 2, enableOfflineQueue: false, lazyConnect: false });
      client.on('error', () => { /* reconnects on its own; failed commands surface as errors in the handlers */ });
      return createRedisKV(client as unknown as RedisLike);
    })();
    return shared;
  }
  if (env.NODE_ENV === 'production') return Promise.reject(new Error('REDIS_URL is required in production'));
  memoryFallback ??= new MemoryKV();
  shared = Promise.resolve(memoryFallback);
  return shared;
}
