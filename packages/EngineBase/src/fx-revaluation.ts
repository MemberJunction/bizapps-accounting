/**
 * Exact `Decimal.js` multi-currency FX conversion, realized gain/loss, and period-end
 * unrealized revaluation engine (browser- and server-safe).
 *
 * Precision contract:
 *   - Exchange rates: `DECIMAL(18, 8)` via `roundRate`
 *   - Currency minor units: ISO 4217 aware (`2` USD/EUR/GBP, `0` JPY/KRW, `3` KWD/BHD/OMR)
 *   - Supports both `'direct'` (`foreign * rate`) and `'inverse'` (`foreign / rate`) quotes
 *   - Every emitted `JournalEntryDraft` (including auto-reversal) balances to exact minor unit
 */
import Decimal from 'decimal.js';
import type { JournalEntryDraft, JournalEntryLineDimensionDraft, JournalEntryLineDraft } from './contract.js';
import {
  DEFAULT_MONEY_ROUNDING,
  DEFAULT_MONEY_SCALE,
  DEFAULT_RATE_SCALE,
  HighPrecisionDecimal,
  addUtcDays,
  decimalToNumber,
  roundMoney,
  roundRate,
  sumExactMoney,
  toDecimal,
} from './decimal-money.js';

export type FxRateConvention = 'direct' | 'inverse';
export type FxPositionSide = 'asset' | 'liability';
export type FxMonetaryPositionType = 'ar' | 'ap' | 'cash';

/** ISO 4217 minor-unit scale map for non-2-decimal currencies plus common major currencies. */
export const CURRENCY_MINOR_UNITS: Readonly<Record<string, number>> = Object.freeze({
  USD: 2,
  EUR: 2,
  GBP: 2,
  CAD: 2,
  AUD: 2,
  NZD: 2,
  CHF: 2,
  CNY: 2,
  HKD: 2,
  SGD: 2,
  MXN: 2,
  BRL: 2,
  INR: 2,
  JPY: 0,
  KRW: 0,
  VND: 0,
  CLP: 0,
  ISK: 0,
  KWD: 3,
  BHD: 3,
  OMR: 3,
  JOD: 3,
  TND: 3,
});

/** Return the ISO 4217 minor-unit decimal scale for a currency code (defaults to `2`). */
export function getCurrencyMinorUnits(currencyCode: string): number {
  const key = (currencyCode ?? '').trim().toUpperCase();
  return CURRENCY_MINOR_UNITS[key] ?? 2;
}

export interface FxConversionOptions {
  rateConvention?: FxRateConvention;
  functionalScale?: number;
  roundingMode?: Decimal.Rounding;
}

export interface FxConversionResult {
  foreignAmount: Decimal;
  /** Exchange rate rounded to `DECIMAL(18,8)`. */
  exchangeRate: Decimal;
  /** Converted functional amount rounded to `functionalScale`. */
  functionalAmount: Decimal;
  rateConvention: FxRateConvention;
}

/**
 * Convert a foreign-currency amount to functional currency using exact `Decimal.js` arithmetic
 * at `DECIMAL(18,8)` exchange-rate precision.
 */
export function convertForeignAmount(
  foreignAmount: Decimal.Value,
  exchangeRate: Decimal.Value,
  options: FxConversionOptions = {},
): FxConversionResult {
  const convention: FxRateConvention = options.rateConvention ?? 'direct';
  const functionalScale = options.functionalScale ?? 2;
  const roundingMode = options.roundingMode ?? DEFAULT_MONEY_ROUNDING;

  const foreignDec = toDecimal(foreignAmount);
  const rateDec = roundRate(exchangeRate, DEFAULT_RATE_SCALE, roundingMode);
  if (rateDec.lte(0)) {
    throw new Error(`Exchange rate must be strictly greater than zero; received ${rateDec.toString()}.`);
  }

  const hpForeign = new HighPrecisionDecimal(foreignDec.toString());
  const hpRate = new HighPrecisionDecimal(rateDec.toString());
  const hpFunctional = convention === 'direct' ? hpForeign.times(hpRate) : hpForeign.div(hpRate);

  return {
    foreignAmount: foreignDec,
    exchangeRate: rateDec,
    functionalAmount: roundMoney(hpFunctional.toString(), functionalScale, roundingMode),
    rateConvention: convention,
  };
}

// ─── Realized FX Gain / Loss ─────────────────────────────────────────────────

