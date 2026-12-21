import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

let env: RulesTestEnvironment;
const H = 'flat4b';

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-pantryplan',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});

afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  // Seed with rules off, the way the Cloud Functions write.
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `households/${H}`), {
      name: 'Flat 4B',
      ownerId: 'asha',
      memberIds: ['asha', 'ben'],
      members: { asha: { name: 'Asha' }, ben: { name: 'Ben' } },
      inviteCode: 'K7QM3P',
    });
    await setDoc(doc(db, 'inviteCodes/K7QM3P'), { householdId: H });
    await setDoc(doc(db, `households/${H}/items/milk`), {
      name: 'Milk', quantity: '2 L', category: 'dairy', checked: false, checkedBy: null,
      addedBy: 'asha', addedByName: 'Asha', createdAt: Timestamp.now(),
    });
    await setDoc(doc(db, `households/${H}/meals/curry`), {
      date: '2026-12-21', slot: 'dinner', title: 'Curry', cookId: null, ingredients: [],
      createdBy: 'asha', createdAt: Timestamp.now(),
    });
  });
});

const as = (uid: string) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();

function newItem(uid: string, extra: Record<string, unknown> = {}) {
  return {
    name: 'Bread', quantity: '', category: 'bakery', checked: false, checkedBy: null,
    addedBy: uid, addedByName: 'Someone', createdAt: serverTimestamp(), ...extra,
  };
}

function newMeal(uid: string, extra: Record<string, unknown> = {}) {
  return {
    date: '2026-12-22', slot: 'lunch', title: 'Pasta', cookId: null,
    ingredients: [{ name: 'Pasta', quantity: '500 g' }], createdBy: uid, createdAt: serverTimestamp(), ...extra,
  };
}

describe('households', () => {
  it('members can read their household; others and signed-out users cannot', async () => {
    await assertSucceeds(getDoc(doc(as('ben'), `households/${H}`)));
    await assertFails(getDoc(doc(as('chen'), `households/${H}`)));
    await assertFails(getDoc(doc(anon(), `households/${H}`)));
  });

  it('a user can list the households they are in', async () => {
    const db = as('ben');
    await assertSucceeds(getDocs(query(collection(db, 'households'), where('memberIds', 'array-contains', 'ben'))));
    await assertFails(getDocs(collection(db, 'households')));
  });

  it('nobody can write a household directly, not even a member adding a friend', async () => {
    await assertFails(updateDoc(doc(as('asha'), `households/${H}`), { memberIds: ['asha', 'ben', 'chen'] }));
    await assertFails(setDoc(doc(as('chen'), 'households/mine'), { name: 'x', memberIds: ['chen'] }));
    await assertFails(deleteDoc(doc(as('asha'), `households/${H}`)));
  });

  it('invite codes are never readable or writable by clients', async () => {
    await assertFails(getDoc(doc(as('asha'), 'inviteCodes/K7QM3P')));
    await assertFails(setDoc(doc(as('chen'), 'inviteCodes/AAAAAA'), { householdId: H }));
  });
});

describe('grocery items', () => {
  it('members can read, add and delete items', async () => {
    const db = as('ben');
    await assertSucceeds(getDocs(collection(db, `households/${H}/items`)));
    await assertSucceeds(addDoc(collection(db, `households/${H}/items`), newItem('ben')));
    await assertSucceeds(deleteDoc(doc(db, `households/${H}/items/milk`)));
  });

  it('outsiders can do nothing with the list', async () => {
    const db = as('chen');
    await assertFails(getDocs(collection(db, `households/${H}/items`)));
    await assertFails(addDoc(collection(db, `households/${H}/items`), newItem('chen')));
    await assertFails(deleteDoc(doc(db, `households/${H}/items/milk`)));
  });

  it('an item must say truthfully who added it, start unticked and use a server time', async () => {
    const items = collection(as('ben'), `households/${H}/items`);
    await assertFails(addDoc(items, newItem('asha')));
    await assertFails(addDoc(items, newItem('ben', { checked: true })));
    await assertFails(addDoc(items, newItem('ben', { createdAt: Timestamp.fromMillis(0) })));
  });

  it('item fields are checked: name length, category, no extra fields', async () => {
    const items = collection(as('ben'), `households/${H}/items`);
    await assertFails(addDoc(items, newItem('ben', { name: '' })));
    await assertFails(addDoc(items, newItem('ben', { name: 'x'.repeat(81) })));
    await assertFails(addDoc(items, newItem('ben', { category: 'snacks' })));
    await assertFails(addDoc(items, newItem('ben', { price: 3 })));
  });

  it('anyone in the house can tick an item, but only in their own name', async () => {
    const milk = doc(as('ben'), `households/${H}/items/milk`);
    await assertSucceeds(updateDoc(milk, { checked: true, checkedBy: 'ben' }));
    await assertFails(updateDoc(milk, { checked: true, checkedBy: 'asha' }));
    await assertSucceeds(updateDoc(milk, { checked: false, checkedBy: null }));
  });

  it('an update cannot change who added the item', async () => {
    await assertFails(updateDoc(doc(as('ben'), `households/${H}/items/milk`), { addedBy: 'ben' }));
  });
});

