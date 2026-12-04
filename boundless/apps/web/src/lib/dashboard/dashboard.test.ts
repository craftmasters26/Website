import { describe, expect, it } from 'vitest';
import { MODULES, LIMITS, isProtectedModule, moduleSchemas, registerModuleSchemas } from '@boundless/shared';
import { PAGES, SECTIONS, SOCIAL_SOURCES, getPage, pickTitle, searchPages } from './registry';
import { blank, changedKeys, channelChoices, label, problems, withKey, type Node } from './form';
import { moduleTree } from './schema';
import { moduleLocked } from './lock';
import { usageFromConfig } from '../usage';

describe('registry', () => {
  it('every page edits a module that exists in the bot', () => {
    const ids = new Set(MODULES.map((m) => m.id));
    for (const p of PAGES) expect(ids.has(p.module)).toBe(true);
  });
  it('page ids are unique and titles exist in 4 languages', () => {
    expect(new Set(PAGES.map((p) => p.id)).size).toBe(PAGES.length);
    for (const p of PAGES) { expect(p.title.length).toBe(4); for (const t of p.title) expect(t.trim()).not.toBe(''); }
    for (const s of SECTIONS) expect(s.title.length).toBe(4);
  });
  it('covers every Section 5 dashboard feature', () => {
    const need = ['automations', 'customcommands', 'moderation', 'reactionroles', 'tickets', 'welcome', 'invitetracker', 'polls', 'embeds', 'search', 'statscounters', 'socialcounters', 'tempchannels', 'timedmessages', 'socialalerts', 'birthdays', 'economy', 'giveaways', 'achievements', 'starboard', 'xp', 'personalizer', 'prefix', 'leaderboard', 'antinuke', 'backups', 'antiraid', 'botquarantine', 'verification', 'staffguard', 'antiimpersonation', 'automod', 'logging', 'network'];
    for (const id of need) expect(getPage(id)).toBeTruthy();
  });
  it('lists all ten social sources', () => { expect(SOCIAL_SOURCES.map((s) => s.id)).toEqual(['reddit', 'twitch', 'x', 'youtube', 'rss', 'instagram', 'tiktok', 'bluesky', 'kick', 'podcast']); });
  it('search finds pages by any language and keyword', () => {
    expect(searchPages('sondages', 'en', '/x').map((h) => h.href)).toContain('/x/m/polls');
    expect(searchPages('captcha', 'en', '/x').map((h) => h.href)).toContain('/x/m/verification');
    expect(searchPages('vanity', 'fr', '/x')[0]?.href).toBe('/x/leaderboard');
    expect(searchPages('zzzz', 'en', '/x')).toEqual([]);
    expect(pickTitle(getPage('polls')!.title, 'de')).toBe('Umfragen');
  });
  it('limits named by a page exist', () => { for (const p of PAGES) for (const l of p.limits ?? []) expect(LIMITS[l]).toBeGreaterThan(0); });
});

describe('lock', () => {
  it('protected modules lock for non-owners only', () => {
    expect(isProtectedModule('antinuke')).toBe(true);
    expect(moduleLocked('antinuke', { canManageProtected: false })).toBe(true);
    expect(moduleLocked('antinuke', { canManageProtected: true })).toBe(false);
    expect(moduleLocked('polls', { canManageProtected: false })).toBe(false);
  });
});

const ID = '123456789012345678';
const ctx = { userId: ID, now: 1_800_000_000_000 };

/** What a person would do with a new item: choose every channel and role, type every empty required text. */
function fillIn(node: Node, value: unknown): unknown {
  if (node.t === 'channel' || node.t === 'role' || node.t === 'id') return node.nullable ? value : ID;
  if (node.t === 'text') return value === '' ? 'hello {count}' : value;
  if (node.t === 'object') {
    let out = (value ?? {}) as Record<string, unknown>;
    for (const f of node.fields) out = withKey(out, f.key, fillIn(f.node, out[f.key]));
    return out;
  }
  return value;
}
const field = (node: Node | null, key: string): Node => {
  if (node?.t !== 'object') throw new Error('not an object');
  return node.fields.find((f) => f.key === key)!.node;
};

