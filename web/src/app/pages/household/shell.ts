import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { HouseholdsService } from '../../core/households.service';
import { Icon } from '../../ui/icon';
import { Logo } from '../../ui/logo';

@Component({
  selector: 'app-household-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, Logo],
  template: `
    <div class="min-h-dvh pb-20 sm:pb-0">
      <header class="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur">
        <div class="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4">
          <a routerLink="/" class="hidden sm:inline-flex" aria-label="PantryPlan home"><app-logo /></a>
          <a routerLink="/" class="sm:hidden" aria-label="PantryPlan home"><img src="favicon.svg" alt="" width="32" height="32" class="rounded-lg" /></a>

          @if (household(); as h) {
            <label class="relative ml-1 min-w-0 sm:ml-4">
              <span class="sr-only">Household</span>
              <select
                class="max-w-[52vw] cursor-pointer appearance-none truncate rounded-xl border border-line bg-card py-2 pr-9 pl-3 text-sm font-semibold sm:max-w-xs"
                [value]="h.id"
                (change)="switchTo($any($event.target).value)"
                data-testid="household-switcher"
              >
                @for (option of households.households(); track option.id) {
                  <option [value]="option.id">{{ option.name }}</option>
                }
                <option value="__new">+ Add another household</option>
              </select>
              <app-icon name="chevronDown" [size]="16" class="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
            </label>
          }

          <nav class="ml-6 hidden items-center gap-1 sm:flex" aria-label="Sections">
            @for (tab of tabs; track tab.path) {
              <a [routerLink]="tab.path" routerLinkActive="!bg-basil-50 !text-basil-700" class="btn-ghost">
                <app-icon [name]="tab.icon" [size]="18" /> {{ tab.label }}
              </a>
            }
          </nav>

          <div class="relative ml-auto">
            <button type="button" class="grid size-10 place-items-center rounded-full bg-basil-600 text-sm font-bold text-white"
              (click)="menuOpen.set(!menuOpen())" [attr.aria-expanded]="menuOpen()" aria-label="Account menu">
              {{ initials() }}
            </button>
            @if (menuOpen()) {
              <div class="card absolute right-0 mt-2 w-60 p-2 shadow-lg">
                <div class="px-3 py-2">
                  <p class="truncate text-sm font-semibold">{{ auth.user()?.name }}</p>
                  <p class="truncate text-xs text-muted">{{ auth.user()?.email }}</p>
                </div>
                <button type="button" class="btn-ghost w-full justify-start" (click)="signOut()">
                  <app-icon name="logout" [size]="18" /> Sign out
                </button>
              </div>
            }
          </div>
        </div>
      </header>

      @if (household()) {
        <router-outlet />
      } @else if (missing()) {
        <main class="mx-auto max-w-md px-5 py-20 text-center">
          <h1 class="font-display text-2xl font-bold">You’re not in this household</h1>
          <p class="mt-2 text-muted">It may have been deleted, or you left it.</p>
          <a routerLink="/" class="btn-primary mt-6">Go to my households</a>
        </main>
      } @else {
        <div class="mx-auto max-w-5xl px-4 py-8" aria-busy="true">
          <div class="h-8 w-48 animate-pulse rounded-lg bg-line"></div>
          <div class="mt-6 h-40 animate-pulse rounded-2xl bg-line/60"></div>
        </div>
      }

      <!-- Bottom tab bar (phones) -->
      <nav class="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden" aria-label="Sections">
        @for (tab of tabs; track tab.path) {
          <a [routerLink]="tab.path" routerLinkActive="!text-basil-600" class="flex flex-col items-center gap-0.5 py-2.5 text-xs font-medium text-muted">
            <app-icon [name]="tab.icon" [size]="22" /> {{ tab.label }}
          </a>
        }
      </nav>
    </div>
  `,
})
export class HouseholdShell {
  protected readonly auth = inject(AuthService);
  protected readonly households = inject(HouseholdsService);
  private readonly router = inject(Router);

  readonly householdId = input.required<string>();
  protected readonly menuOpen = signal(false);

  protected readonly tabs = [
    { path: 'list', label: 'List', icon: 'list' },
    { path: 'meals', label: 'Meals', icon: 'calendar' },
    { path: 'house', label: 'House', icon: 'home' },
  ];

  protected readonly household = computed(() => this.households.households().find((h) => h.id === this.householdId()));
  protected readonly missing = computed(() => this.households.loaded() && !this.household());
  protected readonly initials = computed(() =>
    (this.auth.user()?.name ?? '?')
      .split(/\s+/)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase(),
  );

  constructor() {
    effect(() => {
      if (this.household()) this.households.remember(this.householdId());
    });
  }

  protected switchTo(id: string): void {
    if (id === '__new') {
      void this.router.navigateByUrl('/welcome');
      return;
    }
    const section = this.router.url.split('/')[3] ?? 'list';
    void this.router.navigateByUrl(`/h/${id}/${section}`);
  }

  protected async signOut(): Promise<void> {
    this.menuOpen.set(false);
    await this.auth.signOut();
    await this.router.navigateByUrl('/sign-in');
  }
}
