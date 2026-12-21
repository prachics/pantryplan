import { FieldValue } from 'firebase-admin/firestore';
import { createHousehold, joinHousehold, leaveHousehold } from './households.js';
import { checkoutRun, recordSettlement, reverseEntry, setCurrency } from './money.js';
import { startRun } from './runs.js';
import { asha, ben, chen, clearFirestore, emulatorDb } from './test/emulator.js';

const db = emulatorDb();

beforeEach(clearFirestore);

async function flat(): Promise<string> {
  const { householdId, inviteCode } = await createHousehold(db, asha, { name: 'Flat 4B' });
  await joinHousehold(db, ben, { code: inviteCode });
  await joinHousehold(db, chen, { code: inviteCode });
  return householdId;
}

async function item(hid: string, id: string, name: string, opts: { checked?: boolean; sharers?: string[]; by?: string } = {}) {
  await db.doc(`households/${hid}/items/${id}`).set({
    name, quantity: '', category: 'other', checked: opts.checked ?? true, checkedBy: opts.checked === false ? null : 'ben',
    addedBy: opts.by ?? 'asha', addedByName: 'Asha', sharers: opts.sharers ?? [], createdAt: FieldValue.serverTimestamp(),
  });
}

const balances = async (hid: string) => (await db.doc(`households/${hid}/balances/current`).get()).get('cents') as Record<string, number>;
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

describe('checkoutRun', () => {
  it('splits the bill, records it, updates balances, clears the basket and ends the run', async () => {
    const hid = await flat();
    await item(hid, 'milk', 'Milk');
    await item(hid, 'rice', 'Rice');
    await item(hid, 'bread', 'Bread', { checked: false });
    const { runId } = await startRun(db, ben, { householdId: hid });

    const result = await checkoutRun(db, ben, { householdId: hid, runId, totalCents: 90_000 });
    expect(result.owed).toEqual({ asha: 30_000, ben: 30_000, chen: 30_000 });

    const entry = (await db.doc(`households/${hid}/ledger/${runId}`).get()).data();
    expect(entry).toMatchObject({ kind: 'bill', paidBy: 'ben', totalCents: 90_000, currency: 'INR' });
    expect(await balances(hid)).toEqual({ asha: -30_000, ben: 60_000, chen: -30_000 });

    const left = await db.collection(`households/${hid}/items`).get();
    expect(left.docs.map((d) => d.id)).toEqual(['bread']);
    expect((await db.doc(`households/${hid}`).get()).get('activeRun')).toBeNull();
    expect((await db.doc(`households/${hid}/runs/${runId}`).get()).get('status')).toBe('done');
  });

  it('bought food lands in the fridge with a shelf life; household things do not', async () => {
    const hid = await flat();
    await item(hid, 'milk', 'Milk');
    await db.doc(`households/${hid}/items/milk`).update({ category: 'dairy' });
    await item(hid, 'soap', 'Dish soap');
    await db.doc(`households/${hid}/items/soap`).update({ category: 'household' });
    const { runId } = await startRun(db, ben, { householdId: hid });
    await checkoutRun(db, ben, { householdId: hid, runId, totalCents: 500 });

    const fridge = await db.collection(`households/${hid}/fridge`).get();
    expect(fridge.docs.map((d) => d.id)).toEqual(['milk']);
    expect(fridge.docs[0]?.data()).toMatchObject({ name: 'Milk', shelfDays: 7, status: 'in', boughtBy: 'ben', runId });
  });

  it('personal and shared items are paid only by their people', async () => {
    const hid = await flat();
    await item(hid, 'protein', 'Protein bars', { sharers: ['asha'] });
    await item(hid, 'beer', 'Beer', { sharers: ['ben', 'chen'] });
    await item(hid, 'milk', 'Milk');
    const { runId } = await startRun(db, ben, { householdId: hid });
    const { owed } = await checkoutRun(db, ben, { householdId: hid, runId, totalCents: 1_000_00, prices: { protein: 40_000 } });
    // ₹400 protein for Asha; ₹600 left over two lines: ₹300 beer (Ben, Chen) and ₹300 milk (all three).
    expect(owed).toEqual({ asha: 50_000, ben: 25_000, chen: 25_000 });
    expect(sum(await balances(hid))).toBe(0);
  });

  // Two transactions race on one run; the loser retries with backoff, which can pass 5s on CI.
  it('pressing checkout twice charges once', async () => {
    const hid = await flat();
    await item(hid, 'milk', 'Milk');
    const { runId } = await startRun(db, ben, { householdId: hid });
    const both = await Promise.allSettled([
      checkoutRun(db, ben, { householdId: hid, runId, totalCents: 300 }),
      checkoutRun(db, ben, { householdId: hid, runId, totalCents: 300 }),
    ]);
    expect(both.every((r) => r.status === 'fulfilled')).toBe(true);
    const again = await checkoutRun(db, ben, { householdId: hid, runId, totalCents: 300 });
    expect(again.alreadyDone).toBe(true);
    expect((await db.collection(`households/${hid}/ledger`).get()).size).toBe(1);
    expect(await balances(hid)).toEqual({ asha: -100, ben: 200, chen: -100 });
  }, 20_000);

  it('only the shopper can check out, and only an open run', async () => {
    const hid = await flat();
    await item(hid, 'milk', 'Milk');
    const { runId } = await startRun(db, ben, { householdId: hid });
    await expect(checkoutRun(db, asha, { householdId: hid, runId, totalCents: 300 })).rejects.toThrow(
      'Only Ben, who did the shop, can split this bill.',
    );
    await expect(checkoutRun(db, ben, { householdId: hid, runId: 'nope', totalCents: 300 })).rejects.toThrow(
      'This shop run has already ended.',
    );
  });

  it('turns bad amounts away with a clear message', async () => {
    const hid = await flat();
    await item(hid, 'milk', 'Milk');
    const { runId } = await startRun(db, ben, { householdId: hid });
    await expect(checkoutRun(db, ben, { householdId: hid, runId, totalCents: 12.5 })).rejects.toThrow('amount in cents');
    await expect(checkoutRun(db, ben, { householdId: hid, runId, totalCents: 0 })).rejects.toThrow('more than zero');
    await expect(checkoutRun(db, ben, { householdId: hid, runId, totalCents: 100, prices: { milk: 500 } })).rejects.toThrow(
      'The item prices add up to more than the total.',
    );
  });

  it('an empty basket cannot be split', async () => {
    const hid = await flat();
    const { runId } = await startRun(db, ben, { householdId: hid });
    await expect(checkoutRun(db, ben, { householdId: hid, runId, totalCents: 100 })).rejects.toThrow('Tick at least one item');
  });
});

