/**
 * JournalEntryBatchDispatchClient — a thin, strongly-typed wrapper over the batch Remote Operations
 * (`Accounting.BuildJournalEntryBatch` / `Accounting.RegenerateJournalEntryBatch` / `Accounting.DispatchJournalEntryBatch` /
 * `Accounting.RecordJournalEntryBatchDecision` / `Accounting.GetJournalEntryBatchApprovalState` /
 * `Accounting.ArchiveJournalEntryBatch` / `Accounting.CancelJournalEntryBatch` / `Accounting.ResumeJournalEntryBatchPosting` /
 * `Accounting.GetStrandedJournalEntries` / `Accounting.DispatchApprovedJournalEntryBatches`).
 *
 * Deliberately NOT a hand-written GraphQL client (the old shape, which talked to the deleted
 * BatchDispatchResolver): batch actions run the batching engine server-side, so they travel MJ's
 * Remote Operations stack — `provider.RouteOperation(key, input)` marshals them over the generic
 * ExecuteRemoteOperation mutation. This file exists only to give components typed inputs and the
 * legacy result shapes they already bind to; it holds NO logic (four-surface doctrine:
 * the UI calls remote ops + prebuilt queries — nothing else).
 *
 * Error contract (unchanged): each method catches/logs and returns a `{ Success: false,
 * ErrorMessage }`-shaped result rather than throwing — the UI renders a friendly message without
 * try/catch around every call.
 */
import { LogError } from '@memberjunction/core';
import { GraphQLDataProvider } from '@memberjunction/graphql-dataprovider';

// ─── Wire shapes of the Remote Operation outputs (kept local — the ops live in the server-only
// @mj-biz-apps/accounting-core-entities-server package, which the browser cannot import) ─────────

/** One built batch, as `Accounting.BuildJournalEntryBatch`/`RegenerateJournalEntryBatch` return it. */
interface BuildJournalEntryBatchResultWire {
  batchId: string;
  summaryJournalEntryId: string;
  summaryLineCount: number;
  totalDebits: number;
  totalCredits: number;
  jeCount: number;
  approvalTaskId: string | null;
}

interface BuildJournalEntryBatchOutputWire {
  Batches: BuildJournalEntryBatchResultWire[];
  NothingToBatch: boolean;
}

/** Keep in sync with `ErpPostingUnconfirmedKind` in CoreEntitiesServer's JournalEntryBatchEngine.ts. */
export type DispatchConfirmationKind = 'Unavailable' | 'Error' | 'Mismatch';
interface DispatchJournalEntryBatchOutputWire {
  Status: string;
  ExternalJournalEntryBatchRef: string | null;
  ConfirmationRequired?: string;
  ConfirmationKind?: DispatchConfirmationKind;
}
interface GetJournalEntryBatchApprovalStateOutputWire { Approved: boolean; Reason?: string }
interface RecordJournalEntryBatchDecisionOutputWire { Recorded: true }
interface ArchiveJournalEntryBatchOutputWire { Status: string; ArchivedAt: string | null }
interface HoldJournalEntryBatchOutputWire {
  Status: string;
  HeldAt: string | null;
  PendingRecognitionCount: number;
  PendingRecognitionWarning: string | null;
}
interface ReleaseJournalEntryBatchHoldOutputWire { Status: string }
interface UnarchiveJournalEntryBatchOutputWire { Status: string }
interface CancelJournalEntryBatchOutputWire {
  Status: string;
  CancelledAt: string | null;
  ConfirmationRequired?: string;
  ConfirmationKind?: DispatchConfirmationKind;
}
interface ResumeJournalEntryBatchPostingOutputWire { Status: string; JournalEntriesPosted: number }

/**
 * One batch's outcome from `Accounting.DispatchApprovedJournalEntryBatches` (bc-aidp-next-golive#451).
 * Keep in sync with `DispatchApprovedJournalEntryBatchOutcome` in CoreEntitiesServer's JournalEntryBatchOperations.ts.
 */
export interface SendApprovedBatchOutcome {
  JournalEntryBatchID: string;
  JournalEntryBatchNumber: string;
  CompanyID: string;
  Company: string | null;
  /** The batch's status after the send, or the status it was left at. */
  Status: string;
  /** True when the batch is recorded Posted. */
  Posted: boolean;
  /** Why the batch did not post, or what happened to it instead. Null when this run posted it. */
  Message: string | null;
}
interface DispatchApprovedJournalEntryBatchesOutputWire { Batches: SendApprovedBatchOutcome[]; PostedCount: number }

