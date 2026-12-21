import { getApps, initializeApp } from 'firebase-admin/app';
import { type Firestore, getFirestore } from 'firebase-admin/firestore';

export const PROJECT_ID = 'demo-pantryplan';

/** Admin Firestore pointed at the emulator. Refuses to run against a real project. */
export function emulatorDb(): Firestore {
  const host = process.env['FIRESTORE_EMULATOR_HOST'];
  if (!host) {
    throw new Error('These tests need the Firestore emulator. Run them with `npm run test:functions` from the repo root.');
  }
  const app = getApps()[0] ?? initializeApp({ projectId: PROJECT_ID });
  return getFirestore(app);
}

export async function clearFirestore(): Promise<void> {
  const host = process.env['FIRESTORE_EMULATOR_HOST'];
  const res = await fetch(`http://${host}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(`Could not clear the emulator: ${res.status}`);
}

export const asha = { uid: 'asha', name: 'Asha' };
export const ben = { uid: 'ben', name: 'Ben' };
export const chen = { uid: 'chen', name: 'Chen' };
