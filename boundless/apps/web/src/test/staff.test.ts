import { describe, expect, it, vi } from 'vitest';
import type { z } from 'zod';
import { staffAction } from '@/lib/staff/actions';
import { createStaffApi, type StaffApi, type StaffResult } from '@/lib/staff/api';
import { isStaffUser, staffIdsFromEnv } from '@/lib/staff/ids';
import { handleIntake } from '@/lib/intake';
import { validateReport } from '@/lib/report';
import { buildErrorReport, reportError, scrub } from '@/lib/errorReport';
import { G1, MANAGE_GUILD, SITE, U1, harness, manager, post, signIn } from './helpers';

const STAFF_ENV = { STAFF_USER_IDS: ` ${U1}, nonsense ` };
const SECRET = 's'.repeat(40);

class FakeStaffApi implements StaffApi {
  posts: Array<{ path: string; body: Record<string, unknown> }> = [];
  result: StaffResult<unknown> = { ok: true, data: {} };
  async get<T>(_p: string, _q: Record<string, string>, _s: z.ZodType<T>): Promise<StaffResult<T>> { return { ok: false, status: 503 }; }
  async post(path: string, body: Record<string, unknown>) { this.posts.push({ path, body }); return this.result; }
}

describe('staff allow-list', () => {
  it('reads only real Discord ids', () => {
    expect([...staffIdsFromEnv(STAFF_ENV)]).toEqual([U1]);
    expect(isStaffUser(U1, STAFF_ENV)).toBe(true);
    expect(isStaffUser('999999999999999999', STAFF_ENV)).toBe(false);
    expect(isStaffUser(U1, {})).toBe(false);
    expect(isStaffUser('x', { STAFF_USER_IDS: 'x' })).toBe(false);
  });
});

