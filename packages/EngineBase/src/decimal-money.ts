/**
 * Exact fixed-precision decimal money, rate, calendar-day, and balance primitives
 * backed by `Decimal.js` — browser-safe and server-safe.
 *
 * Designed to match the repository's SQL precision contract:
 *   - Monetary amounts: `DECIMAL(18, 2)` (`DEFAULT_MONEY_SCALE = 2`)
 *   - Exchange / interest rates: `DECIMAL(18, 8)` (`DEFAULT_RATE_SCALE = 8`)
 *
 * All date operations use UTC calendar components exclusively (never local timezone getters)
 * and handle Gregorian leap years accurately (e.g., 2024/2028 Feb has 29 days, 2025 Feb has 28).
 */
import Decimal from 'decimal.js';

/** Default minor-unit scale matching SQL `DECIMAL(18,2)` money columns. */
export const DEFAULT_MONEY_SCALE = 2;

/** Default rate scale matching SQL `DECIMAL(18,8)` exchange-rate columns. */
export const DEFAULT_RATE_SCALE = 8;

/** Default banker's rounding mode (`ROUND_HALF_EVEN`). */
export const DEFAULT_MONEY_ROUNDING: Decimal.Rounding = Decimal.ROUND_HALF_EVEN;

/** High-precision internal constructor so intermediate ratios never truncate prematurely. */
export const HighPrecisionDecimal: Decimal.Constructor = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_EVEN,
});

const MS_PER_UTC_DAY = 86_400_000;
const ISO_DATE_PREFIX_RE = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/;

/** A timezone-free Gregorian calendar date. Month is 1..12; day is 1..31. */
export interface UtcCalendarDate {
  year: number;
  month: number;
  day: number;
}

/** One contiguous calendar-month slice of an inclusive `[startDate, endDate]` span. */
export interface UtcMonthlyPeriod {
  year: number;
  month: number;
  /** First day of this slice (`YYYY-MM-DD`, inclusive). */
  startDate: string;
  /** Last day of this slice (`YYYY-MM-DD`, inclusive). */
  endDate: string;
  /** Number of calendar days included in this slice (inclusive). */
  days: number;
  /** Total calendar days in this Gregorian month (28, 29, 30, or 31). */
  daysInMonth: number;
}

/** Minimal line shape required for exact balance verification. */
export interface BalanceLineInput {
  DebitAmount?: Decimal.Value | null;
  CreditAmount?: Decimal.Value | null;
}

/** Result of an exact fixed-precision journal-entry balance check. */
export interface JournalEntryBalanceResult {
  balanced: boolean;
  totalDebits: Decimal;
  totalCredits: Decimal;
  /** `totalDebits - totalCredits` (exact at the requested scale). */
  difference: Decimal;
}

function normalizeZero(value: Decimal): Decimal {
  return value.isZero() ? new Decimal(0) : value;
}

function assertValidScale(scale: number): void {
  if (!Number.isInteger(scale) || scale < 0) {
    throw new Error(`Decimal scale must be a non-negative integer; received ${String(scale)}.`);
  }
}

/**
 * Convert a numeric, string, bigint, or `Decimal` value into a finite `Decimal` instance.
 * Rejects `NaN`, `Infinity`, `-Infinity`, and unparseable values with a clear error.
 */
