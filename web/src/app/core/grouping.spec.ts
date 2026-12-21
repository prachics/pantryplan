import { groupItems } from './grouping';
import type { GroceryItem } from './models';

function item(id: string, extra: Partial<GroceryItem>): GroceryItem {
  return {
    id, name: id, quantity: '', category: 'other', checked: false, checkedBy: null,
    addedBy: 'a', addedByName: 'A', sharers: [], createdAt: 0, pending: false, ...extra,
  };
}

describe('groupItems', () => {
  it('groups unticked items in shop order and puts ticked ones aside', () => {
    const { groups, done } = groupItems([
      item('soap', { category: 'household' }),
      item('milk', { category: 'dairy' }),
      item('apples', { category: 'produce' }),
      item('bread', { category: 'bakery', checked: true }),
    ]);
    expect(groups.map((g) => g.label)).toEqual(['Fruit & veg', 'Dairy & eggs', 'Household']);
    expect(done.map((i) => i.id)).toEqual(['bread']);
  });

  it('shows the newest first, and items still saving at the very top', () => {
    const { groups } = groupItems([
      item('old', { createdAt: 1 }),
      item('new', { createdAt: 5 }),
      item('saving', { createdAt: null }),
    ]);
    expect(groups[0].items.map((i) => i.id)).toEqual(['saving', 'new', 'old']);
  });
});
