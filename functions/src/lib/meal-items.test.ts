import { cleanIngredients, planMealItems } from './meal-items.js';

describe('planMealItems', () => {
  it('adds every ingredient with a guessed category when the list is empty', () => {
    const plan = planMealItems(
      [
        { name: 'Chicken thighs', quantity: '500 g' },
        { name: 'Rice', quantity: '' },
      ],
      [],
    );
    expect(plan.toAdd).toEqual([
      { name: 'Chicken thighs', quantity: '500 g', category: 'meat' },
      { name: 'Rice', quantity: '', category: 'pantry' },
    ]);
    expect(plan.skipped).toEqual([]);
  });

  it('skips what is already on the list, ignoring case and plurals', () => {
    const plan = planMealItems(
      [
        { name: 'Onions', quantity: '2' },
        { name: 'Garlic', quantity: '' },
      ],
      ['red onion', 'milk'].map((n) => n.replace('red ', '')),
    );
    expect(plan.toAdd.map((i) => i.name)).toEqual(['Garlic']);
    expect(plan.skipped).toEqual(['Onions']);
  });

  it('capitalises names that came from a recipe', () => {
    expect(planMealItems([{ name: 'chicken thighs', quantity: '' }], []).toAdd[0]?.name).toBe('Chicken thighs');
  });

  it('does not add the same ingredient twice from one meal', () => {
    const plan = planMealItems(
      [
        { name: 'Tomato', quantity: '2' },
        { name: 'tomatoes', quantity: '1 tin' },
      ],
      [],
    );
    expect(plan.toAdd).toHaveLength(1);
    expect(plan.skipped).toEqual(['tomatoes']);
  });
});

describe('cleanIngredients', () => {
  it('keeps well-formed entries and trims them', () => {
    expect(cleanIngredients([{ name: '  Basil ', quantity: ' 1 bunch ' }])).toEqual([
      { name: 'Basil', quantity: '1 bunch' },
    ]);
  });

  it('drops blanks and junk instead of failing', () => {
    expect(cleanIngredients([{ name: '' }, null, 'rice', { name: 'Salt', quantity: 3 }])).toEqual([
      { name: 'Salt', quantity: '' },
    ]);
    expect(cleanIngredients('not a list')).toEqual([]);
  });
});
