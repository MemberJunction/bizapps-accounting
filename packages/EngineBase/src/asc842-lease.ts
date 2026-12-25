/**
 * Exact `Decimal.js` ASC 842 lease present-value and effective-interest amortization engine
 * (browser- and server-safe).
 *
 * Supports:
 *   - Payment timing in `'arrears'` (end of period) and `'advance'` (beginning of period)
 *   - Stepped / escalated payments and optional residual value guarantees
 *   - `'finance'` leases (effective-interest accretion + straight-line ROU amortization)
 *   - `'operating'` leases (single straight-line total lease cost; ROU amort = SL cost - interest)
 *   - Day-1 ROU Asset measurement (`PV + InitialDirectCosts + Prepaid - LeaseIncentives`)
 *   - Exact final-period zero-out: ending Lease Liability === `0.00` AND ending ROU Asset === `0.00`
 *   - Balanced `JournalEntryDraft` emission validated cleanly through `runDraftPipeline`
 */
import Decimal from 'decimal.js';
import type { JournalEntryDraft, JournalEntryLineDimensionDraft, JournalEntryLineDraft } from './contract.js';
import {
  DEFAULT_MONEY_ROUNDING,
  DEFAULT_MONEY_SCALE,
  HighPrecisionDecimal,
  addUtcMonthsClamped,
  allocateExactMoney,
  decimalToNumber,
  roundMoney,
  roundRate,
  sumExactMoney,
  toDecimal,
} from './decimal-money.js';

export type Asc842LeaseClassification = 'finance' | 'operating';
export type Asc842PaymentTiming = 'arrears' | 'advance';

/** Input for calculating the exact present value of lease payments. */
export interface Asc842PresentValueInput {
  /** Explicit per-period lease payments (supports stepped/escalated schedules). */
  payments?: ReadonlyArray<Decimal.Value>;
  /** Base payment when using uniform/escalating payment generation instead of explicit `payments`. */
  paymentAmount?: Decimal.Value;
  /** Number of lease payment periods (used with `paymentAmount`). */
  periodCount?: number;
  /** Optional annual escalation rate as decimal (e.g., `0.03` for 3% annual step-up). */
  annualEscalationRate?: Decimal.Value;
  /** Annual incremental borrowing rate (IBR) as decimal (e.g., `0.06` for 6%). */
  annualIbr: Decimal.Value;
  /** Number of payment periods per year (default `12` for monthly). */
  paymentsPerYear?: number;
  /** `'arrears'` (end of period, default) or `'advance'` (beginning of period). */
  paymentTiming?: Asc842PaymentTiming;
  /** Optional probable residual value guarantee due at the end of the lease term. */
  residualValueGuarantee?: Decimal.Value;
  scale?: number;
  roundingMode?: Decimal.Rounding;
}

/** Output of `calculateLeasePresentValue`. */
export interface Asc842PresentValueResult {
  presentValue: Decimal;
  /** Periodic discount rate (`annualIbr / paymentsPerYear`) rounded to 8dp. */
  periodicRate: Decimal;
  /** Undiscounted sum of periodic payments plus residual value guarantee. */
  totalUndiscountedPayments: Decimal;
  /** `totalUndiscountedPayments - presentValue`. */
  totalImputedInterest: Decimal;
  /** Discounted present value of each periodic payment (exact rounded slices). */
  periodPresentValues: Decimal[];
  /** Discounted present value of the residual value guarantee (`0.00` if none). */
  residualValuePresentValue: Decimal;
  /** Resolved per-period nominal payments (rounded to `scale`). */
  resolvedPayments: Decimal[];
}

/** Input for generating a complete ASC 842 lease liability & ROU asset schedule. */
export interface Asc842LeaseScheduleInput extends Asc842PresentValueInput {
  leaseClassification: Asc842LeaseClassification;
  /** Lease commencement date (`YYYY-MM-DD`). */
  commencementDate: string;
  initialDirectCosts?: Decimal.Value;
  prepaidLeasePayments?: Decimal.Value;
  leaseIncentives?: Decimal.Value;
}

/** One period row of an ASC 842 lease amortization schedule. */
export interface Asc842LeaseSchedulePeriod {
  periodNumber: number;
  paymentDate: string;
  periodEndDate: string;
  openingLiability: Decimal;
  /** Total lease cash payment for the period (includes `residualValuePayment` on final period). */
  payment: Decimal;
  /** Probable residual value guarantee due at lease end (`0` on non-final periods). */
  residualValuePayment: Decimal;
  interestExpense: Decimal;
  principalReduction: Decimal;
  endingLiability: Decimal;
  openingRouAsset: Decimal;
  rouAmortization: Decimal;
  endingRouAsset: Decimal;
  /** Total lease expense (`interestExpense + rouAmortization`). */
  totalLeaseExpense: Decimal;
}

