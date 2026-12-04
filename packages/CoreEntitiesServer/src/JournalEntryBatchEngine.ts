/**
 * JournalEntryBatchEngine — the core subledger→ERP dispatch process (plan §7).
 * REWORKED 2026-07-23 for the rewritten baseline: batches are SINGLE-COMPANY (D7)
 * and the netted summary is an ORDINARY JournalEntry (typed with the IsJournalEntryBatchSummary-flagged
 * JournalEntryType — issue #24) instead of the retired JournalEntryBatchLineItem tables
 * (the summary-JE model).
 *
 *   buildJournalEntryBatch(companyId, …): gather that company's Pending JEs → ONE JournalEntryBatch
 *     (one batch per company per run, D7), net their lines to consolidated summary groups
 *     (one per GLAccount × Dimension-combo, Dr/Cr netted to one side), write the summary
 *     as a JournalEntryBatchSummary JournalEntry (header + JournalEntryLines + dimension tags) that
 *     carries the batch's JournalEntryBatchID so it rides the SAME derived lock machinery as the
 *     members, set the balanced control totals + SummaryJournalEntryID (trigger 50023
 *     verifies coherence), **lock** the member JEs to Batched, and raise the approval task.
 *   approveJournalEntryBatch(): the human sign-off — Pending→Approved (+ApprovedAt/ApprovedByUserID).
 *     Content is frozen from here (trg_JournalEntryBatch_Immutability, 50009), Failed included,
 *     and the approval writes ApprovedContentHash, the seal dispatch compares against (#183).
 *   sendJournalEntryBatch(): require approval (the resolved gate + Status='Approved', or 'Failed' for
 *     a retry), look the batch number up in the ERP, flip →Sent, post the summary JE's lines to the ERP
 *     (all-or-nothing per batch), and on confirmation flip Sent→Posted + the member JEs AND the
 *     summary JE Batched→GLPosted. Failure → Failed; an operator retries by sending again (#145). A
 *     retry the ERP already holds is recorded Posted with no second post; the operator confirms the
 *     batch did not post only when the lookup cannot settle it (#182).
 *   cancelJournalEntryBatch(): Pending | Approved | Failed → Cancelled, releasing the member JEs to
 *     the candidate pool (#183: a reason from Approved/Failed). From Failed the ERP is looked up first
 *     (#207): a posting it holds refuses the cancel, and the operator confirms only when it cannot say.
 *     A Pending cancel needs a rejection recorded on the approval Task, or a reason from the CFO or the
 *     batch's builder (golive #302). The gate and the ERP lookup
 *     are resolved through JournalEntryBatchDispatchServices, not taken from the caller (#233), by
 *     JournalEntryBatchEntityServer.Cancel itself, so a direct entity call runs them too (#214).
 *   autoPostJournalEntryBatch(): the scheduled-posting approval waiver — build under the include-list
 *     policy, approve as the context user, send. The only send without an approval Task (#233).
 *   resumeJournalEntryBatchPosting(): finish a Posted batch's Batched→GLPosted flip, no ERP call.
 *   findStrandedJournalEntries(): the entries Failed / partly-flipped Posted batches hold.
 *
 * The detail (member JournalEntryLines) stays in the subledger for drill-through; the
 * netted summary JE is what the ERP sees, dated the batch's PostingDate.
 *
 * PROVIDER: these are module functions with no provider of their own, so the correct
 * IMetadataProvider is INJECTED — required on every public entry point, no global
 * fallback (the system uses the right provider through correct retrieval or injection
 * only). Resolvers pass the per-request provider (GetReadWriteProvider); entities
 * created through it carry it for their own saves.
 *
 * SECURITY MODEL:
 *   - **Financial invariants are DB triggers — un-bypassable even by raw SQL / SA:** JEs must
 *     balance to lock (50001), lines must match the header company (50019), an Approved/Sent/
 *     Posted batch is immutable (50008/50009), and the summary pointer must cohere (50023).
 *   - **The CFO approval is a WORKFLOW gate, not a financial invariant** — enforced in the
 *     engine via a JournalEntryBatchApprovalGate. Send and cancel resolve theirs through
 *     JournalEntryBatchDispatchServices (default backed by the bizapps-tasks app); callers cannot
 *     pass one (#233). Build still takes one.
 *
 * THE §7.2 BATCH-REWORK SLICE LANDED 2026-07-29 (S-D of the donor port): criteria-driven
 * candidate filtering (cutoff/startDate/companies/type-codes — pendingCandidateFilter, plus every
 * company's PostingStartDate floor on every build, preview and sweep, and the manual entries
 * awaiting approval, which no build takes — golive #353, APPROVED_OR_NO_APPROVAL_NEEDED_CLAUSE),
 * explicit-ID builds (buildJournalEntryBatchFromExplicitIds — re-verifies Pending, one batch per company),
 * view-defined batches (buildJournalEntryBatchFromView — snapshot + classify + loud rejects), and the
 * read-only previewBatch that runs the SAME filter/order/netting as the build. The
 * one-transaction-per-batch guarantee (D10 rev. 2026-07-29) is here too: build + summary +
 * locks + approval task + ApprovalTaskID stamp commit all-or-none in one provider transaction.
 * PostingDate is the caller's choice (`postingDate`, golive #315), defaulting to today's BUSINESS
 * day; never before a member entry, and it bounds the candidate pool.
 *
 * CONNECTS TO:
 *   READS/WRITES: Journal Entries (members + the JournalEntryBatchSummary JE) · Journal Entry Lines
 *                 (+ Dimensions) · Journal Entry Batches · GL Accounts
 *   DB TRIGGERS:  trg_JournalEntryBatch_SummaryCoherence (50023) · trg_JournalEntryBatch_Immutability (50008/50009)
 *                 · trg_JournalEntry_Immutability (lock) · balanced-on-lock (50001)
 *   ENTITY:       'MJ_BizApps_Accounting: Journal Entry Batches'
 *   DOC:          plans/bizapps-accounting-master.md §7 (lifecycle + batching)
 */
import { DatabaseProviderBase, IMetadataProvider, IRunViewProvider, LogError, LogStatus, RunViewParams, RunViewResult, UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { UserCache } from '@memberjunction/generic-database-provider';
import type {
  AccountingFinanceExceptionToRaise,
  mjBizAppsAccountingJournalEntryBatchEntity,
  mjBizAppsAccountingJournalEntryEntity,
  mjBizAppsAccountingJournalEntryLineEntity,
} from '@mj-biz-apps/accounting-entities';
import {
  ClosedBooksPostingDateProblem,
  NetLines,
  type DimRef,
  type NetGroup,
  type NettableLine,
} from '@mj-biz-apps/accounting-engine-base';
import { JournalEntryEntityServer } from './JournalEntryEntityServer.js';
import { BusinessCentralAccountNumberError } from './GLAccountEntityServer.js';
import { JournalEntryBatchEntityServer, type ERPNotPostedBasis, type JournalEntryBatchCancelOptions } from './JournalEntryBatchEntityServer.js';
import { JournalEntryBatchDispatchServices } from './JournalEntryBatchDispatchServices.js';
import { GetJournalEntryBatchSummaryEntryType } from './JournalEntryTypes.js';
import { sqlGuidLiteral } from './SqlGuards.js';
import { AddDays, FromCalendarDay, IsBeforeDay, ToCalendarDay, type CalendarDay } from '@mj-biz-apps/common-entities';
import { loadBoundDay, loadPostingDay, type DateBound } from './BusinessDay.js';

const JE_ENTITY = 'MJ_BizApps_Accounting: Journal Entries';
const JEL_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Lines';
const JELD_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Line Dimensions';
const DIM_ENTITY = 'MJ_BizApps_Accounting: Dimensions';
const DIMVAL_ENTITY = 'MJ_BizApps_Accounting: Dimension Values';
const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';
const GL_ENTITY = 'MJ_BizApps_Accounting: GL Accounts';
const JET_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Types';
const ACP_ENTITY = 'MJ_BizApps_Accounting: Accounting Company Profiles';

/** The ERP targets the schema's CK_JournalEntryBatch_TargetSystem accepts. */
export type JournalEntryBatchTargetSystem = 'BusinessCentral' | 'NetSuite' | 'Other' | 'QuickBooks' | 'Sage' | 'Xero';

/** The injected provider viewed through both interfaces one engine call needs. */
interface Providers { md: IMetadataProvider; rv: IRunViewProvider }

function resolveProviders(provider: IMetadataProvider): Providers {
  if (!provider) throw new Error('The batch engine was called without a database provider; the calling code must pass one.');
  return { md: provider, rv: provider as unknown as IRunViewProvider };
}

export type { DimRef, NettableLine, NetGroup };

/**
 * @deprecated Import {@link NetLines} from `@mj-biz-apps/accounting-engine-base`.
 * Kept so existing server callers (`previewBatch`, harnesses) keep compiling.
 */
export function netLines(lines: NettableLine[]): NetGroup[] {
  return NetLines(lines);
}

export interface BuildJournalEntryBatchResult {
  batchId: string;
  summaryJournalEntryId: string;
  summaryLineCount: number;
  totalDebits: number;
  totalCredits: number;
  jeCount: number;
  /** The approval Task raised + stamped in the build transaction; null when the gate raises none. */
  approvalTaskId: string | null;
}

export interface ErpPostResult {
  success: boolean;
  externalJournalEntryBatchRef?: string;
  error?: string;
  /**
   * Set on a success the provider could not read back from the ERP (#205): why. The post stands, but
   * the reference may not be the ERP's own number for it.
   */
  readbackError?: string;
}

/** ERP-post seam, resolved through JournalEntryBatchDispatchServices (#233). The REAL poster posts
 *  the summary JE's lines by account NUMBER (resolve via resolveExternalAccount at dispatch time),
 *  all-or-nothing per batch. */
export type ErpPoster = (
  batch: mjBizAppsAccountingJournalEntryBatchEntity,
  summaryLines: mjBizAppsAccountingJournalEntryLineEntity[],
  contextUser: UserInfo,
) => Promise<ErpPostResult>;

/** A poster that accepts every batch, for a JournalEntryBatchDispatchServices test double with no live ERP tenant. */
export const mockErpPoster: ErpPoster = async (batch) => ({
  success: true,
  externalJournalEntryBatchRef: `MOCK-${batch.JournalEntryBatchNumber}`,
});

/**
 * What the ERP holds under the batch's number, read before every send so a journal the ERP already
 * holds is never posted twice (#182).
 *   · `NotFound`    — nothing has posted under the number: send.
 *   · `Found`       — a posting that carries the batch's token and matches it on date, account and
 *                     amount, line for line: it IS this batch, so record it Posted instead of
 *                     sending it again.
 *   · `Foreign`     — a posting whose lines carry only other batches' tokens (#206): another
 *                     journal under the same number, from another environment. Not this batch.
 *   · `Mismatch`    — something posted under the number that is not this batch as it stands.
 *   · `Error`       — the lookup ran and could not answer.
 *   · `Unavailable` — the target ERP offers no lookup, or its lookup cannot be trusted to find a
 *                     posting (`reason` says why).
 */
export type ErpJournalLookupResult =
  | { status: 'NotFound' }
  | { status: 'Found'; externalJournalEntryBatchRef: string }
  | { status: 'Foreign'; detail: string }
  | { status: 'Mismatch'; detail: string }
  | { status: 'Error'; error: string }
  | { status: 'Unavailable'; reason?: string };

/** ERP-lookup seam, the pre-flight partner of {@link ErpPoster}. */
export type ErpJournalLookup = (
  batch: mjBizAppsAccountingJournalEntryBatchEntity,
  summaryLines: mjBizAppsAccountingJournalEntryLineEntity[],
  contextUser: UserInfo,
) => Promise<ErpJournalLookupResult>;

/** An ERP that offers no lookup: the check cannot be made. The partner of {@link mockErpPoster} in a test double. */
export const unavailableErpLookup: ErpJournalLookup = async () => ({ status: 'Unavailable' });

/** CFO-approval workflow gate. `assertApproved` throws when the batch hasn't been approved to send. */
export interface JournalEntryBatchApprovalGate {
  /**
   * PRECONDITION, run BEFORE any write: throw if the company could never get an approver (e.g. no
   * configured CFO). A batch nobody could approve is dead on arrival — fail fast, before a batch
   * exists, rather than build-then-roll-back (D10 rev. 2026-07-29).
   */
  assertCanRaise?(companyId: string, contextUser: UserInfo): Promise<void>;
  /**
   * Raise the approval Task for a just-built batch and return the Task's ID (null for gates that
   * raise no task). Runs INSIDE the batch-build transaction — its writes commit or roll back with
   * the batch, and the returned ID is stamped onto `JournalEntryBatch.ApprovalTaskID` in the same
   * transaction (one transaction for the whole process — D10 rev. 2026-07-29).
   */
  onBatchBuilt?(batchId: string, contextUser: UserInfo): Promise<string | null>;
  assertApproved(batchId: string, contextUser: UserInfo): Promise<void>;
}

/** Test/seed gate — always approved. Real deployments use the bizapps-tasks-backed gate. */
export const AutoApproveGate: JournalEntryBatchApprovalGate = { async assertApproved() { /* always approved */ } };

/**
 * Thrown when a build finds nothing to batch (no candidate JEs, or every group netted to zero so
 * no summary line would be produced). A batch with no summary line is never persisted —
 * the empty case is a loud, explicit outcome, not a silent null.
 */
export class EmptyJournalEntryBatchError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'EmptyJournalEntryBatchError';
  }
}

/**
 * Thrown when a batch's PostingDate is earlier than one of its entries (golive #315). The ERP books
 * the whole batch on that date, so the entry would land before it happened — in an earlier month at
 * a month end.
 */
export class JournalEntryBatchPostingDateError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'JournalEntryBatchPostingDateError';
  }
}

/**
 * Thrown when a journal entry's lines touch GL accounts mapped to more than one external accounting
 * system (#68). A journal entry is the double-entry balance atom, so it cannot be split across systems.
 */
export class MixedExternalSystemError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'MixedExternalSystemError';
  }
}

/**
 * Pure helper (#68): resolve each journal entry's external accounting system from its lines'
 * `GLAccount.ExternalSystem` values, refusing any single entry whose lines mix different explicit
 * systems, and grouping entries with unmapped accounts (`ExternalSystem = null`) under `defaultSystem`.
 */
export function partitionEntriesByExternalSystem(
  entryIds: string[],
  lines: ReadonlyArray<{ JournalEntryID: string; GLAccountID: string }>,
  externalSystemByAccountId: ReadonlyMap<string, string | null | undefined>,
  defaultSystem: JournalEntryBatchTargetSystem,
): Map<JournalEntryBatchTargetSystem, string[]> {
  const linesByEntry = new Map<string, Array<{ JournalEntryID: string; GLAccountID: string }>>();
  for (const line of lines) {
    const key = line.JournalEntryID.toLowerCase();
    const arr = linesByEntry.get(key) ?? [];
    arr.push(line);
    linesByEntry.set(key, arr);
  }

  const grouped = new Map<JournalEntryBatchTargetSystem, string[]>();
  for (const entryId of entryIds) {
    const entryLines = linesByEntry.get(entryId.toLowerCase()) ?? [];
    const explicitSystems = new Set<string>();
    for (const line of entryLines) {
      const sys = externalSystemByAccountId.get(line.GLAccountID.toLowerCase())?.trim();
      if (sys) explicitSystems.add(sys);
    }
    if (explicitSystems.size > 1) {
      const sorted = [...explicitSystems].sort();
      throw new MixedExternalSystemError(
        `The batch was not built: journal entry ${entryId} mixes external accounting systems across its lines (${sorted.join(', ')}); every line of a journal entry must belong to a single external system.`,
      );
    }
    const resolved = (explicitSystems.size === 1 ? [...explicitSystems][0] : defaultSystem) as JournalEntryBatchTargetSystem;
    const list = grouped.get(resolved) ?? [];
    list.push(entryId);
    grouped.set(resolved, list);
  }
  return grouped;
}

export const IN_CLAUSE_CHUNK_SIZE = 500;

/** Split `items` into chunks of at most `size` so SQL `IN (...)` clauses and `RunView` row caps stay bounded (#488). */
export function chunkArray<T>(items: readonly T[], size = IN_CLAUSE_CHUNK_SIZE): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/** Refuse the build when any member is dated after the posting day; names the offenders. */
async function assertPostingDayCoversMembers(jeIds: string[], postingDay: CalendarDay, contextUser: UserInfo, p: Providers): Promise<void> {
  if (jeIds.length === 0) return;
  const later: Array<{ EntryNumber: string; EffectiveDate: string }> = [];
  for (const chunk of chunkArray(jeIds)) {
    const res = await p.rv.RunView<{ EntryNumber: string; EffectiveDate: string }>(
      {
        EntityName: JE_ENTITY,
        ExtraFilter: `ID IN (${chunk.map(sqlGuid).join(',')}) AND EffectiveDate > '${postingDay}'`,
        OrderBy: 'EffectiveDate ASC, EntryNumber ASC',
        Fields: ['EntryNumber', 'EffectiveDate'],
        ResultType: 'simple',
        BypassCache: true,
        IgnoreMaxRows: true,
      },
      contextUser,
    );
    if (!res.Success) throw new Error(`The batch was not built: could not check the entries' dates against the posting date: ${res.ErrorMessage ?? 'unknown error'}`);
    later.push(...(res.Results ?? []));
  }
  if (later.length === 0) return;
  later.sort((a, b) => ToCalendarDay(a.EffectiveDate).localeCompare(ToCalendarDay(b.EffectiveDate)) || a.EntryNumber.localeCompare(b.EntryNumber));
  const shown = later.slice(0, 5).map(r => `${r.EntryNumber} (${ToCalendarDay(r.EffectiveDate)})`).join(', ');
  const more = later.length > 5 ? ` and ${later.length - 5} more` : '';
  throw new JournalEntryBatchPostingDateError(
    `Posting date ${postingDay} is earlier than ${later.length} selected entr${later.length === 1 ? 'y' : 'ies'}: ${shown}${more}. ` +
    `Choose a posting date on or after ${ToCalendarDay(later[later.length - 1].EffectiveDate)}, or leave those entries out.`,
  );
}

/**
 * Refuse a posting date on or before the company's BooksClosedThroughDate (golive #316). The ERP
 * would refuse the batch once it was sent, leaving a Failed batch to work out; this says so at the
 * build. FAILS CLOSED: a read that fails throws, since guessing "open" builds a batch into a month
 * finance has closed. A company with no profile row, or no date, has nothing closed.
 * Regenerate keeps the batch's posting date, so its refusal says to cancel and build anew instead.
 */