describe('settling up', () => {
  async function owing(): Promise<string> {
    const hid = await flat();
    await item(hid, 'milk', 'Milk');
    const { runId } = await startRun(db, ben, { householdId: hid });
    await checkoutRun(db, ben, { householdId: hid, runId, totalCents: 900 });
    return hid; // asha -300, ben +600, chen -300
  }

  it('a payment moves the balances, and the same key counts once', async () => {
    const hid = await owing();
    const pay = { householdId: hid, from: 'asha', to: 'ben', cents: 300, key: 'k1abcdefgh' };
    await recordSettlement(db, asha, pay);
    expect((await recordSettlement(db, asha, pay)).alreadyDone).toBe(true);
    expect(await balances(hid)).toEqual({ asha: 0, ben: 300, chen: -300 });
  });

  it('only the two people involved can record a payment', async () => {
    const hid = await owing();
    await expect(
      recordSettlement(db, chen, { householdId: hid, from: 'asha', to: 'ben', cents: 300, key: 'k2abcdefgh' }),
    ).rejects.toThrow('Only the person who paid, or the person who got paid, can record it.');
  });

  it('you can’t leave owing money, and can once settled', async () => {
    const hid = await owing();
    await expect(leaveHousehold(db, asha, { householdId: hid })).rejects.toThrow('Settle up first: you owe the house ₹3.');
    await recordSettlement(db, asha, { householdId: hid, from: 'asha', to: 'ben', cents: 300, key: 'k3abcdefgh' });
    await expect(leaveHousehold(db, asha, { householdId: hid })).resolves.toEqual({ deleted: false });
  });

  it('the currency only changes when everyone is square', async () => {
    const hid = await owing();
    await expect(setCurrency(db, asha, { householdId: hid, currency: 'USD' })).rejects.toThrow('Settle up first');
    await expect(setCurrency(db, asha, { householdId: hid, currency: 'XYZ' })).rejects.toThrow('Pick one of INR, USD, EUR, GBP.');
  });
});

describe('reverseEntry', () => {
  it('undoes a bill with an opposite entry, keeps the history, and only once', async () => {
    const hid = await flat();
    await item(hid, 'milk', 'Milk');
    const { runId } = await startRun(db, ben, { householdId: hid });
    await checkoutRun(db, ben, { householdId: hid, runId, totalCents: 900 });

    await expect(reverseEntry(db, chen, { householdId: hid, entryId: runId })).rejects.toThrow('Only the person who recorded this');
    await reverseEntry(db, ben, { householdId: hid, entryId: runId });
    expect((await reverseEntry(db, ben, { householdId: hid, entryId: runId })).alreadyDone).toBe(true);
    expect(await balances(hid)).toEqual({ asha: 0, ben: 0, chen: 0 });
    expect((await db.collection(`households/${hid}/ledger`).get()).size).toBe(2);
  });
});

it('replaying the ledger always gives the cached balances', async () => {
  const hid = await flat();
  for (const [i, total] of [1001, 2999, 50].entries()) {
    await item(hid, `x${i}`, `Thing ${i}`, { sharers: i === 1 ? ['asha', 'chen'] : [] });
    const shopper = [ben, asha, chen][i] ?? ben;
    const { runId } = await startRun(db, shopper, { householdId: hid });
    await checkoutRun(db, shopper, { householdId: hid, runId, totalCents: total });
  }
  await recordSettlement(db, asha, { householdId: hid, from: 'asha', to: 'ben', cents: 123, key: 'k4abcdefgh' });

  const replayed: Record<string, number> = {};
  for (const d of (await db.collection(`households/${hid}/ledger`).get()).docs) {
    for (const [uid, c] of Object.entries(d.get('deltas') as Record<string, number>)) replayed[uid] = (replayed[uid] ?? 0) + c;
  }
  expect(replayed).toEqual(await balances(hid));
  expect(sum(replayed)).toBe(0);
});
