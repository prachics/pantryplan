import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { useItUp } from '@shared/fridge';
import { AuthService } from '../../core/auth.service';
import { addDays, toIsoDate } from '../../core/dates';
import { friendlyError } from '../../core/errors';
import { FridgeService } from '../../core/fridge.service';
import { type FridgeRow, fridgeRows, leftLabel, monthScore } from '../../core/fridge-view';
import { HouseholdContext } from '../../core/household-context';
import { MealsService } from '../../core/meals.service';
import type { FridgeItem, FridgeStatus, Meal } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { Avatar } from '../../ui/avatar';
import { Icon } from '../../ui/icon';

/** What's in the shared fridge, what to eat first, and meals that use it up. */
@Component({
  selector: 'app-fridge-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Avatar, Icon, RouterLink],
  template: `
    <main class="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      <p class="eyebrow">{{ ctx.household()?.name }}</p>
      <h1 class="font-display text-3xl font-bold sm:text-4xl">The fridge</h1>
      <p class="mt-1 text-muted" data-testid="fridge-summary">
        @if (!loaded()) { Loading… }
        @else if (rows().length === 0) { Empty. Food you buy on a shop run shows up here. }
        @else { {{ rows().length }} {{ rows().length === 1 ? 'thing' : 'things' }} in. Eat the red ones first. }
      </p>

      <div class="mt-6 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <div class="space-y-5">
          @for (shelf of shelves(); track shelf.key) {
            @if (shelf.rows.length) {
              <section class="receipt px-4" [attr.aria-label]="shelf.label">
                <h2 class="eyebrow flex items-center justify-between pt-1 pb-2">{{ shelf.label }} <span class="money">{{ shelf.rows.length }}</span></h2>
                <ul>
                  @for (row of shelf.rows; track row.id) {
                    <li class="flex items-center gap-3 py-2.5" data-testid="fridge-item">
                      <div class="min-w-0 flex-1">
                        <p class="truncate font-medium">{{ row.name }} @if (row.quantity) { <span class="text-sm text-muted">· {{ row.quantity }}</span> }</p>
                        <p class="mt-0.5"><span class="rounded-full px-2 py-0.5 text-[11px] font-bold" [class]="pill(row)" data-testid="fridge-left">{{ label(row.left) }}</span></p>
                      </div>
                      <app-avatar [name]="ctx.realName(row.boughtBy)" [color]="ctx.colorOf(row.boughtBy)" [size]="22" [attr.title]="'Bought by ' + ctx.nameOf(row.boughtBy)" />
                      <button type="button" class="btn-secondary h-9 px-3 text-sm" (click)="mark(row, 'used')" [attr.aria-label]="'Used up ' + row.name" data-testid="fridge-used">
                        <app-icon name="check" [size]="16" [stroke]="2.5" /> Used
                      </button>
                      <button type="button" class="rounded-lg p-2 text-muted hover:bg-tomato-50 hover:text-tomato-600" (click)="mark(row, 'binned')" [attr.aria-label]="'Binned ' + row.name" data-testid="fridge-binned">
                        <app-icon name="trash" [size]="17" />
                      </button>
                    </li>
                  }
                </ul>
              </section>
            }
          }
          @if (loaded() && rows().length === 0) {
            <div class="card p-8 text-center">
              <app-icon name="fridge" [size]="36" class="mx-auto text-basil-600" />
              <p class="mt-3 font-display text-xl font-bold">Nothing in yet</p>
              <p class="mx-auto mt-1 max-w-xs text-sm text-muted">Finish a shop run and split the bill: the food lands here with a rough shelf life.</p>
              <a routerLink="../shop" class="btn-primary mt-4">Go shopping</a>
            </div>
          }
        </div>

        <div class="space-y-4">
          <section class="card p-5" aria-label="This month">
            <h2 class="eyebrow">This month</h2>
            <p class="mt-2 font-display text-3xl font-bold" data-testid="fridge-score">
              {{ score().used }} <span class="font-sans text-base font-medium text-muted">eaten</span>
              <span class="mx-1 text-line">/</span>
              {{ score().binned }} <span class="font-sans text-base font-medium text-muted">binned</span>
            </p>
            <div class="mt-3 flex h-2.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
              <div class="bg-basil-500" [style.width.%]="eatenPercent()"></div>
              <div class="bg-tomato-500" [style.width.%]="score().used + score().binned ? 100 - eatenPercent() : 0"></div>
            </div>
            <p class="mt-2 text-sm text-muted">
              @if (score().used + score().binned === 0) { Mark food as used or binned and the house score shows up here. }
              @else { {{ eatenPercent() }}% of what the house bought got eaten. }
            </p>
          </section>

          <section class="card p-5" aria-label="Use it up">
            <h2 class="eyebrow">Use it up</h2>
            @if (ideas().length === 0) {
              <p class="mt-2 text-sm text-muted">
                @if (urgentCount()) { Nothing you've cooked before uses what's going off. Plan something new? }
                @else { Nothing's about to go off. Nice. }
              </p>
            }
            <ul class="mt-2 space-y-3">
              @for (idea of ideas(); track idea.title) {
                <li class="rounded-xl bg-paper p-3" data-testid="use-it-up">
                  <p class="font-display text-lg font-bold">{{ idea.title }}</p>
                  <p class="mt-1 flex flex-wrap gap-1">
                    @for (u of idea.uses; track u.id) {
                      <span class="rounded-full bg-saffron-100 px-2 py-0.5 text-xs font-semibold">{{ u.name }}</span>
                    }
                  </p>
                  @if (tonight()?.title?.trim()?.toLowerCase() === idea.title.toLowerCase()) {
                    <p class="mt-2 text-sm font-semibold text-basil-700">It's on for tonight.</p>
                  } @else {
                    <button type="button" class="btn-secondary mt-2 h-9 px-3 text-sm" (click)="cookTonight(idea.title)" [disabled]="!!tonight()" data-testid="cook-tonight">
                      <app-icon name="chef" [size]="16" /> {{ tonight() ? 'Tonight is already planned' : 'Cook it tonight' }}
                    </button>
                  }
                </li>
              }
            </ul>
          </section>
        </div>
      </div>
    </main>
  `,
})
export class FridgePage {
  private readonly fridge = inject(FridgeService);
  private readonly meals = inject(MealsService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  protected readonly ctx = inject(HouseholdContext);
  readonly householdId = input.required<string>();

  private readonly today = toIsoDate(new Date());
  protected readonly items = signal<FridgeItem[]>([]);
  protected readonly loaded = signal(false);
  private readonly pastMeals = signal<Meal[]>([]);
  protected readonly rows = computed(() => fridgeRows(this.items(), this.today));
  protected readonly shelves = computed(() => {
    const rows = this.rows();
    return [
      { key: 'soon', label: 'Eat first', rows: rows.filter((r) => r.urgency === 'past' || r.urgency === 'soon') },
      { key: 'week', label: 'This week', rows: rows.filter((r) => r.urgency === 'week') },
      { key: 'fine', label: 'Plenty of time', rows: rows.filter((r) => r.urgency === 'fine') },
    ];
  });
  protected readonly score = computed(() => monthScore(this.items(), this.today));
  protected readonly eatenPercent = computed(() => {
    const { used, binned } = this.score();
    return used + binned ? Math.round((100 * used) / (used + binned)) : 0;
  });
  protected readonly urgentCount = computed(() => this.rows().filter((r) => r.left >= 0 && r.left <= 3).length);
  protected readonly ideas = computed(() =>
    useItUp(
      this.rows().map((r) => ({ id: r.id, name: r.name, left: r.left })),
      this.pastMeals(),
    ),
  );
  protected readonly tonight = computed(() => this.pastMeals().find((m) => m.date === this.today && m.slot === 'dinner'));
  protected readonly label = leftLabel;

  constructor() {
    let stop: (() => void) | undefined;
    inject(DestroyRef).onDestroy(() => stop?.());
    effect(() => {
      const id = this.householdId();
      untracked(() => {
        stop?.();
        stop = this.fridge.watch(
          id,
          (list) => {
            this.items.set(list);
            this.loaded.set(true);
          },
          (e) => this.toast.error(friendlyError(e)),
        );
        void this.loadMeals(id);
      });
    });
  }

  private async loadMeals(id: string): Promise<void> {
    try {
      this.pastMeals.set(await this.meals.recent(id, addDays(this.today, -90)));
    } catch (e) {
      this.toast.error(friendlyError(e));
    }
  }

  protected pill(row: FridgeRow): string {
    if (row.urgency === 'past') return 'bg-tomato-500 text-white';
    if (row.urgency === 'soon') return 'bg-tomato-50 text-tomato-600';
    if (row.urgency === 'week') return 'bg-saffron-100 text-ink';
    return 'bg-basil-50 text-basil-700';
  }

  protected mark(row: FridgeRow, status: FridgeStatus): void {
    const uid = this.auth.user()?.uid;
    if (!uid) return;
    navigator.vibrate?.(8);
    this.fridge
      .setStatus(this.householdId(), uid, row, status)
      .then(() => this.toast.show(status === 'used' ? `${row.name}: eaten. Nice.` : `${row.name}: binned.`))
      .catch((e) => this.toast.error(friendlyError(e)));
  }

  protected async cookTonight(title: string): Promise<void> {
    const uid = this.auth.user()?.uid;
    const past = this.pastMeals().find((m) => m.title.trim().toLowerCase() === title.toLowerCase());
    if (!uid || !past) return;
    this.meals.add(this.householdId(), uid, { date: this.today, slot: 'dinner', title: past.title, cookId: uid, ingredients: past.ingredients });
    this.pastMeals.update((list) => [{ ...past, id: 'new', date: this.today, slot: 'dinner' }, ...list]);
    this.toast.show(`${past.title} is on for tonight, and you're cooking.`);
  }
}
