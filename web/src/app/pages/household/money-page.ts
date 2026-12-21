import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CURRENCIES, type Currency, parseAmount, settleUp, type Transfer } from '@shared/money';
import { AuthService } from '../../core/auth.service';
import { friendlyError } from '../../core/errors';
import { HouseholdContext } from '../../core/household-context';
import type { LedgerEntry } from '../../core/models';
import { MoneyService, newPaymentKey } from '../../core/money.service';
import { ToastService } from '../../core/toast.service';
import { Avatar } from '../../ui/avatar';
import { ExpenseSheet } from '../../ui/expense-sheet';
import { Icon } from '../../ui/icon';

/** Balances, the fewest payments to settle up, and the receipt history. */
@Component({
  selector: 'app-money-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Avatar, Icon, FormsModule, ExpenseSheet],
  styles: `
    .stamp { animation: stamp 420ms cubic-bezier(.2,.9,.3,1.4) both; }
  `,
  template: `
    <main class="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      <p class="eyebrow">{{ ctx.household()?.name }}</p>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h1 class="font-display text-3xl font-bold sm:text-4xl">House money</h1>
        <button type="button" class="btn-primary" (click)="adding.set(true)" data-testid="add-expense"><app-icon name="plus" [size]="18" /> Add expense</button>
      </div>
      <p class="mt-1 text-muted" data-testid="my-balance">
        @if (ctx.myBalance() > 0) { The house owes you <b class="money text-basil-700">{{ ctx.money(ctx.myBalance()) }}</b>. }
        @else if (ctx.myBalance() < 0) { You owe the house <b class="money text-tomato-600">{{ ctx.money(-ctx.myBalance()) }}</b>. }
        @else { You're all square. }
      </p>

      <div class="mt-6 grid gap-4 lg:grid-cols-[1fr_1.2fr]">
        <div class="space-y-4">
          <section class="card p-5" aria-label="Balances">
            <h2 class="eyebrow mb-3">Balances</h2>
            <ul class="space-y-3">
              @for (r of ctx.roommates(); track r.uid) {
                <li class="flex items-center gap-3" data-testid="balance">
                  <app-avatar [name]="r.name" [color]="r.color" [size]="32" />
                  <span class="min-w-0 flex-1 truncate font-medium">{{ r.isMe ? 'You' : r.name }}</span>
                  <span class="money font-semibold" [class]="tone(bal(r.uid))">
                    {{ bal(r.uid) > 0 ? '+' : bal(r.uid) < 0 ? '−' : '' }}{{ ctx.money(abs(bal(r.uid))) }}
                  </span>
                </li>
              }
            </ul>
            <div class="mt-4 h-2 overflow-hidden rounded-full bg-line" aria-hidden="true">
              <div class="h-full bg-basil-500" [style.width.%]="squarePercent()"></div>
            </div>
            <p class="mt-1 text-xs text-muted">Plus means the house owes them. It always adds up to zero.</p>
          </section>

          <section class="receipt px-5 pb-3" aria-label="Settle up">
            <h2 class="eyebrow pt-1 pb-2">Settle up</h2>
            @if (transfers().length === 0) {
              <p class="pb-2 text-sm text-muted" data-testid="all-square">Everyone's square. Nothing to pay.</p>
            }
            <ul>
              @for (t of transfers(); track t.from + t.to) {
                <li class="relative flex items-center gap-2 py-2.5" data-testid="transfer">
                  <app-avatar [name]="ctx.realName(t.from)" [color]="ctx.colorOf(t.from)" [size]="24" />
                  <span class="text-sm"><b>{{ ctx.short(t.from) }}</b> {{ ctx.short(t.from) === 'You' ? 'pay' : 'pays' }} <b>{{ ctx.short(t.to) }}</b></span>
                  <span class="leader"></span>
                  <span class="money font-semibold">{{ ctx.money(t.cents) }}</span>
                  @if (canRecord(t)) {
                    <button type="button" class="btn-secondary ml-2 h-9 px-3 text-sm" (click)="record(t, t.cents)" [disabled]="busy()" data-testid="record-payment">Paid</button>
                    <button type="button" class="btn-ghost h-9 px-2 text-xs" (click)="openPart(t)" [attr.aria-expanded]="partFor() === t.from + t.to"
                      [attr.aria-label]="'Record part of ' + ctx.money(t.cents)" data-testid="record-part">Part</button>
                  }
                </li>
                @if (partFor() === t.from + t.to) {
                  <li class="flex flex-wrap items-center gap-2 pb-3" data-testid="part-form">
                    <span class="text-sm text-muted">Amount paid</span>
                    <span class="flex w-32 items-center rounded-xl border border-line bg-card px-2">
                      <span class="text-sm text-muted">{{ symbol() }}</span>
                      <input class="money h-10 w-full bg-transparent px-1 text-right outline-none" inputmode="decimal" [ngModel]="partText()"
                        (ngModelChange)="partText.set($event)" aria-label="Amount paid" data-testid="part-amount" />
                    </span>
                    <button type="button" class="btn-primary h-10 px-3 text-sm" (click)="recordPart(t)" [disabled]="busy()" data-testid="part-save">Record</button>
                    @if (partError()) { <p class="w-full text-sm text-tomato-600" role="alert">{{ partError() }}</p> }
                  </li>
                }
              }
            </ul>
            @if (stamped()) {
              <div class="stamp pointer-events-none absolute top-6 right-6 rotate-[-12deg] rounded-lg border-4 border-basil-600 px-3 py-1 font-display text-2xl font-bold text-basil-600" aria-hidden="true">PAID</div>
            }
          </section>

          <section class="card p-5" aria-label="Currency">
            <label class="flex items-center justify-between gap-3">
              <span><span class="block text-sm font-semibold">Currency</span>
                <span class="text-xs text-muted">Can change only while everyone's square.</span></span>
              <select class="h-10 rounded-xl border border-line bg-paper px-3 text-sm font-semibold" [ngModel]="ctx.currency()"
                (ngModelChange)="changeCurrency($event)" [disabled]="transfers().length > 0 || busy()" data-testid="currency">
                @for (c of currencies; track c) { <option [value]="c">{{ c }}</option> }
              </select>
            </label>
          </section>
        </div>

        <section aria-label="History">
          <h2 class="eyebrow mb-2">History</h2>
          @if (loaded() && entries().length === 0) {
            <div class="card p-8 text-center">
              <app-icon name="wallet" [size]="32" class="mx-auto text-basil-600" />
              <p class="mt-3 font-display text-xl font-bold">No bills yet</p>
              <p class="mx-auto mt-1 max-w-xs text-sm text-muted">Finish a shop run, or add rent, bills and takeout with Add expense. The split lands here.</p>
            </div>
          }
          <ul class="space-y-3">
            @for (e of entries(); track e.id) {
              <li class="receipt px-4 pb-3" [class.opacity-55]="reversed().has(e.id)" data-testid="entry">
                <div class="flex items-baseline gap-2 pt-1">
                  <span class="min-w-0 flex-1 truncate font-semibold">{{ title(e) }}</span>
                  <span class="money font-bold" [class.line-through]="reversed().has(e.id)">{{ ctx.money(e.totalCents) }}</span>
                </div>
                <p class="text-xs text-muted">{{ when(e) }}@if (reversed().has(e.id)) { · undone }</p>
                @if ((e.kind === 'bill' || e.kind === 'expense') && e.owed) {
                  <div class="mt-2 flex flex-wrap gap-1.5">
                    @for (uid of keys(e.owed); track uid) {
                      <span class="inline-flex items-center gap-1 rounded-full bg-paper py-0.5 pr-2 pl-0.5 text-xs">
                        <app-avatar [name]="ctx.realName(uid)" [color]="ctx.colorOf(uid)" [size]="18" /> {{ ctx.short(uid) }}
                        <b class="money">{{ ctx.money(e.owed[uid] ?? 0) }}</b>
                      </span>
                    }
                  </div>
                  @if (open() === e.id) {
                    <ul class="mt-2 border-t border-dashed border-line pt-2 text-sm">
                      @for (l of e.lines ?? []; track l.id) {
                        <li class="flex items-baseline py-0.5"><span>{{ l.name }}</span><span class="leader"></span><span class="money">{{ ctx.money(l.cents) }}</span></li>
                      }
                    </ul>
                  }
                }
                <div class="mt-2 flex gap-1">
                  @if (e.kind === 'bill') {
                    <button type="button" class="btn-ghost h-8 px-2 text-xs" (click)="open.set(open() === e.id ? null : e.id)">{{ open() === e.id ? 'Hide items' : 'Items' }}</button>
                  }
                  @if (canReverse(e)) {
                    <button type="button" class="btn-ghost h-8 px-2 text-xs text-tomato-600" (click)="reverse(e)" [disabled]="busy()" data-testid="reverse">Undo</button>
                  }
                </div>
              </li>
            }
          </ul>
        </section>
      </div>
    </main>

    @if (adding()) { <app-expense-sheet [householdId]="householdId()" (closed)="adding.set(false)" /> }
  `,
})
export class MoneyPage {
  private readonly moneyService = inject(MoneyService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  protected readonly ctx = inject(HouseholdContext);
  readonly householdId = input.required<string>();

  protected readonly currencies = CURRENCIES;
  protected readonly entries = signal<LedgerEntry[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busy = signal(false);
  protected readonly stamped = signal(false);
  protected readonly open = signal<string | null>(null);
  protected readonly adding = signal(false);
  protected readonly partFor = signal<string | null>(null);
  protected readonly partText = signal('');
  protected readonly partError = signal<string | null>(null);
  protected readonly symbol = computed(() => ({ INR: '₹', USD: '$', EUR: '€', GBP: '£' })[this.ctx.currency()]);
  protected readonly transfers = computed(() => settleUp(this.ctx.balances()));
  protected readonly reversed = computed(() => new Set(this.entries().filter((e) => e.reverses).map((e) => e.reverses as string)));
  protected readonly squarePercent = computed(() => {
    const owed = Object.values(this.ctx.balances()).filter((c) => c < 0).reduce((a, c) => a - c, 0);
    const paid = this.entries().filter((e) => e.kind === 'settlement' && !this.reversed().has(e.id)).reduce((a, e) => a + e.totalCents, 0);
    return owed + paid === 0 ? 100 : (100 * paid) / (owed + paid);
  });
  protected readonly abs = Math.abs;

  constructor() {
    let stop: (() => void) | undefined;
    inject(DestroyRef).onDestroy(() => stop?.());
    effect(() => {
      const id = this.householdId();
      untracked(() => {
        stop?.();
        stop = this.moneyService.watchLedger(
          id,
          (list) => {
            this.entries.set(list);
            this.loaded.set(true);
          },
          (e) => this.toast.error(friendlyError(e)),
        );
      });
    });
  }

  protected bal(uid: string): number {
    return this.ctx.balances()[uid] ?? 0;
  }

  protected tone(cents: number): string {
    return cents > 0 ? 'text-basil-700' : cents < 0 ? 'text-tomato-600' : 'text-muted';
  }

  protected keys(o: Record<string, number>): string[] {
    return Object.keys(o);
  }

  protected title(e: LedgerEntry): string {
    if (e.kind === 'bill') return `${this.ctx.short(e.paidBy)} paid for a shop`;
    if (e.kind === 'expense') return `${this.ctx.short(e.paidBy)} paid for ${e.title ?? 'something'}`;
    if (e.kind === 'settlement') return `${this.ctx.short(e.from)} paid ${this.ctx.short(e.to)}`;
    return 'Undo of an earlier entry';
  }

  protected when(e: LedgerEntry): string {
    if (!e.createdAt) return 'just now';
    return new Date(e.createdAt).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }

  protected canRecord(t: Transfer): boolean {
    const me = this.auth.user()?.uid;
    return t.from === me || t.to === me;
  }

  protected canReverse(e: LedgerEntry): boolean {
    const me = this.auth.user()?.uid;
    if (e.kind === 'reversal' || this.reversed().has(e.id) || !me) return false;
    return [e.createdBy, e.paidBy, e.from, e.to].includes(me);
  }

  protected openPart(t: Transfer): void {
    const id = t.from + t.to;
    this.partError.set(null);
    this.partText.set('');
    this.partFor.set(this.partFor() === id ? null : id);
  }

  protected async recordPart(t: Transfer): Promise<void> {
    const cents = parseAmount(this.partText());
    if (!cents) return this.partError.set('Type how much was paid, like 20 or 12.50.');
    if (cents > t.cents) return this.partError.set(`That's more than the ${this.ctx.money(t.cents)} owed. Use Paid for the full amount.`);
    this.partError.set(null);
    if (await this.record(t, cents)) this.partFor.set(null);
  }

  protected async record(t: Transfer, cents: number): Promise<boolean> {
    this.busy.set(true);
    try {
      await this.moneyService.settle(this.householdId(), t.from, t.to, cents, newPaymentKey());
      navigator.vibrate?.([10, 30, 10]);
      this.stamped.set(true);
      setTimeout(() => this.stamped.set(false), 1600);
      return true;
    } catch (e) {
      this.toast.error(friendlyError(e));
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  protected async reverse(e: LedgerEntry): Promise<void> {
    this.busy.set(true);
    try {
      await this.moneyService.reverse(this.householdId(), e.id);
      this.toast.show('Undone. The original stays in the history.');
    } catch (err) {
      this.toast.error(friendlyError(err));
    } finally {
      this.busy.set(false);
    }
  }

  protected async changeCurrency(currency: Currency): Promise<void> {
    this.busy.set(true);
    try {
      await this.moneyService.setCurrency(this.householdId(), currency);
    } catch (e) {
      this.toast.error(friendlyError(e));
    } finally {
      this.busy.set(false);
    }
  }
}
