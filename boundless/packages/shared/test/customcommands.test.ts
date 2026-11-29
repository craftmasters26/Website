import { describe, expect, it } from 'vitest';
import { CC_LIMITS, accessDenied, checkNewName, normalizeCustomCommands, rawCustomCommands, renderCommand, validateCustomCommand, type CustomCommand } from '../src/customcommands';

const U = '100000000000000001';
const CH = '100000000000000021';
const R1 = '100000000000000011';
const R2 = '100000000000000012';
const vars = { userId: U, userName: 'Sam', server: 'Boundless HQ', channelId: CH, args: ['red', 'big', 'fish'] };
const make = (over: Partial<CustomCommand> = {}): CustomCommand => ({ name: 'rules', enabled: true, type: 'text', content: 'Be kind', title: null, color: null, cooldownSec: 5, roleIds: [], channelIds: [], createdBy: U, createdAt: 0, ...over });

describe('custom command variables', () => {
  it('fills user, server, channel and args', () => {
    expect(renderCommand('Hi {user} ({user.name}, {user.id}) in {server} / {channel}: {args}', vars)).toBe(`Hi <@${U}> (Sam, ${U}) in Boundless HQ / <#${CH}>: red big fish`);
  });
  it('gives single words with {args.N} and an empty text for a missing one', () => {
    expect(renderCommand('{args.2}|{args.9}|', vars)).toBe('big||');
  });
  it('makes one pass: typed text is never read as a variable', () => {
    expect(renderCommand('You said: {args}', { ...vars, args: ['{user}', '{random}'] })).toBe('You said: {user} {random}');
  });
  it('picks random numbers and choices, and leaves malformed ones as written', () => {
    expect(renderCommand('{random}', vars, () => 0)).toBe('1');
    expect(renderCommand('{random}', vars, () => 0.999)).toBe('100');
    expect(renderCommand('{random:1-6}', vars, () => 0.999)).toBe('6');
    expect(renderCommand('{random:red|green|blue}', vars, () => 0.5)).toBe('green');
    expect(renderCommand('{random:6-1} {random:5} {nope}', vars)).toBe('{random:6-1} {random:5} {nope}');
  });
  it('can never ping everyone and is cut to the limit', () => {
    expect(renderCommand('{args}', { ...vars, args: ['@everyone', '@here'] })).toBe('@\u200beveryone @\u200bhere');
    expect(renderCommand('x'.repeat(5000), vars)).toHaveLength(CC_LIMITS.contentMax);
  });
});

describe('custom command rules', () => {
  it('validates names, type, content, colors, cooldown and lists', () => {
    expect(validateCustomCommand(make())).toEqual([]);
    expect(validateCustomCommand(make({ name: 'Bad Name' }))).toContain('name');
    expect(validateCustomCommand(make({ content: '   ' }))).toContain('content');
    expect(validateCustomCommand(make({ content: 'x'.repeat(2001) }))).toContain('content');
    expect(validateCustomCommand(make({ type: 'embed', content: 'x'.repeat(3000) }))).toEqual([]);
    expect(validateCustomCommand(make({ color: 0x1000000 }))).toContain('color');
    expect(validateCustomCommand(make({ cooldownSec: -1 }))).toContain('cooldown');
    expect(validateCustomCommand(make({ roleIds: ['nope'] }))).toContain('roles');
    expect(validateCustomCommand(make({ channelIds: Array(26).fill(CH) }))).toContain('channels');
  });
  it('reads the stored list: fills defaults, drops unreadable rows and duplicates, still counts them', () => {
    const raw = { commands: [{ name: 'a', content: 'one' }, { name: 'a', content: 'dup' }, { name: 'B!', content: 'bad' }, 'junk', { name: 'b', content: 'two', type: 'embed', title: 'T' }] };
    const list = normalizeCustomCommands(raw);
    expect(list.map((c) => c.name)).toEqual(['a', 'b']);
    expect(list[0]).toMatchObject({ enabled: true, type: 'text', cooldownSec: CC_LIMITS.defaultCooldownSec, roleIds: [] });
    expect(rawCustomCommands(raw)).toHaveLength(5);
    expect(rawCustomCommands(undefined)).toEqual([]);
  });
  it('checks who may use a command and where', () => {
    expect(accessDenied(make(), CH, [])).toBeNull();
    expect(accessDenied(make({ enabled: false }), CH, [])).toBe('disabled');
    expect(accessDenied(make({ channelIds: [CH] }), '100000000000000099', [])).toBe('channel');
    expect(accessDenied(make({ channelIds: [CH] }), CH, [])).toBeNull();
    expect(accessDenied(make({ roleIds: [R1, R2] }), CH, [])).toBe('role');
    expect(accessDenied(make({ roleIds: [R1, R2] }), CH, [R2])).toBeNull();
  });
  it('refuses bad, built-in and taken names', () => {
    const builtIn = (n: string): boolean => n === 'ban';
    expect(checkNewName(' Rules ', builtIn, [])).toEqual({ ok: true, name: 'rules' });
    expect(checkNewName('no spaces', builtIn, [])).toEqual({ ok: false, reason: 'name' });
    expect(checkNewName('ban', builtIn, [])).toEqual({ ok: false, reason: 'reserved' });
    expect(checkNewName('rules', builtIn, ['rules'])).toEqual({ ok: false, reason: 'exists' });
  });
});