export interface RealizedFxAccountMap {
  cashAccountId: string;
  controlAccountId: string;
  fxGainAccountId: string;
  fxLossAccountId: string;
}

export interface RealizedFxGainLossInput {
  positionSide?: FxPositionSide;
  foreignAmount: Decimal.Value;
  foreignCurrency: string;
  functionalCurrency: string;
  functionalScale?: number;
  bookingRate: Decimal.Value;
  settlementRate: Decimal.Value;
  rateConvention?: FxRateConvention;
  settlementDate: string;
  accounts?: RealizedFxAccountMap;
  /** Optional `JournalEntryType` code override (defaults to seeded `'FXRevaluation'`). */
  entryType?: string;
  description?: string;
  dimensions?: JournalEntryLineDimensionDraft[];
  linkedEntityId?: string;
  linkedRecordId?: string;
  roundingMode?: Decimal.Rounding;
}

export interface RealizedFxGainLossResult {
  positionSide: FxPositionSide;
  foreignCurrency: string;
  functionalCurrency: string;
  functionalScale: number;
  foreignAmount: Decimal;
  bookingRate: Decimal;
  settlementRate: Decimal;
  bookedFunctionalAmount: Decimal;
  settledFunctionalAmount: Decimal;
  /** Positive = realized FX gain; negative = realized FX loss; zero = no FX variance. */
  realizedGainLoss: Decimal;
  /** Balanced settlement JE draft (present when `accounts` is provided). */
  settlementDraft: JournalEntryDraft | null;
}

function resolveStorableDraftLegs(
  side: FxPositionSide,
  booked: Decimal,
  settled: Decimal,
  functionalScale: number,
  gainLoss: Decimal,
): { booked: Decimal; settled: Decimal; gainLoss: Decimal } {
  if (functionalScale <= DEFAULT_MONEY_SCALE) {
    return { booked, settled, gainLoss };
  }
  // DB journal entry columns are DECIMAL(18,2) and normalizeLines rounds half-away-from-zero.
  // Derive the FX gain/loss leg from the rounded 2dp booked/settled legs so the draft always balances.
  const draftBooked = roundMoney(booked, DEFAULT_MONEY_SCALE, Decimal.ROUND_HALF_UP);
  const draftSettled = roundMoney(settled, DEFAULT_MONEY_SCALE, Decimal.ROUND_HALF_UP);
  const draftGainLoss = roundMoney(
    side === 'asset' ? draftSettled.minus(draftBooked) : draftBooked.minus(draftSettled),
    DEFAULT_MONEY_SCALE,
    Decimal.ROUND_HALF_UP,
  );
  return { booked: draftBooked, settled: draftSettled, gainLoss: draftGainLoss };
}

function buildRealizedSettlementLines(
  accounts: RealizedFxAccountMap,
  side: FxPositionSide,
  legs: { booked: Decimal; settled: Decimal; gainLoss: Decimal },
  description: string,
  dims?: JournalEntryLineDimensionDraft[],
): JournalEntryLineDraft[] {
  const { cashAccountId, controlAccountId, fxGainAccountId, fxLossAccountId } = accounts;
  const lines: JournalEntryLineDraft[] =
    side === 'asset'
      ? [
          { GLAccountID: cashAccountId, DebitAmount: decimalToNumber(legs.settled), Description: description, Dimensions: dims },
          { GLAccountID: controlAccountId, CreditAmount: decimalToNumber(legs.booked), Description: description, Dimensions: dims },
        ]
      : [
          { GLAccountID: controlAccountId, DebitAmount: decimalToNumber(legs.booked), Description: description, Dimensions: dims },
          { GLAccountID: cashAccountId, CreditAmount: decimalToNumber(legs.settled), Description: description, Dimensions: dims },
        ];
  if (legs.gainLoss.gt(0)) {
    lines.push({ GLAccountID: fxGainAccountId, CreditAmount: decimalToNumber(legs.gainLoss), Description: `${description} — FX Gain`, Dimensions: dims });
  } else if (legs.gainLoss.lt(0)) {
    lines.push({ GLAccountID: fxLossAccountId, DebitAmount: decimalToNumber(legs.gainLoss.abs()), Description: `${description} — FX Loss`, Dimensions: dims });
  }
  return lines;
}

