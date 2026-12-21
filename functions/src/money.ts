import { type DocumentReference, FieldValue, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { requireMember } from './households.js';
import { logActivity } from './lib/activity.js';
import type { Caller } from './lib/caller.js';
import type { Category } from './shared/categories.js';
import { shelfDaysFor } from './shared/fridge.js';
import type { ActiveRun } from './runs.js';
import {
  type BillLine,
  billDeltas,
  CURRENCIES,
  type Currency,
  DEFAULT_CURRENCY,
  type ExpenseSplit,
  formatMoney,
  MAX_BILL_CENTS,
  splitBill,
  splitExpense,
} from './shared/money.js';

/**
 * The house money. Two documents per household:
 * - ledger/{entryId}: append-only. A bill (from a checkout), an expense (rent, a bill, takeout),
 *   a settlement ("Ben paid Asha"), or a reversal of an earlier entry. Never edited, so the history can always be trusted.
 * - balances/current: { cents: { uid: n } }, a cache of the ledger. Positive = the house owes
 *   you. Every write to the ledger updates it in the same transaction.
 */

type Deltas = Record<string, number>;

function refs(db: Firestore, householdId: string) {
  const household = db.collection('households').doc(householdId);
  return {
    household,
    ledger: household.collection('ledger'),
    balances: household.collection('balances').doc('current'),
    items: household.collection('items'),
    runs: household.collection('runs'),
  };
}

function currencyOf(data: FirebaseFirestore.DocumentData | undefined): Currency {
  const c = data?.['currency'];
  return (CURRENCIES as readonly string[]).includes(c) ? (c as Currency) : DEFAULT_CURRENCY;
}

/** Apply deltas to the cached balances. Reads must already be done (Firestore transactions). */
function applyDeltas(tx: Transaction, balancesRef: DocumentReference, current: Deltas, deltas: Deltas): Deltas {
  const next = { ...current };
  for (const [uid, cents] of Object.entries(deltas)) next[uid] = (next[uid] ?? 0) + cents;
  tx.set(balancesRef, { cents: next, updatedAt: FieldValue.serverTimestamp() });
  return next;
}

/** A small number from the run id, so leftover cents land on different people each shop. */
function seedFrom(id: string): number {
  let n = 0;
  for (const ch of id) n = (n * 31 + ch.charCodeAt(0)) % 9973;
  return n;
}

function wholeCents(value: unknown, what: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > MAX_BILL_CENTS) {
    throw new HttpsError('invalid-argument', `${what} must be an amount in cents, like 124050 for ₹1,240.50.`);
  }
  return value;
}

/**
 * The shopper types what they paid; this splits it between the people each ticked item is
 * for, records one ledger entry, updates balances, removes the bought items and ends the run.
 * Safe to call twice: the ledger entry's id is the run id, so a retry returns the first result.
 */
