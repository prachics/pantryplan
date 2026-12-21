import { type DocumentReference, FieldValue, type Transaction, type WriteBatch } from 'firebase-admin/firestore';
import type { Caller } from './caller.js';

export type ActivityKind = 'joined' | 'left' | 'run-started' | 'run-stopped' | 'checkout' | 'payment' | 'expense' | 'undo' | 'meal-to-list';

/**
 * Add a line to the house's live feed ("Ben started a shop run"). Written by Cloud Functions in
 * the same transaction or batch as the change itself, so the feed never claims something that
 * didn't happen. Clients can only read it.
 */
export function logActivity(
  writer: Transaction | WriteBatch,
  householdRef: DocumentReference,
  caller: Caller,
  kind: ActivityKind,
  text: string,
): void {
  const ref = householdRef.collection('activity').doc();
  (writer as WriteBatch).set(ref, { kind, by: caller.uid, byName: caller.name, text: text.slice(0, 140), at: FieldValue.serverTimestamp() });
}
