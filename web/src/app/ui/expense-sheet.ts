import { afterNextRender, ChangeDetectionStrategy, Component, computed, inject, Injector, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { parseAmount, splitExpense } from '@shared/money';
import { friendlyError } from '../core/errors';
import { HouseholdContext } from '../core/household-context';
import { MoneyService, newPaymentKey } from '../core/money.service';
import { ToastService } from '../core/toast.service';
import { Avatar } from './avatar';

type Mode = 'equal' | 'exact';

/**
 * "Add expense": anything that isn't a shop run, like rent, the power bill or takeout.
 * Pick who paid, then split it equally between the people ticked, or type exact amounts.
 */
@Component({
  selector: 'app-expense-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Avatar, FormsModule],
  template: `
    <div class="fixed inset-0 z-40 bg-ink/40 backdrop-blur-[2px]" (click)="closed.emit()" aria-hidden="true"></div>
    <section class="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[92dvh] max-w-xl overflow-y-auto rounded-t-3xl bg-card px-5 pt-5 pb-[calc(env(safe-area-inset-bottom)+20px)] shadow-2xl sm:bottom-6 sm:rounded-3xl"
      role="dialog" aria-modal="true" aria-labelledby="expense-title" data-testid="expense-sheet" (keydown.escape)="closed.emit()">
      <div class="mx-auto mb-4 h-1.5 w-10 rounded-full bg-line"></div>
      <h2 id="expense-title" class="font-display text-2xl font-bold">Add an expense</h2>
      <p class="text-sm text-muted">Rent, bills, takeout: anything that isn't a shop run.</p>

      <label class="mt-5 block">
        <span class="text-sm font-semibold">What for</span>
        <input class="mt-1 h-12 w-full rounded-2xl border-2 border-line bg-paper px-4 outline-none focus:border-basil-500" maxlength="60"
          placeholder="Rent, electricity, pizza…" [ngModel]="title()" (ngModelChange)="title.set($event)" data-testid="expense-title" />
      </label>

      <label class="mt-4 block">
        <span class="text-sm font-semibold">Amount</span>
        <span class="mt-1 flex items-center rounded-2xl border-2 border-line bg-paper px-4 focus-within:border-basil-500">
          <span class="money text-2xl text-muted">{{ symbol() }}</span>
          <input class="money h-14 w-full bg-transparent px-2 text-2xl font-bold outline-none" inputmode="decimal" autocomplete="off"
            placeholder="0" [ngModel]="amountText()" (ngModelChange)="amountText.set($event)" data-testid="expense-amount" aria-label="Amount" />
        </span>
      </label>

      <label class="mt-4 flex items-center justify-between gap-3">
        <span class="text-sm font-semibold">Paid by</span>
        <select class="h-11 rounded-xl border border-line bg-paper px-3 text-sm font-semibold" [ngModel]="paidBy()" (ngModelChange)="paidBy.set($event)"
          data-testid="expense-paid-by" aria-label="Paid by">
          @for (r of ctx.roommates(); track r.uid) { <option [value]="r.uid">{{ r.isMe ? 'You' : r.name }}</option> }
        </select>
      </label>

      <div class="mt-5 flex items-center justify-between gap-3">
        <span class="text-sm font-semibold">Split</span>
        <div class="inline-flex rounded-xl bg-paper p-1 text-sm font-semibold" role="group" aria-label="How to split">
          <button type="button" class="rounded-lg px-3 py-1.5" [class]="mode() === 'equal' ? 'bg-card shadow-sm' : 'text-muted'"
            [attr.aria-pressed]="mode() === 'equal'" (click)="mode.set('equal')" data-testid="split-equal">Equally</button>
          <button type="button" class="rounded-lg px-3 py-1.5" [class]="mode() === 'exact' ? 'bg-card shadow-sm' : 'text-muted'"
            [attr.aria-pressed]="mode() === 'exact'" (click)="mode.set('exact')" data-testid="split-exact">Exact amounts</button>
        </div>
      </div>

      <ul class="mt-3 divide-y divide-line rounded-2xl border border-line">
        @for (r of ctx.roommates(); track r.uid) {
          <li class="flex items-center gap-3 px-3 py-2" data-testid="expense-person">
            <app-avatar [name]="r.name" [color]="r.color" [size]="28" />
            <span class="min-w-0 flex-1 truncate font-medium">{{ r.isMe ? 'You' : r.name }}</span>
            @if (mode() === 'equal') {
              <span class="money text-sm text-muted">{{ owed()?.[r.uid] ? ctx.money(owed()?.[r.uid] ?? 0) : '' }}</span>
              <input type="checkbox" class="size-5 accent-basil-600" [checked]="members().has(r.uid)" (change)="toggle(r.uid)"
                [attr.aria-label]="'Split with ' + (r.isMe ? 'you' : r.name)" />
            } @else {
              <span class="flex w-28 items-center rounded-xl border border-line bg-paper px-2">
                <span class="text-sm text-muted">{{ symbol() }}</span>
                <input class="money h-10 w-full bg-transparent px-1 text-right outline-none" inputmode="decimal" placeholder="0"
                  [ngModel]="exact()[r.uid] ?? ''" (ngModelChange)="setExact(r.uid, $event)" [attr.aria-label]="'Share of ' + (r.isMe ? 'you' : r.name)" />
              </span>
            }
          </li>
        }
      </ul>
      <p class="mt-2 min-h-5 text-sm" [class]="problem() ? 'text-tomato-600' : 'text-muted'" aria-live="polite" data-testid="expense-hint">
        {{ problem() ?? hint() }}
      </p>

      <button type="button" class="btn-primary mt-4 h-13 w-full text-base" (click)="save()" [disabled]="!owed() || busy()" data-testid="expense-save">
        @if (totalCents(); as t) { Add {{ ctx.money(t) }} } @else { Add expense }
      </button>
      <button type="button" class="btn-ghost mt-2 w-full text-sm" (click)="closed.emit()">Cancel</button>
    </section>
  `,
})
export class ExpenseSheet {
  protected readonly ctx = inject(HouseholdContext);
  private readonly moneyService = inject(MoneyService);
  private readonly toast = inject(ToastService);
  readonly householdId = input.required<string>();
  readonly closed = output<void>();

  protected readonly title = signal('');
  protected readonly amountText = signal('');
  protected readonly paidBy = signal(this.ctx.roommates().find((r) => r.isMe)?.uid ?? '');
  protected readonly mode = signal<Mode>('equal');
  protected readonly members = signal(new Set(this.ctx.roommates().map((r) => r.uid)));
  protected readonly exact = signal<Record<string, string>>({});
  protected readonly busy = signal(false);
  /** One key per open sheet, so a double tap on Add saves one expense. */
  private readonly key = newPaymentKey();

  protected readonly symbol = computed(() => ({ INR: '₹', USD: '$', EUR: '€', GBP: '£' })[this.ctx.currency()]);
  protected readonly totalCents = computed(() => parseAmount(this.amountText()));

  private readonly result = computed<{ owed: Record<string, number> } | { error: string } | null>(() => {
    const total = this.totalCents();
    if (!total) return null;
    try {
      if (this.mode() === 'equal') return { owed: splitExpense(total, { mode: 'equal', members: [...this.members()] }, 0, this.ctx.currency()) };
      const shares: Record<string, number> = {};
      for (const [uid, text] of Object.entries(this.exact())) {
        if (!text.trim()) continue;
        const cents = parseAmount(text);
        if (cents === null && text.trim() !== '0') return { error: `"${text}" isn't an amount.` };
        shares[uid] = cents ?? 0;
      }
      return { owed: splitExpense(total, { mode: 'exact', shares }, 0, this.ctx.currency()) };
    } catch (e) {
      return { error: (e as Error).message };
    }
  });

  protected readonly owed = computed(() => {
    const r = this.result();
    return r && 'owed' in r && this.title().trim() && this.paidBy() ? r.owed : null;
  });
  protected readonly problem = computed(() => {
    const r = this.result();
    return r && 'error' in r ? r.error : null;
  });
  protected readonly hint = computed(() => {
    if (!this.totalCents()) return 'Type the amount to see the split.';
    if (!this.title().trim()) return 'Say what it was for.';
    const n = this.mode() === 'equal' ? this.members().size : Object.keys(this.owed() ?? {}).length;
    return `Split between ${n} ${n === 1 ? 'person' : 'people'}.`;
  });

  constructor() {
    const injector = inject(Injector);
    afterNextRender(() => document.querySelector<HTMLInputElement>('[data-testid=expense-title]')?.focus(), { injector });
  }

  protected toggle(uid: string): void {
    const next = new Set(this.members());
    if (next.has(uid)) next.delete(uid);
    else next.add(uid);
    this.members.set(next);
  }

  protected setExact(uid: string, text: string): void {
    this.exact.set({ ...this.exact(), [uid]: text });
  }

  protected async save(): Promise<void> {
    const total = this.totalCents();
    const owed = this.owed();
    if (!total || !owed) return;
    this.busy.set(true);
    try {
      const split =
        this.mode() === 'equal' ? { mode: 'equal' as const, members: [...this.members()] } : { mode: 'exact' as const, shares: owed };
      await this.moneyService.addExpense(this.householdId(), { title: this.title().trim(), totalCents: total, paidBy: this.paidBy(), split, key: this.key });
      this.toast.show(`Added ${this.title().trim()}.`);
      this.closed.emit();
    } catch (e) {
      this.toast.error(friendlyError(e));
    } finally {
      this.busy.set(false);
    }
  }
}