describe('staff actions (POST /api/staff/...)', () => {
  const decide = ['appeals', '5', 'decide'];
  it('answers 404 for a path that is not an action, with no session at all', async () => {
    const h = harness(); const api = new FakeStaffApi();
    expect((await staffAction(h.deps, api, post('/api/staff/nope', {}), ['nope'], STAFF_ENV)).status).toBe(404);
    expect((await staffAction(h.deps, api, post('/api/staff/appeals/x/decide', {}), ['appeals', 'x', 'decide'], STAFF_ENV)).status).toBe(404);
  });
  it('needs a session, a same-site Origin and the CSRF token', async () => {
    const h = harness(); const api = new FakeStaffApi(); const s = await signIn(h, [manager(G1)]);
    const body = { decision: 'deny' };
    expect((await staffAction(h.deps, api, post('/api/staff/appeals/5/decide', body), decide, STAFF_ENV)).status).toBe(401);
    expect((await staffAction(h.deps, api, post('/api/staff/appeals/5/decide', body, { cookie: s.cookie }), decide, STAFF_ENV)).status).toBe(403);
    expect((await staffAction(h.deps, api, post('/api/staff/appeals/5/decide', body, { cookie: s.cookie, csrf: 'wrong' }), decide, STAFF_ENV)).status).toBe(403);
    expect((await staffAction(h.deps, api, post('/api/staff/appeals/5/decide', body, { cookie: s.cookie, csrf: s.csrf, origin: 'https://evil.test' }), decide, STAFF_ENV)).status).toBe(403);
    expect(api.posts).toHaveLength(0);
  });
  it('treats a signed-in person who is not staff as if the page did not exist, and never calls the bot', async () => {
    const h = harness(); const api = new FakeStaffApi(); const s = await signIn(h, [manager(G1)], '555555555555555555');
    const res = await staffAction(h.deps, api, post('/api/staff/appeals/5/decide', { decision: 'accept' }, { cookie: s.cookie, csrf: s.csrf }), decide, STAFF_ENV);
    expect(res.status).toBe(404);
    expect(api.posts).toHaveLength(0);
  });
  it('sends the acting staff member from the session, and refuses a body that tries to name someone else', async () => {
    const h = harness(); const api = new FakeStaffApi(); const s = await signIn(h, [manager(G1)]);
    const ok = await staffAction(h.deps, api, post('/api/staff/appeals/5/decide', { decision: 'accept', note: 'fine' }, { cookie: s.cookie, csrf: s.csrf }), decide, STAFF_ENV);
    expect(ok.status).toBe(200);
    expect(api.posts).toEqual([{ path: '/v1/staff/appeals/5/decide', body: { decision: 'accept', note: 'fine', actor: U1 } }]);
    const spoof = await staffAction(h.deps, api, post('/api/staff/appeals/5/decide', { decision: 'accept', actor: '999999999999999999' }, { cookie: s.cookie, csrf: s.csrf }), decide, STAFF_ENV);
    expect(spoof.status).toBe(400);
    expect(api.posts).toHaveLength(1);
  });
  it('validates each action strictly', async () => {
    const h = harness(); const api = new FakeStaffApi(); const s = await signIn(h, [manager(G1)]);
    const go = (segs: string[], body: unknown) => staffAction(h.deps, api, post(`/api/staff/${segs.join('/')}`, body, { cookie: s.cookie, csrf: s.csrf }), segs, STAFF_ENV);
    expect((await go(decide, { decision: 'maybe' })).status).toBe(400);
    expect((await go(['announcements'], { kind: 'ad', title: 'Hello there', body: 'x' })).status).toBe(400);
    expect((await go(['announcements'], { kind: 'info', title: 'x', body: 'y' })).status).toBe(400);
    expect((await go(['sources', 'reenable'], { provider: 'bad provider!', sourceId: 'a' })).status).toBe(400);
    expect((await go(['announcements', '7', 'end'], { extra: 1 })).status).toBe(400);
    expect(api.posts).toHaveLength(0);
    expect((await go(['announcements'], { kind: 'incident', title: 'Delays', body: 'Alerts are late.' })).status).toBe(200);
    expect((await go(['reports', '9', 'resolve'], {})).status).toBe(200);
    expect((await go(['sources', 'reenable'], { provider: 'twitch', sourceId: 'abc' })).status).toBe(200);
    expect((await go(['announcements', '7', 'end'], {})).status).toBe(200);
    expect(api.posts.map((p) => p.path)).toEqual(['/v1/staff/announcements', '/v1/staff/reports/9/resolve', '/v1/staff/sources/reenable', '/v1/staff/announcements/7/end']);
  });
  it('maps the bot answer: 409 conflict, 403 and 404 look like not found, the rest unavailable', async () => {
    const h = harness(); const api = new FakeStaffApi(); const s = await signIn(h, [manager(G1)]);
    const go = () => staffAction(h.deps, api, post('/api/staff/appeals/5/decide', { decision: 'deny' }, { cookie: s.cookie, csrf: s.csrf }), decide, STAFF_ENV);
    for (const [bot, mine] of [[409, 409], [403, 404], [404, 404], [400, 400], [429, 429], [500, 503], [503, 503]] as const) { api.result = { ok: false, status: bot }; expect((await go()).status, `bot ${bot}`).toBe(mine); }
  });
});