/** Complete output of `generateAsc842LeaseSchedule`. */
export interface Asc842LeaseScheduleResult {
  classification: Asc842LeaseClassification;
  paymentTiming: Asc842PaymentTiming;
  /** Monetary decimal scale used when computing the schedule amounts. */
  scale: number;
  commencementDate: string;
  periodicRate: Decimal;
  initialLeaseLiability: Decimal;
  initialDirectCosts: Decimal;
  prepaidLeasePayments: Decimal;
  leaseIncentives: Decimal;
  initialRouAsset: Decimal;
  residualValueGuarantee: Decimal;
  totalCashPayments: Decimal;
  totalInterestExpense: Decimal;
  totalRouAmortization: Decimal;
  totalLeaseCost: Decimal;
  periods: Asc842LeaseSchedulePeriod[];
}

/** GL accounts used to emit ASC 842 journal entry drafts. */
export interface Asc842AccountMap {
  rouAssetAccountId: string;
  leaseLiabilityAccountId: string;
  cashAccountId: string;
  interestExpenseAccountId: string;
  amortizationExpenseAccountId: string;
  /** Single lease expense account for `'operating'` leases (defaults to `amortizationExpenseAccountId`). */
  leaseExpenseAccountId?: string;
  /** Credit account for initial direct costs (defaults to `cashAccountId`). */
  initialDirectCostsAccountId?: string;
  /** Credit account for prepaid lease payments (defaults to `cashAccountId`). */
  prepaidLeasePaymentsAccountId?: string;
  /** Debit account for lease incentives received (defaults to `cashAccountId`). */
  leaseIncentiveAccountId?: string;
}

/** Optional metadata attached to emitted ASC 842 drafts. */
export interface Asc842CompanyMeta {
  descriptionPrefix?: string;
  /**
   * Optional `JournalEntryType` code override. When omitted, defaults to seeded
   * `metadata/journal-entry-types` codes: `'Adjustment'` for Day-1 initial recognition
   * and `'PeriodEndAccrual'` for periodic lease entries. Consuming apps may override
   * with domain-specific codes (e.g., `'LeaseRecognition'`, `'LeaseAmortization'`) once
   * seeded via `mj sync push` (BA-D29).
   */
  entryType?: string;
  dimensions?: JournalEntryLineDimensionDraft[];
  linkedEntityId?: string;
  linkedRecordId?: string;
}

export interface Asc842PeriodDraftGroup {
  periodNumber: number;
  entries: JournalEntryDraft[];
}

export interface Asc842JournalDraftSet {
  initialRecognition: JournalEntryDraft;
  periods: Asc842PeriodDraftGroup[];
  allDrafts: JournalEntryDraft[];
}

// ─── Payment & Present Value Calculations ────────────────────────────────────

function resolvePayments(
  input: Asc842PresentValueInput,
  scale: number,
  roundingMode: Decimal.Rounding,
): Decimal[] {
  if (input.payments && input.payments.length > 0) {
    return input.payments.map((p) => {
      const dec = roundMoney(p, scale, roundingMode);
      if (dec.isNegative()) {
        throw new Error(`Lease payment must be non-negative; received ${dec.toFixed(scale)}.`);
      }
      return dec;
    });
  }
  if (input.paymentAmount === undefined || input.periodCount === undefined) {
    throw new Error('Provide either a non-empty payments array or both paymentAmount and periodCount.');
  }
  if (!Number.isInteger(input.periodCount) || input.periodCount < 1) {
    throw new Error(`periodCount must be a positive integer; received ${String(input.periodCount)}.`);
  }
  const basePayment = new HighPrecisionDecimal(toDecimal(input.paymentAmount).toString());
  if (basePayment.isNegative()) {
    throw new Error(`paymentAmount must be non-negative; received ${basePayment.toString()}.`);
  }
  const paymentsPerYear = input.paymentsPerYear ?? 12;
  const escalation = new HighPrecisionDecimal(toDecimal(input.annualEscalationRate ?? 0).toString());

  return Array.from({ length: input.periodCount! }, (_, idx) => {
    const yearIndex = Math.floor(idx / paymentsPerYear);
    const factor = new HighPrecisionDecimal(1).plus(escalation).pow(yearIndex);
    return roundMoney(basePayment.times(factor).toString(), scale, roundingMode);
  });
}

interface DiscountedStreamResult {
  periodPresentValues: Decimal[];
  residualValuePresentValue: Decimal;
  rawTotalPv: Decimal;
}