function buildRealizedSettlementDraft(
  input: RealizedFxGainLossInput,
  side: FxPositionSide,
  booked: Decimal,
  settled: Decimal,
  gainLoss: Decimal,
  functionalScale: number,
): JournalEntryDraft | null {
  if (!input.accounts) {
    return null;
  }
  const legs = resolveStorableDraftLegs(side, booked, settled, functionalScale, gainLoss);
  if (legs.booked.isZero() && legs.settled.isZero()) {
    return null;
  }
  const dims = input.dimensions && input.dimensions.length > 0 ? input.dimensions : undefined;
  const description = input.description ?? `Realized FX settlement (${input.foreignCurrency} -> ${input.functionalCurrency})`;
  return {
    EffectiveDate: input.settlementDate,
    EntryType: input.entryType ?? 'FXRevaluation',
    Description: description,
    LinkedEntityID: input.linkedEntityId,
    LinkedRecordID: input.linkedRecordId,
    Lines: buildRealizedSettlementLines(input.accounts, side, legs, description, dims),
  };
}

/**
 * Compute exact realized FX gain/loss on settlement of a foreign-currency receivable (`'asset'`)
 * or payable (`'liability'`), and optionally emit the penny-balanced settlement `JournalEntryDraft`.
 *
 * For currencies with `functionalScale > 2` (e.g., KWD/BHD/OMR), returned Decimal amounts keep
 * full `functionalScale` precision while `settlementDraft` legs are rounded to `DECIMAL(18,2)`
 * with the gain/loss leg derived from the rounded legs so the draft passes `runDraftPipeline`.
 */
export function calculateRealizedFxGainLoss(input: RealizedFxGainLossInput): RealizedFxGainLossResult {
  const side: FxPositionSide = input.positionSide ?? 'asset';
  const functionalScale = input.functionalScale ?? getCurrencyMinorUnits(input.functionalCurrency);
  const foreignScale = getCurrencyMinorUnits(input.foreignCurrency);
  const roundingMode = input.roundingMode ?? DEFAULT_MONEY_ROUNDING;
  const convention: FxRateConvention = input.rateConvention ?? 'direct';

  const foreignAmount = roundMoney(input.foreignAmount, foreignScale, roundingMode);
  if (foreignAmount.lte(0)) {
    throw new Error(`foreignAmount must be strictly greater than zero; received ${foreignAmount.toString()}.`);
  }

  const booking = convertForeignAmount(foreignAmount, input.bookingRate, { rateConvention: convention, functionalScale, roundingMode });
  const settlement = convertForeignAmount(foreignAmount, input.settlementRate, { rateConvention: convention, functionalScale, roundingMode });
  const rawGainLoss =
    side === 'asset'
      ? settlement.functionalAmount.minus(booking.functionalAmount)
      : booking.functionalAmount.minus(settlement.functionalAmount);
  const realizedGainLoss = roundMoney(rawGainLoss, functionalScale, roundingMode);
  const settlementDraft = buildRealizedSettlementDraft(
    input, side, booking.functionalAmount, settlement.functionalAmount, realizedGainLoss, functionalScale,
  );

  return {
    positionSide: side,
    foreignCurrency: input.foreignCurrency.toUpperCase(),
    functionalCurrency: input.functionalCurrency.toUpperCase(),
    functionalScale,
    foreignAmount,
    bookingRate: booking.exchangeRate,
    settlementRate: settlement.exchangeRate,
    bookedFunctionalAmount: booking.functionalAmount,
    settledFunctionalAmount: settlement.functionalAmount,
    realizedGainLoss,
    settlementDraft,
  };
}

// ─── Unrealized Period-End FX Revaluation ────────────────────────────────────

export interface FxOpenPositionInput {
  id: string;
  positionType: FxMonetaryPositionType;
  foreignCurrency: string;
  foreignBalance: Decimal.Value;
  carryingFunctionalAmount: Decimal.Value;
  closingRate: Decimal.Value;
  rateConvention?: FxRateConvention;
  controlAccountId: string;
  description?: string;
  dimensions?: JournalEntryLineDimensionDraft[];
}

export interface FxRevaluationPositionResult {
  id: string;
  positionType: FxMonetaryPositionType;
  foreignCurrency: string;
  foreignBalance: Decimal;
  closingRate: Decimal;
  carryingFunctionalAmount: Decimal;
  revaluedFunctionalAmount: Decimal;
  /** Positive = unrealized FX gain; negative = unrealized FX loss. */
  unrealizedGainLoss: Decimal;
}

export interface UnrealizedFxAccountMap {
  fxGainAccountId: string;
  fxLossAccountId: string;
}

