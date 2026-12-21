import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { guessCategory } from '@shared/categories';
import { AuthService } from '../../core/auth.service';
import { friendlyError } from '../../core/errors';
import { groupItems } from '../../core/grouping';
import { HouseholdContext } from '../../core/household-context';
import { ListService } from '../../core/list.service';
import { RunsService } from '../../core/runs.service';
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
              <button type="button" class="btn-primary h-13 flex-1 text-base" (click)="finish()" [disabled]="done() === 0 || busy()" data-testid="finish-shop">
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
