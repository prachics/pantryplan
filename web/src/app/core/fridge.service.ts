import { inject, Injectable } from '@angular/core';
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, type Timestamp, updateDoc } from 'firebase/firestore';
import { FirebaseService } from './firebase';
import type { FridgeItem, FridgeStatus } from './models';

/** The shared fridge. Checkout fills it (a Cloud Function); people mark food used or binned. */
@Injectable({ providedIn: 'root' })
export class FridgeService {
  private readonly firebase = inject(FirebaseService);

  private fridge(householdId: string) {
    return collection(this.firebase.db, 'households', householdId, 'fridge');
  }

  watch(householdId: string, next: (items: FridgeItem[]) => void, fail: (e: unknown) => void): () => void {
    return onSnapshot(
      this.fridge(householdId),
      (snap) =>
        next(
          snap.docs.map((d) => {
            const data = d.data();
            const ms = (t: unknown) => (t ? (t as Timestamp).toMillis() : null);
            return {
              ...(data as Omit<FridgeItem, 'id' | 'boughtAt' | 'statusAt'>),
              id: d.id,
              sharers: (data['sharers'] ?? []) as string[],
              boughtAt: ms(data['boughtAt']),
              statusAt: ms(data['statusAt']),
            } satisfies FridgeItem;
          }),
        ),
      fail,
    );
  }

  setStatus(householdId: string, uid: string, item: FridgeItem, status: FridgeStatus): Promise<void> {
    const ref = doc(this.fridge(householdId), item.id);
    return status === 'in'
      ? updateDoc(ref, { status, statusBy: null, statusAt: null })
      : updateDoc(ref, { status, statusBy: uid, statusAt: serverTimestamp() });
  }

  remove(householdId: string, item: FridgeItem): Promise<void> {
    return deleteDoc(doc(this.fridge(householdId), item.id));
  }
}
