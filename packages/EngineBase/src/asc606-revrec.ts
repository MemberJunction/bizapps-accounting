/**
 * Exact `Decimal.js` ASC 606 revenue recognition schedule engine (browser- and server-safe).
 *
 * Supports all four ASC 606 recognition methods with zero IEEE-754 floating-point arithmetic:
 *   1. `'ratable-daily'`            — calendar-day weighting across UTC monthly periods (leap-year exact)
 *   2. `'ratable-monthly'`          — equal monthly slices with configurable residual placement
 *   3. `'milestone'`                — explicit dated milestones (by percentage or fixed amount)
 *   4. `'percentage-of-completion'` — cumulative progress / cost-to-cost with catch-up adjustments
 *
 * Also provides exact Standalone Selling Price (SSP) allocation (`allocateTransactionPriceBySsp`)
 * and balanced `JournalEntryDraft` emission (`buildAsc606JournalEntryDrafts`) verified against
 * `packages/EngineBase/src/contract.ts`.
 */
import Decimal from 'decimal.js';
import type { JournalEntryDraft, JournalEntryLineDimensionDraft } from './contract.js';
import {
  DEFAULT_MONEY_ROUNDING,
  DEFAULT_MONEY_SCALE,
  HighPrecisionDecimal,
  addUtcMonthsClamped,
  allocateExactMoney,
  calendarDaysInclusive,
  decimalToNumber,
  roundMoney,
  roundRate,
  splitIntoUtcMonthlyPeriods,
  sumExactMoney,
  toDecimal,
} from './decimal-money.js';

export type Asc606RecognitionMethod =
  | 'ratable-daily'
  | 'ratable-monthly'
  | 'milestone'
  | 'percentage-of-completion';

export type Asc606ResidualPlacement = 'first' | 'last' | 'largest-remainder';

/** One performance obligation for SSP allocation. */
export interface Asc606PerformanceObligationInput {
  id: string;
  name?: string;
  standaloneSellingPrice: Decimal.Value;
}

/** One obligation's allocated share of the contract transaction price. */
export interface Asc606SspAllocationLine {
  id: string;
  name?: string;
  standaloneSellingPrice: Decimal;
  /** Fraction of total SSP rounded to 8 decimal places. */
  allocationWeight: Decimal;
  allocatedAmount: Decimal;
}

/** Result of allocating a transaction price proportionally to SSPs. */
export interface Asc606SspAllocationResult {
  transactionPrice: Decimal;
  totalSsp: Decimal;
  allocations: Asc606SspAllocationLine[];
}

/** One recognized period inside an ASC 606 schedule. */
export interface Asc606SchedulePeriod {
  periodNumber: number;
  startDate: string;
  endDate: string;
  /** Posting date for the period's revenue-recognition journal entry (`YYYY-MM-DD`). */
  recognitionDate: string;
  /** Exact amount recognized in this period (negative for PoC downward catch-up adjustments). */
  amount: Decimal;
  cumulativeRecognized: Decimal;
  remainingDeferred: Decimal;
  /** Optional metadata explaining the basis for the period amount. */
  label?: string;
  /** Days included (populated for `'ratable-daily'`). */
  days?: number;
  /** Cumulative completion ratio in `[0, 1]` rounded to 8dp (populated for `'percentage-of-completion'`). */
  cumulativePercent?: Decimal;
}

/** Full output of an ASC 606 schedule generation call. */
export interface Asc606ScheduleResult {
  method: Asc606RecognitionMethod;
  /** Monetary decimal scale used when computing the schedule amounts. */
  scale: number;
  totalAmount: Decimal;
  totalRecognized: Decimal;
  periods: Asc606SchedulePeriod[];
}

export interface Asc606RatableDailyInput {
  method: 'ratable-daily';
  totalAmount: Decimal.Value;
  startDate: string;
  endDate: string;
  scale?: number;
  roundingMode?: Decimal.Rounding;
}

export interface Asc606RatableMonthlyInput {
  method: 'ratable-monthly';
  totalAmount: Decimal.Value;
  startDate: string;
  /** Number of monthly periods (required unless `endDate` is provided). */
  periodCount?: number;
  /** Inclusive end date used to derive UTC monthly periods when `periodCount` is omitted. */
  endDate?: string;
  /** Where fractional rounding pennies land (default `'first'`). */
  residualPlacement?: Asc606ResidualPlacement;
  scale?: number;
  roundingMode?: Decimal.Rounding;
}