export interface UnrealizedFxRevaluationInput {
  revaluationDate: string;
  reversalDate?: string;
  includeAutoReversal?: boolean;
  functionalCurrency: string;
  functionalScale?: number;
  positions: ReadonlyArray<FxOpenPositionInput>;
  accounts: UnrealizedFxAccountMap;
  /** Optional `JournalEntryType` code override (defaults to seeded `'FXRevaluation'`). */
  entryType?: string;
  /** Optional `JournalEntryType` code override for the auto-reversal draft (defaults to `entryType ?? 'FXRevaluation'`). */
  reversalEntryType?: string;
  description?: string;
  linkedEntityId?: string;
  linkedRecordId?: string;
  roundingMode?: Decimal.Rounding;
}

export interface UnrealizedFxRevaluationResult {
  revaluationDate: string;
  reversalDate: string | null;
  functionalCurrency: string;
  functionalScale: number;
  positions: FxRevaluationPositionResult[];
  totalUnrealizedGain: Decimal;
  totalUnrealizedLoss: Decimal;
  /** Net unrealized FX gain (`> 0`) or loss (`< 0`). */
  netUnrealizedGainLoss: Decimal;
  revaluationDraft: JournalEntryDraft | null;
  autoReversalDraft: JournalEntryDraft | null;
}

function mirrorDraftAsReversal(
  source: JournalEntryDraft,
  reversalDate: string,
  entryType: string,
): JournalEntryDraft {
  const description = `Auto-reversal of ${source.Description ?? 'FX revaluation'}`;
  const reversedLines: JournalEntryLineDraft[] = source.Lines.map((line) => ({
    GLAccountID: line.GLAccountID,
    DebitAmount: line.CreditAmount,
    CreditAmount: line.DebitAmount,
    Description: line.Description ? `Reversal: ${line.Description}` : description,
    Dimensions: line.Dimensions,
  }));

  return {
    EffectiveDate: reversalDate,
    EntryType: entryType,
    Description: description,
    LinkedEntityID: source.LinkedEntityID,
    LinkedRecordID: source.LinkedRecordID,
    Lines: reversedLines,
  };
}

function revalueSinglePosition(
  pos: FxOpenPositionInput,
  functionalScale: number,
  roundingMode: Decimal.Rounding,
): FxRevaluationPositionResult {
  const foreignScale = getCurrencyMinorUnits(pos.foreignCurrency);
  const foreignBalance = roundMoney(pos.foreignBalance, foreignScale, roundingMode);
  const carrying = roundMoney(pos.carryingFunctionalAmount, functionalScale, roundingMode);
  const converted = convertForeignAmount(foreignBalance, pos.closingRate, {
    rateConvention: pos.rateConvention ?? 'direct',
    functionalScale,
    roundingMode,
  });
  const isLiability = pos.positionType === 'ap';
  const rawDiff = isLiability
    ? carrying.minus(converted.functionalAmount)
    : converted.functionalAmount.minus(carrying);
  return {
    id: pos.id,
    positionType: pos.positionType,
    foreignCurrency: pos.foreignCurrency.toUpperCase(),
    foreignBalance,
    closingRate: converted.exchangeRate,
    carryingFunctionalAmount: carrying,
    revaluedFunctionalAmount: converted.functionalAmount,
    unrealizedGainLoss: roundMoney(rawDiff, functionalScale, roundingMode),
  };
}

function resolveRevaluationDraftDelta(
  result: FxRevaluationPositionResult,
  functionalScale: number,
): Decimal {
  if (functionalScale <= DEFAULT_MONEY_SCALE) {
    return result.unrealizedGainLoss;
  }
  // Keep draft legs storable at DECIMAL(18,2) matching SQL Server rounding.
  const draftCarrying = roundMoney(result.carryingFunctionalAmount, DEFAULT_MONEY_SCALE, Decimal.ROUND_HALF_UP);
  const draftRevalued = roundMoney(result.revaluedFunctionalAmount, DEFAULT_MONEY_SCALE, Decimal.ROUND_HALF_UP);
  const rawDiff = result.positionType === 'ap'
    ? draftCarrying.minus(draftRevalued)
    : draftRevalued.minus(draftCarrying);
  return roundMoney(rawDiff, DEFAULT_MONEY_SCALE, Decimal.ROUND_HALF_UP);
}

