import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';
import { requireMember } from './households.js';
import { logActivity } from './lib/activity.js';
import type { Caller } from './lib/caller.js';
import { cleanIngredients, planMealItems } from './lib/meal-items.js';

export async function addMealToList(
  db: Firestore,
  caller: Caller,
  data: unknown,
): Promise<{ added: number; skipped: string[] }> {
  const { householdId, mealId } = (data ?? {}) as { householdId?: unknown; mealId?: unknown };
  await requireMember(db, caller.uid, householdId);
  if (typeof mealId !== 'string' || !mealId) {
    throw new HttpsError('invalid-argument', 'Say which meal to add.');
  }

  const householdRef = db.collection('households').doc(householdId as string);
  const mealSnap = await householdRef.collection('meals').doc(mealId).get();
  if (!mealSnap.exists) {
    throw new HttpsError('not-found', 'That meal was deleted. Refresh the plan and try again.');
  }
  const ingredients = cleanIngredients(mealSnap.get('ingredients'));
  if (ingredients.length === 0) {
    throw new HttpsError('failed-precondition', 'This meal has no ingredients yet. Add some first.');
  }

  const items = householdRef.collection('items');
  const unchecked = await items.where('checked', '==', false).get();
  const plan = planMealItems(
    ingredients,
    unchecked.docs.map((d) => String(d.get('name'))),
  );

  const batch = db.batch();
  for (const item of plan.toAdd) {
    batch.set(items.doc(), {
      name: item.name,
      quantity: item.quantity,
      category: item.category,
      checked: false,
      checkedBy: null,
      addedBy: caller.uid,
      addedByName: caller.name,
      mealId,
      sharers: [],
      createdAt: FieldValue.serverTimestamp(),
    });
  }
  if (plan.toAdd.length) {
    const n = plan.toAdd.length;
    logActivity(batch, householdRef, caller, 'meal-to-list', `${caller.name} added ${n} ${n === 1 ? 'thing' : 'things'} for ${String(mealSnap.get('title'))}`);
  }
  await batch.commit();
  return { added: plan.toAdd.length, skipped: plan.skipped };
}
