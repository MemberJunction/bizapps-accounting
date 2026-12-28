/**
 * The PURE CreateJournalEntry draft pipeline — stages 1-5 of the engine's 7-stage flow
 * (plan §2.2 / CH-11 + AM-4), implemented as side-effect-free functions over caller-supplied
 * lookups so they are fully unit-testable AND browser-safe (Orders' client UX can pre-validate
 * a draft with the same code the server enforces).
 *
 *   1. validateDraftShape   — ≥2 lines, ≥1 debit + ≥1 credit, exactly one side > 0 per line,
 *                             valid EffectiveDate + non-empty EntryType code → MALFORMED_DRAFT
 *   1b. validateEntryType   — the EntryType CODE resolves to an existing, active
 *                             JournalEntryType row (issue #24) → ENTRY_TYPE_UNKNOWN / _INACTIVE
 *   2. validateAccounts     — every GLAccountID exists → ACCOUNT_UNKNOWN; active → ACCOUNT_INACTIVE
 *   3. validateDimensions   — every DimensionID/DimensionValueID pre-exists and the value belongs
 *                             to the dimension (validate-only, NEVER auto-create — CH-12)
 *                             → DIMENSION_UNKNOWN / DIMENSION_VALUE_UNKNOWN
 *   4. normalizeLines       — merge same-side lines with identical (GLAccountID, dimension set);
 *                             debits ordered before credits; LineNumber assigned 1..n
 *   5. checkDraftBalance    — the draft resolves to exactly ONE company (plan D3: single-company
 *                             JEs; company = the line's GLAccount.CompanyID) → MULTI_COMPANY_DRAFT,
 *                             and Σdebits = Σcredits for the whole entry → UNBALANCED
 *
 * Stage 6 (the atomic write) is server-only and lives in AccountingEngine
 * (@mj-biz-apps/accounting-core-entities-server) — it consumes this pipeline's NormalizedLine[].
 *
 * CONNECTS TO:
 *   TYPES:   ./contract.ts
 *   CALLERS: AccountingEngine.CreateJournalEntry (server) · Orders client pre-validation
 *   DB FLOOR: trg_JournalEntry_BalancedOnLock 50001/50019 re-enforce balance at lock time
 *   DOC:     plans/accounting-engine-plan.md §2.2
 */
import Decimal from 'decimal.js';
import type {
  JournalEntryDraft,
  JournalEntryLineDraft,
  JEValidationError,
} from './contract.js';
import { DEFAULT_MONEY_SCALE, decimalToNumber, roundMoney, toDecimal } from './decimal-money.js';

/** Matches the DB triggers' rounding tolerance (trg_JournalEntry_BalancedOnLock, 50001/50019). */
export const BALANCE_TOLERANCE = 0.005;

/** What the pipeline needs to know about a GL account (supplied by the engine cache or a test fake). */
export interface AccountLookup {
  ID: string;
  CompanyID: string;
  IsActive: boolean;
}

/** What the pipeline needs to know about a JournalEntryType (issue #24 — the extensible lookup). */
export interface EntryTypeLookup {
  ID: string;
  Code: string;
  IsActive: boolean;
  IsJournalEntryBatchSummary: boolean;
}

/** Caller-supplied lookups — the engine backs these with its caches; unit tests use plain Maps. */
export interface PipelineLookups {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  /** Resolve a GL account by ID (case-insensitive on the UUID). Undefined = unknown account. */
  accountByID: (glAccountId: string) => AccountLookup | undefined;
  /** Resolve a JournalEntryType by its Code (case-insensitive). Undefined = unknown type. */
  entryTypeByCode: (code: string) => EntryTypeLookup | undefined;
  /** Does a Dimension with this ID exist? */
  dimensionExists: (dimensionId: string) => boolean;
  /** Does this DimensionValue exist AND belong to this Dimension? */
  dimensionValueBelongs: (dimensionId: string, dimensionValueId: string) => boolean;
}

