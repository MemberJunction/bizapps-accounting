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
  payment: Decimal;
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
  /** Debit account for lease incentives received (defaults to `cashAccountId`). */
  leaseIncentiveAccountId?: string;
}

/** Optional metadata attached to emitted ASC 842 drafts. */
export interface Asc842CompanyMeta {
  descriptionPrefix?: string;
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

  let rawTotalPv = new HighPrecisionDecimal(0);
  const periodPresentValues: Decimal[] = resolvedPayments.map((payment, idx) => {
    const exponent = timing === 'advance' ? idx : idx + 1;
    const discountFactor = exponent === 0 ? new HighPrecisionDecimal(1) : onePlusRate.pow(exponent);
    const rawPv = new HighPrecisionDecimal(payment.toString()).div(discountFactor);
    rawTotalPv = rawTotalPv.plus(rawPv);
    return roundMoney(rawPv.toString(), scale, roundingMode);
  });

  const rvgDiscountFactor = onePlusRate.pow(resolvedPayments.length);
  const rawRvgPv = residual.isZero()
    ? new HighPrecisionDecimal(0)
    : new HighPrecisionDecimal(residual.toString()).div(rvgDiscountFactor);
  rawTotalPv = rawTotalPv.plus(rawRvgPv);

  const presentValue = roundMoney(rawTotalPv.toString(), scale, roundingMode);
  const residualValuePresentValue = roundMoney(rawRvgPv.toString(), scale, roundingMode);
  const totalUndiscountedPayments = sumExactMoney([...resolvedPayments, residual], scale, roundingMode);
  const totalImputedInterest = roundMoney(totalUndiscountedPayments.minus(presentValue), scale, roundingMode);

  return {
    presentValue,
    periodicRate: roundRate(hpRate.toString()),
    totalUndiscountedPayments,
    totalImputedInterest,
    periodPresentValues,
    residualValuePresentValue,
    resolvedPayments,
  };
}

// ─── Schedule Generation ─────────────────────────────────────────────────────

interface LiabilityPeriodRow {
  openingLiability: Decimal;
  payment: Decimal;
  interestExpense: Decimal;
  principalReduction: Decimal;
  endingLiability: Decimal;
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
  const rows: LiabilityPeriodRow[] = [];
  let balance = initialLiability;
  const lastIdx = payments.length - 1;

  for (let i = 0; i < payments.length; i++) {
    const isFinal = i === lastIdx;
    const scheduledPayment = isFinal ? roundMoney(payments[i].plus(residual), scale, roundingMode) : payments[i];
    const opening = balance;

    if (timing === 'arrears') {
      const interest = isFinal
        ? roundMoney(scheduledPayment.minus(opening), scale, roundingMode)
        : roundMoney(new HighPrecisionDecimal(opening.toString()).times(hpPeriodicRate).toString(), scale, roundingMode);
      const principal = isFinal ? opening : roundMoney(scheduledPayment.minus(interest), scale, roundingMode);
      const ending = isFinal ? new Decimal(0) : roundMoney(opening.minus(principal), scale, roundingMode);
      rows.push({ openingLiability: opening, payment: scheduledPayment, interestExpense: interest, principalReduction: principal, endingLiability: ending });
      balance = ending;
    } else {
      // Advance timing: payment occurs at start of period; interest accrues on remaining balance.
      const balanceAfterPayment = roundMoney(opening.minus(payments[i]), scale, roundingMode);
      const interest = isFinal
        ? roundMoney(residual.minus(balanceAfterPayment), scale, roundingMode)
        : roundMoney(new HighPrecisionDecimal(balanceAfterPayment.toString()).times(hpPeriodicRate).toString(), scale, roundingMode);
      const principal = isFinal
        ? roundMoney(opening.minus(new Decimal(0)), scale, roundingMode)
        : roundMoney(scheduledPayment.minus(interest), scale, roundingMode);
      const ending = isFinal ? new Decimal(0) : roundMoney(balanceAfterPayment.plus(interest), scale, roundingMode);
      rows.push({ openingLiability: opening, payment: scheduledPayment, interestExpense: interest, principalReduction: principal, endingLiability: ending });
      balance = ending;
    }
  }

  return rows;
}

