/**
 * JournalEntryBatchOperations — the batch build / review / approve / reject / regenerate / dispatch surface,
 * as code-only Remote Operations.
 *
 * This CONSOLIDATES what used to be a hand-written GraphQL resolver + client pair
 * (BatchDispatchResolver in @mj-biz-apps/accounting-server + BatchDispatchClient in the Angular
 * package) onto MJ's Remote Operations stack — the same primitive as
 * Accounting.CreateJournalEntry/CreateJournalEntries. The rule (reaffirmed by the four-surface
 * doctrine): creating, approving, regenerating and canceling a batch are engine + transaction
 * based, the stack for every custom process that enforces constraints. Every batch action runs the batching engine
 * server-side, so remote ops (the 4th client surface) are the sanctioned way to invoke them from
 * the UI; one call site works both in-process and over GraphQL via `RouteOperation`.
 *
 *   Accounting.BuildJournalEntryBatch            → buildJournalEntryBatch(...)      one single-company batch (D7), or the
 *                                                            all-pending sweep when CompanyID is omitted
 *   Accounting.RegenerateJournalEntryBatch       → regenerateJournalEntryBatch(...) rebuild a Pending batch in place; empty → cancel + throw
 *   Accounting.DispatchJournalEntryBatch         → sendJournalEntryBatch(...)       Approved|Failed→Sent→Posted via AccountingERPEngine (AM-4 account numbers);
 *                                                            from Failed it is the retry, reusing the batch's approval (#145); every
 *                                                            send checks the ERP first, ConfirmNotAlreadyPostedInERP overriding a
 *                                                            lookup that cannot settle it (#182)
 *   Accounting.DispatchApprovedJournalEntryBatches → dispatchApprovedJournalEntryBatches(...) every Approved batch through
 *                                                            sendJournalEntryBatch, one at a time; per-batch outcomes (golive #451)
 *   Accounting.ResumeJournalEntryBatchPosting    → resumeJournalEntryBatchPosting(...) finish a Posted batch's Batched→GLPosted flip; NO ERP call (#145)
 *   Accounting.GetStrandedJournalEntries         → findStrandedJournalEntries(...)  read-only: Failed / partly-flipped Posted batches holding entries (#145)
 *   Accounting.RecordJournalEntryBatchDecision   → recordJournalEntryBatchDecision (gate.recordDecision + approveJournalEntryBatch | cancelJournalEntryBatch) (in-app CFO approve/reject;
 *                                                            the cancel requires the rejection this records first, #233)
 *   Accounting.GetJournalEntryBatchApprovalState → gate.assertApproved probe (read-only: is this batch dispatchable?)
 *   Accounting.ArchiveJournalEntryBatch          → batch.Archive(reason)             terminal close with NO ERP call; members stay locked (#214)
 *   Accounting.CancelJournalEntryBatch           → cancelJournalEntryBatch(...)     Pending|Approved|Failed→Cancelled; members return to the
 *                                                            candidate pool, Reason required (Pending: CFO or builder, golive #302;
 *                                                            #183: Approved|Failed by CFO or approver; ConfirmNotAlreadyPostedInERP from Failed)
 *
 * These are thin by design — every rule (netting, the one-transaction build incl. the approval
 * Task + ApprovalTaskID stamp (D10 rev. 2026-07-29), the CFO precondition, EmptyJournalEntryBatchError) lives
 * in JournalEntryBatchEngine/TasksAppApprovalGate and is tested there. The operation's only jobs are:
 * marshal the input, pick the right engine entry point, and pass the request's provider through so
 * writes land on the caller's transaction-capable provider.
 *
 * CONNECTS TO:
 *   ENGINE: ./JournalEntryBatchEngine (buildJournalEntryBatch · regenerateJournalEntryBatch · sendJournalEntryBatch · approveJournalEntryBatch · cancelJournalEntryBatch)
 *   GATE:   ./TasksAppApprovalGate (the bizapps-tasks-backed CFO gate; provider-injected)
 */
import { BaseRemotableOperation, IMetadataProvider, LogError, UserInfo } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import {
  buildJournalEntryBatch,
  buildJournalEntryBatchFromExplicitIds,
  buildJournalEntryBatchFromView,
  previewBatch,
  regenerateJournalEntryBatch,
  sendJournalEntryBatch,
  ErpPostingUnconfirmedError,
  resumeJournalEntryBatchPosting,
  findStrandedJournalEntries,
  findPendingRecognitionEntriesForBatch,
  cancelJournalEntryBatch,
  pendingCompanies,
  EmptyJournalEntryBatchError,
  type JournalEntryBatchTargetSystem,
  type BuildJournalEntryBatchResult,
  type BuildJournalEntryBatchOptions,
  type JournalEntryBatchPreviewResult,
  type StrandedJournalEntryBatch,
  type ErpPostingUnconfirmedKind,
} from './JournalEntryBatchEngine.js';
import { dispatchApprovedJournalEntryBatches, type ApprovedBatchDispatchOutcome } from './ApprovedBatchDispatch.js';
import { JournalEntryBatchEntityServer } from './JournalEntryBatchEntityServer.js';
import { TasksAppApprovalGate } from './TasksAppApprovalGate.js';
import { recordJournalEntryBatchDecision } from './JournalEntryBatchTaskDecision.js';
import { ResolvePersonIDForUser } from './person-user-link.js';
import { requireSqlGuid } from './SqlGuards.js';
import { requireDateBound } from './BusinessDay.js';
import { UserCanOperateJournalEntryBatches } from '@mj-biz-apps/accounting-engine-base';
import {
  IsTaskDecisionOutcomeCode,
  TaskDecisionOutcomeCodes,
  type TaskDecisionOutcomeCode,
} from '@mj-biz-apps/tasks-core';