function discountPaymentStream(
  resolvedPayments: ReadonlyArray<Decimal>,
  residual: Decimal,
  onePlusRate: Decimal,
  timing: Asc842PaymentTiming,
  scale: number,
  roundingMode: Decimal.Rounding,
): DiscountedStreamResult {
  let rawTotalPv = new HighPrecisionDecimal(0);
  const periodPresentValues: Decimal[] = resolvedPayments.map((payment, idx) => {
    const exponent = timing === 'advance' ? idx : idx + 1;
    const discountFactor = exponent === 0 ? new HighPrecisionDecimal(1) : onePlusRate.pow(exponent);
    const rawPv = new HighPrecisionDecimal(payment.toString()).div(discountFactor);
    rawTotalPv = rawTotalPv.plus(rawPv);
    return roundMoney(rawPv.toString(), scale, roundingMode);
  });

  const rawRvgPv = residual.isZero()
    ? new HighPrecisionDecimal(0)
    : new HighPrecisionDecimal(residual.toString()).div(onePlusRate.pow(resolvedPayments.length));
  rawTotalPv = rawTotalPv.plus(rawRvgPv);

  return {
    periodPresentValues,
    residualValuePresentValue: roundMoney(rawRvgPv.toString(), scale, roundingMode),
    rawTotalPv,
  };
}

/**
 * Compute exact Present Value of a lease payment stream using `Decimal.js` high-precision
 * discount factors (`(1 + r)^-t`). Supports `'arrears'` and `'advance'` timing, stepped
 * payments, and residual value guarantees.
 */
export function calculateLeasePresentValue(input: Asc842PresentValueInput): Asc842PresentValueResult {
  const scale = input.scale ?? DEFAULT_MONEY_SCALE;
  const roundingMode = input.roundingMode ?? DEFAULT_MONEY_ROUNDING;
  const paymentsPerYear = input.paymentsPerYear ?? 12;
  if (!Number.isInteger(paymentsPerYear) || paymentsPerYear < 1) {
    throw new Error(`paymentsPerYear must be a positive integer; received ${String(paymentsPerYear)}.`);
  }

  const annualIbr = new HighPrecisionDecimal(toDecimal(input.annualIbr).toString());
  if (annualIbr.isNegative()) {
    throw new Error(`annualIbr must be non-negative; received ${annualIbr.toString()}.`);
  }

  const timing: Asc842PaymentTiming = input.paymentTiming ?? 'arrears';
  const hpRate = annualIbr.div(paymentsPerYear);
  const onePlusRate = new HighPrecisionDecimal(1).plus(hpRate);
  const resolvedPayments = resolvePayments(input, scale, roundingMode);
  const residual = roundMoney(input.residualValueGuarantee ?? 0, scale, roundingMode);
  if (residual.isNegative()) {
    throw new Error(`residualValueGuarantee must be non-negative; received ${residual.toFixed(scale)}.`);
  }

  const discounted = discountPaymentStream(resolvedPayments, residual, onePlusRate, timing, scale, roundingMode);
  const presentValue = roundMoney(discounted.rawTotalPv.toString(), scale, roundingMode);
  const totalUndiscountedPayments = sumExactMoney([...resolvedPayments, residual], scale, roundingMode);
  const totalImputedInterest = roundMoney(totalUndiscountedPayments.minus(presentValue), scale, roundingMode);

  return {
    presentValue,
    periodicRate: roundRate(hpRate.toString()),
    totalUndiscountedPayments,
    totalImputedInterest,
    periodPresentValues: discounted.periodPresentValues,
    residualValuePresentValue: discounted.residualValuePresentValue,
    resolvedPayments,
  };
}

// ─── Schedule Generation ─────────────────────────────────────────────────────

const SUPPORTED_PAYMENTS_PER_YEAR = new Set([1, 2, 3, 4, 6, 12]);

interface LiabilityPeriodRow {
  openingLiability: Decimal;
  payment: Decimal;
  residualValuePayment: Decimal;
  interestExpense: Decimal;
  principalReduction: Decimal;
  endingLiability: Decimal;
}

function buildArrearsLiabilityRow(
  opening: Decimal,
  regularPayment: Decimal,
  residualPayment: Decimal,
  hpPeriodicRate: Decimal,
  isFinal: boolean,
  scale: number,
  roundingMode: Decimal.Rounding,
): LiabilityPeriodRow {
  const scheduledPayment = roundMoney(regularPayment.plus(residualPayment), scale, roundingMode);
  const interest = isFinal
    ? roundMoney(scheduledPayment.minus(opening), scale, roundingMode)
    : roundMoney(new HighPrecisionDecimal(opening.toString()).times(hpPeriodicRate).toString(), scale, roundingMode);
  const principal = isFinal ? opening : roundMoney(scheduledPayment.minus(interest), scale, roundingMode);
  const ending = isFinal ? new Decimal(0) : roundMoney(opening.minus(principal), scale, roundingMode);
  return {
    openingLiability: opening,
    payment: scheduledPayment,
    residualValuePayment: residualPayment,
    interestExpense: interest,
    principalReduction: principal,
    endingLiability: ending,
  };
}

