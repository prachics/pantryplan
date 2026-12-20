import { guessCategory, isCategory } from './categories.js';
import { itemKey } from './names.js';

describe('guessCategory', () => {
  it.each([
    ['Bananas', 'produce'],
    ['Whole milk', 'dairy'],
    ['Eggs', 'dairy'],
    ['Chicken breast', 'meat'],
    ['Sourdough bread', 'bakery'],
    ['Basmati rice', 'pantry'],
    ['Frozen peas', 'frozen'],
    ['Peanut butter', 'pantry'],
    ['Coconut milk', 'pantry'],
    ['Oat milk', 'dairy'],
    ['Porridge oats', 'pantry'],
    ['Dish soap', 'household'],
    ['Birthday candles', 'other'],
  ])('%s -> %s', (name, category) => {
    expect(guessCategory(name)).toBe(category);
  });
});

describe('isCategory', () => {
  it('only accepts known categories', () => {
    expect(isCategory('dairy')).toBe(true);
    expect(isCategory('snacks')).toBe(false);
    expect(isCategory(3)).toBe(false);
  });
});

describe('itemKey', () => {
  it.each([
    ['  Red   Onions ', 'red onion'],
    ['Tomatoes', 'tomato'],
    ['Berries', 'berry'],
    ['Peaches', 'peach'],
    ['Glass', 'glass'],
  ])('%s -> %s', (name, key) => {
    expect(itemKey(name)).toBe(key);
  });

  it('gives the singular and plural of a name the same key', () => {
    expect(itemKey('Peas')).toBe(itemKey('pea'));
    expect(itemKey('Eggs')).toBe(itemKey('egg'));
    expect(itemKey('Hummus')).toBe(itemKey('hummus'));
  });
});
