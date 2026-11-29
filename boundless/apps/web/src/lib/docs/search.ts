import type { DocEntry } from './model';

const fold = (s: string): string => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

/** Letters and digits only, so "Anti-nuke" and "antinuke" are the same word. */
const compact = (s: string): string => fold(s).replace(/[^a-z0-9]/g, '');

export function tokenize(query: string): string[] {
  return fold(query).split(/[^a-z0-9]+/).filter(Boolean).slice(0, 8);
}

/**
 * Every word must appear somewhere (title, summary or keywords). Title matches rank first, and a title that starts with the word ranks
 * above one that only contains it. Accents are ignored. An empty query returns nothing: the page shows its full lists instead.
 */
export function searchDocs(entries: readonly DocEntry[], query: string, limit = 20): DocEntry[] {
  const tokens = tokenize(query);
  if (tokens.length === 0) return [];
  const scored: Array<{ e: DocEntry; score: number }> = [];
  for (const e of entries) {
    const title = compact(e.title), summary = fold(e.summary), keys = fold(e.keywords) + ' ' + compact(e.keywords);
    let score = 0, all = true;
    for (const tok of tokens) {
      if (title === tok) score += 12;
      else if (title.startsWith(tok)) score += 6;
      else if (title.includes(tok)) score += 4;
      else if (keys.includes(tok)) score += 2;
      else if (summary.includes(tok)) score += 1;
      else { all = false; break; }
    }
    if (all) scored.push({ e, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.e.title.localeCompare(b.e.title)).slice(0, limit).map((x) => x.e);
}
