import { describe, it, expect } from 'vitest';
import {
  buildAsc842JournalEntryDrafts,
  calculateLeasePresentValue,
  generateAsc842LeaseSchedule,
  type Asc842AccountMap,
} from '../asc842-lease.js';
import { assertJournalEntryBalanced } from '../decimal-money.js';
import { runDraftPipeline, type PipelineLookups } from '../pipeline.js';

const CO_ID = 'ca000000-0000-4000-8000-000000000001';
const ACCOUNTS: Asc842AccountMap = {
  rouAssetAccountId: 'aa000000-0000-4000-8000-000000001500',
  leaseLiabilityAccountId: 'aa000000-0000-4000-8000-000000002500',
  cashAccountId: 'aa000000-0000-4000-8000-000000001000',
  interestExpenseAccountId: 'aa000000-0000-4000-8000-000000006100',
  amortizationExpenseAccountId: 'aa000000-0000-4000-8000-000000006200',
  leaseExpenseAccountId: 'aa000000-0000-4000-8000-000000006300',
};

const ACCOUNT_SET = new Set(Object.values(ACCOUNTS));

// Exact set of codes seeded in metadata/journal-entry-types/.journal-entry-types.json
const SEEDED_ENTRY_TYPES = new Set([
  'manual',
  'reversal',
  'adjustment',
  'openingbalance',
  'journalentrybatchsummary',
  'fxrevaluation',
  'periodendaccrual',
  'writeoff',
]);

const lookups: PipelineLookups = {
  accountByID: (id) => {
    const k = id.toLowerCase();
    if (ACCOUNT_SET.has(k)) {
      return { ID: k, CompanyID: CO_ID, IsActive: true };
    }
    return undefined;
  },
  entryTypeByCode: (code) => {
    const k = code.toLowerCase();
    if (SEEDED_ENTRY_TYPES.has(k)) {
      return { ID: `et-${k}`, Code: code, IsActive: true, IsJournalEntryBatchSummary: k === 'journalentrybatchsummary' };
    }
    return undefined;
  },
  dimensionExists: () => false,
  dimensionValueBelongs: () => false,
};

