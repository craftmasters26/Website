import { describe, expect, it } from 'vitest';
import { MODULES, LIMITS, isProtectedModule } from '@boundless/shared';
import { PAGES, SECTIONS, SOCIAL_SOURCES, getPage, pickTitle, searchPages } from './registry';
import { buildPatch, parseFieldInput, parseJsonSetting } from './patch';
import { describeModule } from './describe';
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

describe('patch', () => {
  const cfg = { enabled: true, lockdown: { pauseInvites: true, maxMinutes: 60 }, preset: 'balanced' };
  it('keeps siblings of a nested edit', () => {
    expect(buildPatch(cfg, [{ path: ['lockdown', 'pauseInvites'], value: false }])).toEqual({ lockdown: { pauseInvites: false, maxMinutes: 60 } });
  });
  it('merges two edits under one key and drops unchanged values', () => {
    expect(buildPatch(cfg, [{ path: ['lockdown', 'pauseInvites'], value: false }, { path: ['lockdown', 'maxMinutes'], value: 30 }])).toEqual({ lockdown: { pauseInvites: false, maxMinutes: 30 } });
    expect(buildPatch(cfg, [{ path: ['preset'], value: 'balanced' }])).toEqual({});
  });
  it('never sends forbidden keys', () => {
    expect(buildPatch(cfg, [{ path: ['__proto__'], value: 1 }, { path: ['a', 'constructor'], value: 1 }])).toEqual({});
  });
  it('parses inputs with bounds', () => {
    expect(parseFieldInput('number', '5', false, { min: 1, max: 10, int: true })).toEqual({ ok: true, value: 5 });
    expect(parseFieldInput('number', '50', false, { min: 1, max: 10 }).ok).toBe(false);
    expect(parseFieldInput('number', '1.5', false, { int: true }).ok).toBe(false);
    expect(parseFieldInput('channel', '123', false).ok).toBe(false);
    expect(parseFieldInput('channel', '', true)).toEqual({ ok: true, value: null });
    expect(parseFieldInput('channel', '123456789012345678', false).ok).toBe(true);
    expect(parseJsonSetting('{').ok).toBe(false);
    expect(parseJsonSetting('[1]')).toEqual({ ok: true, value: [1] });
  });
});

describe('describeModule', () => {
  it('offers settings for a registered module and nothing for an unregistered one', () => {
    const v = describeModule('prefix', { prefix: '!' });
    expect(v.registered).toBe(true);
    expect(v.fields.length).toBeGreaterThan(0);
    expect(describeModule('socialalerts', {})).toEqual({ registered: false, fields: [], complex: [] });
  });
  it('reports list settings as complex', () => {
    expect(describeModule('customcommands', { commands: [] }).complex).toContain('commands');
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
