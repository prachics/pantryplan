import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { roommateColor } from '../../core/colors';
import { HouseholdContext } from '../../core/household-context';
import { HouseholdsService } from '../../core/households.service';
import { Avatar } from '../../ui/avatar';
import { Doorstep } from '../../ui/doorstep';
import { Icon } from '../../ui/icon';
import { Logo } from '../../ui/logo';

interface Tab {
  path: string;
  label: string;
  icon: string;
}

@Component({
  selector: 'app-household-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NgTemplateOutlet, Icon, Logo, Doorstep, Avatar],
  providers: [HouseholdContext],
  template: `
    @if (fullScreen()) {
      <router-outlet />
    } @else {
      <div class="min-h-dvh lg:grid lg:grid-cols-[248px_1fr]">
        <!-- Desktop rail -->
        <aside class="sticky top-0 hidden h-dvh flex-col gap-6 border-r border-line bg-paper px-4 py-6 lg:flex">
          <a routerLink="/" aria-label="PantryPlan home" class="px-2"><app-logo /></a>
          <ng-container *ngTemplateOutlet="switcher" />
          <div class="px-2"><app-doorstep [size]="30" /></div>
          <nav class="flex flex-col gap-1" aria-label="Sections">
            @for (tab of railTabs; track tab.path) {
              <a [routerLink]="tab.path" routerLinkActive="!bg-card !text-ink shadow-[0_0_0_1px_var(--color-line)]"
                class="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold text-muted transition hover:bg-card hover:text-ink">
                <app-icon [name]="tab.icon" [size]="19" /> {{ tab.label }}
                @if (tab.path === 'shop') {
                  <span class="ml-auto rounded-full bg-tomato-500 px-2 py-0.5 text-[10px] font-bold text-white uppercase">{{ ctx.activeRun() ? 'Live' : 'Go' }}</span>
                }
              </a>
            }
          </nav>
          <div class="mt-auto">
            <ng-container *ngTemplateOutlet="account" />
          </div>
        </aside>

        <div class="min-w-0 pb-24 lg:pb-0">
          <!-- Phone header -->
          <header class="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur lg:hidden">
            <div class="flex h-15 items-center gap-2 px-4">
              <a routerLink="/" aria-label="PantryPlan home"><img src="favicon.svg" alt="" width="30" height="30" class="rounded-lg" /></a>
              <div class="min-w-0 flex-1"><ng-container *ngTemplateOutlet="switcher" /></div>
              <a routerLink="house" aria-label="Who's home, and your account"><app-doorstep [size]="28" /></a>
            </div>
          </header>

          @if (ctx.activeRun(); as run) {
            <a routerLink="shop" class="flex items-center gap-3 bg-tomato-500 px-4 py-2.5 text-sm text-white" data-testid="run-banner">
              <span class="relative flex size-2.5"><span class="absolute inline-flex size-full animate-ping rounded-full bg-white opacity-70"></span><span class="relative inline-flex size-2.5 rounded-full bg-white"></span></span>
              <span class="min-w-0 flex-1 truncate">
                @if (ctx.iAmShopping()) { <b>You're at the shop.</b> Tap to get back to the list. }
                @else { <b>{{ ctx.realName(run.shopperId, run.shopperName).split(' ')[0] }} is at the shop.</b> Add anything now and they'll see it. }
              </span>
              <span class="shrink-0 font-semibold">{{ ctx.iAmShopping() ? 'Back' : 'Watch' }} →</span>
            </a>
          }
          @if (ctx.household()) {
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
        </div>
      </div>

      <!-- Phone tab bar with the raised Shop button -->
      <nav class="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Sections">
        <div class="grid h-16 grid-cols-5 items-center">
          @for (tab of phoneTabs; track tab.path) {
            @if (tab.path === 'shop') {
              <a routerLink="shop" class="-mt-7 flex flex-col items-center gap-1 text-xs font-semibold text-tomato-600" aria-label="Shop">
                <span class="grid size-14 place-items-center rounded-full bg-tomato-500 text-white shadow-lg ring-4 ring-paper"><app-icon name="cart" [size]="24" /></span>
                Shop
              </a>
            } @else {
              <a [routerLink]="tab.path" routerLinkActive="!text-basil-600" class="flex flex-col items-center gap-0.5 text-xs font-medium text-muted">
                <app-icon [name]="tab.icon" [size]="22" /> {{ tab.label }}
              </a>
            }
          }
        </div>
      </nav>
    }

    <ng-template #switcher>
      @if (ctx.household(); as h) {
        <label class="relative block min-w-0">
          <span class="sr-only">Household</span>
          <select class="w-full cursor-pointer appearance-none truncate rounded-xl border border-line bg-card py-2 pr-9 pl-3 text-sm font-semibold"
            [value]="h.id" (change)="switchTo($any($event.target).value)" data-testid="household-switcher">
            @for (option of households.households(); track option.id) {
              <option [value]="option.id">{{ option.name }}</option>
            }
            <option value="__new">+ Add another household</option>
          </select>
          <app-icon name="chevronDown" [size]="16" class="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
        </label>
      }
    </ng-template>

    <ng-template #account>
      <div class="relative">
        <button type="button" class="flex items-center gap-2 rounded-full" (click)="menuOpen.set(!menuOpen())" [attr.aria-expanded]="menuOpen()" aria-label="Account menu">
          <app-avatar [name]="auth.user()?.name ?? '?'" [color]="myColor()" [size]="34" />
          <span class="hidden truncate text-sm font-semibold lg:inline">{{ auth.user()?.name }}</span>
        </button>
        @if (menuOpen()) {
          <div class="card absolute right-0 z-40 mt-2 w-60 p-2 shadow-lg lg:right-auto lg:bottom-12 lg:left-0">
            <div class="px-3 py-2">
              <p class="truncate text-sm font-semibold">{{ auth.user()?.name }}</p>
              <p class="truncate text-xs text-muted">{{ auth.user()?.email }}</p>
            </div>
            <button type="button" class="btn-ghost w-full justify-start" (click)="signOut()"><app-icon name="logout" [size]="18" /> Sign out</button>
          </div>
        }
      </div>
    </ng-template>
  `,
})
export class HouseholdShell {
  protected readonly auth = inject(AuthService);
  protected readonly households = inject(HouseholdsService);
  protected readonly ctx = inject(HouseholdContext);
  private readonly router = inject(Router);

