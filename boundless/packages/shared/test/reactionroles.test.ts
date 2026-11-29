import { describe, expect, it } from 'vitest';
import { RR_LIMITS, buttonId, emojiKey, findRoleByEmoji, meetsRequirement, newPanelId, normalizePanels, parseComponentId, parseEmoji, planRoleChange, publishIssues, reactionKey, selectId, validatePanel, type ReactionPanel } from '../src/reactionroles';

const CH = '100000000000000021';
const R = ['100000000000000031', '100000000000000032', '100000000000000033'] as const;
const role = (i: number, emoji: string | null = null) => ({ roleId: R[i]!, emoji, label: `Role ${i}` });
const panel = (over: Partial<ReactionPanel> = {}): ReactionPanel => ({ id: 'abc234', enabled: true, type: 'button', mode: 'toggle', channelId: CH, messageId: null, title: null, description: null, color: null, roles: [role(0), role(1), role(2)], maxRoles: null, requiredRoleIds: [], createdBy: null, createdAt: 0, ...over });

describe('reaction role planner', () => {
  it('toggle mode flips a role on a button press', () => {
    expect(planRoleChange(panel(), [], { kind: 'toggle', roleId: R[0] })).toEqual({ add: [R[0]], remove: [], blocked: null });
    expect(planRoleChange(panel(), [R[0]], { kind: 'toggle', roleId: R[0] })).toEqual({ add: [], remove: [R[0]], blocked: null });
  });
  it('unique mode swaps: the new role in, the other panel roles out, other roles untouched', () => {
    const p = panel({ mode: 'unique' });
    expect(planRoleChange(p, [R[0], '100000000000000099'], { kind: 'toggle', roleId: R[1] })).toEqual({ add: [R[1]], remove: [R[0]], blocked: null });
    expect(planRoleChange(p, [R[1]], { kind: 'toggle', roleId: R[1] })).toEqual({ add: [], remove: [R[1]], blocked: null });
  });
  it('add mode never removes', () => {
    const p = panel({ mode: 'add' });
    expect(planRoleChange(p, [R[0]], { kind: 'toggle', roleId: R[0] })).toEqual({ add: [], remove: [], blocked: null });
    expect(planRoleChange(p, [R[0]], { kind: 'revoke', roleId: R[0] })).toEqual({ add: [], remove: [], blocked: null });
    expect(planRoleChange(p, [R[0]], { kind: 'select', roleIds: [R[1]] })).toEqual({ add: [R[1]], remove: [], blocked: null });
  });
  it('reactions: adding grants (never toggles off), removing revokes', () => {
    expect(planRoleChange(panel(), [R[0]], { kind: 'grant', roleId: R[0] })).toEqual({ add: [], remove: [], blocked: null });
    expect(planRoleChange(panel(), [R[0]], { kind: 'revoke', roleId: R[0] })).toEqual({ add: [], remove: [R[0]], blocked: null });
  });
  it('enforces the most roles a member may hold', () => {
    const p = panel({ maxRoles: 2 });
    expect(planRoleChange(p, [R[0]], { kind: 'toggle', roleId: R[1] }).blocked).toBeNull();
    expect(planRoleChange(p, [R[0], R[1]], { kind: 'toggle', roleId: R[2] }).blocked).toBe('limit');
    expect(planRoleChange(p, [R[0], R[1]], { kind: 'toggle', roleId: R[1] })).toEqual({ add: [], remove: [R[1]], blocked: null }); // removing is always fine
    expect(planRoleChange(p, [], { kind: 'select', roleIds: [...R] }).blocked).toBe('limit');
  });
  it('select sets the chosen roles, ignores roles that are not on the panel, and keeps one in unique mode', () => {
    expect(planRoleChange(panel(), [R[0]], { kind: 'select', roleIds: [R[1], '100000000000000098'] })).toEqual({ add: [R[1]], remove: [R[0]], blocked: null });
    expect(planRoleChange(panel(), [R[0]], { kind: 'select', roleIds: [] })).toEqual({ add: [], remove: [R[0]], blocked: null });
    expect(planRoleChange(panel({ mode: 'unique' }), [], { kind: 'select', roleIds: [R[1], R[2]] })).toEqual({ add: [R[1]], remove: [], blocked: null });
  });
  it('refuses a role that is not on the panel, and checks required roles', () => {
    expect(planRoleChange(panel(), [], { kind: 'toggle', roleId: '100000000000000098' }).blocked).toBe('unknown_role');
    expect(meetsRequirement([], [])).toBe(true);
    expect(meetsRequirement([R[0], R[1]], [R[1]])).toBe(true);
    expect(meetsRequirement([R[0]], [R[2]])).toBe(false);
  });
});