function buildAdvanceLiabilityRow(
  opening: Decimal,
  regularPayment: Decimal,
  residualPayment: Decimal,
  hpPeriodicRate: Decimal,
  isFinal: boolean,
  scale: number,
  roundingMode: Decimal.Rounding,
): LiabilityPeriodRow {
  // Advance timing: regular payment occurs at period start; interest accrues on remaining balance.
  const scheduledPayment = roundMoney(regularPayment.plus(residualPayment), scale, roundingMode);
  const balanceAfterPayment = roundMoney(opening.minus(regularPayment), scale, roundingMode);
  const interest = isFinal
    ? roundMoney(residualPayment.minus(balanceAfterPayment), scale, roundingMode)
    : roundMoney(new HighPrecisionDecimal(balanceAfterPayment.toString()).times(hpPeriodicRate).toString(), scale, roundingMode);
  const principal = isFinal ? opening : roundMoney(scheduledPayment.minus(interest), scale, roundingMode);
  const ending = isFinal ? new Decimal(0) : roundMoney(balanceAfterPayment.plus(interest), scale, roundingMode);
  return {
    openingLiability: opening,
    payment: scheduledPayment,
    residualValuePayment: residualPayment,
    interestExpense: interest,
    principalReduction: principal,
    endingLiability: ending,
  };
}

function buildLiabilitySchedule(
  initialLiability: Decimal,
  payments: ReadonlyArray<Decimal>,
  residual: Decimal,
  hpPeriodicRate: Decimal,
  timing: Asc842PaymentTiming,
  scale: number,
  roundingMode: Decimal.Rounding,
): LiabilityPeriodRow[] {
  let balance = initialLiability;
  const lastIdx = payments.length - 1;
  return payments.map((regularPayment, i) => {
    const isFinal = i === lastIdx;
    const rvgPayment = isFinal ? residual : new Decimal(0);
    const row =
      timing === 'arrears'
        ? buildArrearsLiabilityRow(balance, regularPayment, rvgPayment, hpPeriodicRate, isFinal, scale, roundingMode)
        : buildAdvanceLiabilityRow(balance, regularPayment, rvgPayment, hpPeriodicRate, isFinal, scale, roundingMode);
    balance = row.endingLiability;
    return row;
  });
}

function periodMonthsStep(paymentsPerYear: number): number {
  if (!SUPPORTED_PAYMENTS_PER_YEAR.has(paymentsPerYear)) {
    throw new Error(
      `Unsupported paymentsPerYear (${String(paymentsPerYear)}) for ASC 842 schedule date generation. ` +
        `Supported frequencies are 1, 2, 3, 4, 6, and 12.`,
    );
  }
  return 12 / paymentsPerYear;
}