export type Asc606MilestoneItem =
  | {
      id?: string;
      label: string;
      recognitionDate: string;
      /** Percentage of total contract price (0..100). All milestones must sum to 100. */
      percentage: Decimal.Value;
      amount?: never;
    }
  | {
      id?: string;
      label: string;
      recognitionDate: string;
      /** Fixed monetary amount. */
      amount: Decimal.Value;
      percentage?: never;
    };

export interface Asc606MilestoneInput {
  method: 'milestone';
  totalAmount: Decimal.Value;
  milestones: ReadonlyArray<Asc606MilestoneItem>;
  /** When fixed amounts differ from `totalAmount`, plug the residual onto the last milestone. */
  reconcileResidualToLast?: boolean;
  scale?: number;
  roundingMode?: Decimal.Rounding;
}

export interface Asc606PocPeriodInput {
  startDate?: string;
  endDate: string;
  recognitionDate?: string;
  label?: string;
  /** Direct cumulative completion percentage (`0..100`). Mutually exclusive with cost-to-cost fields. */
  cumulativePercent?: Decimal.Value;
  /** Cost-to-cost numerator (cumulative actual cost incurred through this period). */
  actualCostToDate?: Decimal.Value;
  /** Cost-to-cost denominator (current estimate of total contract cost). */
  totalEstimatedCost?: Decimal.Value;
  /** Optional revised contract transaction price as of this period (for modification catch-ups). */
  revisedTotalAmount?: Decimal.Value;
}

export interface Asc606PercentageOfCompletionInput {
  method: 'percentage-of-completion';
  totalAmount: Decimal.Value;
  periods: ReadonlyArray<Asc606PocPeriodInput>;
  scale?: number;
  roundingMode?: Decimal.Rounding;
}

export type Asc606ScheduleInput =
  | Asc606RatableDailyInput
  | Asc606RatableMonthlyInput
  | Asc606MilestoneInput
  | Asc606PercentageOfCompletionInput;

/** Accounts required to emit balanced ASC 606 journal entry drafts. */
export interface Asc606AccountMap {
  /** Liability account (Deferred Revenue) debited on recognition (or Contract Asset if preferred). */
  deferredRevenueAccountId: string;
  /** Income statement Revenue account credited on recognition. */
  revenueAccountId: string;
}

export interface Asc606DraftOptions {
  entryType?: string;
  descriptionPrefix?: string;
  dimensions?: JournalEntryLineDimensionDraft[];
  linkedEntityId?: string;
  linkedRecordId?: string;
}

// ─── Standalone Selling Price (SSP) Allocation ──────────────────────────────

/**
 * Allocate a contract transaction price across multiple performance obligations strictly
 * proportional to their Standalone Selling Prices (SSPs) using largest-remainder conservation.
 * Guarantees `sumExactMoney(allocations.map(a => a.allocatedAmount), scale) === roundMoney(transactionPrice, scale)`.
 */
export function allocateTransactionPriceBySsp(
  transactionPrice: Decimal.Value,
  obligations: ReadonlyArray<Asc606PerformanceObligationInput>,
  scale: number = DEFAULT_MONEY_SCALE,
  roundingMode: Decimal.Rounding = DEFAULT_MONEY_ROUNDING,
): Asc606SspAllocationResult {
  if (obligations.length === 0) {
    throw new Error('SSP allocation requires at least one performance obligation.');
  }
  const targetPrice = roundMoney(transactionPrice, scale, roundingMode);
  const ssps = obligations.map((o) => toDecimal(o.standaloneSellingPrice));
  const totalSsp = ssps.reduce((sum, s) => sum.plus(s), new Decimal(0));
  if (totalSsp.lte(0)) {
    throw new Error('Total Standalone Selling Price (SSP) must be greater than zero.');
  }

  const allocated = allocateExactMoney(targetPrice, ssps, scale, roundingMode);
  const hpTotal = new HighPrecisionDecimal(totalSsp.toString());

  const allocations: Asc606SspAllocationLine[] = obligations.map((obligation, index) => {
    const ssp = ssps[index];
    const weight = roundRate(new HighPrecisionDecimal(ssp.toString()).div(hpTotal).toString());
    return {
      id: obligation.id,
      name: obligation.name,
      standaloneSellingPrice: ssp,
      allocationWeight: weight,
      allocatedAmount: allocated[index],
    };
  });

  return { transactionPrice: targetPrice, totalSsp, allocations };
}

