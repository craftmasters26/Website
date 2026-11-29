import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrastRatio, parseTriple, readTokens } from '@/lib/contrast';

const css = readFileSync(path.resolve(__dirname, '../app/globals.css'), 'utf8');
const themes = { dark: readTokens(css, /^\s*:root,\s*html\[data-theme='dark'\]\s*$/), light: readTokens(css, /^\s*html\[data-theme='light'\]\s*$/) };

describe('contrast helpers', () => {
  it('computes known ratios', () => {
    expect(contrastRatio([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 0);
    expect(contrastRatio([119, 119, 119], [255, 255, 255])).toBeGreaterThan(4.4);
  });
  it('rejects malformed triples', () => { expect(() => parseTriple('1 2')).toThrow(); });
});

describe.each(['dark', 'light'] as const)('%s theme meets WCAG AA', (name) => {
  const t = themes[name];
  it('has every token', () => { for (const k of ['bg', 'surface', 'raised', 'line', 'edge', 'ink', 'muted', 'accent', 'on-accent', 'sun', 'ok', 'warn', 'danger', 'info']) expect(t[k]).toBeTruthy(); });
  const text = ['ink', 'muted', 'accent', 'sun', 'ok', 'warn', 'danger', 'info'];
  for (const bg of ['bg', 'surface', 'raised']) for (const fg of text) {
    it(`${fg} on ${bg} is at least 4.5:1`, () => { expect(contrastRatio(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(4.5); });
  }
  it('button text on accent is at least 4.5:1', () => { expect(contrastRatio(t['on-accent']!, t.accent!)).toBeGreaterThanOrEqual(4.5); });
  it('danger button (bg text on danger) is at least 4.5:1', () => { expect(contrastRatio(t.bg!, t.danger!)).toBeGreaterThanOrEqual(4.5); });
  for (const bg of ['bg', 'surface', 'raised']) it(`control borders (edge) on ${bg} are at least 3:1 (WCAG 1.4.11)`, () => { expect(contrastRatio(t.edge!, t[bg]!)).toBeGreaterThanOrEqual(3); });
});
