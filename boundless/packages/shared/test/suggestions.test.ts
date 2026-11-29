import { describe, expect, it } from 'vitest';
import { LIMITS, MODULES, SUGGESTION_LIMITS, approvalPercent, canReview, checkSuggestionText, getModule, isProtectedModule, newSuggestionId, nextVote, parseSuggestionComponentId, scoreOf, suggestionSettingsOf, suggestionVoteId, voteAllowed } from '../src';

describe('suggestions: settings', () => {
  it('gives safe defaults for a new server', () => {
    expect(suggestionSettingsOf(undefined)).toEqual({ channelId: null, allowAnonymous: true, cooldownSec: SUGGESTION_LIMITS.cooldownDefaultSec, allowSelfVote: false, dmAuthor: true });
  });
  it('keeps the good fields and falls back to defaults only for the bad ones', () => {
    const s = suggestionSettingsOf({ channelId: '100000000000000021', cooldownSec: -5, allowSelfVote: true });
    expect(s).toMatchObject({ channelId: '100000000000000021', cooldownSec: SUGGESTION_LIMITS.cooldownDefaultSec, allowSelfVote: true });
  });
});

describe('suggestions: text, votes, review', () => {
  it('trims, strips control characters, and enforces the length bounds', () => {
    expect(checkSuggestionText('   add a music channel\u0000 please  ')).toEqual({ ok: true, text: 'add a music channel please' });
    expect(checkSuggestionText('too short')).toEqual({ ok: false, issue: 'too_short' });
    expect(checkSuggestionText('x'.repeat(SUGGESTION_LIMITS.textMax + 1))).toEqual({ ok: false, issue: 'too_long' });
  });
  it('toggles a vote off when the same button is pressed again, and switches on the other button', () => {
    expect(nextVote(null, 1)).toBe(1);
    expect(nextVote(1, 1)).toBeNull();
    expect(nextVote(1, -1)).toBe(-1);
  });
  it('computes score and approval', () => {
    expect(scoreOf({ up: 5, down: 2 })).toBe(3);
    expect(approvalPercent({ up: 3, down: 1 })).toBe(75);
    expect(approvalPercent({ up: 0, down: 0 })).toBe(0);
  });
  it('refuses a review to the status it already has, and own votes unless allowed', () => {
    expect(canReview('open', 'approved')).toBe(true);
    expect(canReview('approved', 'approved')).toBe(false);
    expect(canReview('denied', 'considering')).toBe(true);
    expect(voteAllowed('a', 'a', false)).toBe(false);
    expect(voteAllowed('a', 'a', true)).toBe(true);
    expect(voteAllowed('a', 'b', false)).toBe(true);
  });
});

describe('suggestions: ids and registration', () => {
  it('round-trips button ids and ignores other modules\' components', () => {
    const id = newSuggestionId();
    expect(id).toMatch(/^[a-z0-9]{8}$/);
    expect(parseSuggestionComponentId(suggestionVoteId(id, 1))).toEqual({ id, value: 1 });
    expect(parseSuggestionComponentId(suggestionVoteId(id, -1))).toEqual({ id, value: -1 });
    expect(parseSuggestionComponentId('pl:v:abcdefgh')).toBeNull();
    expect(parseSuggestionComponentId('sg:x:abcdefgh')).toBeNull();
  });
  it('is an ordinary (not protected) module with a fair-use limit', () => {
    expect(getModule('suggestions')).toMatchObject({ category: 'engagement', protected: false });
    expect(isProtectedModule('suggestions')).toBe(false);
    expect(MODULES.filter((m) => m.id === 'suggestions')).toHaveLength(1);
    expect(LIMITS.openSuggestions).toBe(200);
    expect(SUGGESTION_LIMITS.openMax).toBe(LIMITS.openSuggestions);
  });
});