describe('signed calls to the bot API', () => {
  it('signs GET and POST, sorts the query, and does nothing when the secret is missing', async () => {
    const seen: Array<{ url: string; method: string; headers: Headers }> = [];
    const fetchFn = (async (url: string, init: RequestInit) => { seen.push({ url, method: String(init.method), headers: new Headers(init.headers) }); return new Response(JSON.stringify({ data: { items: [], nextCursor: null } }), { status: 200 }); }) as unknown as typeof fetch;
    const api = createStaffApi({ BOUNDLESS_API_URL: 'http://api.test:9380/', INTERNAL_API_SECRET: SECRET }, fetchFn);
    const { AppealsPage } = await import('@/lib/staff/api');
    const r = await api.get('/v1/staff/appeals', { status: 'PENDING', actor: U1 }, AppealsPage);
    expect(r).toEqual({ ok: true, data: { items: [], nextCursor: null } });
    expect(seen[0]?.url).toBe(`http://api.test:9380/v1/staff/appeals?actor=${U1}&status=PENDING`);
    expect([...(seen[0]?.headers.keys() ?? [])].some((k) => k.startsWith('x-'))).toBe(true);
    await api.post('/v1/staff/reports/1/resolve', { actor: U1 });
    expect(seen[1]?.method).toBe('POST');
    const off = createStaffApi({}, fetchFn);
    expect(await off.post('/x', {})).toEqual({ ok: false, status: 503 });
    expect(seen).toHaveLength(2);
  });
  it('treats an unexpected answer shape as a bad gateway', async () => {
    const fetchFn = (async () => new Response(JSON.stringify({ items: 'nope' }), { status: 200 })) as unknown as typeof fetch;
    const { AppealsPage } = await import('@/lib/staff/api');
    expect(await createStaffApi({ BOUNDLESS_API_URL: 'http://a.test', INTERNAL_API_SECRET: SECRET }, fetchFn).get('/v1/staff/appeals', {}, AppealsPage)).toEqual({ ok: false, status: 502 });
  });
});

describe('public intake (appeals and reports)', () => {
  const env = { NEXT_PUBLIC_SITE_URL: SITE, BOUNDLESS_API_URL: 'http://api.test:9380', INTERNAL_API_SECRET: SECRET, TRUSTED_PROXY_HOPS: '1' };
  const req = (body: unknown, o: { origin?: string | null; xff?: string } = {}) => new Request(`${SITE}/api/report`, { method: 'POST', headers: { host: 'site.test', 'content-type': 'application/json', 'x-forwarded-for': o.xff ?? '1.1.1.1, 2.2.2.2', ...(o.origin === null ? {} : { origin: o.origin ?? SITE }) }, body: JSON.stringify(body) });
  const parse = (raw: Record<string, unknown>) => (typeof raw.reason === 'string' && raw.reason.length > 3 ? ({ ok: true, payload: { reason: raw.reason.trim() } } as const) : ({ ok: false, fields: { reason: true } } as const));
  const opts = (over: Partial<Parameters<typeof handleIntake>[1]> = {}) => ({ path: '/v1/reports', allow: () => true, parse, env, fetchFn: (async () => new Response('{}', { status: 202 })) as unknown as typeof fetch, ...over });

  it('rejects a foreign or missing Origin', async () => {
    expect((await handleIntake(req({ reason: 'long enough' }, { origin: 'https://evil.test' }), opts())).status).toBe(403);
    expect((await handleIntake(req({ reason: 'long enough' }, { origin: null }), opts())).status).toBe(403);
  });
  it('keys the rate limit on the address a trusted proxy saw (right side), not on what the visitor typed (left side)', async () => {
    const keys: string[] = [];
    await handleIntake(req({ reason: 'long enough' }, { xff: '6.6.6.6, 2.2.2.2' }), opts({ allow: (k) => { keys.push(k); return true; } }));
    expect(keys).toEqual(['2.2.2.2']);
    expect((await handleIntake(req({ reason: 'long enough' }), opts({ allow: () => false }))).status).toBe(429);
  });
  it('validates, caps the body and refuses non-JSON', async () => {
    expect((await handleIntake(req({ reason: 'x' }), opts())).status).toBe(400);
    expect((await handleIntake(new Request(`${SITE}/api/report`, { method: 'POST', headers: { host: 'site.test', origin: SITE, 'x-forwarded-for': '1.1.1.1, 2.2.2.2' }, body: 'not json' }), opts())).status).toBe(400);
    expect((await handleIntake(req({ reason: 'y'.repeat(20_000) }), opts())).status).toBe(413);
  });
  it('says unavailable instead of pretending, when the bot API is not set up or does not know the route', async () => {
    expect((await handleIntake(req({ reason: 'long enough' }), opts({ env: { NEXT_PUBLIC_SITE_URL: SITE } }))).status).toBe(503);
    expect((await handleIntake(req({ reason: 'long enough' }), opts({ fetchFn: (async () => new Response('', { status: 404 })) as unknown as typeof fetch }))).status).toBe(503);
    expect((await handleIntake(req({ reason: 'long enough' }), opts({ fetchFn: (async () => { throw new Error('down'); }) as unknown as typeof fetch }))).status).toBe(503);
  });
  it('forwards a signed, validated payload and answers 202', async () => {
    const calls: Array<{ url: string; body: string; headers: Headers }> = [];
    const fetchFn = (async (url: string, init: RequestInit) => { calls.push({ url, body: String(init.body), headers: new Headers(init.headers) }); return new Response('{}', { status: 202 }); }) as unknown as typeof fetch;
    const res = await handleIntake(req({ reason: '  long enough  ', extra: 'dropped' }), opts({ fetchFn }));
    expect(res.status).toBe(202);
    expect(calls[0]?.url).toBe('http://api.test:9380/v1/reports');
    expect(JSON.parse(calls[0]?.body ?? '{}')).toEqual({ reason: 'long enough' });
    expect([...(calls[0]?.headers.keys() ?? [])].some((k) => k.startsWith('x-'))).toBe(true);
  });
  it('validates reports', () => {
    const ok = { kind: 'bug', targetId: '', reason: 'something broke today', contact: '' };
    expect(validateReport(ok)).toEqual({});
    expect(validateReport({ ...ok, kind: 'spam' })).toEqual({ kind: true });
    expect(validateReport({ ...ok, targetId: '123' })).toEqual({ targetId: true });
    expect(validateReport({ ...ok, reason: 'short' })).toEqual({ reason: true });
    expect(validateReport({ ...ok, contact: 'c'.repeat(201) })).toEqual({ contact: true });
  });
});