async function assertPostingDayOpen(
  companyId: string, postingDay: CalendarDay, contextUser: UserInfo, p: Providers,
  operation: 'buildJournalEntryBatch' | 'regenerateJournalEntryBatch' = 'buildJournalEntryBatch',
): Promise<void> {
  const res = await p.rv.RunView<{ BooksClosedThroughDate: Date | string | null }>(
    {
      EntityName: ACP_ENTITY,
      ExtraFilter: `ID=${sqlGuid(companyId)}`,
      Fields: ['BooksClosedThroughDate'],
      ResultType: 'simple',
      BypassCache: true,
    },
    contextUser,
  );
  if (!res.Success) throw new Error(`${operation}: could not read company ${companyId}'s books-closed-through date: ${res.ErrorMessage ?? 'unknown'}`);
  const closedThrough = ToCalendarDay(res.Results?.[0]?.BooksClosedThroughDate ?? null);
  const problem = ClosedBooksPostingDateProblem(postingDay, closedThrough);
  if (!problem) return;
  if (operation === 'regenerateJournalEntryBatch') {
    throw new JournalEntryBatchPostingDateError(
      `${problem} Regenerate keeps the batch's posting date, so cancel this batch and build a new one with an open posting date.`,
    );
  }
  throw new JournalEntryBatchPostingDateError(problem);
}

// ─── buildJournalEntryBatch ──────────────────────────────────────────────────────────────

/**
 * Build a Pending SINGLE-COMPANY batch (D7) from that company's Pending JEs: a netted JournalEntryBatchSummary
 * JE + locked members + the approval task, in ONE transaction (D10 rev. 2026-07-29).
 *
 * Flow: reads + pure work first (candidates, netting, totals, the gate's CFO precondition — all
 * before a single row is written), then one provider transaction wraps EVERY write: batch header →
 * summary JE → pointer/control totals → member JE locks → the approval Task (the gate's writes
 * nest on the same provider/connection, so its verify-read sees the uncommitted Task) → the
 * `ApprovalTaskID`/`ApprovalTaskRaisedAt` stamp. Any failure rolls the whole build back — there is
 * no half-built batch and no build-then-cancel compensation path.
 *
 * Throws `EmptyJournalEntryBatchError` when there is nothing to batch (no candidates, or all groups net to
 * zero) — a batch with no summary line is never persisted.
 */
export async function buildJournalEntryBatch(
  companyId: string,
  targetSystem: JournalEntryBatchTargetSystem,
  batchedByUserId: string,
  contextUser: UserInfo,
  provider: IMetadataProvider,
  gate: JournalEntryBatchApprovalGate = AutoApproveGate,
  options: BuildJournalEntryBatchOptions = {},
): Promise<BuildJournalEntryBatchResult> {
  const p = resolveProviders(provider);
  const jeIds = await loadPendingJEIds(companyId, contextUser, p, options);
  if (jeIds.length === 0) {
    throw new EmptyJournalEntryBatchError(`Nothing to batch: company ${companyId} has no unbatched Pending journal entries matching the criteria.`);
  }
  return buildJournalEntryBatchCore(companyId, jeIds, targetSystem, batchedByUserId, contextUser, provider, gate, options.postingDate);
}

/**
 * Build a batch from a SPECIFIC (already-vetted) set of Pending JE IDs belonging to ONE company —
 * the shared one-transaction core of the oldest-forward buildJournalEntryBatch, the explicit-ID build, and the
 * view build. Throws EmptyJournalEntryBatchError when the set nets to zero — a batch with no summary line is
 * never persisted; the empty case is a loud, explicit outcome, not a silent null.
 */
async function buildJournalEntryBatchCore(
  companyId: string,
  jeIds: string[],
  targetSystem: JournalEntryBatchTargetSystem,
  batchedByUserId: string,
  contextUser: UserInfo,
  provider: IMetadataProvider,
  gate: JournalEntryBatchApprovalGate,
  postingDate: DateBound | null | undefined,
): Promise<BuildJournalEntryBatchResult> {
  const p = resolveProviders(provider);
  const postingDay = await loadPostingDay(postingDate, contextUser, p.md, companyId);
  await assertPostingDayOpen(companyId, postingDay, contextUser, p);
  await assertPostingDayCoversMembers(jeIds, postingDay, contextUser, p);
  const groups = NetLines(await loadNettableLines(companyId, jeIds, contextUser, p));
  if (groups.length === 0) {
    throw new EmptyJournalEntryBatchError(`Nothing to batch: the selected entries for company ${companyId} net to zero, so the batch would have no lines.`);
  }
  const { totalDebits, totalCredits } = summaryTotals(groups);

  // Precondition BEFORE any write: a batch nobody could approve must never be built.
  if (gate.assertCanRaise) await gate.assertCanRaise(companyId, contextUser);

  const dbProvider = provider as unknown as DatabaseProviderBase;
  await dbProvider.BeginTransaction();
  try {
    const batch = await createBatchHeader(companyId, targetSystem, batchedByUserId, jeIds.length, postingDay, contextUser, p);
    const summary = await writeSummaryJournalEntry(batch, groups, contextUser, p);
    await setSummaryPointerAndTotals(batch, summary.ID, totalDebits, totalCredits, jeIds.length);
    await lockJournalEntries(jeIds, batch.ID, contextUser, p);

    let approvalTaskId: string | null = null;
    if (gate.onBatchBuilt) {
      approvalTaskId = await gate.onBatchBuilt(batch.ID, contextUser);
      if (approvalTaskId) {
        batch.ApprovalTaskID = approvalTaskId;
        batch.ApprovalTaskRaisedAt = new Date();
        if (!(await batch.Save())) {
          throw new Error(`The batch was not built: linking it to its approval task failed: ${batch.LatestResult?.CompleteMessage ?? 'unknown error'}`);
        }
      }
    }

    await dbProvider.CommitTransaction();
    return { batchId: batch.ID, summaryJournalEntryId: summary.ID, summaryLineCount: groups.length, totalDebits, totalCredits, jeCount: jeIds.length, approvalTaskId };
  } catch (e) {
    try { await dbProvider.RollbackTransaction(); } catch { /* rollback best-effort */ }
    throw e;
  }
}

/**
 * Distinct companies that currently have unbatched Pending JEs (summary JEs excluded via their
 * type's IsJournalEntryBatchSummary flag). Drives the "build all pending" sweep: one single-company batch per
 * company returned (D7). Exported for the Accounting.BuildJournalEntryBatch remote op.
 */
export async function pendingCompanies(contextUser: UserInfo, provider: IMetadataProvider, options: BuildJournalEntryBatchOptions = {}): Promise<string[]> {
  const p = resolveProviders(provider);
  const res = await p.rv.RunView<{ CompanyID: string }>(
    { EntityName: JE_ENTITY, ExtraFilter: await pendingCandidateFilter(options, contextUser, p), Fields: ['CompanyID'], ResultType: 'simple', BypassCache: true, IgnoreMaxRows: true },
    contextUser,
  );
  return [...new Set((res.Results ?? []).map(r => r.CompanyID))];
}

// ─── Criteria (the §7.2 batch-workspace panel) ───────────────────────────────

/**
 * Options for the criteria-driven candidate pool. Candidates are always unbatched Pending JEs
 * (summary JEs excluded via IsJournalEntryBatchSummary), gathered oldest-first; `cutoff` restricts to entries
 * on/before a date so an operator can batch "everything up to the end of the month".
 */
export interface BuildJournalEntryBatchOptions {
  /** Upper bound, always a whole DAY and INCLUSIVE of it (EffectiveDate < day + 1) — EffectiveDate
   *  is a DATE column, so there is no time of day to compare against. A `YYYY-MM-DD` string is that
   *  day; a date-time string is the BUSINESS day it falls on; a `Date` is a day at UTC midnight and
   *  an instant otherwise (golive #168 — see `loadBoundDay`). Prefer a string from a remote caller. */
  cutoff?: DateBound | null;
  /** Optional lower bound (EffectiveDate >= that day), resolved exactly like `cutoff`; omit for the
   *  standard oldest-forward flow. Composes with each company's PostingStartDate, which always
   *  applies: the later of the two wins. */
  startDate?: DateBound | null;
  /** Restrict the candidate pool to these companies. Omit/empty = all companies. (Builds are
   *  per-company either way, D7 — this narrows which companies participate in a sweep/preview.) */
  companyIds?: string[] | null;
  /** Restrict to these JournalEntryType CODES (e.g. 'Manual','OrderBooking'). Omit/empty = all
   *  non-summary types. Codes, not IDs — the UI filter speaks codes (issue #24 lookup). */
  entryTypeCodes?: string[] | null;
  /** Exclude these JournalEntryType CODES (e.g. 'RevenueRecognition'). Omit/empty = no exclusions. */
  excludeEntryTypeCodes?: string[] | null;
  /** The batch's PostingDate — the journal date the ERP receives (golive #315). Same shapes as
   *  `cutoff`; omit for today's business day. It also bounds the candidate pool:
   *  an entry dated after the posting date is never a candidate, cutoff or not. */
  postingDate?: DateBound | null;
}

/**
 * Build the Pending + non-summary + date-window + scope + posting-start ExtraFilter (inclusive
 * date-only cutoff). Every build, preview and scheduled sweep selects through this, so a company's
 * PostingStartDate keeps the entries dated before it out of every batch.
 */
export async function pendingCandidateFilter(options: BuildJournalEntryBatchOptions, contextUser: UserInfo, p: Providers): Promise<string> {
  const { criteria, postingStart, approval } = await candidateFilterParts(options, contextUser, p);
  return [...criteria, ...postingStart, ...approval].join(' AND ');
}

/**
 * A manual entry awaiting approval (golive #353) is never a candidate: it has an ApprovalLevel and
 * no ApprovedAt. Entries that need no approval have no level. CK_JournalEntry_ApprovedBeforeBatch is
 * the database floor under this clause.
 */
export const APPROVED_OR_NO_APPROVAL_NEEDED_CLAUSE = '(ApprovalLevel IS NULL OR ApprovedAt IS NOT NULL)';

/** True when an entry is awaiting manual-entry approval, so no batch may take it (golive #353). */
export function IsAwaitingManualApproval(row: { ApprovalLevel?: string | null; ApprovedAt?: Date | string | null }): boolean {
  return !!row.ApprovalLevel && !row.ApprovedAt;
}

/**
 * The candidate filter's parts: `criteria` (status, type, date window, scope), `postingStart` (one
 * clause per company whose PostingStartDate is later than the per-call startDate) and `approval`
 * (manual entries awaiting approval stay out, golive #353). The preview counts what the second and
 * third parts remove. `afterPostingDate` is the criteria with the posting date's upper bound
 * swapped for "after the posting date" (still inside any later cutoff), or null when the cutoff is
 * the tighter bound: the preview lists what the posting date alone holds back (golive #448).
 */
interface CandidateFilterParts {
  criteria: string[];
  postingStart: string[];
  approval: string[];
  afterPostingDate: string[] | null;
  postingDay: CalendarDay;
}

async function candidateFilterParts(
  options: BuildJournalEntryBatchOptions,
  contextUser: UserInfo,
  p: Providers,
): Promise<CandidateFilterParts> {
  // The start day is resolved once and shared by both halves: a date-time StartDate names its
  // BUSINESS day, and the PostingStartDate comparison must use that same day, not the instant's UTC day.
  const startDay = options.startDate
    ? await loadBoundDay(options.startDate, 'Batch criteria StartDate', contextUser, p.md, scopeCompanyId(options))
    : null;
  const [window, floors] = await Promise.all([criteriaClauses(options, startDay, contextUser, p), loadPostingStartDates(contextUser, p)]);
  return {
    criteria: window.criteria,
    postingStart: postingStartClauses(floors, startDay),
    approval: [APPROVED_OR_NO_APPROVAL_NEEDED_CLAUSE],
    afterPostingDate: window.afterPostingDate,
    postingDay: window.postingDay,
  };
}

/** With exactly one company in scope its zone applies once the engine carries per-company zones;
 *  today every company resolves to the app-wide `BizApps.BusinessTimeZone`. */
function scopeCompanyId(options: BuildJournalEntryBatchOptions): string | undefined {
  return options.companyIds?.length === 1 ? options.companyIds[0] : undefined;
}

async function criteriaClauses(
  options: BuildJournalEntryBatchOptions,
  startDay: string | null,
  contextUser: UserInfo,
  p: Providers,
): Promise<{ criteria: string[]; afterPostingDate: string[] | null; postingDay: CalendarDay }> {
  const summaryType = await GetJournalEntryBatchSummaryEntryType(contextUser, p.md);
  const base = [`Status='Pending'`, `EntryTypeID<>'${summaryType.ID}'`];
  if (startDay) base.push(`EffectiveDate >= '${startDay}'`);
  // The pool ends at the earlier of the cutoff and the posting date: an entry dated after the posting
  // date would reach the ERP before it happened (golive #315), so it waits for a later batch.
  const postingDay = await loadPostingDay(options.postingDate, contextUser, p.md, scopeCompanyId(options));
  const cutoffDay = options.cutoff ? await loadBoundDay(options.cutoff, 'Batch criteria Cutoff', contextUser, p.md, scopeCompanyId(options)) : null;
  const cutoffIsTighter = !!cutoffDay && !IsBeforeDay(postingDay, cutoffDay);
  const throughDay = cutoffIsTighter && cutoffDay ? cutoffDay : postingDay;
  const scope = await scopeClauses(options, contextUser, p);
  const criteria = [...base, `EffectiveDate < '${AddDays(throughDay, 1)}'`, ...scope]; // inclusive whole day
  // What the posting date alone holds back: after it, and still on or before a later cutoff.
  const afterPostingDate = cutoffIsTighter
    ? null
    : [...base, `EffectiveDate >= '${AddDays(postingDay, 1)}'`, ...(cutoffDay ? [`EffectiveDate < '${AddDays(cutoffDay, 1)}'`] : []), ...scope];
  return { criteria, afterPostingDate, postingDay };
}

/** Company and entry-type scope. Empty/omitted scope = NO clause (all companies / all types) — never
 *  `IN ()`, which is a SQL syntax error AND would silently mean "nothing". */
async function scopeClauses(options: BuildJournalEntryBatchOptions, contextUser: UserInfo, p: Providers): Promise<string[]> {
  const clauses: string[] = [];
  if (options.companyIds?.length) {
    clauses.push(`CompanyID IN (${options.companyIds.map(sqlGuid).join(',')})`);
  }
  if (options.entryTypeCodes?.length) {
    const typeIds = await resolveEntryTypeIds(options.entryTypeCodes, contextUser, p);
    clauses.push(`EntryTypeID IN (${typeIds.map(sqlGuid).join(',')})`);
  }
  if (options.excludeEntryTypeCodes?.length) {
    const excludeTypeIds = await resolveEntryTypeIds(options.excludeEntryTypeCodes, contextUser, p);
    clauses.push(`EntryTypeID NOT IN (${excludeTypeIds.map(sqlGuid).join(',')})`);
  }
  return clauses;
}

// ─── Posting start date (per-company floor) ──────────────────────────────────

/** A company's PostingStartDate as a calendar day ('YYYY-MM-DD'). */
export interface PostingStartFloor {
  CompanyID: string;
  PostingStartDate: string;
}

/**
 * Every company whose profile sets a PostingStartDate. A company with no profile row, or a NULL
 * date, has no floor. A failed read throws: answering "no floors" would batch the very entries the
 * floor exists to hold back.
 */
async function loadPostingStartDates(contextUser: UserInfo, p: Providers): Promise<PostingStartFloor[]> {
  const res = await p.rv.RunView<{ ID: string; PostingStartDate: Date | string | null }>(
    { EntityName: ACP_ENTITY, ExtraFilter: 'PostingStartDate IS NOT NULL', Fields: ['ID', 'PostingStartDate'], ResultType: 'simple', BypassCache: true, IgnoreMaxRows: true },
    contextUser,
  );
  if (!res.Success) throw new Error(`The batch was not built: could not load the companies' posting start dates: ${res.ErrorMessage ?? 'unknown error'}`);
  const floors: PostingStartFloor[] = [];
  for (const row of res.Results ?? []) {
    const day = ToCalendarDay(row.PostingStartDate);
    if (day) floors.push({ CompanyID: row.ID, PostingStartDate: day });
  }
  return floors;
}

/**
 * One clause per floor: an entry of that company qualifies only on or after its PostingStartDate;
 * other companies' entries are untouched. A floor on or before the per-call `startDay` adds nothing
 * (the startDate clause already bounds every company), so the later of the two wins — pure.
 */
export function postingStartClauses(floors: PostingStartFloor[], startDay: string | null): string[] {
  return floors
    .filter(f => !startDay || f.PostingStartDate > startDay)
    .map(f => `(CompanyID<>${sqlGuid(f.CompanyID)} OR EffectiveDate >= '${f.PostingStartDate}')`);
}

/**
 * Split entries into those on/after their own company's PostingStartDate and those before it — pure.
 * The explicit-ID and view builds use it, since they select by id rather than through the filter.
 */
export function partitionByPostingStart<T extends { ID: string; CompanyID: string; EffectiveDate: Date | string }>(
  rows: T[],
  floors: PostingStartFloor[],
): { onOrAfter: T[]; before: T[] } {
  const floorByCompany = new Map(floors.map(f => [f.CompanyID.toLowerCase(), f.PostingStartDate]));
  const onOrAfter: T[] = [];
  const before: T[] = [];
  for (const row of rows) {
    const floor = floorByCompany.get(row.CompanyID.toLowerCase());
    const day = ToCalendarDay(row.EffectiveDate);
    if (floor && day && day < floor) before.push(row);
    else onOrAfter.push(row);
  }
  return { onOrAfter, before };
}

/** Resolve JournalEntryType CODES to IDs for the criteria filter — unknown codes fail loudly. */
async function resolveEntryTypeIds(codes: string[], contextUser: UserInfo, p: Providers): Promise<string[]> {
  const inList = codes.map(sqlText).join(',');
  const res = await p.rv.RunView<{ ID: string; Code: string }>(
    { EntityName: JET_ENTITY, ExtraFilter: `Code IN (${inList})`, Fields: ['ID', 'Code'], ResultType: 'simple', BypassCache: true, IgnoreMaxRows: true },
    contextUser,
  );
  const rows = res.Results ?? [];
  const found = new Set(rows.map(r => r.Code));
  const missing = codes.filter(c => !found.has(c));
  if (missing.length > 0) throw new Error(`The batch was not built: these journal entry types do not exist: ${missing.join(', ')}. Check the entry types in the batch criteria.`);
  return rows.map(r => r.ID);
}

