import { describe, expect, it } from 'vitest';
import {
  EMBED_LIMITS, buttonsToText, colorToHex, draftFromMessage, draftToEmbed, draftToRows, embedButtonId, embedModalId, emptyDraft, embedsSettingsOf, fieldsToText,
  isTemplateName, normalizeTemplateName, parseButtonsText, parseColor, parseEmbedComponentId, parseFieldsText, parseMessageLink, parseStoredDraft, safeLink, validateDraft,
} from '../src/embeds';

describe('colors and links', () => {
  it('parses hex, short hex, names and blank', () => {
    expect(parseColor('#5B8CFF')).toEqual({ ok: true, value: 0x5b8cff });
    expect(parseColor('0xfff')).toEqual({ ok: true, value: 0xffffff });
    expect(parseColor('Red')).toEqual({ ok: true, value: 0xed4245 });
    expect(parseColor('  ')).toEqual({ ok: true, value: null });
    expect(parseColor('#12345')).toEqual({ ok: false });
    expect(colorToHex(0x5b8cff)).toBe('#5B8CFF');
  });
  it('accepts only http(s) links without a password', () => {
    expect(safeLink('https://example.com/a b')).toBe('https://example.com/a%20b');
    expect(safeLink('')).toBe('');
    expect(safeLink('javascript:alert(1)')).toBeNull();
    expect(safeLink('https://user:pw@example.com')).toBeNull();
    expect(safeLink(`https://example.com/${'a'.repeat(600)}`)).toBeNull();
  });
});

describe('text boxes', () => {
  it('parses fields with and without inline, and reports bad lines', () => {
    const r = parseFieldsText('Rules | Be kind | inline\nWhere | Here | there\nbroken line\n | no name');
    expect(r.fields).toEqual([{ name: 'Rules', value: 'Be kind', inline: true }, { name: 'Where', value: 'Here | there', inline: false }]);
    expect(r.issues).toEqual(['field_format']);
    expect(parseFieldsText(fieldsToText(r.fields)).fields).toEqual(r.fields);
  });
  it('caps fields at 25', () => {
    const text = Array.from({ length: 30 }, (_, i) => `n${i} | v`).join('\n');
    const r = parseFieldsText(text);
    expect(r.fields).toHaveLength(EMBED_LIMITS.fieldsMax);
    expect(r.issues).toContain('fields_count');
  });
  it('parses link buttons and refuses unsafe links', () => {
    const r = parseButtonsText('Docs | https://example.com\nBad | javascript:x\nNoLink');
    expect(r.buttons).toEqual([{ label: 'Docs', url: 'https://example.com/' }]);
    expect(r.issues.sort()).toEqual(['button_format', 'button_url']);
    expect(parseButtonsText(buttonsToText(r.buttons)).buttons).toEqual(r.buttons);
    expect(parseButtonsText(Array.from({ length: 7 }, (_, i) => `B${i} | https://e.com/${i}`).join('\n')).buttons).toHaveLength(5);
  });
});

describe('validation and conversion', () => {
  it('flags empty, long and oversized drafts', () => {
    expect(validateDraft(emptyDraft())).toEqual(['empty']);
    const long = { ...emptyDraft(), title: 'x'.repeat(257), description: 'y'.repeat(4001) };
    expect(validateDraft(long)).toEqual(expect.arrayContaining(['title_long', 'description_long']));
    const big = { ...emptyDraft(), description: 'a'.repeat(4000), fields: [{ name: 'n', value: 'v'.repeat(1000), inline: false }, { name: 'n', value: 'v'.repeat(1000), inline: false }] };
    expect(validateDraft(big)).toContain('total_long');
    expect(validateDraft({ ...emptyDraft(), title: 'ok', imageUrl: 'ftp://x' })).toEqual(['image_url']);
  });
  it('builds embed JSON and a link-button row, and reads them back', () => {
    const d = { ...emptyDraft(), title: 'Hi', description: 'Body', color: 0xff0000, footer: 'f', buttons: [{ label: 'Go', url: 'https://example.com/' }], fields: [{ name: 'a', value: 'b', inline: true }] };
    const embed = draftToEmbed(d);
    expect(embed).toMatchObject({ title: 'Hi', color: 0xff0000, footer: { text: 'f' }, fields: [{ name: 'a', value: 'b', inline: true }] });
    expect(draftToEmbed(emptyDraft(), 7).color).toBe(7);
    const rows = draftToRows(d);
    expect(rows[0]!.components[0]).toMatchObject({ type: 2, style: 5, url: 'https://example.com/' });
    expect(draftFromMessage(embed, rows)).toEqual(d);
    expect(draftToRows(emptyDraft())).toEqual([]);
  });
  it('reads damaged stored templates safely', () => {
    const d = parseStoredDraft({ title: 5, description: 'ok', color: 'red', fields: [{ name: 'a', value: 'b' }, { name: '', value: 'x' }, null], buttons: [{ label: 'L', url: 'javascript:1' }] });
    expect(d.title).toBe('');
    expect(d.description).toBe('ok');
    expect(d.color).toBeNull();
    expect(d.fields).toEqual([{ name: 'a', value: 'b', inline: false }]);
    expect(d.buttons).toEqual([]);
    expect(parseStoredDraft(null)).toEqual(emptyDraft());
  });
});

describe('names, ids and links', () => {
  it('normalizes and checks template names', () => {
    expect(normalizeTemplateName('  Welcome Rules ')).toBe('welcome-rules');
    expect(isTemplateName('welcome-rules')).toBe(true);
    expect(isTemplateName('-bad')).toBe(false);
    expect(isTemplateName('a'.repeat(33))).toBe(false);
  });
  it('round-trips component ids and rejects others', () => {
    const sid = 'abc123def4';
    expect(parseEmbedComponentId(embedButtonId(sid, 'post'))).toEqual({ kind: 'button', sid, action: 'post' });
    expect(parseEmbedComponentId(embedModalId(sid, 'more'))).toEqual({ kind: 'modal', sid, form: 'more' });
    expect(parseEmbedComponentId('em:b:abc123def4:nuke')).toBeNull();
    expect(parseEmbedComponentId('em:b:SHORT:post')).toBeNull();
    expect(parseEmbedComponentId('pl:vote:1')).toBeNull();
  });
  it('parses Discord message links only', () => {
    expect(parseMessageLink('https://discord.com/channels/100000000000000000/100000000000000021/100000000000000099')).toEqual({ guildId: '100000000000000000', channelId: '100000000000000021', messageId: '100000000000000099' });
    expect(parseMessageLink('https://ptb.discord.com/channels/100000000000000000/100000000000000021/100000000000000099/')).not.toBeNull();
    expect(parseMessageLink('https://evil.example/channels/100000000000000000/100000000000000021/100000000000000099')).toBeNull();
    expect(parseMessageLink('http://discord.com/channels/1/2/3')).toBeNull();
  });
  it('falls back to the default color setting', () => {
    expect(embedsSettingsOf({ defaultColor: '#ff0000' }).defaultColor).toBe('#FF0000');
    expect(embedsSettingsOf({ defaultColor: 'nope' }).defaultColor).toBe('#5B8CFF');
    expect(embedsSettingsOf(undefined).defaultColor).toBe('#5B8CFF');
  });
});
