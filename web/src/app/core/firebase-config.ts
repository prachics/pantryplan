import type { FirebaseOptions } from 'firebase/app';
import { environment } from '../../environments/environment';

let loaded: FirebaseOptions | null = null;

/**
 * Get the Firebase web config before the app starts. Locally it's the emulator config in
 * environment.ts; on Firebase Hosting it's served by Hosting itself for the project the app
 * was deployed to.
 */
export async function loadFirebaseConfig(fetchFn: typeof fetch = fetch): Promise<FirebaseOptions> {
  if (environment.firebase) {
    loaded = environment.firebase;
    return loaded;
  }
  const res = await fetchFn('/__/firebase/init.json');
  if (!res.ok) throw new Error('Could not load the Firebase config. Is the app deployed with Firebase Hosting?');
  loaded = (await res.json()) as FirebaseOptions;
  return loaded;
}

export function firebaseConfig(): FirebaseOptions {
  if (!loaded && environment.firebase) return environment.firebase;
  if (!loaded) throw new Error('loadFirebaseConfig() must run before the app starts');
  return loaded;
}