/** A consolidated, write-ready line (stage-4 output). */
export interface NormalizedLine {
  LineNumber: number;
  GLAccountID: string;
  /** The line's company — derived from GLAccount.CompanyID (CH-2). */
  CompanyID: string;
  DebitAmount: number | null;
  CreditAmount: number | null;
  Description: string | null;
  Dimensions: { DimensionID: string; DimensionValueID: string }[];
  /** 0-based indexes of the draft lines merged into this one (for error/lineage reporting). */
  SourceLineIndexes: number[];
}

const round2 = (n: number): number =>
  decimalToNumber(roundMoney(n, DEFAULT_MONEY_SCALE, Decimal.ROUND_HALF_UP));
const uuidKey = (id: string): string => (id ?? '').trim().toLowerCase();

// ─── Stage 1 — shape ─────────────────────────────────────────────────────────

export function validateDraftShape(draft: JournalEntryDraft): JEValidationError[] {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const errors: JEValidationError[] = [];
  if (!draft || !Array.isArray(draft.Lines)) {
    return [{ Code: 'MALFORMED_DRAFT', Message: 'The journal entry has no lines.' }];
  }
  if (draft.Lines.length < 2) {
    errors.push({ Code: 'MALFORMED_DRAFT', Message: 'A journal entry needs at least two lines: one debit and one credit.' });
  }
  const effective = new Date(draft.EffectiveDate ?? '');
  if (!draft.EffectiveDate || Number.isNaN(effective.getTime())) {
    errors.push({ Code: 'MALFORMED_DRAFT', Message: `The effective date '${draft.EffectiveDate}' is not a valid date.` });
  }
  // EntryType is a JournalEntryType CODE (issue #24) — shape check only here; existence /
  // active status validate against live reference data in validateEntryType (stage 1b).
  if (typeof draft.EntryType !== 'string' || draft.EntryType.trim().length === 0) {
    errors.push({ Code: 'MALFORMED_DRAFT', Message: 'The journal entry has no entry type.' });
  }
  let debits = 0;
  let credits = 0;
  draft.Lines.forEach((line, i) => {
    const hasDebit = line.DebitAmount != null;
    const hasCredit = line.CreditAmount != null;
    if (hasDebit === hasCredit) {
      errors.push({ Code: 'MALFORMED_DRAFT', LineIndex: i, Message: 'Each line needs either a debit amount or a credit amount, not both and not neither.' });
      return;
    }
    const amount = hasDebit ? line.DebitAmount! : line.CreditAmount!;
    if (!(typeof amount === 'number' && Number.isFinite(amount) && amount > 0)) {
      errors.push({ Code: 'MALFORMED_DRAFT', LineIndex: i, Message: `Line amounts must be greater than zero; this line has ${String(amount)}.` });
      return;
    }
    if (!line.GLAccountID || typeof line.GLAccountID !== 'string') {
      errors.push({ Code: 'MALFORMED_DRAFT', LineIndex: i, Message: 'This line has no GL account.' });
      return;
    }
    if (hasDebit) debits++;
    else credits++;
  });
  if (draft.Lines.length >= 2 && (debits === 0 || credits === 0)) {
    errors.push({ Code: 'MALFORMED_DRAFT', Message: 'A journal entry needs at least one debit line and one credit line.' });
  }
  return errors;
}

// ─── Stage 1b — entry type (issue #24: validated against the lookup, not a TS union) ─

export function validateEntryType(draft: JournalEntryDraft, lookups: PipelineLookups): JEValidationError[] {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const type = lookups.entryTypeByCode(draft.EntryType);
  if (!type) {
    return [{ Code: 'ENTRY_TYPE_UNKNOWN', Message: `The journal entry type '${String(draft.EntryType)}' does not exist. The app that books this type must set it up first.` }];
  }
  if (!type.IsActive) {
    return [{ Code: 'ENTRY_TYPE_INACTIVE', Message: `The journal entry type '${draft.EntryType}' is inactive. Please ask your administrator to reactivate it.` }];
  }
  return [];
}

// ─── Stage 2 — accounts ──────────────────────────────────────────────────────

