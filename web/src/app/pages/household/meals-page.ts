import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { addDays, dayName, dayNumber, startOfWeek, toIsoDate, weekDays, weekLabel } from '../../core/dates';
import { friendlyError } from '../../core/errors';
import { HouseholdsService } from '../../core/households.service';
import { AuthService } from '../../core/auth.service';
import { formatIngredients, MealsService, parseIngredients } from '../../core/meals.service';
import { type Meal, MEAL_SLOTS, type MealSlot } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { cookRota } from '@shared/rota';
import type { Rsvp } from '../../core/models';
import { Icon } from '../../ui/icon';

interface Editor {
  mealId: string | null;
  date: string;
  slot: MealSlot;
  title: string;
  cookId: string;
  ingredientsText: string;
}

const SLOT_LABELS: Record<MealSlot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };

@Component({
  selector: 'app-meals-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Icon],
  template: `
    <main class="mx-auto max-w-6xl px-4 py-6 sm:py-10">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 class="font-display text-3xl font-bold">Meal plan</h1>
          <p class="mt-1 text-muted" data-testid="week-label">{{ label() }}</p>
        </div>
        <div class="flex items-center gap-1">
          <button type="button" class="btn-secondary px-3" (click)="shiftWeek(-7)" aria-label="Previous week"><app-icon name="chevronLeft" [size]="18" /></button>
          <button type="button" class="btn-secondary" (click)="monday.set(thisMonday); selected.set(today)" [disabled]="monday() === thisMonday">This week</button>
          <button type="button" class="btn-secondary px-3" (click)="shiftWeek(7)" aria-label="Next week"><app-icon name="chevronRight" [size]="18" /></button>
        </div>
      </div>

      <!-- Phone: pick a day -->
      <div class="mt-5 grid grid-cols-7 gap-1 lg:hidden" role="tablist" aria-label="Day">
        @for (day of days(); track day) {
          <button type="button" role="tab" [attr.aria-selected]="day === selected()" (click)="selected.set(day)"
            class="flex flex-col items-center rounded-xl py-2 text-xs font-semibold transition"
            [class]="day === selected() ? 'bg-ink text-white' : day === today ? 'bg-saffron-100 text-ink' : 'text-muted'">
            {{ dayName(day) }}<span class="money text-base">{{ dayNumber(day) }}</span>
            <span class="mt-0.5 size-1 rounded-full" [class]="countOn(day) ? (day === selected() ? 'bg-white' : 'bg-basil-500') : 'bg-transparent'"></span>
          </button>
        }
      </div>

      <div class="mt-4 grid gap-3 lg:mt-6 lg:grid-cols-7">
        @for (day of days(); track day) {
          <section class="card overflow-hidden lg:block" [class.hidden]="day !== selected()" [class.ring-2]="day === today" [class.ring-basil-500]="day === today" [attr.aria-label]="dayName(day) + ' ' + dayNumber(day)">
            <header class="flex items-baseline gap-2 border-b border-line bg-paper/60 px-3 py-2">
              <span class="text-sm font-semibold">{{ dayName(day) }}</span>
              <span class="text-sm text-muted">{{ dayNumber(day) }}</span>
              @if (day === today) { <span class="ml-auto rounded-full bg-basil-500 px-2 py-0.5 text-[10px] font-bold text-white uppercase">Today</span> }
            </header>
            <div class="grid grid-cols-1 divide-y divide-line">
              @for (slot of slots; track slot) {
                @let meal = mealAt(day, slot);
                <button type="button" class="flex min-h-20 flex-col items-start gap-1 p-2.5 text-left transition hover:bg-basil-50/60"
                  (click)="open(day, slot, meal)" [attr.data-testid]="'slot-' + day + '-' + slot">
                  <span class="text-[10px] font-semibold tracking-wider text-muted uppercase">{{ slotLabels[slot] }}</span>
                  @if (meal) {
                    <span class="line-clamp-2 text-sm leading-snug font-semibold">{{ meal.title }}</span>
                    <span class="mt-auto flex items-center gap-1 text-[11px] text-muted">
                      @if (meal.cookId) { <app-icon name="chef" [size]="12" /> {{ memberName(meal.cookId) }} }
                      @if (meal.ingredients.length) { <span>{{ meal.cookId ? '· ' : '' }}{{ meal.ingredients.length }} {{ meal.ingredients.length === 1 ? 'item' : 'items' }}</span> }
                      @if (inCount(meal)) { <span class="rounded-full bg-basil-50 px-1.5 font-semibold text-basil-700" data-testid="meal-in-count">{{ inCount(meal) }} in</span> }
                    </span>
                  } @else {
                    <span class="mt-auto inline-flex items-center gap-1 text-xs text-muted/70"><app-icon name="plus" [size]="12" /> Add</span>
                  }
                </button>
              }
            </div>
          </section>
        }
      </div>
    </main>

    @if (editor(); as e) {
      <div class="fixed inset-0 z-40 flex items-end justify-center bg-ink/40 p-0 backdrop-blur-sm sm:items-center sm:p-4" (click)="close()" (keydown.escape)="close()" role="presentation">
        <form class="card max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-b-none p-6 sm:rounded-b-2xl" (click)="$event.stopPropagation()"
          (keydown.escape)="close()" (ngSubmit)="save()" role="dialog" aria-modal="true" aria-labelledby="meal-title">
          <div class="flex items-start justify-between">
            <div>
              <p class="eyebrow">{{ dayName(e.date) }} {{ dayNumber(e.date) }} · {{ slotLabels[e.slot] }}</p>
              <h2 id="meal-title" class="mt-1 font-display text-2xl font-bold">{{ e.mealId ? 'Edit meal' : 'Plan a meal' }}</h2>
            </div>
            <button type="button" class="btn-ghost -mt-1 -mr-2 px-2" (click)="close()" aria-label="Close"><app-icon name="x" /></button>
          </div>

          <label class="label mt-5" for="m-title">What’s cooking?</label>
          <input id="m-title" name="title" class="field" maxlength="80" required placeholder="Chicken curry" [(ngModel)]="e.title" data-testid="meal-title" />

          @if (e.mealId) {
            <div class="mt-4 rounded-xl bg-paper p-3" data-testid="rsvp">
              <p class="text-sm font-semibold">Eating in?</p>
              <div class="mt-2 flex items-center gap-2">
                <button type="button" class="h-9 rounded-full px-4 text-sm font-semibold ring-1 ring-line" [class]="myAnswer(e.mealId) === 'in' ? 'bg-basil-600 text-white ring-basil-600' : 'bg-card'"
                  [attr.aria-pressed]="myAnswer(e.mealId) === 'in'" (click)="answer(e.mealId, 'in')" data-testid="rsvp-in">I'm in</button>
                <button type="button" class="h-9 rounded-full px-4 text-sm font-semibold ring-1 ring-line" [class]="myAnswer(e.mealId) === 'out' ? 'bg-ink text-paper ring-ink' : 'bg-card'"
                  [attr.aria-pressed]="myAnswer(e.mealId) === 'out'" (click)="answer(e.mealId, 'out')" data-testid="rsvp-out">I'm out</button>
                <span class="ml-auto text-xs text-muted">{{ answersLine(e.mealId) }}</span>
              </div>
            </div>
          }

          <label class="label mt-4" for="m-cook">Who’s cooking?</label>
          <select id="m-cook" name="cook" class="field" [(ngModel)]="e.cookId">
            <option value="">Nobody yet</option>
            @for (m of members(); track m.uid) {
              <option [value]="m.uid">{{ m.name }}</option>
            }
          </select>
          @if (turn(e); as t) {
            <p class="mt-1.5 flex items-center gap-2 text-xs text-muted" data-testid="whose-turn">
              <span>Fair turn: <b class="text-ink">{{ memberName(t.uid) }}</b> ({{ t.count === 0 ? 'no dinners' : t.count === 1 ? '1 dinner' : t.count + ' dinners' }} in 4 weeks)</span>
              @if (e.cookId !== t.uid) {
                <button type="button" class="font-semibold text-basil-600 hover:underline" (click)="e.cookId = t.uid" data-testid="use-turn">Pick them</button>
              }
            </p>
          }

          <label class="label mt-4" for="m-ing">Ingredients</label>
          <textarea id="m-ing" name="ingredients" class="field min-h-32 py-2.5" placeholder="One per line, like&#10;500 g chicken thighs&#10;2 onions&#10;1 tin coconut milk"
            [(ngModel)]="e.ingredientsText" data-testid="meal-ingredients"></textarea>
          <p class="mt-1.5 text-xs text-muted">Put the amount first and we’ll keep it with the item.</p>

          <div class="mt-6 flex flex-wrap items-center gap-2">
            <button type="submit" class="btn-primary" [disabled]="!e.title.trim()" data-testid="save-meal">Save meal</button>
            @if (e.mealId) {
              <button type="button" class="btn-secondary" (click)="addToList(e.mealId)" [disabled]="adding() || !hasIngredients(e)" data-testid="meal-to-list">
                <app-icon name="cart" [size]="18" /> {{ adding() ? 'Adding…' : 'Add ingredients to list' }}
              </button>
              <button type="button" class="btn-ghost ml-auto text-tomato-600" (click)="remove(e.mealId)">Delete</button>
            }
          </div>
        </form>
      </div>
    }
  `,
})
export class MealsPage {
  private readonly meals = inject(MealsService);
  private readonly households = inject(HouseholdsService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly householdId = input.required<string>();

  protected readonly slots = MEAL_SLOTS;
  protected readonly slotLabels = SLOT_LABELS;
  protected readonly dayName = dayName;
  protected readonly dayNumber = dayNumber;
  protected readonly today = toIsoDate(new Date());
  protected readonly thisMonday = startOfWeek(this.today);

  protected readonly monday = signal(this.thisMonday);
  protected readonly selected = signal(this.today);
  protected readonly days = computed(() => weekDays(this.monday()));
  protected readonly label = computed(() => weekLabel(this.monday()));
  protected readonly weekMeals = signal<Meal[]>([]);
  protected readonly editor = signal<Editor | null>(null);
  /** The last four weeks of meals, for the fair cook rota. */
  private readonly history = signal<Meal[]>([]);
  protected readonly adding = signal(false);

  private readonly household = computed(() => this.households.households().find((h) => h.id === this.householdId()));
  protected readonly members = computed(() =>
    Object.entries(this.household()?.members ?? {}).map(([uid, m]) => ({ uid, name: m.name })),
  );

  constructor() {
    let stop: (() => void) | undefined;
    inject(DestroyRef).onDestroy(() => stop?.());
    effect(() => {
      const id = this.householdId();
      const monday = this.monday();
      untracked(() => {
        stop?.();
        this.weekMeals.set([]);
        stop = this.meals.watchWeek(id, monday, (list) => this.weekMeals.set(list), (e) => this.toast.error(friendlyError(e)));
      });
    });
  }

  protected mealAt(date: string, slot: MealSlot): Meal | undefined {
    return this.weekMeals().find((m) => m.date === date && m.slot === slot);
  }

  protected memberName(uid: string): string {
    if (uid === this.auth.user()?.uid) return 'You';
    return this.household()?.members[uid]?.name ?? 'Former roommate';
  }

  protected shiftWeek(days: number): void {
    this.monday.update((m) => addDays(m, days));
    this.selected.update((d) => addDays(d, days));
  }

  protected countOn(date: string): number {
    return this.weekMeals().filter((m) => m.date === date).length;
  }

  protected inCount(meal: Meal): number {
    return Object.values(meal.rsvps ?? {}).filter((a) => a === 'in').length;
  }

  private liveMeal(mealId: string): Meal | undefined {
    return this.weekMeals().find((m) => m.id === mealId);
  }

  protected myAnswer(mealId: string): Rsvp | undefined {
    return this.liveMeal(mealId)?.rsvps?.[this.auth.user()?.uid ?? ''];
  }

  protected answersLine(mealId: string): string {
    const answers = this.liveMeal(mealId)?.rsvps ?? {};
    const ins = Object.keys(answers).filter((uid) => answers[uid] === 'in').map((uid) => this.memberName(uid).split(' ')[0]);
    return ins.length ? `In: ${ins.join(', ')}` : 'Nobody has said yet';
  }

  protected answer(mealId: string, answer: Rsvp): void {
    const uid = this.auth.user()?.uid;
    if (!uid) return;
    this.meals.rsvp(this.householdId(), mealId, uid, answer).catch((e) => this.toast.error(friendlyError(e)));
  }

  /** Whose turn it is: among people eating in (or everyone), who cooked least lately. */
  protected turn(e: Editor) {
    const members = this.household()?.memberIds ?? [];
    if (members.length < 2) return null;
    const answers = (e.mealId && this.liveMeal(e.mealId)?.rsvps) || {};
    const ins = members.filter((uid) => answers[uid] === 'in');
    return cookRota(ins.length ? ins : members, this.history(), e.date)[0] ?? null;
  }

  protected open(date: string, slot: MealSlot, meal: Meal | undefined): void {
    void this.meals
      .recent(this.householdId(), addDays(date, -28))
      .then((list) => this.history.set(list))
      .catch(() => this.history.set([]));
    this.editor.set({
      mealId: meal?.id ?? null,
      date,
      slot,
      title: meal?.title ?? '',
      cookId: meal?.cookId ?? '',
      ingredientsText: formatIngredients(meal?.ingredients ?? []),
    });
  }

  protected close(): void {
    this.editor.set(null);
  }

  protected hasIngredients(e: Editor): boolean {
    return parseIngredients(e.ingredientsText).length > 0;
  }

  protected save(): void {
    const e = this.editor();
    const uid = this.auth.user()?.uid;
    if (!e || !uid || !e.title.trim()) return;
    const input = {
      date: e.date,
      slot: e.slot,
      title: e.title.trim(),
      cookId: e.cookId || null,
      ingredients: parseIngredients(e.ingredientsText),
    };
    if (e.mealId) {
      this.meals.update(this.householdId(), e.mealId, input).catch((err) => this.toast.error(friendlyError(err)));
    } else {
      this.meals.add(this.householdId(), uid, input);
    }
    this.close();
  }

  protected async addToList(mealId: string): Promise<void> {
    const e = this.editor();
    if (!e) return;
    this.adding.set(true);
    try {
      // Save first so the function reads the ingredients as they are on screen.
      await this.meals.update(this.householdId(), mealId, {
        date: e.date,
        slot: e.slot,
        title: e.title.trim(),
        cookId: e.cookId || null,
        ingredients: parseIngredients(e.ingredientsText),
      });
      const { added, skipped } = await this.meals.addToList(this.householdId(), mealId);
      const parts = [`Added ${added} ${added === 1 ? 'item' : 'items'} to the list.`];
      if (skipped.length) parts.push(`Already on it: ${skipped.join(', ')}.`);
      this.toast.show(parts.join(' '));
      this.close();
    } catch (err) {
      this.toast.error(friendlyError(err));
    } finally {
      this.adding.set(false);
    }
  }

  protected remove(mealId: string): void {
    this.meals.remove(this.householdId(), mealId).catch((err) => this.toast.error(friendlyError(err)));
    this.close();
  }
}
