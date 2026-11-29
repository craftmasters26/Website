import { ConfigError, getDeps, type Deps } from './deps';
import { apiError } from './http';

/** Runs a handler with the process-wide dependencies. Missing configuration is a 503; anything unexpected is a generic 500 with nothing leaked. */
export async function run(fn: (deps: Deps) => Promise<Response>): Promise<Response> {
  let deps: Deps;
  try { deps = await getDeps(); } catch (e) {
    if (!(e instanceof ConfigError)) console.error(JSON.stringify({ msg: 'deps failed', err: e instanceof Error ? e.message : 'unknown' }));
    return apiError('unavailable', 503);
  }
  try { return await fn(deps); } catch (e) {
    console.error(JSON.stringify({ msg: 'api handler failed', err: e instanceof Error ? e.name : 'unknown' }));
    return apiError('internal', 500);
  }
}

export type GuildParams = { params: Promise<{ id: string }> };