export function toDecimal(value: Decimal.Value): Decimal {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error(`Expected a finite decimal value; received ${String(value)}.`);
  }
  let parsed: Decimal;
  try {
    parsed = value instanceof Decimal ? value : new Decimal(value);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid decimal value '${String(value)}': ${detail}`);
  }
  if (!parsed.isFinite()) {
    throw new Error(`Expected a finite decimal value; received ${String(value)}.`);
  }
  return normalizeZero(parsed);
}

/**
 * Convert a finite `Decimal` value to a plain JS `number`, normalizing `-0` to `0`.
 */
export function decimalToNumber(value: Decimal.Value): number {
  const n = toDecimal(value).toNumber();
  return n === 0 ? 0 : n;
}

/**
 * Round a monetary amount to `scale` decimal places (default `2` for `DECIMAL(18,2)`),
 * using `roundingMode` (default `Decimal.ROUND_HALF_EVEN`).
 */
export function roundMoney(
  value: Decimal.Value,
  scale: number = DEFAULT_MONEY_SCALE,
  roundingMode: Decimal.Rounding = DEFAULT_MONEY_ROUNDING,
): Decimal {
  assertValidScale(scale);
  return normalizeZero(toDecimal(value).toDecimalPlaces(scale, roundingMode));
}

/**
 * Round an exchange or interest rate to `scale` decimal places (default `8` for `DECIMAL(18,8)`),
 * using `roundingMode` (default `Decimal.ROUND_HALF_EVEN`).
 */
export function roundRate(
  value: Decimal.Value,
  scale: number = DEFAULT_RATE_SCALE,
  roundingMode: Decimal.Rounding = DEFAULT_MONEY_ROUNDING,
): Decimal {
  assertValidScale(scale);
  return normalizeZero(toDecimal(value).toDecimalPlaces(scale, roundingMode));
}

/**
 * Sum a sequence of values using exact decimal arithmetic and round the result to `scale`.
 * Eliminates binary floating-point accumulation drift (e.g. `233.51 + 25.30 + 43.78 === 302.59`).
 */
export function sumExactMoney(
  values: ReadonlyArray<Decimal.Value>,
  scale: number = DEFAULT_MONEY_SCALE,
  roundingMode: Decimal.Rounding = DEFAULT_MONEY_ROUNDING,
): Decimal {
  assertValidScale(scale);
  let total = new Decimal(0);
  for (const value of values) {
    total = total.plus(toDecimal(value));
  }
  return roundMoney(total, scale, roundingMode);
}

/**
 * Allocate `total` across `weights` using the exact largest-remainder (Hamilton) method.
 *
 * Guarantees exact conservation at `10^-scale`:
 *   `sumExactMoney(allocations, scale) === roundMoney(total, scale, roundingMode)`
 *
 * Tie-breaking is strictly deterministic: equal remainders go to earlier indexes first.
 * Negative totals are allocated by magnitude and signed back so credit adjustments conserve too.
 */
export function allocateExactMoney(
  total: Decimal.Value,
  weights: ReadonlyArray<Decimal.Value>,
  scale: number = DEFAULT_MONEY_SCALE,
  roundingMode: Decimal.Rounding = DEFAULT_MONEY_ROUNDING,
): Decimal[] {
  assertValidScale(scale);
  if (weights.length === 0) {
    throw new Error('Cannot allocate money across an empty weight list.');
  }
  const decWeights = validateNonNegativeWeights(weights);
  const weightSum = decWeights.reduce((acc, w) => acc.plus(w), new HighPrecisionDecimal(0));
  if (weightSum.isZero()) {
    throw new Error('Allocation weights must sum to a value greater than zero.');
  }

  const target = roundMoney(total, scale, roundingMode);
  if (target.isZero()) {
    return weights.map(() => new Decimal(0));
  }

  const isNegative = target.isNegative();
  const absTarget = target.abs();
  const unitFactor = new HighPrecisionDecimal(10).pow(scale);
  const targetUnits = absTarget.times(unitFactor);

  const quotas = computeLargestRemainderQuotas(targetUnits, decWeights, weightSum);
  return distributeRemainingUnits(quotas, targetUnits, unitFactor, isNegative);
}

interface QuotaEntry {
  index: number;
  floorUnits: Decimal;
  remainder: Decimal;
}

function validateNonNegativeWeights(weights: ReadonlyArray<Decimal.Value>): Decimal[] {
  return weights.map((w, index) => {
    const dec = new HighPrecisionDecimal(toDecimal(w).toString());
    if (dec.isNegative()) {
      throw new Error(`Allocation weight at index ${index} must be non-negative; received ${dec.toString()}.`);
    }
    return dec;
  });
}

function computeLargestRemainderQuotas(
  targetUnits: Decimal,
  weights: ReadonlyArray<Decimal>,
  weightSum: Decimal,
): QuotaEntry[] {
  return weights.map((weight, index) => {
    const rawUnits = targetUnits.times(weight).div(weightSum);
    const floorUnits = rawUnits.floor();
    return { index, floorUnits, remainder: rawUnits.minus(floorUnits) };
  });
}

function distributeRemainingUnits(
  quotas: QuotaEntry[],
  targetUnits: Decimal,
  unitFactor: Decimal,
  isNegative: boolean,
): Decimal[] {
  const floorSum = quotas.reduce((acc, q) => acc.plus(q.floorUnits), new HighPrecisionDecimal(0));
  const remaining = targetUnits.minus(floorSum).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();

  const ranked = [...quotas].sort((a, b) => {
    const diff = b.remainder.comparedTo(a.remainder);
    return diff !== 0 ? diff : a.index - b.index;
  });

  const extra = new Set<number>();
  for (let i = 0; i < remaining; i++) {
    extra.add(ranked[i].index);
  }

  return quotas.map((q) => {
    const units = extra.has(q.index) ? q.floorUnits.plus(1) : q.floorUnits;
    const magnitude = new Decimal(units.div(unitFactor).toString());
    return normalizeZero(isNegative ? magnitude.negated() : magnitude);
  });
}

/** True when `year` is a Gregorian leap year. */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Exact number of calendar days in a UTC Gregorian month (`month` is 1..12). */
export function daysInUtcMonth(year: number, month: number): number {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error(`Invalid year/month: ${String(year)}-${String(month)}.`);
  }
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

/** Parse a `YYYY-MM-DD` (or ISO datetime prefix) string into validated UTC calendar parts. */
export function parseUtcCalendarDate(iso: string): UtcCalendarDate {
  const match = ISO_DATE_PREFIX_RE.exec((iso ?? '').trim());
  if (!match) {
    throw new Error(`Invalid ISO calendar date '${String(iso)}'. Expected YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const maxDay = daysInUtcMonth(year, month);
  if (day < 1 || day > maxDay) {
    throw new Error(`Calendar date '${iso}' is out of range (month ${month} of ${year} has ${maxDay} days).`);
  }
  return { year, month, day };
}

