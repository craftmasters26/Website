import { describe, expect, it } from 'vitest';
import {
  DEFAULT_NAME_TEMPLATE,
  LIMITS,
  TICKET_LIMITS,
  actionId,
  embedCapMax,
  fillIntro,
  isTicketStaff,
  newTicketId,
  normalizeTicketPanels,
  openButtonId,
  openSelectId,
  parseTicketComponentId,
  renderTicketName,
  staffRolesFor,
  ticketPublishIssues,
  ticketSettingsOf,
  validateTicketNumbers,
  validateTicketPanel,
  type TicketCategory,
  type TicketPanel,
} from '../src';

const CH = '100000000000000021';
const R1 = '100000000000000031';
const R2 = '100000000000000032';
const category = (over: Partial<TicketCategory> = {}): TicketCategory => ({ id: 'abc234', label: 'Support', emoji: null, description: null, staffRoleIds: [], parentId: null, nameTemplate: DEFAULT_NAME_TEMPLATE, intro: { content: null, embeds: [] }, ...over });
const embed = (title = 'Hi') => ({ title, description: null, color: null });
const panel = (over: Partial<TicketPanel> = {}): TicketPanel => ({ id: 'pnl234', enabled: true, style: 'button', channelId: CH, messageId: null, embeds: [embed()], categories: [category()], createdBy: null, createdAt: 0, ...over });
const caps = (panelEmbeds = 1, introEmbeds = 1) => ({ maxPanelEmbeds: panelEmbeds, maxIntroEmbeds: introEmbeds });

describe('ticket rules', () => {
  it('builds channel names from the template and never returns an empty name', () => {
    expect(renderTicketName('{category}-{number}', { category: 'Billing Help', number: 7, user: 'Ada' })).toBe('billing-help-0007');
    expect(renderTicketName('ticket-{user}', { category: 'x', number: 1, user: 'Zoë Müller!' })).toBe('ticket-zoe-muller');
    expect(renderTicketName('{user}', { category: 'x', number: 12, user: '🔥🔥' })).toBe('ticket-0012');
    expect(renderTicketName('x'.repeat(300), { category: 'x', number: 1, user: 'a' }).length).toBeLessThanOrEqual(TICKET_LIMITS.channelNameMax);
  });

  it('fills introduction placeholders and leaves unknown ones alone', () => {
    expect(fillIntro('Hi {user}, #{number} in {server} ({category}) {nope}', { user: '<@1>', category: 'Bugs', number: 3, server: 'Cafe' })).toBe('Hi <@1>, #3 in Cafe (Bugs) {nope}');
  });

  it('round-trips component ids and rejects anything else', () => {
    expect(parseTicketComponentId(openButtonId('pnl234', 'abc234'))).toEqual({ kind: 'open', panelId: 'pnl234', categoryId: 'abc234' });
    expect(parseTicketComponentId(openSelectId('pnl234'))).toEqual({ kind: 'open', panelId: 'pnl234', categoryId: null });
    expect(parseTicketComponentId(actionId('close'))).toEqual({ kind: 'action', action: 'close' });
    expect(parseTicketComponentId('tk:m:close')).toEqual({ kind: 'close_modal' });
    for (const bad of ['tk:a:explode', 'tk:o:ABCDEF:abc234', 'rr:abc234:*', 'tk:o:pnl234']) expect(parseTicketComponentId(bad)).toBeNull();
  });

  it('enforces the embed caps on the panel message and on introductions', () => {
    expect(validateTicketPanel(panel(), caps())).toEqual([]);
    const two = panel({ embeds: [embed('a'), embed('b')] });
    expect(validateTicketPanel(two, caps(1))).toContain('embeds_cap');
    expect(validateTicketPanel(two, caps(2))).toEqual([]);
    const intro = panel({ categories: [category({ intro: { content: null, embeds: [embed('a'), embed('b')] } })] });
    expect(validateTicketPanel(intro, caps(1, 1))).toContain('intro_cap');
    expect(validateTicketPanel(intro, caps(1, 2))).toEqual([]);
    // Discord's own maximum wins even if a stored setting says more.
    const eleven = panel({ embeds: Array.from({ length: LIMITS.ticketPanelEmbeds + 1 }, (_, i) => embed(`e${i}`)) });
    expect(validateTicketPanel(eleven, caps(99))).toContain('embeds_cap');
    expect(embedCapMax('panel')).toBe(10);
    expect(embedCapMax('intro')).toBe(10);
  });

  it('refuses bad ids, duplicate types, empty embeds and too many types', () => {
    expect(validateTicketPanel(panel({ id: 'NOPE' }), caps())).toContain('id');
    expect(validateTicketPanel(panel({ categories: [category(), category()] }), caps())).toContain('category_duplicate');
    expect(validateTicketPanel(panel({ embeds: [{ title: null, description: null, color: null }] }), caps())).toContain('embed');
    const many = Array.from({ length: 26 }, (_, i) => category({ id: `c${String(i).padStart(5, '0')}` }));
    expect(validateTicketPanel(panel({ categories: many }), caps())).toContain('categories');
  });

  it('reads settings safely and drops unreadable or over-cap panels without touching the rest', () => {
    expect(ticketSettingsOf({ maxPanelEmbeds: 99, maxIntroEmbeds: 3, staffRoleIds: [R1, 'x'] })).toEqual({ maxPanelEmbeds: 1, maxIntroEmbeds: 3, staffRoleIds: [R1], logChannelId: null, ownerCanClose: true, transcripts: true, transcriptDm: true, keepDeletedTranscripts: true, inactivityHours: 0, maxOpenPerUser: 3 });
    const raw = { maxPanelEmbeds: 1, panels: [panel(), panel({ id: 'bad234', embeds: [embed('a'), embed('b')] }), { nonsense: true }, panel()] };
    expect(normalizeTicketPanels(raw).map((p) => p.id)).toEqual(['pnl234']);
  });

  it('decides who is staff and what a panel still needs before posting', () => {
    const roles = staffRolesFor({ staffRoleIds: [R1] }, { staffRoleIds: [R2, R1] });
    expect(roles).toEqual([R1, R2]);
    expect(isTicketStaff({ userId: 'u', roleIds: [R2], isAdmin: false }, roles)).toBe(true);
    expect(isTicketStaff({ userId: 'u', roleIds: [], isAdmin: true }, roles)).toBe(true);
    expect(isTicketStaff({ userId: 'u', roleIds: ['other'], isAdmin: false }, roles)).toBe(false);
    expect(ticketPublishIssues({ categories: [], embeds: [embed()] })).toEqual(['no_categories']);
    expect(ticketPublishIssues({ categories: [category()], embeds: [] })).toEqual(['no_content']);
    expect(ticketPublishIssues(panel())).toEqual([]);
    expect(newTicketId(() => 0.5)).toMatch(/^[a-z0-9]{6}$/);
  });
});

