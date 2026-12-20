import { daysBetween, daysLeft, shelfDaysFor, urgency, useItUp } from './fridge.js';

describe('fridge dates', () => {
  it('counts days across months and leap years', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
  });

  it('days left and how urgent that is', () => {
    expect(daysLeft('2026-12-20', 3, '2026-12-20')).toBe(3);
    expect(daysLeft('2026-12-20', 3, '2026-12-24')).toBe(-1);
    expect(urgency(-1)).toBe('past');
    expect(urgency(1)).toBe('soon');
    expect(urgency(5)).toBe('week');
    expect(urgency(30)).toBe('fine');
  });

  it('household things never go in the fridge', () => {
    expect(shelfDaysFor('household')).toBeNull();
    expect(shelfDaysFor('meat')).toBe(3);
  });
});

describe('useItUp', () => {
  const fridge = [
    { id: '1', name: 'Spinach', left: 0 },
    { id: '2', name: 'Paneer', left: 1 },
    { id: '3', name: 'Chicken thighs', left: 2 },
    { id: '4', name: 'Rice', left: 150 },
  ];
  const meals = [
    { title: 'Chicken curry', ingredients: [{ name: 'chicken thigh' }, { name: 'onions' }] },
    { title: 'Palak paneer', ingredients: [{ name: 'spinach' }, { name: 'paneer' }] },
    { title: 'palak paneer', ingredients: [{ name: 'spinach' }] },
    { title: 'Rice bowl', ingredients: [{ name: 'rice' }] },
  ];

  it('ranks past meals by how much about-to-go-off food they use', () => {
    const picks = useItUp(fridge, meals);
    expect(picks.map((p) => p.title)).toEqual(['Palak paneer', 'Chicken curry']);
    expect(picks[0]?.uses.map((u) => u.name)).toEqual(['Spinach', 'Paneer']);
  });

  it('lists the other fridge food a meal would use, too', () => {
    const picks = useItUp([...fridge, { id: '5', name: 'Onions', left: 5 }], meals);
    expect(picks.find((p) => p.title === 'Chicken curry')?.uses.map((u) => u.name)).toEqual(['Chicken thighs', 'Onions']);
    // A meal that only uses food with plenty of time left isn't suggested.
    expect(picks.map((p) => p.title)).not.toContain('Rice bowl');
  });

  it('suggests nothing when nothing is close to going off', () => {
    expect(useItUp([{ id: '4', name: 'Rice', left: 150 }], meals)).toEqual([]);
  });
});
