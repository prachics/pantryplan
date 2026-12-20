import { afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, Injector, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { guessCategory } from '@shared/categories';
import { AuthService } from '../../core/auth.service';
import { friendlyError } from '../../core/errors';
import { groupItems } from '../../core/grouping';
import { HouseholdContext } from '../../core/household-context';
import { ListService } from '../../core/list.service';
import { RunsService } from '../../core/runs.service';
import { MoneyService } from '../../core/money.service';
import { payers, shareKind, shareLabel } from '../../core/sharing';
import { parseAmount, splitBill } from '@shared/money';
import { splitQuantity } from '../../core/meals.service';
import type { GroceryItem } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import { Avatar } from '../../ui/avatar';
import { Icon } from '../../ui/icon';

/** In-the-shop mode: big tick targets in aisle order, thumb-reachable controls, no tab bar. */
@Component({
  selector: 'app-shop-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, Icon, Avatar, RouterLink],
  styles: `
    .fresh { animation: wash 1.6s ease-out, drop-in 220ms ease-out; }
    .late { box-shadow: inset 3px 0 0 var(--color-saffron-500); }
  `,
  template: `
    <div class="flex min-h-dvh flex-col bg-paper">
      <header class="sticky top-0 z-20 border-b border-line bg-paper/95 px-4 pt-3 pb-3 backdrop-blur">
        <div class="mx-auto flex max-w-xl items-center gap-3">
          <a routerLink="../today" class="btn-ghost -ml-2 px-2" aria-label="Leave shop mode"><app-icon name="x" /></a>
          <div class="min-w-0 flex-1">
            <p class="eyebrow" data-testid="shop-who">
              @if (watching(); as run) { {{ ctx.realName(run.shopperId, run.shopperName) }} is shopping · live }
              @else { Shopping for {{ ctx.household()?.name }} }
            </p>
            <p class="font-display text-xl font-bold" data-testid="shop-progress">{{ done() }} of {{ total() }} in the basket</p>
          </div>
          @if (watching(); as run) {
            <app-avatar [name]="ctx.realName(run.shopperId, run.shopperName)" [color]="ctx.colorOf(run.shopperId)" [size]="36" state="shop" />
          } @else {
            <app-avatar [name]="me()?.name ?? '?'" [color]="ctx.colorOf(me()?.uid)" [size]="36" [state]="ctx.iAmShopping() ? 'shop' : 'home'" />
          }
        </div>
        <div class="mx-auto mt-3 h-2.5 max-w-xl overflow-hidden rounded-full bg-line" role="progressbar" [attr.aria-valuenow]="done()" [attr.aria-valuemax]="total()" aria-label="Shopping progress">
          <div class="h-full rounded-full bg-basil-500 transition-[width] duration-300" [style.width.%]="percent()"></div>
        </div>
      </header>

      <main class="mx-auto w-full max-w-xl flex-1 px-4 pt-4 pb-40">
        @if (loaded() && total() === 0) {
          <div class="py-16 text-center">
            <h1 class="font-display text-2xl font-bold">The list is empty</h1>
            <p class="mt-1 text-muted">Add what you need below, or head home.</p>
          </div>
        }
        @for (group of grouped().groups; track group.category) {
          <section class="mb-5" [attr.aria-label]="group.label">
            <h2 class="eyebrow mb-2">{{ group.label }}</h2>
            <ul class="receipt px-3">
              @for (item of group.items; track item.id) {
                <li [class.fresh]="fresh().has(item.id)" [class.late]="isLate(item)" [style.--wash]="'color-mix(in srgb, ' + ctx.colorOf(item.addedBy) + ' 25%, transparent)'" class="rounded-lg">
                  <button type="button" class="flex w-full items-center gap-4 rounded-lg px-2 py-3.5 text-left enabled:active:bg-basil-50 disabled:cursor-default"
                    (click)="toggle(item)" [disabled]="!!watching()" [attr.aria-label]="'Tick off ' + item.name" data-testid="shop-item">
                    <span class="grid size-9 shrink-0 place-items-center rounded-xl border-2 border-line"></span>
                    <span class="min-w-0 flex-1">
                      <span class="flex items-center gap-2">
                        <span class="truncate text-lg font-semibold">{{ item.name }}</span>
                        @if (isLate(item)) {
                          <span class="shrink-0 rounded-full bg-saffron-100 px-2 py-0.5 text-[11px] font-bold text-ink" data-testid="late-tag">Just added</span>
                        }
                      </span>
                      <span class="text-sm text-muted">{{ item.quantity || '1' }} · {{ ctx.nameOf(item.addedBy, item.addedByName) }}</span>
                    </span>
                  </button>
                </li>
              }
            </ul>
          </section>
        }
        @if (grouped().done.length) {
          <section aria-label="In the basket">
            <h2 class="eyebrow mb-2">In the basket</h2>
            <ul class="space-y-1">
              @for (item of grouped().done; track item.id) {
                <li>
                  <button type="button" class="flex w-full items-center gap-4 rounded-lg px-2 py-2 text-left" (click)="toggle(item)" [disabled]="!!watching()" [attr.aria-label]="'Put back ' + item.name">
                    <span class="grid size-9 shrink-0 place-items-center rounded-xl bg-basil-500 text-white"><app-icon name="check" [size]="18" [stroke]="3" /></span>
                    <span class="isolate truncate"><span class="struck">{{ item.name }}</span></span>
                  </button>
                </li>
              }
            </ul>
          </section>
        }
      </main>

      @if (checkingOut()) {
        <div class="fixed inset-0 z-40 bg-ink/40 backdrop-blur-[2px]" (click)="checkingOut.set(false)" aria-hidden="true"></div>
        <section class="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[92dvh] max-w-xl overflow-y-auto rounded-t-3xl bg-card px-5 pt-5 pb-[calc(env(safe-area-inset-bottom)+20px)] shadow-2xl"
          role="dialog" aria-modal="true" aria-labelledby="checkout-title" data-testid="checkout">
          <div class="mx-auto mb-4 h-1.5 w-10 rounded-full bg-line"></div>
          <h2 id="checkout-title" class="font-display text-2xl font-bold">Split the bill</h2>
          <p class="text-sm text-muted">{{ done() }} {{ done() === 1 ? 'thing' : 'things' }} in the basket. Type what you paid and we'll work out who owes what.</p>

          <label class="mt-5 block">
            <span class="text-sm font-semibold">Total on the receipt</span>
            <span class="mt-1 flex items-center rounded-2xl border-2 border-line bg-paper px-4 focus-within:border-basil-500">
              <span class="money text-2xl text-muted">{{ symbol() }}</span>
              <input class="money h-16 w-full bg-transparent px-2 text-3xl font-bold outline-none" inputmode="decimal" autocomplete="off"
                placeholder="0" [ngModel]="totalText()" (ngModelChange)="totalText.set($event)" data-testid="checkout-total" aria-label="Total on the receipt" />
            </span>
          </label>

          @if (special().length) {
            <div class="mt-5">
              <p class="text-sm font-semibold">Not for everyone</p>
              <p class="text-xs text-muted">Add a price to charge it only to its people. Leave it blank and it takes an even slice of the rest.</p>
              <ul class="mt-2 divide-y divide-line rounded-2xl border border-line">
                @for (item of special(); track item.id) {
                  <li class="flex items-center gap-3 px-3 py-2">
                    <span class="min-w-0 flex-1">
                      <span class="block truncate font-medium">{{ item.name }}</span>
                      <span class="text-xs text-muted">{{ chip(item) }}</span>
                    </span>
                    <span class="flex w-28 items-center rounded-xl border border-line bg-paper px-2">
                      <span class="text-sm text-muted">{{ symbol() }}</span>
                      <input class="money h-10 w-full bg-transparent px-1 text-right outline-none" inputmode="decimal" placeholder="—"
                        [ngModel]="prices()[item.id] ?? ''" (ngModelChange)="setPrice(item.id, $event)" [attr.aria-label]="'Price of ' + item.name"
                        data-testid="checkout-price" />
                    </span>
                  </li>
                }
              </ul>
            </div>
          }

          <div class="receipt mt-5 px-4 pb-2" aria-live="polite" data-testid="checkout-preview">
            <p class="eyebrow pt-1 pb-2">Each person's share</p>
            @if (preview(); as p) {
              @if (p.error) { <p class="pb-2 text-sm text-tomato-600">{{ p.error }}</p> }
              @for (row of p.rows; track row.uid) {
                <div class="flex items-baseline py-1.5">
                  <span class="font-medium">{{ row.name }}</span><span class="leader"></span>
                  <span class="money font-semibold">{{ ctx.money(row.cents) }}</span>
                </div>
              }
            } @else {
              <p class="pb-2 text-sm text-muted">Type the total to see the split.</p>
            }
          </div>

          <button type="button" class="btn-primary mt-5 h-13 w-full text-base" (click)="checkout()" [disabled]="!canSplit() || busy()" data-testid="checkout-split">
            @if (totalCents(); as t) { Split {{ ctx.money(t) }} } @else { Split the bill }
          </button>
          <button type="button" class="btn-ghost mt-2 w-full text-sm" (click)="finish()" [disabled]="busy()" data-testid="checkout-skip">
            No receipt? Just clear the basket
          </button>
        </section>
      }

      <footer class="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card/95 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+12px)] backdrop-blur">
        <div class="mx-auto flex max-w-xl flex-col gap-2">
          <form class="flex gap-2" (ngSubmit)="add()">
            <label class="sr-only" for="shop-add">Add something you spotted</label>
            <input id="shop-add" name="add" class="field" placeholder="Spotted something? Add it" autocomplete="off" maxlength="80" [(ngModel)]="text" data-testid="shop-add" />
            <button type="submit" class="btn-secondary px-3" [disabled]="!text.trim()" aria-label="Add"><app-icon name="plus" /></button>
          </form>
          @if (ctx.iAmShopping()) {
            <div class="flex gap-2">
              <button type="button" class="btn-ghost h-13 shrink-0 text-sm" (click)="stop()" [disabled]="busy()" data-testid="stop-run">Stop</button>
              <button type="button" class="btn-primary h-13 flex-1 text-base" (click)="openCheckout()" [disabled]="done() === 0 || busy()" data-testid="finish-shop">
                Done shopping · {{ done() }} {{ done() === 1 ? 'item' : 'items' }}
              </button>
            </div>
          } @else if (watching()) {
            <p class="py-2 text-center text-sm text-muted" data-testid="watching-note">You're watching live. Anything you add pops up on their phone.</p>
          } @else {
            <button type="button" class="btn-primary h-13 text-base" (click)="start()" [disabled]="busy()" data-testid="start-run">
              <app-icon name="cart" [size]="20" /> I'm at the shop
            </button>
            <p class="text-center text-xs text-muted">The house sees you're out, and can add last-minute things.</p>
          }
        </div>
      </footer>
    </div>
  `,
})
export class ShopPage {
  private readonly list = inject(ListService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly runs = inject(RunsService);
  private readonly money = inject(MoneyService);
  private readonly injector = inject(Injector);
  protected readonly ctx = inject(HouseholdContext);

  readonly householdId = input.required<string>();
  protected readonly me = this.auth.user;
  protected readonly items = signal<GroceryItem[]>([]);
  protected readonly loaded = signal(false);
  protected readonly fresh = signal(new Set<string>());
  protected readonly grouped = computed(() => groupItems(this.items()));
  protected readonly total = computed(() => this.items().length);
  protected readonly done = computed(() => this.items().filter((i) => i.checked).length);
  protected readonly percent = computed(() => (this.total() ? (100 * this.done()) / this.total() : 0));
  protected text = '';
  protected readonly busy = signal(false);
  protected readonly checkingOut = signal(false);
  protected readonly totalText = signal('');
  protected readonly prices = signal<Record<string, string>>({});
  protected readonly totalCents = computed(() => parseAmount(this.totalText()));
  protected readonly basket = computed(() => this.items().filter((i) => i.checked));
  protected readonly special = computed(() => this.basket().filter((i) => shareKind(i) !== 'house'));
  protected readonly symbol = computed(() => ({ INR: '₹', USD: '$', EUR: '€', GBP: '£' })[this.ctx.currency()]);

  /** A preview only: the Cloud Function does the real split, with the same maths. */
  protected readonly preview = computed(() => {
    const total = this.totalCents();
    const members = this.ctx.household()?.memberIds ?? [];
    if (!total || !members.length) return null;
    const priced = this.pricedCents();
    if (priced === null) return { rows: [], error: 'Prices need to be amounts, like 250 or 99.50.' };
    try {
      const { owed } = splitBill(
        total,
        this.basket().map((i) => ({
          id: i.id,
          name: i.name,
          payers: payers(i, members).length ? payers(i, members) : members,
          ...(priced[i.id] !== undefined ? { priceCents: priced[i.id] } : {}),
        })),
      );
      const rows = members
        .filter((uid) => owed[uid])
        .map((uid) => ({ uid, name: this.ctx.short(uid), cents: owed[uid] ?? 0 }));
      return { rows, error: '' };
    } catch (e) {
      return { rows: [], error: (e as Error).message };
    }
  });
  protected readonly canSplit = computed(() => Boolean(this.preview() && !this.preview()?.error));

  /** The typed prices in cents, or null if one of them isn't an amount. */
  private pricedCents(): Record<string, number> | null {
    const out: Record<string, number> = {};
    for (const [id, text] of Object.entries(this.prices())) {
      if (!text.trim()) continue;
      const cents = text.trim() === '0' ? 0 : parseAmount(text);
      if (cents === null) return null;
      if (this.special().some((i) => i.id === id)) out[id] = cents;
    }
    return out;
  }

  protected chip(item: GroceryItem): string {
    return shareLabel(item, this.me()?.uid ?? '', (uid) => this.ctx.short(uid));
  }

  protected setPrice(id: string, text: string): void {
    this.prices.update((p) => ({ ...p, [id]: text }));
  }

  protected openCheckout(): void {
    this.checkingOut.set(true);
    // Focus the total as soon as the sheet is drawn, so the number pad comes up.
    afterNextRender(() => document.querySelector<HTMLInputElement>('[data-testid=checkout-total]')?.focus(), { injector: this.injector });
  }

  protected async checkout(): Promise<void> {
    const run = this.ctx.activeRun();
    const total = this.totalCents();
    const priced = this.pricedCents();
    if (!run || !total || !priced) return;
    this.busy.set(true);
    try {
      const { owed } = await this.money.checkout(this.householdId(), run.id, total, priced);
      const people = Object.keys(owed).length;
      this.toast.show(`Split ${this.ctx.money(total)} between ${people} ${people === 1 ? 'person' : 'people'}.`);
      await this.router.navigate(['/h', this.householdId(), 'money']);
    } catch (e) {
      this.toast.error(friendlyError(e));
    } finally {
      this.busy.set(false);
    }
  }
  /** Someone else's run that we're following. */
  protected readonly watching = computed(() => (this.ctx.iAmShopping() ? null : this.ctx.activeRun()));

  /** Added after the run started, by someone other than the shopper: worth a second look. */
  protected isLate(item: GroceryItem): boolean {
    const run = this.ctx.activeRun();
    if (!run || item.addedBy === run.shopperId) return false;
    return item.createdAt === null || item.createdAt > run.startedAt;
  }

  constructor() {
    let stop: (() => void) | undefined;
    inject(DestroyRef).onDestroy(() => stop?.());
    effect(() => {
      const id = this.householdId();
      untracked(() => {
        stop?.();
        let known: Set<string> | null = null;
        stop = this.list.watch(
          id,
          ({ items }) => {
            if (known) {
              const arrived = items.filter((i) => !known!.has(i.id) && i.addedBy !== this.me()?.uid).map((i) => i.id);
              if (arrived.length) {
                this.fresh.update((s) => new Set([...s, ...arrived]));
                navigator.vibrate?.([8, 40, 8]);
                setTimeout(() => this.fresh.update((s) => new Set([...s].filter((x) => !arrived.includes(x)))), 1800);
              }
            }
            known = new Set(items.map((i) => i.id));
            this.items.set(items);
            this.loaded.set(true);
          },
          (e) => this.toast.error(friendlyError(e)),
        );
      });
    });
  }

  protected toggle(item: GroceryItem): void {
    const user = this.me();
    if (!user || this.watching()) return;
    navigator.vibrate?.(8);
    this.list.setChecked(this.householdId(), user, item, !item.checked).catch((e) => this.toast.error(friendlyError(e)));
  }

  protected add(): void {
    const user = this.me();
    const { name, quantity } = splitQuantity(this.text);
    if (!user || !name) return;
    this.list.add(this.householdId(), user, name, quantity, guessCategory(name));
    this.text = '';
  }

  protected async start(): Promise<void> {
    this.busy.set(true);
    try {
      await this.runs.start(this.householdId());
      navigator.vibrate?.(12);
    } catch (e) {
      this.toast.error(friendlyError(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected async stop(): Promise<void> {
    const run = this.ctx.activeRun();
    if (!run) return;
    this.busy.set(true);
    try {
      await this.runs.cancel(this.householdId(), run.id);
      this.toast.show('Shop run stopped. Ticked items stay ticked.');
    } catch (e) {
      this.toast.error(friendlyError(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected async finish(): Promise<void> {
    const count = this.done();
    const run = this.ctx.activeRun();
    this.busy.set(true);
    try {
      await this.list.clearChecked(this.householdId(), this.items());
      if (run) await this.runs.cancel(this.householdId(), run.id);
      this.toast.show(`Nice. ${count} ${count === 1 ? 'thing' : 'things'} bought.`);
      await this.router.navigate(['/h', this.householdId(), 'today']);
    } catch (e) {
      this.toast.error(friendlyError(e));
    } finally {
      this.busy.set(false);
    }
  }
}
