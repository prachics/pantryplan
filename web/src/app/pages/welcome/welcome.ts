import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { friendlyError } from '../../core/errors';
import { HouseholdsService } from '../../core/households.service';
import { Icon } from '../../ui/icon';
import { Logo } from '../../ui/logo';

@Component({
  selector: 'app-welcome',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Logo, Icon, RouterLink],
  template: `
    <div class="mx-auto flex min-h-dvh max-w-3xl flex-col px-5 py-8">
      <header class="flex items-center justify-between">
        <app-logo />
        @if (hasHouseholds()) {
          <a routerLink="/" class="btn-ghost">Back to my list</a>
        } @else {
          <button type="button" class="btn-ghost" (click)="signOut()">Sign out</button>
        }
      </header>

      <main class="flex flex-1 flex-col justify-center py-10">
        <h1 class="font-display text-4xl font-bold">
          {{ hasHouseholds() ? 'Add another household' : 'Hi ' + firstName() + ', let’s set up your home' }}
        </h1>
        <p class="mt-3 max-w-xl text-lg text-muted">
          A household is the people you shop and cook with. Start one and share its code, or join one with a roommate’s code.
        </p>

        <div class="mt-10 grid gap-5 md:grid-cols-2">
          <form class="card flex flex-col p-6" (ngSubmit)="create()">
            <span class="grid size-11 place-items-center rounded-xl bg-basil-50 text-basil-600"><app-icon name="home" /></span>
            <h2 class="mt-4 text-lg font-semibold">Start a household</h2>
            <p class="mt-1 text-sm text-muted">You’ll get a 6-letter code to send to your roommates.</p>
            <label class="label mt-5" for="hname">Household name</label>
            <input id="hname" name="hname" class="field" placeholder="Flat 4B" maxlength="40" required [(ngModel)]="householdName" />
            <button type="submit" class="btn-primary mt-4" [disabled]="busy() !== null || !householdName.trim()">
              {{ busy() === 'create' ? 'Creating…' : 'Create household' }}
            </button>
          </form>

          <form class="card flex flex-col p-6" (ngSubmit)="join()">
            <span class="grid size-11 place-items-center rounded-xl bg-saffron-100 text-saffron-500"><app-icon name="users" /></span>
            <h2 class="mt-4 text-lg font-semibold">Join your roommates</h2>
            <p class="mt-1 text-sm text-muted">Ask someone already in the household for its invite code.</p>
            <label class="label mt-5" for="code">Invite code</label>
            <input id="code" name="code" class="field font-mono tracking-[0.3em] uppercase" placeholder="K7QM3P" maxlength="7"
              autocomplete="off" autocapitalize="characters" required [(ngModel)]="code" />
            <button type="submit" class="btn-secondary mt-4" [disabled]="busy() !== null || code.trim().length < 6">
              {{ busy() === 'join' ? 'Joining…' : 'Join household' }}
            </button>
          </form>
        </div>

        @if (error()) {
          <p class="mt-5 rounded-xl bg-tomato-50 px-4 py-3 text-sm text-tomato-600" role="alert">{{ error() }}</p>
        }
      </main>
    </div>
  `,
})
export class WelcomePage {
  private readonly auth = inject(AuthService);
  private readonly households = inject(HouseholdsService);
  private readonly router = inject(Router);

  protected readonly busy = signal<'create' | 'join' | null>(null);
  protected readonly error = signal('');
  protected readonly hasHouseholds = computed(() => this.households.households().length > 0);
  protected readonly firstName = computed(() => this.auth.user()?.name.split(' ')[0] ?? 'there');
  protected householdName = '';
  protected code = '';

  protected create(): Promise<void> {
    return this.run('create', async () => (await this.households.create(this.householdName)).householdId);
  }

  protected join(): Promise<void> {
    return this.run('join', async () => (await this.households.join(this.code)).householdId);
  }

  protected async signOut(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/sign-in');
  }

  private async run(kind: 'create' | 'join', action: () => Promise<string>): Promise<void> {
    this.busy.set(kind);
    this.error.set('');
    try {
      const id = await action();
      await this.households.whenListed(id);
      this.households.remember(id);
      await this.router.navigateByUrl(`/h/${id}/today`);
    } catch (e) {
      this.error.set(friendlyError(e));
    } finally {
      this.busy.set(null);
    }
  }
}
