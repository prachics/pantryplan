import { type Category, guessCategory } from '../shared/categories.js';
import { itemKey } from '../shared/names.js';

export interface Ingredient {
  name: string;
  quantity: string;
}

export interface PlannedItem extends Ingredient {
  category: Category;
}

export interface MealItemsPlan {
  toAdd: PlannedItem[];
  skipped: string[];
}

/** Read the ingredients array stored on a meal, dropping anything malformed. */
export function cleanIngredients(raw: unknown): Ingredient[] {
  if (!Array.isArray(raw)) return [];
  const out: Ingredient[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) continue;
    const { name, quantity } = entry as Record<string, unknown>;
    if (typeof name !== 'string' || name.trim() === '') continue;
    out.push({
      name: name.trim().slice(0, 80),
      quantity: typeof quantity === 'string' ? quantity.trim().slice(0, 30) : '',
    });
  }
  return out;
}

/**
 * Decide which of a meal's ingredients to put on the list.
 * Skips anything already on the list and not yet ticked, and repeats inside the meal.
 */
export function planMealItems(ingredients: Ingredient[], uncheckedNames: string[]): MealItemsPlan {
  const seen = new Set(uncheckedNames.map(itemKey));
  const toAdd: PlannedItem[] = [];
  const skipped: string[] = [];
  for (const ingredient of ingredients) {
    const key = itemKey(ingredient.name);
    if (seen.has(key)) {
      skipped.push(ingredient.name);
      continue;
    }
    seen.add(key);
    // "chicken thighs" from a recipe reads better on the list as "Chicken thighs".
    const name = ingredient.name.charAt(0).toUpperCase() + ingredient.name.slice(1);
    toAdd.push({ ...ingredient, name, category: guessCategory(ingredient.name) });
  }
  return { toAdd, skipped };
}