/** Format UTC calendar parts as zero-padded `YYYY-MM-DD`. */
export function formatUtcCalendarDate(date: UtcCalendarDate): string {
  const y = String(date.year).padStart(4, '0');
  const m = String(date.month).padStart(2, '0');
  const d = String(date.day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Return the last calendar day (`YYYY-MM-DD`) of a UTC Gregorian month. */
export function lastDayOfUtcMonth(year: number, month: number): string {
  return formatUtcCalendarDate({ year, month, day: daysInUtcMonth(year, month) });
}

/** Return the first calendar day (`YYYY-MM-DD`) of the UTC month following `(year, month)`. */
export function firstDayOfNextUtcMonth(year: number, month: number): string {
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return formatUtcCalendarDate({ year: nextYear, month: nextMonth, day: 1 });
}

function toUtcEpochMs(date: UtcCalendarDate): number {
  return Date.UTC(date.year, date.month - 1, date.day);
}

/** Shift an ISO calendar date by an integer number of UTC days. */
export function addUtcDays(iso: string, days: number): string {
  if (!Number.isInteger(days)) {
    throw new Error(`Day offset must be an integer; received ${String(days)}.`);
  }
  const parsed = parseUtcCalendarDate(iso);
  const shifted = new Date(toUtcEpochMs(parsed) + days * MS_PER_UTC_DAY);
  return formatUtcCalendarDate({
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  });
}

/**
 * Exact inclusive count of UTC calendar days between `startIso` and `endIso`.
 * Throws if `endIso < startIso`.
 */
export function calendarDaysInclusive(startIso: string, endIso: string): number {
  const start = parseUtcCalendarDate(startIso);
  const end = parseUtcCalendarDate(endIso);
  const diffDays = Math.round((toUtcEpochMs(end) - toUtcEpochMs(start)) / MS_PER_UTC_DAY);
  if (diffDays < 0) {
    throw new Error(`End date '${endIso}' cannot precede start date '${startIso}'.`);
  }
  return diffDays + 1;
}

/**
 * Split an inclusive `[startIso, endIso]` date range into contiguous UTC calendar-month slices.
 * Guarantees `sum(period.days) === calendarDaysInclusive(startIso, endIso)`.
 */
export function splitIntoUtcMonthlyPeriods(startIso: string, endIso: string): UtcMonthlyPeriod[] {
  const start = parseUtcCalendarDate(startIso);
  const end = parseUtcCalendarDate(endIso);
  if (toUtcEpochMs(end) < toUtcEpochMs(start)) {
    throw new Error(`End date '${endIso}' cannot precede start date '${startIso}'.`);
  }

  const periods: UtcMonthlyPeriod[] = [];
  let year = start.year;
  let month = start.month;
  let sliceStartDay = start.day;

  while (year < end.year || (year === end.year && month <= end.month)) {
    const dim = daysInUtcMonth(year, month);
    const isFinalMonth = year === end.year && month === end.month;
    const sliceEndDay = isFinalMonth ? end.day : dim;
    periods.push({
      year,
      month,
      startDate: formatUtcCalendarDate({ year, month, day: sliceStartDay }),
      endDate: formatUtcCalendarDate({ year, month, day: sliceEndDay }),
      days: sliceEndDay - sliceStartDay + 1,
      daysInMonth: dim,
    });
    if (month === 12) {
      year += 1;
      month = 1;
    } else {
      month += 1;
    }
    sliceStartDay = 1;
  }

  return periods;
}

/**
 * Advance a UTC calendar date by `months` months, clamping the day to the target month's length
 * (e.g. Jan 31 + 1 month in 2024 -> Feb 29, in 2025 -> Feb 28).
 */
export function addUtcMonthsClamped(iso: string, months: number): string {
  if (!Number.isInteger(months)) {
    throw new Error(`Month offset must be an integer; received ${String(months)}.`);
  }
  const start = parseUtcCalendarDate(iso);
  const absoluteMonth = start.year * 12 + (start.month - 1) + months;
  const year = Math.floor(absoluteMonth / 12);
  const month = (absoluteMonth % 12) + 1;
  const day = Math.min(start.day, daysInUtcMonth(year, month));
  return formatUtcCalendarDate({ year, month, day });
}

/**
 * Verify that debits equal credits using exact `Decimal.js` equality (`totalDebits.equals(totalCredits)`)
 * at `scale` decimal places (default `2` for `DECIMAL(18,2)`).
 */
export function assertJournalEntryBalanced(
  lines: ReadonlyArray<BalanceLineInput>,
  scale: number = DEFAULT_MONEY_SCALE,
  roundingMode: Decimal.Rounding = DEFAULT_MONEY_ROUNDING,
): JournalEntryBalanceResult {
  assertValidScale(scale);
  let rawDebits = new Decimal(0);
  let rawCredits = new Decimal(0);

  for (const line of lines) {
    if (line.DebitAmount != null) {
      rawDebits = rawDebits.plus(toDecimal(line.DebitAmount));
    }
    if (line.CreditAmount != null) {
      rawCredits = rawCredits.plus(toDecimal(line.CreditAmount));
    }
  }

  const totalDebits = roundMoney(rawDebits, scale, roundingMode);
  const totalCredits = roundMoney(rawCredits, scale, roundingMode);
  const difference = normalizeZero(totalDebits.minus(totalCredits));

  return {
    balanced: totalDebits.equals(totalCredits),
    totalDebits,
    totalCredits,
    difference,
  };
}
