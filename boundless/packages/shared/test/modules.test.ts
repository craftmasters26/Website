import { describe, it, expect } from 'vitest';
import { MODULES, PRIVILEGED_INTENTS, isProtectedModule, requiredIntents } from '../src/modules';

describe('module registry and intents', () => {
  it('has unique module ids', () => {
    const ids = MODULES.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('marks exactly the five protected modules', () => {
    const prot = MODULES.filter((m) => m.protected).map((m) => m.id).sort();
    expect(prot).toEqual(['antinuke', 'antiraid', 'antispam', 'antiwebhook', 'botquarantine']);
    expect(isProtectedModule('antinuke')).toBe(true);
    expect(isProtectedModule('polls')).toBe(false);
  });
  it('requiredIntents is the sorted, de-duplicated union of module intents', () => {
    const union = new Set(MODULES.flatMap((m) => [...m.intents]));
    const got = requiredIntents();
    expect(got.length).toBe(union.size);
    expect([...got]).toEqual([...got].sort());
    expect(got.includes('Guilds')).toBe(true);
  });
  it('every privileged intent is actually requested by some module', () => {
    const got = requiredIntents();
    for (const p of PRIVILEGED_INTENTS) expect(got.includes(p)).toBe(true);
  });
});