/**
 * A GUID literal, validated rather than escaped: these ids reach us from a UI filter, and this
 * string is concatenated into a SQL predicate. Anything that is not a plain UUID is rejected
 * outright — there is no legitimate value that needs escaping here, so refusing beats quoting.
 * (The validator itself is the shared SqlGuards helper — one implementation package-wide.)
 */
function sqlGuid(id: string): string {
  return sqlGuidLiteral(id, 'buildJournalEntryBatch: invalid id in criteria');
}

/** A quoted T-SQL string literal (single quotes doubled) for code values. */
function sqlText(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}


// ─── Explicit-ID + view builds (the workspace's include/exclude + B1.2) ──────

/** Thrown when a view/selection contains entries that are not batchable (loud, names offenders). */
export class JournalEntryBatchFromViewError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'JournalEntryBatchFromViewError';
  }
}

/**
 * Build from EXACTLY these JE ids — the include/exclude build behind the workspace preview. The
 * ids are re-verified as still-Pending inside this call (the world can change between preview and
 * click — a stale selection is a loud "refresh and rebuild", never silently-written stale data),
 * then grouped by their header CompanyID and built ONE single-company batch per company (D7).
 */
export async function buildJournalEntryBatchFromExplicitIds(
  jeIds: string[],
  targetSystem: JournalEntryBatchTargetSystem,
  batchedByUserId: string,
  contextUser: UserInfo,
  provider: IMetadataProvider,
  gate: JournalEntryBatchApprovalGate = AutoApproveGate,
  postingDate: DateBound | null = null,
): Promise<BuildJournalEntryBatchResult[]> {
  if (jeIds.length === 0) throw new EmptyJournalEntryBatchError('Nothing to batch: no journal entries were selected.');
  const p = resolveProviders(provider);
  const rows: Array<{ ID: string; Status: string; CompanyID: string; EffectiveDate: string; EntryNumber: string; ApprovalLevel: string | null; ApprovedAt: string | null }> = [];
  for (const chunk of chunkArray(jeIds)) {
    const inList = chunk.map(sqlGuid).join(',');
    const res = await p.rv.RunView<{ ID: string; Status: string; CompanyID: string; EffectiveDate: string; EntryNumber: string; ApprovalLevel: string | null; ApprovedAt: string | null }>(
      {
        EntityName: JE_ENTITY,
        ExtraFilter: `ID IN (${inList})`,
        Fields: ['ID', 'Status', 'CompanyID', 'EffectiveDate', 'EntryNumber', 'ApprovalLevel', 'ApprovedAt'],
        ResultType: 'simple',
        BypassCache: true,
        IgnoreMaxRows: true,
      },
      contextUser,
    );
    if (!res.Success) throw new Error(`The batch was not built: could not check the selected entries: ${res.ErrorMessage ?? 'unknown error'}`);
    rows.push(...(res.Results ?? []));
  }
  const byId = new Map(rows.map(r => [r.ID.toLowerCase(), r]));
  const stale = jeIds.filter(id => byId.get(id.toLowerCase())?.Status !== 'Pending');
  if (stale.length > 0) {
    throw new JournalEntryBatchFromViewError(
      `The batch was not built: ${stale.length} selected entr${stale.length === 1 ? 'y is' : 'ies are'} no longer Pending ` +
      `(batched or posted since the preview): ${stale.join(', ')}. Refresh the preview and rebuild.`,
    );
  }
  await assertOnOrAfterPostingStart(rows, contextUser, p);
  const awaiting = rows.filter(IsAwaitingManualApproval);
  if (awaiting.length > 0) {
    throw new JournalEntryBatchFromViewError(
      `The batch was not built: ${awaiting.length} selected entr${awaiting.length === 1 ? 'y is a manual entry' : 'ies are manual entries'} ` +
      `awaiting approval and cannot be batched until approved: ${awaiting.map(r => r.EntryNumber || r.ID).join(', ')}.`,
    );
  }
  const byCompany = new Map<string, string[]>();
  for (const id of jeIds) {
    const companyId = byId.get(id.toLowerCase())!.CompanyID;
    const list = byCompany.get(companyId) ?? [];
    list.push(id);
    byCompany.set(companyId, list);
  }
  const results: BuildJournalEntryBatchResult[] = [];
  for (const [companyId, ids] of byCompany) {
    const postingDay = await loadPostingDay(postingDate, contextUser, p.md, companyId);
    await assertPostingDayOpen(companyId, postingDay, contextUser, p);
    await assertPostingDayCoversMembers(ids, postingDay, contextUser, p);
    const bySystem = await groupCompanyEntriesByExternalSystem(ids, targetSystem, contextUser, p);
    for (const [resolvedSystem, systemIds] of bySystem) {
      results.push(await buildJournalEntryBatchCore(companyId, systemIds, resolvedSystem, batchedByUserId, contextUser, provider, gate, postingDate));
    }
  }
  return results;
}

/**
 * Refuse a selection holding an entry dated before its company's PostingStartDate. The preview never
 * offers one, so reaching here means a stale or hand-built selection: loud, naming the offenders.
 */
async function assertOnOrAfterPostingStart(
  rows: Array<{ ID: string; CompanyID: string; EffectiveDate: string }>,
  contextUser: UserInfo,
  p: Providers,
): Promise<void> {
  const { before } = partitionByPostingStart(rows, await loadPostingStartDates(contextUser, p));
  if (before.length === 0) return;
  throw new JournalEntryBatchFromViewError(
    `The batch was not built: ${before.length} selected entr${before.length === 1 ? 'y is' : 'ies are'} dated before ` +
    `${before.length === 1 ? 'its' : 'their'} company's posting start date and cannot be batched: ${before.map(r => r.ID).join(', ')}.`,
  );
}

/**
 * Batch-from-VIEW (SNAPSHOT model): resolve an MJ User View of Journal Entries to a concrete
 * JE-ID snapshot, classify each (Pending → batchable; GLPosted/Batched → excluded by the
 * default-on filters, else a LOUD reject naming offenders — never a silent drop), narrow to the
 * date window, then build per company via the explicit path. The snapshot is fixed at build time.
 */
export interface BuildJournalEntryBatchFromViewOptions extends BuildJournalEntryBatchOptions {
  /** Default TRUE — a GLPosted entry in the view is excluded (overlap-safe). When false, a loud reject. */
  excludePosted?: boolean;
  /** Default TRUE — an already-Batched/locked entry in the view is excluded. When false, a loud reject. */
  excludeLocked?: boolean;
}

export async function buildJournalEntryBatchFromView(
  viewId: string,
  targetSystem: JournalEntryBatchTargetSystem,
  batchedByUserId: string,
  contextUser: UserInfo,
  provider: IMetadataProvider,
  gate: JournalEntryBatchApprovalGate = AutoApproveGate,
  options: BuildJournalEntryBatchFromViewOptions = {},
): Promise<BuildJournalEntryBatchResult[]> {
  const p = resolveProviders(provider);
  const viewRes = await p.rv.RunView<{ ID: string; Status: string; CompanyID: string; EffectiveDate: string; ApprovalLevel: string | null; ApprovedAt: string | null }>(
    { ViewID: viewId, Fields: ['ID', 'Status', 'CompanyID', 'EffectiveDate', 'ApprovalLevel', 'ApprovedAt'], ResultType: 'simple', BypassCache: true, IgnoreMaxRows: true },
    contextUser,
  );
  if (!viewRes.Success) throw new JournalEntryBatchFromViewError(`The batch was not built: could not run view ${viewId}: ${viewRes.ErrorMessage ?? 'unknown error'}`);
  const { pending, rejected, excluded } = classifyViewEntries(viewRes.Results ?? [], options);
  if (rejected.length > 0) {
    throw new JournalEntryBatchFromViewError(
      `The batch was not built: ${rejected.length} entr${rejected.length === 1 ? 'y' : 'ies'} in the view cannot be batched because ${rejected.length === 1 ? 'it is' : 'they are'} not Pending: ${rejected.join(', ')}. ` +
      `Change the view to leave them out, or turn on the options that skip posted and batched entries.`,
    );
  }
  if (excluded.length > 0) {
    console.warn(`buildJournalEntryBatchFromView: excluded ${excluded.length} non-Pending entr${excluded.length === 1 ? 'y' : 'ies'} (overlap-safe): ${excluded.join(', ')}`);
  }
  const batchable = dropAwaitingApproval(await dropBeforePostingStart(pending, viewRes.Results ?? [], contextUser, p), viewRes.Results ?? []);
  if (batchable.length === 0) throw new EmptyJournalEntryBatchError('Nothing to batch: the view holds no Pending entries that can be batched.');
  let inWindow = batchable;
  if (options.cutoff || options.startDate) {
    const candidateClause = await pendingCandidateFilter(options, contextUser, p);
    const windowed: string[] = [];
    for (const chunk of chunkArray(batchable)) {
      const winRes = await p.rv.RunView<{ ID: string }>(
        { EntityName: JE_ENTITY, ExtraFilter: `ID IN (${chunk.map(sqlGuid).join(',')}) AND ${candidateClause}`, Fields: ['ID'], ResultType: 'simple', BypassCache: true, IgnoreMaxRows: true },
        contextUser,
      );
      windowed.push(...(winRes.Results ?? []).map(r => r.ID));
    }
    inWindow = windowed;
    if (inWindow.length === 0) throw new EmptyJournalEntryBatchError('Nothing to batch: none of the view\'s entries fall inside the chosen dates.');
  }
  return buildJournalEntryBatchFromExplicitIds(inWindow, targetSystem, batchedByUserId, contextUser, provider, gate, options.postingDate ?? null);
}

/**
 * A view's Pending ids less those dated before their company's PostingStartDate. Dropped with a
 * warning, as non-Pending view entries are: a view spanning a company's cutover is ordinary.
 */
async function dropBeforePostingStart(
  pendingIds: string[],
  viewRows: Array<{ ID: string; CompanyID: string; EffectiveDate: string }>,
  contextUser: UserInfo,
  p: Providers,
): Promise<string[]> {
  const pendingSet = new Set(pendingIds);
  const rows = viewRows.filter(r => pendingSet.has(r.ID));
  const { onOrAfter, before } = partitionByPostingStart(rows, await loadPostingStartDates(contextUser, p));
  if (before.length > 0) {
    console.warn(`buildJournalEntryBatchFromView: excluded ${before.length} entr${before.length === 1 ? 'y' : 'ies'} dated before the company's posting start date: ${before.map(r => r.ID).join(', ')}`);
  }
  return onOrAfter.map(r => r.ID);
}

/**
 * A view's batchable ids less the manual entries awaiting approval (golive #353). Dropped with a
 * warning, like the entries before a posting start date: a view is a snapshot of whatever it
 * matches, and an unapproved entry in it is ordinary, not an operator error.
 */
function dropAwaitingApproval(ids: string[], viewRows: Array<{ ID: string; ApprovalLevel?: string | null; ApprovedAt?: Date | string | null }>): string[] {
  const awaiting = new Set(viewRows.filter(IsAwaitingManualApproval).map(r => r.ID));
  if (awaiting.size === 0) return ids;
  const dropped = ids.filter(id => awaiting.has(id));
  if (dropped.length > 0) {
    console.warn(`buildJournalEntryBatchFromView: excluded ${dropped.length} manual entr${dropped.length === 1 ? 'y' : 'ies'} awaiting approval: ${dropped.join(', ')}`);
  }
  return ids.filter(id => !awaiting.has(id));
}

/**
 * PURE classification of a view's JE rows: Pending → batchable; GLPosted/Batched → excluded when
 * the (default-on) filter allows overlap, else a loud reject; any other status → always reject.
 * Deterministic + no I/O so it is unit-testable without a live view.
 */
export function classifyViewEntries(
  rows: Array<{ ID: string; Status: string }>,
  options: { excludePosted?: boolean; excludeLocked?: boolean } = {},
): { pending: string[]; rejected: string[]; excluded: string[] } {
  const excludePosted = options.excludePosted ?? true;
  const excludeLocked = options.excludeLocked ?? true;
  const pending: string[] = [];
  const rejected: string[] = [];
  const excluded: string[] = [];
  for (const r of rows) {
    if (r.Status === 'Pending') pending.push(r.ID);
    else if (r.Status === 'GLPosted') (excludePosted ? excluded : rejected).push(`${r.ID} (posted)`);
    else if (r.Status === 'Batched') (excludeLocked ? excluded : rejected).push(`${r.ID} (locked)`);
    else rejected.push(`${r.ID} (${r.Status})`);
  }
  return { pending, rejected, excluded };
}

// ─── candidate/line loading + batch write helpers ────────────────────────────

async function loadPendingJEIds(companyId: string, contextUser: UserInfo, p: Providers, options: BuildJournalEntryBatchOptions = {}): Promise<string[]> {
  const res = await p.rv.RunView<{ ID: string }>(
    {
      EntityName: JE_ENTITY,
      ExtraFilter: `CompanyID=${sqlGuid(companyId)} AND ${await pendingCandidateFilter(options, contextUser, p)}`,
      OrderBy: 'EffectiveDate ASC, EntryNumber ASC', // oldest-first — the order a build takes them in
      Fields: ['ID'],
      ResultType: 'simple',
      BypassCache: true,
      IgnoreMaxRows: true,
    },
    contextUser,
  );
  return (res.Results ?? []).map(r => r.ID);
}

async function groupCompanyEntriesByExternalSystem(
  jeIds: string[],
  defaultSystem: JournalEntryBatchTargetSystem,
  contextUser: UserInfo,
  p: Providers,
): Promise<Map<JournalEntryBatchTargetSystem, string[]>> {
  if (jeIds.length === 0) return new Map([[defaultSystem, []]]);
  const lines: Array<{ ID: string; JournalEntryID: string; GLAccountID: string }> = [];
  for (const chunk of chunkArray(jeIds)) {
    const inList = chunk.map(id => `'${id}'`).join(',');
    const lineRes = await p.rv.RunView<{ ID: string; JournalEntryID: string; GLAccountID: string }>(
      { EntityName: JEL_ENTITY, ExtraFilter: `JournalEntryID IN (${inList})`, Fields: ['ID', 'JournalEntryID', 'GLAccountID'], ResultType: 'simple', BypassCache: true, IgnoreMaxRows: true },
      contextUser,
    );
    lines.push(...(lineRes.Results ?? []));
  }
  if (lines.length === 0 || lines.some(l => !l.JournalEntryID)) {
    return new Map([[defaultSystem, jeIds]]);
  }
  const externalSystemByAccountId = await loadExternalSystemByAccountId(lines.map(l => l.GLAccountID), contextUser, p);
  return partitionEntriesByExternalSystem(jeIds, lines, externalSystemByAccountId, defaultSystem);
}

/** Each GL account's `ExternalSystem`, keyed by lower-cased account ID (#68). */
async function loadExternalSystemByAccountId(accountIds: string[], contextUser: UserInfo, p: Providers): Promise<Map<string, string | null>> {
  const externalSystemByAccountId = new Map<string, string | null>();
  const glIds = [...new Set(accountIds.filter(Boolean))];
  for (const chunk of chunkArray(glIds)) {
    const glRes = await p.rv.RunView<{ ID: string; ExternalSystem: string | null }>(
      { EntityName: GL_ENTITY, ExtraFilter: `ID IN (${chunk.map(id => `'${id}'`).join(',')})`, Fields: ['ID', 'ExternalSystem'], ResultType: 'simple', BypassCache: true, IgnoreMaxRows: true },
      contextUser,
    );
    for (const acc of glRes.Results ?? []) {
      externalSystemByAccountId.set(acc.ID.toLowerCase(), acc.ExternalSystem ?? null);
    }
  }
  return externalSystemByAccountId;
}

async function loadNettableLines(companyId: string, jeIds: string[], contextUser: UserInfo, p: Providers): Promise<NettableLine[]> {
  const lines: Array<{ ID: string; JournalEntryID?: string; GLAccountID: string; DebitAmount: number | null; CreditAmount: number | null }> = [];
  for (const chunk of chunkArray(jeIds)) {
    const inList = chunk.map(id => `'${id}'`).join(',');
    const lineRes = await p.rv.RunView<{ ID: string; JournalEntryID?: string; GLAccountID: string; DebitAmount: number | null; CreditAmount: number | null }>(
      { EntityName: JEL_ENTITY, ExtraFilter: `JournalEntryID IN (${inList})`, Fields: ['ID', 'JournalEntryID', 'GLAccountID', 'DebitAmount', 'CreditAmount'], ResultType: 'simple', BypassCache: true, IgnoreMaxRows: true },
      contextUser,
    );
    lines.push(...(lineRes.Results ?? []));
  }
  if (lines.length > 0 && lines.every(l => !!l.JournalEntryID)) {
    // Refuses an entry whose lines mix external systems (#68); the grouping itself is not needed here.
    const externalSystemByAccountId = await loadExternalSystemByAccountId(lines.map(l => l.GLAccountID), contextUser, p);
    if (externalSystemByAccountId.size > 0) {
      partitionEntriesByExternalSystem(
        jeIds,
        lines as Array<{ JournalEntryID: string; GLAccountID: string }>,
        externalSystemByAccountId,
        'BusinessCentral',
      );
    }
  }
  const dimsByLine = await loadDimensionsByLine(lines.map(l => l.ID), contextUser, p);
  // The line's company IS the parent JE's header company (single-company JE, D3; trigger 50019
  // guarantees every line's GLAccount belongs to it) — and every gathered JE belongs to companyId.
  return lines.map(l => ({ companyId, glAccountId: l.GLAccountID, debit: l.DebitAmount ?? 0, credit: l.CreditAmount ?? 0, dims: dimsByLine.get(l.ID) ?? [] }));
}

async function loadDimensionsByLine(lineIds: string[], contextUser: UserInfo, p: Providers): Promise<Map<string, DimRef[]>> {
  const byLine = new Map<string, DimRef[]>();
  if (lineIds.length === 0) return byLine;
  for (const chunk of chunkArray(lineIds)) {
    const inList = chunk.map(id => `'${id}'`).join(',');
    const res = await p.rv.RunView<{ JournalEntryLineID: string; DimensionID: string; DimensionValueID: string }>(
      { EntityName: JELD_ENTITY, ExtraFilter: `JournalEntryLineID IN (${inList})`, Fields: ['JournalEntryLineID', 'DimensionID', 'DimensionValueID'], ResultType: 'simple', BypassCache: true, IgnoreMaxRows: true },
      contextUser,
    );
    for (const d of res.Results ?? []) {
      const arr = byLine.get(d.JournalEntryLineID) ?? [];
      arr.push({ DimensionID: d.DimensionID, DimensionValueID: d.DimensionValueID });
      byLine.set(d.JournalEntryLineID, arr);
    }
  }
  return byLine;
}