const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';

/**
 * Refuse a caller who does not hold the batch-operator Authorization (#448), before anything is read.
 * Build, Regenerate, Dispatch and Resume change what reaches the ERP, so beyond entity permissions they need
 * the Finance role's grant. Archive does not call this: `Archive()` applies its own rule, which lets the
 * company's CFO archive without the grant (golive #325). Checked inside the operation,
 * where the request's provider (and its Authorization catalog) is in hand, as ClearFinanceException does.
 * The scheduled build and auto-post call the engine directly, not these operations, so they are unaffected.
 */
function requireBatchOperator(user: UserInfo, provider: IMetadataProvider, action: string): void {
  if (UserCanOperateJournalEntryBatches(user, provider.Authorizations)) return;
  throw new Error(`You don't have permission to ${action}. This is limited to the Finance role.`);
}

// ─── Accounting.PreviewJournalEntryBatch + Accounting.BuildJournalEntryBatch ─────────────────────────

/** The workspace criteria panel, on the wire. Dates are ISO strings; everything else optional. */
export interface JournalEntryBatchCriteriaInput {
  /** `YYYY-MM-DD`, or an ISO datetime WITH an offset. Every cutoff is a whole DAY, INCLUSIVE of it
   *  (EffectiveDate is a DATE column): a date-only value is that day; a datetime resolves to the
   *  BUSINESS day it falls on. Anything else is refused with an error naming the field. */
  Cutoff?: string | null;
  /** Optional lower bound, same shapes and resolution as `Cutoff`; omit for the standard
   *  oldest-forward flow. */
  StartDate?: string | null;
  /** Omit/empty = all companies (each still builds its OWN single-company batch, D7). */
  CompanyIDs?: string[] | null;
  /** JournalEntryType CODES (issue #24 vocabulary). Omit/empty = all non-summary types. */
  EntryTypeCodes?: string[] | null;
  /** JournalEntryType CODES to EXCLUDE (e.g. ['RevenueRecognition']). Omit/empty = no exclusions. */
  ExcludeEntryTypeCodes?: string[] | null;
  /** The batch's PostingDate — the journal date the ERP receives (golive #315). Same shapes as
   *  `Cutoff`; omit for today's business day. Never before a selected entry,
   *  and it bounds the candidate pool like a cutoff does. */
  PostingDate?: string | null;
}

/**
 * The strings travel to the engine AS STRINGS: their shape is what says whether a value is a day or
 * an instant. Parsing to a `Date` here would lose that — `2026-09-30T19:00:00-05:00` is UTC midnight
 * and would read as 1 October (golive #168). Validated here so a bad value fails at the boundary.
 */
function toOptions(input: JournalEntryBatchCriteriaInput | undefined): BuildJournalEntryBatchOptions {
  return {
    cutoff: input?.Cutoff ? requireDateBound(input.Cutoff, 'Batch criteria Cutoff') : null,
    startDate: input?.StartDate ? requireDateBound(input.StartDate, 'Batch criteria StartDate') : null,
    companyIds: input?.CompanyIDs?.length ? input.CompanyIDs : null,
    entryTypeCodes: input?.EntryTypeCodes?.length ? input.EntryTypeCodes : null,
    excludeEntryTypeCodes: input?.ExcludeEntryTypeCodes?.length ? input.ExcludeEntryTypeCodes : null,
    postingDate: input?.PostingDate ? requireDateBound(input.PostingDate, 'Batch PostingDate') : null,
  };
}

export interface PreviewJournalEntryBatchInput extends JournalEntryBatchCriteriaInput {
  /**
   * The operator's ticked selection. Omit (or null) to preview the whole candidate pool. Supplying
   * it is what makes the summary/totals/out-of-order warning reflect the include/exclude state.
   *
   * An EMPTY array means "nothing is ticked" and is honoured as such — it is not the same as
   * omitting the field. Collapsing the two netted the whole pool behind a header that said nothing
   * was included, so the numbers contradicted the selection (#193).
   */
  IncludedJournalEntryIDs?: string[] | null;
}

/**
 * Read-only preview of what a build would produce — the canonical remote-op case:
 * an in-memory server computation invoked from the UI. Runs the SAME filter/order/
 * netting machinery as the build, so it cannot drift from what the build actually does.
 */
@RegisterClass(BaseRemotableOperation, 'Accounting.PreviewJournalEntryBatch')
export class PreviewJournalEntryBatchOperation extends BaseRemotableOperation<PreviewJournalEntryBatchInput, JournalEntryBatchPreviewResult> {
  public readonly OperationKey = 'Accounting.PreviewJournalEntryBatch';
  public readonly RequiredScope = 'accounting:read';

  protected async InternalExecute(input: PreviewJournalEntryBatchInput, provider: IMetadataProvider, user: UserInfo): Promise<JournalEntryBatchPreviewResult> {
    const included = input?.IncludedJournalEntryIDs ? new Set(input.IncludedJournalEntryIDs) : undefined;
    return previewBatch(toOptions(input), user, provider, included);
  }
}

