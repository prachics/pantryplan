import { FieldValue } from 'firebase-admin/firestore';
import { createHousehold, joinHousehold } from './households.js';
import { checkoutRun, recordSettlement } from './money.js';
import { startRun } from './runs.js';
import { asha, ben, clearFirestore, emulatorDb } from './test/emulator.js';

const db = emulatorDb();

beforeEach(clearFirestore);

it('the live feed records what happened, in plain words', async () => {
  const { householdId: hid, inviteCode } = await createHousehold(db, asha, { name: 'Flat 4B' });
  await joinHousehold(db, ben, { code: inviteCode });
  await db.doc(`households/${hid}/items/milk`).set({
    name: 'Milk', quantity: '', category: 'dairy', checked: true, checkedBy: 'ben', addedBy: 'asha',
    addedByName: 'Asha', sharers: [], createdAt: FieldValue.serverTimestamp(),
  });
  const { runId } = await startRun(db, ben, { householdId: hid });
  await checkoutRun(db, ben, { householdId: hid, runId, totalCents: 24_000 });
  await recordSettlement(db, asha, { householdId: hid, from: 'asha', to: 'ben', cents: 12_000, key: 'feedkey123' });

  const feed = await db.collection(`households/${hid}/activity`).orderBy('at').get();
  expect(feed.docs.map((d) => d.get('text'))).toEqual([
    'Ben moved in',
    'Ben is at the shop',
    'Ben bought 1 thing for ₹240',
    'Asha paid Ben ₹120',
  ]);
});
