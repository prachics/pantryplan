import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CATEGORIES, CATEGORY_LABELS, type Category, guessCategory } from '@shared/categories';
import { AuthService } from '../../core/auth.service';
import { friendlyError } from '../../core/errors';
import { groupItems } from '../../core/grouping';
import { HouseholdContext } from '../../core/household-context';
import { ListService } from '../../core/list.service';
import { shareKind, shareLabel, toggleSharer } from '../../core/sharing';
import { splitQuantity } from '../../core/meals.service';
import type { GroceryItem } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { Avatar } from '../../ui/avatar';
import { Icon } from '../../ui/icon';

@Component({
  selector: 'app-list-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Icon, Avatar, RouterLink],
  styles: `
    .fresh { animation: wash 1.6s ease-out, drop-in 220ms ease-out; }
    .row-drop { animation: drop-in 220ms ease-out; }
  `,
  template: `
    <main class="mx-auto max-w-3xl px-4 py-6 sm:py-10">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p class="eyebrow">{{ ctx.household()?.name }}</p>
          <h1 class="font-display text-3xl font-bold sm:text-4xl">The list</h1>
          <p class="mt-1 text-muted" data-testid="list-summary">
            @if (!loaded()) { Loading… }
            @else if (toBuy() === 0) { Nothing needed. Suspicious. }
            @else { {{ toBuy() }} {{ toBuy() === 1 ? 'thing' : 'things' }} to buy }
          </p>
        </div>
        <div class="flex items-center gap-2">
          <span class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold"
            [class]="offline() ? 'bg-saffron-100 text-ink' : 'bg-basil-50 text-basil-700'" data-testid="sync-status">
            @if (offline()) { <app-icon name="cloudOff" [size]="14" /> Offline, will sync }
            @else {
              <span class="relative flex size-2"><span class="absolute inline-flex size-full animate-ping rounded-full bg-basil-500 opacity-60"></span><span class="relative inline-flex size-2 rounded-full bg-basil-500"></span></span>
              Live
            }
          </span>
          @if (toBuy() > 0) {
            <a routerLink="../shop" class="btn-primary hidden sm:inline-flex"><app-icon name="cart" [size]="18" />
              {{ ctx.activeRun() ? (ctx.iAmShopping() ? 'Back to the shop' : 'Watch the run') : 'Go shopping' }}</a>
          }
        </div>
      </div>

      <!-- Smart add bar: "2 oat milk" fills the quantity, the shelf guesses itself -->
      <form class="card sticky top-[4.25rem] z-20 mt-6 flex items-center gap-2 p-2 lg:top-4" (ngSubmit)="add()">
        <label class="sr-only" for="item-name">Item</label>
        <input id="item-name" name="name" class="field min-w-0 flex-1 border-transparent" placeholder="Add, like 2 oat milk"
          maxlength="80" autocomplete="off" [(ngModel)]="text" (ngModelChange)="textChanged($event)" data-testid="add-item-name" />
        <button type="button" class="h-11 shrink-0 rounded-full px-3 text-sm font-semibold transition"
          [class]="addMine() ? 'bg-ink text-paper' : 'bg-paper text-muted hover:text-ink'"
          [attr.aria-pressed]="addMine()" [attr.aria-label]="addMine() ? 'Just for me' : 'For the house'" (click)="addMine.set(!addMine())"
          [attr.title]="addMine() ? 'Just for you: only you pay for it' : 'For the house: everyone splits it'" data-testid="add-item-mine">
          @if (addMine()) { Mine } @else { <app-icon name="home" [size]="16" class="inline -mt-0.5" /><span class="hidden sm:inline"> House</span> }
        </button>
        <label class="relative shrink-0">
          <span class="sr-only">Shelf</span>
          <select name="cat" class="h-11 max-w-[7.5rem] cursor-pointer appearance-none truncate rounded-full bg-paper pr-8 pl-3 text-sm font-semibold text-ink"
            [(ngModel)]="category" (ngModelChange)="categoryTouched = true" data-testid="add-item-shelf">
            @for (c of categories; track c) { <option [value]="c">{{ labels[c] }}</option> }
          </select>
          <app-icon name="chevronDown" [size]="14" class="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted" />
        </label>
        <button type="submit" class="btn-primary size-11 shrink-0 px-0" [disabled]="!text.trim()" aria-label="Add" data-testid="add-item">
          <app-icon name="plus" [size]="20" />
        </button>
      </form>
      @if (preview().quantity) {
        <p class="mt-2 px-2 text-xs text-muted">Adding <b>{{ preview().name }}</b>, quantity <b>{{ preview().quantity }}</b></p>
      }

      @if (loaded() && items().length === 0) {
        <div class="mt-10 px-6 py-12 text-center">
          <svg class="mx-auto" width="96" height="72" viewBox="0 0 96 72" fill="none" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <path d="M18 26h60l-6 36a6 6 0 0 1-6 5H30a6 6 0 0 1-6-5z" stroke="#256841" />
            <path d="M34 26c0-10 6-17 14-17s14 7 14 17" stroke="#256841" />
            <path d="M40 44h16" stroke="#e0563a" />
          </svg>
          <h2 class="mt-4 font-display text-xl font-bold">Nothing needed. Suspicious.</h2>
          <p class="mx-auto mt-1 max-w-sm text-sm text-muted">Add what the house needs. Everyone sees it the moment you press enter.</p>
        </div>
      }

      <!-- To buy: one receipt per shelf -->
      <div class="mt-6 space-y-5">
        @for (group of grouped().groups; track group.category) {
          <section class="receipt px-4" [attr.aria-label]="group.label">
            <h2 class="eyebrow flex items-center justify-between pt-1 pb-2">{{ group.label }} <span class="money">{{ group.items.length }}</span></h2>
            <ul>
              @for (item of group.items; track item.id) {
                <li class="group -mx-2 flex items-center gap-3 rounded-lg px-2 py-2" [class.fresh]="fresh().has(item.id)"
                  [style.--wash]="washOf(item)" data-testid="item">
                  <button type="button" class="grid size-8 shrink-0 place-items-center rounded-lg border-2 border-line text-transparent transition hover:border-basil-500 hover:text-basil-500"
                    (click)="toggle(item)" [attr.aria-label]="'Tick off ' + item.name">
                    <app-icon name="check" [size]="16" [stroke]="3" />
                  </button>
                  <div class="flex min-w-0 flex-1 items-baseline">
                    <span class="truncate font-medium">{{ item.name }}</span>
                    @if (item.addedBy === me()?.uid && kind(item) === 'house') {
                      <button type="button" class="ml-1.5 shrink-0 rounded-md p-1 text-muted opacity-60 hover:text-ink sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                        (click)="openPicker(item)" [attr.aria-expanded]="picking() === item.id"
                        [attr.aria-label]="'Who is ' + item.name + ' for? Now: the whole house'" data-testid="item-share">
                        <app-icon name="users" [size]="15" />
                      </button>
                    } @else if (item.addedBy === me()?.uid) {
                      <button type="button" class="ml-2 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold transition"
                        [class]="chipClass(item)" (click)="openPicker(item)" [attr.aria-expanded]="picking() === item.id"
                        [attr.aria-label]="'Who is ' + item.name + ' for? Now: ' + label(item)" data-testid="item-share">{{ label(item) }}</button>
                    } @else if (kind(item) !== 'house') {
                      <span class="ml-2 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold" [class]="chipClass(item)"
                        data-testid="item-share">{{ label(item) }}</span>
                    }
                    <span class="leader"></span>
                    <span class="money shrink-0 text-sm text-muted">{{ item.quantity || '1' }}</span>
                  </div>
                  <app-avatar [name]="ctx.realName(item.addedBy, item.addedByName)" [color]="ctx.colorOf(item.addedBy)" [size]="22"
                    [attr.title]="'Added by ' + ctx.nameOf(item.addedBy, item.addedByName) + (item.mealId ? ', for a planned meal' : '')" />
                  @if (item.pending) { <span class="sr-only">saving</span><span class="size-1.5 rounded-full bg-saffron-500" title="Saving…"></span> }
                  <button type="button" class="rounded-lg p-1.5 text-muted opacity-60 hover:bg-tomato-50 hover:text-tomato-600 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                    (click)="remove(item)" [attr.aria-label]="'Delete ' + item.name">
                    <app-icon name="trash" [size]="17" />
                  </button>
                </li>
                @if (picking() === item.id) {
                  <li class="row-drop -mx-2 mb-2 rounded-xl bg-paper px-3 py-3" data-testid="share-picker">
                    <p class="text-xs font-semibold text-muted">Who's it for? They split what it costs.</p>
                    <div class="mt-2 flex flex-wrap gap-2">
                      <button type="button" class="rounded-full px-3 py-1.5 text-sm font-semibold ring-1 ring-line"
                        [class.bg-ink]="item.sharers.length === 0" [class.text-paper]="item.sharers.length === 0"
                        [attr.aria-pressed]="item.sharers.length === 0" (click)="setSharers(item, [])">Whole house</button>
                      @for (r of ctx.roommates(); track r.uid) {
                        <button type="button" class="inline-flex items-center gap-1.5 rounded-full py-1 pr-3 pl-1 text-sm font-semibold ring-1 ring-line"
                          [style.background]="item.sharers.includes(r.uid) ? r.color : null"
                          [class.text-white]="item.sharers.includes(r.uid)"
                          [attr.aria-pressed]="item.sharers.includes(r.uid)" (click)="setSharers(item, toggle1(item.sharers, r.uid))">
                          <app-avatar [name]="r.name" [color]="r.color" [size]="22" /> {{ r.isMe ? 'Me' : r.name }}
                        </button>
                      }
                      <button type="button" class="btn-ghost ml-auto py-1.5 text-sm" (click)="picking.set(null)">Done</button>
                    </div>
                  </li>
                }
              }
            </ul>
          </section>
        }
      </div>

      @if (grouped().done.length) {
        <section class="mt-8" aria-label="In the basket">
          <div class="flex items-center justify-between">
            <h2 class="eyebrow">In the basket ({{ grouped().done.length }})</h2>
            <button type="button" class="btn-ghost -mr-2 text-tomato-600" (click)="clearChecked()" data-testid="clear-checked">Clear ticked</button>
          </div>
          <ul class="receipt mt-2 px-4">
            @for (item of grouped().done; track item.id) {
              <li class="row-drop flex items-center gap-3 py-2" data-testid="done-item">
                <button type="button" class="grid size-8 shrink-0 place-items-center rounded-lg bg-basil-500 text-white"
                  (click)="toggle(item)" [attr.aria-label]="'Put back ' + item.name">
                  <app-icon name="check" [size]="16" [stroke]="3" />
                </button>
                <span class="isolate min-w-0 flex-1 truncate"><span class="struck">{{ item.name }}</span>
                  @if (kind(item) !== 'house') { <span class="ml-1 text-xs text-muted">({{ label(item) }})</span> }</span>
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
  protected readonly ctx = inject(HouseholdContext);

  readonly householdId = input.required<string>();

  protected readonly categories = CATEGORIES;
  protected readonly labels = CATEGORY_LABELS;
  protected readonly me = this.auth.user;

  protected readonly items = signal<GroceryItem[]>([]);
  protected readonly loaded = signal(false);
  protected readonly offline = signal(false);
  protected readonly fresh = signal(new Set<string>());
  protected readonly grouped = computed(() => groupItems(this.items()));
  protected readonly toBuy = computed(() => this.items().filter((i) => !i.checked).length);

  protected readonly addMine = signal(false);
  protected readonly picking = signal<string | null>(null);
  protected readonly toggle1 = toggleSharer;
  protected text = '';
  protected readonly preview = signal(splitQuantity(''));
  protected category: Category = 'other';
  protected categoryTouched = false;

  constructor() {
    let stop: (() => void) | undefined;
    inject(DestroyRef).onDestroy(() => stop?.());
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

  protected textChanged(value: string): void {
    const parsed = splitQuantity(value);
    this.preview.set(parsed);
    if (!this.categoryTouched) this.category = guessCategory(parsed.name);
  }

  protected add(): void {
    const user = this.me();
    const { name, quantity } = splitQuantity(this.text);
    if (!user || !name) return;
    this.list.add(this.householdId(), user, name, quantity, this.category, this.addMine() ? [user.uid] : []);
    navigator.vibrate?.(8);
    this.text = '';
    this.preview.set(splitQuantity(''));
    this.category = 'other';
    this.categoryTouched = false;
    document.getElementById('item-name')?.focus();
  }

  protected toggle(item: GroceryItem): void {
    const user = this.me();
    if (!user) return;
    navigator.vibrate?.(8);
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
    const name = this.ctx.nameOf(item.checkedBy);
    return name === 'You' ? 'by you' : `by ${name}`;
  }

  protected kind(item: GroceryItem) {
    return shareKind(item);
  }

  protected label(item: GroceryItem): string {
    return shareLabel(item, this.me()?.uid ?? '', (uid) => this.ctx.realName(uid, 'Someone').split(' ')[0]);
  }

  protected chipClass(item: GroceryItem): string {
    const kind = this.kind(item);
    if (kind === 'house') return 'bg-paper text-muted hover:text-ink';
    if (kind === 'mine') return 'bg-ink text-paper';
    return 'bg-saffron-100 text-ink';
  }

  protected openPicker(item: GroceryItem): void {
    this.picking.set(this.picking() === item.id ? null : item.id);
  }

  protected setSharers(item: GroceryItem, sharers: string[]): void {
    this.list.setSharers(this.householdId(), item, sharers).catch((e) => this.toast.error(friendlyError(e)));
  }

  protected washOf(item: GroceryItem): string {
    return `color-mix(in srgb, ${this.ctx.colorOf(item.addedBy)} 22%, transparent)`;
  }

  private flash(ids: string[]): void {
    this.fresh.update((s) => new Set([...s, ...ids]));
    setTimeout(() => this.fresh.update((s) => new Set([...s].filter((id) => !ids.includes(id)))), 1800);
  }
}