async function createBatchHeader(
  companyId: string, targetSystem: JournalEntryBatchTargetSystem, batchedByUserId: string, jeCount: number, postingDay: CalendarDay,
  contextUser: UserInfo, p: Providers,
): Promise<mjBizAppsAccountingJournalEntryBatchEntity> {
  const batch = await p.md.GetEntityObject<JournalEntryBatchEntityServer>(BATCH_ENTITY, contextUser);
  batch.NewRecord();
  // The one sanctioned create. Everything else that saves a new batch — Explorer's generic New
  // form included — is refused by the entity's create guard (#193).
  batch.MarkBuiltByBatchingProcess();
  batch.CompanyID = companyId;
  batch.PostingDate = FromCalendarDay(postingDay);
  batch.TargetSystem = targetSystem;
  batch.BatchedAt = new Date();
  batch.BatchedByUserID = batchedByUserId;
  batch.Status = 'Pending';
  batch.TotalEntries = jeCount;
  batch.TotalDebits = 0;
  batch.TotalCredits = 0;
  if (!(await batch.Save())) throw new Error(`The batch was not built: saving the batch failed: ${batch.LatestResult?.CompleteMessage ?? 'unknown error'}`);
  return batch;
}

/**
 * Write the netted summary as a JournalEntryBatchSummary JournalEntry: header + one JournalEntryLine per net
 * group with its dimension tags — assembled in memory and persisted in ONE transactional Save()
 * via the encapsulated JournalEntryEntityServer — then flip it to Batched (JournalEntryBatchID is already
 * set, so the flip is the sanctioned preliminary lock; balanced-on-lock 50001 verifies footing).
 */
async function writeSummaryJournalEntry(
  batch: mjBizAppsAccountingJournalEntryBatchEntity, groups: NetGroup[], contextUser: UserInfo, p: Providers,
): Promise<JournalEntryEntityServer> {
  const summary = await p.md.GetEntityObject<JournalEntryEntityServer>(JE_ENTITY, contextUser);
  summary.NewRecord();
  summary.CompanyID = batch.CompanyID;
  summary.EffectiveDate = batch.PostingDate;
  summary.EntryTypeID = (await GetJournalEntryBatchSummaryEntryType(contextUser, p.md)).ID;
  summary.Status = 'Pending';
  summary.JournalEntryBatchID = batch.ID;
  summary.Description = `Netted summary for batch ${batch.JournalEntryBatchNumber}`;

  for (const g of groups) {
    const line = await summary.CreateLine(contextUser);
    line.GLAccountID = g.glAccountId;
    if (g.side === 'Debit') line.DebitAmount = g.net;
    else line.CreditAmount = -g.net;
    line.Description = `Netted from ${g.sourceLineCount} source line(s)`;
    for (const d of g.dims) {
      const dim = await line.CreateDimension(contextUser);
      dim.DimensionID = d.DimensionID;
      dim.DimensionValueID = d.DimensionValueID;
    }
  }
  if (!(await summary.Save())) {
    throw new Error(`The batch was not built: saving its summary journal entry failed: ${summary.LatestResult?.CompleteMessage ?? 'unknown error'}`);
  }

  // Preliminary lock: Pending→Batched with JournalEntryBatchID set (reversible while the batch stays Pending).
  summary.Status = 'Batched';
  if (!(await summary.Save())) {
    throw new Error(`The batch was not built: its summary journal entry could not be locked, most likely because its debits and credits do not balance: ${summary.LatestResult?.CompleteMessage ?? 'unknown error'}`);
  }
  return summary;
}

function summaryTotals(groups: NetGroup[]): { totalDebits: number; totalCredits: number } {
  let totalDebits = 0, totalCredits = 0;
  for (const g of groups) {
    if (g.side === 'Debit') totalDebits += g.net;
    else totalCredits += -g.net;
  }
  return { totalDebits: Math.round(totalDebits * 100) / 100, totalCredits: Math.round(totalCredits * 100) / 100 };
}

/** Point the batch at its summary JE + record the balanced control totals (trigger 50023 verifies coherence). */
async function setSummaryPointerAndTotals(
  batch: mjBizAppsAccountingJournalEntryBatchEntity, summaryJournalEntryId: string | null,
  totalDebits: number, totalCredits: number, jeCount: number,
): Promise<void> {
  batch.SummaryJournalEntryID = summaryJournalEntryId;
  batch.TotalDebits = totalDebits;
  batch.TotalCredits = totalCredits;
  batch.TotalEntries = jeCount;
  if (!(await batch.Save())) throw new Error(`The batch was not built: saving its totals and summary entry link failed: ${batch.LatestResult?.CompleteMessage ?? 'unknown error'}`);
}

/**
 * Resolve a local GL account to the identifier the ERP receives — the ACCOUNT NUMBER wire format
 * ("the ERP knows nothing of our IDs"). Precedence: the inline GLAccount.ExternalAccountID (when
 * its ExternalSystem matches or is unset) → the account's own Code (the account number — the
 * default; per-company charts mirror the ERP's numbers). `requireExternalAccountID` drops the Code
 * fallback and throws instead, for an ERP that knows accounts only by its own id (QuickBooks Online).
 * ⚠ OPEN: whether dispatch snapshots this resolution or re-resolves at post time
 * (the retired batch-line-item snapshot column has no successor yet).
 */
export async function resolveExternalAccount(
  glAccountId: string, targetSystem: JournalEntryBatchTargetSystem, contextUser: UserInfo, provider: IMetadataProvider,
  requireExternalAccountID = false,
): Promise<string> {
  return (await resolveERPAccount(glAccountId, targetSystem, contextUser, provider, requireExternalAccountID)).accountNumber;
}

/** A GL account as the ERP receives it. */
export interface ERPAccountRef {
  /** The ERP's G/L account number (see `resolveExternalAccount`). */
  accountNumber: string;
  /**
   * The Business Central bank account the G/L account sits behind, when finance has set one: the
   * line then posts to that bank account, and BC posts its G/L entry to `accountNumber` through the
   * bank's posting group. Undefined for every other ERP.
   */
  bankAccountNumber?: string;
}

/** `resolveExternalAccount`, plus the Business Central bank account the line posts to, if any. */
export async function resolveERPAccount(
  glAccountId: string, targetSystem: JournalEntryBatchTargetSystem, contextUser: UserInfo, provider: IMetadataProvider,
  requireExternalAccountID = false,
): Promise<ERPAccountRef> {
  const p = resolveProviders(provider);
  const glRes = await p.rv.RunView<GLAccountWireFields>(
    {
      EntityName: GL_ENTITY, ExtraFilter: `ID=${sqlGuidLiteral(glAccountId, 'resolveERPAccount: GL account id')}`,
      Fields: ['Code', 'ExternalSystem', 'ExternalAccountID', 'ExternalBankAccountNumber'], ResultType: 'simple', BypassCache: true,
    },
    contextUser,
  );
  const gl = glRes.Results?.[0];
  if (!gl) throw new Error(`GL account ${glAccountId} was not found, so its ERP account number cannot be looked up.`);
  const accountNumber = externalAccountNumber(gl, targetSystem, requireExternalAccountID);
  const bankAccountNumber = targetSystem === 'BusinessCentral' ? gl.ExternalBankAccountNumber?.trim() || undefined : undefined;
  return bankAccountNumber ? { accountNumber, bankAccountNumber } : { accountNumber };
}

interface GLAccountWireFields {
  Code: string;
  ExternalSystem: string | null;
  ExternalAccountID: string | null;
  ExternalBankAccountNumber?: string | null;
}

function externalAccountNumber(gl: GLAccountWireFields, targetSystem: JournalEntryBatchTargetSystem, requireExternalAccountID: boolean): string {
  if (gl.ExternalAccountID && (!gl.ExternalSystem || gl.ExternalSystem === targetSystem)) {
    // BC takes the account number; an id there (the usual mistake: BC's GUID) would fail in BC (bc-aidp-next-golive#282).
    const bcError = targetSystem === 'BusinessCentral' ? BusinessCentralAccountNumberError(gl.Code, gl.ExternalAccountID) : null;
    if (bcError) throw new Error(bcError);
    return gl.ExternalAccountID;
  }
  // An ERP that knows accounts only by its own id would read the Code as an id, and could match another account.
  if (requireExternalAccountID) {
    throw new Error(
      `GL account ${gl.Code} has no ${targetSystem} account ID. Before posting, set its External Account ID to the ${targetSystem} account's ID on the GL account's record, ` +
      `with External System blank or ${targetSystem}; an ID recorded for another system is not used.`,
    );
  }
  return gl.Code; // the account number IS the wire identity
}

/**
 * A dimension tag in ERP wire format: the dimension's code and the chosen value's code
 * ("the ERP knows nothing of our IDs" — the same rule `resolveExternalAccount` follows).
 */
export interface ExternalDimensionRef {
  code: string;
  valueCode: string;
}

/**
 * Resolve the dimension tags on a set of journal entry lines into ERP wire codes, keyed by
 * JournalEntryLineID. Lines with no tags are simply absent from the map.
 *
 * Unlike GLAccount — which carries ExternalSystem/ExternalAccountID and so can hold a per-ERP
 * override — Dimension and DimensionValue have only Code. The pull sync writes the ERP's own code
 * into that column, so Code IS the wire identity and there is nothing to override. A tag whose
 * Dimension or DimensionValue has no code is an error rather than a silent omission: dropping it
 * would post an untagged line, which is exactly the failure this resolution exists to prevent.
 */
export async function resolveExternalDimensions(
  lineIds: string[], contextUser: UserInfo, provider: IMetadataProvider,
): Promise<Map<string, ExternalDimensionRef[]>> {
  const p = resolveProviders(provider);
  const tagsByLine = await loadDimensionsByLine(lineIds, contextUser, p);
  const tags = [...tagsByLine.values()].flat();
  const [dimensionCodes, valueCodes] = await Promise.all([
    loadCodesById(DIM_ENTITY, unique(tags.map(t => t.DimensionID)), contextUser, p),
    loadCodesById(DIMVAL_ENTITY, unique(tags.map(t => t.DimensionValueID)), contextUser, p),
  ]);

  const byLine = new Map<string, ExternalDimensionRef[]>();
  for (const [lineId, lineTags] of tagsByLine) {
    byLine.set(lineId, lineTags.map(t => toExternalDimensionRef(t, dimensionCodes, valueCodes)));
  }
  return byLine;
}

function toExternalDimensionRef(
  tag: DimRef, dimensionCodes: Map<string, string>, valueCodes: Map<string, string>,
): ExternalDimensionRef {
  const code = dimensionCodes.get(tag.DimensionID);
  const valueCode = valueCodes.get(tag.DimensionValueID);
  if (!code) throw new Error(`Dimension ${tag.DimensionID} has no code, so it cannot be sent to the ERP. Give the dimension a code.`);
  if (!valueCode) throw new Error(`Dimension value ${tag.DimensionValueID} has no code, so it cannot be sent to the ERP. Give the dimension value a code.`);
  return { code, valueCode };
}

/** Code lookup for a Code-bearing master-data entity, by ID. */
async function loadCodesById(
  entityName: string, ids: string[], contextUser: UserInfo, p: Providers,
): Promise<Map<string, string>> {
  const byId = new Map<string, string>();
  if (ids.length === 0) return byId;
  for (const chunk of chunkArray(ids)) {
    const inList = chunk.map(id => sqlGuidLiteral(id, `resolveExternalDimensions: invalid id for ${entityName}`)).join(',');
    const res = await p.rv.RunView<{ ID: string; Code: string }>(
      { EntityName: entityName, ExtraFilter: `ID IN (${inList})`, Fields: ['ID', 'Code'], ResultType: 'simple', BypassCache: true, IgnoreMaxRows: true },
      contextUser,
    );
    for (const row of res.Results ?? []) {
      if (row.Code) byId.set(row.ID, row.Code);
    }
  }
  return byId;
}

function unique(ids: string[]): string[] {
  return [...new Set(ids)];
}

/** Lock the member JEs: Status → Batched with JournalEntryBatchID (CK_JournalEntry_BatchedHasJournalEntryBatch + the immutability triggers). */
async function lockJournalEntries(jeIds: string[], batchId: string, contextUser: UserInfo, p: Providers): Promise<void> {
  const preloaded = new Map<string, mjBizAppsAccountingJournalEntryEntity>();
  for (const chunk of chunkArray(jeIds)) {
    const res = await p.rv.RunView<mjBizAppsAccountingJournalEntryEntity>(
      {
        EntityName: JE_ENTITY,
        ExtraFilter: `ID IN (${chunk.map(sqlGuid).join(',')})`,
        ResultType: 'entity_object',
        BypassCache: true,
        IgnoreMaxRows: true,
      },
      contextUser,
    );
    if (res.Success && res.Results) {
      for (const item of res.Results) {
        if ('Save' in item && typeof item.Save === 'function') {
          preloaded.set(item.ID.toLowerCase(), item);
        }
      }
    }
  }

  for (const jeId of jeIds) {
    let je = preloaded.get(jeId.toLowerCase());
    if (!je) {
      const fallback = await p.md.GetEntityObject<mjBizAppsAccountingJournalEntryEntity & { LoadHeader?: (id: string) => Promise<boolean> }>(JE_ENTITY, contextUser);
      if (typeof fallback.LoadHeader === 'function') await fallback.LoadHeader(jeId);
      else await fallback.Load(jeId);
      je = fallback;
    }
    je.JournalEntryBatchID = batchId;
    je.Status = 'Batched';
    if (!(await je.Save())) throw new Error(`The batch was not built: journal entry ${jeId} could not be locked into it: ${je.LatestResult?.CompleteMessage ?? 'unknown error'}`);
  }
}

// ─── cancelJournalEntryBatch / regenerateJournalEntryBatch — reverse a batch's lock ──

/**
 * Who may cancel a batch, and where a cancel past approval is recorded (#183). Implemented by
 * TasksAppApprovalGate: a Pending batch only once its approval Task records a rejection (#233); past
 * approval, the company's CFO or the batch's recorded approver, with the cancel written to the
 * approval Task. JournalEntryBatchEntityServer.Cancel resolves it through {@link JournalEntryBatchDispatchServices}.
 */
export interface JournalEntryBatchCancelGate {
  /** Whether the batch's approval Task carries a terminal rejection; a rejected Pending batch is cancelled on it. */
  isRejected(batchId: string, contextUser: UserInfo): Promise<boolean>;
  /** Throw unless the user may cancel a Pending batch nobody rejected: the company's CFO or the batch's builder (golive #302). */
  assertMayCancelPending(batchId: string, contextUser: UserInfo): Promise<void>;
  assertMayCancelApproved(batchId: string, contextUser: UserInfo): Promise<void>;
  /**
   * Throw unless the user may archive the batch (#448, golive #325): before approval the company's CFO
   * or a holder of the batch-operator Authorization; past approval the CFO or the batch's approver, as
   * for a cancel.
   */
  assertMayArchive(batchId: string, contextUser: UserInfo): Promise<void>;
  recordCancellation(batchId: string, cancellation: RecordedCancellation, contextUser: UserInfo): Promise<void>;
  /** Record an archive on the approval Task, closing it when the batch was never approved (golive #325). */
  recordArchive(batchId: string, archive: RecordedArchive, contextUser: UserInfo): Promise<void>;
}

/** What an archive records on the approval Task (golive #325). */
export interface RecordedArchive {
  reason: string;
  /** The status the batch was archived FROM, passed in for the same reason as {@link RecordedCancellation.fromStatus}. */
  fromStatus: string;
}

/** What a cancel records on the approval Task. */
export interface RecordedCancellation {
  reason: string;
  /**
   * The status the batch was cancelled FROM. Passed in, not re-read: the recording runs inside the
   * cancel's transaction, after the batch was saved Cancelled, so a reload would say Cancelled.
   * From Pending the approval Task is closed as well as commented on.
   */
  fromStatus: string;
  /** For a Failed batch, how "not posted in the ERP" was established (#207). */
  erpCheck?: string;
}

/** How a Failed cancel's ERP check came out, when it lets the cancel go ahead. */
export interface FailedCancelErpCheck {
  basis: ERPNotPostedBasis;
  /** For the approval Task comment. */
  description: string;
  /**
   * The same lookup again, for the second check JournalEntryBatchEntityServer.Cancel runs after its
   * writes and before they commit (#215). It reuses the summary lines the first lookup read, because
   * by then the cancel has deleted them. A lookup that throws answers `Error`.
   */
  recheck: () => Promise<ErpJournalLookupResult>;
  /**
   * What the first lookup answered. A second `Mismatch` refuses the cancel only when it is new: one
   * the first lookup already reported is what the operator confirmed past.
   */
  firstStatus: Exclude<ErpJournalLookupResult['status'], 'Found'>;
}

/** {@link cancelJournalEntryBatch}'s options: the entity's. */
export type CancelJournalEntryBatchOptions = JournalEntryBatchCancelOptions;

/**
 * Cancel a Pending, Approved or Failed batch: load it and call
 * {@link JournalEntryBatchEntityServer.Cancel}, which marks it Cancelled, returns its member journal
 * entries to the candidate pool and deletes its JournalEntryBatchSummary JE.
 *
 * The rules are the entity's, so they hold however the batch is reached (#214): a Pending cancel
 * needs either the rejection recorded on the approval Task first (RecordJournalEntryBatchDecision
 * records it, then cancels) or `options.reason` from the company's CFO or the batch's builder, which
 * closes the approval Task (golive #302); from Approved or Failed (#183) the gate must allow the caller,
 * `options.reason` is required and the cancel is recorded on the approval Task in the same
 * transaction; from Failed the ERP is checked first (#207), see {@link checkFailedBatchBeforeCancel},
 * and again before the cancel commits (#215): a posting found then means the cancel does not stand,
 * see {@link JournalEntryBatchPostedDuringCancelError} and {@link JournalEntryBatchMismatchDuringCancelError}. The gate and the ERP lookup come from {@link JournalEntryBatchDispatchServices}, never from the
 * caller (#233).
 */
