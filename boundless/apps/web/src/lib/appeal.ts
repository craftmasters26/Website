export interface AppealInput { userId: string; serverId: string; reason: string }
export type AppealErrors = Partial<Record<'userId' | 'serverId' | 'reason', true>>;

const SNOWFLAKE = /^\d{17,20}$/;

/** Shared by the form (instant feedback) and the API route (the real check). */
export function validateAppeal(input: AppealInput): AppealErrors {
  const errors: AppealErrors = {};
  if (!SNOWFLAKE.test(input.userId.trim())) errors.userId = true;
  if (input.serverId.trim() !== '' && !SNOWFLAKE.test(input.serverId.trim())) errors.serverId = true;
  const reason = input.reason.trim();
  if (reason.length < 30 || reason.length > 2000) errors.reason = true;
  return errors;
}

/** Fixed-window limiter kept in memory: enough to blunt a script on one instance. A shared limiter (Redis) arrives with the dashboard API in part 12B. */
export function createLimiter(max: number, windowMs: number, now: () => number = Date.now) {
  const hits = new Map<string, { count: number; reset: number }>();
  return (key: string): boolean => {
    const t = now();
    const entry = hits.get(key);
    if (!entry || entry.reset <= t) { hits.set(key, { count: 1, reset: t + windowMs }); return true; }
    entry.count += 1;
    return entry.count <= max;
  };
}

/** Same-origin check for browser POSTs: the Origin host must match the Host header. */
export function isSameOrigin(origin: string | null, host: string | null): boolean {
  if (!origin || !host) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}