export async function checkoutRun(
  db: Firestore,
  caller: Caller,
  data: unknown,
): Promise<{ entryId: string; owed: Record<string, number>; alreadyDone: boolean }> {
  const input = (data ?? {}) as { householdId?: unknown; runId?: unknown; totalCents?: unknown; prices?: unknown };
  await requireMember(db, caller.uid, input.householdId);
  if (typeof input.runId !== 'string' || !input.runId) throw new HttpsError('invalid-argument', 'Say which shop run this is.');
  const totalCents = wholeCents(input.totalCents, 'The total');
  if (totalCents === 0) throw new HttpsError('invalid-argument', 'The total must be more than zero.');
  const prices = (input.prices ?? {}) as Record<string, unknown>;
  if (typeof prices !== 'object' || Array.isArray(prices)) throw new HttpsError('invalid-argument', 'Prices must be a map of item id to cents.');

  const r = refs(db, input.householdId as string);
  const runId = input.runId;
  const entryRef = r.ledger.doc(runId);

  return db.runTransaction(async (tx) => {
    const [householdSnap, runSnap, entrySnap, balancesSnap, ticked] = await Promise.all([
      tx.get(r.household),
      tx.get(r.runs.doc(runId)),
      tx.get(entryRef),
      tx.get(r.balances),
      tx.get(r.items.where('checked', '==', true)),
    ]);
    if (entrySnap.exists) {
      return { entryId: runId, owed: (entrySnap.get('owed') ?? {}) as Record<string, number>, alreadyDone: true };
    }
    const household = householdSnap.data();
    const memberIds = (household?.['memberIds'] ?? []) as string[];
    const active = household?.['activeRun'] as ActiveRun | null | undefined;
    if (!runSnap.exists || !active || active.id !== runId) {
      throw new HttpsError('failed-precondition', 'This shop run has already ended. Start a new one to split a bill.');
    }
    if (active.shopperId !== caller.uid) {
      throw new HttpsError('permission-denied', `Only ${active.shopperName}, who did the shop, can split this bill.`);
    }

    const lines: BillLine[] = ticked.docs.map((d) => {
      const sharers = ((d.get('sharers') ?? []) as string[]).filter((uid) => memberIds.includes(uid));
      const price = prices[d.id];
      return {
        id: d.id,
        name: String(d.get('name')),
        payers: sharers.length ? sharers : memberIds,
        ...(price === undefined || price === null ? {} : { priceCents: wholeCents(price, `The price of ${String(d.get('name'))}`) }),
      };
    });
    const unknownPrice = Object.keys(prices).find((id) => !lines.some((l) => l.id === id));
    if (unknownPrice) throw new HttpsError('failed-precondition', 'An item you priced is no longer in the basket. Check the list and try again.');

    let split;
    try {
      split = splitBill(totalCents, lines, seedFrom(runId));
    } catch (e) {
      throw new HttpsError('invalid-argument', (e as Error).message);
    }
    const deltas = billDeltas(caller.uid, totalCents, split.owed);

    tx.create(entryRef, {
      kind: 'bill',
      runId,
      paidBy: caller.uid,
      paidByName: caller.name,
      totalCents,
      currency: currencyOf(household),
      owed: split.owed,
      deltas,
      lines: split.lines.map((l) => ({ id: l.id, name: l.name, cents: l.cents, shares: l.shares, priced: l.priceCents !== undefined })),
      createdBy: caller.uid,
      createdAt: FieldValue.serverTimestamp(),
    });
    applyDeltas(tx, r.balances, (balancesSnap.get('cents') ?? {}) as Deltas, deltas);
    // The basket leaves the list and lands in the fridge, with a rough shelf life.
    for (const d of ticked.docs) {
      tx.delete(d.ref);
      const category = (d.get('category') ?? 'other') as Category;
      const shelfDays = shelfDaysFor(category);
      if (shelfDays === null) continue;
      tx.create(r.household.collection('fridge').doc(d.id), {
        name: String(d.get('name')),
        quantity: String(d.get('quantity') ?? ''),
        category,
        shelfDays,
        sharers: (d.get('sharers') ?? []) as string[],
        boughtBy: caller.uid,
        runId,
        boughtAt: FieldValue.serverTimestamp(),
        status: 'in',
        statusBy: null,
        statusAt: null,
      });
    }
    tx.update(r.runs.doc(runId), { status: 'done', endedAt: FieldValue.serverTimestamp(), totalCents, ledgerId: runId });
    tx.update(r.household, { activeRun: null });
    const things = lines.length === 1 ? '1 thing' : `${lines.length} things`;
    logActivity(tx, r.household, caller, 'checkout', `${caller.name} bought ${things} for ${formatMoney(totalCents, currencyOf(household))}`);
    return { entryId: runId, owed: split.owed, alreadyDone: false };
  });
}

/**
 * Add an expense that isn't a shop run: rent, the electricity bill, takeout. Anyone in the
 * house can add one for whoever paid. `key` comes from the app, so a double tap adds it once.
 */