describe('reaction role rules', () => {
  it('parses unicode and custom emoji', () => {
    expect(parseEmoji('🎮')).toMatchObject({ key: '🎮', api: '🎮', id: null });
    expect(parseEmoji('<:cat:123456789012345678>')).toMatchObject({ key: '123456789012345678', api: 'cat:123456789012345678', animated: false });
    expect(parseEmoji('<a:party:123456789012345678>')).toMatchObject({ animated: true });
    expect(parseEmoji('hello')).toBeNull();
    expect(parseEmoji('')).toBeNull();
    expect(parseEmoji('1')).toBeNull();
  });
  it('matches reaction events to roles, ignoring the variation selector', () => {
    const p = panel({ type: 'reaction', roles: [role(0, '❤️'), role(1, '<:cat:123456789012345678>')] });
    expect(findRoleByEmoji(p, reactionKey({ id: null, name: '❤' }) ?? '')?.roleId).toBe(R[0]);
    expect(findRoleByEmoji(p, reactionKey({ id: '123456789012345678', name: 'cat' }) ?? '')?.roleId).toBe(R[1]);
    expect(findRoleByEmoji(p, emojiKey('🎮'))).toBeNull();
    expect(reactionKey({ id: null, name: null })).toBeNull();
  });
  it('validates panels', () => {
    expect(validatePanel(panel())).toEqual([]);
    expect(validatePanel(panel({ id: 'BAD' }))).toContain('id');
    expect(validatePanel(panel({ roles: [role(0), role(0)] }))).toContain('role_duplicate');
    expect(validatePanel(panel({ type: 'reaction', roles: [role(0, '🎮'), role(1, '🎮')] }))).toContain('emoji');
    expect(validatePanel(panel({ type: 'reaction', roles: Array.from({ length: 21 }, (_, i) => ({ roleId: `1000000000000001${String(i).padStart(2, '0')}`, emoji: null, label: null })) }))).toContain('roles');
    expect(validatePanel(panel({ maxRoles: 0 }))).toContain('max_roles');
    expect(validatePanel(panel({ requiredRoleIds: Array(11).fill(R[0]) }))).toContain('required');
    expect(validatePanel(panel({ color: -1 }))).toContain('color');
  });
  it('says what is missing before a panel can be posted', () => {
    expect(publishIssues(panel({ roles: [] }))).toEqual(['no_roles']);
    expect(publishIssues(panel({ type: 'reaction' }))).toEqual(['emoji_required']);
    expect(publishIssues(panel({ roles: [{ roleId: R[0], emoji: null, label: null }] }))).toEqual(['label_required']);
    expect(publishIssues(panel())).toEqual([]);
  });
  it('reads the stored list: drops unreadable rows and duplicate ids, fills defaults', () => {
    const list = normalizePanels({ panels: [{ id: 'abc234', type: 'select', channelId: CH, roles: [{ roleId: R[0] }] }, { id: 'abc234', type: 'button', channelId: CH }, { id: 'x', type: 'button', channelId: CH }, 'junk'] });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ mode: 'toggle', enabled: true, maxRoles: null, roles: [{ roleId: R[0], emoji: null, label: null }] });
  });
  it('makes panel ids and component ids that round-trip', () => {
    expect(newPanelId(() => 0.5)).toMatch(/^[a-z0-9]{6}$/);
    expect(parseComponentId(buttonId('abc234', R[0]))).toEqual({ panelId: 'abc234', roleId: R[0] });
    expect(parseComponentId(selectId('abc234'))).toEqual({ panelId: 'abc234', roleId: null });
    expect(parseComponentId('other:thing')).toBeNull();
    expect(buttonId('abc234', R[0]).length).toBeLessThanOrEqual(100);
    expect(RR_LIMITS.memberMax).toBeGreaterThan(0);
  });
});
