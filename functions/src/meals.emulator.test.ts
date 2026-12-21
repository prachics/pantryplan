import { createHousehold, joinHousehold } from './households.js';
import { addMealToList } from './meals.js';
import { asha, ben, chen, clearFirestore, emulatorDb } from './test/emulator.js';

const db = emulatorDb();

async function setup(ingredients: unknown) {
  const { householdId, inviteCode } = await createHousehold(db, asha, { name: 'Flat 4B' });
  await joinHousehold(db, ben, { code: inviteCode });
  const meal = await db.collection(`households/${householdId}/meals`).add({
    date: '2026-12-21',
    slot: 'dinner',
    title: 'Chicken curry',
    ingredients,
    createdBy: 'asha',
  });
  return { householdId, mealId: meal.id };
}

beforeEach(clearFirestore);

describe('addMealToList', () => {
  it('adds each ingredient as an unticked item with a category and a link to the meal', async () => {
    const { householdId, mealId } = await setup([
      { name: 'Chicken thighs', quantity: '500 g' },
      { name: 'Onions', quantity: '2' },
    ]);

    const result = await addMealToList(db, ben, { householdId, mealId });

    expect(result).toEqual({ added: 2, skipped: [] });
    const items = await db.collection(`households/${householdId}/items`).orderBy('name').get();
    expect(items.docs.map((d) => d.data())).toEqual([
      expect.objectContaining({ name: 'Chicken thighs', quantity: '500 g', category: 'meat', checked: false, addedBy: 'ben', addedByName: 'Ben', mealId, sharers: [] }),
      expect.objectContaining({ name: 'Onions', quantity: '2', category: 'produce', checked: false, mealId }),
    ]);
  });

  it('skips what is already on the list, but re-adds things already bought', async () => {
    const { householdId, mealId } = await setup([
      { name: 'Onions', quantity: '2' },
      { name: 'Rice', quantity: '1 kg' },
    ]);
    const items = db.collection(`households/${householdId}/items`);
    await items.add({ name: 'onion', checked: false });
    await items.add({ name: 'Rice', checked: true });

    const result = await addMealToList(db, asha, { householdId, mealId });

    expect(result).toEqual({ added: 1, skipped: ['Onions'] });
    expect((await items.where('name', '==', 'Rice').get()).size).toBe(2);
  });

  it('tells you when there is nothing to add', async () => {
    const { householdId, mealId } = await setup([]);
    await expect(addMealToList(db, asha, { householdId, mealId })).rejects.toThrow(
      'This meal has no ingredients yet. Add some first.',
    );
  });

  it('only works for members, and for meals that exist', async () => {
    const { householdId, mealId } = await setup([{ name: 'Rice', quantity: '' }]);
    await expect(addMealToList(db, chen, { householdId, mealId })).rejects.toThrow("You're not in that household.");
    await expect(addMealToList(db, asha, { householdId, mealId: 'gone' })).rejects.toThrow(
      'That meal was deleted. Refresh the plan and try again.',
    );
  });
});