describe('meals', () => {
  it('members can plan, edit and delete meals', async () => {
    const db = as('ben');
    await assertSucceeds(addDoc(collection(db, `households/${H}/meals`), newMeal('ben')));
    await assertSucceeds(updateDoc(doc(db, `households/${H}/meals/curry`), { title: 'Thai curry', cookId: 'ben' }));
    await assertSucceeds(deleteDoc(doc(db, `households/${H}/meals/curry`)));
  });

  it('outsiders cannot see or plan meals', async () => {
    const db = as('chen');
    await assertFails(getDocs(collection(db, `households/${H}/meals`)));
    await assertFails(addDoc(collection(db, `households/${H}/meals`), newMeal('chen')));
  });

  it('meal fields are checked: date format, slot, title, ingredient count', async () => {
    const meals = collection(as('ben'), `households/${H}/meals`);
    await assertFails(addDoc(meals, newMeal('ben', { date: '21/12/2026' })));
    await assertFails(addDoc(meals, newMeal('ben', { slot: 'brunch' })));
    await assertFails(addDoc(meals, newMeal('ben', { title: '' })));
    await assertFails(addDoc(meals, newMeal('ben', { ingredients: Array(31).fill({ name: 'x', quantity: '' }) })));
    await assertFails(addDoc(meals, newMeal('asha')));
  });

  it('an update cannot change who created the meal', async () => {
    await assertFails(updateDoc(doc(as('ben'), `households/${H}/meals/curry`), { createdBy: 'ben' }));
  });
});

describe('presence', () => {
  const beat = (view = 'list') => ({ view, lastSeen: serverTimestamp() });

  it('members can announce themselves and see each other', async () => {
    await assertSucceeds(setDoc(doc(as('ben'), `households/${H}/presence/ben`), beat()));
    await assertSucceeds(getDocs(collection(as('asha'), `households/${H}/presence`)));
  });

  it("nobody can write someone else's presence, or fake the time", async () => {
    await assertFails(setDoc(doc(as('ben'), `households/${H}/presence/asha`), beat()));
    await assertFails(setDoc(doc(as('ben'), `households/${H}/presence/ben`), { view: 'list', lastSeen: Timestamp.fromMillis(0) }));
    await assertFails(setDoc(doc(as('ben'), `households/${H}/presence/ben`), { ...beat(), extra: 1 }));
  });

  it('outsiders cannot see who is home', async () => {
    await assertFails(getDocs(collection(as('chen'), `households/${H}/presence`)));
    await assertFails(setDoc(doc(as('chen'), `households/${H}/presence/chen`), beat()));
  });
});

describe('house, mine and for-specific items', () => {
  const items = (uid: string) => collection(as(uid), `households/${H}/items`);

  it('an item can be for the whole house, just me, or named roommates', async () => {
    await assertSucceeds(addDoc(items('ben'), newItem('ben', { sharers: [] })));
    await assertSucceeds(addDoc(items('ben'), newItem('ben', { sharers: ['ben'] })));
    await assertSucceeds(addDoc(items('ben'), newItem('ben', { sharers: ['ben', 'asha'] })));
  });

  it('you cannot share an item with someone outside the household', async () => {
    await assertFails(addDoc(items('ben'), newItem('ben', { sharers: ['ben', 'chen'] })));
    await assertFails(addDoc(items('ben'), newItem('ben', { sharers: 'ben' })));
  });

  it('only the person who added an item can change who it is for', async () => {
    await assertSucceeds(updateDoc(doc(as('asha'), `households/${H}/items/milk`), { sharers: ['asha'] }));
    await assertFails(updateDoc(doc(as('ben'), `households/${H}/items/milk`), { sharers: ['ben'] }));
    // ...but anyone can still tick it off.
    await assertSucceeds(updateDoc(doc(as('ben'), `households/${H}/items/milk`), { checked: true, checkedBy: 'ben' }));
  });

  it("a roommate can't delete your personal item, but can delete a house one", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `households/${H}/items/protein`), {
        name: 'Protein yoghurt', quantity: '', category: 'dairy', checked: false, checkedBy: null,
        addedBy: 'asha', addedByName: 'Asha', createdAt: Timestamp.now(), sharers: ['asha'],
      });
    });
    await assertFails(deleteDoc(doc(as('ben'), `households/${H}/items/protein`)));
    await assertSucceeds(deleteDoc(doc(as('asha'), `households/${H}/items/protein`)));
    await assertSucceeds(deleteDoc(doc(as('ben'), `households/${H}/items/milk`)));
  });

  it('once your personal item is ticked off, whoever clears the basket can remove it', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `households/${H}/items/protein`), {
        name: 'Protein yoghurt', quantity: '', category: 'dairy', checked: true, checkedBy: 'ben',
        addedBy: 'asha', addedByName: 'Asha', createdAt: Timestamp.now(), sharers: ['asha'],
      });
    });
    await assertSucceeds(deleteDoc(doc(as('ben'), `households/${H}/items/protein`)));
  });
});

