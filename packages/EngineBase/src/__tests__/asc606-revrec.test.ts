import { describe, it, expect } from 'vitest';
import {
  allocateTransactionPriceBySsp,
  buildAsc606JournalEntryDrafts,
  generateAsc606Schedule,
} from '../asc606-revrec.js';
import { assertJournalEntryBalanced, sumExactMoney } from '../decimal-money.js';
import { runDraftPipeline, type PipelineLookups } from '../pipeline.js';

const CO_ID = 'ca000000-0000-4000-8000-000000000001';
const GL_DEF_REV = 'aa000000-0000-4000-8000-000000002400';
const GL_REVENUE = 'aa000000-0000-4000-8000-000000004000';

const lookups: PipelineLookups = {
  accountByID: (id) => {
    const k = id.toLowerCase();
    if (k === GL_DEF_REV || k === GL_REVENUE) {
      return { ID: k, CompanyID: CO_ID, IsActive: true };
    }
    return undefined;
  },
  entryTypeByCode: (code) => {
    if (code.toLowerCase() === 'revenuerecognition') {
      return {
        ID: 'et-revrec',
        Code: 'RevenueRecognition',
        IsActive: true,
        IsJournalEntryBatchSummary: false,
      };
    }
    return undefined;
  },
  dimensionExists: () => false,
  dimensionValueBelongs: () => false,
};