  readonly householdId = input.required<string>();
  protected readonly menuOpen = signal(false);

  protected readonly phoneTabs: Tab[] = [
    { path: 'today', label: 'Today', icon: 'sun' },
    { path: 'list', label: 'List', icon: 'list' },
    { path: 'shop', label: 'Shop', icon: 'cart' },
    { path: 'plan', label: 'Plan', icon: 'calendar' },
    { path: 'house', label: 'House', icon: 'home' },
  ];
  /** Desktop has room for Money as its own section; on phones it lives on Today and House. */
  protected readonly railTabs: Tab[] = [...this.phoneTabs.slice(0, 4), { path: 'fridge', label: 'Fridge', icon: 'fridge' }, { path: 'money', label: 'Money', icon: 'wallet' }, this.phoneTabs[4]!];

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );
  /** The shop screen takes over the whole phone, like a checkout. */
  protected readonly fullScreen = computed(() => /\/shop(\?|$)/.test(this.url()));
  protected readonly missing = computed(() => this.households.loaded() && !this.ctx.household());
  protected readonly myColor = computed(() => {
    const uid = this.auth.user()?.uid ?? '';
    return roommateColor(uid, this.ctx.household()?.memberIds);
  });

  constructor() {
    effect(() => this.ctx.id.set(this.householdId()));
    effect(() => {
      if (this.ctx.household()) this.households.remember(this.householdId());
    });
  }

  protected switchTo(id: string): void {
    if (id === '__new') {
      void this.router.navigateByUrl('/welcome');
      return;
    }
    const section = this.router.url.split('/')[3] ?? 'today';
    void this.router.navigateByUrl(`/h/${id}/${section}`);
  }

  protected async signOut(): Promise<void> {
    this.menuOpen.set(false);
    await this.auth.signOut();
    await this.router.navigateByUrl('/sign-in');
  }
}
