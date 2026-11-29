import type { KV } from '../kv';

export interface Policy { limit: number; windowSeconds: number }

/** Per client address (and per user for writes). Tuned to stop scripts, not people. */
export const POLICIES = {
  auth: { limit: 20, windowSeconds: 60 },
  read: { limit: 120, windowSeconds: 60 },
  write: { limit: 30, windowSeconds: 60 },
  slugCheck: { limit: 30, windowSeconds: 60 },
  leaderboard: { limit: 60, windowSeconds: 60 },
  /** Requests with no User-Agent are almost always scripts. */
  leaderboardNoAgent: { limit: 10, windowSeconds: 60 },
} as const satisfies Record<string, Policy>;

export interface LimitResult { allowed: boolean; remaining: number; retryAfterSeconds: number }

/** Fixed-window counter in the shared KV, so every instance of the site counts together. */
export async function rateLimit(kv: KV, bucket: string, id: string, policy: Policy, now: number = Date.now()): Promise<LimitResult> {
  const windowMs = policy.windowSeconds * 1000;
  const index = Math.floor(now / windowMs);
  const count = await kv.incr(`rl:${bucket}:${id}:${index}`, policy.windowSeconds + 5);
  const retryAfterSeconds = Math.max(1, Math.ceil(((index + 1) * windowMs - now) / 1000));
  return { allowed: count <= policy.limit, remaining: Math.max(0, policy.limit - count), retryAfterSeconds };
}
