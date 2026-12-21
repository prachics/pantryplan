import { inject, Injectable } from '@angular/core';
import type { Currency, ExpenseSplit } from '@shared/money';
import { collection, doc, limit, onSnapshot, orderBy, query, type Timestamp } from 'firebase/firestore';
import { FirebaseService } from './firebase';
import type { LedgerEntry } from './models';

/**
 * Reads the ledger and balances live. Every write goes through a Cloud Function: the app never
 * does money maths that counts, it only previews.
 */
@Injectable({ providedIn: 'root' })
export class MoneyService {
  private readonly firebase = inject(FirebaseService);

  watchBalances(householdId: string, next: (cents: Record<string, number>) => void): () => void {
    return onSnapshot(
      doc(this.firebase.db, 'households', householdId, 'balances', 'current'),
      (snap) => next((snap.get('cents') ?? {}) as Record<string, number>),
      () => next({}),
    );
  }

  watchLedger(householdId: string, next: (entries: LedgerEntry[]) => void, fail: (e: unknown) => void): () => void {
    const q = query(collection(this.firebase.db, 'households', householdId, 'ledger'), orderBy('createdAt', 'desc'), limit(60));
    return onSnapshot(
      q,
      (snap) => {
        // An empty first answer from the local cache isn't "no bills": wait for the server.
        if (snap.empty && snap.metadata.fromCache) return;
        next(
          snap.docs.map((d) => {
            const data = d.data();
            const created = data['createdAt'] as Timestamp | null | undefined;
            return { ...(data as Omit<LedgerEntry, 'id' | 'createdAt'>), id: d.id, createdAt: created ? created.toMillis() : null };
          }),
        );
      },
      fail,
    );
  }

  checkout(householdId: string, runId: string, totalCents: number, prices: Record<string, number>) {
    return this.firebase.call<
      { householdId: string; runId: string; totalCents: number; prices: Record<string, number> },
      { entryId: string; owed: Record<string, number>; alreadyDone: boolean }
    >('checkoutRun', { householdId, runId, totalCents, prices });
  }

  /** Rent, bills, takeout. `key` makes a double tap add one expense. */
  addExpense(householdId: string, expense: { title: string; totalCents: number; paidBy: string; split: ExpenseSplit; key: string }) {
    return this.firebase.call<
      { householdId: string; title: string; totalCents: number; paidBy: string; split: ExpenseSplit; key: string },
      { entryId: string; owed: Record<string, number>; alreadyDone: boolean }
    >('addExpense', { householdId, ...expense });
  }

  /** `key` makes a double tap record one payment. Make it once per "Record" press. */
  settle(householdId: string, from: string, to: string, cents: number, key: string) {
    return this.firebase.call<{ householdId: string; from: string; to: string; cents: number; key: string }, { entryId: string }>(
      'recordSettlement',
      { householdId, from, to, cents, key },
    );
  }

  reverse(householdId: string, entryId: string) {
    return this.firebase.call<{ householdId: string; entryId: string }, { entryId: string }>('reverseEntry', { householdId, entryId });
  }

  setCurrency(householdId: string, currency: Currency) {
    return this.firebase.call<{ householdId: string; currency: Currency }, { currency: Currency }>('setCurrency', { householdId, currency });
  }
}

export function newPaymentKey(): string {
  return crypto.randomUUID().replace(/-/g, '').slice(0, 24);
}
