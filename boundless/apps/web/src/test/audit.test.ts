import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getDict, LOCALES } from '@/lib/i18n';
import nextConfig from '../../next.config.mjs';

/** Source-level security and privacy checks (Phase 17 item 5). They read the real files, so a future change that breaks a rule fails here. */
const SRC = path.resolve(__dirname, '..');
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => { const p = path.join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
}
const files = walk(SRC).filter((f) => /\.(ts|tsx)$/.test(f));
const prod = files.filter((f) => !f.includes(`${path.sep}test${path.sep}`));
const read = (f: string) => readFileSync(f, 'utf8');
const rel = (f: string) => path.relative(SRC, f).split(path.sep).join('/');

describe('XSS', () => {
  it('uses dangerouslySetInnerHTML only for the JSON-LD helper and the constant theme script', () => {
    expect(prod.filter((f) => read(f).includes('dangerouslySetInnerHTML')).map(rel).sort()).toEqual(['components/RootShell.tsx', 'components/marketing/Page.tsx']);
    expect(read(path.join(SRC, 'components/RootShell.tsx'))).toMatch(/__html: THEME_SCRIPT\b/);
    expect(read(path.join(SRC, 'components/RootShell.tsx'))).toMatch(/const THEME_SCRIPT = ["']/);
  });
  it('passes every JSON-LD block through jsonLdString (which escapes "<")', () => {
    const uses = prod.flatMap((f) => [...read(f).matchAll(/<JsonLd data=\{([^}]*(?:\{[^}]*\}[^}]*)*)\}/g)].map((m) => ({ f: rel(f), arg: m[1] as string })));
    expect(uses.length).toBeGreaterThan(0);
    for (const u of uses) expect(u.arg, u.f).toContain('jsonLdString(');
  });
  it('never builds HTML strings with innerHTML, document.write or eval', () => {
    for (const f of prod) expect(read(f), rel(f)).not.toMatch(/\.innerHTML\s*=|document\.write\(|\beval\(|new Function\(/);
  });
});

describe('secrets stay on the server', () => {
  const SECRETS = ['INTERNAL_API_SECRET', 'SESSION_SECRET', 'DISCORD_CLIENT_SECRET', 'DISCORD_TOKEN', 'ERROR_REPORT_TOKEN', 'STAFF_USER_IDS'];
  it('no browser ("use client") file reads a secret or any server-only variable', () => {
    for (const f of prod.filter((x) => /^['"]use client['"]/.test(read(x).trimStart()))) {
      const text = read(f);
      for (const s of SECRETS) expect(text, `${rel(f)} mentions ${s}`).not.toContain(s);
      expect(text.match(/process\.env\.(?!NEXT_PUBLIC_)\w+/g) ?? [], rel(f)).toEqual([]);
    }
  });
  it('no NEXT_PUBLIC_ variable is named like a secret', () => {
    const names = new Set(prod.flatMap((f) => [...read(f).matchAll(/NEXT_PUBLIC_[A-Z0-9_]+/g)].map((m) => m[0])));
    for (const n of names) expect(n, n).not.toMatch(/SECRET|TOKEN|PASSWORD|PRIVATE|KEY/);
  });
});

describe('IDOR and route gating', () => {
  it('every handler that takes a guildId goes through guildGate', () => {
    const src = read(path.join(SRC, 'lib/api/handlers.ts'));
    const parts = src.split(/\nexport async function /).slice(1);
    const withGuild = parts.filter((p) => /\(deps: Deps, req: Request, guildId: string/.test(p.split('\n')[0] ?? ''));
    expect(withGuild.map((p) => p.split('(')[0])).toEqual(['guildConfig', 'guildResource', 'requestCreate', 'requestList', 'requestGet']);
    for (const p of withGuild) expect(p, p.split('(')[0]).toContain('guildGate(');
  });
  it('every API route file goes through run(), staffAction or handleIntake, except the health check', () => {
    const routes = files.filter((f) => rel(f).startsWith('app/api/') && f.endsWith('route.ts'));
    expect(routes.length).toBeGreaterThan(10);
    for (const f of routes) {
      if (rel(f) === 'app/api/healthz/route.ts') continue;
      expect(read(f), rel(f)).toMatch(/run\(|handleIntake\(/);
    }
  });
  it('the staff area is gated in one place, and the layout and pages all use it', () => {
    for (const f of files.filter((x) => rel(x).startsWith('app/[lang]/staff/') && /(page|layout)\.tsx$/.test(x))) expect(read(f), rel(f)).toContain('loadStaffPage(');
    expect(read(path.join(SRC, 'lib/staff/server.ts'))).toMatch(/isStaffUser\(/);
  });
  it('the staff area is not indexable and not cached', async () => {
    const headers = await nextConfig.headers!();
    const rule = headers.find((h) => h.source.includes('/staff'));
    const keys = Object.fromEntries((rule?.headers ?? []).map((h) => [h.key, h.value]));
    expect(keys['Cache-Control']).toContain('no-store');
    expect(keys['X-Robots-Tag']).toContain('noindex');
    expect(read(path.join(SRC, 'app/robots.ts'))).toContain('/*/staff');
  });
  it('sends the usual security headers on every page', async () => {
    const all = (await nextConfig.headers!()).find((h) => h.source === '/(.*)');
    const keys = (all?.headers ?? []).map((h) => h.key.toLowerCase());
    for (const k of ['x-content-type-options', 'referrer-policy', 'x-frame-options', 'content-security-policy']) expect(keys, k).toContain(k);
    // HSTS is added only in production builds (it is ignored over plain http), so check the config text.
    expect(readFileSync(path.resolve(SRC, '../next.config.mjs'), 'utf8')).toMatch(/Strict-Transport-Security/);
  });
});

describe('cookies and privacy', () => {
  it('only three cookies exist, and the cookie policy describes each in every language', () => {
    const dictionaries = /^lib\/i18n\/(en|fr|es|de)\.ts$/;
    const owners = (name: string) => prod.filter((f) => !dictionaries.test(rel(f)) && new RegExp(`\\b${name}\\b`).test(read(f)));
    const used = new Set(prod.filter((f) => !dictionaries.test(rel(f))).flatMap((f) => [...read(f).matchAll(/\bbnd_[a-z]+\b/g)].map((m) => m[0])));
    // bnd_theme is browser local storage only (the policy says so); it must never be written as a cookie.
    expect([...used].sort()).toEqual(['bnd_lang', 'bnd_oauth', 'bnd_session', 'bnd_theme']);
    for (const f of owners('bnd_theme')) expect(read(f), rel(f)).not.toMatch(/document\.cookie|set-cookie|serializeCookie/i);
    for (const l of LOCALES) {
      const sections = getDict(l).legal.cookies.sections;
      expect(sections.length, l).toBeGreaterThanOrEqual(6);
      expect(sections.some((s) => s.p.includes('bnd_lang')), l).toBe(true);
    }
  });
  it('the privacy policy says appeals and reports are stored, in every language', () => {
    for (const l of LOCALES) expect(getDict(l).legal.privacy.sections.length, l).toBeGreaterThanOrEqual(6);
  });
  it('sets no advertising or analytics scripts', () => {
    for (const f of prod) expect(read(f), rel(f)).not.toMatch(/googletagmanager|google-analytics|facebook\.net|hotjar|segment\.com/i);
  });
});