describe('ASC 842 lease present-value and amortization engine', () => {
  it('calculates exact present value for arrears, advance, zero IBR, escalation, and RVG', () => {
    const arrears = calculateLeasePresentValue({
      paymentAmount: '1000.00',
      periodCount: 36,
      annualIbr: '0.06',
      paymentsPerYear: 12,
      paymentTiming: 'arrears',
    });
    // Exact PV of $1,000/mo for 36 mos at 0.5%/mo = 1000 * (1 - 1.005^-36) / 0.005 = 32,871.02
    expect(arrears.presentValue.toFixed(2)).toBe('32871.02');
    expect(arrears.totalUndiscountedPayments.toFixed(2)).toBe('36000.00');
    expect(arrears.totalImputedInterest.toFixed(2)).toBe('3128.98');

    const advance = calculateLeasePresentValue({
      paymentAmount: '1000.00',
      periodCount: 36,
      annualIbr: '0.06',
      paymentsPerYear: 12,
      paymentTiming: 'advance',
    });
    // PV(advance) = PV(arrears) * 1.005 = 33,035.37
    expect(advance.presentValue.toFixed(2)).toBe('33035.37');
    expect(advance.presentValue.gt(arrears.presentValue)).toBe(true);

    const zeroRate = calculateLeasePresentValue({
      paymentAmount: '1000.00',
      periodCount: 12,
      annualIbr: '0',
    });
    expect(zeroRate.presentValue.toFixed(2)).toBe('12000.00');
    expect(zeroRate.totalImputedInterest.toFixed(2)).toBe('0.00');

    const steppedWithRvg = calculateLeasePresentValue({
      paymentAmount: '1000.00',
      periodCount: 24,
      annualEscalationRate: '0.03',
      annualIbr: '0.06',
      residualValueGuarantee: '2000.00',
    });
    expect(steppedWithRvg.resolvedPayments[0].toFixed(2)).toBe('1000.00');
    expect(steppedWithRvg.resolvedPayments[12].toFixed(2)).toBe('1030.00');
    expect(steppedWithRvg.residualValuePresentValue.gt(0)).toBe(true);
  });

  it('generates a 36-month finance lease with exact 0.00 ending balances and valid JE drafts', () => {
    const schedule = generateAsc842LeaseSchedule({
      leaseClassification: 'finance',
      commencementDate: '2026-01-01',
      paymentAmount: '2500.00',
      periodCount: 36,
      annualIbr: '0.06',
      initialDirectCosts: '1200.00',
      prepaidLeasePayments: '500.00',
      leaseIncentives: '700.00',
      paymentTiming: 'arrears',
    });

    expect(schedule.periods).toHaveLength(36);
    expect(schedule.initialRouAsset.toFixed(2)).toBe(
      schedule.initialLeaseLiability.plus('1000.00').toFixed(2),
    );

    const last = schedule.periods[35];
    expect(last.endingLiability.toFixed(2)).toBe('0.00');
    expect(last.endingRouAsset.toFixed(2)).toBe('0.00');
    expect(schedule.totalRouAmortization.toFixed(2)).toBe(schedule.initialRouAsset.toFixed(2));
    expect(schedule.totalInterestExpense.plus(schedule.initialLeaseLiability).toFixed(2)).toBe(
      schedule.totalCashPayments.toFixed(2),
    );

    const drafts = buildAsc842JournalEntryDrafts(schedule, ACCOUNTS);
    expect(drafts.allDrafts.length).toBe(1 + 36 * 2);
    expect(drafts.initialRecognition.EntryType).toBe('Adjustment');
    expect(drafts.periods[0].entries[0].EntryType).toBe('PeriodEndAccrual');

    for (const draft of drafts.allDrafts) {
      expect(assertJournalEntryBalanced(draft.Lines).balanced).toBe(true);
      const outcome = runDraftPipeline(draft, lookups);
      expect(outcome.errors).toEqual([]);
    }
  });

  it('generates a 36-month operating lease with straight-line cost, exact 0.00 endings, and valid JEs', () => {
    const schedule = generateAsc842LeaseSchedule({
      leaseClassification: 'operating',
      commencementDate: '2026-01-01',
      paymentAmount: '4000.00',
      periodCount: 36,
      annualEscalationRate: '0.03',
      annualIbr: '0.055',
      initialDirectCosts: '2400.00',
      leaseIncentives: '1200.00',
      paymentTiming: 'arrears',
    });

    expect(schedule.periods).toHaveLength(36);
    const last = schedule.periods[35];
    expect(last.endingLiability.toFixed(2)).toBe('0.00');
    expect(last.endingRouAsset.toFixed(2)).toBe('0.00');
    expect(schedule.totalRouAmortization.toFixed(2)).toBe(schedule.initialRouAsset.toFixed(2));

    // Periods 1..35 carry uniform straight-line total lease cost (within 1 cent rounding).
    const firstCost = schedule.periods[0].totalLeaseExpense;
    for (let i = 0; i < 35; i++) {
      expect(schedule.periods[i].totalLeaseExpense.minus(firstCost).abs().lte('0.01')).toBe(true);
    }

    const drafts = buildAsc842JournalEntryDrafts(schedule, ACCOUNTS);
    expect(drafts.allDrafts.length).toBe(1 + 36);

    for (const draft of drafts.allDrafts) {
      expect(assertJournalEntryBalanced(draft.Lines).balanced).toBe(true);
      const outcome = runDraftPipeline(draft, lookups);
      expect(outcome.errors).toEqual([]);
    }
  });

  it('handles advance-payment finance leases with residual value guarantee and exact EffectiveDates', () => {
    const schedule = generateAsc842LeaseSchedule({
      leaseClassification: 'finance',
      commencementDate: '2026-01-15',
      paymentAmount: '1500.00',
      periodCount: 3,
      annualIbr: '0.072',
      paymentTiming: 'advance',
      residualValueGuarantee: '5000.00',
    });

    const last = schedule.periods[2];
    expect(last.endingLiability.toFixed(2)).toBe('0.00');
    expect(last.endingRouAsset.toFixed(2)).toBe('0.00');
    expect(last.residualValuePayment.toFixed(2)).toBe('5000.00');

    const drafts = buildAsc842JournalEntryDrafts(schedule, ACCOUNTS);
    // Period 1: cash payment at period start (2026-01-15), interest accrual & ROU amort at period end (2026-02-14).
    const p1 = drafts.periods[0].entries;
    expect(p1[0].EffectiveDate).toBe('2026-01-15');
    expect(p1[0].Description).toMatch(/Lease Payment/);
    expect(p1[1].EffectiveDate).toBe('2026-02-14');
    expect(p1[1].Description).toMatch(/Interest Accrual/);
    expect(p1[2].EffectiveDate).toBe('2026-02-14');
    expect(p1[2].Description).toMatch(/ROU Amortization/);

    // Final period: regular payment at start (2026-03-15); interest, RVG payment, and ROU amort at lease end (2026-04-14).
    const p3 = drafts.periods[2].entries;
    expect(p3[0].EffectiveDate).toBe('2026-03-15');
    expect(p3[0].Lines.find((l) => l.CreditAmount != null)?.CreditAmount).toBe(1500);
    const rvgEntry = p3.find((e) => e.Description?.includes('Residual Value Guarantee'));
    expect(rvgEntry).toBeDefined();
    expect(rvgEntry!.EffectiveDate).toBe('2026-04-14');
    expect(rvgEntry!.Lines.find((l) => l.CreditAmount != null)?.CreditAmount).toBe(5000);

    for (const draft of drafts.allDrafts) {
      expect(assertJournalEntryBalanced(draft.Lines).balanced).toBe(true);
      expect(runDraftPipeline(draft, lookups).errors).toEqual([]);
    }
  });

  it('handles advance-payment operating leases with payment dated at period start and accrual at period end', () => {
    const schedule = generateAsc842LeaseSchedule({
      leaseClassification: 'operating',
      commencementDate: '2026-01-15',
      paymentAmount: '2000.00',
      periodCount: 3,
      annualIbr: '0.06',
      paymentTiming: 'advance',
      residualValueGuarantee: '1000.00',
    });

    const last = schedule.periods[2];
    expect(last.endingLiability.toFixed(2)).toBe('0.00');
    expect(last.endingRouAsset.toFixed(2)).toBe('0.00');

    const drafts = buildAsc842JournalEntryDrafts(schedule, ACCOUNTS);
    const p1 = drafts.periods[0].entries;
    expect(p1).toHaveLength(2);
    expect(p1[0].EffectiveDate).toBe('2026-01-15');
    expect(p1[0].Description).toMatch(/Lease Payment/);
    expect(p1[1].EffectiveDate).toBe('2026-02-14');
    expect(p1[1].Description).toMatch(/Operating Lease Expense/);

    const p3 = drafts.periods[2].entries;
    const rvgEntry = p3.find((e) => e.Description?.includes('Residual Value Guarantee'));
    expect(rvgEntry).toBeDefined();
    expect(rvgEntry!.EffectiveDate).toBe('2026-04-14');

    for (const draft of drafts.allDrafts) {
      expect(assertJournalEntryBalanced(draft.Lines).balanced).toBe(true);
      expect(runDraftPipeline(draft, lookups).errors).toEqual([]);
    }
  });

  it('generates exact dates for supported frequencies and rejects unsupported paymentsPerYear', () => {
    const quarterly = generateAsc842LeaseSchedule({
      leaseClassification: 'finance',
      commencementDate: '2026-01-01',
      paymentAmount: '3000.00',
      periodCount: 4,
      paymentsPerYear: 4,
      annualIbr: '0.08',
    });
    expect(quarterly.periods.map((p) => p.periodEndDate)).toEqual([
      '2026-03-31',
      '2026-06-30',
      '2026-09-30',
      '2026-12-31',
    ]);

    const annual = generateAsc842LeaseSchedule({
      leaseClassification: 'finance',
      commencementDate: '2026-01-01',
      paymentAmount: '12000.00',
      periodCount: 2,
      paymentsPerYear: 1,
      annualIbr: '0.05',
    });
    expect(annual.periods.map((p) => p.periodEndDate)).toEqual(['2026-12-31', '2027-12-31']);

    for (const unsupported of [5, 24, 26, 52]) {
      expect(() =>
        generateAsc842LeaseSchedule({
          leaseClassification: 'finance',
          commencementDate: '2026-01-01',
          paymentAmount: '500.00',
          periodCount: unsupported,
          paymentsPerYear: unsupported,
          annualIbr: '0.06',
        }),
      ).toThrow(/Unsupported paymentsPerYear/i);
    }
  });

  it('credits initial direct costs and prepaid lease payments to separate accounts on Day-1 recognition', () => {
    const accruedLegalId = 'aa000000-0000-4000-8000-000000002600';
    const prepaidRentId = 'aa000000-0000-4000-8000-000000001400';
    const incentiveClearingId = 'aa000000-0000-4000-8000-000000001450';
    const extendedAccounts: Asc842AccountMap = {
      ...ACCOUNTS,
      initialDirectCostsAccountId: accruedLegalId,
      prepaidLeasePaymentsAccountId: prepaidRentId,
      leaseIncentiveAccountId: incentiveClearingId,
    };
    const extendedAccountSet = new Set(Object.values(extendedAccounts));
    const extendedLookups: PipelineLookups = {
      ...lookups,
      accountByID: (id) => {
        const k = id.toLowerCase();
        if (extendedAccountSet.has(k)) {
          return { ID: k, CompanyID: CO_ID, IsActive: true };
        }
        return undefined;
      },
    };

    const schedule = generateAsc842LeaseSchedule({
      leaseClassification: 'finance',
      commencementDate: '2026-01-01',
      paymentAmount: '1000.00',
      periodCount: 12,
      annualIbr: '0.06',
      initialDirectCosts: '200.00',
      prepaidLeasePayments: '500.00',
      leaseIncentives: '150.00',
    });

    const drafts = buildAsc842JournalEntryDrafts(schedule, extendedAccounts);
    const day1 = drafts.initialRecognition;

    const idcLine = day1.Lines.find((l) => l.GLAccountID === accruedLegalId);
    const prepaidLine = day1.Lines.find((l) => l.GLAccountID === prepaidRentId);
    const incentiveLine = day1.Lines.find((l) => l.GLAccountID === incentiveClearingId);
    const cashLine = day1.Lines.find((l) => l.GLAccountID === ACCOUNTS.cashAccountId);
    const rouLine = day1.Lines.find((l) => l.GLAccountID === ACCOUNTS.rouAssetAccountId);
    const liabilityLine = day1.Lines.find((l) => l.GLAccountID === ACCOUNTS.leaseLiabilityAccountId);

    expect(rouLine?.DebitAmount).toBe(Number(schedule.initialRouAsset.toFixed(2)));
    expect(incentiveLine?.DebitAmount).toBe(150);
    expect(liabilityLine?.CreditAmount).toBe(Number(schedule.initialLeaseLiability.toFixed(2)));
    expect(idcLine).toBeDefined();
    expect(idcLine?.CreditAmount).toBe(200);
    expect(idcLine?.DebitAmount).toBeUndefined();
    expect(idcLine?.Description).toContain('initial direct costs');
    expect(prepaidLine).toBeDefined();
    expect(prepaidLine?.CreditAmount).toBe(500);
    expect(prepaidLine?.DebitAmount).toBeUndefined();
    expect(prepaidLine?.Description).toContain('prepaid lease payments');
    expect(cashLine).toBeUndefined();

    expect(assertJournalEntryBalanced(day1.Lines).balanced).toBe(true);
    expect(runDraftPipeline(day1, extendedLookups).errors).toEqual([]);

    // When prepaidLeasePaymentsAccountId is omitted, prepaid falls back to cashAccountId (NOT initialDirectCostsAccountId).
    const fallbackAccounts: Asc842AccountMap = {
      ...ACCOUNTS,
      initialDirectCostsAccountId: accruedLegalId,
    };
    const fallbackDay1 = buildAsc842JournalEntryDrafts(schedule, fallbackAccounts).initialRecognition;
    expect(fallbackDay1.Lines.find((l) => l.GLAccountID === accruedLegalId)?.CreditAmount).toBe(200);
    expect(
      fallbackDay1.Lines.find((l) => l.GLAccountID === ACCOUNTS.cashAccountId && l.CreditAmount != null)?.CreditAmount,
    ).toBe(500);
    expect(
      fallbackDay1.Lines.find((l) => l.GLAccountID === ACCOUNTS.cashAccountId && l.DebitAmount != null)?.DebitAmount,
    ).toBe(150);
    expect(assertJournalEntryBalanced(fallbackDay1.Lines).balanced).toBe(true);
    expect(runDraftPipeline(fallbackDay1, extendedLookups).errors).toEqual([]);
  });

  it('rejects building DECIMAL(18,2) drafts from a scale-3 ASC 842 schedule', () => {
    const kwdSchedule = generateAsc842LeaseSchedule({
      leaseClassification: 'finance',
      commencementDate: '2026-01-01',
      paymentAmount: '100.000',
      periodCount: 3,
      annualIbr: '0.06',
      scale: 3,
    });
    expect(() => buildAsc842JournalEntryDrafts(kwdSchedule, ACCOUNTS)).toThrow(/DECIMAL\(18,2\)/);
  });
});