function subtractOneDayUtc(iso: string): string {
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

interface InitialRouMeasurement {
  initialDirectCosts: Decimal;
  prepaidLeasePayments: Decimal;
  leaseIncentives: Decimal;
  initialRouAsset: Decimal;
}

function measureInitialRouAsset(
  presentValue: Decimal,
  input: Asc842LeaseScheduleInput,
  scale: number,
  roundingMode: Decimal.Rounding,
): InitialRouMeasurement {
  const initialDirectCosts = roundMoney(input.initialDirectCosts ?? 0, scale, roundingMode);
  const prepaidLeasePayments = roundMoney(input.prepaidLeasePayments ?? 0, scale, roundingMode);
  const leaseIncentives = roundMoney(input.leaseIncentives ?? 0, scale, roundingMode);
  const initialRouAsset = roundMoney(
    presentValue.plus(initialDirectCosts).plus(prepaidLeasePayments).minus(leaseIncentives),
    scale,
    roundingMode,
  );
  if (initialRouAsset.isNegative()) {
    throw new Error(`Initial ROU asset cannot be negative; received ${initialRouAsset.toFixed(scale)}.`);
  }
  return { initialDirectCosts, prepaidLeasePayments, leaseIncentives, initialRouAsset };
}

function buildSchedulePeriodRow(
  row: LiabilityPeriodRow,
  idx: number,
  isFinal: boolean,
  commencementDate: string,
  stepMonths: number,
  timing: Asc842PaymentTiming,
  classification: Asc842LeaseClassification,
  openingRou: Decimal,
  targetRouSlice: Decimal,
  scale: number,
  roundingMode: Decimal.Rounding,
): Asc842LeaseSchedulePeriod {
  const periodStart = addUtcMonthsClamped(commencementDate, idx * stepMonths);
  const periodEnd = subtractOneDayUtc(addUtcMonthsClamped(commencementDate, (idx + 1) * stepMonths));
  const paymentDate = timing === 'advance' ? periodStart : periodEnd;
  const rouAmort = isFinal
    ? openingRou
    : classification === 'finance'
      ? targetRouSlice
      : roundMoney(targetRouSlice.minus(row.interestExpense), scale, roundingMode);
  const endingRou = isFinal ? new Decimal(0) : roundMoney(openingRou.minus(rouAmort), scale, roundingMode);
  return {
    periodNumber: idx + 1,
    paymentDate,
    periodEndDate: periodEnd,
    openingLiability: row.openingLiability,
    payment: row.payment,
    residualValuePayment: row.residualValuePayment,
    interestExpense: row.interestExpense,
    principalReduction: row.principalReduction,
    endingLiability: row.endingLiability,
    openingRouAsset: openingRou,
    rouAmortization: rouAmort,
    endingRouAsset: endingRou,
    totalLeaseExpense: roundMoney(row.interestExpense.plus(rouAmort), scale, roundingMode),
  };
}

function assembleSchedulePeriods(
  liabilityRows: ReadonlyArray<LiabilityPeriodRow>,
  targetRouSlices: ReadonlyArray<Decimal>,
  initialRouAsset: Decimal,
  commencementDate: string,
  stepMonths: number,
  timing: Asc842PaymentTiming,
  classification: Asc842LeaseClassification,
  scale: number,
  roundingMode: Decimal.Rounding,
): Asc842LeaseSchedulePeriod[] {
  let rouBalance = initialRouAsset;
  return liabilityRows.map((row, idx) => {
    const period = buildSchedulePeriodRow(
      row, idx, idx === liabilityRows.length - 1, commencementDate, stepMonths,
      timing, classification, rouBalance, targetRouSlices[idx], scale, roundingMode,
    );
    rouBalance = period.endingRouAsset;
    return period;
  });
}

/**
 * Generate a complete ASC 842 `'finance'` or `'operating'` lease amortization schedule.
 * Enforces exact final-period zero-out: ending Lease Liability === `0.00` AND ending ROU Asset === `0.00`.
 */
export function generateAsc842LeaseSchedule(input: Asc842LeaseScheduleInput): Asc842LeaseScheduleResult {
  const scale = input.scale ?? DEFAULT_MONEY_SCALE;
  const roundingMode = input.roundingMode ?? DEFAULT_MONEY_ROUNDING;
  const timing: Asc842PaymentTiming = input.paymentTiming ?? 'arrears';
  const paymentsPerYear = input.paymentsPerYear ?? 12;
  const stepMonths = periodMonthsStep(paymentsPerYear);

  const pv = calculateLeasePresentValue(input);
  const rou = measureInitialRouAsset(pv.presentValue, input, scale, roundingMode);
  const residual = roundMoney(input.residualValueGuarantee ?? 0, scale, roundingMode);
  const hpRate = new HighPrecisionDecimal(toDecimal(input.annualIbr).toString()).div(paymentsPerYear);
  const liabilityRows = buildLiabilitySchedule(pv.presentValue, pv.resolvedPayments, residual, hpRate, timing, scale, roundingMode);
  const totalLeaseCost = roundMoney(
    pv.totalUndiscountedPayments.plus(rou.initialDirectCosts).plus(rou.prepaidLeasePayments).minus(rou.leaseIncentives),
    scale, roundingMode,
  );
  const targetRouSlices = allocateExactMoney(
    input.leaseClassification === 'finance' ? rou.initialRouAsset : totalLeaseCost,
    Array(liabilityRows.length).fill(1), scale, roundingMode,
  );
  const periods = assembleSchedulePeriods(
    liabilityRows, targetRouSlices, rou.initialRouAsset, input.commencementDate,
    stepMonths, timing, input.leaseClassification, scale, roundingMode,
  );

  return {
    classification: input.leaseClassification, paymentTiming: timing, scale,
    commencementDate: input.commencementDate, periodicRate: pv.periodicRate,
    initialLeaseLiability: pv.presentValue, initialDirectCosts: rou.initialDirectCosts,
    prepaidLeasePayments: rou.prepaidLeasePayments, leaseIncentives: rou.leaseIncentives,
    initialRouAsset: rou.initialRouAsset, residualValueGuarantee: residual,
    totalCashPayments: pv.totalUndiscountedPayments,
    totalInterestExpense: sumExactMoney(periods.map((p) => p.interestExpense), scale, roundingMode),
    totalRouAmortization: sumExactMoney(periods.map((p) => p.rouAmortization), scale, roundingMode),
    totalLeaseCost, periods,
  };
}

// ─── JournalEntryDraft Emission ──────────────────────────────────────────────

function pushSignedLine(
  lines: JournalEntryLineDraft[],
  glAccountId: string,
  signedAmount: Decimal,
  description: string,
  dimensions?: JournalEntryLineDimensionDraft[],
): void {
  if (signedAmount.isZero()) {
    return;
  }
  const abs = decimalToNumber(signedAmount.abs());
  if (signedAmount.isPositive()) {
    lines.push({ GLAccountID: glAccountId, DebitAmount: abs, Description: description, Dimensions: dimensions });
  } else {
    lines.push({ GLAccountID: glAccountId, CreditAmount: abs, Description: description, Dimensions: dimensions });
  }
}

function buildInitialRecognitionDraft(
  schedule: Asc842LeaseScheduleResult,
  accounts: Asc842AccountMap,
  meta: Asc842CompanyMeta,
): JournalEntryDraft {
  const prefix = meta.descriptionPrefix ?? `ASC 842 ${schedule.classification} lease`;
  const description = `${prefix} — Initial Recognition`;
  const dims = meta.dimensions && meta.dimensions.length > 0 ? meta.dimensions : undefined;
  const lines: JournalEntryLineDraft[] = [];

  pushSignedLine(lines, accounts.rouAssetAccountId, schedule.initialRouAsset, description, dims);
  if (!schedule.leaseIncentives.isZero()) {
    const incentiveAccount = accounts.leaseIncentiveAccountId ?? accounts.cashAccountId;
    pushSignedLine(lines, incentiveAccount, schedule.leaseIncentives, `${description} (incentive)`, dims);
  }
  pushSignedLine(lines, accounts.leaseLiabilityAccountId, schedule.initialLeaseLiability.negated(), description, dims);
  if (!schedule.initialDirectCosts.isZero()) {
    const directCostsAccount = accounts.initialDirectCostsAccountId ?? accounts.cashAccountId;
    pushSignedLine(
      lines,
      directCostsAccount,
      schedule.initialDirectCosts.negated(),
      `${description} (initial direct costs)`,
      dims,
    );
  }
  if (!schedule.prepaidLeasePayments.isZero()) {
    const prepaidAccount = accounts.prepaidLeasePaymentsAccountId ?? accounts.cashAccountId;
    pushSignedLine(
      lines,
      prepaidAccount,
      schedule.prepaidLeasePayments.negated(),
      `${description} (prepaid lease payments)`,
      dims,
    );
  }

  return {
    EffectiveDate: schedule.commencementDate,
    EntryType: meta.entryType ?? 'Adjustment',
    Description: description,
    LinkedEntityID: meta.linkedEntityId,
    LinkedRecordID: meta.linkedRecordId,
    Lines: lines,
  };
}

function buildCashLiabilityDraft(
  amount: Decimal,
  effectiveDate: string,
  description: string,
  accounts: Asc842AccountMap,
  meta: Asc842CompanyMeta,
  entryType: string,
  dims?: JournalEntryLineDimensionDraft[],
): JournalEntryDraft | null {
  const lines: JournalEntryLineDraft[] = [];
  pushSignedLine(lines, accounts.leaseLiabilityAccountId, amount, description, dims);
  pushSignedLine(lines, accounts.cashAccountId, amount.negated(), description, dims);
  if (lines.length < 2) {
    return null;
  }
  return {
    EffectiveDate: effectiveDate,
    EntryType: entryType,
    Description: description,
    LinkedEntityID: meta.linkedEntityId,
    LinkedRecordID: meta.linkedRecordId,
    Lines: lines,
  };
}

function buildPeriodRouAmortDraft(
  period: Asc842LeaseSchedulePeriod,
  accounts: Asc842AccountMap,
  meta: Asc842CompanyMeta,
  prefix: string,
  entryType: string,
  dims?: JournalEntryLineDimensionDraft[],
): JournalEntryDraft | null {
  const amortDesc = `${prefix} — Period ${period.periodNumber} ROU Amortization`;
  const lines: JournalEntryLineDraft[] = [];
  pushSignedLine(lines, accounts.amortizationExpenseAccountId, period.rouAmortization, amortDesc, dims);
  pushSignedLine(lines, accounts.rouAssetAccountId, period.rouAmortization.negated(), amortDesc, dims);
  if (lines.length < 2) {
    return null;
  }
  return {
    EffectiveDate: period.periodEndDate,
    EntryType: entryType,
    Description: amortDesc,
    LinkedEntityID: meta.linkedEntityId,
    LinkedRecordID: meta.linkedRecordId,
    Lines: lines,
  };
}

function buildAdvanceFinanceEntries(
  period: Asc842LeaseSchedulePeriod,
  accounts: Asc842AccountMap,
  meta: Asc842CompanyMeta,
  prefix: string,
  entryType: string,
  dims?: JournalEntryLineDimensionDraft[],
): JournalEntryDraft[] {
  const entries: JournalEntryDraft[] = [];
  const regularPayment = period.payment.minus(period.residualValuePayment);
  const payDraft = buildCashLiabilityDraft(
    regularPayment, period.paymentDate, `${prefix} — Period ${period.periodNumber} Lease Payment`,
    accounts, meta, entryType, dims,
  );
  if (payDraft) entries.push(payDraft);

  const interestLines: JournalEntryLineDraft[] = [];
  const intDesc = `${prefix} — Period ${period.periodNumber} Interest Accrual`;
  pushSignedLine(interestLines, accounts.interestExpenseAccountId, period.interestExpense, intDesc, dims);
  pushSignedLine(interestLines, accounts.leaseLiabilityAccountId, period.interestExpense.negated(), intDesc, dims);
  if (interestLines.length >= 2) {
    entries.push({ EffectiveDate: period.periodEndDate, EntryType: entryType, Description: intDesc, LinkedEntityID: meta.linkedEntityId, LinkedRecordID: meta.linkedRecordId, Lines: interestLines });
  }

  const rvgDraft = buildCashLiabilityDraft(
    period.residualValuePayment, period.periodEndDate, `${prefix} — Period ${period.periodNumber} Residual Value Guarantee`,
    accounts, meta, entryType, dims,
  );
  if (rvgDraft) entries.push(rvgDraft);
  return entries;
}

function buildArrearsFinanceEntries(
  period: Asc842LeaseSchedulePeriod,
  accounts: Asc842AccountMap,
  meta: Asc842CompanyMeta,
  prefix: string,
  entryType: string,
  dims?: JournalEntryLineDimensionDraft[],
): JournalEntryDraft[] {
  const paymentLines: JournalEntryLineDraft[] = [];
  const payDesc = `${prefix} — Period ${period.periodNumber} Liability & Interest`;
  pushSignedLine(paymentLines, accounts.leaseLiabilityAccountId, period.principalReduction, payDesc, dims);
  pushSignedLine(paymentLines, accounts.interestExpenseAccountId, period.interestExpense, payDesc, dims);
  pushSignedLine(paymentLines, accounts.cashAccountId, period.payment.negated(), payDesc, dims);
  if (paymentLines.length < 2) {
    return [];
  }
  return [{
    EffectiveDate: period.paymentDate,
    EntryType: entryType,
    Description: payDesc,
    LinkedEntityID: meta.linkedEntityId,
    LinkedRecordID: meta.linkedRecordId,
    Lines: paymentLines,
  }];
}

function buildFinancePeriodEntries(
  period: Asc842LeaseSchedulePeriod,
  timing: Asc842PaymentTiming,
  accounts: Asc842AccountMap,
  meta: Asc842CompanyMeta,
  prefix: string,
  dims?: JournalEntryLineDimensionDraft[],
): JournalEntryDraft[] {
  const entryType = meta.entryType ?? 'PeriodEndAccrual';
  const entries = timing === 'advance'
    ? buildAdvanceFinanceEntries(period, accounts, meta, prefix, entryType, dims)
    : buildArrearsFinanceEntries(period, accounts, meta, prefix, entryType, dims);
  const amortDraft = buildPeriodRouAmortDraft(period, accounts, meta, prefix, entryType, dims);
  if (amortDraft) entries.push(amortDraft);
  return entries;
}

function buildAdvanceOperatingEntries(
  period: Asc842LeaseSchedulePeriod,
  accounts: Asc842AccountMap,
  meta: Asc842CompanyMeta,
  prefix: string,
  entryType: string,
  dims?: JournalEntryLineDimensionDraft[],
): JournalEntryDraft[] {
  const entries: JournalEntryDraft[] = [];
  const expenseAccount = accounts.leaseExpenseAccountId ?? accounts.amortizationExpenseAccountId;
  const regularPayment = period.payment.minus(period.residualValuePayment);

  const payDraft = buildCashLiabilityDraft(
    regularPayment, period.paymentDate, `${prefix} — Period ${period.periodNumber} Lease Payment`,
    accounts, meta, entryType, dims,
  );
  if (payDraft) entries.push(payDraft);

  const accrualDesc = `${prefix} — Period ${period.periodNumber} Operating Lease Expense`;
  const accrualLines: JournalEntryLineDraft[] = [];
  pushSignedLine(accrualLines, expenseAccount, period.totalLeaseExpense, accrualDesc, dims);
  pushSignedLine(accrualLines, accounts.leaseLiabilityAccountId, period.interestExpense.negated(), accrualDesc, dims);
  pushSignedLine(accrualLines, accounts.rouAssetAccountId, period.rouAmortization.negated(), accrualDesc, dims);
  if (accrualLines.length >= 2) {
    entries.push({ EffectiveDate: period.periodEndDate, EntryType: entryType, Description: accrualDesc, LinkedEntityID: meta.linkedEntityId, LinkedRecordID: meta.linkedRecordId, Lines: accrualLines });
  }

  const rvgDraft = buildCashLiabilityDraft(
    period.residualValuePayment, period.periodEndDate, `${prefix} — Period ${period.periodNumber} Residual Value Guarantee`,
    accounts, meta, entryType, dims,
  );
  if (rvgDraft) entries.push(rvgDraft);
  return entries;
}

function buildOperatingPeriodEntries(
  period: Asc842LeaseSchedulePeriod,
  timing: Asc842PaymentTiming,
  accounts: Asc842AccountMap,
  meta: Asc842CompanyMeta,
  prefix: string,
  dims?: JournalEntryLineDimensionDraft[],
): JournalEntryDraft[] {
  const entryType = meta.entryType ?? 'PeriodEndAccrual';
  if (timing === 'advance') {
    return buildAdvanceOperatingEntries(period, accounts, meta, prefix, entryType, dims);
  }
  const expenseAccount = accounts.leaseExpenseAccountId ?? accounts.amortizationExpenseAccountId;
  const desc = `${prefix} — Period ${period.periodNumber} Operating Lease Expense`;
  const lines: JournalEntryLineDraft[] = [];

  pushSignedLine(lines, expenseAccount, period.totalLeaseExpense, desc, dims);
  pushSignedLine(lines, accounts.leaseLiabilityAccountId, period.principalReduction, desc, dims);
  pushSignedLine(lines, accounts.rouAssetAccountId, period.rouAmortization.negated(), desc, dims);
  pushSignedLine(lines, accounts.cashAccountId, period.payment.negated(), desc, dims);

  if (lines.length < 2) {
    return [];
  }
  return [
    {
      EffectiveDate: period.periodEndDate,
      EntryType: entryType,
      Description: desc,
      LinkedEntityID: meta.linkedEntityId,
      LinkedRecordID: meta.linkedRecordId,
      Lines: lines,
    },
  ];
}

/**
 * Emit exact penny-balanced `JournalEntryDraft` entries for Day-1 initial recognition and
 * every periodic lease payment, interest accretion, and ROU asset amortization event.
 *
 * Throws if `schedule.scale > DEFAULT_MONEY_SCALE` (2), because journal entry line
 * columns are `DECIMAL(18,2)` and cannot store sub-cent amounts without unbalancing entries.
 */
export function buildAsc842JournalEntryDrafts(
  schedule: Asc842LeaseScheduleResult,
  accounts: Asc842AccountMap,
  companyMeta: Asc842CompanyMeta = {},
): Asc842JournalDraftSet {
  if (schedule.scale > DEFAULT_MONEY_SCALE) {
    throw new Error(
      `Cannot build DECIMAL(18,2) ASC 842 journal entry drafts from a scale-${schedule.scale} schedule; ` +
        `regenerate the schedule with scale <= ${DEFAULT_MONEY_SCALE} or consume the Decimal schedule directly.`,
    );
  }
  const prefix = companyMeta.descriptionPrefix ?? `ASC 842 ${schedule.classification} lease`;
  const dims = companyMeta.dimensions && companyMeta.dimensions.length > 0 ? companyMeta.dimensions : undefined;
  const initialRecognition = buildInitialRecognitionDraft(schedule, accounts, companyMeta);

  const periods: Asc842PeriodDraftGroup[] = schedule.periods.map((period) => ({
    periodNumber: period.periodNumber,
    entries:
      schedule.classification === 'finance'
        ? buildFinancePeriodEntries(period, schedule.paymentTiming, accounts, companyMeta, prefix, dims)
        : buildOperatingPeriodEntries(period, schedule.paymentTiming, accounts, companyMeta, prefix, dims),
  }));

  const allDrafts: JournalEntryDraft[] = [
    initialRecognition,
    ...periods.flatMap((group) => group.entries),
  ];

  return { initialRecognition, periods, allDrafts };
}
