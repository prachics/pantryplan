import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CATEGORIES, CATEGORY_LABELS, type Category, guessCategory } from '@shared/categories';
import { AuthService } from '../../core/auth.service';
import { friendlyError } from '../../core/errors';
import { groupItems } from '../../core/grouping';
import { HouseholdsService } from '../../core/households.service';
import { ListService } from '../../core/list.service';
import type { GroceryItem } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { Icon } from '../../ui/icon';

@Component({
  selector: 'app-list-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Icon],
  styles: `
    @keyframes arrive { from { background-color: var(--color-saffron-100); } to { background-color: transparent; } }
    .fresh { animation: arrive 2.4s ease-out; }
  `,
  template: `
    <main class="mx-auto max-w-3xl px-4 py-6 sm:py-10">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 class="font-display text-3xl font-bold">Grocery list</h1>
          <p class="mt-1 text-muted" data-testid="list-summary">
            @if (!loaded()) { Loading… }
            @else if (toBuy() === 0) { Nothing to buy right now. }
            @else { {{ toBuy() }} {{ toBuy() === 1 ? 'thing' : 'things' }} to buy }
          </p>
        </div>
        <span class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
          [class]="offline() ? 'bg-saffron-100 text-ink' : 'bg-basil-50 text-basil-700'" data-testid="sync-status">
          @if (offline()) {
            <app-icon name="cloudOff" [size]="14" /> Offline: changes will sync
          } @else {
            <span class="relative flex size-2"><span class="absolute inline-flex size-full animate-ping rounded-full bg-basil-500 opacity-60"></span><span class="relative inline-flex size-2 rounded-full bg-basil-500"></span></span>
            Live
          }
        </span>
      </div>

      <!-- Add an item -->
      <form class="card mt-6 flex flex-wrap gap-2 p-2 sm:flex-nowrap" (ngSubmit)="add()">
        <label class="sr-only" for="item-name">Item</label>
        <input id="item-name" name="name" class="field min-w-0 basis-full border-transparent sm:flex-[3] sm:basis-auto" placeholder="Add an item, like oat milk"
          maxlength="80" autocomplete="off" [(ngModel)]="name" (ngModelChange)="nameChanged($event)" data-testid="add-item-name" />
        <label class="sr-only" for="item-qty">Quantity</label>
        <input id="item-qty" name="qty" class="field w-24 flex-1 border-transparent bg-paper sm:w-28 sm:flex-none" placeholder="Qty"
          maxlength="30" autocomplete="off" [(ngModel)]="quantity" />
        <label class="sr-only" for="item-cat">Category</label>
        <select id="item-cat" name="cat" class="field w-auto flex-1 border-transparent bg-paper sm:flex-none" [(ngModel)]="category" (ngModelChange)="categoryTouched = true">
          @for (c of categories; track c) {
            <option [value]="c">{{ labels[c] }}</option>
          }
        </select>
        <button type="submit" class="btn-primary w-full sm:w-auto" [disabled]="!name.trim()" data-testid="add-item">
          <app-icon name="plus" [size]="18" /> Add
        </button>
      </form>

      @if (loaded() && items().length === 0) {
        <div class="mt-10 rounded-2xl border-2 border-dashed border-line px-6 py-14 text-center">
          <span class="mx-auto grid size-14 place-items-center rounded-2xl bg-basil-50 text-basil-600"><app-icon name="cart" [size]="28" /></span>
          <h2 class="mt-4 text-lg font-semibold">Your list is empty</h2>
          <p class="mx-auto mt-1 max-w-sm text-sm text-muted">Add what the house needs. Everyone in the household sees it instantly, on any device.</p>
        </div>
      }

      <!-- To buy, grouped by shelf -->
      <div class="mt-6 space-y-4">
        @for (group of grouped().groups; track group.category) {
          <section class="card overflow-hidden" [attr.aria-label]="group.label">
            <h2 class="eyebrow border-b border-line bg-paper/60 px-4 py-2.5">{{ group.label }}</h2>
            <ul class="divide-y divide-line">
              @for (item of group.items; track item.id) {
                <li class="group flex items-center gap-3 px-4 py-2.5" [class.fresh]="fresh().has(item.id)" data-testid="item">
                  <button type="button" class="grid size-7 shrink-0 place-items-center rounded-lg border-2 border-line text-transparent transition hover:border-basil-500 hover:text-basil-500"
                    (click)="toggle(item)" [attr.aria-label]="'Tick off ' + item.name">
                    <app-icon name="check" [size]="16" [stroke]="3" />
                  </button>
                  <div class="min-w-0 flex-1">
                    <p class="truncate font-medium">
                      {{ item.name }}
                      @if (item.quantity) { <span class="ml-1 font-normal text-muted">· {{ item.quantity }}</span> }
                    </p>
                    <p class="text-xs text-muted">
                      {{ item.addedBy === me()?.uid ? 'You' : item.addedByName }}
                      @if (item.mealId) { · for a planned meal }
                      @if (item.pending) { · saving… }
                    </p>
                  </div>
                  <button type="button" class="rounded-lg p-2 text-muted opacity-60 hover:bg-tomato-50 hover:text-tomato-600 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                    (click)="remove(item)" [attr.aria-label]="'Delete ' + item.name">
                    <app-icon name="trash" [size]="18" />
                  </button>
                </li>
              }
            </ul>
          </section>
        }
      </div>

      <!-- Already in the basket -->
      @if (grouped().done.length) {
        <section class="mt-8" aria-label="In the basket">
          <div class="flex items-center justify-between">
            <h2 class="eyebrow">In the basket ({{ grouped().done.length }})</h2>
            <button type="button" class="btn-ghost -mr-2 text-tomato-600" (click)="clearChecked()" data-testid="clear-checked">Clear ticked</button>
          </div>
          <ul class="card mt-2 divide-y divide-line">
            @for (item of grouped().done; track item.id) {
              <li class="flex items-center gap-3 px-4 py-2.5" data-testid="done-item">
                <button type="button" class="grid size-7 shrink-0 place-items-center rounded-lg bg-basil-500 text-white"
                  (click)="toggle(item)" [attr.aria-label]="'Put back ' + item.name">
                  <app-icon name="check" [size]="16" [stroke]="3" />
                </button>
                <p class="min-w-0 flex-1 truncate text-muted line-through">{{ item.name }}</p>
                <span class="text-xs text-muted">{{ whoTicked(item) }}</span>
              </li>
            }
          </ul>
        </section>
      }
    </main>
  `,
})
export class ListPage {
  private readonly list = inject(ListService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly households = inject(HouseholdsService);

  readonly householdId = input.required<string>();

  protected readonly categories = CATEGORIES;
  protected readonly labels = CATEGORY_LABELS;
  protected readonly me = this.auth.user;

  protected readonly items = signal<GroceryItem[]>([]);
  protected readonly loaded = signal(false);
  protected readonly offline = signal(false);
  /** Items that just arrived from someone else, briefly highlighted. */
  protected readonly fresh = signal(new Set<string>());

  protected readonly grouped = computed(() => groupItems(this.items()));
  protected readonly toBuy = computed(() => this.items().filter((i) => !i.checked).length);

  protected name = '';
  protected quantity = '';
  protected category: Category = 'other';
  protected categoryTouched = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    let stop: (() => void) | undefined;
    destroyRef.onDestroy(() => stop?.());

    // Re-subscribe whenever the household in the URL changes.
    effect(() => {
      const id = this.householdId();
      untracked(() => {
        stop?.();
        this.loaded.set(false);
        this.items.set([]);
        let known: Set<string> | null = null;
        stop = this.list.watch(
          id,
          ({ items, fromCache }) => {
            const uid = this.me()?.uid;
            if (known) {
              const arrived = items.filter((i) => !known!.has(i.id) && i.addedBy !== uid).map((i) => i.id);
              if (arrived.length) this.flash(arrived);
            }
            known = new Set(items.map((i) => i.id));
            this.items.set(items);
            this.offline.set(fromCache && !navigator.onLine);
            this.loaded.set(true);
          },
          (e) => this.toast.error(friendlyError(e)),
        );
      });
    });
  }

