import { inject, Injectable } from '@angular/core';
import { FirebaseService } from './firebase';

/** Shop runs. All writes go through Cloud Functions, which hold the one-run-at-a-time lock. */
@Injectable({ providedIn: 'root' })
export class RunsService {
  private readonly firebase = inject(FirebaseService);

  start(householdId: string) {
    return this.firebase.call<{ householdId: string }, { runId: string; resumed: boolean }>('startRun', { householdId });
  }

  cancel(householdId: string, runId: string) {
    return this.firebase.call<{ householdId: string; runId: string }, { cancelled: boolean }>('cancelRun', { householdId, runId });
  }
}
