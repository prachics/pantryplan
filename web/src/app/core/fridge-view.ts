import { daysLeft, type Urgency, urgency } from '@shared/fridge';
import { toIsoDate } from './dates';
import type { FridgeItem } from './models';

export interface FridgeRow extends FridgeItem {
  left: number;
  urgency: Urgency;
}

/** Days left for each item still in the fridge, most urgent first. Pure, so it's easy to test. */
export function fridgeRows(items: FridgeItem[], today: string, now = Date.now()): FridgeRow[] {
  return items
    .filter((i) => i.status === 'in')
    .map((i) => {
      const boughtOn = toIsoDate(new Date(i.boughtAt ?? now));
      const left = daysLeft(boughtOn, i.shelfDays, today);
      return { ...i, left, urgency: urgency(left) };
    })
    .sort((a, b) => a.left - b.left || a.name.localeCompare(b.name));
}

/** "Eat today", "1 day left", "3 days past it". */
export function leftLabel(left: number): string {
  if (left < 0) return `${-left} ${left === -1 ? 'day' : 'days'} past it`;
  if (left === 0) return 'Eat today';
  return `${left} ${left === 1 ? 'day' : 'days'} left`;
}

export interface MonthScore {
  used: number;
  binned: number;
}

/** How the house did this month: food used versus food binned. */
export function monthScore(items: FridgeItem[], today: string): MonthScore {
  const month = today.slice(0, 7);
  let used = 0;
  let binned = 0;
  for (const i of items) {
    if (!i.statusAt || toIsoDate(new Date(i.statusAt)).slice(0, 7) !== month) continue;
    if (i.status === 'used') used++;
    if (i.status === 'binned') binned++;
  }
  return { used, binned };
}
