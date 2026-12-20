import { inject, Injectable } from '@angular/core';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { addDays } from './dates';
import { FirebaseService } from './firebase';
import type { Ingredient, Meal, MealSlot, Rsvp } from './models';

export interface MealInput {
  date: string;
  slot: MealSlot;
  title: string;
  cookId: string | null;
  ingredients: Ingredient[];
}

@Injectable({ providedIn: 'root' })
export class MealsService {
  private readonly firebase = inject(FirebaseService);

  private meals(householdId: string) {
    return collection(this.firebase.db, 'households', householdId, 'meals');
  }

  /** Live meals for the 7 days starting at monday. Returns the function that stops listening. */
  watchWeek(householdId: string, monday: string, next: (meals: Meal[]) => void, fail: (e: unknown) => void) {
    const q = query(
      this.meals(householdId),
      where('date', '>=', monday),
      where('date', '<=', addDays(monday, 6)),
      orderBy('date'),
    );
    return onSnapshot(
      q,
      (snap) => next(snap.docs.map((d) => ({ id: d.id, cookId: null, ...d.data() }) as Meal)),
      fail,
    );
  }

  /** Meals the house has planned, newest first: the memory "use it up" draws on. */
  async recent(householdId: string, since: string): Promise<Meal[]> {
    const q = query(this.meals(householdId), where('date', '>=', since), orderBy('date', 'desc'), limit(120));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, cookId: null, ...d.data() }) as Meal);
  }

  add(householdId: string, uid: string, meal: MealInput): void {
    void addDoc(this.meals(householdId), { ...meal, createdBy: uid, createdAt: serverTimestamp() });
  }

  update(householdId: string, mealId: string, meal: MealInput): Promise<void> {
    return updateDoc(doc(this.meals(householdId), mealId), { ...meal });
  }

  /** Answer "eating in?" for yourself. The rules only let you change your own answer. */
  rsvp(householdId: string, mealId: string, uid: string, answer: Rsvp): Promise<void> {
    return updateDoc(doc(this.meals(householdId), mealId), { [`rsvps.${uid}`]: answer });
  }

  remove(householdId: string, mealId: string): Promise<void> {
    return deleteDoc(doc(this.meals(householdId), mealId));
  }

  addToList(householdId: string, mealId: string) {
    return this.firebase.call<{ householdId: string; mealId: string }, { added: number; skipped: string[] }>(
      'addMealToList',
      { householdId, mealId },
    );
  }
}

/** "2 onions, 500 g chicken" style text <-> ingredient list, one per line or comma. */
export function parseIngredients(text: string): Ingredient[] {
  return text
    .split(/[\n,]/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 30)
    .map(splitQuantity);
}

const QTY = /^(\d+(?:[.,/]\d+)?\s*(?:g|kg|ml|l|tbsp|tsp|cups?|tins?|cans?|packs?|bunch(?:es)?|cloves?|bags?|x)?)\s+(.+)$/i;
const TRAILING_QTY = /^(.+?)\s+(x\s?\d+|\d+\s?x)$/i;

/** "500 g chicken" -> { quantity: "500 g", name: "chicken" }; "oat milk x2" -> { "x2", "oat milk" }. */
export function splitQuantity(text: string): Ingredient {
  const line = text.trim().replace(/\s+/g, ' ');
  const lead = line.match(QTY);
  if (lead) return { quantity: lead[1].trim(), name: lead[2].trim() };
  const trail = line.match(TRAILING_QTY);
  if (trail) return { quantity: trail[2].replace(/\s/g, ''), name: trail[1].trim() };
  return { quantity: '', name: line };
}

export function formatIngredients(ingredients: Ingredient[]): string {
  return ingredients.map((i) => (i.quantity ? `${i.quantity} ${i.name}` : i.name)).join('\n');
}