describe('ASC 606 revenue recognition engine', () => {
  it('allocates multi-element transaction price by SSP with exact penny conservation', () => {
    const result = allocateTransactionPriceBySsp('1000.00', [
      { id: 'license', name: 'SaaS License', standaloneSellingPrice: '700.00' },
      { id: 'impl', name: 'Implementation', standaloneSellingPrice: '300.00' },
      { id: 'support', name: 'Premium Support', standaloneSellingPrice: '200.00' },
    ]);

    expect(result.totalSsp.toFixed(2)).toBe('1200.00');
    expect(sumExactMoney(result.allocations.map((a) => a.allocatedAmount)).toFixed(2)).toBe('1000.00');
    // 1000 * 700/1200 = 583.3333... (rem 0.3333), 250.0000 (rem 0), 166.6666... (rem 0.6666)
    // Largest-remainder awards the extra penny to support (166.67).
    expect(result.allocations[0].allocatedAmount.toFixed(2)).toBe('583.33');
    expect(result.allocations[1].allocatedAmount.toFixed(2)).toBe('250.00');
    expect(result.allocations[2].allocatedAmount.toFixed(2)).toBe('166.67');
  });

  it('handles leap-year vs non-leap-year daily ratable recognition accurately', () => {
    const leap = generateAsc606Schedule({
      method: 'ratable-daily',
      totalAmount: '6000.00',
      startDate: '2024-02-01',
      endDate: '2024-03-31',
    });
    expect(leap.periods).toHaveLength(2);
    expect(leap.periods[0].days).toBe(29);
    expect(leap.periods[1].days).toBe(31);
    expect(leap.periods[0].amount.toFixed(2)).toBe('2900.00');
    expect(leap.periods[1].amount.toFixed(2)).toBe('3100.00');
    expect(leap.totalRecognized.toFixed(2)).toBe('6000.00');
    expect(leap.periods[1].remainingDeferred.toFixed(2)).toBe('0.00');

    const nonLeap = generateAsc606Schedule({
      method: 'ratable-daily',
      totalAmount: '5900.00',
      startDate: '2025-02-01',
      endDate: '2025-03-31',
    });
    expect(nonLeap.periods).toHaveLength(2);
    expect(nonLeap.periods[0].days).toBe(28);
    expect(nonLeap.periods[1].days).toBe(31);
    expect(nonLeap.periods[0].amount.toFixed(2)).toBe('2800.00');
    expect(nonLeap.periods[1].amount.toFixed(2)).toBe('3100.00');
    expect(nonLeap.totalRecognized.toFixed(2)).toBe('5900.00');
  });

  it('allocates ratable-monthly schedules with configurable residual placement', () => {
    const first = generateAsc606Schedule({
      method: 'ratable-monthly',
      totalAmount: '100.00',
      startDate: '2026-01-01',
      periodCount: 3,
      residualPlacement: 'first',
    });
    expect(first.periods.map((p) => p.amount.toFixed(2))).toEqual(['33.34', '33.33', '33.33']);
    expect(first.totalRecognized.toFixed(2)).toBe('100.00');

    const last = generateAsc606Schedule({
      method: 'ratable-monthly',
      totalAmount: '100.00',
      startDate: '2026-01-01',
      periodCount: 3,
      residualPlacement: 'last',
    });
    expect(last.periods.map((p) => p.amount.toFixed(2))).toEqual(['33.33', '33.33', '33.34']);

    const sevenths = generateAsc606Schedule({
      method: 'ratable-monthly',
      totalAmount: '1000.00',
      startDate: '2026-01-01',
      periodCount: 7,
      residualPlacement: 'largest-remainder',
    });
    expect(sumExactMoney(sevenths.periods.map((p) => p.amount)).toFixed(2)).toBe('1000.00');
    expect(sevenths.periods[6].remainingDeferred.toFixed(2)).toBe('0.00');
  });

  it('derives anniversary months for mid-month ratable-monthly endDate contracts and weights final stubs', () => {
    const annualMidMonth = generateAsc606Schedule({
      method: 'ratable-monthly',
      totalAmount: '12000.00',
      startDate: '2026-01-15',
      endDate: '2027-01-14',
    });
    expect(annualMidMonth.periods).toHaveLength(12);
    expect(annualMidMonth.periods.every((p) => p.amount.toFixed(2) === '1000.00')).toBe(true);
    expect(annualMidMonth.periods[0].startDate).toBe('2026-01-15');
    expect(annualMidMonth.periods[0].endDate).toBe('2026-02-14');
    expect(annualMidMonth.periods[11].startDate).toBe('2026-12-15');
    expect(annualMidMonth.periods[11].endDate).toBe('2027-01-14');
    expect(annualMidMonth.totalRecognized.toFixed(2)).toBe('12000.00');

    const threeMonthMidMonth = generateAsc606Schedule({
      method: 'ratable-monthly',
      totalAmount: '300.00',
      startDate: '2026-01-15',
      endDate: '2026-04-14',
    });
    expect(threeMonthMidMonth.periods).toHaveLength(3);
    expect(threeMonthMidMonth.periods.map((p) => p.amount.toFixed(2))).toEqual(['100.00', '100.00', '100.00']);

    // 3 full anniversary months + 15-day stub out of 30-day anniversary month (2026-04-15..2026-05-14) = weight 3.5.
    const withStub = generateAsc606Schedule({
      method: 'ratable-monthly',
      totalAmount: '350.00',
      startDate: '2026-01-15',
      endDate: '2026-04-29',
    });
    expect(withStub.periods).toHaveLength(4);
    expect(withStub.periods.map((p) => p.amount.toFixed(2))).toEqual(['100.00', '100.00', '100.00', '50.00']);
    expect(withStub.periods[3].startDate).toBe('2026-04-15');
    expect(withStub.periods[3].endDate).toBe('2026-04-29');
    expect(withStub.totalRecognized.toFixed(2)).toBe('350.00');
  });

  it('rejects building DECIMAL(18,2) drafts from a scale-3 ASC 606 schedule', () => {
    const kwdSchedule = generateAsc606Schedule({
      method: 'ratable-monthly',
      totalAmount: '100.000',
      startDate: '2026-01-01',
      periodCount: 3,
      scale: 3,
    });
    expect(() =>
      buildAsc606JournalEntryDrafts(kwdSchedule, {
        deferredRevenueAccountId: GL_DEF_REV,
        revenueAccountId: GL_REVENUE,
      }),
    ).toThrow(/DECIMAL\(18,2\)/);
  });

  it('supports percentage and fixed-amount milestone schedules with exact reconciliation', () => {
    const pctSchedule = generateAsc606Schedule({
      method: 'milestone',
      totalAmount: '100.00',
      milestones: [
        { label: 'Kickoff', recognitionDate: '2026-01-15', percentage: '33.33' },
        { label: 'UAT', recognitionDate: '2026-02-15', percentage: '33.33' },
        { label: 'Go-Live', recognitionDate: '2026-03-15', percentage: '33.34' },
      ],
    });
    expect(sumExactMoney(pctSchedule.periods.map((p) => p.amount)).toFixed(2)).toBe('100.00');
    expect(pctSchedule.periods[2].remainingDeferred.toFixed(2)).toBe('0.00');

    const fixedReconciled = generateAsc606Schedule({
      method: 'milestone',
      totalAmount: '1000.00',
      reconcileResidualToLast: true,
      milestones: [
        { label: 'Phase 1', recognitionDate: '2026-01-31', amount: '333.33' },
        { label: 'Phase 2', recognitionDate: '2026-02-28', amount: '333.33' },
        { label: 'Phase 3', recognitionDate: '2026-03-31', amount: '333.33' },
      ],
    });
    expect(fixedReconciled.periods[2].amount.toFixed(2)).toBe('333.34');
    expect(fixedReconciled.totalRecognized.toFixed(2)).toBe('1000.00');

    expect(() =>
      generateAsc606Schedule({
        method: 'milestone',
        totalAmount: '100.00',
        milestones: [{ label: 'Bad', recognitionDate: '2026-01-01', percentage: '90' }],
      }),
    ).toThrow(/100/);
  });

  it('computes percentage-of-completion cost-to-cost catch-ups including downward revisions', () => {
    const schedule = generateAsc606Schedule({
      method: 'percentage-of-completion',
      totalAmount: '100000.00',
      periods: [
        // Q1: 25,000 / 100,000 = 25% -> $25,000.00 recognized
        { endDate: '2026-03-31', actualCostToDate: '25000', totalEstimatedCost: '100000' },
        // Q2: Estimate increases to 150,000; 30,000 / 150,000 = 20% -> -$5,000.00 catch-up reversal!
        { endDate: '2026-06-30', actualCostToDate: '30000', totalEstimatedCost: '150000' },
        // Q3: Contract modification to 120,000; 90,000 / 150,000 = 60% -> $72,000 - $20,000 = $52,000
        { endDate: '2026-09-30', actualCostToDate: '90000', totalEstimatedCost: '150000', revisedTotalAmount: '120000' },
        // Q4: Complete 150,000 / 150,000 = 100% -> $48,000 remaining
        { endDate: '2026-12-31', actualCostToDate: '150000', totalEstimatedCost: '150000' },
      ],
    });

    expect(schedule.periods.map((p) => p.amount.toFixed(2))).toEqual([
      '25000.00',
      '-5000.00',
      '52000.00',
      '48000.00',
    ]);
    expect(schedule.totalRecognized.toFixed(2)).toBe('120000.00');
    expect(schedule.periods[3].remainingDeferred.toFixed(2)).toBe('0.00');

    const drafts = buildAsc606JournalEntryDrafts(schedule, {
      deferredRevenueAccountId: GL_DEF_REV,
      revenueAccountId: GL_REVENUE,
    });
    expect(drafts).toHaveLength(4);
    // Catch-up reversal (Q2) flips Dr Revenue / Cr Deferred Revenue
    expect(drafts[1].Lines[0]).toMatchObject({ GLAccountID: GL_REVENUE, DebitAmount: 5000 });
    expect(drafts[1].Lines[1]).toMatchObject({ GLAccountID: GL_DEF_REV, CreditAmount: 5000 });

    for (const draft of drafts) {
      expect(assertJournalEntryBalanced(draft.Lines).balanced).toBe(true);
      const outcome = runDraftPipeline(draft, lookups);
      expect(outcome.errors).toEqual([]);
    }
  });
});