describe('error reporting', () => {
  it('scrubs tokens, ids and query values from messages', () => {
    const token = 'MTIzNDU2Nzg5MDEyMzQ1Njc4OQ.GaBcDe.' + 'x'.repeat(30);
    const out = scrub(`failed for ${token} user 123456789012345678 at /a?code=secret&state=zzz Bearer abc.def`);
    expect(out).not.toMatch(/MTIz|secret|zzz|abc\.def|123456789012345678/);
    expect(out).toContain('[token]');
    expect(scrub('x'.repeat(1000))).toHaveLength(300);
  });
  it('keeps only the route, method and a scrubbed message', () => {
    const r = buildErrorReport(Object.assign(new Error('boom'), { digest: 'abc123' }), { path: '/api/guilds/222222222222222222/requests?x=1', method: 'POST' }, { routeType: 'route' }, new Date('2026-11-28T00:00:00Z'), 'r1');
    expect(r).toEqual({ time: '2026-11-28T00:00:00.000Z', name: 'Error', message: 'boom', digest: 'abc123', method: 'POST', path: '/api/guilds/:id/requests', routeType: 'route', release: 'r1' });
    expect(buildErrorReport('plain', { path: '/', method: 'GET' }, {}).message).toBe('plain');
  });
  it('writes a log line, posts only to https, and never throws', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const report = buildErrorReport(new Error('x'), { path: '/p', method: 'GET' }, {});
    const sent: string[] = [];
    const fetchFn = (async (url: string) => { sent.push(url); return new Response('ok'); }) as unknown as typeof fetch;
    await reportError(report, {}, fetchFn);
    await reportError(report, { ERROR_REPORT_URL: 'http://insecure.test/hook' }, fetchFn);
    expect(sent).toEqual([]);
    await reportError(report, { ERROR_REPORT_URL: 'https://hook.test/in', ERROR_REPORT_TOKEN: 't' }, fetchFn);
    expect(sent).toEqual(['https://hook.test/in']);
    await expect(reportError(report, { ERROR_REPORT_URL: 'https://hook.test/in' }, (async () => { throw new Error('down'); }) as unknown as typeof fetch)).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalledTimes(4);
    spy.mockRestore();
  });
});
void MANAGE_GUILD;