export interface BuildJournalEntryBatchInput extends JournalEntryBatchCriteriaInput {
  TargetSystem: JournalEntryBatchTargetSystem;
  /**
   * Source. 'Standard' (default) = the criteria-driven sweep — one single-company batch per
   * company with candidates (an explicit CompanyID narrows it to that company, loudly). 'View' =
   * a saved MJ User View snapshot (requires ViewID). 'Explicit' = exactly these ids (the
   * workspace's include/exclude build; requires JournalEntryIDs).
   */
  Source?: 'Standard' | 'View' | 'Explicit';
  /**
   * Standard-source narrowing: build ONE batch for this company (EmptyJournalEntryBatchError surfaces loudly).
   * Omit for the sweep.
   */
  CompanyID?: string | null;
  /** Required when Source='View'. */
  ViewID?: string | null;
  /** Required when Source='Explicit'. */
  JournalEntryIDs?: string[] | null;
}

export interface BuildJournalEntryBatchOutput {
  /** One entry per batch built (any source can build several — one per company, D7). */
  Batches: BuildJournalEntryBatchResult[];
  /** True when the sweep found no company with anything to batch (a sweep over nothing is not an error). */
  NothingToBatch: boolean;
}

@RegisterClass(BaseRemotableOperation, 'Accounting.BuildJournalEntryBatch')
export class BuildJournalEntryBatchOperation extends BaseRemotableOperation<BuildJournalEntryBatchInput, BuildJournalEntryBatchOutput> {
  public readonly OperationKey = 'Accounting.BuildJournalEntryBatch';
  public readonly RequiredScope = 'accounting:write';

  protected async InternalExecute(input: BuildJournalEntryBatchInput, provider: IMetadataProvider, user: UserInfo): Promise<BuildJournalEntryBatchOutput> {
    requireBatchOperator(user, provider, 'build journal entry batches');
    if (!input?.TargetSystem) throw new Error('The batch was not built: no target ERP was given.');
    const gate = new TasksAppApprovalGate(provider);
    const options = toOptions(input);
    const source = input.Source ?? 'Standard';

    switch (source) {
      case 'View': {
        if (!input.ViewID) throw new Error('The batch was not built: no view was chosen to pick entries from.');
        const batches = await buildJournalEntryBatchFromView(input.ViewID, input.TargetSystem, user.ID, user, provider, gate, options);
        return { Batches: batches, NothingToBatch: false };
      }
      case 'Explicit': {
        if (!input.JournalEntryIDs?.length) throw new Error('The batch was not built: no journal entries were chosen.');
        const batches = await buildJournalEntryBatchFromExplicitIds(input.JournalEntryIDs, input.TargetSystem, user.ID, user, provider, gate, options.postingDate);
        return { Batches: batches, NothingToBatch: false };
      }
      case 'Standard': {
        if (input.CompanyID) {
          // Explicit company: EmptyJournalEntryBatchError propagates — the caller asked for THIS build and
          // must hear loudly that there was nothing to batch. (Boundary validation: the id reaches
          // the engine's candidate SQL filter — a UUID or nothing.)
          requireSqlGuid(input.CompanyID, 'BuildJournalEntryBatch: CompanyID');
          const result = await buildJournalEntryBatch(input.CompanyID, input.TargetSystem, user.ID, user, provider, gate, options);
          return { Batches: [result], NothingToBatch: false };
        }
        // Sweep: one batch per company with candidates; a company that nets to zero is skipped.
        const batches: BuildJournalEntryBatchResult[] = [];
        for (const companyId of await pendingCompanies(user, provider, options)) {
          try {
            batches.push(await buildJournalEntryBatch(companyId, input.TargetSystem, user.ID, user, provider, gate, options));
          } catch (e) {
            if (e instanceof EmptyJournalEntryBatchError) continue;
            throw e;
          }
        }
        return { Batches: batches, NothingToBatch: batches.length === 0 };
      }
      default:
        // Total today; the default keeps it total if the union ever widens.
        throw new Error(`The batch was not built: '${source}' is not a known way to pick entries.`);
    }
  }
}

// ─── Accounting.RegenerateJournalEntryBatch ──────────────────────────────────────────────

export interface RegenerateJournalEntryBatchInput { JournalEntryBatchID: string; TargetSystem: JournalEntryBatchTargetSystem }

@RegisterClass(BaseRemotableOperation, 'Accounting.RegenerateJournalEntryBatch')
export class RegenerateJournalEntryBatchOperation extends BaseRemotableOperation<RegenerateJournalEntryBatchInput, BuildJournalEntryBatchResult> {
  public readonly OperationKey = 'Accounting.RegenerateJournalEntryBatch';
  public readonly RequiredScope = 'accounting:write';

  protected async InternalExecute(input: RegenerateJournalEntryBatchInput, provider: IMetadataProvider, user: UserInfo): Promise<BuildJournalEntryBatchResult> {
    requireBatchOperator(user, provider, 'regenerate journal entry batches');
    if (!input?.JournalEntryBatchID) throw new Error('The batch was not rebuilt: no batch was given.');
    requireSqlGuid(input.JournalEntryBatchID, 'RegenerateJournalEntryBatch');
    if (!input?.TargetSystem) throw new Error('The batch was not rebuilt: no target ERP was given.');
    // A re-gather to NOTHING cancels the batch and throws EmptyJournalEntryBatchError (surfaced to the caller
    // as a failed operation with that message) — never a silent empty batch.
    return regenerateJournalEntryBatch(input.JournalEntryBatchID, input.TargetSystem, user, provider);
  }
}

