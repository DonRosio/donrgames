import { describe, expect, it } from 'vitest';
import { MAX_BILLS, billsFor } from './bills.ts';

const sum = (notes: readonly number[]) => notes.reduce((total, note) => total + note, 0);

describe('notes of a payment', () => {
  it('adds up to the amount, with enough notes to see them fly', () => {
    for (const amount of [4, 7, 10, 25, 50, 60, 100, 200, 350, 1250, 2000]) {
      const notes = billsFor(amount);
      expect(sum(notes)).toBe(amount);
      expect(notes.length).toBeGreaterThanOrEqual(4);
      expect(notes.length).toBeLessThanOrEqual(MAX_BILLS);
    }
  });

  it('shows small amounts as they are, and the largest notes of huge ones', () => {
    expect(billsFor(0)).toEqual([]);
    expect(billsFor(2)).toEqual([1, 1]);
    expect(billsFor(19_999)).toEqual(Array.from({ length: MAX_BILLS }, () => 1000));
  });
});
