import { createHttpBotApi, type BotApi } from '../botApi';
import { getKV, type KV } from '../kv';
import { oauthConfigFromEnv, type OAuthConfig } from '../auth/oauth';
import { SessionService } from '../auth/session';
import { trustedHops } from './http';

export interface Deps {
  kv: KV;
  sessions: SessionService;
  bot: BotApi;
  oauth: OAuthConfig | null;
  siteUrl: string;
  /** HTTPS site: cookies get `Secure` and the `__Host-` prefix. */
  secure: boolean;
  secret: string;
  hops: number;
  fetchFn: typeof fetch;
  now: () => number;
}

export class ConfigError extends Error {}

export function makeDeps(env: Record<string, string | undefined>, kv: KV, bot: BotApi, fetchFn: typeof fetch = fetch, now: () => number = Date.now): Deps {
  const secret = env.SESSION_SECRET ?? '';
  if (secret.length < 32) throw new ConfigError('SESSION_SECRET must be at least 32 characters');
  const siteUrl = (env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/$/, '');
  return { kv, sessions: new SessionService(kv, secret, now), bot, oauth: oauthConfigFromEnv(env, siteUrl), siteUrl, secure: siteUrl.startsWith('https://'), secret, hops: trustedHops(env), fetchFn, now };
}

let cached: Promise<Deps> | null = null;

/** Built once per process from the environment. Throws `ConfigError` when the site is not configured for login. */
export function getDeps(): Promise<Deps> {
  cached ??= (async () => makeDeps(process.env, await getKV(), createHttpBotApi()))();
  cached.catch(() => { cached = null; });
  return cached;
}