// ─── Schedule Generation ─────────────────────────────────────────────────────

/** Generate an exact `Decimal.js` ASC 606 revenue recognition schedule. */
export function generateAsc606Schedule(input: Asc606ScheduleInput): Asc606ScheduleResult {
  switch (input.method) {
    case 'ratable-daily':
      return buildRatableDailySchedule(input);
    case 'ratable-monthly':
      return buildRatableMonthlySchedule(input);
    case 'milestone':
      return buildMilestoneSchedule(input);
    case 'percentage-of-completion':
      return buildPercentageOfCompletionSchedule(input);
  }
}

function buildRunningSchedulePeriods(
  totalAmount: Decimal,
  rows: ReadonlyArray<{
    startDate: string;
    endDate: string;
    recognitionDate: string;
    amount: Decimal;
    label?: string;
    days?: number;
    cumulativePercent?: Decimal;
  }>,
  scale: number,
  roundingMode: Decimal.Rounding,
): Asc606SchedulePeriod[] {
  let cumulative = new Decimal(0);
  return rows.map((row, index) => {
    cumulative = roundMoney(cumulative.plus(row.amount), scale, roundingMode);
    const remaining = roundMoney(totalAmount.minus(cumulative), scale, roundingMode);
    return {
      periodNumber: index + 1,
      startDate: row.startDate,
      endDate: row.endDate,
      recognitionDate: row.recognitionDate,
      amount: row.amount,
      cumulativeRecognized: cumulative,
      remainingDeferred: remaining,
      label: row.label,
      days: row.days,
      cumulativePercent: row.cumulativePercent,
    };
  });
}

function buildRatableDailySchedule(input: Asc606RatableDailyInput): Asc606ScheduleResult {
  const scale = input.scale ?? DEFAULT_MONEY_SCALE;
  const roundingMode = input.roundingMode ?? DEFAULT_MONEY_ROUNDING;
  const totalAmount = roundMoney(input.totalAmount, scale, roundingMode);
  const utcPeriods = splitIntoUtcMonthlyPeriods(input.startDate, input.endDate);
  const totalDays = calendarDaysInclusive(input.startDate, input.endDate);
  const dayWeights = utcPeriods.map((p) => p.days);
  const amounts = allocateExactMoney(totalAmount, dayWeights, scale, roundingMode);

  const periods = buildRunningSchedulePeriods(
    totalAmount,
    utcPeriods.map((p, i) => ({
      startDate: p.startDate,
      endDate: p.endDate,
      recognitionDate: p.endDate,
      amount: amounts[i],
      days: p.days,
      label: `${p.year}-${String(p.month).padStart(2, '0')} (${p.days}/${totalDays} days)`,
    })),
    scale,
    roundingMode,
  );

  return {
    method: 'ratable-daily',
    scale,
    totalAmount,
    totalRecognized: sumExactMoney(periods.map((p) => p.amount), scale, roundingMode),
    periods,
  };
}

function allocateEqualSlices(
  totalAmount: Decimal,
  count: number,
  placement: Asc606ResidualPlacement,
  scale: number,
  roundingMode: Decimal.Rounding,
): Decimal[] {
  if (count <= 0) {
    throw new Error('Period count must be a positive integer.');
  }
  if (placement === 'largest-remainder') {
    return allocateExactMoney(totalAmount, Array(count).fill(1), scale, roundingMode);
  }
  if (totalAmount.isZero()) {
    return Array.from({ length: count }, () => new Decimal(0));
  }

  const isNegative = totalAmount.isNegative();
  const unitFactor = new HighPrecisionDecimal(10).pow(scale);
  const totalUnits = new HighPrecisionDecimal(totalAmount.abs().toString()).times(unitFactor);
  const baseUnits = totalUnits.div(count).floor();
  const remainderUnits = totalUnits.minus(baseUnits.times(count)).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();

  return Array.from({ length: count }, (_, idx) => {
    const getsExtra = placement === 'first' ? idx < remainderUnits : idx >= count - remainderUnits;
    const units = getsExtra ? baseUnits.plus(1) : baseUnits;
    const value = new Decimal(units.div(unitFactor).toString());
    return value.isZero() ? new Decimal(0) : isNegative ? value.negated() : value;
  });
}