describe('settings form', () => {
  it('draws every module that has settings, and nothing for one without', () => {
    registerModuleSchemas();
    for (const p of PAGES) expect(moduleTree(p.module) !== null, p.module).toBe(moduleSchemas.has(p.module));
    expect(moduleTree('socialalerts')).toBeNull();
    expect(moduleTree('core')?.t).toBe('object');
  });
  it('offers channel and role pickers instead of ids', () => {
    expect(field(moduleTree('birthdays'), 'channelId')).toMatchObject({ t: 'channel', channels: 'text' });
    expect(field(moduleTree('staffguard'), 'sensitiveRoleIds')).toMatchObject({ t: 'list', item: { t: 'role' } });
    expect(field(moduleTree('verification'), 'panelMessageId')).toMatchObject({ t: 'auto' });
  });
  // The bot validates with these same schemas, so a new item built by the form must pass them.
  it.each([
    ['customcommands', 'commands'], ['welcome', 'autoRoleIds'], ['tempchannels', 'generators'], ['timedmessages', 'messages'],
    ['starboard', 'boards'], ['statscounters', 'counters'], ['invitetracker', 'rewards'], ['automod', 'ladder'],
  ])('a new %s %s entry is accepted by the bot', (module, key) => {
    const list = field(moduleTree(module), key);
    if (list.t !== 'list') throw new Error('not a list');
    let item = fillIn(list.item, blank(list.item, ctx)) as Record<string, unknown>;
    if (module === 'customcommands') item = { ...item, name: 'hello' };
    if (module === 'statscounters') item = { ...item, template: 'Members: {count}' };
    if (module === 'tempchannels') item = { ...item, template: "{user}'s room" };
    if (module === 'timedmessages') item = { ...item, content: 'hi', timezone: 'UTC' };
    expect(problems(list.item, item)).toEqual({});
    const parsed = moduleSchemas.get(module).safeParse({ [key]: [item] });
    expect(parsed.success ? [] : parsed.error.issues).toEqual([]);
  });
  it('flags missing and out of range values', () => {
    const node: Node = { t: 'object', fields: [{ key: 'c', node: { t: 'channel', channels: 'text' } }, { key: 'n', node: { t: 'number', min: 1, max: 5 } }] };
    expect(problems(node, { c: '', n: 9 })).toEqual({ c: 'required', n: 'range' });
  });
  it('sends only the top-level keys that changed', () => {
    expect(changedKeys({ a: 1, b: { c: 1 } }, { a: 1, b: { c: 2 } })).toEqual({ b: { c: 2 } });
  });
  it('groups channels by kind and names the category', () => {
    const dir = { roles: [], channels: [{ id: '1', name: 'Info', type: 4, parentId: null, position: 0 }, { id: '2', name: 'chat', type: 0, parentId: '1', position: 1 }, { id: '3', name: 'Lounge', type: 2, parentId: null, position: 2 }] };
    expect(channelChoices(dir, 'text')).toEqual([{ value: '2', label: '# chat (Info)' }]);
    expect(channelChoices(dir, 'voice').map((c) => c.value)).toEqual(['3']);
    expect(channelChoices(dir, 'category').map((c) => c.value)).toEqual(['1']);
    expect(label('cooldownSec')).toBe('Cooldown (seconds)');
    expect(label('exemptRoleIds')).toBe('Exempt roles');
  });
});

describe('usage', () => {
  it('counts lists from the config and skips what it cannot count', () => {
    const u = usageFromConfig({ modules: { customcommands: { enabled: true, config: { commands: [{}, {}, {}] } }, automations: { enabled: false, config: { automations: [] } }, polls: { enabled: true, config: {} } } });
    expect(u.items).toEqual([{ feature: 'customCommands', used: 3, max: 100 }, { feature: 'automations', used: 0, max: 50 }]);
    expect(usageFromConfig(null).items).toEqual([]);
  });
});

import { buildGroups, buildHits } from './nav';
import { parseGuildSettings } from './config';
import { en } from '../i18n/en';
import { fr } from '../i18n/fr';
import { de } from '../i18n/de';
import { es } from '../i18n/es';
import { embedJson } from '../../components/dashboard/EmbedBuilder';

describe('navigation', () => {
  it('every page is in the sidebar exactly once and nothing is empty', () => {
    const groups = buildGroups('/en/dashboard/1', 'en', en.dash);
    const hrefs = groups.flatMap((g) => g.items.map((i) => i.href));
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(hrefs).toContain('/en/dashboard/1/m/antinuke');
    expect(hrefs).toContain('/en/dashboard/1/leaderboard');
    expect(hrefs).toContain('/en/dashboard/1/m/socialalerts');
    for (const g of groups) for (const i of g.items) expect(i.label.trim()).not.toBe('');
  });
  it('search covers pages and the extra pages', () => {
    const hits = buildHits('/en/dashboard/1', 'fr', fr.dash);
    expect(hits.map((h) => h.href)).toContain('/en/dashboard/1/sanctions');
    expect(hits.length).toBeGreaterThan(35);
  });
  it('the four dictionaries carry the same dashboard keys', () => {
    const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' && v !== null ? keys(v).map((x) => `${k}.${x}`) : [k]));
    for (const d of [fr.dash, es.dash, de.dash]) expect(keys(d)).toEqual(keys(en.dash));
  });
});

describe('settings parsing and embeds', () => {
  it('accepts the bot shape, with or without the wrapper, and refuses anything else', () => {
    const raw = { guildId: '1', core: { language: 'en' }, modules: { polls: { enabled: true, config: {} } } };
    expect(parseGuildSettings(raw)?.modules.polls?.enabled).toBe(true);
    expect(parseGuildSettings({ config: raw })?.modules.polls?.enabled).toBe(true);
    expect(parseGuildSettings({ modules: { polls: { enabled: 'yes' } } })).toBeNull();
    expect(parseGuildSettings(null)).toBeNull();
  });
  it('builds an embed within Discord limits', () => {
    const j = embedJson({ title: 'a'.repeat(300), description: '', color: '#ff0000', footer: 'f', fields: [{ name: 'n', value: 'v' }, { name: '', value: 'x' }] });
    expect((j.title as string).length).toBe(256);
    expect(j.color).toBe(0xff0000);
    expect(j.fields).toEqual([{ name: 'n', value: 'v', inline: false }]);
    expect(embedJson({ title: '', description: '', color: 'nope', footer: '', fields: [] })).toEqual({});
  });
});