export function validateAccounts(draft: JournalEntryDraft, lookups: PipelineLookups): JEValidationError[] {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const errors: JEValidationError[] = [];
  draft.Lines.forEach((line, i) => {
    const account = lookups.accountByID(line.GLAccountID);
    if (!account) {
      errors.push({ Code: 'ACCOUNT_UNKNOWN', LineIndex: i, Message: `GL account ${line.GLAccountID} does not exist.` });
    } else if (!account.IsActive) {
      errors.push({ Code: 'ACCOUNT_INACTIVE', LineIndex: i, Message: `GL account ${line.GLAccountID} is inactive. Reactivate it or book this line to an active account.` });
    }
  });
  return errors;
}

// ─── Stage 3 — dimensions (validate-only, never auto-create — CH-12) ─────────

export function validateDimensions(draft: JournalEntryDraft, lookups: PipelineLookups): JEValidationError[] {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const errors: JEValidationError[] = [];
  draft.Lines.forEach((line, i) => {
    for (const dim of line.Dimensions ?? []) {
      if (!lookups.dimensionExists(dim.DimensionID)) {
        errors.push({ Code: 'DIMENSION_UNKNOWN', LineIndex: i, Message: `Dimension ${dim.DimensionID} does not exist.` });
      } else if (!lookups.dimensionValueBelongs(dim.DimensionID, dim.DimensionValueID)) {
        errors.push({ Code: 'DIMENSION_VALUE_UNKNOWN', LineIndex: i, Message: `Dimension value ${dim.DimensionValueID} does not exist under dimension ${dim.DimensionID}.` });
      }
    }
  });
  return errors;
}

// ─── Stage 4 — grouping + normalization ──────────────────────────────────────

/** Stable merge key: side + account + the SORTED dimension pair set. */
function mergeKey(side: 'D' | 'C', glAccountId: string, dims: { DimensionID: string; DimensionValueID: string }[]): string {
  const dimKey = dims
    .map(d => `${uuidKey(d.DimensionID)}:${uuidKey(d.DimensionValueID)}`)
    .sort()
    .join('|');
  return `${side}#${uuidKey(glAccountId)}#${dimKey}`;
}

/**
 * Merge same-side lines with identical (GLAccountID, dimension set); order debits before credits
 * (then by first appearance); assign LineNumber 1..n. Descriptions/OrderLineIDs: first non-empty
 * of the merged set (lineage note: a merge across different order lines keeps the first).
 * Requires stages 1-3 to have passed (accounts resolvable — CompanyID comes from the lookup).
 */
export function normalizeLines(draft: JournalEntryDraft, lookups: PipelineLookups): NormalizedLine[] {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  interface Bucket { line: NormalizedLine; order: number }
  const buckets = new Map<string, Bucket>();
  draft.Lines.forEach((line, i) => {
    const side: 'D' | 'C' = line.DebitAmount != null ? 'D' : 'C';
    const amount = round2(side === 'D' ? line.DebitAmount! : line.CreditAmount!);
    const dims = (line.Dimensions ?? []).map(d => ({ DimensionID: d.DimensionID, DimensionValueID: d.DimensionValueID }));
    const key = mergeKey(side, line.GLAccountID, dims);
    const existing = buckets.get(key);
    if (existing) {
      if (side === 'D') existing.line.DebitAmount = decimalToNumber(roundMoney(toDecimal(existing.line.DebitAmount ?? 0).plus(amount), DEFAULT_MONEY_SCALE, Decimal.ROUND_HALF_UP));
      else existing.line.CreditAmount = decimalToNumber(roundMoney(toDecimal(existing.line.CreditAmount ?? 0).plus(amount), DEFAULT_MONEY_SCALE, Decimal.ROUND_HALF_UP));
      existing.line.Description = existing.line.Description ?? line.Description ?? null;
      existing.line.SourceLineIndexes.push(i);
      return;
    }
    const account = lookups.accountByID(line.GLAccountID);
    buckets.set(key, {
      order: buckets.size,
      line: {
        LineNumber: 0, // assigned below after ordering
        GLAccountID: line.GLAccountID,
        CompanyID: account?.CompanyID ?? '',
        DebitAmount: side === 'D' ? amount : null,
        CreditAmount: side === 'C' ? amount : null,
        Description: line.Description ?? null,
        Dimensions: dims,
        SourceLineIndexes: [i],
      },
    });
  });
  const ordered = [...buckets.values()]
    .sort((a, b) => {
      const aSide = a.line.DebitAmount != null ? 0 : 1;
      const bSide = b.line.DebitAmount != null ? 0 : 1;
      return aSide !== bSide ? aSide - bSide : a.order - b.order;
    })
    .map(b => b.line);
  ordered.forEach((l, i) => { l.LineNumber = i + 1; });
  return ordered;
}