  protected nameChanged(value: string): void {
    if (!this.categoryTouched) this.category = guessCategory(value);
  }

  protected add(): void {
    const user = this.me();
    if (!user || !this.name.trim()) return;
    this.list.add(this.householdId(), user, this.name, this.quantity, this.category);
    this.name = '';
    this.quantity = '';
    this.category = 'other';
    this.categoryTouched = false;
    document.getElementById('item-name')?.focus();
  }

  protected toggle(item: GroceryItem): void {
    const user = this.me();
    if (!user) return;
    this.list.setChecked(this.householdId(), user, item, !item.checked).catch((e) => this.toast.error(friendlyError(e)));
  }

  protected remove(item: GroceryItem): void {
    this.list.remove(this.householdId(), item).catch((e) => this.toast.error(friendlyError(e)));
  }

  protected clearChecked(): void {
    const count = this.grouped().done.length;
    this.list
      .clearChecked(this.householdId(), this.items())
      .then(() => this.toast.show(`Cleared ${count} ticked ${count === 1 ? 'item' : 'items'}.`))
      .catch((e) => this.toast.error(friendlyError(e)));
  }

  protected whoTicked(item: GroceryItem): string {
    if (!item.checkedBy) return '';
    if (item.checkedBy === this.me()?.uid) return 'by you';
    const household = this.households.households().find((h) => h.id === this.householdId());
    return `by ${household?.members[item.checkedBy]?.name ?? 'a roommate'}`;
  }

  private flash(ids: string[]): void {
    this.fresh.update((s) => new Set([...s, ...ids]));
    setTimeout(() => this.fresh.update((s) => new Set([...s].filter((id) => !ids.includes(id)))), 2500);
  }
}
