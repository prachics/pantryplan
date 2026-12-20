import { inject, Injectable, signal } from '@angular/core';
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import { FirebaseService } from './firebase';

export interface Presence {
  uid: string;
  view: string;
  lastSeen: number;
}

const HEARTBEAT_MS = 25_000;
export const ONLINE_WINDOW_MS = 60_000;

/**
 * Who has the app open right now. Each tab writes households/{hid}/presence/{uid} every 25 s
 * while visible; readers treat a heartbeat older than 60 s as away. We stay on Firestore
 * instead of adding the Realtime Database just for onDisconnect (see docs/decisions/presence.md).
 */
@Injectable({ providedIn: 'root' })
export class PresenceService {
  private readonly firebase = inject(FirebaseService);

  /** Ticks every 10 s so "away" is noticed even when no documents change (the app is zoneless). */
  readonly now = signal(Date.now());

  constructor() {
    setInterval(() => this.now.set(Date.now()), 10_000);
  }

  /** Start announcing this user in a household. Returns a function that stops it. */
  announce(householdId: string, uid: string, view: () => string): () => void {
    const ref = doc(this.firebase.db, 'households', householdId, 'presence', uid);
    const beat = () => {
      if (document.visibilityState !== 'visible') return;
      void setDoc(ref, { view: view(), lastSeen: serverTimestamp() }).catch(() => undefined);
    };
    beat();
    const timer = setInterval(beat, HEARTBEAT_MS);
    const onVisible = () => beat();
    const onHide = () => void deleteDoc(ref).catch(() => undefined);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pagehide', onHide);
    };
  }

  watch(householdId: string, next: (list: Presence[]) => void): () => void {
    return onSnapshot(
      collection(this.firebase.db, 'households', householdId, 'presence'),
      (snap) =>
        next(
          snap.docs.map((d) => ({
            uid: d.id,
            view: String(d.get('view') ?? ''),
            // A pending write has no server time yet: count it as "just now".
            lastSeen: (d.get('lastSeen') as Timestamp | null)?.toMillis() ?? Date.now(),
          })),
        ),
      () => next([]),
    );
  }
}

/** Pure: is this heartbeat recent enough to count as "here"? */
export function isOnline(lastSeen: number, now: number): boolean {
  return now - lastSeen < ONLINE_WINDOW_MS;
}
