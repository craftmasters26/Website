import { de } from './de';
import { en, type Dict } from './en';
import { es } from './es';
import { fr } from './fr';
import type { Locale } from './config';

export type { Dict } from './en';
export * from './config';

const DICTS: Record<Locale, Dict> = { en, fr, es, de };

export function getDict(locale: Locale): Dict {
  return DICTS[locale];
}

/** Fills `{name}` placeholders. A placeholder with no value stays as written so the gap is visible. */
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (key in vars ? String(vars[key]) : whole));
}