// ─── Accounting.DispatchJournalEntryBatch ────────────────────────────────────────────────

export interface DispatchJournalEntryBatchInput {
  JournalEntryBatchID: string;
  /**
   * The caller checked the ERP and the batch number has not posted. Needed only when the pre-flight
   * lookup cannot settle it — see sendJournalEntryBatch.
   */
  ConfirmNotAlreadyPostedInERP?: boolean;
}
export interface DispatchJournalEntryBatchOutput {
  Status: string;
  ExternalJournalEntryBatchRef: string | null;
  /**
   * Set when a Failed retry was refused because the ERP lookup could not settle whether the batch
   * already posted: why, for the operator to check before retrying with `ConfirmNotAlreadyPostedInERP`.
   */
  ConfirmationRequired?: string;
  /** Why the lookup could not settle it; `Mismatch` needs the most care — see ErpPostingUnconfirmedKind. */
  ConfirmationKind?: ErpPostingUnconfirmedKind;
}

/**
 * Dispatch an Approved batch to the ERP, or retry a Failed one. The gate and the engine's
 * sendable-status check block anything else; a retry re-runs both, so it needs no second approval.
 * Every send first asks the ERP what it holds under the batch's number: a matching posting is recorded
 * as this batch's instead of being sent again, and `ConfirmNotAlreadyPostedInERP` overrides a lookup
 * that cannot settle it (see sendJournalEntryBatch). A send the ERP rejects returns normally with
 * `Status: 'Failed'`. The engine resolves the gate, the ERP poster and the lookup itself (#233).
 */
@RegisterClass(BaseRemotableOperation, 'Accounting.DispatchJournalEntryBatch')
export class DispatchJournalEntryBatchOperation extends BaseRemotableOperation<DispatchJournalEntryBatchInput, DispatchJournalEntryBatchOutput> {
  public readonly OperationKey = 'Accounting.DispatchJournalEntryBatch';
  public readonly RequiredScope = 'accounting:post';

  protected async InternalExecute(input: DispatchJournalEntryBatchInput, provider: IMetadataProvider, user: UserInfo): Promise<DispatchJournalEntryBatchOutput> {
    requireBatchOperator(user, provider, 'send journal entry batches');
    if (!input?.JournalEntryBatchID) throw new Error('The batch was not sent: no batch was given.');
    requireSqlGuid(input.JournalEntryBatchID, 'DispatchJournalEntryBatch');
    try {
      const batch = await sendJournalEntryBatch(input.JournalEntryBatchID, user, {
        provider,
        confirmNotAlreadyPostedInERP: input.ConfirmNotAlreadyPostedInERP === true,
      });
      return { Status: batch.Status, ExternalJournalEntryBatchRef: batch.ExternalJournalEntryBatchRef ?? null };
    } catch (e) {
      // An answer for the operator, not a failure of the call: the batch is untouched and still Failed.
      if (e instanceof ErpPostingUnconfirmedError) return { Status: 'Failed', ExternalJournalEntryBatchRef: null, ConfirmationRequired: e.Reason, ConfirmationKind: e.Kind };
      throw e;
    }
  }
}

// ─── Accounting.DispatchApprovedJournalEntryBatches ──────────────────────────────────────

export interface DispatchApprovedJournalEntryBatchesInput {
  /** Send only these companies' Approved batches. Omit or empty for every company. */
  CompanyIDs?: string[] | null;
}

/** One batch's outcome, for the Batches page's result list. */
export interface DispatchApprovedJournalEntryBatchOutcome {
  JournalEntryBatchID: string;
  JournalEntryBatchNumber: string;
  CompanyID: string;
  Company: string | null;
  /** The batch's status after the send, or the status it was left at. */
  Status: string;
  /** True when the batch is recorded Posted after the run. */
  Posted: boolean;
  /** Why the batch did not post, or what happened to it instead. Null when this run posted it. */
  Message: string | null;
}

export interface DispatchApprovedJournalEntryBatchesOutput {
  Batches: DispatchApprovedJournalEntryBatchOutcome[];
  PostedCount: number;
}

/** The operation's wire shape for one outcome; the message says what the operator needs to know. */
function toOutcomeWire(o: ApprovedBatchDispatchOutcome): DispatchApprovedJournalEntryBatchOutcome {
  const posted = o.status === 'Posted';
  const message = o.takenByAnotherSend ? `Another send took this batch first; it is now ${o.status}.`
    : posted ? null
    : o.error ?? `The batch did not post; it is ${o.status}.`;
  return {
    JournalEntryBatchID: o.batchId,
    JournalEntryBatchNumber: o.batchNumber,
    CompanyID: o.companyId,
    Company: o.company,
    Status: o.status,
    Posted: posted,
    Message: message,
  };
}

