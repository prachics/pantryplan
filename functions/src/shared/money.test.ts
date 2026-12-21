import { allocate, billDeltas, formatMoney, parseAmount, settleUp, splitBill, splitExpense } from './money.js';

/** Tiny seeded random, so the property loop is the same every run. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}

describe('allocate', () => {
  it('splits into whole cents that add up exactly', () => {
    expect(allocate(1000, 3)).toEqual([334, 333, 333]);
    expect(allocate(1000, 3, 1)).toEqual([333, 334, 333]);
    expect(allocate(1001, 3, 2)).toEqual([334, 333, 334]);
    expect(allocate(0, 2)).toEqual([0, 0]);
  });

  it('refuses fractions and empty splits', () => {
    expect(() => allocate(10.5, 2)).toThrow();
    expect(() => allocate(10, 0)).toThrow();
  });
});

describe('splitBill', () => {
  const house = ['asha', 'ben', 'chen'];

  it('splits a house shop three ways, to the paisa', () => {
    const { owed } = splitBill(124_050, [
      { id: 'milk', name: 'Milk', payers: house },
      { id: 'rice', name: 'Rice', payers: house },
    ]);
    expect(Object.values(owed).reduce((a, b) => a + b, 0)).toBe(124_050);
    expect(Math.max(...Object.values(owed)) - Math.min(...Object.values(owed))).toBeLessThanOrEqual(1);
  });

  it('a priced personal item is paid only by its owner; the rest is shared', () => {
    const { owed, lines } = splitBill(100_000, [
      { id: 'protein', name: 'Protein bars', payers: ['asha'], priceCents: 40_000 },
      { id: 'milk', name: 'Milk', payers: house },
    ]);
    expect(lines.find((l) => l.id === 'protein')?.cents).toBe(40_000);
    expect(owed).toEqual({ asha: 60_000, ben: 20_000, chen: 20_000 });
  });

  it('an unpriced personal item gets an equal slice of the rest', () => {
    const { owed } = splitBill(900, [
      { id: 'a', name: 'Bread', payers: house },
      { id: 'b', name: 'Yoghurt', payers: ['ben'] },
      { id: 'c', name: 'Beer', payers: ['ben', 'chen'] },
    ]);
    expect(owed).toEqual({ asha: 100, ben: 100 + 300 + 150, chen: 100 + 150 });
  });

  it('explains what is wrong with a bad bill', () => {
    const line = { id: 'x', name: 'Milk', payers: ['asha'] };
    expect(() => splitBill(0, [line])).toThrow('The total must be more than zero.');
    expect(() => splitBill(100, [])).toThrow('Tick at least one item before you split the bill.');
    expect(() => splitBill(100, [{ ...line, priceCents: 200 }])).toThrow('The item prices add up to more than the total.');
    expect(() => splitBill(100, [{ ...line, priceCents: 50 }])).toThrow('don’t add up to the total');
  });

  it('always adds up exactly, for 2,000 random bills', () => {
    const random = rng(42);
    const people = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    for (let run = 0; run < 2000; run++) {
      const total = 1 + Math.floor(random() * 5_000_000);
      const lines = Array.from({ length: 1 + Math.floor(random() * 12) }, (_, i) => {
        const payers = people.filter(() => random() < 0.5);
        return { id: String(i), name: `Item ${i}`, payers: payers.length ? payers : ['a'] };
      });
      const { owed, lines: out } = splitBill(total, lines, run);
      expect(Object.values(owed).reduce((x, y) => x + y, 0)).toBe(total);
      expect(out.reduce((x, l) => x + l.cents, 0)).toBe(total);
      const deltas = billDeltas('a', total, owed);
      expect(Object.values(deltas).reduce((x, y) => x + y, 0)).toBe(0);
    }
  });
});

describe('settleUp', () => {
  it('finds the fewest payments', () => {
    expect(settleUp({ asha: 600, ben: -300, chen: -300 })).toEqual([
      { from: 'ben', to: 'asha', cents: 300 },
      { from: 'chen', to: 'asha', cents: 300 },
    ]);
    expect(settleUp({ asha: 0, ben: 0 })).toEqual([]);
  });

  it('settling as suggested leaves everyone at zero', () => {
    const random = rng(7);
    for (let run = 0; run < 300; run++) {
      const balances: Record<string, number> = {};
      let sum = 0;
      for (const p of ['a', 'b', 'c', 'd', 'e']) {
        const c = Math.floor(random() * 20_000) - 10_000;
        balances[p] = c;
        sum += c;
      }
      balances['a'] = (balances['a'] ?? 0) - sum; // balances always add up to zero
      const after = { ...balances };
      const transfers = settleUp(balances);
      for (const t of transfers) {
        after[t.from] = (after[t.from] ?? 0) + t.cents;
        after[t.to] = (after[t.to] ?? 0) - t.cents;
      }
      expect(Object.values(after).every((c) => c === 0)).toBe(true);
      expect(transfers.length).toBeLessThanOrEqual(4);
    }
  });
});

describe('parseAmount and formatMoney', () => {
  it('reads what people type, without floating point', () => {
    expect(parseAmount('1,240')).toBe(124_000);
    expect(parseAmount('₹ 99.5')).toBe(9950);
    expect(parseAmount('0.07')).toBe(7);
    expect(parseAmount('12.345')).toBeNull();
    expect(parseAmount('0')).toBeNull();
    expect(parseAmount('ten')).toBeNull();
  });

  it('formats rupees the Indian way', () => {
    expect(formatMoney(12_345_600, 'INR')).toBe('₹1,23,456');
    expect(formatMoney(1205, 'USD')).toBe('$12.05');
  });
});

describe('splitExpense', () => {
  it('splits equally between the people picked, to the cent', () => {
    expect(splitExpense(1000, { mode: 'equal', members: ['a', 'b', 'c'] })).toEqual({ a: 334, b: 333, c: 333 });
    expect(splitExpense(1000, { mode: 'equal', members: ['a', 'b'] })).toEqual({ a: 500, b: 500 });
  });

  it('rotates the extra cent with the seed and ignores a person picked twice', () => {
    const owed = splitExpense(1000, { mode: 'equal', members: ['a', 'b', 'c', 'a'] }, 1);
    expect(Object.values(owed).reduce((x, y) => x + y, 0)).toBe(1000);
    expect(owed['a']).toBe(333);
  });

  it('takes exact amounts that add up, dropping zeros', () => {
    expect(splitExpense(120_000, { mode: 'exact', shares: { a: 60_000, b: 40_000, c: 20_000, d: 0 } })).toEqual({ a: 60_000, b: 40_000, c: 20_000 });
  });

  it('says how far exact amounts are off, in money', () => {
    expect(() => splitExpense(10_000, { mode: 'exact', shares: { a: 5000, b: 4000 } }, 0, 'USD')).toThrow(
      'The amounts add up to $10 less than the total. Give someone the rest.',
    );
    expect(() => splitExpense(10_000, { mode: 'exact', shares: { a: 5000, b: 5050 } }, 0, 'USD')).toThrow(
      'The amounts add up to $0.50 more than the total. Take some off.',
    );
  });

  it('refuses empty splits and bad totals', () => {
    expect(() => splitExpense(1000, { mode: 'equal', members: [] })).toThrow('Pick at least one person to split it with.');
    expect(() => splitExpense(0, { mode: 'equal', members: ['a'] })).toThrow('The amount must be more than zero.');
    expect(() => splitExpense(1000, { mode: 'exact', shares: { a: -1, b: 1001 } })).toThrow('Each amount must be zero or more.');
  });
});
