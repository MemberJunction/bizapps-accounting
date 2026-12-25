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
    if (k === 'leaserecognition' || k === 'leaseamortization') {
      return { ID: `et-${k}`, Code: code, IsActive: true, IsJournalEntryBatchSummary: false };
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

  it('handles advance-payment leases with residual value guarantee and zero final balances', () => {
    const schedule = generateAsc842LeaseSchedule({
      leaseClassification: 'finance',
      commencementDate: '2026-01-01',
      paymentAmount: '1500.00',
      periodCount: 12,
      annualIbr: '0.072',
      paymentTiming: 'advance',
      residualValueGuarantee: '5000.00',
    });

    const last = schedule.periods[11];
    expect(last.endingLiability.toFixed(2)).toBe('0.00');
    expect(last.endingRouAsset.toFixed(2)).toBe('0.00');

    const drafts = buildAsc842JournalEntryDrafts(schedule, ACCOUNTS);
    for (const draft of drafts.allDrafts) {
      expect(assertJournalEntryBalanced(draft.Lines).balanced).toBe(true);
      expect(runDraftPipeline(draft, lookups).errors).toEqual([]);
    }
  });
});