export async function cancelJournalEntryBatch(
  batchId: string, contextUser: UserInfo, provider: IMetadataProvider, options: CancelJournalEntryBatchOptions = {},
): Promise<mjBizAppsAccountingJournalEntryBatchEntity> {
  const p = resolveProviders(provider);
  const batch = await p.md.GetEntityObject<JournalEntryBatchEntityServer>(BATCH_ENTITY, contextUser);
  if (!(await batch.Load(batchId))) throw new Error(`The batch was not cancelled: batch ${batchId} was not found.`);
  await batch.Cancel(contextUser, options);
  return batch;
}

/**
 * The ERP check a Failed cancel runs before anything is written (#207), called by
 * JournalEntryBatchEntityServer.Cancel once the cancel is authorized. A Failed batch may already have
 * posted, and a cancel releases its entries to be batched again under a NEW number that no later
 * lookup can connect to this journal. Returns how "not posted" was established, for the attestation
 * columns and the approval Task; throws when the cancel must not go ahead:
 *   · a matching posting → the batch DID post. Refused, with no override: cancelling would post its
 *                          entries a second time. A retry records it Posted without sending again.
 *   · nothing posted     → proceed; the lookup is the check.
 *   · a posting that differs, a failed lookup, or no lookup → refused with
 *                          {@link ErpPostingUnconfirmedError} unless the operator confirmed.
 *
 * "Nothing posted" means nothing has posted YET (#215). A post the ERP received before the failure
 * was recorded can still be running, and land after this lookup answers. So the cancel looks again
 * once it has written everything and before it commits, through `recheck`; see
 * JournalEntryBatchEntityServer.Cancel.
 */
export async function checkFailedBatchBeforeCancel(
  batch: mjBizAppsAccountingJournalEntryBatchEntity, contextUser: UserInfo, provider: IMetadataProvider, lookup: ErpJournalLookup, confirmed: boolean,
): Promise<FailedCancelErpCheck> {
  const doc = batch.JournalEntryBatchNumber ?? batch.ID;
  const summaryLines = await loadSummaryLines(batch, contextUser, resolveProviders(provider));
  const recheck = () => lookupOrError(lookup, batch, summaryLines, contextUser, 'cancelJournalEntryBatch');
  const found = await recheck();
  if (found.status === 'Found') {
    throw new Error(
      `The batch was not cancelled: the ERP already holds document ${doc} (${found.externalJournalEntryBatchRef}) and it matches this batch, so the batch posted. ` +
      'Cancelling would release its entries to post again under a new number. Retry it from Dispatch status instead: the retry records it Posted without sending it again.',
    );
  }
  const firstStatus = found.status;
  if (found.status === 'NotFound') return { basis: 'ERPLookup', description: `The ERP lookup found nothing posted under document ${doc}.`, recheck, firstStatus };
  if (found.status === 'Foreign') {
    return { basis: 'ERPLookup', description: `The ERP lookup found only another batch's journal under document ${doc}: ${found.detail}`, recheck, firstStatus };
  }
  const refusal = cancelRefusal(found, doc);
  if (!confirmed) throw new ErpPostingUnconfirmedError(refusal.kind, refusal.reason, 'cancelJournalEntryBatch');
  return { basis: 'UserAttested', description: `The canceller confirmed document ${doc} had not posted; the ERP lookup could not settle it (${refusal.kind}).`, recheck, firstStatus };
}

/**
 * A Failed cancel refused because the ERP came to hold a posting under the batch's number, one that
 * does not match the batch, while the cancel ran (#215): the first lookup did not report it, the
 * second, run before the cancel committed, did. The cancel was rolled back, so the batch stays Failed
 * and its entries were not released. It is not recorded Posted, because the posting does not match.
 * `confirmNotAlreadyPostedInERP` does not override it: the operator confirmed past the first answer,
 * not this one.
 */
export class JournalEntryBatchMismatchDuringCancelError extends Error {
  constructor(
    public readonly JournalEntryBatchID: string,
    public readonly Detail: string,
    doc: string,
  ) {
    super(
      `The batch was not cancelled: the ERP now holds a posting under document ${doc} that does not match this batch: ${Detail} ` +
      'It appeared while the cancel was running, so the cancel was undone: the batch is still Failed and its journal entries were not released. ' +
      'Investigate that posting in the ERP before cancelling or retrying the batch.',
    );
    this.name = 'JournalEntryBatchMismatchDuringCancelError';
  }
}

/**
 * A Failed cancel undone because the ERP posted the batch while the cancel ran (#215): the first
 * lookup found nothing, and the second, run before the cancel committed, found this batch's posting.
 * The cancel was rolled back, so the entries were never released, and the batch was recorded Posted
 * the way a retry records it. `Status` is what the batch reads now: `Posted`, or `Failed` when
 * recording it Posted did not persist, in which case a retry records it.
 */
export class JournalEntryBatchPostedDuringCancelError extends Error {
  constructor(
    public readonly JournalEntryBatchID: string,
    public readonly Status: string,
    public readonly ExternalJournalEntryBatchRef: string,
    doc: string,
    recordError?: string,
  ) {
    const outcome = Status === 'Posted'
      ? 'The cancel was undone and the batch is recorded Posted; its journal entries posted once and were not released.'
      : `The cancel was undone, so its journal entries were not released, but recording the batch Posted failed: ${recordError ?? 'unknown'} ` +
        `It reads ${Status}. Retry it from Dispatch status: the retry finds the posting and records it Posted without sending it again. Do not cancel it.`;
    super(`The batch was not cancelled: the ERP posted document ${doc} (${ExternalJournalEntryBatchRef}) while the cancel was running. ${outcome}`);
    this.name = 'JournalEntryBatchPostedDuringCancelError';
  }
}

/**
 * Record a Failed batch Posted under the ERP reference a lookup found, with no ERP call: the retry's
 * path for a batch the ERP already holds (`Failed → Sent → Posted`, the send audit stamped and
 * trg_JournalEntryBatch_SendOnce checked, as in {@link sendJournalEntryBatch}). Used by
 * JournalEntryBatchEntityServer.Cancel when its second ERP check finds the posting (#215). Its
 * authority is the cancel's: the batch was approved before it was first sent, and the canceller
 * passed the cancel gate. Throws when the →Sent save is refused; a →Posted save that fails leaves the
 * batch Failed, saying a retry records it.
 */
export async function recordFailedBatchPosted(
  batch: JournalEntryBatchEntityServer, externalJournalEntryBatchRef: string, contextUser: UserInfo, provider: IMetadataProvider,
): Promise<mjBizAppsAccountingJournalEntryBatchEntity> {
  const p = resolveProviders(provider);
  if (batch.Status !== 'Failed') {
    throw new Error(`Batch ${batch.JournalEntryBatchNumber ?? batch.ID} is ${batch.Status}; only a Failed batch can be recorded Posted this way.`);
  }
  batch.Status = 'Sent';
  if (!(await batch.SaveDispatchTransition())) throw await sentSaveFailure(batch, 'Failed', contextUser, p);
  return await markBatchPosted(batch, externalJournalEntryBatchRef, contextUser, p);
}

/** Why an `Unavailable` lookup cannot settle whether the batch posted, as the end of a sentence. */
function unavailableBecause(found: { status: 'Unavailable'; reason?: string }): string {
  return found.reason ? `and the ERP lookup cannot be trusted to find it: ${found.reason}` : 'which offers no lookup to check.';
}

/** Why a Failed cancel needs the operator's word: the lookup ran and could not say "not posted". */
function cancelRefusal(
  found: Exclude<ErpJournalLookupResult, { status: 'Found' } | { status: 'NotFound' } | { status: 'Foreign' }>, doc: string,
): { kind: ErpPostingUnconfirmedKind; reason: string } {
  const confirmHint = `Confirm in the ERP that document ${doc} has not posted, then cancel with that confirmation; otherwise its entries post again in the next batch.`;
  switch (found.status) {
    case 'Unavailable':
      return { kind: 'Unavailable', reason: `batch ${doc} is Failed and may already be in the ERP, ${unavailableBecause(found)} ${confirmHint}` };
    case 'Error':
      return { kind: 'Error', reason: `could not check the ERP for document ${doc} before cancelling: ${found.error} Try again once the ERP answers, or: ${confirmHint}` };
    case 'Mismatch':
      return {
        kind: 'Mismatch',
        reason: `the ERP already holds document ${doc}, and it does not match this batch: ${found.detail} ` +
          'That is most likely this batch, changed by the ERP (tax or VAT entries it added) or by an account mapping change, in which case it has posted and cancelling would post its entries again. ' +
          `Reconcile it in the ERP instead. Only if that posting is not this batch: ${confirmHint}`,
      };
  }
}

/**
 * Regenerate an OPEN (Pending) batch in place: unlock its current JEs + delete its summary JE, then
 * re-gather ALL current candidates for the batch's company (every unbatched Pending JE, incl. ones
 * added since) and rebuild the netted summary on the SAME batch record.
 */
export async function regenerateJournalEntryBatch(
  batchId: string, targetSystem: JournalEntryBatchTargetSystem, contextUser: UserInfo, provider: IMetadataProvider,
): Promise<BuildJournalEntryBatchResult> {
  const p = resolveProviders(provider);
  const batch = await p.md.GetEntityObject<JournalEntryBatchEntityServer>(BATCH_ENTITY, contextUser);
  if (!(await batch.Load(batchId))) throw new Error(`The batch was not rebuilt: batch ${batchId} was not found.`);
  if (batch.Status !== 'Pending') {
    throw new Error(`The batch was not rebuilt: it is ${batch.Status}, and only a Pending batch can be rebuilt.`);
  }
  // The month may have closed since the build; the ERP would refuse the batch under its kept PostingDate.
  const postingDay = ToCalendarDay(batch.PostingDate);
  if (postingDay) await assertPostingDayOpen(batch.CompanyID, postingDay, contextUser, p, 'regenerateJournalEntryBatch');

  // ONE transaction (D10 rev. 2026-07-29): teardown + re-gather + rebuild commit all-or-none.
  // Candidates are gathered AFTER teardown (inside the transaction) so the batch's own returning
  // members are part of the pool. The approval Task from the original build stays with the batch.
  const dbProvider = provider as unknown as DatabaseProviderBase;
  await dbProvider.BeginTransaction();
  try {
    await batch.TearDownSummaryAndUnlock(contextUser);

    // The batch keeps its PostingDate, so the re-gather stops at it — the same bound a build applies.
    const jeIds = await loadPendingJEIds(batch.CompanyID, contextUser, p, { postingDate: batch.PostingDate });
    const groups = NetLines(await loadNettableLines(batch.CompanyID, jeIds, contextUser, p));
    if (groups.length === 0) {
      // Nothing to rebuild — a batch with no summary line is never persisted:
      // keep the teardown (members back to the pool), mark the batch Cancelled, and say so loudly.
      await batch.CancelAfterTeardown();
      await dbProvider.CommitTransaction();
      throw new EmptyJournalEntryBatchError(`Batch ${batch.JournalEntryBatchNumber} was cancelled: company ${batch.CompanyID} has no entries left to batch, and a batch with no lines is not kept.`);
    }

    const { totalDebits, totalCredits } = summaryTotals(groups);
    batch.TargetSystem = targetSystem;
    const summary = await writeSummaryJournalEntry(batch, groups, contextUser, p);
    await setSummaryPointerAndTotals(batch, summary.ID, totalDebits, totalCredits, jeIds.length);
    await lockJournalEntries(jeIds, batch.ID, contextUser, p);

    await dbProvider.CommitTransaction();
    return { batchId: batch.ID, summaryJournalEntryId: summary.ID, summaryLineCount: groups.length, totalDebits, totalCredits, jeCount: jeIds.length, approvalTaskId: batch.ApprovalTaskID ?? null };
  } catch (e) {
    // EmptyJournalEntryBatchError above is thrown AFTER its commit — never roll that back.
    if (!(e instanceof EmptyJournalEntryBatchError)) {
      try { await dbProvider.RollbackTransaction(); } catch { /* rollback best-effort */ }
    }
    throw e;
  }
}

// ─── approveJournalEntryBatch ────────────────────────────────────────────────────────────

/** The human sign-off: Pending → Approved (+audit). Content freezes here (trg_JournalEntryBatch_Immutability). */
export async function approveJournalEntryBatch(
  batchId: string, approvedByUserId: string, contextUser: UserInfo, provider: IMetadataProvider,
): Promise<mjBizAppsAccountingJournalEntryBatchEntity> {
  // The batch records its approver from the context user (#447); a different ID here would be a
  // caller choosing whose approval is recorded.
  if (!UUIDsEqual(approvedByUserId, contextUser.ID)) {
    throw new Error(`approveJournalEntryBatch: the approver is recorded as the context user; approvedByUserId ${approvedByUserId} is not the context user ${contextUser.ID}.`);
  }
  const p = resolveProviders(provider);
  const batch = await p.md.GetEntityObject<JournalEntryBatchEntityServer>(BATCH_ENTITY, contextUser);
  if (!(await batch.Load(batchId))) throw new Error(`The batch was not approved: batch ${batchId} was not found.`);
  if (batch.Status !== 'Pending') throw new Error(`The batch was not approved: it is ${batch.Status}, and only a Pending batch can be approved.`);
  if (!(await batch.Approve(contextUser))) throw new Error(`The batch was not approved: saving the approval failed: ${batch.LatestResult?.CompleteMessage ?? 'unknown error'}`);
  return batch;
}

// ─── sendJournalEntryBatch ─────────────────────────────────────────────────────────────

/**
 * {@link sendJournalEntryBatch}'s options. The approval gate, the ERP poster and the ERP lookup are
 * not options: the engine resolves them through {@link JournalEntryBatchDispatchServices} (#233), so
 * a caller cannot replace the approval check or the ERP it posts to.
 */
export interface SendJournalEntryBatchOptions {
  /** The provider for this call — injected by the caller (required; no global fallback). */
  provider: IMetadataProvider;
  /**
   * The operator has checked the ERP and this batch's number has NOT posted there. Needed only when
   * the pre-flight lookup cannot settle it: the ERP offers no lookup and the batch is a `Failed`
   * retry, the lookup failed, or the ERP holds something under the number that does not match. It
   * never overrides a matching posting, which is recorded as this batch's.
   */
  confirmNotAlreadyPostedInERP?: boolean;
}

/**
 * Why a pre-flight lookup could not settle whether the ERP already holds a batch:
 *   · `Unavailable` — the ERP offers no lookup.
 *   · `Error`       — the lookup ran and could not answer.
 *   · `Mismatch`    — the ERP holds something under the number that differs from the batch. It may be
 *                     this very batch, changed by the ERP (tax or VAT entries it added) or by a mapping
 *                     change since it posted, so an operator must treat it more carefully than the others.
 */
export type ErpPostingUnconfirmedKind = 'Unavailable' | 'Error' | 'Mismatch';

/**
 * A Failed retry or cancel refused because the ERP lookup could not settle whether the ERP already
 * holds the batch. `Kind` and `Reason` say why, for an operator deciding whether to go ahead with
 * `confirmNotAlreadyPostedInERP`. The batch is untouched: still Failed, nothing written.
 */
export class ErpPostingUnconfirmedError extends Error {
  constructor(
    public readonly Kind: ErpPostingUnconfirmedKind,
    public readonly Reason: string,
    operation: 'sendJournalEntryBatch' | 'cancelJournalEntryBatch' = 'sendJournalEntryBatch',
  ) {
    super(`${operation === 'cancelJournalEntryBatch' ? 'The batch was not cancelled' : 'The batch was not sent'}: ${Reason}`);
    this.name = 'ErpPostingUnconfirmedError';
  }
}

/**
 * The text every trg_JournalEntryBatch_SendOnce (50030) message starts with. Keep in sync with
 * migrations/V202610021200__v0.20.x__BatchSendOnce_SendAudit.sql.
 */
const SEND_REFUSED_MARKER = 'JournalEntryBatch send refused';

/**
 * A send refused by trg_JournalEntryBatch_SendOnce (#184): another dispatch sent this batch after
 * this one loaded it. The ERP was not called. The batch belongs to that other dispatch, so a caller
 * must not record a failure against it — `Status` is what the batch reads now.
 */
export class JournalEntryBatchSendRefusedError extends Error {
  constructor(public readonly JournalEntryBatchID: string, public readonly Status: string, detail: string) {
    super(`The batch was not sent: another send of batch ${JournalEntryBatchID} got there first (it is now ${Status}), so this one stopped before calling the ERP. ${detail}`);
    this.name = 'JournalEntryBatchSendRefusedError';
  }
}

/**
 * The statuses a send may start from. `Failed` is a RETRY (#145): the batch was approved before its
 * first send, and the gate and the coherence check below re-run on every send, so a retry reuses
 * that approval rather than asking for a second one. `Failed → Sent` is already an edge of
 * JournalEntryBatchEntityServer's LEGAL_TRANSITIONS; without this, nothing could reach it and a
 * Failed batch held its entries at `Batched` for good.
 */
const SENDABLE_FROM: ReadonlyArray<string> = ['Approved', 'Failed'];

/**
 * Send an APPROVED batch to the ERP, or retry a FAILED one. Requires the approval gate + a sendable
 * status. The gate, the ERP poster and the ERP lookup come from
 * {@link JournalEntryBatchDispatchServices}, never from the caller (#233); the one send without an
 * approval Task is {@link autoPostJournalEntryBatch}. Then re-runs the approval-time coherence check (member set + control-total footing), asks
 * the ERP what it holds under the batch's number, then →Sent, posts the summary JE's lines to the
 * ERP (all-or-nothing), and on confirmation flips Sent→Posted + the member JEs AND the summary JE
 * Batched→GLPosted.
 *
 * **The coherence check compares against the approval.** Besides footing, member count and the
 * summary entry's date and company, it recomputes the batch's content hash and compares it with the
 * `ApprovedContentHash` written at approval (#183), so a batch whose header, summary or member set
 * changed after approval is refused. trg_JournalEntryBatch_Immutability also freezes Approved and
 * Failed content, so the seal is the second line of defence, not the first. A batch approved before
 * the seal existed has no hash and gets the other checks only. On a Failed retry a broken seal is
 * judged after the lookup: it refuses the retry unless the ERP already holds the batch (#216).
 *
 * **Every send checks the ERP first (#182).** `Failed` does not prove the ERP rejected the journal:
 * the poster can succeed with the response lost, or succeed and then have the Sent→Posted save fail,
 * and both are recorded as Failed. So before posting, the lookup reads what the ERP holds under the
 * batch's number:
 *   · nothing                → post.
 *   · a matching posting     → on a Failed retry, the ERP already has this batch: record it Posted
 *                              with no second post, even if the seal no longer matches, which sets
 *                              SealMismatchDetectedAt (#216). On a first send this database never sent it, so
 *                              the database was copied from one that did: refuse, and leave the
 *                              batch Approved.
 *                              No confirmation overrides either outcome.
 *   · another batch's posting → lines carrying only other batches' tokens (#206): refuse, with no
 *                              override, and leave the batch where it was.
 *   · a posting that differs → refuse, unless `confirmNotAlreadyPostedInERP`.
 *   · the lookup failed      → refuse, unless `confirmNotAlreadyPostedInERP`.
 *   · no lookup for this ERP → a first send posts; a Failed retry needs `confirmNotAlreadyPostedInERP`.
 *                              So does a lookup that finds nothing while the company has an Open
 *                              ERP_POSTING_NOT_READ_BACK finance exception (#205): it may be blind there.
 * A Failed batch that carries the ERP's reference skips the lookup: the ERP accepted it and only the
 * Posted save failed, so the retry records it Posted under that reference ({@link recordAcceptedBatchPosted}).
 * A refused Failed retry throws {@link ErpPostingUnconfirmedError} and stays Failed. Any other refused
 * first send goes Sent→Failed with the reason, so it surfaces as a stranded batch to retry rather
 * than sitting at Approved unseen. The matched first send is the exception: marked Failed, its retry
 * would find the same match and record it Posted.
 */