export async function addExpense(db: Firestore, caller: Caller, data: unknown): Promise<{ entryId: string; owed: Record<string, number>; alreadyDone: boolean }> {
  const input = (data ?? {}) as { householdId?: unknown; title?: unknown; totalCents?: unknown; paidBy?: unknown; split?: unknown; key?: unknown };
  const household = await requireMember(db, caller.uid, input.householdId);
  const title = typeof input.title === 'string' ? input.title.trim().replace(/\s+/g, ' ') : '';
  if (!title) throw new HttpsError('invalid-argument', 'Say what it was for, like "Rent" or "Pizza".');
  if (title.length > 60) throw new HttpsError('invalid-argument', 'Keep the name under 60 characters.');
  const totalCents = wholeCents(input.totalCents, 'The amount');
  if (totalCents === 0) throw new HttpsError('invalid-argument', 'The amount must be more than zero.');
  const paidBy = input.paidBy;
  if (typeof paidBy !== 'string' || !household.memberIds.includes(paidBy)) {
    throw new HttpsError('invalid-argument', 'Pick who paid: someone in the household.');
  }
  const { key } = input;
  if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{8,40}$/.test(key)) throw new HttpsError('invalid-argument', 'Missing expense key. Refresh and try again.');
  const split = input.split as ExpenseSplit | undefined;
  const people =
    split?.mode === 'equal' && Array.isArray(split.members)
      ? split.members
      : split?.mode === 'exact' && split.shares && typeof split.shares === 'object' && !Array.isArray(split.shares)
        ? Object.keys(split.shares)
        : null;
  if (!people) throw new HttpsError('invalid-argument', 'Say how to split it: equally, or exact amounts.');
  if (people.some((uid) => typeof uid !== 'string' || !household.memberIds.includes(uid))) {
    throw new HttpsError('failed-precondition', 'Someone in the split has left the household. Refresh and try again.');
  }

  const r = refs(db, input.householdId as string);
  const entryId = `exp_${key}`;
  return db.runTransaction(async (tx) => {
    const [entrySnap, balancesSnap, householdSnap] = await Promise.all([tx.get(r.ledger.doc(entryId)), tx.get(r.balances), tx.get(r.household)]);
    if (entrySnap.exists) return { entryId, owed: (entrySnap.get('owed') ?? {}) as Record<string, number>, alreadyDone: true };
    const currency = currencyOf(householdSnap.data());
    let owed: Record<string, number>;
    try {
      owed = splitExpense(totalCents, split as ExpenseSplit, seedFrom(key), currency);
    } catch (e) {
      throw new HttpsError('invalid-argument', (e as Error).message);
    }
    const deltas = billDeltas(paidBy, totalCents, owed);
    const members = (householdSnap.get('members') ?? {}) as Record<string, { name: string }>;
    const payerName = members[paidBy]?.name ?? 'Someone';
    tx.create(r.ledger.doc(entryId), {
      kind: 'expense',
      title,
      splitMode: (split as ExpenseSplit).mode,
      paidBy,
      paidByName: payerName,
      totalCents,
      currency,
      owed,
      deltas,
      createdBy: caller.uid,
      createdAt: FieldValue.serverTimestamp(),
    });
    applyDeltas(tx, r.balances, (balancesSnap.get('cents') ?? {}) as Deltas, deltas);
    logActivity(tx, r.household, caller, 'expense', `${payerName} paid ${formatMoney(totalCents, currency)} for ${title}`);
    return { entryId, owed, alreadyDone: false };
  });
}

/**
 * Record a payment between roommates ("Ben paid Asha ₹300"). Either of the two can record it.
 * `key` comes from the app, so pressing the button twice records one payment, not two.
 */
export async function recordSettlement(db: Firestore, caller: Caller, data: unknown): Promise<{ entryId: string; alreadyDone: boolean }> {
  const input = (data ?? {}) as { householdId?: unknown; from?: unknown; to?: unknown; cents?: unknown; key?: unknown };
  const household = await requireMember(db, caller.uid, input.householdId);
  const cents = wholeCents(input.cents, 'The amount');
  if (cents === 0) throw new HttpsError('invalid-argument', 'The amount must be more than zero.');
  const { from, to, key } = input;
  if (typeof from !== 'string' || typeof to !== 'string' || from === to) {
    throw new HttpsError('invalid-argument', 'Say who paid whom: two different people.');
  }
  if (!household.memberIds.includes(from) || !household.memberIds.includes(to)) {
    throw new HttpsError('failed-precondition', 'Both people must be in the household.');
  }
  if (caller.uid !== from && caller.uid !== to) {
    throw new HttpsError('permission-denied', 'Only the person who paid, or the person who got paid, can record it.');
  }
  if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{8,40}$/.test(key)) throw new HttpsError('invalid-argument', 'Missing payment key. Refresh and try again.');

  const r = refs(db, input.householdId as string);
  const entryId = `pay_${key}`;
  return db.runTransaction(async (tx) => {
    const [entrySnap, balancesSnap, householdSnap] = await Promise.all([tx.get(r.ledger.doc(entryId)), tx.get(r.balances), tx.get(r.household)]);
    if (entrySnap.exists) return { entryId, alreadyDone: true };
    const deltas: Deltas = { [from]: cents, [to]: -cents };
    tx.create(r.ledger.doc(entryId), {
      kind: 'settlement',
      from,
      to,
      totalCents: cents,
      currency: currencyOf(householdSnap.data()),
      deltas,
      createdBy: caller.uid,
      createdAt: FieldValue.serverTimestamp(),
    });
    applyDeltas(tx, r.balances, (balancesSnap.get('cents') ?? {}) as Deltas, deltas);
    const members = (householdSnap.get('members') ?? {}) as Record<string, { name: string }>;
    const name = (uid: string) => members[uid]?.name ?? 'Someone';
    logActivity(tx, r.household, caller, 'payment', `${name(from)} paid ${name(to)} ${formatMoney(cents, currencyOf(householdSnap.data()))}`);
    return { entryId, alreadyDone: false };
  });
}