/**
 * One batch holding entries at `Batched` that no run will pick up (#145). Keep in sync with
 * `StrandedJournalEntryBatch` in CoreEntitiesServer's JournalEntryBatchEngine.ts: a status or
 * recovery value added there compiles clean here and the page silently drops those rows.
 */
export interface StrandedJournalEntryBatchWire {
  batchId: string;
  batchNumber: string | null;
  batchStatus: 'Failed' | 'Posted';
  journalEntryCount: number;
  recovery: 'Retry' | 'ResumePosting';
}
interface GetStrandedJournalEntriesOutputWire { Batches: StrandedJournalEntryBatchWire[]; JournalEntryCount: number }

// ─── The legacy result shapes the dashboard components bind to (unchanged public API) ────────────

export interface BuildJournalEntryBatchResult {
  Success: boolean;
  JournalEntryBatchID?: string;
  SummaryLineCount: number;
  TotalDebits: number;
  TotalCredits: number;
  JECount: number;
  CompanyCount: number;
  NothingToBatch: boolean;
  ErrorMessage?: string;
}

export interface DispatchJournalEntryBatchResult {
  Success: boolean;
  Status?: string;
  ExternalJournalEntryBatchRef?: string;
  ErrorMessage?: string;
  /** Why a Failed retry was not sent: the ERP lookup could not settle whether the batch already posted. */
  ConfirmationRequired?: string;
  /** Which way it could not settle it. `Mismatch` may be this very batch and needs the most care. */
  ConfirmationKind?: DispatchConfirmationKind;
}

export interface RecordJournalEntryBatchDecisionResult {
  Success: boolean;
  ErrorMessage?: string;
}

export interface ArchiveJournalEntryBatchResult {
  Success: boolean;
  Status?: string;
  ErrorMessage?: string;
}

export interface HoldJournalEntryBatchResult {
  Success: boolean;
  Status?: string;
  HeldAt?: string | null;
  PendingRecognitionCount?: number;
  PendingRecognitionWarning?: string | null;
  ErrorMessage?: string;
}

export interface ReleaseJournalEntryBatchHoldResult {
  Success: boolean;
  Status?: string;
  ErrorMessage?: string;
}

export interface UnarchiveJournalEntryBatchResult {
  Success: boolean;
  Status?: string;
  ErrorMessage?: string;
}

export interface CancelJournalEntryBatchResult {
  Success: boolean;
  Status?: string;
  ErrorMessage?: string;
  /**
   * Why a Failed cancel was not done (#207): the ERP lookup could not settle whether the batch already
   * posted. The batch is untouched; cancel again with the operator's confirmation, or not at all.
   */
  ConfirmationRequired?: string;
  /** Which way it could not settle it. `Mismatch` is most likely this batch, already posted. */
  ConfirmationKind?: DispatchConfirmationKind;
}

export interface ResumeJournalEntryBatchPostingResult {
  Success: boolean;
  JournalEntriesPosted: number;
  ErrorMessage?: string;
}

export interface StrandedJournalEntriesResult {
  Success: boolean;
  Batches: StrandedJournalEntryBatchWire[];
  JournalEntryCount: number;
  ErrorMessage?: string;
}

export interface SendApprovedBatchesResult {
  Success: boolean;
  Batches: SendApprovedBatchOutcome[];
  PostedCount: number;
  ErrorMessage?: string;
}

export interface JournalEntryBatchApprovalState {
  Success: boolean;
  Approved: boolean;
  Reason?: string;
}

/** The CFO decision outcomes the in-app control can record. */
export type JournalEntryBatchDecision = 'Approved' | 'ApprovedWithConditions' | 'Rejected';

export interface BuildJournalEntryBatchOptionsInput {
  TargetSystem: string;
  Cutoff?: string | null;
  StartDate?: string | null;
  CompanyIDs?: string[] | null;
  EntryTypeCodes?: string[] | null;
  ExcludeEntryTypeCodes?: string[] | null;
  /** `YYYY-MM-DD`; omit for today. The journal date the ERP receives (golive #315). */
  PostingDate?: string | null;
  Source?: 'Standard' | 'View' | 'Explicit';
  CompanyID?: string | null;
  ViewID?: string | null;
  JournalEntryIDs?: string[] | null;
}