// ─── Stage 5 — single-company (plan D3) + balance ────────────────────────────
// Journal entries are SINGLE-COMPANY: the draft's lines must all resolve to one company (the JE
// header's CompanyID), so the per-company balance rule collapses into the whole-entry balance and
// a draft spanning several companies is rejected with a TYPED code — callers split per company
// upstream (orders books one JE per order line).

export function checkDraftBalance(normalized: NormalizedLine[]): JEValidationError[] {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const errors: JEValidationError[] = [];
  let totalDebits = new Decimal(0);
  let totalCredits = new Decimal(0);
  const companies = new Set<string>();
  for (const line of normalized) {
    companies.add(uuidKey(line.CompanyID));
    if (line.DebitAmount != null) {
      totalDebits = totalDebits.plus(toDecimal(line.DebitAmount));
    }
    if (line.CreditAmount != null) {
      totalCredits = totalCredits.plus(toDecimal(line.CreditAmount));
    }
  }
  if (companies.size > 1) {
    errors.push({
      Code: 'MULTI_COMPANY_DRAFT',
      Message: `The lines belong to ${companies.size} companies, but a journal entry can cover only one company, so split the draft per company before submitting.`,
    });
  }
  // Exact Decimal.js comparison eliminates IEEE-754 float64 accumulation drift
  // (e.g. 233.51 + 25.30 + 43.78 === 302.59) while preserving BALANCE_TOLERANCE compatibility.
  const roundedDebits = roundMoney(totalDebits, DEFAULT_MONEY_SCALE, Decimal.ROUND_HALF_UP);
  const roundedCredits = roundMoney(totalCredits, DEFAULT_MONEY_SCALE, Decimal.ROUND_HALF_UP);
  const rawDiff = totalDebits.minus(totalCredits).abs();
  if (rawDiff.greaterThan(BALANCE_TOLERANCE)) {
    errors.push({
      Code: 'UNBALANCED',
      Message: `The entry does not balance: debits total ${roundedDebits.toFixed(2)} and credits total ${roundedCredits.toFixed(2)}. The two totals must be equal.`,
    });
  }
  return errors;
}

// ─── Composition — stages 1-5 ────────────────────────────────────────────────

export interface DraftPipelineOutcome {  // case-violation-ok-legacy-back-compat: Legacy exported type contract (>14d) — renaming breaks consumers
  errors: JEValidationError[];
  /** Present (and non-empty) only when errors is empty. */
  normalized: NormalizedLine[];
  /** The single company every line resolved to (plan D3) — the JE header CompanyID. '' on failure. */
  companyID: string;
}

/**
 * Run stages 1-5. Fails fast per stage (shape errors stop account checks, etc.) so callers get
 * the earliest-stage, most-actionable error set rather than a cascade of follow-on noise.
 */
export function runDraftPipeline(draft: JournalEntryDraft, lookups: PipelineLookups): DraftPipelineOutcome {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const shape = validateDraftShape(draft);
  if (shape.length > 0) return { errors: shape, normalized: [], companyID: '' };
  const entryType = validateEntryType(draft, lookups);
  if (entryType.length > 0) return { errors: entryType, normalized: [], companyID: '' };
  const accounts = validateAccounts(draft, lookups);
  if (accounts.length > 0) return { errors: accounts, normalized: [], companyID: '' };
  const dims = validateDimensions(draft, lookups);
  if (dims.length > 0) return { errors: dims, normalized: [], companyID: '' };
  const normalized = normalizeLines(draft, lookups);
  const balance = checkDraftBalance(normalized);
  if (balance.length > 0) return { errors: balance, normalized: [], companyID: '' };
  return { errors: [], normalized, companyID: normalized[0]?.CompanyID ?? '' };
}