/**
 * Undo a mistake by adding the opposite entry. The original stays in the history.
 * Whoever wrote the entry, or paid the bill, can reverse it, once.
 */
export async function reverseEntry(db: Firestore, caller: Caller, data: unknown): Promise<{ entryId: string; alreadyDone: boolean }> {
  const input = (data ?? {}) as { householdId?: unknown; entryId?: unknown };
  await requireMember(db, caller.uid, input.householdId);
  if (typeof input.entryId !== 'string' || !input.entryId) throw new HttpsError('invalid-argument', 'Say which entry to undo.');
  const r = refs(db, input.householdId as string);
  const originalRef = r.ledger.doc(input.entryId);
  const reversalId = `rev_${input.entryId}`;

  return db.runTransaction(async (tx) => {
    const [original, existing, balancesSnap] = await Promise.all([tx.get(originalRef), tx.get(r.ledger.doc(reversalId)), tx.get(r.balances)]);
    if (existing.exists) return { entryId: reversalId, alreadyDone: true };
    if (!original.exists) throw new HttpsError('not-found', 'That entry is gone. Refresh the page.');
    if (original.get('kind') === 'reversal') throw new HttpsError('failed-precondition', "An undo can't be undone. Add the expense or payment again instead.");
    const allowed = [original.get('createdBy'), original.get('paidBy'), original.get('from'), original.get('to')];
    if (!allowed.includes(caller.uid)) {
      throw new HttpsError('permission-denied', 'Only the person who recorded this, or who paid, can undo it.');
    }
    const deltas: Deltas = {};
    for (const [uid, cents] of Object.entries((original.get('deltas') ?? {}) as Deltas)) deltas[uid] = -cents;
    tx.create(r.ledger.doc(reversalId), {
      kind: 'reversal',
      reverses: input.entryId,
      totalCents: original.get('totalCents'),
      currency: original.get('currency') ?? DEFAULT_CURRENCY,
      deltas,
      createdBy: caller.uid,
      createdAt: FieldValue.serverTimestamp(),
    });
    applyDeltas(tx, r.balances, (balancesSnap.get('cents') ?? {}) as Deltas, deltas);
    const kind = original.get('kind');
    const what = kind === 'bill' ? 'a shop bill' : kind === 'expense' ? `"${String(original.get('title'))}"` : 'a payment';
    logActivity(tx, r.household, caller, 'undo', `${caller.name} undid ${what} of ${formatMoney(Number(original.get('totalCents') ?? 0), (original.get('currency') ?? DEFAULT_CURRENCY) as Currency)}`);
    return { entryId: reversalId, alreadyDone: false };
  });
}

/** Change the house currency. Only while nobody owes anything, so old amounts never change meaning. */
export async function setCurrency(db: Firestore, caller: Caller, data: unknown): Promise<{ currency: Currency }> {
  const input = (data ?? {}) as { householdId?: unknown; currency?: unknown };
  await requireMember(db, caller.uid, input.householdId);
  if (!(CURRENCIES as readonly unknown[]).includes(input.currency)) {
    throw new HttpsError('invalid-argument', `Pick one of ${CURRENCIES.join(', ')}.`);
  }
  const r = refs(db, input.householdId as string);
  return db.runTransaction(async (tx) => {
    const balances = (await tx.get(r.balances)).get('cents') as Deltas | undefined;
    if (balances && Object.values(balances).some((c) => c !== 0)) {
      throw new HttpsError('failed-precondition', 'Settle up first: the currency can only change when nobody owes anything.');
    }
    tx.update(r.household, { currency: input.currency });
    return { currency: input.currency as Currency };
  });
}

/** Used by leaveHousehold: you can't walk out owing (or being owed) money. */
export function balanceBlocksLeaving(cents: number, currency: Currency): string | null {
  if (cents === 0) return null;
  return cents < 0
    ? `Settle up first: you owe the house ${formatMoney(-cents, currency)}.`
    : `Settle up first: the house owes you ${formatMoney(cents, currency)}.`;
}