/**
 * Send every Approved batch to its ERP now, one at a time, through the same send as the per-batch
 * Dispatch button (bc-aidp-next-golive#451): the Batches page's "Send approved batches" button. The
 * hourly job runs the same selection and send as the system user through the
 * `Accounting.DispatchApprovedJournalEntryBatches` action; this operation is the person's way in, so
 * it requires the batch-operator Authorization (the Finance role), checked before any batch is read.
 * One batch failing does not stop the rest; each batch's outcome is returned. Failed batches are not
 * retried: each needs the operator's ERP check first.
 */
@RegisterClass(BaseRemotableOperation, 'Accounting.DispatchApprovedJournalEntryBatches')
export class DispatchApprovedJournalEntryBatchesOperation extends BaseRemotableOperation<DispatchApprovedJournalEntryBatchesInput, DispatchApprovedJournalEntryBatchesOutput> {
  public readonly OperationKey = 'Accounting.DispatchApprovedJournalEntryBatches';
  public readonly RequiredScope = 'accounting:post';

  protected async InternalExecute(input: DispatchApprovedJournalEntryBatchesInput, provider: IMetadataProvider, user: UserInfo): Promise<DispatchApprovedJournalEntryBatchesOutput> {
    requireBatchOperator(user, provider, 'send approved journal entry batches');
    const companyIds = input?.CompanyIDs?.length ? input.CompanyIDs : null;
    const outcomes = await dispatchApprovedJournalEntryBatches({ targetSystem: null, companyIds }, user, provider);
    const batches = outcomes.map(toOutcomeWire);
    return { Batches: batches, PostedCount: batches.filter(b => b.Posted).length };
  }
}

// ─── Accounting.ResumeJournalEntryBatchPosting ───────────────────────────────────────────

export interface ResumeJournalEntryBatchPostingInput { JournalEntryBatchID: string }
export interface ResumeJournalEntryBatchPostingOutput { Status: string; JournalEntriesPosted: number }

/**
 * Finish the Batched→GLPosted flip of a batch the ERP already accepted (#145). Makes NO ERP call —
 * re-dispatching a Posted batch would duplicate the ERP journal, which is why this is its own verb.
 */
@RegisterClass(BaseRemotableOperation, 'Accounting.ResumeJournalEntryBatchPosting')
export class ResumeJournalEntryBatchPostingOperation extends BaseRemotableOperation<ResumeJournalEntryBatchPostingInput, ResumeJournalEntryBatchPostingOutput> {
  public readonly OperationKey = 'Accounting.ResumeJournalEntryBatchPosting';
  public readonly RequiredScope = 'accounting:post';

  protected async InternalExecute(input: ResumeJournalEntryBatchPostingInput, provider: IMetadataProvider, user: UserInfo): Promise<ResumeJournalEntryBatchPostingOutput> {
    requireBatchOperator(user, provider, 'resume sending journal entry batches');
    if (!input?.JournalEntryBatchID) throw new Error('Posting was not resumed: no batch was given.');
    requireSqlGuid(input.JournalEntryBatchID, 'ResumeJournalEntryBatchPosting');
    const { batch, journalEntriesPosted } = await resumeJournalEntryBatchPosting(input.JournalEntryBatchID, user, provider);
    return { Status: batch.Status, JournalEntriesPosted: journalEntriesPosted };
  }
}

// ─── Accounting.GetStrandedJournalEntries ────────────────────────────────────────────────

export interface GetStrandedJournalEntriesOutput { Batches: StrandedJournalEntryBatch[]; JournalEntryCount: number }

/** Read-only: which batches hold entries at Batched that nothing will move without an operator (#145). */
@RegisterClass(BaseRemotableOperation, 'Accounting.GetStrandedJournalEntries')
export class GetStrandedJournalEntriesOperation extends BaseRemotableOperation<Record<string, never>, GetStrandedJournalEntriesOutput> {
  public readonly OperationKey = 'Accounting.GetStrandedJournalEntries';
  public readonly RequiredScope = 'accounting:read';

  protected async InternalExecute(_input: Record<string, never>, provider: IMetadataProvider, user: UserInfo): Promise<GetStrandedJournalEntriesOutput> {
    const batches = await findStrandedJournalEntries(user, provider);
    return { Batches: batches, JournalEntryCount: batches.reduce((n, b) => n + b.journalEntryCount, 0) };
  }
}

// ─── Accounting.RecordJournalEntryBatchDecision ──────────────────────────────────────────

/**
 * The in-app CFO decision outcomes — tasks-core's set, not a copy of it.
 *
 * This was an independently-declared union plus a hand-written `Set` of the same three literals.
 * Both compiled cleanly against a widened `TaskDecisionOutcomeCode`, so an outcome added in
 * bizapps-tasks would have been rejected here as invalid while every type still checked.
 */
export type JournalEntryBatchDecisionOutcome = TaskDecisionOutcomeCode;

export interface RecordJournalEntryBatchDecisionInput {
  JournalEntryBatchID: string;
  Decision: JournalEntryBatchDecisionOutcome;
  Notes?: string | null;
  /** Optional YYYY-MM-DD posting date confirmed or updated when approving an On Hold batch (golive #567). */
  PostingDate?: string | null;
}
export interface RecordJournalEntryBatchDecisionOutput { Recorded: true }

