import { describe, it, expect } from 'vitest';
import Decimal from 'decimal.js';
import {
  addUtcDays,
  addUtcMonthsClamped,
  allocateExactMoney,
  assertJournalEntryBalanced,
  calendarDaysInclusive,
  daysInUtcMonth,
  isLeapYear,
  parseUtcCalendarDate,
  roundMoney,
  roundRate,
  splitIntoUtcMonthlyPeriods,
  sumExactMoney,
  toDecimal,
} from '../decimal-money.js';
import { BALANCE_TOLERANCE, checkDraftBalance, type NormalizedLine } from '../pipeline.js';

describe('decimal-money primitives', () => {
  it('converts finite values and rejects NaN, Infinity, and malformed strings', () => {
    expect(toDecimal('123.45').toFixed(2)).toBe('123.45');
    expect(toDecimal(0).equals(0)).toBe(true);
    expect(toDecimal(-0).toString()).toBe('0');
    expect(toDecimal(1234n).toFixed(0)).toBe('1234');
    expect(toDecimal(new Decimal('99.99')).toFixed(2)).toBe('99.99');

    expect(() => toDecimal(Number.NaN)).toThrow(/finite/i);
    expect(() => toDecimal(Number.POSITIVE_INFINITY)).toThrow(/finite/i);
    expect(() => toDecimal(Number.NEGATIVE_INFINITY)).toThrow(/finite/i);
    expect(() => toDecimal('not-a-number')).toThrow(/invalid decimal/i);
  });

  it('rounds money with HALF_EVEN at DECIMAL(18,2) and rates at DECIMAL(18,8)', () => {
    // Banker's rounding (HALF_EVEN)
    expect(roundMoney('2.505').toFixed(2)).toBe('2.50');
    expect(roundMoney('2.515').toFixed(2)).toBe('2.52');
    expect(roundMoney('-0.001').toFixed(2)).toBe('0.00');
    expect(roundMoney('1234.5678', 3).toFixed(3)).toBe('1234.568');
    expect(roundMoney('1234.6', 0).toFixed(0)).toBe('1235');

    expect(roundRate('1.085123456').toFixed(8)).toBe('1.08512346');
    expect(roundRate('0.006666665').toFixed(8)).toBe('0.00666666');
  });

  it('eliminates IEEE-754 drift in sumExactMoney', () => {
    // Known binary64 drift cases
    expect(0.1 + 0.2).not.toBe(0.3);
    expect(sumExactMoney([0.1, 0.2]).toFixed(2)).toBe('0.30');

    expect(233.51 + 25.30 + 43.78).not.toBe(302.59);
    expect(sumExactMoney([233.51, 25.30, 43.78]).toFixed(2)).toBe('302.59');

    // Issue #77 case: 13260.0325 - 9049.065 === 4210.9675 exactly (4210.967499999999 in binary64)
    expect(13260.0325 - 9049.065).not.toBe(4210.9675);
    expect(sumExactMoney([13260.0325, -9049.065], 4).toFixed(4)).toBe('4210.9675');
    expect(sumExactMoney([13260.0325, -9049.065], 2).toFixed(2)).toBe('4210.97');
  });

  it('conserves exact pennies with largest-remainder allocation ($100/3, $1000/7, negative, tie-break)', () => {
    const thirds = allocateExactMoney('100.00', [1, 1, 1]);
    expect(thirds.map((d) => d.toFixed(2))).toEqual(['33.34', '33.33', '33.33']);
    expect(sumExactMoney(thirds).toFixed(2)).toBe('100.00');

    const sevenths = allocateExactMoney('1000.00', [1, 1, 1, 1, 1, 1, 1]);
    expect(sevenths.map((d) => d.toFixed(2))).toEqual([
      '142.86',
      '142.86',
      '142.86',
      '142.86',
      '142.86',
      '142.85',
      '142.85',
    ]);
    expect(sumExactMoney(sevenths).toFixed(2)).toBe('1000.00');

    const negThirds = allocateExactMoney('-100.00', [1, 1, 1]);
    expect(negThirds.map((d) => d.toFixed(2))).toEqual(['-33.34', '-33.33', '-33.33']);
    expect(sumExactMoney(negThirds).toFixed(2)).toBe('-100.00');

    const zero = allocateExactMoney(0, [2, 3]);
    expect(zero.map((d) => d.toFixed(2))).toEqual(['0.00', '0.00']);

    const kwd = allocateExactMoney('10.000', [1, 1, 1], 3);
    expect(kwd.map((d) => d.toFixed(3))).toEqual(['3.334', '3.333', '3.333']);
    expect(sumExactMoney(kwd, 3).toFixed(3)).toBe('10.000');

    expect(() => allocateExactMoney(100, [])).toThrow(/empty/i);
    expect(() => allocateExactMoney(100, [1, -1])).toThrow(/non-negative/i);
    expect(() => allocateExactMoney(100, [0, 0])).toThrow(/greater than zero/i);
  });

  it('handles UTC calendar days, leap years, and monthly period splitting accurately', () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2028)).toBe(true);
    expect(isLeapYear(2000)).toBe(true);
    expect(isLeapYear(2025)).toBe(false);
    expect(isLeapYear(1900)).toBe(false);

    expect(daysInUtcMonth(2024, 2)).toBe(29);
    expect(daysInUtcMonth(2025, 2)).toBe(28);
    expect(daysInUtcMonth(2028, 2)).toBe(29);

    expect(calendarDaysInclusive('2024-02-01', '2024-03-31')).toBe(60);
    expect(calendarDaysInclusive('2025-02-01', '2025-03-31')).toBe(59);

    const leapSlices = splitIntoUtcMonthlyPeriods('2024-02-01', '2024-03-31');
    expect(leapSlices).toHaveLength(2);
    expect(leapSlices[0]).toMatchObject({ year: 2024, month: 2, days: 29, daysInMonth: 29 });
    expect(leapSlices[1]).toMatchObject({ year: 2024, month: 3, days: 31, daysInMonth: 31 });

    expect(addUtcDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addUtcDays('2025-02-28', 1)).toBe('2025-03-01');
    expect(addUtcMonthsClamped('2024-01-31', 1)).toBe('2024-02-29');
    expect(addUtcMonthsClamped('2025-01-31', 1)).toBe('2025-02-28');

    expect(() => parseUtcCalendarDate('2025-02-29')).toThrow(/out of range/i);
    expect(() => calendarDaysInclusive('2025-04-01', '2025-03-01')).toThrow(/precede/i);
  });

  it('asserts exact Journal Entry balance with zero float drift', () => {
    const fourLine = assertJournalEntryBalanced([
      { DebitAmount: 302.59 },
      { CreditAmount: 233.51 },
      { CreditAmount: 25.30 },
      { CreditAmount: 43.78 },
    ]);
    expect(fourLine.balanced).toBe(true);
    expect(fourLine.totalDebits.toFixed(2)).toBe('302.59');
    expect(fourLine.totalCredits.toFixed(2)).toBe('302.59');
    expect(fourLine.difference.toFixed(2)).toBe('0.00');

    const fourDecimal = assertJournalEntryBalanced(
      [
        { DebitAmount: 13260.0325 },
        { CreditAmount: 9049.065 },
        { CreditAmount: 4210.9675 },
      ],
      4,
    );
    expect(fourDecimal.balanced).toBe(true);
    expect(fourDecimal.difference.toFixed(4)).toBe('0.0000');

    const offByPenny = assertJournalEntryBalanced([
      { DebitAmount: 100.00 },
      { CreditAmount: 99.99 },
    ]);
    expect(offByPenny.balanced).toBe(false);
    expect(offByPenny.difference.toFixed(2)).toBe('0.01');
  });

  it('keeps pipeline checkDraftBalance drift-free and backwards-compatible with BALANCE_TOLERANCE', () => {
    expect(BALANCE_TOLERANCE).toBe(0.005);
    const makeLine = (
      lineNumber: number,
      debit: number | null,
      credit: number | null,
    ): NormalizedLine => ({
      LineNumber: lineNumber,
      GLAccountID: `gl-${lineNumber}`,
      CompanyID: 'co-1',
      DebitAmount: debit,
      CreditAmount: credit,
      Description: null,
      Dimensions: [],
      SourceLineIndexes: [lineNumber - 1],
    });

    const balancedFourLine = [
      makeLine(1, 302.59, null),
      makeLine(2, null, 233.51),
      makeLine(3, null, 25.30),
      makeLine(4, null, 43.78),
    ];
    expect(checkDraftBalance(balancedFourLine)).toEqual([]);

    const exactFourScale = [
      makeLine(1, 13260.0325, null),
      makeLine(2, null, 9049.065),
      makeLine(3, null, 4210.9675),
    ];
    expect(checkDraftBalance(exactFourScale)).toEqual([]);

    const unbalanced = [
      makeLine(1, 100.00, null),
      makeLine(2, null, 99.99),
    ];
    expect(checkDraftBalance(unbalanced)).toHaveLength(1);
    expect(checkDraftBalance(unbalanced)[0].Code).toBe('UNBALANCED');
  });
});
