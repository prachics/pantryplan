import { inject, Injectable } from '@angular/core';
import { collection, limit, onSnapshot, orderBy, query, type Timestamp } from 'firebase/firestore';
import { FirebaseService } from './firebase';
import type { Activity } from './models';

/** The house's live feed, written by Cloud Functions next to each change. */
@Injectable({ providedIn: 'root' })
export class ActivityService {
  private readonly firebase = inject(FirebaseService);

  watch(householdId: string, next: (items: Activity[]) => void, fail: (e: unknown) => void, max = 8): () => void {
    const q = query(collection(this.firebase.db, 'households', householdId, 'activity'), orderBy('at', 'desc'), limit(max));
    return onSnapshot(
      q,
      (snap) =>
        next(
          snap.docs.map((d) => {
            const at = d.get('at') as Timestamp | null;
            return { id: d.id, kind: d.get('kind'), by: d.get('by'), text: d.get('text'), at: at ? at.toMillis() : null };
          }),
        ),
      fail,
    );
  }
}

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function ago(ms: number | null, now = Date.now()): string {
  if (ms === null) return 'just now';
  const min = Math.floor((now - ms) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return `${d} ${d === 1 ? 'day' : 'days'} ago`;
}