export interface PreviewJournalEntryBatchOptionsInput {
  Cutoff?: string | null;
  StartDate?: string | null;
  CompanyIDs?: string[] | null;
  EntryTypeCodes?: string[] | null;
  ExcludeEntryTypeCodes?: string[] | null;
  /** `YYYY-MM-DD`; omit for today. Ends the candidate pool like a cutoff (golive #315). */
  PostingDate?: string | null;
  IncludedJournalEntryIDs?: string[] | null;
}

export interface PreviewEntryWire {
  ID: string;
  EntryNumber: string;
  EffectiveDate: string;
  EntryTypeCode: string;
  CompanyID: string;
  Description: string | null;
  Amount: number;
}

export interface PreviewJournalEntryBatchOutputWire {
  Candidates: PreviewEntryWire[];
  TotalDebits: number;
  TotalCredits: number;
  GrossDebits: number;
  GrossCredits: number;
  OutOfOrderSkipCount: number;
  BeforePostingStartCount: number;
  AfterPostingDateCount?: number;
  AfterPostingDateEntries?: HeldBackEntryWire[];
}

/** An entry the preview reports as held back, and why (golive #448). */
export interface HeldBackEntryWire {
  ID: string;
  EntryNumber: string;
  EffectiveDate: string;
  EntryTypeCode: string;
  CompanyID: string;
  Description: string | null;
  Reason: string;
}

export interface PreviewJournalEntryBatchResult {
  Success: boolean;
  Candidates: PreviewEntryWire[];
  /** Netted — what the batch will carry. Lines that cancel within the batch are gone. */
  TotalDebits: number;
  TotalCredits: number;
  /** Before netting — every line of every ticked entry. */
  GrossDebits: number;
  GrossCredits: number;
  /**
   * How many unticked entries are OLDER than the newest ticked one — the entries newer ones
   * would batch ahead of. Surfaced so a caller can warn before building; the build allows it.
   */
  OutOfOrderSkipCount: number;
  /**
   * How many entries the other criteria admit that are dated before their company's posting start
   * date: held back, and left Pending, by every build.
   */
  BeforePostingStartCount: number;
  /**
   * How many entries the other criteria admit that are dated after the posting date (golive #448):
   * held back until a batch posts on or after their date. `AfterPostingDateEntries` lists the oldest.
   */
  AfterPostingDateCount: number;
  AfterPostingDateEntries: HeldBackEntryWire[];
  ErrorMessage?: string;
}

export class JournalEntryBatchDispatchClient {
  private dataProvider: GraphQLDataProvider;

  constructor(dataProvider: GraphQLDataProvider) {
    this.dataProvider = dataProvider;
  }

  /**
   * Build Pending single-company batches from ALL pending JEs (one batch per company with
   * candidates; each build raises + stamps its CFO approval task in the same transaction).
   */
  public async BuildJournalEntryBatch(targetSystemOrOptions: string | BuildJournalEntryBatchOptionsInput): Promise<BuildJournalEntryBatchResult> {
    const empty = { Success: false, SummaryLineCount: 0, TotalDebits: 0, TotalCredits: 0, JECount: 0, CompanyCount: 0, NothingToBatch: false };
    const input: BuildJournalEntryBatchOptionsInput = typeof targetSystemOrOptions === 'string'
      ? { TargetSystem: targetSystemOrOptions }
      : targetSystemOrOptions;
    try {
      const res = await this.dataProvider.RouteOperation<BuildJournalEntryBatchOptionsInput, BuildJournalEntryBatchOutputWire>(
        'Accounting.BuildJournalEntryBatch', input);
      if (!res.Success || !res.Output) return { ...empty, ErrorMessage: res.ErrorMessage ?? 'The server returned no result. Try again; if it keeps happening, please ask your administrator to check the server logs.' };
      return this.toBuildResult(res.Output.Batches, res.Output.NothingToBatch);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      LogError(`JournalEntryBatchDispatchClient.BuildJournalEntryBatch failed: ${msg}`);
      return { ...empty, ErrorMessage: msg };
    }
  }

