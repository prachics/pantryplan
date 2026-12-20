import { Injectable } from '@angular/core';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { environment } from '../../environments/environment';
import { firebaseConfig } from './firebase-config';

/**
 * One place that creates the Firebase clients. Everything else injects this.
 * The Firestore cache keeps the list on the device, so it opens in a shop with no signal
 * and queued changes sync when the phone is back online.
 */
@Injectable({ providedIn: 'root' })
export class FirebaseService {
  readonly app = initializeApp(firebaseConfig());
  readonly auth = getAuth(this.app);
  readonly db = initializeFirestore(this.app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  readonly functions = getFunctions(this.app, 'us-central1');

  constructor() {
    if (environment.useEmulators) {
      const host = location.hostname;
      connectAuthEmulator(this.auth, `http://${host}:9099`, { disableWarnings: true });
      connectFirestoreEmulator(this.db, host, 8080);
      connectFunctionsEmulator(this.functions, host, 5001);
    }
  }

  /** Call a Cloud Function by name and get its typed result. */
  async call<Req, Res>(name: string, data: Req): Promise<Res> {
    const result = await httpsCallable<Req, Res>(this.functions, name)(data);
    return result.data;
  }
}