interface MonthlySlice {
  startDate: string;
  endDate: string;
  weight: Decimal;
}

function buildAnniversaryMonthlySlices(startDate: string, count: number): MonthlySlice[] {
  const unit = new HighPrecisionDecimal(1);
  return Array.from({ length: count }, (_, i) => {
    const sliceStart = addUtcMonthsClamped(startDate, i);
    const nextStart = addUtcMonthsClamped(startDate, i + 1);
    return { startDate: sliceStart, endDate: subtractOneDayUtc(nextStart), weight: unit };
  });
}

function buildEndDateMonthlySlices(startDate: string, endDate: string): MonthlySlice[] {
  // Validate range ordering up front via calendarDaysInclusive.
  calendarDaysInclusive(startDate, endDate);
  const slices: MonthlySlice[] = [];
  for (let i = 0; ; i++) {
    const sliceStart = addUtcMonthsClamped(startDate, i);
    if (sliceStart > endDate) {
      break;
    }
    const nextStart = addUtcMonthsClamped(startDate, i + 1);
    const fullEnd = subtractOneDayUtc(nextStart);
    if (fullEnd <= endDate) {
      slices.push({ startDate: sliceStart, endDate: fullEnd, weight: new HighPrecisionDecimal(1) });
      if (fullEnd === endDate) {
        break;
      }
    } else {
      const stubDays = calendarDaysInclusive(sliceStart, endDate);
      const fullDays = calendarDaysInclusive(sliceStart, fullEnd);
      slices.push({
        startDate: sliceStart,
        endDate,
        weight: new HighPrecisionDecimal(stubDays).div(fullDays),
      });
      break;
    }
  }
  return slices;
}

function resolveMonthlySlices(input: Asc606RatableMonthlyInput): MonthlySlice[] {
  if (input.periodCount !== undefined) {
    if (!Number.isInteger(input.periodCount) || input.periodCount < 1) {
      throw new Error(`periodCount must be a positive integer; received ${String(input.periodCount)}.`);
    }
    return buildAnniversaryMonthlySlices(input.startDate, input.periodCount);
  }
  if (input.endDate) {
    return buildEndDateMonthlySlices(input.startDate, input.endDate);
  }
  throw new Error('Ratable monthly schedule requires either periodCount or endDate.');
}