function buildPositionRevaluationLines(
  pos: FxOpenPositionInput,
  draftDelta: Decimal,
  accounts: UnrealizedFxAccountMap,
  baseDescription: string,
): JournalEntryLineDraft[] {
  if (draftDelta.isZero()) {
    return [];
  }
  const dims = pos.dimensions && pos.dimensions.length > 0 ? pos.dimensions : undefined;
  const lineDesc = pos.description ?? `${baseDescription} — ${pos.id}`;
  const absAmount = decimalToNumber(draftDelta.abs());
  if (draftDelta.gt(0)) {
    return [
      { GLAccountID: pos.controlAccountId, DebitAmount: absAmount, Description: lineDesc, Dimensions: dims },
      { GLAccountID: accounts.fxGainAccountId, CreditAmount: absAmount, Description: `${lineDesc} (FX Gain)`, Dimensions: dims },
    ];
  }
  return [
    { GLAccountID: accounts.fxLossAccountId, DebitAmount: absAmount, Description: `${lineDesc} (FX Loss)`, Dimensions: dims },
    { GLAccountID: pos.controlAccountId, CreditAmount: absAmount, Description: lineDesc, Dimensions: dims },
  ];
}

function buildRevaluationDraft(
  input: UnrealizedFxRevaluationInput,
  revalLines: JournalEntryLineDraft[],
  baseDescription: string,
): JournalEntryDraft | null {
  if (revalLines.length < 2) {
    return null;
  }
  return {
    EffectiveDate: input.revaluationDate,
    EntryType: input.entryType ?? 'FXRevaluation',
    Description: baseDescription,
    LinkedEntityID: input.linkedEntityId,
    LinkedRecordID: input.linkedRecordId,
    Lines: revalLines,
  };
}

/**
 * Revalue period-end open monetary positions (AR, AP, Foreign Cash) at closing `DECIMAL(18,8)`
 * spot rates, emitting a balanced revaluation `JournalEntryDraft` and an optional opening
 * auto-reversal `JournalEntryDraft` for the next period.
 *
 * For currencies with `functionalScale > 2` (e.g., KWD/BHD/OMR), returned Decimal amounts keep
 * full `functionalScale` precision while draft legs are derived at `DECIMAL(18,2)` so both the
 * revaluation draft and its auto-reversal pass `runDraftPipeline`.
 */
export function calculateUnrealizedFxRevaluation(
  input: UnrealizedFxRevaluationInput,
): UnrealizedFxRevaluationResult {
  const functionalScale = input.functionalScale ?? getCurrencyMinorUnits(input.functionalCurrency);
  const roundingMode = input.roundingMode ?? DEFAULT_MONEY_ROUNDING;
  const includeAutoReversal = input.includeAutoReversal ?? true;
  const reversalDate = includeAutoReversal ? (input.reversalDate ?? addUtcDays(input.revaluationDate, 1)) : null;
  const baseDescription = input.description ?? `Period-end FX revaluation (${input.revaluationDate})`;

  const results = input.positions.map((pos) => revalueSinglePosition(pos, functionalScale, roundingMode));
  const revalLines = input.positions.flatMap((pos, i) =>
    buildPositionRevaluationLines(pos, resolveRevaluationDraftDelta(results[i], functionalScale), input.accounts, baseDescription),
  );

  const gains = results.filter((r) => r.unrealizedGainLoss.gt(0)).map((r) => r.unrealizedGainLoss);
  const losses = results.filter((r) => r.unrealizedGainLoss.lt(0)).map((r) => r.unrealizedGainLoss.abs());
  const totalUnrealizedGain = sumExactMoney(gains, functionalScale, roundingMode);
  const totalUnrealizedLoss = sumExactMoney(losses, functionalScale, roundingMode);
  const netUnrealizedGainLoss = roundMoney(totalUnrealizedGain.minus(totalUnrealizedLoss), functionalScale, roundingMode);

  const revaluationDraft = buildRevaluationDraft(input, revalLines, baseDescription);
  const autoReversalDraft = revaluationDraft && reversalDate
    ? mirrorDraftAsReversal(revaluationDraft, reversalDate, input.reversalEntryType ?? input.entryType ?? 'FXRevaluation')
    : null;

  return {
    revaluationDate: input.revaluationDate,
    reversalDate,
    functionalCurrency: input.functionalCurrency.toUpperCase(),
    functionalScale,
    positions: results,
    totalUnrealizedGain,
    totalUnrealizedLoss,
    netUnrealizedGainLoss,
    revaluationDraft,
    autoReversalDraft,
  };
}
