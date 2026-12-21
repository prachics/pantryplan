/**
 * Money maths for PantryPlan. Everything is whole cents (paise for ₹): never floats.
 * The Cloud Functions use these to write the ledger; the app uses them only to preview.
 */

export const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'] as const;
export type Currency = (typeof CURRENCIES)[number];
export const DEFAULT_CURRENCY: Currency = 'INR';

/** The biggest single bill we accept: 10 lakh rupees, or a million dollars. */
export const MAX_BILL_CENTS = 100_000_000;

/**
 * Split `total` cents into `n` whole-cent parts that add up exactly. The leftover cents
 * (total % n) go one each to the parts starting at `offset`, so over many bills nobody is
 * always the one who pays the extra paisa.
 */
export function allocate(total: number, n: number, offset = 0): number[] {
  if (!Number.isInteger(total) || total < 0) throw new Error('total must be a whole, non-negative number of cents');
  if (!Number.isInteger(n) || n < 1) throw new Error('n must be at least 1');
  const base = Math.floor(total / n);
  const extra = total - base * n;
  const parts = new Array<number>(n).fill(base);
  for (let i = 0; i < extra; i++) {
    const at = (offset + i) % n;
    parts[at] = (parts[at] ?? 0) + 1;
  }
  return parts;
}

export interface BillLine {
  id: string;
  name: string;
  /** Who pays for this line. Never empty. */
  payers: string[];
  /** Set when the shopper typed this item's own price. */
  priceCents?: number;
}

export interface SplitLine extends BillLine {
  cents: number;
  /** What each payer owes for this line. */
  shares: Record<string, number>;
}

export interface Split {
  lines: SplitLine[];
  /** What each person owes in total. Adds up to exactly the bill. */
  owed: Record<string, number>;
}

/**
 * Split a receipt across its lines. Lines with their own price cost that; the rest of the
 * bill is shared equally between the lines without a price. Each line is then split
 * equally between its payers. `seed` rotates who gets leftover cents.
 */
export function splitBill(totalCents: number, lines: BillLine[], seed = 0): Split {
  if (!Number.isInteger(totalCents) || totalCents < 1 || totalCents > MAX_BILL_CENTS) {
    throw new Error('The total must be more than zero.');
  }
  if (lines.length === 0) throw new Error('Tick at least one item before you split the bill.');
  const priced = lines.filter((l) => l.priceCents !== undefined);
  const pricedSum = priced.reduce((sum, l) => sum + (l.priceCents ?? 0), 0);
  for (const l of priced) {
    if (!Number.isInteger(l.priceCents) || (l.priceCents ?? 0) < 0) throw new Error(`The price of ${l.name} must be a whole number of cents.`);
  }
  if (pricedSum > totalCents) throw new Error('The item prices add up to more than the total.');
  const unpriced = lines.filter((l) => l.priceCents === undefined);
  if (unpriced.length === 0 && pricedSum !== totalCents) {
    throw new Error('Every item has a price, but they don’t add up to the total.');
  }

  const rest = unpriced.length ? allocate(totalCents - pricedSum, unpriced.length, seed) : [];
  let restIndex = 0;
  const owed: Record<string, number> = {};
  const out: SplitLine[] = lines.map((line, i) => {
    if (line.payers.length === 0) throw new Error(`Nobody is paying for ${line.name}.`);
    const cents = line.priceCents ?? rest[restIndex++] ?? 0;
    const parts = allocate(cents, line.payers.length, seed + i);
    const shares: Record<string, number> = {};
    line.payers.forEach((uid, j) => {
      const part = parts[j] ?? 0;
      shares[uid] = (shares[uid] ?? 0) + part;
      owed[uid] = (owed[uid] ?? 0) + part;
    });
    return { ...line, cents, shares };
  });

  const sum = Object.values(owed).reduce((a, b) => a + b, 0);
  if (sum !== totalCents) throw new Error(`Split is off by ${totalCents - sum} cents`); // can't happen; guards the maths
  return { lines: out, owed };
}

export type ExpenseSplit =
  | { mode: 'equal'; members: string[] }
  | { mode: 'exact'; shares: Record<string, number> };

