import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { friendlyError } from '../../core/errors';
import { HouseholdsService } from '../../core/households.service';
import { ToastService } from '../../core/toast.service';
import { HouseholdContext } from '../../core/household-context';
import { Avatar } from '../../ui/avatar';
import { Icon } from '../../ui/icon';

@Component({
  selector: 'app-house-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink, Avatar],
  template: `
    @if (household(); as h) {
      <main class="mx-auto max-w-3xl px-4 py-6 sm:py-10">
        <h1 class="font-display text-3xl font-bold">{{ h.name }}</h1>
        <p class="mt-1 text-muted">{{ h.memberIds.length }} {{ h.memberIds.length === 1 ? 'person' : 'people' }} share this list and meal plan.</p>

        <section class="card mt-6 overflow-hidden">
          <div class="bg-basil-700 p-6 text-white">
            <p class="text-sm font-semibold text-white/70">Invite code</p>
            <p class="mt-1 font-mono text-4xl font-bold tracking-[0.25em]" data-testid="invite-code">{{ h.inviteCode }}</p>
            <p class="mt-2 text-sm text-white/80">Roommates sign in, choose “Join your roommates” and type this code.</p>
          </div>
          <div class="flex flex-wrap gap-2 p-4">
            <button type="button" class="btn-secondary" (click)="copy(h.inviteCode)"><app-icon name="copy" [size]="18" /> Copy code</button>
            <button type="button" class="btn-secondary" (click)="share(h.name, h.inviteCode)"><app-icon name="share" [size]="18" /> Share invite</button>
          </div>
        </section>

        <a routerLink="../money" class="card mt-4 flex items-center gap-3 p-4 hover:shadow-md" data-testid="money-link">
          <app-icon name="wallet" [size]="22" class="text-basil-600" />
          <span class="flex-1"><span class="block font-semibold">House money</span>
            <span class="text-sm text-muted">
              @if (ctx.myBalance() > 0) { The house owes you {{ ctx.money(ctx.myBalance()) }} }
              @else if (ctx.myBalance() < 0) { You owe {{ ctx.money(-ctx.myBalance()) }} }
              @else { You're all square }
            </span></span>
          <app-icon name="chevronRight" [size]="18" class="text-muted" />
        </a>

        <section class="mt-8">
          <h2 class="eyebrow">Members</h2>
          <ul class="card mt-2 divide-y divide-line">
            @for (m of members(); track m.uid) {
              <li class="flex items-center gap-3 px-4 py-3" data-testid="member">
                <app-avatar [name]="m.name" [color]="ctx.colorOf(m.uid)" [size]="36" [state]="ctx.person(m.uid)?.online ? 'home' : 'away'" />
                <span class="font-medium">{{ m.name }} @if (m.uid === me()?.uid) { <span class="text-muted">(you)</span> }
                  <span class="block text-xs font-normal text-muted">{{ ctx.person(m.uid)?.online ? 'here now' : 'away' }}</span></span>
                @if (m.uid === h.ownerId) { <span class="ml-auto rounded-full bg-saffron-100 px-2.5 py-0.5 text-xs font-semibold">Owner</span> }
              </li>
            }
          </ul>
        </section>

        <section class="mt-8 flex flex-wrap gap-2">
          <button type="button" class="btn-secondary" (click)="signOut()" data-testid="sign-out"><app-icon name="logout" [size]="18" /> Sign out</button>
          <a routerLink="/welcome" class="btn-secondary"><app-icon name="plus" [size]="18" /> Start or join another household</a>
          <button type="button" class="btn-danger" (click)="leave(h.id, h.name)" [disabled]="leaving()">
            {{ leaving() ? 'Leaving…' : 'Leave ' + h.name }}
          </button>
        </section>
        @if (h.memberIds.length === 1) {
          <p class="mt-2 text-sm text-muted">You’re the only one here, so leaving deletes the household, its list and its meal plan.</p>
        }
      </main>
    }
  `,
})
export class HousePage {
  private readonly households = inject(HouseholdsService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  protected readonly ctx = inject(HouseholdContext);

  readonly householdId = input.required<string>();
  protected readonly me = this.auth.user;
  protected readonly leaving = signal(false);
  protected readonly household = computed(() => this.households.households().find((h) => h.id === this.householdId()));
  protected readonly members = computed(() =>
    Object.entries(this.household()?.members ?? {})
      .map(([uid, m]) => ({ uid, name: m.name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  );

  protected async copy(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      this.toast.show('Invite code copied.');
    } catch {
      this.toast.error('Couldn’t copy. Select the code and copy it yourself.');
    }
  }

  protected async share(name: string, code: string): Promise<void> {
    const text = `Join "${name}" on PantryPlan so we share one grocery list. Sign in at ${location.origin} and use the invite code ${code}.`;
    if (navigator.share) {
      await navigator.share({ title: 'Join our PantryPlan', text }).catch(() => undefined);
    } else {
      await this.copy(text);
    }
  }

  protected async signOut(): Promise<void> {
    await this.auth.signOut();
    await this.router.navigateByUrl('/sign-in');
  }

  protected async leave(id: string, name: string): Promise<void> {
    if (!confirm(`Leave ${name}? You’ll need the invite code to come back.`)) return;
    this.leaving.set(true);
    try {
      await this.households.leave(id);
      this.toast.show(`You left ${name}.`);
      await this.router.navigateByUrl('/');
    } catch (e) {
      this.toast.error(friendlyError(e));
    } finally {
      this.leaving.set(false);
    }
  }
}
