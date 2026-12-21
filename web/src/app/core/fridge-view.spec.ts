import { fridgeRows, leftLabel, monthScore } from './fridge-view';
import type { FridgeItem } from './models';

function item(id: string, extra: Partial<FridgeItem>): FridgeItem {
  return {
    id, name: id, quantity: '', category: 'dairy', shelfDays: 7, sharers: [], boughtBy: 'a',
    boughtAt: new Date(2026, 11, 18, 12).getTime(), status: 'in', statusBy: null, statusAt: null, ...extra,
  };
}

describe('fridge view', () => {
  it('works out days left and sorts the most urgent first', () => {
    const rows = fridgeRows(
      [item('milk', {}), item('chicken', { category: 'meat', shelfDays: 3 }), item('gone', { status: 'used' })],
      '2026-12-20',
    );
    expect(rows.map((r) => [r.name, r.left, r.urgency])).toEqual([
      ['chicken', 1, 'soon'],
      ['milk', 5, 'week'],
    ]);
  });

  it('says how long is left in plain words', () => {
    expect(leftLabel(0)).toBe('Eat today');
    expect(leftLabel(1)).toBe('1 day left');
    expect(leftLabel(-2)).toBe('2 days past it');
  });

  it('counts this month’s used and binned food', () => {
    const dec = new Date(2026, 11, 19).getTime();
    const nov = new Date(2026, 10, 30).getTime();
    const items = [
      item('a', { status: 'used', statusAt: dec }),
      item('b', { status: 'used', statusAt: nov }),
      item('c', { status: 'binned', statusAt: dec }),
    ];
    expect(monthScore(items, '2026-12-20')).toEqual({ used: 1, binned: 1 });
  });
});