describe('shop runs', () => {
  it('members can see runs but nobody can write them from the app', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `households/${H}/runs/r1`), { shopperId: 'ben', status: 'shopping' });
    });
    await assertSucceeds(getDocs(collection(as('asha'), `households/${H}/runs`)));
    await assertFails(getDocs(collection(as('chen'), `households/${H}/runs`)));
    await assertFails(setDoc(doc(as('ben'), `households/${H}/runs/r2`), { shopperId: 'ben', status: 'shopping' }));
    await assertFails(updateDoc(doc(as('ben'), `households/${H}/runs/r1`), { status: 'done' }));
  });

  it("nobody can grab the shop lock by writing the household's activeRun", async () => {
    await assertFails(updateDoc(doc(as('ben'), `households/${H}`), { activeRun: { id: 'x', shopperId: 'ben' } }));
  });
});

describe('money', () => {
  it('members can read the ledger and balances, but nobody can write money from the app', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `households/${H}/ledger/r1`), { kind: 'bill', totalCents: 900 });
      await setDoc(doc(ctx.firestore(), `households/${H}/balances/current`), { cents: { asha: -300, ben: 300 } });
    });
    await assertSucceeds(getDocs(collection(as('asha'), `households/${H}/ledger`)));
    await assertSucceeds(getDoc(doc(as('ben'), `households/${H}/balances/current`)));
    await assertFails(getDoc(doc(as('chen'), `households/${H}/balances/current`)));
    await assertFails(setDoc(doc(as('asha'), `households/${H}/balances/current`), { cents: { asha: 1000 } }));
    await assertFails(setDoc(doc(as('asha'), `households/${H}/ledger/fake`), { kind: 'settlement', totalCents: 1 }));
    await assertFails(setDoc(doc(as('asha'), `households/${H}/ledger/exp_fake`), { kind: 'expense', title: 'Rent', totalCents: 1 }));
    await assertFails(updateDoc(doc(as('ben'), `households/${H}/ledger/r1`), { totalCents: 1 }));
    await assertFails(deleteDoc(doc(as('ben'), `households/${H}/ledger/r1`)));
  });
});

describe('fridge', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `households/${H}/fridge/milk`), {
        name: 'Milk', quantity: '', category: 'dairy', shelfDays: 7, sharers: [], boughtBy: 'ben', runId: 'r1',
        boughtAt: Timestamp.now(), status: 'in', statusBy: null, statusAt: null,
      });
    });
  });

  it('roommates can mark food used or binned, in their own name', async () => {
    const ref = doc(as('asha'), `households/${H}/fridge/milk`);
    await assertSucceeds(updateDoc(ref, { status: 'used', statusBy: 'asha', statusAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { status: 'in', statusBy: null, statusAt: null }));
    await assertFails(updateDoc(ref, { status: 'binned', statusBy: 'ben', statusAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { status: 'eaten', statusBy: 'asha', statusAt: serverTimestamp() }));
  });

  it('nobody can add to the fridge or change what was bought from the app', async () => {
    await assertFails(setDoc(doc(as('asha'), `households/${H}/fridge/cake`), { name: 'Cake', status: 'in' }));
    await assertFails(updateDoc(doc(as('asha'), `households/${H}/fridge/milk`), { shelfDays: 70 }));
    await assertFails(getDocs(collection(as('chen'), `households/${H}/fridge`)));
  });
});

describe('eating in', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `households/${H}/meals/curry`), {
        date: '2026-12-20', slot: 'dinner', title: 'Curry', cookId: null, ingredients: [], createdBy: 'asha', createdAt: Timestamp.now(),
      });
    });
  });

  it('you can say whether you are in or out, only for yourself', async () => {
    const ref = doc(as('ben'), `households/${H}/meals/curry`);
    await assertSucceeds(updateDoc(ref, { 'rsvps.ben': 'in' }));
    await assertSucceeds(updateDoc(ref, { 'rsvps.ben': 'out' }));
    await assertFails(updateDoc(ref, { 'rsvps.asha': 'out' }));
    await assertFails(updateDoc(ref, { 'rsvps.ben': 'maybe' }));
    await assertFails(updateDoc(doc(as('chen'), `households/${H}/meals/curry`), { 'rsvps.chen': 'in' }));
  });

  it('the live feed is read-only', async () => {
    await assertSucceeds(getDocs(collection(as('asha'), `households/${H}/activity`)));
    await assertFails(setDoc(doc(as('asha'), `households/${H}/activity/x`), { text: 'Ben owes me ₹10,000' }));
  });
});
