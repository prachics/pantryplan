import { formatIngredients, parseIngredients, splitQuantity } from './meals.service';

describe('parseIngredients', () => {
  it('splits lines and commas and pulls out amounts', () => {
    expect(parseIngredients('500 g chicken thighs\n2 onions, garlic\n1 tin coconut milk\n\n')).toEqual([
      { quantity: '500 g', name: 'chicken thighs' },
      { quantity: '2', name: 'onions' },
      { quantity: '', name: 'garlic' },
      { quantity: '1 tin', name: 'coconut milk' },
    ]);
  });

  it('keeps at most 30 ingredients, the same limit the database rules use', () => {
    expect(parseIngredients(Array(40).fill('salt').join('\n'))).toHaveLength(30);
  });

  it('round-trips through formatIngredients', () => {
    const text = '500 g chicken\ngarlic';
    expect(formatIngredients(parseIngredients(text))).toBe(text);
  });
});

describe('splitQuantity', () => {
  it.each([
    ['2 oat milk', '2', 'oat milk'],
    ['1 bag spinach', '1 bag', 'spinach'],
    ['oat milk x2', 'x2', 'oat milk'],
    ['  Bananas  ', '', 'Bananas'],
    ['7up', '', '7up'],
  ])('%s', (text, quantity, name) => {
    expect(splitQuantity(text)).toEqual({ quantity, name });
  });
});
