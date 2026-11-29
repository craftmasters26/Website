import type { Language } from "../config";
import { de } from "./de";
import { en, type MessageKey } from "./en";
import { es } from "./es";
import { fr } from "./fr";

export { en } from "./en";
export type { MessageKey } from "./en";
export type Catalog = Record<MessageKey, string>;
export type Vars = Record<string, string | number>;
export type Translate = (key: MessageKey, vars?: Vars) => string;

/** Typed on `Record<Language, ...>`: adding a language to LANGUAGES without a catalog is a compile error. */
export const CATALOGS: Record<Language, Catalog> = { en, fr, es, de };
export const DEFAULT_LANGUAGE: Language = "en";

/** Each language written in itself, for pickers (`/language`, the dashboard). */
export const LANGUAGE_NAMES: Record<Language, string> = { en: "English", fr: "Français", es: "Español", de: "Deutsch" };

/**
 * Maps any locale string (`fr`, `fr-CA`, `es-419`, `de_DE`, Discord's `en-US`) to a supported language.
 * Anything unknown or empty falls back to English.
 */
export function resolveLanguage(input: string | null | undefined): Language {
  const base = (input ?? "").trim().toLowerCase().split(/[-_]/)[0] ?? "";
  return base in CATALOGS ? (base as Language) : DEFAULT_LANGUAGE;
}

/** Fills `{name}` placeholders. A placeholder with no value is left as written so the gap is visible, not silent. */
export function formatMessage(template: string, vars: Vars = {}): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => (Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole));
}

const translators = new Map<Language, Translate>();

/** A translator for one language. A key missing or empty in that language falls back to English. */
export function createTranslator(language: Language | string | null | undefined): Translate {
  const lang = resolveLanguage(language);
  let t = translators.get(lang);
  if (!t) {
    const catalog = CATALOGS[lang];
    t = (key, vars) => formatMessage(catalog[key] || en[key], vars);
    translators.set(lang, t);
  }
  return t;
}
