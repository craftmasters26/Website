import { headers } from 'next/headers';
import { getKV } from './kv';
import { POLICIES, rateLimit } from './security/ratelimit';
import { clientIp, trustedHops } from './api/http';

/** Per-address limit for public pages. Fails open (and says so in the log) if Redis is down, because a public page should stay up. */
export async function publicPageAllowed(): Promise<boolean> {
  try {
    const h = await headers();
    const ip = clientIp(h, trustedHops());
    const agent = h.get('user-agent') ?? '';
    const policy = agent.length < 5 ? POLICIES.leaderboardNoAgent : POLICIES.leaderboard;
    const r = await rateLimit(await getKV(), 'lb', ip, policy);
    return r.allowed;
  } catch (e) {
    console.error(JSON.stringify({ msg: 'public limiter unavailable', err: e instanceof Error ? e.message : 'unknown' }));
    return true;
  }
}