describe('ticket settings added in part 6D', () => {
  it('has safe defaults and ignores values that are out of range', () => {
    expect(ticketSettingsOf({})).toMatchObject({ transcripts: true, transcriptDm: true, keepDeletedTranscripts: true, inactivityHours: 0, maxOpenPerUser: 3 });
    expect(ticketSettingsOf({ keepDeletedTranscripts: false, transcripts: false, inactivityHours: 48, maxOpenPerUser: 5 })).toMatchObject({ keepDeletedTranscripts: false, transcripts: false, inactivityHours: 48, maxOpenPerUser: 5 });
    expect(ticketSettingsOf({ inactivityHours: 9999, maxOpenPerUser: 0 })).toMatchObject({ inactivityHours: 0, maxOpenPerUser: 3 });
    expect(ticketSettingsOf({ inactivityHours: -1, maxOpenPerUser: 1.5 })).toMatchObject({ inactivityHours: 0, maxOpenPerUser: 3 });
  });

  it('checks the new numbers against the limits', () => {
    expect(validateTicketNumbers({ inactivityHours: 0, maxOpenPerUser: 1 })).toBe(true);
    expect(validateTicketNumbers({ inactivityHours: TICKET_LIMITS.inactivityHoursMax, maxOpenPerUser: TICKET_LIMITS.openPerUserMax })).toBe(true);
    expect(validateTicketNumbers({ inactivityHours: TICKET_LIMITS.inactivityHoursMax + 1, maxOpenPerUser: 1 })).toBe(false);
    expect(validateTicketNumbers({ inactivityHours: 1, maxOpenPerUser: 0 })).toBe(false);
  });
});
