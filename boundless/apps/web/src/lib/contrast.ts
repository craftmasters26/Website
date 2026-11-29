/** WCAG 2.x contrast helpers. Used by the contrast test and handy for checking new tokens. */
export type Rgb = readonly [number, number, number];

export function parseTriple(value: string): Rgb {
  const parts = value.trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) throw new Error(`Not an "R G B" triple: ${value}`);
  return [parts[0] as number, parts[1] as number, parts[2] as number];
}

const channel = (v: number): number => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
export function luminance([r, g, b]: Rgb): number { return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b); }

export function contrastRatio(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Reads `--name: R G B;` custom properties from the rule whose selector matches `selectorPattern`. */
export function readTokens(css: string, selectorPattern: RegExp): Record<string, Rgb> {
  const out: Record<string, Rgb> = {};
  // Drop comments and at-rule statements (@tailwind ...;) so the selector text is just the selector.
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@[a-z-]+[^;{}]*;/g, '');
  const blocks = clean.matchAll(/([^{}]+)\{([^{}]*)\}/g);
  for (const [, selector = '', body = ''] of blocks) {
    if (!selectorPattern.test(selector)) continue;
    for (const m of body.matchAll(/--([a-z-]+):\s*(\d+ \d+ \d+);/g)) out[m[1] as string] = parseTriple(m[2] as string);
  }
  return out;
}
