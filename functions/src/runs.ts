import { type Firestore, Timestamp } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { requireMember } from './households.js';
import { logActivity } from './lib/activity.js';
import type { Caller } from './lib/caller.js';

/** A run nobody finished in this long is treated as abandoned, so someone else can start one. */
export const STALE_RUN_MS = 6 * 60 * 60 * 1000;

/** What the household doc shows while someone is at the shop. Everyone in the house can read it. */
export interface ActiveRun {
  id: string;
  shopperId: string;
  shopperName: string;
  startedAt: Timestamp;
}

export type RunStatus = 'shopping' | 'cancelled' | 'done';

function householdIdFrom(data: unknown): unknown {
  return (data as { householdId?: unknown } | null)?.householdId;
}

/**
 * Start a shop run. Only one run per household at a time: the household's activeRun field is
 * the lock, and it's taken inside a transaction, so two roommates pressing "I'm at the shop" in
 * the same second can't both win. Pressing it again on your own run just returns that run.
 */
export async function startRun(
  db: Firestore,
  caller: Caller,
  data: unknown,
  now: () => number = Date.now,
): Promise<{ runId: string; resumed: boolean }> {
  const householdId = householdIdFrom(data);
  await requireMember(db, caller.uid, householdId);
  const householdRef = db.collection('households').doc(householdId as string);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(householdRef);
    if (!(snap.get('memberIds') as string[] | undefined)?.includes(caller.uid)) {
      throw new HttpsError('permission-denied', "You're not in that household.");
    }
    const active = snap.get('activeRun') as ActiveRun | null | undefined;
    if (active) {
      if (active.shopperId === caller.uid) return { runId: active.id, resumed: true };
      const stale = now() - active.startedAt.toMillis() > STALE_RUN_MS;
      if (!stale) {
        throw new HttpsError(
          'failed-precondition',
          `${active.shopperName} is already at the shop. Add what you need to the list and they'll see it.`,
        );
      }
      tx.update(householdRef.collection('runs').doc(active.id), { status: 'cancelled', endedAt: Timestamp.fromMillis(now()) });
    }

    const runRef = householdRef.collection('runs').doc();
    const startedAt = Timestamp.fromMillis(now());
    tx.set(runRef, { shopperId: caller.uid, shopperName: caller.name, status: 'shopping', startedAt, endedAt: null });
    tx.update(householdRef, {
      activeRun: { id: runRef.id, shopperId: caller.uid, shopperName: caller.name, startedAt } satisfies ActiveRun,
    });
    logActivity(tx, householdRef, caller, 'run-started', `${caller.name} is at the shop`);
    return { runId: runRef.id, resumed: false };
  });
}

/**
 * End a run without checking out: "I left without buying". Only the shopper can, except that
 * anyone may clear a run that has gone stale. Ending an already-ended run is a no-op.
 */
export async function cancelRun(
  db: Firestore,
  caller: Caller,
  data: unknown,
  now: () => number = Date.now,
): Promise<{ cancelled: boolean }> {
  const householdId = householdIdFrom(data);
  const runId = (data as { runId?: unknown } | null)?.runId;
  await requireMember(db, caller.uid, householdId);
  if (typeof runId !== 'string' || !runId) throw new HttpsError('invalid-argument', 'Say which shop run to stop.');
  const householdRef = db.collection('households').doc(householdId as string);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(householdRef);
    const active = snap.get('activeRun') as ActiveRun | null | undefined;
    if (!active || active.id !== runId) return { cancelled: false };
    const stale = now() - active.startedAt.toMillis() > STALE_RUN_MS;
    if (active.shopperId !== caller.uid && !stale) {
      throw new HttpsError('permission-denied', `Only ${active.shopperName} can stop their shop run.`);
    }
    tx.update(householdRef.collection('runs').doc(runId), { status: 'cancelled', endedAt: Timestamp.fromMillis(now()) });
    tx.update(householdRef, { activeRun: null });
    logActivity(tx, householdRef, caller, 'run-stopped', `${caller.name} left the shop without splitting a bill`);
    return { cancelled: true };
  });
}
