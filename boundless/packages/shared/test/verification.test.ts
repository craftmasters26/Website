import { describe, expect, it } from 'vitest';
import {
  CAPTCHA_ALPHABET,
  DEFAULT_VERIFICATION_SETTINGS,
  VERIFICATION_LIMITS,
  VerificationConfigSchema,
  buildVerificationId,
  isVerificationConfigured,
  judgeAttempt,
  makeCaptchaCode,
  normalizeCaptchaAnswer,
  normalizeVerificationSettings,
  parseVerificationId,
} from '../src';

const G = '111111111111111111';
const A = '444444444444444444';
const B = '555555555555555555';
const C = '666666666666666666';

describe('verification settings', () => {
  it('falls back to defaults for junk and clamps numbers', () => {
    expect(normalizeVerificationSettings(null)).toEqual(DEFAULT_VERIFICATION_SETTINGS);
    const s = normalizeVerificationSettings({ mode: 'nope', maxAttempts: 99, codeLength: 1, timeoutMinutes: -5, unverifiedRoleId: 'abc', reverifyOn: ['staffguard', 'x'] });
    expect(s.mode).toBe('button');
    expect(s.maxAttempts).toBe(VERIFICATION_LIMITS.attemptsMax);
    expect(s.codeLength).toBe(VERIFICATION_LIMITS.codeLengthMin);
    expect(s.timeoutMinutes).toBe(0);
    expect(s.unverifiedRoleId).toBeNull();
    expect(s.reverifyOn).toEqual(['staffguard']);
  });
  it('is configured only with a channel and two different roles', () => {
    expect(isVerificationConfigured(DEFAULT_VERIFICATION_SETTINGS)).toBe(false);
    expect(isVerificationConfigured({ ...DEFAULT_VERIFICATION_SETTINGS, channelId: C, unverifiedRoleId: A, verifiedRoleId: B })).toBe(true);
    expect(isVerificationConfigured({ ...DEFAULT_VERIFICATION_SETTINGS, channelId: C, unverifiedRoleId: A, verifiedRoleId: A })).toBe(false);
  });
  it('the zod schema accepts its own defaults', () => {
    expect(VerificationConfigSchema.parse({})).toEqual(DEFAULT_VERIFICATION_SETTINGS);
  });
});

describe('captcha text', () => {
  it('draws only from the alphabet, at the asked length', () => {
    const code = makeCaptchaCode(8, (n) => Math.floor(Math.random() * n));
    expect(code).toHaveLength(8);
    for (const ch of code) expect(CAPTCHA_ALPHABET).toContain(ch);
  });
  it('has no lookalike characters', () => {
    for (const bad of ['0', 'O', '1', 'I', 'l', '2', 'Z', '5', 'S', 'B']) expect(CAPTCHA_ALPHABET).not.toContain(bad);
  });
  it('normalizes what a member types', () => {
    expect(normalizeCaptchaAnswer(' ab-c 3 ')).toBe('ABC3');
    expect(normalizeCaptchaAnswer('ａｂｃ')).toBe('ABC');
  });
});

describe('attempts', () => {
  it('counts down, then runs out', () => {
    expect(judgeAttempt(true, { strikes: 0, maxAttempts: 3 })).toEqual({ kind: 'ok' });
    expect(judgeAttempt(false, { strikes: 1, maxAttempts: 3 })).toEqual({ kind: 'wrong', attemptsLeft: 2 });
    expect(judgeAttempt(false, { strikes: 3, maxAttempts: 3 })).toEqual({ kind: 'exhausted' });
  });
});

describe('verification custom ids', () => {
  it('round-trips and rejects anything else', () => {
    for (const action of ['verify', 'enter', 'new', 'modal'] as const) expect(parseVerificationId(buildVerificationId(action, G))).toEqual({ action, guildId: G });
    expect(parseVerificationId('bnd:vf:hack:' + G)).toBeNull();
    expect(parseVerificationId('bnd:vf:verify:abc')).toBeNull();
    expect(parseVerificationId('bnd:vf:verify:' + G + ':x')).toBeNull();
    expect(parseVerificationId('bnd:bq:approve:' + G)).toBeNull();
  });
});