function subtractOneDayUtc(iso: string): string {
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function buildRatableMonthlySchedule(input: Asc606RatableMonthlyInput): Asc606ScheduleResult {
  const scale = input.scale ?? DEFAULT_MONEY_SCALE;
  const roundingMode = input.roundingMode ?? DEFAULT_MONEY_ROUNDING;
  const totalAmount = roundMoney(input.totalAmount, scale, roundingMode);
  const placement = input.residualPlacement ?? 'first';
  const slices = resolveMonthlySlices(input);
  const hasFractionalStub = slices.some((slice) => !slice.weight.equals(1));
  const amounts = hasFractionalStub
    ? allocateExactMoney(totalAmount, slices.map((s) => s.weight), scale, roundingMode)
    : allocateEqualSlices(totalAmount, slices.length, placement, scale, roundingMode);

  const periods = buildRunningSchedulePeriods(
    totalAmount,
    slices.map((slice, i) => ({
      startDate: slice.startDate,
      endDate: slice.endDate,
      recognitionDate: slice.endDate,
      amount: amounts[i],
      label: slice.weight.equals(1)
        ? `Month ${i + 1} of ${slices.length}`
        : `Month ${i + 1} of ${slices.length} (partial stub)`,
    })),
    scale,
    roundingMode,
  );

  return {
    method: 'ratable-monthly',
    scale,
    totalAmount,
    totalRecognized: sumExactMoney(periods.map((p) => p.amount), scale, roundingMode),
    periods,
  };
}

function buildMilestoneSchedule(input: Asc606MilestoneInput): Asc606ScheduleResult {
  const scale = input.scale ?? DEFAULT_MONEY_SCALE;
  const roundingMode = input.roundingMode ?? DEFAULT_MONEY_ROUNDING;
  const totalAmount = roundMoney(input.totalAmount, scale, roundingMode);
  if (input.milestones.length === 0) {
    throw new Error('Milestone schedule requires at least one milestone.');
  }

  const amounts = resolveMilestoneAmounts(input, totalAmount, scale, roundingMode);
  const periods = buildRunningSchedulePeriods(
    totalAmount,
    input.milestones.map((m, i) => ({
      startDate: m.recognitionDate,
      endDate: m.recognitionDate,
      recognitionDate: m.recognitionDate,
      amount: amounts[i],
      label: m.label,
    })),
    scale,
    roundingMode,
  );

  return {
    method: 'milestone',
    scale,
    totalAmount,
    totalRecognized: sumExactMoney(periods.map((p) => p.amount), scale, roundingMode),
    periods,
  };
}

function resolveMilestoneAmounts(
  input: Asc606MilestoneInput,
  totalAmount: Decimal,
  scale: number,
  roundingMode: Decimal.Rounding,
): Decimal[] {
  const hasPct = input.milestones.some((m) => m.percentage !== undefined);
  const hasAmt = input.milestones.some((m) => m.amount !== undefined);
  if (hasPct && hasAmt) {
    throw new Error('Milestones must specify either all percentages or all fixed amounts, not a mix.');
  }

  if (hasPct) {
    const pcts = input.milestones.map((m) => toDecimal(m.percentage!));
    const pctSum = pcts.reduce((acc, p) => acc.plus(p), new Decimal(0));
    if (!pctSum.equals(100)) {
      throw new Error(`Milestone percentages must sum to exactly 100; received ${pctSum.toString()}.`);
    }
    return allocateExactMoney(totalAmount, pcts, scale, roundingMode);
  }

  const amounts = input.milestones.map((m) => roundMoney(m.amount!, scale, roundingMode));
  const amountSum = sumExactMoney(amounts, scale, roundingMode);
  const diff = totalAmount.minus(amountSum);
  if (!diff.isZero()) {
    if (!input.reconcileResidualToLast) {
      throw new Error(
        `Milestone fixed amounts sum to ${amountSum.toFixed(scale)}, which does not match total contract price ${totalAmount.toFixed(scale)}.`,
      );
    }
    amounts[amounts.length - 1] = roundMoney(amounts[amounts.length - 1].plus(diff), scale, roundingMode);
  }
  return amounts;
}

function computePocRatio(period: Asc606PocPeriodInput): Decimal {
  const hasDirect = period.cumulativePercent !== undefined;
  const hasCost = period.actualCostToDate !== undefined || period.totalEstimatedCost !== undefined;
  if (hasDirect === hasCost) {
    throw new Error(
      'Each percentage-of-completion period must provide either cumulativePercent or actualCostToDate + totalEstimatedCost.',
    );
  }
  if (hasDirect) {
    const pct = new HighPrecisionDecimal(toDecimal(period.cumulativePercent!).toString());
    if (pct.lt(0) || pct.gt(100)) {
      throw new Error(`cumulativePercent must be between 0 and 100; received ${pct.toString()}.`);
    }
    return pct.div(100);
  }

  if (period.actualCostToDate === undefined || period.totalEstimatedCost === undefined) {
    throw new Error('Cost-to-cost recognition requires both actualCostToDate and totalEstimatedCost.');
  }
  const actual = new HighPrecisionDecimal(toDecimal(period.actualCostToDate).toString());
  const estimated = new HighPrecisionDecimal(toDecimal(period.totalEstimatedCost).toString());
  if (actual.lt(0)) {
    throw new Error(`actualCostToDate must be non-negative; received ${actual.toString()}.`);
  }
  if (estimated.lte(0)) {
    throw new Error(`totalEstimatedCost must be greater than zero; received ${estimated.toString()}.`);
  }
  if (actual.gt(estimated)) {
    return new HighPrecisionDecimal(1);
  }
  return actual.div(estimated);
}

function buildPocPeriodRow(
  period: Asc606PocPeriodInput,
  index: number,
  currentTotal: Decimal,
  priorCumulative: Decimal,
  scale: number,
  roundingMode: Decimal.Rounding,
): Asc606SchedulePeriod {
  const ratio = computePocRatio(period);
  const targetCumulative = roundMoney(
    new HighPrecisionDecimal(currentTotal.toString()).times(ratio).toString(),
    scale,
    roundingMode,
  );
  const periodAmount = roundMoney(targetCumulative.minus(priorCumulative), scale, roundingMode);
  return {
    periodNumber: index + 1,
    startDate: period.startDate ?? period.endDate,
    endDate: period.endDate,
    recognitionDate: period.recognitionDate ?? period.endDate,
    amount: periodAmount,
    cumulativeRecognized: targetCumulative,
    remainingDeferred: roundMoney(currentTotal.minus(targetCumulative), scale, roundingMode),
    label: period.label ?? `Period ${index + 1}`,
    cumulativePercent: roundRate(ratio.toString()),
  };
}

function buildPercentageOfCompletionSchedule(
  input: Asc606PercentageOfCompletionInput,
): Asc606ScheduleResult {
  const scale = input.scale ?? DEFAULT_MONEY_SCALE;
  const roundingMode = input.roundingMode ?? DEFAULT_MONEY_ROUNDING;
  if (input.periods.length === 0) {
    throw new Error('Percentage-of-completion schedule requires at least one period.');
  }

  let currentTotal = roundMoney(input.totalAmount, scale, roundingMode);
  let priorCumulative = new Decimal(0);
  const periods = input.periods.map((period, index) => {
    if (period.revisedTotalAmount !== undefined) {
      currentTotal = roundMoney(period.revisedTotalAmount, scale, roundingMode);
    }
    const row = buildPocPeriodRow(period, index, currentTotal, priorCumulative, scale, roundingMode);
    priorCumulative = row.cumulativeRecognized;
    return row;
  });

  return {
    method: 'percentage-of-completion',
    scale,
    totalAmount: currentTotal,
    totalRecognized: sumExactMoney(periods.map((p) => p.amount), scale, roundingMode),
    periods,
  };
}

// ─── JournalEntryDraft Emission ──────────────────────────────────────────────

/**
 * Emit one balanced `JournalEntryDraft` per non-zero period of an ASC 606 schedule.
 * Positive periods post Dr Deferred Revenue / Cr Revenue.
 * Negative catch-up periods automatically flip sides (Dr Revenue / Cr Deferred Revenue)
 * so every line amount stays strictly positive and passes `runDraftPipeline`.
 *
 * Throws if `schedule.scale > DEFAULT_MONEY_SCALE` (2), because journal entry line
 * columns are `DECIMAL(18,2)` and cannot store sub-cent amounts without altering totals.
 */
export function buildAsc606JournalEntryDrafts(
  schedule: Asc606ScheduleResult,
  accounts: Asc606AccountMap,
  options: Asc606DraftOptions = {},
): JournalEntryDraft[] {
  if (schedule.scale > DEFAULT_MONEY_SCALE) {
    throw new Error(
      `Cannot build DECIMAL(18,2) ASC 606 journal entry drafts from a scale-${schedule.scale} schedule; ` +
        `regenerate the schedule with scale <= ${DEFAULT_MONEY_SCALE} or consume the Decimal schedule directly.`,
    );
  }
  const entryType = options.entryType ?? 'RevenueRecognition';
  const prefix = options.descriptionPrefix ?? 'ASC 606 revenue recognition';
  const dims = options.dimensions && options.dimensions.length > 0 ? options.dimensions : undefined;
  const drafts: JournalEntryDraft[] = [];

  for (const period of schedule.periods) {
    if (period.amount.isZero()) {
      continue;
    }
    const isCatchUpReversal = period.amount.isNegative();
    const absAmount = decimalToNumber(period.amount.abs());
    const debitAccount = isCatchUpReversal ? accounts.revenueAccountId : accounts.deferredRevenueAccountId;
    const creditAccount = isCatchUpReversal ? accounts.deferredRevenueAccountId : accounts.revenueAccountId;
    const detail = period.label ? ` — ${period.label}` : '';
    const description = `${prefix} (Period ${period.periodNumber}${detail})`;

    drafts.push({
      EffectiveDate: period.recognitionDate,
      EntryType: entryType,
      Description: description,
      LinkedEntityID: options.linkedEntityId,
      LinkedRecordID: options.linkedRecordId,
      Lines: [
        { GLAccountID: debitAccount, DebitAmount: absAmount, Description: description, Dimensions: dims },
        { GLAccountID: creditAccount, CreditAmount: absAmount, Description: description, Dimensions: dims },
      ],
    });
  }

  return drafts;
}
