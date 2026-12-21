import { CODE_ALPHABET, generateInviteCode, normalizeInviteCode } from './invite.js';

describe('generateInviteCode', () => {
  it('makes 6 characters from the easy-to-read alphabet', () => {
    for (let i = 0; i < 200; i++) {
      const code = generateInviteCode();
      expect(code).toHaveLength(6);
      for (const ch of code) expect(CODE_ALPHABET).toContain(ch);
    }
  });

  it('never uses characters people mix up', () => {
    expect(CODE_ALPHABET).not.toMatch(/[01OIL]/);
  });

  it('is driven by the random source it is given', () => {
    expect(generateInviteCode(() => 0)).toBe('AAAAAA');
    expect(generateInviteCode(() => 0.9999)).toBe('999999');
  });
});

describe('normalizeInviteCode', () => {
  it('accepts lower case, spaces and dashes', () => {
    expect(normalizeInviteCode(' k7q-m3p ')).toBe('K7QM3P');
  });

  it('rejects wrong lengths, confusing characters and non-strings', () => {
    expect(normalizeInviteCode('K7QM3')).toBeNull();
    expect(normalizeInviteCode('K7QM3PP')).toBeNull();
    expect(normalizeInviteCode('K7QM0P')).toBeNull();
    expect(normalizeInviteCode(123456)).toBeNull();
    expect(normalizeInviteCode(undefined)).toBeNull();
  });
});
