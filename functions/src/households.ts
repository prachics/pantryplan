import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import type { Caller } from './lib/caller.js';
import { generateInviteCode, normalizeInviteCode } from './lib/invite.js';
import { logActivity } from './lib/activity.js';
import { balanceBlocksLeaving } from './money.js';
import { type Currency, DEFAULT_CURRENCY } from './shared/money.js';

export const MAX_MEMBERS = 12;
const MAX_NAME = 40;

interface HouseholdDoc {
  name: string;
  ownerId: string;
  memberIds: string[];
  members: Record<string, { name: string }>;
  inviteCode: string;
  activeRun?: { id: string; shopperId: string } | null;
  currency?: Currency;
}

export async function createHousehold(
  db: Firestore,
  caller: Caller,
  data: unknown,
  random: () => number = Math.random,
): Promise<{ householdId: string; inviteCode: string }> {
  const raw = (data as { name?: unknown } | null)?.name;
  const name = typeof raw === 'string' ? raw.trim() : '';
  if (!name || name.length > MAX_NAME) {
    throw new HttpsError('invalid-argument', `Give your household a name of 1 to ${MAX_NAME} characters, like "Flat 4B".`);
  }

  const householdRef = db.collection('households').doc();
  const inviteCode = await db.runTransaction(async (tx) => {
    // A clash is very unlikely (31^6 codes), but check rather than hope.
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateInviteCode(random);
      const codeRef = db.collection('inviteCodes').doc(code);
      const existing = await tx.get(codeRef);
      if (existing.exists) continue;
      tx.set(codeRef, { householdId: householdRef.id, createdAt: FieldValue.serverTimestamp() });
      tx.set(householdRef, {
        name,
        ownerId: caller.uid,
        memberIds: [caller.uid],
        members: { [caller.uid]: { name: caller.name } },
        inviteCode: code,
        currency: DEFAULT_CURRENCY,
        activeRun: null,
        createdAt: FieldValue.serverTimestamp(),
      });
      return code;
    }
    throw new HttpsError('aborted', 'Could not make an invite code. Please try again.');
  });

  return { householdId: householdRef.id, inviteCode };
}

export async function joinHousehold(
  db: Firestore,
  caller: Caller,
  data: unknown,
): Promise<{ householdId: string; name: string }> {
  const code = normalizeInviteCode((data as { code?: unknown } | null)?.code);
  if (!code) {
    throw new HttpsError('invalid-argument', 'Invite codes are 6 letters and numbers, like "K7QM3P".');
  }

  return db.runTransaction(async (tx) => {
    const codeSnap = await tx.get(db.collection('inviteCodes').doc(code));
    const householdId = codeSnap.get('householdId') as string | undefined;
    if (!codeSnap.exists || !householdId) {
      throw new HttpsError('not-found', "That invite code doesn't match a household. Check it with your roommate.");
    }
    const householdRef = db.collection('households').doc(householdId);
    const snap = await tx.get(householdRef);
    const household = snap.data() as HouseholdDoc | undefined;
    if (!household) {
      throw new HttpsError('not-found', "That invite code doesn't match a household. Check it with your roommate.");
    }
    if (household.memberIds.includes(caller.uid)) {
      return { householdId, name: household.name };
    }
    if (household.memberIds.length >= MAX_MEMBERS) {
      throw new HttpsError('failed-precondition', `This household is full (${MAX_MEMBERS} people). Ask someone to leave first.`);
    }
    tx.update(householdRef, {
      memberIds: FieldValue.arrayUnion(caller.uid),
      [`members.${caller.uid}`]: { name: caller.name },
    });
    logActivity(tx, householdRef, caller, 'joined', `${caller.name} moved in`);
    return { householdId, name: household.name };
  });
}

export async function leaveHousehold(
  db: Firestore,
  caller: Caller,
  data: unknown,
): Promise<{ deleted: boolean }> {
  const householdId = (data as { householdId?: unknown } | null)?.householdId;
  if (typeof householdId !== 'string' || !householdId) {
    throw new HttpsError('invalid-argument', 'Say which household to leave.');
  }
  const householdRef = db.collection('households').doc(householdId);

  const lastOneOut = await db.runTransaction(async (tx) => {
    const snap = await tx.get(householdRef);
    const household = snap.data() as HouseholdDoc | undefined;
    if (!household || !household.memberIds.includes(caller.uid)) {
      throw new HttpsError('not-found', "You're not in that household.");
    }
    const balances = (await tx.get(householdRef.collection('balances').doc('current'))).get('cents') as
      | Record<string, number>
      | undefined;
    const blocked = balanceBlocksLeaving(balances?.[caller.uid] ?? 0, household.currency ?? DEFAULT_CURRENCY);
    if (blocked) throw new HttpsError('failed-precondition', blocked);
    const remaining = household.memberIds.filter((id) => id !== caller.uid);
    if (remaining.length === 0) return household;
    tx.update(householdRef, {
      memberIds: FieldValue.arrayRemove(caller.uid),
      [`members.${caller.uid}`]: FieldValue.delete(),
      // Hand the household to whoever joined next, so it always has an owner.
      ...(household.ownerId === caller.uid ? { ownerId: remaining[0] } : {}),
      // If they were mid-shop, free the lock so someone else can go.
      ...(household.activeRun?.shopperId === caller.uid ? { activeRun: null } : {}),
    });
    logActivity(tx, householdRef, caller, 'left', `${caller.name} moved out`);
    return null;
  });

  if (lastOneOut) {
    // recursiveDelete also removes the items and meals subcollections.
    await db.recursiveDelete(householdRef);
    await db.collection('inviteCodes').doc(lastOneOut.inviteCode).delete();
    return { deleted: true };
  }
  return { deleted: false };
}

/** Throws unless the caller is in the household. Returns the household. */
export async function requireMember(db: Firestore, uid: string, householdId: unknown): Promise<HouseholdDoc> {
  if (typeof householdId !== 'string' || !householdId) {
    throw new HttpsError('invalid-argument', 'Say which household this is for.');
  }
  const snap = await db.collection('households').doc(householdId).get();
  const household = snap.data() as HouseholdDoc | undefined;
  if (!household || !household.memberIds.includes(uid)) {
    throw new HttpsError('permission-denied', "You're not in that household.");
  }
  return household;
}
