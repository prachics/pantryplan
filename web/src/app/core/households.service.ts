import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { filter, firstValueFrom, map, timeout } from 'rxjs';
import { collection, onSnapshot, query, type Timestamp, where } from 'firebase/firestore';
import { AuthService } from './auth.service';
import { FirebaseService } from './firebase';
import type { ActiveRun, Household } from './models';

const LAST_KEY = 'pantryplan:lastHousehold';

@Injectable({ providedIn: 'root' })
export class HouseholdsService {
  private readonly firebase = inject(FirebaseService);
  private readonly auth = inject(AuthService);

  /** undefined until the first snapshot arrives. */
  private readonly state = signal<Household[] | undefined>(undefined);
  readonly households = computed(() => this.state() ?? []);
  readonly loaded = computed(() => this.state() !== undefined);

  constructor() {
    // Follow the signed-in user: listen to the households they're in, stop on sign-out.
    effect((onCleanup) => {
      const user = this.auth.user();
      this.state.set(undefined);
      if (!user) return;
      const q = query(collection(this.firebase.db, 'households'), where('memberIds', 'array-contains', user.uid));
      const stop = onSnapshot(
        q,
        (snap) => {
          const list = snap.docs.map((d) => {
            const data = d.data();
            const run = data['activeRun'] as (Omit<ActiveRun, 'startedAt'> & { startedAt: Timestamp }) | null | undefined;
            return {
              ...(data as Omit<Household, 'id' | 'activeRun'>),
              id: d.id,
              activeRun: run ? { ...run, startedAt: run.startedAt.toMillis() } : null,
            } satisfies Household;
          });
          this.state.set(list.sort((a, b) => a.name.localeCompare(b.name)));
        },
        () => this.state.set([]),
      );
      onCleanup(stop);
    });
  }

  private readonly state$ = toObservable(this.state);

  /** Resolves with the user's households once the first snapshot is in. */
  whenLoaded(): Promise<Household[]> {
    return firstValueFrom(this.state$.pipe(filter((list) => list !== undefined)));
  }

  /** Waits until a household we just created or joined shows up in the live list. */
  async whenListed(id: string): Promise<void> {
    await firstValueFrom(
      this.state$.pipe(
        map((list) => list?.some((h) => h.id === id)),
        filter(Boolean),
        timeout({ first: 8000 }),
      ),
    ).catch(() => undefined);
  }

  lastHouseholdId(): string | null {
    return localStorage.getItem(LAST_KEY);
  }

  remember(id: string): void {
    localStorage.setItem(LAST_KEY, id);
  }

  create(name: string) {
    return this.firebase.call<{ name: string }, { householdId: string; inviteCode: string }>('createHousehold', { name });
  }

  join(code: string) {
    return this.firebase.call<{ code: string }, { householdId: string; name: string }>('joinHousehold', { code });
  }

  async leave(householdId: string): Promise<void> {
    await this.firebase.call('leaveHousehold', { householdId });
    if (this.lastHouseholdId() === householdId) localStorage.removeItem(LAST_KEY);
  }
}
