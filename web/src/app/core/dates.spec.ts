import { addDays, startOfWeek, toIsoDate, weekDays, weekLabel } from './dates';

describe('dates', () => {
  it('formats a local date as YYYY-MM-DD', () => {
    expect(toIsoDate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('finds the Monday of the week, including on a Sunday', () => {
    expect(startOfWeek('2026-12-21')).toBe('2026-12-21'); // Monday
    expect(startOfWeek('2026-12-24')).toBe('2026-12-21'); // Thursday
    expect(startOfWeek('2026-12-27')).toBe('2026-12-21'); // Sunday
  });

  it('lists the 7 days of a week and labels it', () => {
    expect(weekDays('2026-12-28')).toEqual([
      '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03',
    ]);
    expect(weekLabel('2026-12-21')).toBe('21 Dec – 27 Dec');
  });
});
