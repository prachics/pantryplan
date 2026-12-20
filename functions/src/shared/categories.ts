// Shared by the Cloud Functions and the Angular app (imported as @shared/categories).
// Keep this file free of Node and browser imports.

export const CATEGORIES = [
  'produce',
  'dairy',
  'meat',
  'bakery',
  'pantry',
  'frozen',
  'household',
  'other',
] as const;

export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  produce: 'Fruit & veg',
  dairy: 'Dairy & eggs',
  meat: 'Meat & fish',
  bakery: 'Bakery',
  pantry: 'Pantry',
  frozen: 'Frozen',
  household: 'Household',
  other: 'Other',
};

const KEYWORDS: Record<Exclude<Category, 'other'>, string[]> = {
  produce: [
    'apple', 'banana', 'tomato', 'onion', 'garlic', 'potato', 'carrot', 'lettuce', 'spinach',
    'lemon', 'lime', 'avocado', 'pepper', 'cucumber', 'ginger', 'coriander', 'cilantro',
    'mushroom', 'broccoli', 'berries', 'strawberr', 'grape', 'orange', 'chilli', 'basil',
    'herb', 'cabbage', 'zucchini', 'courgette', 'aubergine', 'eggplant', 'mango', 'fruit',
  ],
  dairy: ['milk', 'cheese', 'butter', 'yogurt', 'yoghurt', 'cream', 'egg', 'paneer', 'curd', 'ghee'],
  meat: ['chicken', 'beef', 'pork', 'lamb', 'mutton', 'fish', 'salmon', 'tuna', 'prawn', 'shrimp', 'bacon', 'sausage', 'mince', 'turkey', 'ham'],
  bakery: ['bread', 'bagel', 'bun', 'croissant', 'tortilla', 'wrap', 'pita', 'naan', 'roti', 'cake', 'muffin'],
  frozen: ['frozen', 'ice cream', 'peas'],
  household: ['soap', 'detergent', 'toilet', 'tissue', 'paper towel', 'sponge', 'bin bag', 'trash bag', 'shampoo', 'toothpaste', 'foil', 'cling'],
  pantry: [
    'rice', 'pasta', 'flour', 'sugar', 'salt', 'oil', 'vinegar', 'sauce', 'spice', 'cumin',
    'turmeric', 'lentil', 'dal', 'bean', 'chickpea', 'oat', 'cereal', 'coffee', 'tea', 'honey',
    'jam', 'noodle', 'stock', 'tin', 'can ', 'canned', 'nut', 'peanut', 'masala', 'ketchup',
  ],
};

// Order matters: "frozen peas" is frozen, "peanut butter" is pantry, "egg noodles" is pantry.
const ORDER: Exclude<Category, 'other'>[] = ['frozen', 'household', 'pantry', 'meat', 'bakery', 'dairy', 'produce'];
// Phrases that would otherwise land on the wrong shelf ("oat" is pantry, "oat milk" is not).
const PHRASES: [string, Category][] = [
  ['peanut butter', 'pantry'],
  ['egg noodle', 'pantry'],
  ['coconut milk', 'pantry'],
  ['tomato paste', 'pantry'],
  ['tomato sauce', 'pantry'],
  ['canned tomato', 'pantry'],
  ['oat milk', 'dairy'],
  ['almond milk', 'dairy'],
  ['soy milk', 'dairy'],
];

/** Guess a shelf for an item name, so the list groups itself. Falls back to "other". */
export function guessCategory(name: string): Category {
  const n = ` ${name.toLowerCase().trim()} `;
  const phrase = PHRASES.find(([k]) => n.includes(k));
  if (phrase) return phrase[1];
  for (const category of ORDER) {
    if (KEYWORDS[category].some((k) => n.includes(k))) return category;
  }
  return 'other';
}

export function isCategory(value: unknown): value is Category {
  return typeof value === 'string' && (CATEGORIES as readonly string[]).includes(value);
}
