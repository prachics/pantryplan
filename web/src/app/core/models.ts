import type { Category } from '@shared/categories';
import type { Currency } from '@shared/money';

export interface Household {
  id: string;
  name: string;
  ownerId: string;
  memberIds: string[];
  members: Record<string, { name: string }>;
  inviteCode: string;
  /** Set while someone is on a shop run; the lock is taken by a Cloud Function. */
  activeRun: ActiveRun | null;
  /** Missing on households made before money existed: treat as INR. */
  currency?: Currency;
}

export type FridgeStatus = 'in' | 'used' | 'binned';

export interface FridgeItem {
  id: string;
  name: string;
  quantity: string;
  category: Category;
  shelfDays: number;
  sharers: string[];
  boughtBy: string;
  /** Milliseconds; null for a moment while the server stamps it. */
  boughtAt: number | null;
  status: FridgeStatus;
  statusBy: string | null;
  statusAt: number | null;
}

export interface LedgerLine {
  id: string;
  name: string;
  cents: number;
  shares: Record<string, number>;
  priced: boolean;
}

/** One row of the house money history. Append-only: mistakes get a 'reversal' entry. */
export interface LedgerEntry {
  id: string;
  kind: 'bill' | 'expense' | 'settlement' | 'reversal';
  totalCents: number;
  currency: Currency;
  deltas: Record<string, number>;
  createdBy: string;
  /** Milliseconds; null for a moment while the server stamps it. */
  createdAt: number | null;
  paidBy?: string;
  paidByName?: string;
  /** Expenses only: what it was for, and how it was split. */
  title?: string;
  splitMode?: 'equal' | 'exact';
  owed?: Record<string, number>;
  lines?: LedgerLine[];
  from?: string;
  to?: string;
  reverses?: string;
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
  /** Who's eating in: { uid: 'in' | 'out' }. Missing means nobody has answered. */
  rsvps?: Record<string, Rsvp>;
}

export type Rsvp = 'in' | 'out';

export interface Activity {
  id: string;
  kind: string;
  by: string;
  text: string;
  /** Milliseconds; null for a moment while the server stamps it. */
  at: number | null;
}