  /**
   * Preview candidate journal entries that matching options would batch.
   */
  public async PreviewJournalEntryBatch(options?: PreviewJournalEntryBatchOptionsInput): Promise<PreviewJournalEntryBatchResult> {
    try {
      const res = await this.dataProvider.RouteOperation<PreviewJournalEntryBatchOptionsInput, PreviewJournalEntryBatchOutputWire>(
        'Accounting.PreviewJournalEntryBatch', options ?? {});
      if (!res.Success || !res.Output) return { Success: false, Candidates: [], TotalDebits: 0, TotalCredits: 0, GrossDebits: 0, GrossCredits: 0, OutOfOrderSkipCount: 0, BeforePostingStartCount: 0, AfterPostingDateCount: 0, AfterPostingDateEntries: [], ErrorMessage: res.ErrorMessage ?? 'The server returned no result. Try again; if it keeps happening, please ask your administrator to check the server logs.' };
      return {
        Success: true,
        Candidates: res.Output.Candidates ?? [],
        TotalDebits: res.Output.TotalDebits ?? 0,
        TotalCredits: res.Output.TotalCredits ?? 0,
        GrossDebits: res.Output.GrossDebits ?? 0,
        GrossCredits: res.Output.GrossCredits ?? 0,
        OutOfOrderSkipCount: res.Output.OutOfOrderSkipCount ?? 0,
        BeforePostingStartCount: res.Output.BeforePostingStartCount ?? 0,
        AfterPostingDateCount: res.Output.AfterPostingDateCount ?? 0,
        AfterPostingDateEntries: res.Output.AfterPostingDateEntries ?? [],
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      LogError(`JournalEntryBatchDispatchClient.PreviewJournalEntryBatch failed: ${msg}`);
      return { Success: false, Candidates: [], TotalDebits: 0, TotalCredits: 0, GrossDebits: 0, GrossCredits: 0, OutOfOrderSkipCount: 0, BeforePostingStartCount: 0, AfterPostingDateCount: 0, AfterPostingDateEntries: [], ErrorMessage: msg };
    }
  }

  /**
   * Regenerate an OPEN (Pending) batch: unlock its current JEs, re-gather ALL current candidates
   * (everything unbatched Pending, incl. any added since), and rebuild the summary on the same
   * batch. Only Pending batches; a re-gather to nothing cancels the batch (surfaced as an error).
   */
  public async RegenerateJournalEntryBatch(batchID: string, targetSystem: string): Promise<BuildJournalEntryBatchResult> {
    const empty = { Success: false, SummaryLineCount: 0, TotalDebits: 0, TotalCredits: 0, JECount: 0, CompanyCount: 0, NothingToBatch: false };
    try {
      const res = await this.dataProvider.RouteOperation<{ JournalEntryBatchID: string; TargetSystem: string }, BuildJournalEntryBatchResultWire>(
        'Accounting.RegenerateJournalEntryBatch', { JournalEntryBatchID: batchID, TargetSystem: targetSystem });
      if (!res.Success || !res.Output) return { ...empty, ErrorMessage: res.ErrorMessage ?? 'The server returned no result. Try again; if it keeps happening, please ask your administrator to check the server logs.' };
      return this.toBuildResult([res.Output], false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      LogError(`JournalEntryBatchDispatchClient.RegenerateJournalEntryBatch failed: ${msg}`);
      return { ...empty, ErrorMessage: msg };
    }
  }

  /**
   * Dispatch an Approved batch to the ERP, or retry a Failed one (reusing its approval). The server
   * checks the ERP for the batch's number first. When that check cannot settle whether a Failed batch
   * already posted, the retry is not sent and `ConfirmationRequired` says why; retry with
   * `confirmNotAlreadyPostedInERP` once the operator has checked. `Success` means the call ran, not
   * that the ERP accepted — read `Status`, which is `'Failed'` when the ERP rejected the journal.
   */
  public async DispatchJournalEntryBatch(batchID: string, confirmNotAlreadyPostedInERP = false): Promise<DispatchJournalEntryBatchResult> {
    try {
      const res = await this.dataProvider.RouteOperation<{ JournalEntryBatchID: string; ConfirmNotAlreadyPostedInERP: boolean }, DispatchJournalEntryBatchOutputWire>(
        'Accounting.DispatchJournalEntryBatch', { JournalEntryBatchID: batchID, ConfirmNotAlreadyPostedInERP: confirmNotAlreadyPostedInERP });
      if (!res.Success || !res.Output) return { Success: false, ErrorMessage: res.ErrorMessage ?? 'The server returned no result. Try again; if it keeps happening, please ask your administrator to check the server logs.' };
      return {
        Success: true,
        Status: res.Output.Status,
        ExternalJournalEntryBatchRef: res.Output.ExternalJournalEntryBatchRef ?? undefined,
        ConfirmationRequired: res.Output.ConfirmationRequired,
        ConfirmationKind: res.Output.ConfirmationKind,
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      LogError(`JournalEntryBatchDispatchClient.DispatchJournalEntryBatch failed: ${msg}`);
      return { Success: false, ErrorMessage: msg };
    }
  }

  /**
   * Send every Approved batch to its ERP now, one at a time, through the same send as
   * `DispatchJournalEntryBatch` (bc-aidp-next-golive#451). Omit `companyIds` for every company.
   * `Success` means the run happened; each batch's own result is in `Batches`, and one batch failing
   * does not stop the rest.
   */
  public async DispatchApprovedJournalEntryBatches(companyIds?: string[]): Promise<SendApprovedBatchesResult> {
    try {
      const res = await this.dataProvider.RouteOperation<{ CompanyIDs: string[] | null }, DispatchApprovedJournalEntryBatchesOutputWire>(
        'Accounting.DispatchApprovedJournalEntryBatches', { CompanyIDs: companyIds?.length ? companyIds : null });
      if (!res.Success || !res.Output) return { Success: false, Batches: [], PostedCount: 0, ErrorMessage: res.ErrorMessage ?? 'The server returned no result. Try again; if it keeps happening, please ask your administrator to check the server logs.' };
      return { Success: true, Batches: res.Output.Batches ?? [], PostedCount: res.Output.PostedCount ?? 0 };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      LogError(`JournalEntryBatchDispatchClient.DispatchApprovedJournalEntryBatches failed: ${msg}`);
      return { Success: false, Batches: [], PostedCount: 0, ErrorMessage: msg };
    }
  }

  /** Record an in-app CFO approve/reject decision on the batch's approval Task. */
  public async RecordDecision(batchID: string, decision: JournalEntryBatchDecision, notes?: string, postingDate?: string): Promise<RecordJournalEntryBatchDecisionResult> {
    try {
      const payload: { JournalEntryBatchID: string; Decision: JournalEntryBatchDecision; Notes: string | null; PostingDate?: string | null } = {
        JournalEntryBatchID: batchID,
        Decision: decision,
        Notes: notes ?? null,
      };
      if (postingDate) payload.PostingDate = postingDate;
      const res = await this.dataProvider.RouteOperation<typeof payload, RecordJournalEntryBatchDecisionOutputWire>(
        'Accounting.RecordJournalEntryBatchDecision', payload);
      if (!res.Success) return { Success: false, ErrorMessage: res.ErrorMessage ?? 'The server returned no result. Try again; if it keeps happening, please ask your administrator to check the server logs.' };
      return { Success: true };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      LogError(`JournalEntryBatchDispatchClient.RecordDecision failed: ${msg}`);
      return { Success: false, ErrorMessage: msg };
    }
  }

  /** Place a Pending or Approved batch On Hold with a required reason (golive #567). */
  public async HoldBatch(batchID: string, reason: string): Promise<HoldJournalEntryBatchResult> {
    try {
      const res = await this.dataProvider.RouteOperation<{ JournalEntryBatchID: string; Reason: string }, HoldJournalEntryBatchOutputWire>(
        'Accounting.HoldJournalEntryBatch', { JournalEntryBatchID: batchID, Reason: reason });
      if (!res.Success || !res.Output) return { Success: false, ErrorMessage: res.ErrorMessage ?? 'The server returned no result. Try again; if it keeps happening, please ask your administrator to check the server logs.' };
      return {
        Success: true,
        Status: res.Output.Status,
        HeldAt: res.Output.HeldAt,
        PendingRecognitionCount: res.Output.PendingRecognitionCount,
        PendingRecognitionWarning: res.Output.PendingRecognitionWarning,
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      LogError(`JournalEntryBatchDispatchClient.HoldBatch failed: ${msg}`);
      return { Success: false, ErrorMessage: msg };
    }
  }

  /** Release an On Hold batch back to Pending (golive #567). */
  public async ReleaseBatchHold(batchID: string, reason?: string): Promise<ReleaseJournalEntryBatchHoldResult> {
    try {
      const res = await this.dataProvider.RouteOperation<{ JournalEntryBatchID: string; Reason: string | null }, ReleaseJournalEntryBatchHoldOutputWire>(
        'Accounting.ReleaseJournalEntryBatchHold', { JournalEntryBatchID: batchID, Reason: reason ?? null });
      if (!res.Success || !res.Output) return { Success: false, ErrorMessage: res.ErrorMessage ?? 'The server returned no result. Try again; if it keeps happening, please ask your administrator to check the server logs.' };
      return { Success: true, Status: res.Output.Status };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      LogError(`JournalEntryBatchDispatchClient.ReleaseBatchHold failed: ${msg}`);
      return { Success: false, ErrorMessage: msg };
    }
  }

  /** Return an Archived batch back to Pending with a required reason (golive #567). */
  public async UnarchiveBatch(batchID: string, reason: string): Promise<UnarchiveJournalEntryBatchResult> {
    try {
      const res = await this.dataProvider.RouteOperation<{ JournalEntryBatchID: string; Reason: string }, UnarchiveJournalEntryBatchOutputWire>(
        'Accounting.UnarchiveJournalEntryBatch', { JournalEntryBatchID: batchID, Reason: reason });
      if (!res.Success || !res.Output) return { Success: false, ErrorMessage: res.ErrorMessage ?? 'The server returned no result. Try again; if it keeps happening, please ask your administrator to check the server logs.' };
      return { Success: true, Status: res.Output.Status };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      LogError(`JournalEntryBatchDispatchClient.UnarchiveBatch failed: ${msg}`);
      return { Success: false, ErrorMessage: msg };
    }
  }

  /**
   * Archive a batch that must never post to the ERP (#214). Terminal, makes NO ERP call, and leaves
   * the batch's journal entries locked — unlike a Reject, which returns them to the candidate pool.
   */
  public async ArchiveBatch(batchID: string, reason: string): Promise<ArchiveJournalEntryBatchResult> {
    try {
      const res = await this.dataProvider.RouteOperation<{ JournalEntryBatchID: string; Reason: string }, ArchiveJournalEntryBatchOutputWire>(
        'Accounting.ArchiveJournalEntryBatch', { JournalEntryBatchID: batchID, Reason: reason });
      if (!res.Success || !res.Output) return { Success: false, ErrorMessage: res.ErrorMessage ?? 'The server returned no result. Try again; if it keeps happening, please ask your administrator to check the server logs.' };
      return { Success: true, Status: res.Output.Status };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      LogError(`JournalEntryBatchDispatchClient.ArchiveBatch failed: ${msg}`);
      return { Success: false, ErrorMessage: msg };
    }
  }

  /**
   * Cancel a Pending (golive #302), Approved or Failed (#183) batch and return its journal entries to
   * the candidate pool — the opposite of Archive, which keeps them locked. The server requires a reason
   * and decides who may cancel; a Pending batch's approval request is closed. A Failed batch may
   * already be in the ERP, so the server looks its number up first (#207): a posting it finds refuses
   * the cancel (an error); nothing found lets it through; otherwise it answers `ConfirmationRequired`,
   * and the caller sends `confirmNotAlreadyPostedInERP` only once the operator has checked. The server
   * looks again before the cancel commits (#215); a posting found then undoes the cancel, records the
   * batch Posted and comes back as an error saying so; a new posting that does not match undoes it,
   * leaves the batch Failed and comes back as an error saying to investigate it.
   */
  public async CancelBatch(batchID: string, reason: string, confirmNotAlreadyPostedInERP = false): Promise<CancelJournalEntryBatchResult> {
    try {
      const res = await this.dataProvider.RouteOperation<{ JournalEntryBatchID: string; Reason: string; ConfirmNotAlreadyPostedInERP: boolean }, CancelJournalEntryBatchOutputWire>(
        'Accounting.CancelJournalEntryBatch', { JournalEntryBatchID: batchID, Reason: reason, ConfirmNotAlreadyPostedInERP: confirmNotAlreadyPostedInERP });
      if (!res.Success || !res.Output) return { Success: false, ErrorMessage: res.ErrorMessage ?? 'The server returned no result. Try again; if it keeps happening, please ask your administrator to check the server logs.' };
      return {
        Success: true,
        Status: res.Output.Status,
        ConfirmationRequired: res.Output.ConfirmationRequired,
        ConfirmationKind: res.Output.ConfirmationKind,
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      LogError(`JournalEntryBatchDispatchClient.CancelBatch failed: ${msg}`);
      return { Success: false, ErrorMessage: msg };
    }
  }

  /**
   * Finish a Posted batch's Batched→GLPosted flip (#145). Makes NO ERP call — the ERP already holds
   * this journal, which is why a Posted batch is never re-dispatched.
   */
  public async ResumeJournalEntryBatchPosting(batchID: string): Promise<ResumeJournalEntryBatchPostingResult> {
    try {
      const res = await this.dataProvider.RouteOperation<{ JournalEntryBatchID: string }, ResumeJournalEntryBatchPostingOutputWire>(
        'Accounting.ResumeJournalEntryBatchPosting', { JournalEntryBatchID: batchID });
      if (!res.Success || !res.Output) return { Success: false, JournalEntriesPosted: 0, ErrorMessage: res.ErrorMessage ?? 'The server returned no result. Try again; if it keeps happening, please ask your administrator to check the server logs.' };
      return { Success: true, JournalEntriesPosted: res.Output.JournalEntriesPosted };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      LogError(`JournalEntryBatchDispatchClient.ResumeJournalEntryBatchPosting failed: ${msg}`);
      return { Success: false, JournalEntriesPosted: 0, ErrorMessage: msg };
    }
  }

  /** Read-only: batches holding entries at Batched that no scheduled run or build will pick up (#145). */
  public async GetStrandedJournalEntries(): Promise<StrandedJournalEntriesResult> {
    try {
      const res = await this.dataProvider.RouteOperation<Record<string, never>, GetStrandedJournalEntriesOutputWire>(
        'Accounting.GetStrandedJournalEntries', {});
      if (!res.Success || !res.Output) return { Success: false, Batches: [], JournalEntryCount: 0, ErrorMessage: res.ErrorMessage ?? 'The server returned no result. Try again; if it keeps happening, please ask your administrator to check the server logs.' };
      return { Success: true, Batches: res.Output.Batches ?? [], JournalEntryCount: res.Output.JournalEntryCount ?? 0 };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      LogError(`JournalEntryBatchDispatchClient.GetStrandedJournalEntries failed: ${msg}`);
      return { Success: false, Batches: [], JournalEntryCount: 0, ErrorMessage: msg };
    }
  }

  /** Read-only: is this batch approved to dispatch? Drives the Dispatch button's enabled state. */
  public async GetApprovalState(batchID: string): Promise<JournalEntryBatchApprovalState> {
    try {
      const res = await this.dataProvider.RouteOperation<{ JournalEntryBatchID: string }, GetJournalEntryBatchApprovalStateOutputWire>(
        'Accounting.GetJournalEntryBatchApprovalState', { JournalEntryBatchID: batchID });
      if (!res.Success || !res.Output) return { Success: false, Approved: false, Reason: res.ErrorMessage ?? 'The server returned no result. Try again; if it keeps happening, please ask your administrator to check the server logs.' };
      return { Success: true, Approved: res.Output.Approved, Reason: res.Output.Reason };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      LogError(`JournalEntryBatchDispatchClient.GetApprovalState failed: ${msg}`);
      return { Success: false, Approved: false, Reason: msg };
    }
  }

  /** Collapse one-or-many per-company build results into the legacy aggregate shape. */
  private toBuildResult(batches: BuildJournalEntryBatchResultWire[], nothingToBatch: boolean): BuildJournalEntryBatchResult {
    return {
      Success: true,
      NothingToBatch: nothingToBatch,
      JournalEntryBatchID: batches.length === 1 ? batches[0].batchId : undefined,
      SummaryLineCount: batches.reduce((s, b) => s + b.summaryLineCount, 0),
      TotalDebits: batches.reduce((s, b) => s + b.totalDebits, 0),
      TotalCredits: batches.reduce((s, b) => s + b.totalCredits, 0),
      JECount: batches.reduce((s, b) => s + b.jeCount, 0),
      CompanyCount: batches.length,
    };
  }
}
