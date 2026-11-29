/** Small bounded cache with expiry and in-flight sharing: when ten visitors ask for the same page at once, the bot is asked once. */
export class TtlCache<V> {
  private readonly items = new Map<string, { v: V; exp: number }>();
  private readonly inflight = new Map<string, Promise<V>>();
  constructor(private readonly max: number, private readonly now: () => number = Date.now) {}

  get size(): number { return this.items.size; }

  async getOrLoad(key: string, ttlMs: (value: V) => number, load: () => Promise<V>): Promise<V> {
    const hit = this.items.get(key);
    if (hit && hit.exp > this.now()) { this.items.delete(key); this.items.set(key, hit); return hit.v; }
    const pending = this.inflight.get(key);
    if (pending) return pending;
    const p = load().then((v) => {
      const ttl = ttlMs(v);
      if (ttl > 0) {
        this.items.delete(key);
        this.items.set(key, { v, exp: this.now() + ttl });
        while (this.items.size > this.max) { const oldest = this.items.keys().next().value; if (oldest === undefined) break; this.items.delete(oldest); }
      }
      return v;
    }).finally(() => { this.inflight.delete(key); });
    this.inflight.set(key, p);
    return p;
  }
}