export async function sendJournalEntryBatch(batchId: string, contextUser: UserInfo, options: SendJournalEntryBatchOptions): Promise<mjBizAppsAccountingJournalEntryBatchEntity> {
  const p = resolveProviders(options.provider);
  const services = JournalEntryBatchDispatchServices.Resolve();
  return sendBatch(batchId, contextUser, p, services.CreateApprovalGate(p.md), services, options.confirmNotAlreadyPostedInERP === true);
}

/**
 * The send itself, behind the approval `gate` it is given: the resolved one for
 * {@link sendJournalEntryBatch}, the waiver for {@link autoPostJournalEntryBatch}. Not exported —
 * those two are the only ways to choose the gate.
 */
async function sendBatch(
  batchId: string, contextUser: UserInfo, p: Providers, gate: JournalEntryBatchApprovalGate, services: JournalEntryBatchDispatchServices, confirmed: boolean,
): Promise<mjBizAppsAccountingJournalEntryBatchEntity> {
  const batch = await p.md.GetEntityObject<JournalEntryBatchEntityServer>(BATCH_ENTITY, contextUser);
  if (!(await batch.Load(batchId))) throw new Error(`The batch was not sent: batch ${batchId} was not found.`);
  const fromStatus = batch.Status;
  if (!SENDABLE_FROM.includes(fromStatus)) {
    throw new Error(`The batch was not sent: it is ${fromStatus}, and only an Approved batch can be sent or a Failed batch retried.`);
  }

  await gate.assertApproved(batchId, contextUser); // throws if not CFO-approved
  if (fromStatus === 'Failed' && batch.ExternalJournalEntryBatchRef) return await recordAcceptedBatchPosted(batch, contextUser, p);

  // Re-run the approval-time checks and the seal comparison against the database, right before
  // the flip to Sent. A broken seal on a Failed retry waits for the lookup below (#216).
  const check = await batch.CheckApprovedContent(contextUser);
  if (check.CoherenceProblems.length > 0 || (check.SealProblems.length > 0 && fromStatus !== 'Failed')) {
    throw contentDrift(batch, [...check.CoherenceProblems, ...check.SealProblems]);
  }

  // Before the →Sent save: a throw here must leave the batch where it was, not stranded at Sent.
  const summaryLines = await loadSummaryLines(batch, contextUser, p);
  const preflight = await lookupOrError(services.CreateLookup(p.md), batch, summaryLines, contextUser);
  const sealBroken = check.SealProblems.length > 0;
  if (sealBroken && preflight.status !== 'Found') throw contentDrift(batch, check.SealProblems);
  if (preflight.status === 'Foreign') throw new Error(`The batch was not sent: ${foreignJournal(batch, preflight.detail, fromStatus)}`);
  if (preflight.status === 'Found' && fromStatus !== 'Failed') throw new Error(`The batch was not sent: ${numberCollision(batch, preflight.externalJournalEntryBatchRef)}`);
  const refusal = preflightRefusal(preflight, batch, fromStatus, confirmed);
  if (refusal && fromStatus === 'Failed') throw new ErpPostingUnconfirmedError(refusal.kind, refusal.reason);

  // The entity stamps SentAt, SentByUserID and SendAttemptCount. If another send of this batch got
  // here first, trg_JournalEntryBatch_SendOnce fails this save and the ERP is never called (#184).
  batch.Status = 'Sent';
  if (!(await batch.SaveDispatchTransition())) throw await sentSaveFailure(batch, fromStatus, contextUser, p);

  if (refusal) return await failBatch(batch, refusal.reason);
  if (preflight.status === 'Found') return await adoptErpPosting(batch, preflight.externalJournalEntryBatchRef, sealBroken, contextUser, p);

  const postResult = await postOrFail(services.CreatePoster(p.md), batch, summaryLines, contextUser);
  if (postResult.success) return await markBatchPosted(batch, postResult.externalJournalEntryBatchRef ?? null, contextUser, p);
  const error = postResult.error ?? 'The ERP did not accept the batch and gave no reason.';
  const failed = await failBatch(batch, error);
  await raiseRejectedPosting(failed, error, services, p);
  return failed;
}

/**
 * A Failed retry of a batch the ERP already accepted: {@link failAcceptedBatch} kept the reference the
 * ERP returned. Record it Posted under that reference, with no lookup and no ERP call; nothing else is
 * allowed for it, because the ERP's answer is already known. A lookup could report a mismatch (tax
 * lines the ERP added) or fail, and an operator's "not posted" would then send it a second time.
 * `confirmNotAlreadyPostedInERP` is ignored. A broken seal is flagged, as in {@link adoptErpPosting}.
 */
async function recordAcceptedBatchPosted(
  batch: JournalEntryBatchEntityServer, contextUser: UserInfo, p: Providers,
): Promise<mjBizAppsAccountingJournalEntryBatchEntity> {
  const externalRef = batch.ExternalJournalEntryBatchRef as string;
  const check = await batch.CheckApprovedContent(contextUser);
  batch.Status = 'Sent';
  if (!(await batch.SaveDispatchTransition())) throw await sentSaveFailure(batch, 'Failed', contextUser, p);
  return await adoptErpPosting(batch, externalRef, check.SealProblems.length > 0, contextUser, p);
}

/** The refusal for a batch whose content no longer matches what was approved. Thrown before →Sent, so the batch stays where it was. */
function contentDrift(batch: mjBizAppsAccountingJournalEntryBatchEntity, problems: string[]): Error {
  return new Error(
    `The batch was not sent: batch ${batch.JournalEntryBatchNumber ?? batch.ID} no longer matches its approved content. ${problems.join(' ')}`,
  );
}

/**
 * A Failed retry whose lookup found this batch's journal in the ERP: record it Posted with no second
 * post. Done even when the batch no longer matches its approved-content seal (#216): the seal guards
 * what is sent, and nothing is sent here. The lookup matched account, amount and date line for line,
 * and the ERP holds the tags that were sent, so the local tags are left as they are and the batch is
 * flagged with SealMismatchDetectedAt for review. The flag is written by the Sent→Posted save itself:
 * trg_JournalEntryBatch_Immutability (50034) allows it only there, on a retry, and freezes it after.
 */
async function adoptErpPosting(
  batch: JournalEntryBatchEntityServer, externalRef: string, sealBroken: boolean, contextUser: UserInfo, p: Providers,
): Promise<mjBizAppsAccountingJournalEntryBatchEntity> {
  const doc = batch.JournalEntryBatchNumber ?? batch.ID;
  LogStatus(`sendJournalEntryBatch: the ERP already holds batch ${doc} as ${externalRef}; recording it Posted without sending it again.`);
  if (sealBroken) {
    LogStatus(`sendJournalEntryBatch: batch ${doc} no longer matches its approved-content seal; recording SealMismatchDetectedAt so its dimension tags can be reviewed against the ERP.`);
    batch.SealMismatchDetectedAt = new Date();
  }
  return await markBatchPosted(batch, externalRef, contextUser, p);
}

/**
 * The error for a →Sent save that did not persist. A trg_JournalEntryBatch_SendOnce refusal becomes
 * {@link JournalEntryBatchSendRefusedError}, carrying the status the batch reads now; anything else
 * stays a plain Error.
 */
async function sentSaveFailure(
  batch: mjBizAppsAccountingJournalEntryBatchEntity, fromStatus: string, contextUser: UserInfo, p: Providers,
): Promise<Error> {
  const message = batch.LatestResult?.CompleteMessage ?? 'unknown';
  if (!message.includes(SEND_REFUSED_MARKER)) return new Error(`The batch was not sent: saving it as Sent (from ${fromStatus}) failed: ${message}`);
  const res = await p.rv.RunView<{ Status: string }>(
    { EntityName: BATCH_ENTITY, ExtraFilter: `ID=${sqlGuid(batch.ID)}`, Fields: ['Status'], ResultType: 'simple', BypassCache: true },
    contextUser,
  );
  const status = res.Success ? (res.Results?.[0]?.Status ?? 'Unknown') : 'Unknown';
  return new JournalEntryBatchSendRefusedError(batch.ID, status, message);
}

// ─── autoPostJournalEntryBatch — the scheduled-posting approval waiver ─────────────────

/**
 * Auto-posting is INCLUDE-LIST ONLY, by policy. A blacklist would silently auto-post any
 * JournalEntryType added later; a financial control has to default the other way, so a new entry
 * type requires approval until an admin names it.
 */
export function assertAutoPostPolicy(options: BuildJournalEntryBatchOptions): void {
  if (!options.entryTypeCodes?.length) {
    throw new Error('Auto-posting needs a list of the entry types it may post (EntryTypeCodes). It works from an include-list only, so an entry type never posts unattended unless it is named.');
  }
  if (options.excludeEntryTypeCodes?.length) {
    throw new Error('Auto-posting does not accept ExcludeEntryTypeCodes: it works from an include-list, not a blacklist. Name the types that may post in EntryTypeCodes.');
  }
}

/**
 * Only the MJ system user, the identity the scheduled posting jobs run as, may auto-post (#269). The
 * waiver approves as the caller, so any other caller would approve its own batch with no approval
 * Task. Fails closed when the user cache does not hold the system user.
 */
export function assertAutoPostCaller(contextUser: UserInfo): void {
  const systemUser = UserCache.Instance.GetSystemUser();
  if (!systemUser) {
    throw new Error('Auto-posting is restricted to the MJ system user, and the user cache does not hold it, so nothing was auto-posted.');
  }
  if (!contextUser?.ID || !UUIDsEqual(contextUser.ID, systemUser.ID)) {
    throw new Error('Auto-posting is restricted to the MJ system user, which the scheduled posting jobs run as. Build without auto-post so the batch goes to approval.');
  }
}

/**
 * An auto-post that built its batch and then failed to approve or send it. Carries the build, so the
 * caller can report the batch's real state (see recordDispatchFailure); `cause` is what threw.
 */
export class AutoPostDispatchError extends Error {
  constructor(public readonly Build: BuildJournalEntryBatchResult, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'AutoPostDispatchError';
  }
}

export interface AutoPostJournalEntryBatchResult {
  build: BuildJournalEntryBatchResult;
  /** The batch as the send left it: Posted, or Failed with its ErrorMessage. */
  batch: mjBizAppsAccountingJournalEntryBatchEntity;
}

/**
 * The scheduled-posting approval waiver, and the only way to send a batch without an approval Task
 * (#233): build one company's batch under the include-list policy, approve it as `contextUser`, and
 * send it. The waiver removes the approval STEP, not the audit trail — `ApprovedByUserID` is the
 * context user, which must be the MJ system user the scheduler resolves ({@link assertAutoPostCaller}).
 *
 * Throws what the build throws (EmptyJournalEntryBatchError included) before any batch exists, and
 * {@link AutoPostDispatchError} once one does.
 */
export async function autoPostJournalEntryBatch(
  companyId: string,
  targetSystem: JournalEntryBatchTargetSystem,
  contextUser: UserInfo,
  provider: IMetadataProvider,
  options: BuildJournalEntryBatchOptions,
): Promise<AutoPostJournalEntryBatchResult> {
  assertAutoPostCaller(contextUser);
  assertAutoPostPolicy(options);
  const p = resolveProviders(provider);
  const build = await buildJournalEntryBatch(companyId, targetSystem, contextUser.ID, contextUser, provider, AutoApproveGate, options);
  try {
    await approveJournalEntryBatch(build.batchId, contextUser.ID, contextUser, provider);
    const services = JournalEntryBatchDispatchServices.Resolve();
    const batch = await sendBatch(build.batchId, contextUser, p, AutoApproveGate, services, false);
    return { build, batch };
  } catch (e) {
    throw new AutoPostDispatchError(build, e);
  }
}

