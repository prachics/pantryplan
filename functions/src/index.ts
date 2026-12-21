import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { setGlobalOptions } from 'firebase-functions/v2';
import { onCall } from 'firebase-functions/v2/https';
import * as households from './households.js';
import { callerFrom } from './lib/caller.js';
import * as meals from './meals.js';
import * as money from './money.js';
import * as runs from './runs.js';

initializeApp();
const db = getFirestore();

// Small app, small bill: cap instances so a bug or abuse can't scale costs up.
setGlobalOptions({ region: 'us-central1', maxInstances: 10, memory: '256MiB' });

// Each export becomes one callable Cloud Function with the same name.
export const createHousehold = onCall((req) => households.createHousehold(db, callerFrom(req.auth), req.data));
export const joinHousehold = onCall((req) => households.joinHousehold(db, callerFrom(req.auth), req.data));
export const leaveHousehold = onCall((req) => households.leaveHousehold(db, callerFrom(req.auth), req.data));
export const addMealToList = onCall((req) => meals.addMealToList(db, callerFrom(req.auth), req.data));
export const startRun = onCall((req) => runs.startRun(db, callerFrom(req.auth), req.data));
export const cancelRun = onCall((req) => runs.cancelRun(db, callerFrom(req.auth), req.data));
export const checkoutRun = onCall((req) => money.checkoutRun(db, callerFrom(req.auth), req.data));
export const addExpense = onCall((req) => money.addExpense(db, callerFrom(req.auth), req.data));
export const recordSettlement = onCall((req) => money.recordSettlement(db, callerFrom(req.auth), req.data));
export const reverseEntry = onCall((req) => money.reverseEntry(db, callerFrom(req.auth), req.data));
export const setCurrency = onCall((req) => money.setCurrency(db, callerFrom(req.auth), req.data));