function periodMonthsStep(paymentsPerYear: number): number {
  if (12 % paymentsPerYear === 0) {
    return 12 / paymentsPerYear;
  }
  return 1;
}

function subtractOneDayUtc(iso: string): string {
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return `${String(d.getUTCFullYear()).padStart(4, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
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

  const pv = calculateLeasePresentValue(input);
  const initialDirectCosts = roundMoney(input.initialDirectCosts ?? 0, scale, roundingMode);
  const prepaidLeasePayments = roundMoney(input.prepaidLeasePayments ?? 0, scale, roundingMode);
  const leaseIncentives = roundMoney(input.leaseIncentives ?? 0, scale, roundingMode);
  const residual = roundMoney(input.residualValueGuarantee ?? 0, scale, roundingMode);

  const initialRouAsset = roundMoney(
    pv.presentValue.plus(initialDirectCosts).plus(prepaidLeasePayments).minus(leaseIncentives),
    scale,
    roundingMode,
  );
  if (initialRouAsset.isNegative()) {
    throw new Error(`Initial ROU asset cannot be negative; received ${initialRouAsset.toFixed(scale)}.`);
  }

  const hpRate = new HighPrecisionDecimal(toDecimal(input.annualIbr).toString()).div(paymentsPerYear);
  const liabilityRows = buildLiabilitySchedule(
    pv.presentValue,
    pv.resolvedPayments,
    residual,
    hpRate,
    timing,
    scale,
    roundingMode,
  );

  const periodCount = liabilityRows.length;
  const totalCashPayments = pv.totalUndiscountedPayments;
  const totalLeaseCost = roundMoney(
    totalCashPayments.plus(initialDirectCosts).plus(prepaidLeasePayments).minus(leaseIncentives),
    scale,
    roundingMode,
  );
  const targetRouSlices =
    input.leaseClassification === 'finance'
      ? allocateExactMoney(initialRouAsset, Array(periodCount).fill(1), scale, roundingMode)
      : allocateExactMoney(totalLeaseCost, Array(periodCount).fill(1), scale, roundingMode);

  const stepMonths = periodMonthsStep(paymentsPerYear);
  let rouBalance = initialRouAsset;
  const periods: Asc842LeaseSchedulePeriod[] = liabilityRows.map((row, idx) => {
    const isFinal = idx === periodCount - 1;
    const periodStart = addUtcMonthsClamped(input.commencementDate, idx * stepMonths);
    const nextStart = addUtcMonthsClamped(input.commencementDate, (idx + 1) * stepMonths);
    const periodEnd = subtractOneDayUtc(nextStart);
    const paymentDate = timing === 'advance' ? periodStart : periodEnd;

    const openingRou = rouBalance;
    const rouAmort = isFinal
      ? openingRou
      : input.leaseClassification === 'finance'
        ? targetRouSlices[idx]
        : roundMoney(targetRouSlices[idx].minus(row.interestExpense), scale, roundingMode);
    const endingRou = isFinal ? new Decimal(0) : roundMoney(openingRou.minus(rouAmort), scale, roundingMode);
    const totalExpense = roundMoney(row.interestExpense.plus(rouAmort), scale, roundingMode);
    rouBalance = endingRou;

    return {
      periodNumber: idx + 1,
      paymentDate,
      periodEndDate: periodEnd,
      openingLiability: row.openingLiability,
      payment: row.payment,
      interestExpense: row.interestExpense,
      principalReduction: row.principalReduction,
      endingLiability: row.endingLiability,
      openingRouAsset: openingRou,
      rouAmortization: rouAmort,
      endingRouAsset: endingRou,
      totalLeaseExpense: totalExpense,
    };
  });

  return {
    classification: input.leaseClassification,
    paymentTiming: timing,
    commencementDate: input.commencementDate,
    periodicRate: pv.periodicRate,
    initialLeaseLiability: pv.presentValue,
    initialDirectCosts,
    prepaidLeasePayments,
    leaseIncentives,
    initialRouAsset,
    residualValueGuarantee: residual,
    totalCashPayments,
    totalInterestExpense: sumExactMoney(periods.map((p) => p.interestExpense), scale, roundingMode),
    totalRouAmortization: sumExactMoney(periods.map((p) => p.rouAmortization), scale, roundingMode),
    totalLeaseCost,
    periods,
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
  const directCostsAccount = accounts.initialDirectCostsAccountId ?? accounts.cashAccountId;
  const upfrontCashOut = schedule.initialDirectCosts.plus(schedule.prepaidLeasePayments);
  if (!upfrontCashOut.isZero()) {
    pushSignedLine(lines, directCostsAccount, upfrontCashOut.negated(), `${description} (IDC/prepaid)`, dims);
  }

  return {
    EffectiveDate: schedule.commencementDate,
    EntryType: meta.entryType ?? 'LeaseRecognition',
    Description: description,
    LinkedEntityID: meta.linkedEntityId,
    LinkedRecordID: meta.linkedRecordId,
    Lines: lines,
  };
}

function buildFinancePeriodEntries(
  period: Asc842LeaseSchedulePeriod,
  accounts: Asc842AccountMap,
  meta: Asc842CompanyMeta,
  prefix: string,
  dims?: JournalEntryLineDimensionDraft[],
): JournalEntryDraft[] {
  const entryType = meta.entryType ?? 'LeaseAmortization';
  const entries: JournalEntryDraft[] = [];

  const paymentLines: JournalEntryLineDraft[] = [];
  const payDesc = `${prefix} — Period ${period.periodNumber} Liability & Interest`;
  pushSignedLine(paymentLines, accounts.leaseLiabilityAccountId, period.principalReduction, payDesc, dims);
  pushSignedLine(paymentLines, accounts.interestExpenseAccountId, period.interestExpense, payDesc, dims);
  pushSignedLine(paymentLines, accounts.cashAccountId, period.payment.negated(), payDesc, dims);
  if (paymentLines.length >= 2) {
    entries.push({
      EffectiveDate: period.paymentDate,
      EntryType: entryType,
      Description: payDesc,
      LinkedEntityID: meta.linkedEntityId,
      LinkedRecordID: meta.linkedRecordId,
      Lines: paymentLines,
    });
  }

  const amortLines: JournalEntryLineDraft[] = [];
  const amortDesc = `${prefix} — Period ${period.periodNumber} ROU Amortization`;
  pushSignedLine(amortLines, accounts.amortizationExpenseAccountId, period.rouAmortization, amortDesc, dims);
  pushSignedLine(amortLines, accounts.rouAssetAccountId, period.rouAmortization.negated(), amortDesc, dims);
  if (amortLines.length >= 2) {
    entries.push({
      EffectiveDate: period.periodEndDate,
      EntryType: entryType,
      Description: amortDesc,
      LinkedEntityID: meta.linkedEntityId,
      LinkedRecordID: meta.linkedRecordId,
      Lines: amortLines,
    });
  }

  return entries;
}

function buildOperatingPeriodEntries(
  period: Asc842LeaseSchedulePeriod,
  accounts: Asc842AccountMap,
  meta: Asc842CompanyMeta,
  prefix: string,
  dims?: JournalEntryLineDimensionDraft[],
): JournalEntryDraft[] {
  const entryType = meta.entryType ?? 'LeaseAmortization';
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
 */
export function buildAsc842JournalEntryDrafts(
  schedule: Asc842LeaseScheduleResult,
  accounts: Asc842AccountMap,
  companyMeta: Asc842CompanyMeta = {},
): Asc842JournalDraftSet {
  const prefix = companyMeta.descriptionPrefix ?? `ASC 842 ${schedule.classification} lease`;
  const dims = companyMeta.dimensions && companyMeta.dimensions.length > 0 ? companyMeta.dimensions : undefined;
  const initialRecognition = buildInitialRecognitionDraft(schedule, accounts, companyMeta);

  const periods: Asc842PeriodDraftGroup[] = schedule.periods.map((period) => ({
    periodNumber: period.periodNumber,
    entries:
      schedule.classification === 'finance'
        ? buildFinancePeriodEntries(period, accounts, companyMeta, prefix, dims)
        : buildOperatingPeriodEntries(period, accounts, companyMeta, prefix, dims),
  }));

  const allDrafts: JournalEntryDraft[] = [
    initialRecognition,
    ...periods.flatMap((group) => group.entries),
  ];

  return { initialRecognition, periods, allDrafts };
}