/** Run the lookup, turning a THROW into `Error` so it refuses the send like any other failed lookup. */
async function lookupOrError(
  lookup: ErpJournalLookup, batch: mjBizAppsAccountingJournalEntryBatchEntity, summaryLines: mjBizAppsAccountingJournalEntryLineEntity[], contextUser: UserInfo,
  operation: 'sendJournalEntryBatch' | 'cancelJournalEntryBatch' = 'sendJournalEntryBatch',
): Promise<ErpJournalLookupResult> {
  try {
    return await lookup(batch, summaryLines, contextUser);
  } catch (err) {
    LogError(`${operation}: ERP lookup threw for batch ${batch.JournalEntryBatchNumber ?? batch.ID}`, null, err);
    return { status: 'Error', error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * A first send whose number the ERP already holds, carrying this batch's token and matching line for
 * line. This database never sent it, so the database was copied from one that did.
 */
function numberCollision(batch: mjBizAppsAccountingJournalEntryBatchEntity, externalRef: string): string {
  const doc = batch.JournalEntryBatchNumber ?? batch.ID;
  return `the ERP already holds a posting under document ${doc} (${externalRef}) that carries this batch's token and matches it, but this batch has never been sent from here. ` +
    'The database was most likely copied from one that sent it. Refusing to send it or to record it Posted; ' +
    'the batch stays Approved. Resolve it in the ERP, or archive this batch from Batch approvals.';
}

/**
 * Another batch's journal under this batch's number (#206): nothing of this batch is in the ERP, and
 * a send would put two journals under one document number. Refused with no override; the way out is
 * to release the entries to a new batch, which takes a new number.
 */
function foreignJournal(batch: mjBizAppsAccountingJournalEntryBatchEntity, detail: string, fromStatus: string): string {
  const doc = batch.JournalEntryBatchNumber ?? batch.ID;
  const wayOut = fromStatus === 'Failed'
    ? 'Cancel it from Dispatch status; its entries go into the next batch under a new number.'
    : 'Archive it from Batch approvals; its entries go into the next batch under a new number.';
  return `the ERP already holds another journal under document ${doc}, from another environment: ${detail} ` +
    `Refusing to send this batch under the same number; it stays ${fromStatus}. ${wayOut}`;
}

/** Why the pre-flight lookup stops this send, or null when it may go ahead. See {@link sendJournalEntryBatch}. */
function preflightRefusal(
  preflight: Exclude<ErpJournalLookupResult, { status: 'Foreign' }>, batch: mjBizAppsAccountingJournalEntryBatchEntity, fromStatus: string, confirmed: boolean,
): { kind: ErpPostingUnconfirmedKind; reason: string } | null {
  if (confirmed) return null;
  const doc = batch.JournalEntryBatchNumber ?? batch.ID;
  const confirmHint = `Confirm in the ERP that document ${doc} has not posted, then retry with that confirmation.`;
  switch (preflight.status) {
    case 'NotFound':
    case 'Found':
      return null;
    case 'Unavailable':
      return fromStatus === 'Failed'
        ? { kind: 'Unavailable', reason: `batch ${doc} is Failed, and a Failed batch may already be in the ERP, ${unavailableBecause(preflight)} ${confirmHint}` }
        : null;
    case 'Error':
      return { kind: 'Error', reason: `could not check the ERP for document ${doc} before sending: ${preflight.error} Retry once the ERP answers, or: ${confirmHint}` };
    case 'Mismatch':
      return {
        kind: 'Mismatch',
        reason: `the ERP already holds document ${doc}, and it does not match this batch: ${preflight.detail} ` +
          'It may still be this batch, changed by the ERP (tax or VAT entries it added) or by an account mapping change since it posted. ' +
          `Only if that posting is not this batch: ${confirmHint}`,
      };
  }
}

/**
 * Run the poster, turning a THROW into `{success:false}` so the batch is marked Failed instead of
 * left at Sent, where no operator action can reach it. A poster throws before its ERP call or after
 * that call has failed, so Failed is accurate; where it is not (a lost response), the next send's
 * lookup finds the posting.
 */
async function postOrFail(
  poster: ErpPoster, batch: mjBizAppsAccountingJournalEntryBatchEntity, summaryLines: mjBizAppsAccountingJournalEntryLineEntity[], contextUser: UserInfo,
): Promise<ErpPostResult> {
  try {
    return await poster(batch, summaryLines, contextUser);
  } catch (err) {
    // The message lands in ErrorMessage; log the error itself so its stack is not lost.
    LogError(`sendJournalEntryBatch: poster threw for batch ${batch.JournalEntryBatchNumber ?? batch.ID}`, null, err);
    return { success: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** The summary JE's lines — what the ERP receives. */
async function loadSummaryLines(batch: mjBizAppsAccountingJournalEntryBatchEntity, contextUser: UserInfo, p: Providers): Promise<mjBizAppsAccountingJournalEntryLineEntity[]> {
  if (!batch.SummaryJournalEntryID) return [];
  const res = await p.rv.RunView<mjBizAppsAccountingJournalEntryLineEntity>(
    { EntityName: JEL_ENTITY, ExtraFilter: `JournalEntryID=${sqlGuidLiteral(batch.SummaryJournalEntryID, 'loadSummaryLines: summary journal entry id')}`, OrderBy: 'LineNumber', ResultType: 'entity_object', BypassCache: true, IgnoreMaxRows: true },
    contextUser,
  );
  // Loud on failure: an empty result here would send the ERP an empty journal.
  if (!res.Success) throw new Error(`Could not load the summary entry lines of batch ${batch.ID}: ${res.ErrorMessage ?? 'unknown error'}`);
  return res.Results ?? [];
}

/**
 * Sent → Posted (the ERP confirmed posting; allowed by 50009) + flip each batched JE Batched→GLPosted.
 * Clears ErrorMessage: on a successful retry it still holds the earlier attempt's failure, and a
 * Posted batch carrying an error reads as a batch that did not post.
 */
async function markBatchPosted(
  batch: JournalEntryBatchEntityServer, externalJournalEntryBatchRef: string | null, contextUser: UserInfo, p: Providers,
): Promise<mjBizAppsAccountingJournalEntryBatchEntity> {
  batch.ExternalJournalEntryBatchRef = externalJournalEntryBatchRef;
  batch.PostedAt = new Date();
  batch.ErrorMessage = null;
  batch.Status = 'Posted';
  if (!(await batch.SaveDispatchTransition())) return await failAcceptedBatch(batch, batch.LatestResult?.CompleteMessage ?? 'unknown');
  await markJournalEntriesGLPosted(batch, contextUser, p);
  return batch;
}

/**
 * Sent → Failed for a batch the ERP HAS accepted whose Sent→Posted save failed. Thrown instead, it
 * left the batch at Sent on a manual dispatch, where nothing retries, archives or reports it. Failed
 * keeps the ERP reference, so the retry records it Posted under that reference with no lookup, and
 * Cancel refuses it.
 */
async function failAcceptedBatch(batch: JournalEntryBatchEntityServer, saveError: string): Promise<mjBizAppsAccountingJournalEntryBatchEntity> {
  const doc = batch.JournalEntryBatchNumber ?? batch.ID;
  // The reference is what marks the batch accepted: an ERP that returned none holds the journal under
  // the document number it was sent with.
  batch.ExternalJournalEntryBatchRef = batch.ExternalJournalEntryBatchRef ?? doc;
  const ref = ` as ${batch.ExternalJournalEntryBatchRef}`;
  LogError(`sendJournalEntryBatch: the ERP accepted batch ${doc}${ref}, but Sent→Posted failed: ${saveError}`);
  batch.PostedAt = null;
  // The failed Posted save persisted nothing, so the flag must not ride on the Sent→Failed save:
  // trg_JournalEntryBatch_Immutability (50034) refuses it there, which would strand the batch at
  // Sent. The retry that records it Posted sets it again.
  batch.SealMismatchDetectedAt = null;
  return await failBatch(
    batch,
    `The ERP accepted document ${doc}${ref}, but recording the batch Posted failed: ${saveError} ` +
      'Retry it: the retry records it Posted under that reference without sending it again. It cannot be cancelled.',
  );
}

const POST_FLIP_CONCURRENCY = 10;

function isHydratedEntity(item: mjBizAppsAccountingJournalEntryEntity | { ID: string }): item is mjBizAppsAccountingJournalEntryEntity {
  return 'Save' in item && typeof item.Save === 'function';
}

/**
 * Every Batched JE in the batch's orbit (members + summary) → GLPosted (only GL-roundtrip fields may
 * change on a locked JE). Stamps the BATCH's PostedAt and ERP reference, so an entry finished later
 * by {@link resumeJournalEntryBatchPosting} carries the same values as the ones flipped at dispatch.
 * Selects only what is still Batched, so running it again over a partial flip finishes the rest.
 * Returns how many entries it flipped.
 */
async function markJournalEntriesGLPosted(batch: mjBizAppsAccountingJournalEntryBatchEntity, contextUser: UserInfo, p: Providers): Promise<number> {
  const res = await p.rv.RunView<mjBizAppsAccountingJournalEntryEntity | { ID: string }>(
    { EntityName: JE_ENTITY, ExtraFilter: `JournalEntryBatchID=${sqlGuid(batch.ID)} AND Status='Batched'`, ResultType: 'entity_object', BypassCache: true, IgnoreMaxRows: true },
    contextUser,
  );
  // Loud on failure: an empty result here would report the flip complete with every entry still Batched.
  if (!res.Success) throw new Error(`Could not load the journal entries of batch ${batch.ID} to mark them posted: ${res.ErrorMessage ?? 'unknown error'}`);
  const rows = res.Results ?? [];
  for (const chunk of chunkArray(rows, POST_FLIP_CONCURRENCY)) {
    await Promise.all(
      chunk.map(async (row) => {
        let je: mjBizAppsAccountingJournalEntryEntity;
        if (isHydratedEntity(row)) {
          je = row;
        } else {
          const fallback = await p.md.GetEntityObject<mjBizAppsAccountingJournalEntryEntity & { LoadHeader?: (id: string) => Promise<boolean> }>(JE_ENTITY, contextUser);
          const loaded = typeof fallback.LoadHeader === 'function' ? await fallback.LoadHeader(row.ID) : await fallback.Load(row.ID);
          if (!loaded) throw new Error(`Journal entry ${row.ID} was not found while marking the batch's entries posted.`);
          je = fallback;
        }
        je.Status = 'GLPosted';
        je.GLPostedAt = batch.PostedAt ?? new Date();
        if (batch.ExternalJournalEntryBatchRef) je.GLReferenceID = batch.ExternalJournalEntryBatchRef;
        if (!(await je.Save())) throw new Error(`Journal entry ${row.ID} could not be marked posted to the GL: ${je.LatestResult?.CompleteMessage ?? 'unknown error'}`);
      }),
    );
  }
  return rows.length;
}

// ─── resumeJournalEntryBatchPosting — finish an incomplete Batched→GLPosted flip ─────────────

/** What a resume did: the batch (still Posted) and how many entries it moved to GLPosted. */
export interface ResumeJournalEntryBatchPostingResult {
  batch: mjBizAppsAccountingJournalEntryBatchEntity;
  journalEntriesPosted: number;
}

/**
 * Finish the member `Batched → GLPosted` flip of a batch the ERP has already accepted (#145, stuck
 * state 2). `markBatchPosted` saves the batch Posted BEFORE it flips the entries — deliberately, since
 * the ERP holds the journal at that point — so a flip that throws partway leaves a Posted batch with
 * some entries still Batched. `Posted` is terminal, and a re-send would duplicate the ERP journal, so
 * this is the only way forward: it makes NO ERP call and only runs the remaining flips.
 *
 * Safe to run on a Posted batch whose flip completed — it finds nothing Batched and returns 0.
 */
export async function resumeJournalEntryBatchPosting(
  batchId: string, contextUser: UserInfo, provider: IMetadataProvider,
): Promise<ResumeJournalEntryBatchPostingResult> {
  const p = resolveProviders(provider);
  const batch = await p.md.GetEntityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY, contextUser);
  if (!(await batch.Load(batchId))) throw new Error(`Batch ${batchId} was not found.`);
  if (batch.Status !== 'Posted') {
    throw new Error(
      `Batch ${batch.JournalEntryBatchNumber ?? batchId} is ${batch.Status}; only a Posted batch can have its entries' GL posting finished` +
      (batch.Status === 'Failed' ? ' — a Failed batch is retried by dispatching it again.' : '.'),
    );
  }
  const journalEntriesPosted = await markJournalEntriesGLPosted(batch, contextUser, p);
  return { batch, journalEntriesPosted };
}

// ─── findStrandedJournalEntries — entries locked in a batch that will not move them on its own ─

/**
 * How a stranded batch is recovered: dispatch it again, or finish its GL-posting flip. A `Retry`
 * batch may instead be cancelled (#183), which releases its entries to the next build — the choice
 * when its content, not the ERP, is what is wrong.
 */
export type StrandedJournalEntryRecovery = 'Retry' | 'ResumePosting';

/**
 * One batch holding journal entries at `Batched` that no scheduled run or build will pick up. Keep in
 * sync with `StrandedJournalEntryBatchWire` in the Angular dispatch client, which duplicates this shape.
 */
export interface StrandedJournalEntryBatch {
  batchId: string;
  batchNumber: string | null;
  batchStatus: 'Failed' | 'Posted';
  /** Member entries still `Batched` — the batch's own summary entry is not counted. */
  journalEntryCount: number;
  recovery: StrandedJournalEntryRecovery;
}

/** The two batch states that hold entries at `Batched` with nothing scheduled to release them. */
const STRANDING_STATUSES: ReadonlyArray<{ status: 'Failed' | 'Posted'; recovery: StrandedJournalEntryRecovery }> = [
  { status: 'Failed', recovery: 'Retry' },
  { status: 'Posted', recovery: 'ResumePosting' },
];

/**
 * Every batch holding member entries at `Batched` that will stay there until someone acts (#145):
 * a `Failed` batch (retry it) and a `Posted` batch with an incomplete flip (resume it). Both are
 * invisible otherwise — a build or scheduled run gathers `Status='Pending'` only, so these entries
 * silently drop out of every sweep, and a Posted batch reads as fully successful.
 *
 * Deliberately excludes `Archived` (entries locked on purpose — that is what archiving means) and
 * `Sent` (in flight: its outcome is Posted or Failed).
 */
export async function findStrandedJournalEntries(contextUser: UserInfo, provider: IMetadataProvider): Promise<StrandedJournalEntryBatch[]> {
  const p = resolveProviders(provider);
  const summaryType = await GetJournalEntryBatchSummaryEntryType(contextUser, p.md);
  const results = await p.rv.RunViews<{ JournalEntryBatchID: string; JournalEntryBatch: string | null }>(
    STRANDING_STATUSES.map(({ status }) => ({
      EntityName: JE_ENTITY,
      ExtraFilter:
        `Status='Batched' AND EntryTypeID<>${sqlGuid(summaryType.ID)} AND JournalEntryBatchID IN ` +
        `(SELECT ID FROM __mj_BizAppsAccounting.JournalEntryBatch WHERE Status='${status}')`,
      Fields: ['JournalEntryBatchID', 'JournalEntryBatch'],
      ResultType: 'simple',
      BypassCache: true,
      IgnoreMaxRows: true,
    })),
    contextUser,
  );
  return STRANDING_STATUSES.flatMap(({ status, recovery }, i) => {
    const res = results[i];
    if (!res?.Success) throw new Error(`Could not check ${status} batches for stuck journal entries: ${res?.ErrorMessage ?? 'unknown error'}`);
    return groupByBatch(res.Results ?? []).map(g => ({ ...g, batchStatus: status, recovery }));
  });
}

/** Collapse one row per stranded entry into one count per batch. */
function groupByBatch(rows: Array<{ JournalEntryBatchID: string; JournalEntryBatch: string | null }>): Array<Pick<StrandedJournalEntryBatch, 'batchId' | 'batchNumber' | 'journalEntryCount'>> {
  const byBatch = new Map<string, Pick<StrandedJournalEntryBatch, 'batchId' | 'batchNumber' | 'journalEntryCount'>>();
  for (const row of rows) {
    const entry = byBatch.get(row.JournalEntryBatchID) ?? { batchId: row.JournalEntryBatchID, batchNumber: row.JournalEntryBatch, journalEntryCount: 0 };
    entry.journalEntryCount++;
    byBatch.set(row.JournalEntryBatchID, entry);
  }
  return [...byBatch.values()];
}

/** What a batch actually is after a dispatch throw, and whether this call moved it to Failed. */
export interface DispatchFailureRecord { status: string; marked: boolean }

/**
 * Triage a batch whose dispatch THREW, and report what is actually true of it.
 *
 * `sendJournalEntryBatch` converts a poster that returns `{success:false}` or throws into `Failed`
 * itself. Any save inside the send path that THROWS instead leaves the batch wherever it got to, and
 * `Failed` is reachable from exactly ONE of those states: `JournalEntryBatchEntityServer`'s
 * LEGAL_TRANSITIONS allows `Sent → Failed` and neither `Pending → Failed`, `Approved → Failed` nor
 * `Posted → Failed`. Asserting `Failed` from the others is not merely rejected, it is dangerous:
 *
 *   · `Sent`   → mark `Failed` with the cause. Members stay `Batched` for retry triage. The only
 *                state this function writes. `externalJournalEntryBatchRef` is the reference the ERP
 *                returned when it accepted the batch ({@link JournalEntryBatchFailureNotRecordedError});
 *                kept on the batch, it makes the retry record it Posted instead of sending it again.
 *   · `Posted` → LEAVE IT. The ERP has already accepted this journal and only the member
 *                `Batched → GLPosted` flip is incomplete. Reporting it as `Failed` would invite a
 *                re-post and a DUPLICATE ERP journal — the worst outcome available here.
 *   · `Pending` / `Approved` → nothing to mark. Either can be cancelled, but `Approved` only by
 *                its approver or the company's CFO with a reason (#183), so it needs a human either
 *                way. Say which it is instead of recording a failure that never happened.
 *
 * Deliberately does NOT route through `failBatch`, so the send path's own semantics are untouched.
 */
export async function recordDispatchFailure(
  batchId: string, error: string, contextUser: UserInfo, provider: IMetadataProvider, externalJournalEntryBatchRef: string | null = null,
): Promise<DispatchFailureRecord> {
  const p = resolveProviders(provider);
  const batch = await p.md.GetEntityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY, contextUser);
  if (!(await batch.Load(batchId))) throw new Error(`Could not record the failed send: batch ${batchId} was not found.`);
  if (batch.Status !== 'Sent') return { status: batch.Status, marked: false };

  batch.Status = 'Failed';
  batch.ErrorMessage = error;
  if (externalJournalEntryBatchRef) batch.ExternalJournalEntryBatchRef = externalJournalEntryBatchRef;
  // Check the save. A rejected Save leaves the in-memory field set, so reading `batch.Status` back
  // would report a `Failed` that never reached the database.
  if (!(await batch.Save())) {
    throw new Error(`Could not record the failed send: saving batch ${batchId} as Failed did not work: ${batch.LatestResult?.CompleteMessage ?? 'unknown error'}`);
  }
  return { status: 'Failed', marked: true };
}

/**
 * A dispatch whose Sent → Failed save did not persist: the batch is still Sent in the database, where
 * no retry or cancel reaches it, so the send throws rather than report a Failed the database does not
 * hold. `Status` is what the batch reads after a reload. `ExternalJournalEntryBatchRef` is set when the
 * ERP had accepted the batch; {@link recordDispatchFailure} keeps it, so the retry records it Posted.
 */
export class JournalEntryBatchFailureNotRecordedError extends Error {
  constructor(
    public readonly JournalEntryBatchID: string,
    public readonly Status: string,
    public readonly ExternalJournalEntryBatchRef: string | null,
    public readonly DispatchError: string,
    saveError: string,
  ) {
    super(`Batch ${JournalEntryBatchID} could not be marked Failed after its send failed (${saveError}); it still reads ${Status}. The send failed with: ${DispatchError}`);
    this.name = 'JournalEntryBatchFailureNotRecordedError';
  }
}

/**
 * Sent → Failed (allowed by 50009). JEs stay Batched; ErrorMessage records the cause for retry triage.
 * Throws {@link JournalEntryBatchFailureNotRecordedError} when the save fails.
 */
async function failBatch(batch: mjBizAppsAccountingJournalEntryBatchEntity, error: string): Promise<mjBizAppsAccountingJournalEntryBatchEntity> {
  const acceptedRef = batch.ExternalJournalEntryBatchRef ?? null;
  batch.Status = 'Failed';
  batch.ErrorMessage = error;
  if (await batch.Save()) return batch;
  const saveError = batch.LatestResult?.CompleteMessage ?? 'unknown';
  LogError(`sendJournalEntryBatch: could not mark batch ${batch.JournalEntryBatchNumber ?? batch.ID} as Failed (ERP error was: ${error}): ${saveError}`);
  const status = await reloadedStatus(batch);
  throw new JournalEntryBatchFailureNotRecordedError(batch.ID, status, acceptedRef, error, saveError);
}

/** A batch the ERP rejected (golive #316). Finance clears it once the batch is retried or cancelled. */
export const ERP_POSTING_REJECTED = 'ERP_POSTING_REJECTED';
/** FinanceException.Summary's length. */
const FINANCE_EXCEPTION_SUMMARY_MAX = 1000;

/**
 * Tells finance that the ERP rejected `batch` (golive #316): a Failed status on the batch alone is
 * seen only by whoever opens the batch list, and a rejection is often a posting date the ERP has
 * closed, which finance has to act on. One exception per send attempt, so a retry that fails again
 * is raised again after the first was cleared. Never throws: the batch is already recorded Failed
 * with the ERP's message, so a raise that fails is logged.
 */
async function raiseRejectedPosting(
  batch: mjBizAppsAccountingJournalEntryBatchEntity, error: string, services: JournalEntryBatchDispatchServices, p: Providers,
): Promise<void> {
  const doc = batch.JournalEntryBatchNumber ?? batch.ID;
  try {
    const result = await services.RaiseFinanceExceptions({ Exceptions: [rejectedPostingException(batch, error)] }, p.md);
    const skipped = result.Results?.[0]?.Skipped === true;
    if (!result.Success || skipped) {
      const why = skipped ? `the ${ERP_POSTING_REJECTED} type is inactive` : (result.Errors ?? []).map((e) => e.Message).join(' ');
      LogError(`sendJournalEntryBatch: batch ${doc} was rejected by the ERP, and raising ${ERP_POSTING_REJECTED} failed: ${why}`);
    }
  } catch (e) {
    LogError(`sendJournalEntryBatch: batch ${doc} was rejected by the ERP, and raising ${ERP_POSTING_REJECTED} threw.`, null, e);
  }
}

/** The finance exception for a batch the ERP rejected, keyed to the batch and its send attempt. */
export function rejectedPostingException(batch: mjBizAppsAccountingJournalEntryBatchEntity, error: string): AccountingFinanceExceptionToRaise {
  const doc = batch.JournalEntryBatchNumber ?? batch.ID;
  const postingDay = batch.PostingDate ? ToCalendarDay(batch.PostingDate) : null;
  const summary = `Batch ${doc}${postingDay ? `, posting date ${postingDay},` : ''} was rejected by ${batch.TargetSystem}: ${error} ` +
    'Fix the cause and send the batch again, or cancel it. If the posting date is in a period the ERP has closed, reopen the period or cancel and rebuild the batch with an open date.';
  return {
    TypeCode: ERP_POSTING_REJECTED,
    SourceEntityName: BATCH_ENTITY,
    SourceRecordID: batch.ID,
    CompanyID: batch.CompanyID,
    Amount: batch.TotalDebits ?? null,
    // Its month is the close it affects. An unreadable posting date falls back to today's.
    ExceptionDate: postingDay ?? new Date().toISOString().slice(0, 10),
    Summary: summary.length > FINANCE_EXCEPTION_SUMMARY_MAX ? `${summary.slice(0, FINANCE_EXCEPTION_SUMMARY_MAX - 1)}…` : summary,
    DedupeKey: `${batch.ID.toLowerCase()}:${batch.SendAttemptCount ?? 0}`,
  };
}

/** The status the database holds for `batch`, reloading it; `Unknown` when the reload fails. */
async function reloadedStatus(batch: mjBizAppsAccountingJournalEntryBatchEntity): Promise<string> {
  try {
    return (await batch.Load(batch.ID)) ? batch.Status : 'Unknown';
  } catch {
    return 'Unknown';
  }
}

// ─── Batch preview (the workspace's read-only mirror of the build) ──────────

/** One candidate journal entry in the batch-workspace preview. */
export interface JournalEntryBatchPreviewEntry {
  ID: string;
  EntryNumber: string;
  EffectiveDate: Date;
  /** The JournalEntryType CODE (issue #24 lookup — the UI filter/display vocabulary). */
  EntryTypeCode: string;
  CompanyID: string;
  Description: string | null;
  /** Σ debits on the entry — the money column the preview grid shows. */
  Amount: number;
  /** D25 origin pair, for the grid's Source link (bc-aidp-next-golive#452). Null on a manual entry. */
  LinkedEntity: string | null;
  LinkedRecordID: string | null;
}

/** One row of the preview's "affected accounts" summary. */
export interface AffectedAccount {
  GLAccountID: string;
  Code: string;
  Name: string;
  CompanyIDs: string[];
  Debit: number;
  Credit: number;
}

export interface JournalEntryBatchPreviewResult {
  /** Candidates matching the criteria, OLDEST-FIRST (the order a build would take them in). */
  Candidates: JournalEntryBatchPreviewEntry[];
  /** The netted summary the included selection would produce. */
  AffectedAccounts: AffectedAccount[];
  /**
   * The NETTED totals — what the batch's summary JE and control totals will carry. Lines on the
   * same company, account and dimensions cancel first, so a booking's Cr Deferred Revenue and its
   * recognition's Dr Deferred Revenue reduce each other here.
   */
  TotalDebits: number;
  TotalCredits: number;
  /** Σ debits / Σ credits across the included entries' own lines, before netting (#284). */
  GrossDebits: number;
  GrossCredits: number;
  /** Per-company subtotals for the workspace footer (a sweep builds one batch per company, D7). */
  PerCompany: Array<{ CompanyID: string; Debit: number; Credit: number }>;
  /**
   * How many entries OLDER than the newest included one were excluded. >0 means later entries
   * would batch ahead of older ones — allowed, but the workspace must SAY so.
   */
  OutOfOrderSkipCount: number;
  /**
   * How many entries matching the other criteria were left out because they are dated before
   * their company's PostingStartDate. They are not in `Candidates` and no build takes them.
   */
  BeforePostingStartCount: number;
  /**
   * How many entries matching the other criteria were left out because they are manual entries
   * awaiting approval (golive #353). They are not in `Candidates` and no build takes them.
   */
  AwaitingApprovalCount: number;
  /**
   * How many entries matching the other criteria were left out because they are dated after the
   * batch's posting date (golive #448): they would reach the ERP before they happened, so they wait
   * for a batch posted on or after their own date. Entries a cutoff already leaves out are not counted.
   */
  AfterPostingDateCount: number;
  /**
   * The oldest of those entries (at most {@link AFTER_POSTING_DATE_LIST_LIMIT}), each with the reason
   * it is held back. The oldest are listed because they are the ones just past the posting date: the
   * late-entered payment, not next year's recognition schedule.
   */
  AfterPostingDateEntries: JournalEntryBatchHeldBackEntry[];
}

/** An entry the preview reports as held back, and why. */
export interface JournalEntryBatchHeldBackEntry {
  ID: string;
  EntryNumber: string;
  EffectiveDate: Date;
  EntryTypeCode: string;
  CompanyID: string;
  Description: string | null;
  Reason: string;
}

/** How many held-back entries dated after the posting date the preview lists by name. */
export const AFTER_POSTING_DATE_LIST_LIMIT = 50;

/** Why an entry dated `effectiveDay` is not in a batch posted on `postingDay` — pure. */
export function AfterPostingDateReason(effectiveDay: string, postingDay: string): string {
  return `Dated ${effectiveDay}, after the posting date ${postingDay}: it waits for a batch posted on or after ${effectiveDay}.`;
}

/**
 * Out-of-order detection — pure, so it is unit-tested rather than inferred from a screenshot.
 * The candidate pool is gathered oldest-first. If the operator excludes an entry OLDER than the
 * newest entry they kept, that older entry gets left behind while a later one batches — the
 * "allowed, but visible" case. Excluding entries from the END of the pool is NOT out-of-order.
 */
export function outOfOrderSkipCount(
  candidatesOldestFirst: Array<{ ID: string }>,
  includedIds: ReadonlySet<string>,
): number {
  let newestIncluded = -1;
  for (let i = 0; i < candidatesOldestFirst.length; i++) {
    if (includedIds.has(candidatesOldestFirst[i].ID)) newestIncluded = i;
  }
  if (newestIncluded < 0) return 0; // nothing included — nothing jumps the queue
  let skipped = 0;
  for (let i = 0; i < newestIncluded; i++) {
    if (!includedIds.has(candidatesOldestFirst[i].ID)) skipped++;
  }
  return skipped;
}

/**
 * Σ debits and Σ credits over the source lines, before netting — pure. The preview shows these
 * beside the netted totals so an entry whose lines cancel inside the batch is still visibly counted.
 */
export function grossTotals(lines: NettableLine[]): { grossDebits: number; grossCredits: number } {
  let grossDebits = 0, grossCredits = 0;
  for (const l of lines) {
    grossDebits += l.debit;
    grossCredits += l.credit;
  }
  return { grossDebits: Math.round(grossDebits * 100) / 100, grossCredits: Math.round(grossCredits * 100) / 100 };
}

/** Per-company Dr/Cr subtotals over the netted groups — pure. */
export function perCompanySubtotals(groups: NetGroup[]): Array<{ CompanyID: string; Debit: number; Credit: number }> {
  const byCompany = new Map<string, { CompanyID: string; Debit: number; Credit: number }>();
  for (const g of groups) {
    const row = byCompany.get(g.companyId) ?? { CompanyID: g.companyId, Debit: 0, Credit: 0 };
    if (g.side === 'Debit') row.Debit = Math.round((row.Debit + g.net) * 100) / 100;
    else row.Credit = Math.round((row.Credit - g.net) * 100) / 100;
    byCompany.set(g.companyId, row);
  }
  return [...byCompany.values()];
}

/**
 * Preview what a build WOULD produce for the given criteria — read-only, no writes.
 *
 * Powers the batch workspace: the candidate grid, the affected-accounts summary, the live Dr = Cr
 * footer, and the out-of-order warning. Runs the SAME `pendingCandidateFilter`, the same
 * oldest-first order, and the same `NetLines` the build runs, so the preview cannot drift from
 * what the build actually does — a preview computed a different way is a lie waiting to happen.
 * The build then reuses the operator's SELECTION (ids → buildJournalEntryBatchFromExplicitIds), never the
 * computed artifacts: it re-verifies + re-nets inside the write transaction.
 *
 * @param includedIds when supplied, the netted summary reflects only these (the include/exclude
 *   preview). Omit to preview the whole candidate pool.
 */
/** Execute multiple independent RunViewParams in ONE batched RunViews call (falling back only for minimal test doubles). */
async function runViewsBatch(
  p: Providers,
  queries: RunViewParams[],
  contextUser: UserInfo,
): Promise<RunViewResult[]> {
  if (queries.length === 0) return [];
  if (typeof p.rv.RunViews === 'function') {
    return p.rv.RunViews(queries, contextUser);
  }
  return Promise.all(queries.map(q => p.rv.RunView(q, contextUser)));
}

export async function previewBatch(
  options: BuildJournalEntryBatchOptions,
  contextUser: UserInfo,
  provider: IMetadataProvider,
  includedIds?: ReadonlySet<string>,
): Promise<JournalEntryBatchPreviewResult> {
  const p = resolveProviders(provider);
  const filter = await candidateFilterParts(options, contextUser, p);
  // Batch the candidate JE read and the JournalEntryType lookup in ONE RunViews call.
  // Read WITHOUT the approval part and split here: the entries awaiting approval are counted from
  // the same read instead of a second query (golive #353). The build applies the full filter.
  const [res, typeRes] = await runViewsBatch(
    p,
    [
      {
        EntityName: JE_ENTITY,
        ExtraFilter: [...filter.criteria, ...filter.postingStart].join(' AND '),
        OrderBy: 'EffectiveDate ASC, EntryNumber ASC', // the same oldest-first order the build uses
        Fields: ['ID', 'EntryNumber', 'EffectiveDate', 'EntryTypeID', 'CompanyID', 'Description', 'ApprovalLevel', 'ApprovedAt', 'LinkedEntity', 'LinkedRecordID'],
        ResultType: 'simple',
        BypassCache: true,
        IgnoreMaxRows: true,
      },
      { EntityName: JET_ENTITY, Fields: ['ID', 'Code'], ResultType: 'simple', IgnoreMaxRows: true },
    ],
    contextUser,
  );
  if (!res?.Success) throw new Error(`Could not load the entries for the batch preview: ${res?.ErrorMessage ?? 'unknown error'}`);
  type CandidateRow = { ID: string; EntryNumber: string; EffectiveDate: string; EntryTypeID: string; CompanyID: string; Description: string | null; ApprovalLevel: string | null; ApprovedAt: string | null; LinkedEntity: string | null; LinkedRecordID: string | null };
  const matching = (res.Results ?? []) as CandidateRow[];
  const rows = matching.filter(r => !IsAwaitingManualApproval(r));
  const included = includedIds ?? new Set(rows.map(r => r.ID));
  const includedRows = rows.filter(r => included.has(r.ID));

  const codeByTypeId = new Map(((typeRes?.Results ?? []) as Array<{ ID: string; Code: string }>).map(t => [t.ID.toLowerCase(), t.Code]));

  // Read every candidate's lines ONCE in chunked RunViews — serves both per-candidate Amount (#253)
  // and netting for includedRows without reading Journal Entry Lines twice or re-reading Journal Entries.
  const companyByJE = new Map<string, string>(rows.map(r => [r.ID.toLowerCase(), r.CompanyID]));
  const amountByJE = new Map<string, number>();
  const allCandidateLines: Array<{ ID: string; JournalEntryID: string; GLAccountID: string; DebitAmount: number | null; CreditAmount: number | null }> = [];
  if (rows.length > 0) {
    const lineQueries: RunViewParams[] = chunkArray(rows.map(r => r.ID)).map(chunk => ({
      EntityName: JEL_ENTITY,
      ExtraFilter: `JournalEntryID IN (${chunk.map(id => `'${id}'`).join(',')})`,
      Fields: ['ID', 'JournalEntryID', 'GLAccountID', 'DebitAmount', 'CreditAmount'],
      ResultType: 'simple',
      BypassCache: true,
      IgnoreMaxRows: true,
    }));
    const lineResults = await runViewsBatch(p, lineQueries, contextUser);
    for (const lineRes of lineResults) {
      for (const l of (lineRes.Results ?? []) as Array<{ ID: string; JournalEntryID: string; GLAccountID: string; DebitAmount: number | null; CreditAmount: number | null }>) {
        allCandidateLines.push(l);
        amountByJE.set(l.JournalEntryID, Math.round(((amountByJE.get(l.JournalEntryID) ?? 0) + (l.DebitAmount ?? 0)) * 100) / 100);
      }
    }
  }

  // Net exactly what a build of the INCLUDED set would net (grouped per company like the build).
  const includedLinesRaw = includedRows.length > 0
    ? allCandidateLines.filter(l => included.has(l.JournalEntryID))
    : [];
  const dimsByLine = includedLinesRaw.length > 0
    ? await loadDimensionsByLine(includedLinesRaw.map(l => l.ID), contextUser, p)
    : new Map<string, DimRef[]>();
  const lines: NettableLine[] = includedLinesRaw.map(l => ({
    companyId: companyByJE.get(l.JournalEntryID.toLowerCase()) ?? '',
    glAccountId: l.GLAccountID,
    debit: l.DebitAmount ?? 0,
    credit: l.CreditAmount ?? 0,
    dims: dimsByLine.get(l.ID) ?? [],
  }));
  const groups = NetLines(lines);
  const { totalDebits, totalCredits } = summaryTotals(groups);
  const gross = grossTotals(lines);

  // Batch the 3 independent trailing preview reads (affected GL accounts, before-posting-start count,
  // after-posting-date held-back entries) in ONE RunViews round-trip.
  const trailingQueries: RunViewParams[] = [];
  const glIds = [...new Set(groups.map(g => g.glAccountId))];
  const glChunks = glIds.length > 0 ? chunkArray(glIds) : [];
  const glStartIdx = trailingQueries.length;
  for (const chunk of glChunks) {
    trailingQueries.push({
      EntityName: GL_ENTITY,
      ExtraFilter: `ID IN (${chunk.map(id => `'${id}'`).join(',')})`,
      Fields: ['ID', 'Code', 'Name'],
      ResultType: 'simple',
      BypassCache: true,
      IgnoreMaxRows: true,
    });
  }
  const beforeStartIdx = filter.postingStart.length > 0 ? trailingQueries.length : -1;
  if (beforeStartIdx >= 0) {
    trailingQueries.push({
      EntityName: JE_ENTITY,
      ExtraFilter: `${filter.criteria.join(' AND ')} AND NOT (${filter.postingStart.join(' AND ')})`,
      ResultType: 'count_only',
      BypassCache: true,
    });
  }
  const afterPostingIdx = filter.afterPostingDate ? trailingQueries.length : -1;
  if (afterPostingIdx >= 0 && filter.afterPostingDate) {
    trailingQueries.push({
      EntityName: JE_ENTITY,
      ExtraFilter: [...filter.afterPostingDate, ...filter.postingStart, ...filter.approval].join(' AND '),
      OrderBy: 'EffectiveDate ASC, EntryNumber ASC',
      Fields: ['ID', 'EntryNumber', 'EffectiveDate', 'EntryTypeID', 'CompanyID', 'Description'],
      MaxRows: AFTER_POSTING_DATE_LIST_LIMIT,
      ResultType: 'simple',
      BypassCache: true,
    });
  }

  const trailingResults = await runViewsBatch(p, trailingQueries, contextUser);

  const glById = new Map<string, { ID: string; Code: string; Name: string }>();
  for (let i = 0; i < glChunks.length; i++) {
    for (const g of (trailingResults[glStartIdx + i]?.Results ?? []) as Array<{ ID: string; Code: string; Name: string }>) {
      glById.set(g.ID.toLowerCase(), g);
    }
  }
  const affectedAccounts = buildAffectedAccounts(groups, glById);

  let beforePostingStartCount = 0;
  if (beforeStartIdx >= 0) {
    const beforeRes = trailingResults[beforeStartIdx];
    if (!beforeRes?.Success) {
      throw new Error(`Could not count the entries dated before the posting start dates for the batch preview: ${beforeRes?.ErrorMessage ?? 'unknown error'}`);
    }
    beforePostingStartCount = beforeRes.TotalRowCount ?? 0;
  }

  let afterPosting: { AfterPostingDateCount: number; AfterPostingDateEntries: JournalEntryBatchHeldBackEntry[] } = {
    AfterPostingDateCount: 0,
    AfterPostingDateEntries: [],
  };
  if (afterPostingIdx >= 0) {
    const list = trailingResults[afterPostingIdx];
    if (!list?.Success) {
      throw new Error(`Could not load the entries dated after the posting date for the batch preview: ${list?.ErrorMessage ?? 'unknown error'}`);
    }
    const afterRows = (list.Results ?? []) as Array<{ ID: string; EntryNumber: string; EffectiveDate: string; EntryTypeID: string; CompanyID: string; Description: string | null }>;
    afterPosting = {
      AfterPostingDateCount: Math.max(list.TotalRowCount ?? 0, afterRows.length),
      AfterPostingDateEntries: afterRows.slice(0, AFTER_POSTING_DATE_LIST_LIMIT).map(r => ({
        ID: r.ID,
        EntryNumber: r.EntryNumber,
        EffectiveDate: new Date(r.EffectiveDate),
        EntryTypeCode: codeByTypeId.get(r.EntryTypeID?.toLowerCase()) ?? '',
        CompanyID: r.CompanyID,
        Description: r.Description,
        Reason: AfterPostingDateReason(ToCalendarDay(r.EffectiveDate) ?? String(r.EffectiveDate), filter.postingDay),
      })),
    };
  }

  return {
    Candidates: rows.map(r => ({
      ID: r.ID,
      EntryNumber: r.EntryNumber,
      EffectiveDate: new Date(r.EffectiveDate),
      EntryTypeCode: codeByTypeId.get(r.EntryTypeID?.toLowerCase()) ?? '',
      CompanyID: r.CompanyID,
      Description: r.Description,
      Amount: amountByJE.get(r.ID) ?? 0,
      LinkedEntity: r.LinkedEntity,
      LinkedRecordID: r.LinkedRecordID,
    })),
    AffectedAccounts: affectedAccounts,
    TotalDebits: totalDebits,
    TotalCredits: totalCredits,
    GrossDebits: gross.grossDebits,
    GrossCredits: gross.grossCredits,
    PerCompany: perCompanySubtotals(groups),
    OutOfOrderSkipCount: outOfOrderSkipCount(rows, included),
    BeforePostingStartCount: beforePostingStartCount,
    AwaitingApprovalCount: matching.length - rows.length,
    ...afterPosting,
  };
}

/** Build the affected-accounts summary rows from netted groups and resolved GL accounts. */
function buildAffectedAccounts(
  groups: NetGroup[],
  glById: ReadonlyMap<string, { ID: string; Code: string; Name: string }>,
): AffectedAccount[] {
  const byAccount = new Map<string, AffectedAccount>();
  for (const g of groups) {
    const key = g.glAccountId.toLowerCase();
    const gl = glById.get(key);
    const row = byAccount.get(key) ?? { GLAccountID: g.glAccountId, Code: gl?.Code ?? '', Name: gl?.Name ?? '', CompanyIDs: [], Debit: 0, Credit: 0 };
    if (!row.CompanyIDs.includes(g.companyId)) row.CompanyIDs.push(g.companyId);
    if (g.side === 'Debit') row.Debit = Math.round((row.Debit + g.net) * 100) / 100;
    else row.Credit = Math.round((row.Credit - g.net) * 100) / 100;
    byAccount.set(key, row);
  }
  return [...byAccount.values()];
}
