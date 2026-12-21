import type { Category } from './categories.js';
import { itemKey } from './names.js';

/**
 * Rough shelf life in days once bought, by shelf. Household things never go in the fridge.
 * Deliberately simple: a reminder, not a food-safety label.
 */
export const SHELF_DAYS: Record<Exclude<Category, 'household'>, number> = {
  meat: 3,
  bakery: 4,
  produce: 5,
  dairy: 7,
  other: 14,
  frozen: 90,
  pantry: 180,
};

export function shelfDaysFor(category: Category): number | null {
  return category === 'household' ? null : SHELF_DAYS[category];
}

/** Whole days between two "YYYY-MM-DD" local dates (b minus a). */
export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  const utcA = Date.UTC(ay ?? 0, (am ?? 1) - 1, ad ?? 1);
  const utcB = Date.UTC(by ?? 0, (bm ?? 1) - 1, bd ?? 1);
  return Math.round((utcB - utcA) / 86_400_000);
}

/** Days left before it's likely off: 0 = eat today, negative = past it. */
export function daysLeft(boughtOn: string, shelfDays: number, today: string): number {
  return shelfDays - daysBetween(boughtOn, today);
}

export type Urgency = 'past' | 'soon' | 'week' | 'fine';

export function urgency(left: number): Urgency {
  if (left < 0) return 'past';
  if (left <= 1) return 'soon';
  if (left <= 6) return 'week';
  return 'fine';
}

export interface FridgeThing {
  id: string;
  name: string;
  left: number;
}

export interface PastMeal {
  title: string;
  ingredients: { name: string }[];
}

export interface UseItUp {
  title: string;
  /** Fridge items this meal would use, most urgent first. */
  uses: FridgeThing[];
  score: number;
}

/**
 * Suggest meals the house has cooked before that use up what's about to go off.
 * Each urgent item scores more the sooner it expires, other fridge items a little; meals are ranked by score,
 * and the same title only appears once.
 */
export function useItUp(fridge: FridgeThing[], pastMeals: PastMeal[], limit = 3): UseItUp[] {
  // A meal qualifies by using something that goes off within 3 days, and then lists
  // everything else from the fridge it would use too.
  const isUrgent = (f: FridgeThing) => f.left >= 0 && f.left <= 3;
  if (!fridge.some(isUrgent)) return [];
  const byKey = new Map(fridge.filter((f) => f.left >= 0).map((f) => [itemKey(f.name), f]));
  const seen = new Set<string>();
  const out: UseItUp[] = [];
  for (const meal of pastMeals) {
    const title = meal.title.trim();
    const key = title.toLowerCase();
    if (!title || seen.has(key)) continue;
    seen.add(key);
    const uses = [...new Set(meal.ingredients.map((i) => itemKey(i.name)))]
      .map((k) => byKey.get(k))
      .filter((f): f is FridgeThing => Boolean(f))
      .sort((a, b) => a.left - b.left);
    if (!uses.some(isUrgent)) continue;
    const score = uses.reduce((sum, f) => sum + (isUrgent(f) ? 4 - f.left : 0.5), 0);
    out.push({ title, uses, score });
  }
  return out.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, limit);
}
