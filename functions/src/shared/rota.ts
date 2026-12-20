import { daysBetween } from './fridge.js';

export interface CookedMeal {
  date: string;
  cookId: string | null;
}

export interface TurnInfo {
  uid: string;
  /** Dinners cooked in the window. */
  count: number;
  /** "YYYY-MM-DD" of their last cook in the window, or null. */
  last: string | null;
}

/**
 * Whose turn is it to cook? Among the candidates (people eating in, or everyone), the one who
 * cooked fewest meals in the last `windowDays`; a tie goes to whoever cooked longest ago (never
 * beats any date), then to the order given, so the answer is stable.
 */
export function cookRota(candidates: string[], history: CookedMeal[], today: string, windowDays = 28): TurnInfo[] {
  const stats = new Map<string, TurnInfo>(candidates.map((uid) => [uid, { uid, count: 0, last: null }]));
  for (const meal of history) {
    if (!meal.cookId || meal.date >= today) continue;
    const age = daysBetween(meal.date, today);
    if (age > windowDays) continue;
    const s = stats.get(meal.cookId);
    if (!s) continue;
    s.count += 1;
    if (!s.last || meal.date > s.last) s.last = meal.date;
  }
  const order = new Map(candidates.map((uid, i) => [uid, i]));
  return [...stats.values()].sort(
    (a, b) =>
      a.count - b.count ||
      (a.last ?? '').localeCompare(b.last ?? '') ||
      (order.get(a.uid) ?? 0) - (order.get(b.uid) ?? 0),
  );
}