/**
 * Record an in-app CFO approve/reject decision against the batch's approval Task. An approval also
 * flips the batch Pending|On Hold→Approved (content freeze + dispatchable); a rejection cancels the batch
 * and returns its journal entries to the candidate pool (a reject has a visible financial effect,
 * not a dead no-op). The rejection's notes become the batch's CancelReason. The gate refuses a
 * decision on a batch that is no longer Pending/On Hold, or rejection notes longer than CancelReason holds,
 * before writing it to the Task, so the Task cannot record an outcome the batch then refuses (#306, #307).
 */
@RegisterClass(BaseRemotableOperation, 'Accounting.RecordJournalEntryBatchDecision')
export class RecordJournalEntryBatchDecisionOperation extends BaseRemotableOperation<RecordJournalEntryBatchDecisionInput, RecordJournalEntryBatchDecisionOutput> {
  public readonly OperationKey = 'Accounting.RecordJournalEntryBatchDecision';
  public readonly RequiredScope = 'accounting:write';

  protected async InternalExecute(input: RecordJournalEntryBatchDecisionInput, provider: IMetadataProvider, user: UserInfo): Promise<RecordJournalEntryBatchDecisionOutput> {
    if (!input?.JournalEntryBatchID) throw new Error('The decision was not recorded: no batch was given.');
    // Boundary validation: this id reaches SQL predicates (Task Link resolution) — a UUID or nothing.
    requireSqlGuid(input.JournalEntryBatchID, 'RecordBatchDecision');
    if (!IsTaskDecisionOutcomeCode(input?.Decision)) {
      throw new Error(`The decision was not recorded: '${input?.Decision}' is not a valid decision. Use one of: ${TaskDecisionOutcomeCodes.join(', ')}.`);
    }
    const personId = await this.resolveCurrentPersonId(user, provider);
    // Records the decision, then approves or cancels the batch, under the batch's decision lock: closing
    // the Task also runs the task type's hook, which finds the batch decided and does nothing (#468).
    await recordJournalEntryBatchDecision(
      input.JournalEntryBatchID,
      input.Decision,
      personId,
      input.Notes ?? undefined,
      user,
      provider,
      input.PostingDate ?? null,
    );
    return { Recorded: true };
  }

  /**
   * The current MJ user's bizapps-common Person ID (the user's People link, else Person.LinkedUserID),
   * so the recorded decision is attributed to the right approver Person. Undefined when no Person is
   * linked or the lookup fails (the gate's RecordDecision treats DecidedByPersonID as optional).
   */
  private async resolveCurrentPersonId(user: UserInfo, provider: IMetadataProvider): Promise<string | undefined> {
    try {
      return (await ResolvePersonIDForUser(user, provider, user)) ?? undefined;
    } catch {
      return undefined;
    }
  }
}

// ─── Accounting.GetJournalEntryBatchApprovalState ────────────────────────────────────────

export interface GetJournalEntryBatchApprovalStateInput { JournalEntryBatchID: string }
export interface GetJournalEntryBatchApprovalStateOutput { Approved: boolean; Reason?: string }

/** Read-only probe: is this batch approved to dispatch? Drives the UI's Dispatch-button enable state. */
@RegisterClass(BaseRemotableOperation, 'Accounting.GetJournalEntryBatchApprovalState')
export class GetJournalEntryBatchApprovalStateOperation extends BaseRemotableOperation<GetJournalEntryBatchApprovalStateInput, GetJournalEntryBatchApprovalStateOutput> {
  public readonly OperationKey = 'Accounting.GetJournalEntryBatchApprovalState';
  public readonly RequiredScope = 'accounting:read';

  protected async InternalExecute(input: GetJournalEntryBatchApprovalStateInput, provider: IMetadataProvider, user: UserInfo): Promise<GetJournalEntryBatchApprovalStateOutput> {
    if (!input?.JournalEntryBatchID) throw new Error('Cannot check the approval: no batch was given.');
    // Boundary validation: this id reaches SQL predicates (Task Link resolution) — a UUID or nothing.
    // Validated HERE (not just in the gate) so a malformed id fails the operation loudly instead of
    // being folded into the try/catch below as "not approved".
    requireSqlGuid(input.JournalEntryBatchID, 'GetBatchApprovalState');
    // assertApproved throws when not approved — turn that into a boolean for the UI.
    try {
      await new TasksAppApprovalGate(provider).assertApproved(input.JournalEntryBatchID, user);
      return { Approved: true };
    } catch (notApproved) {
      return { Approved: false, Reason: notApproved instanceof Error ? notApproved.message : String(notApproved) };
    }
  }
}

// ─── Accounting.ArchiveJournalEntryBatch ─────────────────────────────────────────────────

export interface ArchiveJournalEntryBatchInput { JournalEntryBatchID: string; Reason: string }
export interface ArchiveJournalEntryBatchOutput { Status: string; ArchivedAt: string | null }

/**
 * Archive a batch that must never post to the ERP (golive #214). Terminal, makes NO ERP call, and
 * leaves the member journal entries locked at `Batched` — the opposite of a reject/cancel, which
 * returns them to the candidate pool. The legal-from statuses, the required reason and who may
 * archive (#448, golive #325) are the entity's invariants (JournalEntryBatchEntityServer.Archive);
 * this operation only marshals.
 */
