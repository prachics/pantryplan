import { inject, Injectable } from '@angular/core';
import { guessCategory, type Category } from '@shared/categories';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { AppUser } from './auth.service';
import { FirebaseService } from './firebase';
import type { GroceryItem } from './models';

export interface ListSnapshot {
  items: GroceryItem[];
  /** True when the data came from the device cache, not the server (offline). */
  fromCache: boolean;
}

@Injectable({ providedIn: 'root' })
export class ListService {
  private readonly firebase = inject(FirebaseService);

  private items(householdId: string) {
    return collection(this.firebase.db, 'households', householdId, 'items');
  }

  /** Live list. Returns the function that stops listening. */
  watch(householdId: string, next: (snap: ListSnapshot) => void, fail: (e: unknown) => void): () => void {
    return onSnapshot(
      this.items(householdId),
      { includeMetadataChanges: true },
      (snap) => {
        next({
          fromCache: snap.metadata.fromCache,
          items: snap.docs.map((d) => {
            const data = d.data();
            const created = data['createdAt'] as Timestamp | null | undefined;
            return {
              id: d.id,
              name: data['name'],
              quantity: data['quantity'] ?? '',
              category: data['category'] ?? 'other',
              checked: Boolean(data['checked']),
              checkedBy: data['checkedBy'] ?? null,
              addedBy: data['addedBy'],
              addedByName: data['addedByName'] ?? '',
              mealId: data['mealId'],
              sharers: Array.isArray(data['sharers']) ? (data['sharers'] as string[]) : [],
              createdAt: created ? created.toMillis() : null,
              pending: d.metadata.hasPendingWrites,
            } satisfies GroceryItem;
          }),
        });
      },
      fail,
    );
  }

  // Writes don't wait for the server: Firestore applies them locally at once (so the UI
  // updates instantly, even offline) and syncs in the background.

  add(householdId: string, user: AppUser, name: string, quantity: string, category?: Category, sharers: string[] = []): void {
    void addDoc(this.items(householdId), {
      name: name.trim(),
      quantity: quantity.trim(),
      category: category ?? guessCategory(name),
      checked: false,
      checkedBy: null,
      addedBy: user.uid,
      addedByName: user.name.slice(0, 60),
      sharers,
      createdAt: serverTimestamp(),
    });
  }

  setChecked(householdId: string, user: AppUser, item: GroceryItem, checked: boolean): Promise<void> {
    return updateDoc(doc(this.items(householdId), item.id), { checked, checkedBy: checked ? user.uid : null });
  }

  update(householdId: string, item: GroceryItem, changes: Partial<Pick<GroceryItem, 'name' | 'quantity' | 'category'>>) {
    return updateDoc(doc(this.items(householdId), item.id), changes);
  }

  /** Only the person who added the item may change who it's for (the rules enforce it). */
  setSharers(householdId: string, item: GroceryItem, sharers: string[]): Promise<void> {
    return updateDoc(doc(this.items(householdId), item.id), { sharers });
  }

  remove(householdId: string, item: GroceryItem): Promise<void> {
    return deleteDoc(doc(this.items(householdId), item.id));
  }

  /** Delete every ticked item in one batch (one round trip, all or nothing). */
  clearChecked(householdId: string, items: GroceryItem[]): Promise<void> {
    const batch = writeBatch(this.firebase.db);
    for (const item of items.filter((i) => i.checked)) batch.delete(doc(this.items(householdId), item.id));
    return batch.commit();
  }
}
