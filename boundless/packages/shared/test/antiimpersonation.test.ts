import { describe, expect, it } from 'vitest';
import {
  AntiImpersonationConfigSchema,
  DEFAULT_IMPERSONATION_SETTINGS,
  IMPERSONATION_LIMITS,
  assessImpersonation,
  boundedLevenshtein,
  buildStaffEntry,
  compareSkeletons,
  decideAction,
  normalizeImpersonationSettings,
  parseStaffEntry,
  skeleton,
  type StaffEntry,
} from '../src';

const STAFF = '111111111111111111';
const OTHER = '222222222222222222';
const staff = (over: Partial<Parameters<typeof buildStaffEntry>[0]> = {}): StaffEntry => buildStaffEntry({ id: STAFF, username: 'jordan.mod', globalName: 'Jordan', nick: null, avatar: 'abc123', ...over });
const who = (over: Record<string, unknown> = {}) => ({ userId: OTHER, username: 'x', globalName: null, nick: null, avatar: null, ...over }) as Parameters<typeof assessImpersonation>[0];
const on = { checkAvatars: true };

describe('name skeletons', () => {
  it('make lookalike writings of one name the same', () => {
    const plain = skeleton('Admin');
    for (const copy of ['Аdmin', 'Admіn', 'ＡＤＭＩＮ', '𝐀𝐝𝐦𝐢𝐧', '4dm1n', 'A d m i n', 'Admin_', 'Ádmín', 'A\u200bdmin', 'Ad\u0336m\u0301i\u0308n', 'AdmIn', 'ᴀᴅᴍɪɴ']) {
      expect(skeleton(copy)).toBe(plain);
    }
  });

  it('keep different names different', () => {
    expect(skeleton('Admin')).not.toBe(skeleton('Admiral'));
    expect(skeleton('Jordan')).not.toBe(skeleton('Jordana'));
  });

  it('read rn as m and vv as w, the classic swaps', () => {
    expect(skeleton('Wiliarn')).toBe(skeleton('Wiliam'));
    expect(skeleton('modern')).toBe(skeleton('modem'));
    expect(skeleton('vvolf')).toBe(skeleton('wolf'));
  });

  it('do not strip accents off other scripts into the same letters', () => {
    expect(skeleton('日本語')).toBe('日本語');
    expect(skeleton('नमस्ते').length).toBeGreaterThan(3);
  });

  it('compare exactly, nearly, or not at all; short names never match', () => {
    expect(compareSkeletons('jordan', 'jordan')).toBe('exact');
    expect(compareSkeletons('jordan', 'jordam')).toBe('near');
    expect(compareSkeletons('jordan', 'jorden')).toBe('near');
    expect(compareSkeletons('jordan', 'jordans')).toBe('near');
    expect(compareSkeletons('jordan', 'jordons')).toBeNull(); // two edits apart
    expect(compareSkeletons('jordan', 'marian')).toBeNull();
    expect(compareSkeletons('bob', 'bob')).toBe('exact');
    expect(compareSkeletons('bob', 'bab')).toBeNull(); // no near matching on short names
    expect(compareSkeletons('ab', 'ab')).toBeNull(); // below the minimum length
    expect(boundedLevenshtein('kitten', 'sitting', 2)).toBe(3);
  });
});

describe('finding an impersonator', () => {
  it('is high for the same name once lookalikes are normalized', () => {
    const f = assessImpersonation(who({ username: 'J0rdаn' }), [staff()], on);
    expect(f?.severity).toBe('high');
    expect(f?.name).toBe('exact');
    expect(f?.staffId).toBe(STAFF);
    expect(f?.matchedName).toBe('J0rdаn');
  });

  it('is medium for a near name alone, high with the same picture', () => {
    expect(assessImpersonation(who({ username: 'Jordam' }), [staff()], on)?.severity).toBe('medium');
    const both = assessImpersonation(who({ username: 'Jordam', avatar: 'abc123' }), [staff()], on);
    expect(both?.severity).toBe('high');
    expect(both?.avatar).toBe(true);
  });

  it('is medium for the same picture alone, and ignores pictures when told to or when the picture is the default', () => {
    expect(assessImpersonation(who({ avatar: 'abc123' }), [staff()], on)?.severity).toBe('medium');
    expect(assessImpersonation(who({ avatar: 'abc123' }), [staff()], { checkAvatars: false })).toBeNull();
    expect(assessImpersonation(who(), [staff({ avatar: null })], on)).toBeNull();
  });

  it('compares the nickname and display name too, and never flags the staff member themselves', () => {
    expect(assessImpersonation(who({ nick: 'Jordan' }), [staff()], on)?.name).toBe('exact');
    expect(assessImpersonation(who({ userId: STAFF, username: 'jordan.mod' }), [staff()], on)).toBeNull();
  });

  it('picks the strongest of several staff', () => {
    const other = buildStaffEntry({ id: '333333333333333333', username: 'jordam', globalName: null, nick: null, avatar: null });
    expect(assessImpersonation(who({ username: 'Jordan' }), [other, staff()], on)?.staffId).toBe(STAFF);
  });

  it('acts only as the settings say', () => {
    const high = { staffId: STAFF, staffLabel: 'J', severity: 'high', name: 'exact', avatar: false, matchedName: 'J' } as const;
    const medium = { ...high, severity: 'medium', name: 'near' } as const;
    expect(decideAction(high, { action: 'alert', actOn: 'any' })).toBe('none');
    expect(decideAction(high, { action: 'kick', actOn: 'high' })).toBe('kick');
    expect(decideAction(medium, { action: 'kick', actOn: 'high' })).toBe('none');
    expect(decideAction(medium, { action: 'rename', actOn: 'any' })).toBe('rename');
  });
});

describe('impersonation settings and stored staff', () => {
  it('reads settings defensively and the schema accepts its defaults', () => {
    expect(normalizeImpersonationSettings(null)).toEqual(DEFAULT_IMPERSONATION_SETTINGS);
    const s = normalizeImpersonationSettings({ action: 'ban', actOn: 'any', scanMaxMembers: 10 });
    expect(s.action).toBe('alert');
    expect(s.actOn).toBe('any');
    expect(s.scanMaxMembers).toBe(IMPERSONATION_LIMITS.scanMembersMin);
    expect(AntiImpersonationConfigSchema.parse({})).toEqual(DEFAULT_IMPERSONATION_SETTINGS);
  });

  it('stores a staff entry and refuses a damaged one', () => {
    const e = staff();
    expect(parseStaffEntry(JSON.stringify(e))).toEqual(e);
    expect(parseStaffEntry('{"id":"1"}')).toBeNull();
    expect(parseStaffEntry('nope')).toBeNull();
    expect(parseStaffEntry(null)).toBeNull();
  });
});
