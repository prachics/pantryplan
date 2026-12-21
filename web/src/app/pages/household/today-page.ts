import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { startOfWeek, toIsoDate } from '../../core/dates';
import { friendlyError } from '../../core/errors';
import { HouseholdContext } from '../../core/household-context';
import { ListService } from '../../core/list.service';
import { MealsService } from '../../core/meals.service';
import type { FridgeItem, GroceryItem, Meal } from '../../core/models';
import { FridgeService } from '../../core/fridge.service';
import { fridgeRows } from '../../core/fridge-view';
import { ActivityService, ago } from '../../core/activity.service';
import type { Activity, Rsvp } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { Avatar } from '../../ui/avatar';
import { Doorstep } from '../../ui/doorstep';
import { Icon } from '../../ui/icon';
import { InviteCard } from '../../ui/invite-card';

@Component({
  selector: 'app-today-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Icon, Avatar, Doorstep, InviteCard],
  template: `
    <main class="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      <p class="eyebrow">{{ dateLabel }}</p>
      <h1 class="font-display text-3xl font-bold sm:text-4xl" data-testid="today-greeting">{{ greeting() }}</h1>

      @if (ctx.household(); as h) {
        @if (h.memberIds.length === 1) {
          <div class="mt-6"><app-invite-card [code]="h.inviteCode" [name]="h.name" heading="Step 1: invite your roommates" /></div>
        }
      }
      <div class="mt-6 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <div class="space-y-4">
          <!-- Tonight -->
          <section class="card overflow-hidden" aria-label="Tonight">
            <div class="flex items-center justify-between border-b border-line bg-paper/60 px-5 py-3">
              <h2 class="eyebrow">Tonight</h2>
              <a routerLink="../plan" class="text-xs font-semibold text-basil-600 hover:underline">Week plan</a>
            </div>
            @if (dinner(); as d) {
              <div class="flex items-center gap-4 p-5" data-testid="tonight">
                <span class="grid size-14 place-items-center rounded-2xl bg-saffron-100 text-saffron-500" aria-hidden="true"><app-icon name="chef" [size]="28" /></span>
                <div class="min-w-0 flex-1">
                  <p class="font-display text-2xl leading-tight font-bold">{{ d.title }}</p>
                  <p class="mt-1 flex items-center gap-1.5 text-sm text-muted">
                    @if (d.cookId) {
                      <app-avatar [name]="ctx.realName(d.cookId)" [color]="ctx.colorOf(d.cookId)" [size]="20" />
                      {{ ctx.nameOf(d.cookId) }} {{ ctx.nameOf(d.cookId) === 'You' ? 'are' : 'is' }} cooking
                    } @else { Nobody’s cooking yet }
                  </p>
                </div>
              </div>
              <div class="flex items-center gap-2 border-t border-line px-5 py-3" data-testid="tonight-rsvp">
                <span class="text-sm font-semibold">Eating in?</span>
                <button type="button" class="h-8 rounded-full px-3 text-sm font-semibold ring-1 ring-line" [class]="myAnswer(d) === 'in' ? 'bg-basil-600 text-white ring-basil-600' : 'bg-card'"
                  [attr.aria-pressed]="myAnswer(d) === 'in'" (click)="answer(d.id, 'in')">I'm in</button>
                <button type="button" class="h-8 rounded-full px-3 text-sm font-semibold ring-1 ring-line" [class]="myAnswer(d) === 'out' ? 'bg-ink text-paper ring-ink' : 'bg-card'"
                  [attr.aria-pressed]="myAnswer(d) === 'out'" (click)="answer(d.id, 'out')">Out</button>
                <span class="ml-auto flex -space-x-1.5" aria-label="Eating in">
                  @for (uid of eatingIn(d); track uid) { <app-avatar [name]="ctx.realName(uid)" [color]="ctx.colorOf(uid)" [size]="24" class="ring-2 ring-card rounded-full" /> }
                </span>
              </div>
            } @else {
              <div class="p-5">
                <p class="font-display text-xl font-bold">Nothing planned tonight</p>
                <p class="mt-1 text-sm text-muted">Plan dinner and the ingredients can go straight to the list.</p>
                <a routerLink="../plan" class="btn-secondary mt-4">Plan dinner</a>
              </div>
            }
          </section>

          <!-- To buy -->
          <section class="receipt px-5" aria-label="To buy">
            <div class="flex items-center justify-between pt-2 pb-3">
              <h2 class="eyebrow">To buy</h2>
              <span class="money text-sm font-semibold" data-testid="today-to-buy">{{ toBuy().length }}</span>
            </div>
            @if (toBuy().length) {
              <ul class="space-y-1.5 text-sm">
                @for (item of toBuy().slice(0, 5); track item.id) {
                  <li class="flex items-baseline"><span class="truncate">{{ item.name }}</span><span class="leader"></span><span class="money text-muted">{{ item.quantity || '1' }}</span></li>
                }
              </ul>
              @if (toBuy().length > 5) { <p class="mt-2 text-xs text-muted">and {{ toBuy().length - 5 }} more</p> }
              <div class="mt-4 flex gap-2 pb-2">
                <a routerLink="../shop" class="btn-primary flex-1"><app-icon name="cart" [size]="18" /> Go shopping</a>
                <a routerLink="../list" class="btn-secondary">Open list</a>
              </div>
            } @else {
              <p class="pb-3 text-sm text-muted">Nothing needed. <a routerLink="../list" class="font-semibold text-basil-600">Add something</a></p>
            }
          </section>
        </div>

        <div class="space-y-4">
          <a routerLink="../fridge" class="card block p-5 hover:shadow-md" aria-label="Fridge" data-testid="today-fridge">
            <h2 class="eyebrow flex items-center justify-between">Fridge <app-icon name="chevronRight" [size]="16" /></h2>
            @if (eatSoon().length) {
              <p class="mt-2 font-display text-3xl font-bold text-tomato-600">{{ eatSoon().length }} <span class="font-sans text-base font-medium text-muted">to eat soon</span></p>
              <p class="mt-1 truncate text-sm text-muted">{{ eatSoonNames() }}</p>
            } @else {
              <p class="mt-2 font-display text-3xl font-bold">{{ fridgeRows().length }} <span class="font-sans text-base font-medium text-muted">things in</span></p>
              <p class="mt-1 text-sm text-muted">Nothing about to go off.</p>
            }
          </a>
          <a routerLink="../money" class="card block p-5 hover:shadow-md" aria-label="House money" data-testid="today-money">
            <h2 class="eyebrow flex items-center justify-between">House money <app-icon name="chevronRight" [size]="16" /></h2>
            @if (ctx.myBalance() > 0) {
              <p class="mt-2 font-display text-3xl font-bold money text-basil-700">+{{ ctx.money(ctx.myBalance()) }}</p>
              <p class="mt-1 text-sm text-muted">The house owes you.</p>
            } @else if (ctx.myBalance() < 0) {
              <p class="mt-2 font-display text-3xl font-bold money text-tomato-600">{{ ctx.money(-ctx.myBalance()) }}</p>
              <p class="mt-1 text-sm text-muted">You owe. Settle up when you can.</p>
            } @else {
              <p class="mt-2 font-display text-3xl font-bold">All square</p>
              <p class="mt-1 text-sm text-muted">Nobody owes anybody.</p>
            }
          </a>
          <section class="card p-5" aria-label="Who’s around">
            <h2 class="eyebrow mb-3">Who’s around</h2>
            <app-doorstep [size]="36" [showNames]="true" />
            @if (ctx.household(); as h) {
              <a routerLink="../house" class="mt-3 inline-block text-sm text-muted hover:text-ink">Invite code: <b class="font-mono tracking-widest text-ink">{{ h.inviteCode }}</b></a>
            }
          </section>
          <section class="card p-5" aria-label="Live" data-testid="feed">
            <h2 class="eyebrow flex items-center gap-2">
              <span class="relative flex size-2"><span class="absolute inline-flex size-full animate-ping rounded-full bg-tomato-500 opacity-60"></span><span class="relative inline-flex size-2 rounded-full bg-tomato-500"></span></span>
              Live in the house
            </h2>
            @if (feed().length === 0) { <p class="mt-2 text-sm text-muted">Shop runs, bills and payments show up here as they happen.</p> }
            <ul class="mt-2 space-y-2.5">
              @for (a of feed(); track a.id) {
                <li class="flex items-start gap-2.5 text-sm" data-testid="feed-item">
                  <app-avatar [name]="ctx.realName(a.by)" [color]="ctx.colorOf(a.by)" [size]="22" />
                  <span class="min-w-0 flex-1">{{ a.text }} <span class="block text-xs text-muted">{{ when(a.at) }}</span></span>
                </li>
              }
            </ul>
          </section>
          <section class="card p-5" aria-label="This week">
            <h2 class="eyebrow">This week</h2>
            <p class="mt-2 font-display text-3xl font-bold money">{{ weekMeals().length }} <span class="font-sans text-base font-medium text-muted">meals planned</span></p>
            <p class="mt-1 text-sm text-muted">{{ cookingLine() }}</p>
          </section>
        </div>
      </div>
    </main>
  `,
})
export class TodayPage {
  private readonly list = inject(ListService);
  private readonly meals = inject(MealsService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  protected readonly ctx = inject(HouseholdContext);
  private readonly fridge = inject(FridgeService);
  private readonly activity = inject(ActivityService);
  protected readonly feed = signal<Activity[]>([]);

  readonly householdId = input.required<string>();

  private readonly today = toIsoDate(new Date());
  protected readonly dateLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  private readonly items = signal<GroceryItem[]>([]);
  protected readonly weekMeals = signal<Meal[]>([]);
  private readonly fridgeItems = signal<FridgeItem[]>([]);
  protected readonly fridgeRows = computed(() => fridgeRows(this.fridgeItems(), this.today));
  protected readonly eatSoon = computed(() => this.fridgeRows().filter((r) => r.left <= 1));
  protected readonly eatSoonNames = computed(() => this.eatSoon().map((r) => r.name).join(', '));
  protected readonly toBuy = computed(() => this.items().filter((i) => !i.checked));
  protected readonly dinner = computed(() => this.weekMeals().find((m) => m.date === this.today && m.slot === 'dinner'));
  protected readonly greeting = computed(() => {
    const hour = new Date().getHours();
    const part = hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening';
    return `${part}, ${this.auth.user()?.name.split(' ')[0] ?? 'there'}`;
  });
  protected readonly cookingLine = computed(() => {
    const counts = new Map<string, number>();
    for (const m of this.weekMeals()) if (m.cookId) counts.set(m.cookId, (counts.get(m.cookId) ?? 0) + 1);
    if (!counts.size) return 'No cooks picked yet.';
    return [...counts].map(([uid, n]) => `${this.ctx.nameOf(uid)} ${n}`).join(' · ') + ' cooking';
  });

  constructor() {
    let stops: (() => void)[] = [];
    inject(DestroyRef).onDestroy(() => stops.forEach((s) => s()));
    effect(() => {
      const id = this.householdId();
      untracked(() => {
        stops.forEach((s) => s());
        const fail = (e: unknown) => this.toast.error(friendlyError(e));
        stops = [
          this.list.watch(id, ({ items }) => this.items.set(items), fail),
          this.meals.watchWeek(id, startOfWeek(this.today), (list) => this.weekMeals.set(list), fail),
          this.fridge.watch(id, (list) => this.fridgeItems.set(list), fail),
          this.activity.watch(id, (list) => this.feed.set(list), fail),
        ];
      });
    });
  }

  protected when(at: number | null): string {
    return ago(at, this.ctx.now());
  }

  protected myAnswer(meal: Meal): Rsvp | undefined {
    return meal.rsvps?.[this.auth.user()?.uid ?? ''];
  }

  protected eatingIn(meal: Meal): string[] {
    return Object.entries(meal.rsvps ?? {}).filter(([, a]) => a === 'in').map(([uid]) => uid);
  }

  protected answer(mealId: string, answer: Rsvp): void {
    const uid = this.auth.user()?.uid;
    if (!uid) return;
    this.meals.rsvp(this.householdId(), mealId, uid, answer).catch((e) => this.toast.error(friendlyError(e)));
  }
}