/**
 * Who owes what for an expense that isn't a shop run (rent, a bill, takeout).
 * "equal": split between the people ticked, leftover cents rotated by `seed`.
 * "exact": everyone's amount typed in, and they must add up to the total.
 */
export function splitExpense(totalCents: number, split: ExpenseSplit, seed = 0, currency: Currency = DEFAULT_CURRENCY): Record<string, number> {
  if (!Number.isInteger(totalCents) || totalCents < 1 || totalCents > MAX_BILL_CENTS) {
    throw new Error('The amount must be more than zero.');
  }
  if (split.mode === 'equal') {
    const members = [...new Set(split.members)];
    if (members.length === 0) throw new Error('Pick at least one person to split it with.');
    const parts = allocate(totalCents, members.length, seed);
    return Object.fromEntries(members.map((uid, i) => [uid, parts[i] ?? 0]));
  }
  const owed: Record<string, number> = {};
  for (const [uid, cents] of Object.entries(split.shares)) {
    if (!Number.isInteger(cents) || cents < 0) throw new Error('Each amount must be zero or more.');
    if (cents > 0) owed[uid] = cents;
  }
  const sum = Object.values(owed).reduce((a, b) => a + b, 0);
  if (sum !== totalCents) {
    const gap = totalCents - sum;
    throw new Error(
      gap > 0
        ? `The amounts add up to ${formatMoney(gap, currency)} less than the total. Give someone the rest.`
        : `The amounts add up to ${formatMoney(-gap, currency)} more than the total. Take some off.`,
    );
  }
  return owed;
}

/** Balance changes for a bill: the payer is owed the total, everyone owes their share. */
export function billDeltas(paidBy: string, totalCents: number, owed: Record<string, number>): Record<string, number> {
  const deltas: Record<string, number> = { [paidBy]: totalCents };
  for (const [uid, cents] of Object.entries(owed)) deltas[uid] = (deltas[uid] ?? 0) - cents;
  return deltas;
}

export interface Transfer {
  from: string;
  to: string;
  cents: number;
}

/**
 * The fewest payments that settle everyone up (greedy: the biggest debtor pays the biggest
 * creditor). Positive balance = the house owes you; negative = you owe.
 */
export function settleUp(balances: Record<string, number>): Transfer[] {
  const debtors = Object.entries(balances).filter(([, c]) => c < 0).map(([uid, c]) => ({ uid, c: -c }));
  const creditors = Object.entries(balances).filter(([, c]) => c > 0).map(([uid, c]) => ({ uid, c }));
  const byBiggest = (a: { uid: string; c: number }, b: { uid: string; c: number }) => b.c - a.c || a.uid.localeCompare(b.uid);
  const transfers: Transfer[] = [];
  for (;;) {
    debtors.sort(byBiggest);
    creditors.sort(byBiggest);
    const d = debtors[0];
    const c = creditors[0];
    if (!d || !c) break;
    const cents = Math.min(d.c, c.c);
    transfers.push({ from: d.uid, to: c.uid, cents });
    d.c -= cents;
    c.c -= cents;
    if (d.c === 0) debtors.shift();
    if (c.c === 0) creditors.shift();
  }
  return transfers;
}

/**
 * Read an amount a person typed ("1,240", "₹ 99.5", "12.05") as whole cents, without
 * floating point. Returns null if it isn't a sensible amount.
 */
export function parseAmount(text: string): number | null {
  const cleaned = text.replace(/[\s,₹$€£]/g, '');
  const match = /^(\d{1,7})(?:\.(\d{0,2}))?$/.exec(cleaned);
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return cents > 0 && cents <= MAX_BILL_CENTS ? cents : null;
}

/** "₹1,240.50" / "$12.05": for display only. */
export function formatMoney(cents: number, currency: Currency = DEFAULT_CURRENCY): string {
  const locale = currency === 'INR' ? 'en-IN' : currency === 'GBP' ? 'en-GB' : currency === 'EUR' ? 'en-IE' : 'en-US';
  const whole = cents % 100 === 0;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}
