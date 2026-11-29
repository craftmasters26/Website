import { describe, it, expect } from 'vitest';
import { key, globalKey } from '../src/keys';

describe('redis key naming', () => {
  it('follows bnd:{module}:{guildId}:{...parts}', () => {
    expect(key('antinuke', '123', 'ban', '456')).toBe('bnd:antinuke:123:ban:456');
    expect(key('config', '123')).toBe('bnd:config:123');
    expect(globalKey('cd', 'ping', '9')).toBe('bnd:cd:ping:9');
  });
  it('rejects whitespace and empty segments', () => {
    expect(() => key('x', '1', 'a b')).toThrow();
    expect(() => key('', '1')).toThrow();
  });
});
