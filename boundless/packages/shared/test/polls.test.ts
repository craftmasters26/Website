import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POLL_SETTINGS,
  POLL_ID_PATTERN,
  POLL_LIMITS,
  PollsConfigSchema,
  buildPollCsv,
  computeResults,
  createTranslator,
  csvCell,
  limitReachedMessage,
  newPollId,
  normalizeSelection,
  parseOptions,
  parsePollComponentId,
  pollSettingsOf,
  pollVoteId,
  renderBar,
  validatePoll,
} from '../src';

describe('poll options and validation', () => {
  it('splits on | and newlines, trims, drops empty pieces and control characters', () => {
    expect(parseOptions('Pizza |  Tacos ||\nSushi\u0007 ')).toEqual(['Pizza', 'Tacos', 'Sushi']);
    expect(parseOptions('  ')).toEqual([]);
  });
  it('accepts a normal poll and reports each kind of problem', () => {
    expect(validatePoll({ question: 'Lunch?', options: ['A', 'B'], maxChoices: 1 })).toEqual([]);
    expect(validatePoll({ question: '', options: ['A', 'B'], maxChoices: 1 })).toEqual(['question']);
    expect(validatePoll({ question: 'x'.repeat(POLL_LIMITS.questionMax + 1), options: ['A', 'B'], maxChoices: 1 })).toEqual(['question']);
    expect(validatePoll({ question: 'q', options: ['A'], maxChoices: 1 })).toEqual(['options_count']);
    expect(validatePoll({ question: 'q', options: Array.from({ length: 11 }, (_, i) => `o${i}`), maxChoices: 1 })).toEqual(['options_count']);
    expect(validatePoll({ question: 'q', options: ['A', 'B'.repeat(POLL_LIMITS.optionMax + 1)], maxChoices: 1 })).toEqual(['option_length']);
    expect(validatePoll({ question: 'q', options: ['Yes', 'yes'], maxChoices: 1 })).toEqual(['option_duplicate']);
    expect(validatePoll({ question: 'q', options: ['A', 'B'], maxChoices: 3 })).toEqual(['max_choices']); // more picks than options
    expect(validatePoll({ question: 'q', options: ['A', 'B', 'C'], maxChoices: 3 })).toEqual([]);
    expect(validatePoll({ question: 'q', options: ['A', 'B'], maxChoices: 0 })).toEqual(['max_choices']);
  });
});

describe('vote selection', () => {
  const poll = { options: ['A', 'B', 'C', 'D'], maxChoices: 2 };
  it('keeps valid, unique option numbers in order', () => {
    expect(normalizeSelection(poll, ['2', '0', '2'])).toEqual([0, 2]);
    expect(normalizeSelection(poll, [])).toEqual([]); // clears the vote
  });
  it('refuses unknown options, junk and too many picks', () => {
    expect(normalizeSelection(poll, ['4'])).toBeNull();
    expect(normalizeSelection(poll, ['-1'])).toBeNull();
    expect(normalizeSelection(poll, ['a'])).toBeNull();
    expect(normalizeSelection(poll, ['0', '1', '2'])).toBeNull();
    expect(normalizeSelection({ options: ['A', 'B'], maxChoices: 1 }, ['0', '1'])).toBeNull();
  });
});

describe('results', () => {
  it('computes shares of voters, winners and ties', () => {
    const r = computeResults(['A', 'B', 'C'], [3, 3, 1], 5);
    expect(r.rows.map((x) => x.percent)).toEqual([60, 60, 20]); // multiple choice: can add up to more than 100
    expect(r.winners).toEqual([0, 1]);
    expect(computeResults(['A', 'B'], [0, 0], 0)).toMatchObject({ voters: 0, winners: [], rows: [{ percent: 0 }, { percent: 0 }] });
    expect(computeResults(['A', 'B'], [1], 1).rows[1]!.count).toBe(0); // missing counts are 0
  });
  it('draws bars of a fixed width', () => {
    expect(renderBar(0)).toBe('▱'.repeat(10));
    expect(renderBar(30)).toBe('▰▰▰' + '▱'.repeat(7));
    expect(renderBar(100)).toBe('▰'.repeat(10));
    expect(renderBar(250, 4)).toBe('▰▰▰▰');
  });
});

describe('export file', () => {
  const poll = { id: 'abcd2345', question: 'Best, "food"?', options: ['=SUM(1+1)', 'Tacos'], status: 'ended' as const };
  const results = computeResults(poll.options, [2, 1], 2);
  it('quotes cells and defuses spreadsheet formulas', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell(42)).toBe('42');
  });
  it('lists voters only for a public poll', () => {
    const voters = [{ userId: '111111111111111111', options: [0, 1] }];
    const pub = buildPollCsv({ ...poll, anonymous: false }, results, voters);
    expect(pub).toContain('111111111111111111');
    expect(pub).toContain("'=SUM(1+1) | Tacos"); // the voter's choices also pass through the formula guard
    const anon = buildPollCsv({ ...poll, anonymous: true }, results, voters);
    expect(anon).not.toContain('111111111111111111');
    expect(anon).not.toContain('user_id');
    expect(anon.endsWith('\r\n')).toBe(true);
  });
});

describe('settings, ids and the module schema', () => {
  it('falls back to defaults for anything missing or wrong', () => {
    expect(pollSettingsOf(undefined)).toEqual(DEFAULT_POLL_SETTINGS);
    expect(pollSettingsOf({ defaultDurationHours: 48, announceEnd: false })).toEqual({ defaultDurationHours: 48, announceEnd: false });
    expect(pollSettingsOf({ defaultDurationHours: -1, announceEnd: 'yes' })).toEqual(DEFAULT_POLL_SETTINGS);
    expect(pollSettingsOf({ defaultDurationHours: POLL_LIMITS.defaultDurationHoursMax + 1 }).defaultDurationHours).toBe(DEFAULT_POLL_SETTINGS.defaultDurationHours);
  });
  it('validates the stored config with zod', () => {
    expect(PollsConfigSchema.parse({})).toEqual(DEFAULT_POLL_SETTINGS);
    expect(PollsConfigSchema.safeParse({ defaultDurationHours: 0 }).success).toBe(true);
    expect(PollsConfigSchema.safeParse({ defaultDurationHours: 721 }).success).toBe(false);
    expect(PollsConfigSchema.safeParse({ announceEnd: 'no' }).success).toBe(false);
  });
  it('makes ids that match the pattern, and only reads its own component ids', () => {
    expect(POLL_ID_PATTERN.test(newPollId())).toBe(true);
    expect(parsePollComponentId(pollVoteId('abcd2345'))).toEqual({ pollId: 'abcd2345' });
    expect(parsePollComponentId('tk:o:abc')).toBeNull();
    expect(parsePollComponentId('pl:v:ABCD2345')).toBeNull();
    expect(parsePollComponentId('pl:v:abc')).toBeNull();
  });
  it('shows the fair-use message for active polls without upgrade wording', () => {
    expect(limitReachedMessage('activePolls', createTranslator('en'))).toBe('You reached the maximum of 25 active polls for this server.');
  });
});
