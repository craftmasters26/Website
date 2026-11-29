// Accessibility audit (Phase 17 item 5). Runs axe-core over the pages `next build` prerendered, inside jsdom.
// Usage (after a build):  npm run audit:a11y -w @boundless/web
// jsdom has no layout engine, so the colour-contrast rule cannot run here: contrast is covered by src/test/contrast.test.ts (design tokens)
// and by Lighthouse in a real browser (see docs/audit-12d.md).
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import axe from 'axe-core';
import { JSDOM, VirtualConsole } from 'jsdom';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.next/server/app');
const walk = (d) => readdirSync(d).flatMap((n) => { const p = path.join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const rel = (f) => path.relative(root, f).split(path.sep).join('/');
const pages = (process.env.AUDIT_FILES ? process.env.AUDIT_FILES.split(',') : walk(root)).filter((f) => f.endsWith('.html')).filter((f) => {
  const r = rel(f);
  return r.startsWith('en/') || r === 'en.html' || /^(fr|es|de)\.html$/.test(r) || /^(fr|es|de)\/(docs|support|status|commands)\.html$/.test(r);
});
if (pages.length === 0) { console.error('No prerendered pages found. Run `npm run build` first.'); process.exit(2); }

const byRule = new Map();
let nodes = 0;
for (const f of pages) {
  const dom = new JSDOM(readFileSync(f, 'utf8'), { runScripts: 'outside-only', url: 'https://example.com/', virtualConsole: new VirtualConsole() });
  dom.window.eval(axe.source);
  const res = await dom.window.axe.run(dom.window.document, { rules: { 'color-contrast': { enabled: false } }, resultTypes: ['violations'] });
  for (const v of res.violations) {
    const e = byRule.get(v.id) ?? { id: v.id, impact: v.impact, help: v.help, pages: new Set(), count: 0, sample: '' };
    e.pages.add(rel(f)); e.count += v.nodes.length; nodes += v.nodes.length;
    if (!e.sample) e.sample = `${rel(f)}: ${v.nodes[0]?.html?.slice(0, 140) ?? ''}`;
    byRule.set(v.id, e);
  }
  dom.window.close();
}
const list = [...byRule.values()].sort((a, b) => b.count - a.count);
console.log(`axe-core ${axe.version}: ${pages.length} pages checked, ${list.length} rule(s) violated, ${nodes} element(s).`);
for (const e of list) console.log(`- [${e.impact}] ${e.id}: ${e.help} (${e.count} elements on ${e.pages.size} pages)\n    e.g. ${e.sample}`);
if (process.env.AUDIT_JSON) writeFileSync(process.env.AUDIT_JSON, JSON.stringify(list.map((e) => ({ ...e, pages: [...e.pages] })), null, 2));
process.exit(list.some((e) => e.impact === 'critical' || e.impact === 'serious') ? 1 : 0);
