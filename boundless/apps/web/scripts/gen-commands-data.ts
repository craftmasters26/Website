/**
 * Builds src/data/commands.json from the bot's generated docs/commands.md (run `npm run docs:commands` in the bot repo first).
 * Usage: tsx scripts/gen-commands-data.ts [path/to/commands.md]
 * The category of each command comes from the shared help table, so the website and `/help` always agree.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { helpCategoryOf } from '../../../packages/shared/src/help';

export interface CommandRow { name: string; description: string; subcommands: string[]; text: boolean; category: string }

export function parseCommandsTable(markdown: string): CommandRow[] {
  const rows: CommandRow[] = [];
  for (const line of markdown.split('\n')) {
    const m = /^\|\s*`\/([a-z0-9-]+)`\s*\|(.*)\|(.*)\|(.*)\|\s*$/.exec(line);
    if (!m) continue;
    const [, name = '', description = '', subs = '', prefix = ''] = m;
    const subcommands = [...subs.matchAll(/`([^`]+)`/g)].map((x) => (x[1] ?? '').replace(/ \(group\)$/, '')).filter(Boolean);
    rows.push({ name, description: description.trim(), subcommands: [...new Set(subcommands)], text: /yes/i.test(prefix), category: helpCategoryOf(name) });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

if (process.argv[1] && /gen-commands-data/.test(process.argv[1])) {
  const input = process.argv[2] ?? path.resolve(process.cwd(), '../../docs/commands.md');
  const rows = parseCommandsTable(readFileSync(input, 'utf8'));
  const out = path.resolve(process.cwd(), 'src/data/commands.json');
  writeFileSync(out, `${JSON.stringify(rows, null, 2)}\n`);
  console.log(`Wrote ${rows.length} commands to ${out}`);
}
