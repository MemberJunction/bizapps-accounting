import { describe, it, expect } from 'vitest';
import { assertJournalEntryBalanced } from '../decimal-money.js';
import {
  calculateRealizedFxGainLoss,
  calculateUnrealizedFxRevaluation,
  convertForeignAmount,
  getCurrencyMinorUnits,
} from '../fx-revaluation.js';
import { runDraftPipeline, type PipelineLookups } from '../pipeline.js';

const CO_ID = 'ca000000-0000-4000-8000-000000000001';
const GL_CASH_USD = 'aa000000-0000-4000-8000-000000001000';
const GL_CASH_EUR = 'aa000000-0000-4000-8000-000000001010';
const GL_AR = 'aa000000-0000-4000-8000-000000001200';
const GL_AP = 'aa000000-0000-4000-8000-000000002000';
const GL_FX_GAIN = 'aa000000-0000-4000-8000-000000007100';
const GL_FX_LOSS = 'aa000000-0000-4000-8000-000000007200';

const ALL_ACCOUNTS = new Set([GL_CASH_USD, GL_CASH_EUR, GL_AR, GL_AP, GL_FX_GAIN, GL_FX_LOSS]);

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
    if (ALL_ACCOUNTS.has(k)) {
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

describe('FX conversion, realized gain/loss, and unrealized revaluation engine', () => {
  it('supports ISO minor-unit scales across EUR, GBP, JPY, and KWD with DECIMAL(18,8) rates', () => {
    expect(getCurrencyMinorUnits('USD')).toBe(2);
    expect(getCurrencyMinorUnits('EUR')).toBe(2);
    expect(getCurrencyMinorUnits('GBP')).toBe(2);
    expect(getCurrencyMinorUnits('JPY')).toBe(0);
    expect(getCurrencyMinorUnits('KWD')).toBe(3);

    const eurToUsd = convertForeignAmount('10000.00', '1.08543219', {
      rateConvention: 'direct',
      functionalScale: 2,
    });
    expect(eurToUsd.exchangeRate.toFixed(8)).toBe('1.08543219');
    expect(eurToUsd.functionalAmount.toFixed(2)).toBe('10854.32');

    // Inverse JPY quote: 1 USD = 150.25000000 JPY
    const jpyToUsd = convertForeignAmount('1502500', '150.25000000', {
      rateConvention: 'inverse',
      functionalScale: 2,
    });
    expect(jpyToUsd.functionalAmount.toFixed(2)).toBe('10000.00');

    // KWD 3-decimal functional currency
    const usdToKwd = convertForeignAmount('1000.00', '0.30725123', {
      rateConvention: 'direct',
      functionalScale: getCurrencyMinorUnits('KWD'),
    });
    expect(usdToKwd.functionalAmount.toFixed(3)).toBe('307.251');

    // USD to JPY 0-decimal functional currency
    const usdToJpy = convertForeignAmount('100.00', '152.34567890', {
      rateConvention: 'direct',
      functionalScale: getCurrencyMinorUnits('JPY'),
    });
    expect(usdToJpy.functionalAmount.toFixed(0)).toBe('15235');

    expect(() => convertForeignAmount('100', '0')).toThrow(/greater than zero/i);
  });

  it('computes realized FX gain and loss for AR (asset) and AP (liability) settlements', () => {
    // AR EUR receivable: booked at 1.08000000, settled higher at 1.10500000 -> Gain
    const arGain = calculateRealizedFxGainLoss({
      positionSide: 'asset',
      foreignAmount: '10000.00',
      foreignCurrency: 'EUR',
      functionalCurrency: 'USD',
      bookingRate: '1.08000000',
      settlementRate: '1.10500000',
      settlementDate: '2026-06-15',
      accounts: {
        cashAccountId: GL_CASH_USD,
        controlAccountId: GL_AR,
        fxGainAccountId: GL_FX_GAIN,
        fxLossAccountId: GL_FX_LOSS,
      },
    });
    expect(arGain.bookedFunctionalAmount.toFixed(2)).toBe('10800.00');
    expect(arGain.settledFunctionalAmount.toFixed(2)).toBe('11050.00');
    expect(arGain.realizedGainLoss.toFixed(2)).toBe('250.00');
    expect(arGain.settlementDraft).not.toBeNull();
    expect(arGain.settlementDraft!.EntryType).toBe('FXRevaluation');
    expect(assertJournalEntryBalanced(arGain.settlementDraft!.Lines).balanced).toBe(true);
    expect(runDraftPipeline(arGain.settlementDraft!, lookups).errors).toEqual([]);

    // AP GBP payable: booked at 1.25000000, settled higher at 1.28123456 -> Loss
    const apLoss = calculateRealizedFxGainLoss({
      positionSide: 'liability',
      foreignAmount: '5000.00',
      foreignCurrency: 'GBP',
      functionalCurrency: 'USD',
      bookingRate: '1.25000000',
      settlementRate: '1.28123456',
      settlementDate: '2026-06-20',
      accounts: {
        cashAccountId: GL_CASH_USD,
        controlAccountId: GL_AP,
        fxGainAccountId: GL_FX_GAIN,
        fxLossAccountId: GL_FX_LOSS,
      },
    });
    expect(apLoss.bookedFunctionalAmount.toFixed(2)).toBe('6250.00');
    expect(apLoss.settledFunctionalAmount.toFixed(2)).toBe('6406.17');
    expect(apLoss.realizedGainLoss.toFixed(2)).toBe('-156.17');
    expect(assertJournalEntryBalanced(apLoss.settlementDraft!.Lines).balanced).toBe(true);
    expect(runDraftPipeline(apLoss.settlementDraft!, lookups).errors).toEqual([]);
  });

  it('emits balanced unrealized FX revaluation and next-period opening auto-reversal drafts', () => {
    const result = calculateUnrealizedFxRevaluation({
      revaluationDate: '2026-06-30',
      includeAutoReversal: true,
      functionalCurrency: 'USD',
      positions: [
        // EUR AR asset appreciates: 10,000 * 1.10 = 11,000 vs 10,800 -> +200.00 gain
        {
          id: 'INV-EUR-1',
          positionType: 'ar',
          foreignCurrency: 'EUR',
          foreignBalance: '10000.00',
          carryingFunctionalAmount: '10800.00',
          closingRate: '1.10000000',
          controlAccountId: GL_AR,
        },
        // GBP AP liability strengthens: 4,000 * 1.275 = 5,100 vs 5,000 -> -100.00 loss
        {
          id: 'BILL-GBP-1',
          positionType: 'ap',
          foreignCurrency: 'GBP',
          foreignBalance: '4000.00',
          carryingFunctionalAmount: '5000.00',
          closingRate: '1.27500000',
          controlAccountId: GL_AP,
        },
        // JPY Cash (inverse rate): 1,500,000 / 150.00 = 10,000.00 vs 10,200.00 -> -200.00 loss
        {
          id: 'BANK-JPY-1',
          positionType: 'cash',
          foreignCurrency: 'JPY',
          foreignBalance: '1500000',
          carryingFunctionalAmount: '10200.00',
          closingRate: '150.00000000',
          rateConvention: 'inverse',
          controlAccountId: GL_CASH_EUR,
        },
        // KWD AR unchanged -> skipped from JE lines
        {
          id: 'INV-KWD-1',
          positionType: 'ar',
          foreignCurrency: 'KWD',
          foreignBalance: '1000.000',
          carryingFunctionalAmount: '3250.00',
          closingRate: '3.25000000',
          controlAccountId: GL_AR,
        },
      ],
      accounts: {
        fxGainAccountId: GL_FX_GAIN,
        fxLossAccountId: GL_FX_LOSS,
      },
    });

    expect(result.reversalDate).toBe('2026-07-01');
    expect(result.totalUnrealizedGain.toFixed(2)).toBe('200.00');
    expect(result.totalUnrealizedLoss.toFixed(2)).toBe('300.00');
    expect(result.netUnrealizedGainLoss.toFixed(2)).toBe('-100.00');

    expect(result.revaluationDraft).not.toBeNull();
    expect(result.autoReversalDraft).not.toBeNull();
    expect(result.revaluationDraft!.EntryType).toBe('FXRevaluation');
    expect(result.autoReversalDraft!.EntryType).toBe('FXRevaluation');
    expect(result.autoReversalDraft!.EffectiveDate).toBe('2026-07-01');
    expect(result.revaluationDraft!.Lines).toHaveLength(6); // 3 adjusted positions × 2 lines

    const revalBalance = assertJournalEntryBalanced(result.revaluationDraft!.Lines);
    const revBalance = assertJournalEntryBalanced(result.autoReversalDraft!.Lines);
    expect(revalBalance.balanced).toBe(true);
    expect(revBalance.balanced).toBe(true);
    expect(revalBalance.totalDebits.toFixed(2)).toBe(revBalance.totalCredits.toFixed(2));

    expect(runDraftPipeline(result.revaluationDraft!, lookups).errors).toEqual([]);
    expect(runDraftPipeline(result.autoReversalDraft!, lookups).errors).toEqual([]);
  });

  it('returns null drafts when all open positions have zero FX revaluation delta', () => {
    const result = calculateUnrealizedFxRevaluation({
      revaluationDate: '2026-06-30',
      functionalCurrency: 'USD',
      positions: [
        {
          id: 'INV-1',
          positionType: 'ar',
          foreignCurrency: 'EUR',
          foreignBalance: '1000.00',
          carryingFunctionalAmount: '1100.00',
          closingRate: '1.10000000',
          controlAccountId: GL_AR,
        },
      ],
      accounts: { fxGainAccountId: GL_FX_GAIN, fxLossAccountId: GL_FX_LOSS },
    });

    expect(result.netUnrealizedGainLoss.toFixed(2)).toBe('0.00');
    expect(result.revaluationDraft).toBeNull();
    expect(result.autoReversalDraft).toBeNull();
  });

  it('emits balanced DECIMAL(18,2) drafts for 3-decimal KWD functional currency and passes runDraftPipeline', () => {
    // Exact Cycle 1 reproducer: 103.33 USD into KWD at booking 0.30725123 / settlement 0.31011
    // Exact 3dp: booked 31.748, settled 32.044, gain 0.296
    // DECIMAL(18,2) draft: Dr Cash 32.04 / Cr AR 31.75 + Cr FX Gain 0.29
    const realized = calculateRealizedFxGainLoss({
      positionSide: 'asset',
      foreignAmount: '103.33',
      foreignCurrency: 'USD',
      functionalCurrency: 'KWD',
      bookingRate: '0.30725123',
      settlementRate: '0.31011',
      settlementDate: '2026-06-15',
      accounts: {
        cashAccountId: GL_CASH_USD,
        controlAccountId: GL_AR,
        fxGainAccountId: GL_FX_GAIN,
        fxLossAccountId: GL_FX_LOSS,
      },
    });
    expect(realized.bookedFunctionalAmount.toFixed(3)).toBe('31.748');
    expect(realized.settledFunctionalAmount.toFixed(3)).toBe('32.044');
    expect(realized.realizedGainLoss.toFixed(3)).toBe('0.296');
    expect(realized.settlementDraft).not.toBeNull();
    expect(assertJournalEntryBalanced(realized.settlementDraft!.Lines).balanced).toBe(true);
    expect(runDraftPipeline(realized.settlementDraft!, lookups).errors).toEqual([]);

    // Non-zero KWD-functional unrealized revaluation + auto-reversal
    const reval = calculateUnrealizedFxRevaluation({
      revaluationDate: '2026-06-30',
      functionalCurrency: 'KWD',
      positions: [
        {
          id: 'INV-USD-KWD-1',
          positionType: 'ar',
          foreignCurrency: 'USD',
          foreignBalance: '103.33',
          carryingFunctionalAmount: '31.748',
          closingRate: '0.31011',
          controlAccountId: GL_AR,
        },
      ],
      accounts: { fxGainAccountId: GL_FX_GAIN, fxLossAccountId: GL_FX_LOSS },
    });
    expect(reval.netUnrealizedGainLoss.toFixed(3)).toBe('0.296');
    expect(reval.revaluationDraft).not.toBeNull();
    expect(reval.autoReversalDraft).not.toBeNull();
    expect(assertJournalEntryBalanced(reval.revaluationDraft!.Lines).balanced).toBe(true);
    expect(runDraftPipeline(reval.revaluationDraft!, lookups).errors).toEqual([]);
    expect(runDraftPipeline(reval.autoReversalDraft!, lookups).errors).toEqual([]);

    // Deterministic sweep across 200 fractional USD->KWD rates confirming 100% pipeline balance.
    for (let i = 1; i <= 200; i++) {
      const amount = (100 + i * 1.13).toFixed(2);
      const bookRate = (0.305 + (i % 17) * 0.00013719).toFixed(8);
      const settleRate = (0.306 + (i % 23) * 0.00019123).toFixed(8);
      const res = calculateRealizedFxGainLoss({
        positionSide: i % 2 === 0 ? 'asset' : 'liability',
        foreignAmount: amount,
        foreignCurrency: 'USD',
        functionalCurrency: 'KWD',
        bookingRate: bookRate,
        settlementRate: settleRate,
        settlementDate: '2026-06-20',
        accounts: {
          cashAccountId: GL_CASH_USD,
          controlAccountId: i % 2 === 0 ? GL_AR : GL_AP,
          fxGainAccountId: GL_FX_GAIN,
          fxLossAccountId: GL_FX_LOSS,
        },
      });
      expect(runDraftPipeline(res.settlementDraft!, lookups).errors).toEqual([]);
    }
  });
});
