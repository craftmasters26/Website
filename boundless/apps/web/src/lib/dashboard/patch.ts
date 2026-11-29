/** Turns edited settings into the patch of a `module.config` ChangeRequest. Pure, so it is unit tested. */
export interface Edit { path: string[]; value: unknown }
const BAD = new Set(['__proto__', 'constructor', 'prototype']);
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function setIn(target: unknown, path: readonly string[], value: unknown): unknown {
  const [head, ...rest] = path;
  if (head === undefined) return value;
  const base: Record<string, unknown> = typeof target === 'object' && target !== null && !Array.isArray(target) ? { ...(target as Record<string, unknown>) } : {};
  base[head] = setIn(base[head], rest, value);
  return base;
}
export function getIn(source: unknown, path: readonly string[]): unknown {
  let cur: unknown = source;
  for (const k of path) {
    if (typeof cur !== 'object' || cur === null) return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

/**
 * Top-level keys only: a nested edit sends the whole top-level object with that one value changed, so nothing next to it is lost.
 * Edits that equal the current value are dropped. Forbidden keys are refused here too (the bot also refuses them).
 */
export function buildPatch(original: Record<string, unknown>, edits: readonly Edit[]): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const e of edits) {
    if (e.path.length === 0 || e.path.length > 2 || e.path.some((k) => BAD.has(k))) continue;
    const key = e.path[0] as string;
    const current = key in patch ? patch[key] : original[key];
    patch[key] = setIn(current, e.path.slice(1), e.value);
  }
  for (const key of Object.keys(patch)) if (same(patch[key], original[key])) delete patch[key];
  return patch;
}

export const pathKey = (path: readonly string[]): string => path.join('.');

export type ParseResult = { ok: true; value: unknown } | { ok: false };
/** Reads the text of one input back into a value. Empty text means null only when the setting allows it. */
export function parseFieldInput(kind: string, text: string, nullable: boolean, bounds: { min?: number; max?: number; int?: boolean } = {}): ParseResult {
  const t = text.trim();
  if (t === '' && nullable) return { ok: true, value: null };
  if (kind === 'number') {
    if (t === '' || !Number.isFinite(Number(t))) return { ok: false };
    const n = Number(t);
    if ((bounds.int && !Number.isInteger(n)) || (bounds.min !== undefined && n < bounds.min) || (bounds.max !== undefined && n > bounds.max)) return { ok: false };
    return { ok: true, value: n };
  }
  if (kind === 'channel' || kind === 'role' || kind === 'snowflake') return /^\d{17,20}$/.test(t) ? { ok: true, value: t } : { ok: false };
  return { ok: true, value: text };
}

/** JSON text of a list or table setting. Returns the value when it parses, otherwise ok:false (the bot still validates everything). */
export function parseJsonSetting(text: string): ParseResult {
  try { return { ok: true, value: JSON.parse(text) as unknown }; } catch { return { ok: false }; }
}
