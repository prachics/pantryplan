import { ago } from './activity.service';

describe('ago', () => {
  const now = Date.UTC(2026, 11, 20, 12);
  it('says how long ago in plain words', () => {
    expect(ago(null, now)).toBe('just now');
    expect(ago(now - 20_000, now)).toBe('just now');
    expect(ago(now - 5 * 60_000, now)).toBe('5 min ago');
    expect(ago(now - 3 * 3_600_000, now)).toBe('3 h ago');
    expect(ago(now - 26 * 3_600_000, now)).toBe('1 day ago');
  });
});
