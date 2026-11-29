/** Pure logic behind interactive components, kept free of React so it is unit tested. */
export interface Command { id: string; label: string; hint?: string; run: () => void }

/** Case-insensitive match on every typed word, so "anti raid" finds "Anti-raid". Exported for tests. */
export function filterCommands(commands: readonly Command[], query: string): Command[] {
  const words = query.toLowerCase().split(/[\s-]+/).filter(Boolean);
  if (words.length === 0) return [...commands];
  return commands.filter((c) => { const hay = `${c.label} ${c.hint ?? ''}`.toLowerCase().replace(/-/g, ' '); return words.every((w) => hay.includes(w)); });
}

export function nextTabIndex(key: string, current: number, count: number): number | null {
  if (count === 0) return null;
  if (key === 'ArrowRight') return (current + 1) % count;
  if (key === 'ArrowLeft') return (current - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

export interface CommandRow { name: string; description: string; subcommands: string[]; text: boolean; category: string }

/** Words typed in the search box must all appear in the name, description or a subcommand. Exported for tests. */
export function filterCommandRows(rows: readonly CommandRow[], query: string, category: string): CommandRow[] {
  const words = query.toLowerCase().replace(/^\//, '').split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if (category !== 'all' && r.category !== category) return false;
    const hay = `${r.name} ${r.description} ${r.subcommands.join(' ')}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