@RegisterClass(BaseRemotableOperation, 'Accounting.ArchiveJournalEntryBatch')
export class ArchiveJournalEntryBatchOperation extends BaseRemotableOperation<ArchiveJournalEntryBatchInput, ArchiveJournalEntryBatchOutput> {
  public readonly OperationKey = 'Accounting.ArchiveJournalEntryBatch';
  public readonly RequiredScope = 'accounting:write';

  protected async InternalExecute(input: ArchiveJournalEntryBatchInput, provider: IMetadataProvider, user: UserInfo): Promise<ArchiveJournalEntryBatchOutput> {
    if (!input?.JournalEntryBatchID) throw new Error('The batch was not archived: no batch was given.');
    requireSqlGuid(input.JournalEntryBatchID, 'ArchiveJournalEntryBatch');
    if (!input?.Reason?.trim()) throw new Error('The batch was not archived: a reason is required, because it is the only record of why this batch will never post.');

    const batch = await provider.GetEntityObject<JournalEntryBatchEntityServer>(BATCH_ENTITY, user);
    if (!(await batch.Load(input.JournalEntryBatchID))) throw new Error(`The batch was not archived: batch ${input.JournalEntryBatchID} was not found.`);
    await batch.Archive(input.Reason, user);
    return { Status: batch.Status, ArchivedAt: batch.ArchivedAt?.toISOString() ?? null };
  }
}

// ─── Accounting.CancelJournalEntryBatch ──────────────────────────────────────────────────

export interface CancelJournalEntryBatchInput {
  JournalEntryBatchID: string;
  /** Required: the only record of why the batch was cancelled. */
  Reason?: string | null;
  /** Required `true` to cancel a Failed batch: the caller checked the ERP and the batch number has not posted. */
  ConfirmNotAlreadyPostedInERP?: boolean;
}
export interface CancelJournalEntryBatchOutput {
  Status: string;
  CancelledAt: string | null;
  /**
   * Set, with the batch untouched, when a Failed cancel was refused because the ERP lookup could not
   * settle whether the batch already posted (#207): why, for the operator to check before cancelling
   * again with `ConfirmNotAlreadyPostedInERP`. A lookup that FOUND the posting refuses outright.
   */
  ConfirmationRequired?: string;
  /** Which way the lookup could not settle it; `Mismatch` is most likely this batch, already posted. */
  ConfirmationKind?: ErpPostingUnconfirmedKind;
}

/**
 * Cancel a Pending, Approved or Failed batch and return its journal entries to the candidate pool —
 * the correction path for a wrong batch, as opposed to Archive, which keeps the entries locked for
 * good. Before approval (golive #302) the company's CFO or the batch's builder may cancel, and the
 * approval Task is closed; past approval (#183) the CFO or the batch's approver may. A CFO rejecting
 * a Pending batch uses RecordJournalEntryBatchDecision instead, so the decision is recorded.
 * Who may cancel, the required reason and the ERP confirmation
 * are enforced by the engine, the gate and the entity; the engine resolves the gate and the ERP
 * lookup itself (#233). This operation only marshals. A Failed cancel undone because the ERP posted
 * the batch while it ran (#215) throws JournalEntryBatchPostedDuringCancelError, whose message says
 * the batch is now recorded Posted; one refused because a posting that does not match appeared throws
 * JournalEntryBatchMismatchDuringCancelError, and the batch stays Failed.
 */
@RegisterClass(BaseRemotableOperation, 'Accounting.CancelJournalEntryBatch')
export class CancelJournalEntryBatchOperation extends BaseRemotableOperation<CancelJournalEntryBatchInput, CancelJournalEntryBatchOutput> {
  public readonly OperationKey = 'Accounting.CancelJournalEntryBatch';
  public readonly RequiredScope = 'accounting:write';

  protected async InternalExecute(input: CancelJournalEntryBatchInput, provider: IMetadataProvider, user: UserInfo): Promise<CancelJournalEntryBatchOutput> {
    if (!input?.JournalEntryBatchID) throw new Error('The batch was not cancelled: no batch was given.');
    requireSqlGuid(input.JournalEntryBatchID, 'CancelJournalEntryBatch');
    try {
      const batch = await cancelJournalEntryBatch(input.JournalEntryBatchID, user, provider, {
        reason: input.Reason ?? null,
        confirmNotAlreadyPostedInERP: input.ConfirmNotAlreadyPostedInERP === true,
      });
      return { Status: batch.Status, CancelledAt: batch.CancelledAt?.toISOString() ?? null };
    } catch (e) {
      // An answer for the operator, not a failure of the call: the batch is untouched and still Failed.
      if (e instanceof ErpPostingUnconfirmedError) return { Status: 'Failed', CancelledAt: null, ConfirmationRequired: e.Reason, ConfirmationKind: e.Kind };
      throw e;
    }
  }
}

// ─── Accounting.HoldJournalEntryBatch (golive #567) ─────────────────────────────────────

export interface HoldJournalEntryBatchInput { JournalEntryBatchID: string; Reason: string }
export interface HoldJournalEntryBatchOutput {
  Status: string;
  HeldAt: string | null;
  PendingRecognitionCount: number;
  PendingRecognitionWarning: string | null;
}

/**
 * Place a Pending or Approved batch On Hold with a required reason (golive #567).
 * Entries stay locked in the batch; dispatch and automated approval skip it. Also checks for
 * pending RevenueRecognition entries tied to orders in this batch and returns a warning if any exist.
 */
