import type { Category } from '@shared/categories';

export interface Household {
  id: string;
  name: string;
  ownerId: string;
  memberIds: string[];
  members: Record<string, { name: string }>;
  inviteCode: string;
  /** Set while someone is on a shop run; the lock is taken by a Cloud Function. */
  activeRun: ActiveRun | null;
}

export interface ActiveRun {
  id: string;
  shopperId: string;
  shopperName: string;
  /** Milliseconds. */
  startedAt: number;
}

export interface GroceryItem {
  id: string;
  name: string;
  quantity: string;
  category: Category;
  checked: boolean;
  checkedBy: string | null;
  addedBy: string;
  addedByName: string;
  mealId?: string;
  /** Who it's for: [] = the whole house, [addedBy] = just them, else those people. See core/sharing.ts. */
  sharers: string[];
  /** Milliseconds; null until the server stamps a brand-new item. */
  createdAt: number | null;
  /** True while this change is only on this device and not yet saved to the server. */
  pending: boolean;
}

export type MealSlot = 'breakfast' | 'lunch' | 'dinner';
export const MEAL_SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner'];

export interface Ingredient {
  name: string;
  quantity: string;
}

export interface Meal {
  id: string;
  date: string;
  slot: MealSlot;
  title: string;
  cookId: string | null;
  ingredients: Ingredient[];
  createdBy: string;
}
