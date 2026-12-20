import { CATEGORIES, CATEGORY_LABELS, type Category } from '@shared/categories';
import type { GroceryItem } from './models';

export interface ItemGroup {
  category: Category;
  label: string;
  items: GroceryItem[];
}

/**
 * Unticked items grouped in shop order (fruit & veg first), newest first inside a group.
 * Ticked items are returned separately so they can sit at the bottom.
 */
export function groupItems(items: GroceryItem[]): { groups: ItemGroup[]; done: GroceryItem[] } {
  const byNewest = [...items].sort((a, b) => (b.createdAt ?? Infinity) - (a.createdAt ?? Infinity));
  const groups: ItemGroup[] = [];
  for (const category of CATEGORIES) {
    const inGroup = byNewest.filter((i) => !i.checked && i.category === category);
    if (inGroup.length) groups.push({ category, label: CATEGORY_LABELS[category], items: inGroup });
  }
  return { groups, done: byNewest.filter((i) => i.checked) };
}