@RegisterClass(BaseRemotableOperation, 'Accounting.HoldJournalEntryBatch')
export class HoldJournalEntryBatchOperation extends BaseRemotableOperation<HoldJournalEntryBatchInput, HoldJournalEntryBatchOutput> {
  public readonly OperationKey = 'Accounting.HoldJournalEntryBatch';
  public readonly RequiredScope = 'accounting:write';

  protected async InternalExecute(input: HoldJournalEntryBatchInput, provider: IMetadataProvider, user: UserInfo): Promise<HoldJournalEntryBatchOutput> {
    if (!input?.JournalEntryBatchID) throw new Error('The batch was not placed on hold: no batch was given.');
    requireSqlGuid(input.JournalEntryBatchID, 'HoldJournalEntryBatch');
    if (!input?.Reason?.trim()) throw new Error('The batch was not placed on hold: a reason is required.');

    const batch = await provider.GetEntityObject<JournalEntryBatchEntityServer>(BATCH_ENTITY, user);
    if (!(await batch.Load(input.JournalEntryBatchID))) throw new Error(`The batch was not placed on hold: batch ${input.JournalEntryBatchID} was not found.`);
    await batch.Hold(input.Reason, user);
    let pendingRec: { count: number; warning: string | null } = { count: 0, warning: null };
    try {
      pendingRec = await findPendingRecognitionEntriesForBatch(batch.ID, user, provider);
    } catch (e) {
      LogError(
        `Accounting.HoldJournalEntryBatch: batch ${batch.ID} is On Hold, but checking pending recognition entries failed: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
    return {
      Status: batch.Status,
      HeldAt: batch.HeldAt?.toISOString() ?? null,
      PendingRecognitionCount: pendingRec.count,
      PendingRecognitionWarning: pendingRec.warning,
    };
  }
}

// ─── Accounting.ReleaseJournalEntryBatchHold (golive #567) ───────────────────────────────

export interface ReleaseJournalEntryBatchHoldInput { JournalEntryBatchID: string; Reason?: string | null }
export interface ReleaseJournalEntryBatchHoldOutput { Status: string }

/** Release an On Hold batch back to Pending (golive #567). Allowed for the company approver or builder. */
@RegisterClass(BaseRemotableOperation, 'Accounting.ReleaseJournalEntryBatchHold')
export class ReleaseJournalEntryBatchHoldOperation extends BaseRemotableOperation<ReleaseJournalEntryBatchHoldInput, ReleaseJournalEntryBatchHoldOutput> {
  public readonly OperationKey = 'Accounting.ReleaseJournalEntryBatchHold';
  public readonly RequiredScope = 'accounting:write';

  protected async InternalExecute(input: ReleaseJournalEntryBatchHoldInput, provider: IMetadataProvider, user: UserInfo): Promise<ReleaseJournalEntryBatchHoldOutput> {
    if (!input?.JournalEntryBatchID) throw new Error('The batch hold was not released: no batch was given.');
    requireSqlGuid(input.JournalEntryBatchID, 'ReleaseJournalEntryBatchHold');

    const batch = await provider.GetEntityObject<JournalEntryBatchEntityServer>(BATCH_ENTITY, user);
    if (!(await batch.Load(input.JournalEntryBatchID))) throw new Error(`The batch hold was not released: batch ${input.JournalEntryBatchID} was not found.`);
    await batch.ReleaseHold(input.Reason ?? null, user);
    return { Status: batch.Status };
  }
}

// ─── Accounting.UnarchiveJournalEntryBatch (golive #567) ─────────────────────────────────

export interface UnarchiveJournalEntryBatchInput { JournalEntryBatchID: string; Reason: string }
export interface UnarchiveJournalEntryBatchOutput { Status: string }

/** Return an Archived batch back to Pending with a required reason (golive #567 decision #5). */
@RegisterClass(BaseRemotableOperation, 'Accounting.UnarchiveJournalEntryBatch')
export class UnarchiveJournalEntryBatchOperation extends BaseRemotableOperation<UnarchiveJournalEntryBatchInput, UnarchiveJournalEntryBatchOutput> {
  public readonly OperationKey = 'Accounting.UnarchiveJournalEntryBatch';
  public readonly RequiredScope = 'accounting:write';

  protected async InternalExecute(input: UnarchiveJournalEntryBatchInput, provider: IMetadataProvider, user: UserInfo): Promise<UnarchiveJournalEntryBatchOutput> {
    if (!input?.JournalEntryBatchID) throw new Error('The batch was not unarchived: no batch was given.');
    requireSqlGuid(input.JournalEntryBatchID, 'UnarchiveJournalEntryBatch');
    if (!input?.Reason?.trim()) throw new Error('The batch was not unarchived: a reason is required.');

    const batch = await provider.GetEntityObject<JournalEntryBatchEntityServer>(BATCH_ENTITY, user);
    if (!(await batch.Load(input.JournalEntryBatchID))) throw new Error(`The batch was not unarchived: batch ${input.JournalEntryBatchID} was not found.`);
    await batch.Unarchive(input.Reason, user);
    return { Status: batch.Status };
  }
}

/**
 * Tree-shaking anchor — called from the app's server bootstrap so the `@RegisterClass`
 * registrations are retained and the operations stay resolvable by key.
 */
export function LoadJournalEntryBatchOperations(): void {
  // intentionally empty
}
