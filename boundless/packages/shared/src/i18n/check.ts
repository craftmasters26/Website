/**
 * Finds translation problems. Pure (no I/O) so tests and `scripts/i18n-check.ts` share it.
 * The compiler already rejects a missing key in a typed catalog; this also catches what types cannot:
 * empty strings, keys that exist only in another language, and `{placeholders}` that differ from English.
 */
export type CatalogLike = Readonly<Record<string, string>>;

export interface I18nProblem {
  language: string;
  key: string;
  kind: "missing" | "extra" | "empty" | "placeholders";
  detail: string;
}

export function placeholdersOf(text: string): string[] {
  return [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string))].sort();
}

export function findI18nProblems(catalogs: Readonly<Record<string, CatalogLike>>, base = "en"): I18nProblem[] {
  const reference = catalogs[base];
  if (!reference) throw new Error(`Base language "${base}" has no catalog`);
  const problems: I18nProblem[] = [];
  for (const [language, catalog] of Object.entries(catalogs)) {
    for (const [key, english] of Object.entries(reference)) {
      const value = catalog[key];
      if (value === undefined) {
        problems.push({ language, key, kind: "missing", detail: "key is missing" });
      } else if (value.trim() === "") {
        problems.push({ language, key, kind: "empty", detail: "text is empty" });
      } else if (language !== base) {
        const want = placeholdersOf(english).join(",");
        const have = placeholdersOf(value).join(",");
        if (want !== have) problems.push({ language, key, kind: "placeholders", detail: `expected {${want}} but found {${have}}` });
      }
    }
    if (language !== base) {
      for (const key of Object.keys(catalog)) if (!(key in reference)) problems.push({ language, key, kind: "extra", detail: `not in the ${base} catalog` });
    }
  }
  return problems;
}

export function formatProblems(problems: readonly I18nProblem[]): string {
  return problems.map((p) => `[${p.language}] ${p.key}: ${p.kind} (${p.detail})`).join("\n");
}
