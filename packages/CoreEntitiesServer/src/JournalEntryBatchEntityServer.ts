/**
 * Server-side subclass of JournalEntryBatch — the batch's OWN invariants + owned collections
 * (enriched 2026-07-29: rules that touch only the batch belong on its BaseEntity subclass).
 *
 * WHAT LIVES HERE (single-aggregate concerns):
 *   - JournalEntryBatchNumber: atomic counter sproc on first save.
 *   - Lifecycle: born Pending; the legal status-transition graph; Approved, Archived, Cancelled,
 *     Sent and Posted are reached only through this class's verbs (Approve, Archive, Cancel,
 *     SaveDispatchTransition), and the audit fields (who and when) are written only by them (#447, #451).
 *   - Read-only hydration (JE.Lines-style): `Members` (the locked member JEs) and
 *     `SummaryJournalEntry` — so consumers (dispatch, UI, tests) stop hand-rolling RunViews.
 *   - Cross-record coherence (ValidateAsync): on the Pending→Approved transition, the control
 *     totals must foot against the summary JE's lines and TotalEntries must equal the member
 *     count — the approver signs those numbers, so they must be true at the moment they become
 *     load-bearing. (Trigger 50023 covers the summary POINTER; this covers the TOTALS.)
 *   - The approved-content seal (#183): Pending→Approved writes `ApprovedContentHash`, a SHA-256 of
 *     what the approver signed; `CheckControlTotalCoherence` recomputes and compares it at dispatch.
 *   - `Cancel()`: reverse a Pending, Approved or Failed batch — delete the summary JE, return the
 *     member JEs to the candidate pool, mark Cancelled — in ONE provider transaction. The member
 *     unlock is the batch releasing ITS OWN locks (the reversible Batched→Pending transition the
 *     DB triggers sanction exactly for this), so it is legitimately batch-owned. Cancel also runs
 *     the cancel's authorization, the Failed batch's ERP lookup and the approval-Task record itself
 *     (#214), resolved through JournalEntryBatchDispatchServices, so no caller can skip them.
 *
 * WHAT DELIBERATELY STAYS IN THE ENGINE (multi-aggregate orchestration — JournalEntryBatchEngine.ts):
 *   build/regenerate (gather candidates → net → create summary → lock N independent JEs → raise
 *   the approval task) and dispatch (gate + ERP poster seam). Those compose MANY aggregates and
 *   run behind Remote Operations per the engine+transaction rule (see JournalEntryBatchOperations.ts).
 */

import { createHash } from 'node:crypto';

import { BaseEntity, DatabaseProviderBase, EntitySaveOptions, IMetadataProvider, IRunViewProvider, LogError, LogStatus, UserInfo, ValidationErrorInfo, ValidationResult } from '@memberjunction/core';
import { RegisterClass, UUIDsEqual } from '@memberjunction/global';
import {
  mjBizAppsAccountingAccountingCompanyProfileEntity,
  mjBizAppsAccountingJournalEntryBatchEntity,
  mjBizAppsAccountingJournalEntryEntity,
  mjBizAppsAccountingJournalEntryLineEntity,
} from '@mj-biz-apps/accounting-entities';
import { FromCalendarDay, IsCalendarDay, ToCalendarDay } from '@mj-biz-apps/common-entities';
import { JournalEntryEntityServer } from './JournalEntryEntityServer.js';

import { JournalEntryBatchDispatchServices } from './JournalEntryBatchDispatchServices.js';
import {
  checkFailedBatchBeforeCancel,
  chunkArray,
  JournalEntryBatchMismatchDuringCancelError,
  JournalEntryBatchPostedDuringCancelError,
  recordFailedBatchPosted,
  type FailedCancelErpCheck,
} from './JournalEntryBatchEngine.js';
import { getNextJournalEntryBatchNumber } from './SequenceService.js';
import { sqlGuidLiteral } from './SqlGuards.js';

const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';
const JE_ENTITY = 'MJ_BizApps_Accounting: Journal Entries';
const JEL_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Lines';
const JELD_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Line Dimensions';

/** Cent-level tolerance — amounts are decimal(18,2). */
const FOOT_TOLERANCE = 0.005;

/**
 * The legal batch status graph (plan §7): Pending → Approved | Cancelled · Approved → Sent |
 * Cancelled · Sent → Posted | Failed · Failed → Sent (retry) | Cancelled · Posted / Cancelled /
 * Archived are terminal. The DB immutability trigger freezes Approved/Sent/Posted/Failed/Archived
 * content but does not police the transition GRAPH itself — that is this entity's always-applies
 * invariant, so a direct client save can never jump Pending→Sent (skip approval) or resurrect a
 * terminal batch.
 *
 * `Archived` (golive #214) is the terminal state for a batch that must NEVER reach the ERP:
 * reachable from Pending, Approved and Failed, it makes no ERP call and — unlike Cancelled —
 * leaves the member entries locked at `Batched`. NOT reachable from `Sent`: a sent batch may
 * still be posting in the ERP, so its outcome is Posted or Failed, never an operator's choice.
 *
 * `Cancelled` from Approved or Failed (#183) is the correction path for a batch whose frozen
 * content is wrong: it releases the members back to the candidate pool so a new batch can be
 * built and approved. Not from `Sent`, for the same reason as Archived.
 */
const LEGAL_TRANSITIONS: Record<string, ReadonlyArray<string>> = {
  Pending: ['Pending', 'On Hold', 'Approved', 'Cancelled', 'Archived'],
  'On Hold': ['On Hold', 'Pending', 'Approved', 'Cancelled', 'Archived'],
  Approved: ['Approved', 'On Hold', 'Sent', 'Cancelled', 'Archived'],
  Sent: ['Sent', 'Posted', 'Failed'],
  Failed: ['Failed', 'Sent', 'Cancelled', 'Archived'],
  Posted: ['Posted'],
  Cancelled: ['Cancelled'],
  Archived: ['Archived', 'Pending'],
};

/** The statuses that may move to `target` — its incoming edges in LEGAL_TRANSITIONS. */
function legalFrom(target: string): string[] {
  return Object.entries(LEGAL_TRANSITIONS)
    .filter(([from, to]) => from !== target && to.includes(target))
    .map(([from]) => from);
}

/** The statuses an operator may archive from — the `→ Archived` edges of LEGAL_TRANSITIONS. */
const ARCHIVABLE_FROM = legalFrom('Archived');

/**
 * The statuses a batch may be cancelled from — the `→ Cancelled` edges of LEGAL_TRANSITIONS. Every one
 * of them is taken only by {@link JournalEntryBatchEntityServer.Cancel} or, for regenerate's empty
 * cancel, {@link JournalEntryBatchEntityServer.CancelAfterTeardown}: cancelling deletes the summary
 * and releases the members (and past approval also runs the ERP check and the approver's
 * authorization), and a plain save that sets Status would skip all of it (#213).
 */
const CANCELLABLE_FROM = legalFrom('Cancelled');

/**
 * The statuses only the dispatch engine writes, through
 * {@link JournalEntryBatchEntityServer.SaveDispatchTransition}: Sent says the ERP is being called,
 * Posted says it accepted the journal.
 */
const DISPATCH_TARGETS: ReadonlyArray<string> = ['Sent', 'Posted'];

/**
 * The batch's audit fields: who built, approved, archived, cancelled or sent it, when, and who
 * attested that a sent batch had not posted before it was cancelled (#451), and why an archived batch
 * will never post: its ArchiveReason is the only record of that. The server writes them,
 * through the build and this class's verbs; a plain save that changes one is refused, so a caller
 * cannot choose who is recorded. They stay API-writable in metadata on purpose: MJ leaves a field
 * with AllowUpdateAPI off out of its create and update procedures, so the server's own stamps
 * would not persist either. `BatchedByUserID` matters beyond the record: the approval and cancel
 * checks read it as the batch's builder.
 */
const AUDIT_FIELDS: ReadonlyArray<string> = [
  'BatchedAt', 'BatchedByUserID',
  'ApprovedAt', 'ApprovedByUserID',
  'ArchiveReason', 'ArchivedAt', 'ArchivedByUserID',
  'CancelReason', 'CancelledAt', 'CancelledByUserID',
  'HoldReason', 'HeldAt', 'HeldByUserID',
  'SentAt', 'SentByUserID',
  'ERPNotPostedConfirmedAt', 'ERPNotPostedConfirmedByUserID',
];

/** A field value as the audit-field check compares it: dates by instant, IDs without case, absent as null. */
function comparableAuditValue(value: Date | string | number | null | undefined): string | number | null {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string') {
    const instant = Date.parse(value);
    return /^\d{4}-\d{2}-\d{2}/.test(value) && !Number.isNaN(instant) ? instant : value.toLowerCase();
  }
  return String(value);
}

/**
 * How a sent batch was established as not posted in the ERP before it was cancelled (#183): the ERP
 * lookup found nothing under its number, or the lookup could not settle it and the canceller attested.
 * Derived from the generated field, never hand-copied.
 */
export type ERPNotPostedBasis = NonNullable<mjBizAppsAccountingJournalEntryBatchEntity['ERPNotPostedBasis']>;

/**
 * Options for {@link JournalEntryBatchEntityServer.Cancel}. A Pending batch the CFO rejected needs
 * neither; any other cancel needs a reason, and only a Failed batch uses the ERP confirmation.
 *
 * Neither can authorize the cancel or stand in for the ERP check: Cancel runs those itself (#214).
 */
export interface JournalEntryBatchCancelOptions {
  /**
   * Why the batch is being cancelled. Required except for a Pending batch whose approval Task records
   * a rejection; from Approved or Failed the database requires it too (CK_JournalEntryBatch_CancelAudit).
   */
  reason?: string | null;
  /**
   * The canceller has checked the ERP and this Failed batch's number has NOT posted there. Cancel
   * looks the number up in the ERP first (#207) and this counts only when that lookup cannot settle
   * it: the ERP offers no lookup, the lookup failed, or the ERP holds something under the number that
   * does not match. It never overrides a matching posting, and it is not needed when the lookup finds
   * nothing. Ignored for a Pending or Approved batch, which has not been sent.
   */
  confirmNotAlreadyPostedInERP?: boolean;
}

/** What {@link JournalEntryBatchEntityServer.Cancel}'s authorization settled, for the cancel's single transaction. */
interface AuthorizedCancel {
  /** How "not posted in the ERP" was established, for a batch that had been sent. */
  erpNotPostedBasis?: ERPNotPostedBasis;
  /** Records the cancel on the approval Task; runs inside the cancel's transaction. */
  record?: () => Promise<void>;
  /** For a Failed batch, the first ERP lookup's answer and the lookup to run again before the cancel commits (#215). */
  erpCheck?: Pick<FailedCancelErpCheck, 'recheck' | 'firstStatus'>;
}

/** One summary line, as the footing check and the seal read it. */
interface SummaryLineContent {
  ID: string;
  GLAccountID: string;
  DebitAmount: number | null;
  CreditAmount: number | null;
}

/** One dimension tag on a summary line, as the seal reads it. */
interface SummaryLineDimensionContent {
  JournalEntryLineID: string;
  DimensionID: string;
  DimensionValueID: string;
}

/** What {@link JournalEntryBatchEntityServer.CheckApprovedContent} found; both empty = unchanged since approval. */
export interface ApprovedContentCheck {
  /** The batch disagrees with itself: footing, member count, summary header, or no summary entry at all. */
  CoherenceProblems: string[];
  /** The content no longer hashes to the seal written at approval. */
  SealProblems: string[];
}

/** Everything the approver signs, read from the database. */
interface ApprovedContent {
  summary: mjBizAppsAccountingJournalEntryEntity;
  lines: SummaryLineContent[];
  dimensions: SummaryLineDimensionContent[];
  /** Member entry IDs, lower-cased, EXCLUDING the summary entry. */
  memberIds: string[];
}

const lowerId = (id: string | null | undefined): string | null => id?.toLowerCase() ?? null;
const money = (amount: number | null | undefined): string => (amount ?? 0).toFixed(2);

@RegisterClass(BaseEntity, BATCH_ENTITY)
export class JournalEntryBatchEntityServer extends mjBizAppsAccountingJournalEntryBatchEntity {

  // `Members` is a READ-ONLY RelatedRecordCollection on the generated class now. It replaces
  // `_members`, a hand-rolled lazy cache with its own forceRefresh flag and its own invalidation —
  // which is `Load(force)` and `IsLoaded` written again, per aggregate. Read-only and OnRemove
  // 'refuse' make the comment this class already carried — "the batch never writes other aggregates"
  // — something the collection enforces rather than something a reader has to honour.
  private _summary: mjBizAppsAccountingJournalEntryEntity | null | undefined = undefined;

  /**
   * Set by {@link MarkBuiltByBatchingProcess}. Transient — never a field, never persisted; it
   * describes THIS in-memory instance's provenance, not the row.
   */
  private _builtByBatchingProcess = false;

  /**
   * Set only while {@link Cancel} or {@link CancelAfterTeardown} is saving the cancel update.
   * Transient, like `_builtByBatchingProcess`: it is what lets a → Cancelled edge through
   * {@link Validate}, so the generic form or the GraphQL update cannot take one on its own.
   */
  private _cancelling = false;

  /**
   * Set only while {@link SaveDispatchTransition} is saving. Transient: it is what lets a → Sent or
   * → Posted edge through {@link Validate}, so only the dispatch engine moves a batch there. A plain
   * save that set Sent and then Posted would record a posting the ERP never received.
   */
  private _dispatching = false;

  /**
   * Set only while {@link Approve} is saving. Transient: it is what lets the Pending → Approved edge
   * through {@link Validate} (#447). Approval follows the approver's recorded decision; a plain save
   * that set Status would record an approval no configured approver made.
   */
  private _approving = false;

  /**
   * Set only while {@link Archive} is saving. Transient: it is what lets a → Archived edge through
   * {@link Validate}, so the archive's authorization and its record on the approval Task cannot be skipped.
   */
  private _archiving = false;

  /**
   * Set only while {@link Hold} or {@link ReleaseHold} is saving. Transient: guards → On Hold and
   * On Hold → Pending transitions (golive #567).
   */
  private _holding = false;

  /**
   * Set only while {@link Unarchive} is saving. Transient: guards Archived → Pending (golive #567).
   */
  private _unarchiving = false;

  /**
   * Declare that the batching process is creating this batch (golive #193).
   *
   * Build is the create verb for a batch: the header, its netted summary journal entry, the lock
   * on every member entry and the CFO approval task are one transaction, and a batch that skipped
   * it is a header with control totals someone typed and nothing underneath. Explorer's generic
   * New form offered exactly that, and the empty Pending batches it left behind were indistinguishable
   * from real ones until someone tried to dispatch them.
   *
   * Called at the engine's single create site. Anything else that saves a NEW batch is rejected by
   * {@link Validate} with a message naming where to go instead.
   */
  public MarkBuiltByBatchingProcess(): void {
    this._builtByBatchingProcess = true;
  }

  /** BaseEntity SKIPS ValidateAsync by default — opt in, or the coherence check never runs on Save. */
  public override get DefaultSkipAsyncValidation(): boolean {
    return false;
  }

  /** The status this record was loaded with, before any unsaved change. */
  private get loadedStatus(): string | undefined {
    return this.GetFieldByName('Status')?.OldValue as string | undefined;
  }

  /** True while an unsaved Pending|On Hold→Approved change is pending on this instance. */
  private get isApproving(): boolean {
    return this.IsSaved && this.Status === 'Approved' && (this.loadedStatus === 'Pending' || this.loadedStatus === 'On Hold');
  }

  override async Save(options?: EntitySaveOptions): Promise<boolean> {
    if (!this.IsSaved && !this.JournalEntryBatchNumber) {
      await this.assignJournalEntryBatchNumber();
    }
    this.stampTransitionAudit();
    // The seal is written by the approval itself, never by a caller: whatever this field held
    // while the batch was Pending is overwritten with the hash of what is actually being approved.
    if (this.isApproving) {
      this.ApprovedContentHash = await this.ComputeApprovedContentHash();
    }
    return super.Save(options);
  }

  /**
   * WHO and WHEN belong to the transition, not the caller. Approve, Archive and Cancel write their own
   * audit fields from the user they act as; a send is stamped here.
   */
  private stampTransitionAudit(): void {
    if (!this.IsSaved || this.Status === this.loadedStatus) return;
    if (this.Status === 'Sent') this.stampSend();
  }

  /**
   * The send audit (#184), stamped on every transition into Sent — a retry included. SendAttemptCount is a version token: the send must
   * come from Approved or Failed and write exactly the loaded count plus one, which is what
   * trg_JournalEntryBatch_SendOnce checks. Of two concurrent sends from the same loaded state, the
   * second save is refused before its ERP call. __mj.RecordChange keeps every earlier SentAt, sender
   * and ErrorMessage.
   */
  private stampSend(): void {
    const loadedCount = (this.GetFieldByName('SendAttemptCount')?.OldValue as number | null | undefined) ?? 0;
    this.SentAt = new Date();
    this.SentByUserID = this.ContextCurrentUser?.ID ?? null;
    this.SendAttemptCount = loadedCount + 1;
  }

  /** Always-applies batch invariants: legal status transitions + the audit fields each transition carries. */
  public override Validate(): ValidationResult {
    const result = super.Validate();
    const fail = (message: string) => {
      result.Success = false;
      result.Errors.push(new ValidationErrorInfo('JournalEntryBatchEntityServer.Validate', message, null));
    };

    for (const message of this.IsSaved ? this.transitionProblems() : this.creationProblems()) fail(message);
    for (const message of this.approvalTaskProblems()) fail(message);
    for (const message of this.auditFieldProblems()) fail(message);

    // Approval audit pair: an Approved batch carries WHO and WHEN, together.
    if (this.Status === 'Approved' && (!this.ApprovedAt || !this.ApprovedByUserID)) {
      fail(`An Approved batch must carry both ApprovedAt and ApprovedByUserID.`);
    }

    // WHO is the user approving (golive #320 §3): an approval cannot be recorded in someone else's
    // name. TasksAppApprovalGate.assertApproved trusts ApprovedByUserID for a decision that names no
    // Person, so a save naming the CFO while signed in as someone else must not land. Checked on the
    // approval edge AND whenever the field itself changes (an Approved batch's approver rewritten),
    // so the entity layer holds without the T-SQL freeze trigger, which PostgreSQL has no copy of.
    // A save that names an approver with no signed-in user fails rather than skipping the check.
    const approverChanged = this.isApproving || !!this.GetFieldByName('ApprovedByUserID')?.Dirty;
    if (approverChanged && this.ApprovedByUserID) {
      const approver = this.ContextCurrentUser?.ID;
      if (!approver) {
        fail(`An approval is recorded in the name of the user approving, but this save has no signed-in user, so ApprovedByUserID ${this.ApprovedByUserID} cannot be checked.`);
      } else if (!UUIDsEqual(this.ApprovedByUserID, approver)) {
        fail(`An approval is recorded in the name of the user approving: ApprovedByUserID must be you, not ${this.ApprovedByUserID}.`);
      }
    }

    // Archive audit triple: an Archived batch says WHY it will never post, plus who and when.
    // Enforced at the DB too (CK_JournalEntryBatch_ArchiveAudit) — the reason is required by #214.
    if (this.Status === 'Archived' && (!this.ArchiveReason?.trim() || !this.ArchivedAt || !this.ArchivedByUserID)) {
      fail(`An Archived batch must carry a non-blank ArchiveReason plus ArchivedAt and ArchivedByUserID.`);
    }

    // Hold audit triple (golive #567): an On Hold batch says why it is held, who put it on hold and when.
    // Enforced at the DB too (CK_JournalEntryBatch_HoldAudit).
    if (this.Status === 'On Hold' && (!this.HoldReason?.trim() || !this.HeldAt || !this.HeldByUserID)) {
      fail(`An On Hold batch must carry a non-blank HoldReason plus HeldAt and HeldByUserID.`);
    }

    // Cancel audit triple, once the batch had been approved: cancelling then discards a summary
    // the approver signed, so it says why. Enforced at the DB too (CK_JournalEntryBatch_CancelAudit).
    if (this.Status === 'Cancelled' && this.ApprovedAt && (!this.CancelReason?.trim() || !this.CancelledAt || !this.CancelledByUserID)) {
      fail(`A batch cancelled after approval must carry a non-blank CancelReason plus CancelledAt and CancelledByUserID.`);
    }

    // ERP-check attestation, once the batch had been sent: it may already be in the ERP, and cancelling
    // releases its entries to post again. Enforced at the DB too (CK_JournalEntryBatch_CancelERPCheck).
    if (this.Status === 'Cancelled' && this.SentAt && (!this.ERPNotPostedConfirmedAt || !this.ERPNotPostedConfirmedByUserID || !this.ERPNotPostedBasis)) {
      fail(`A batch cancelled after it was sent must carry ERPNotPostedConfirmedAt, ERPNotPostedConfirmedByUserID and ERPNotPostedBasis — the record that it had not posted in the ERP, and how that was established.`);
    }

    return result;
  }

  /** A NEW batch: built by the batching process, and born Pending. */
  private creationProblems(): string[] {
    const problems: string[] = [];
    // Build is the create verb — a batch is never a blank record someone fills in (#193).
    if (!this._builtByBatchingProcess) {
      problems.push(
        `A journal entry batch cannot be created directly — it is BUILT from pending journal entries, ` +
          `together with its netted summary entry, the lock on each member entry and the approval task. ` +
          `Use Build JE batch on the Accounting app's Batches page.`,
      );
    }
    // A batch is born Pending — no path creates it mid-lifecycle.
    if (this.Status && this.Status !== 'Pending') {
      problems.push(`A new batch must start as Pending, not '${this.Status}'; its status changes only through the batching process.`);
    }
    return problems;
  }

  /**
   * A SAVED batch: the status change, if any, is an edge of LEGAL_TRANSITIONS — and an edge that only
   * a verb may take comes through that verb, never a plain save.
   */
  private transitionProblems(): string[] {
    const oldStatus = this.loadedStatus;
    if (!oldStatus || this.Status === oldStatus) return [];
    if (!(LEGAL_TRANSITIONS[oldStatus] ?? []).includes(this.Status)) {
      const legal = (LEGAL_TRANSITIONS[oldStatus] ?? []).filter(s => s !== oldStatus).join(', ') || 'nothing; it is final';
      return [`A batch cannot go from ${oldStatus} to ${this.Status}. From ${oldStatus} it can go to: ${legal}.`];
    }
    const verbProblem = this.verbOnlyTransitionProblem(oldStatus);
    return verbProblem ? [verbProblem] : [];
  }

  /** Why a plain save may not take this edge, or null when the verb that owns it is saving (or no verb owns it). */
  private verbOnlyTransitionProblem(oldStatus: string): string | null {
    if (DISPATCH_TARGETS.includes(this.Status) && !this._dispatching) {
      return `A batch moves to ${this.Status} only through the dispatch engine (Send, or Retry on Dispatch status), which calls the ERP ` +
        `and records what it answered. Setting Status directly would record a dispatch the ERP never received.`;
    }
    if (this.Status === 'Approved' && !this._approving) {
      return `A batch is approved only through the approval decision (Approve on the batch, or the approval Task), which checks that ` +
        `the company's configured approver made it and that the approver did not build the batch. Setting Status directly would skip both.`;
    }
    if (this.Status === 'Archived' && !this._archiving) {
      return `A ${oldStatus} batch is archived only through Archive (the Archive action), which checks who may archive it and records ` +
        `the archive on its approval Task — setting Status directly would skip both.`;
    }
    if (this.Status === 'On Hold' && !this._holding) {
      return `A ${oldStatus} batch is placed On Hold only through Hold (the Put On Hold action), which checks who may hold it and records ` +
        `the hold on its approval Task — setting Status directly would skip both.`;
    }
    if (this.Status === 'Pending' && oldStatus === 'On Hold' && !this._holding) {
      return `An On Hold batch is released back to Pending only through ReleaseHold (the Release action), which checks who may release it — ` +
        `setting Status directly would skip that check.`;
    }
    if (this.Status === 'Pending' && oldStatus === 'Archived' && !this._unarchiving) {
      return `An Archived batch is returned to Pending only through Unarchive (the Unarchive action), which requires a reason, checks who may ` +
        `unarchive it, and reopens its approval Task — setting Status directly would skip all of that.`;
    }
    if (this.Status === 'Cancelled' && !this._cancelling) {
      return `A ${oldStatus} batch is cancelled only through Cancel (the Cancel action), which deletes its summary and releases its ` +
        `journal entries, and past approval also records who may cancel and why — setting Status directly would skip all of that.`;
    }
    return null;
  }

  /** Whether one of this class's verbs is saving, so the audit fields it writes may change. */
  private get verbSaving(): boolean {
    return this._approving || this._archiving || this._cancelling || this._dispatching || this._holding || this._unarchiving;
  }

  /**
   * The audit fields of a saved batch change only inside a verb (#451). A new batch is the build's,
   * which {@link creationProblems} already requires; it stamps BatchedAt and BatchedByUserID.
   */
  private auditFieldProblems(): string[] {
    if (!this.IsSaved || this.verbSaving) return [];
    const changed = AUDIT_FIELDS.filter((name) => {
      const field = this.GetFieldByName(name);
      return !!field && comparableAuditValue(field.OldValue) !== comparableAuditValue(field.Value);
    });
    if (changed.length === 0) return [];
    return [
      `${changed.join(', ')} ${changed.length === 1 ? 'is' : 'are'} recorded by the server when the batch is built, approved, archived, ` +
        `cancelled or sent, and cannot be set directly.`,
    ];
  }

  /**
   * The approval Task pointer is set once (#313). The send gate decides approval from the Task this
   * column names, and the build stamps it in its own transaction; a later save that changed it could
   * point a Pending batch at another batch's approved Task. Setting it on a batch that has none is
   * the build's stamp and passes. trg_JournalEntryBatch_ApprovalTaskSetOnce (50035) enforces the same
   * rule, ApprovalTaskRaisedAt included, for writes that skip this class.
   */
  private approvalTaskProblems(): string[] {
    if (!this.IsSaved) return [];
    const loaded = this.GetFieldByName('ApprovalTaskID')?.OldValue as string | null | undefined;
    if (!loaded || UUIDsEqual(loaded, this.ApprovalTaskID)) return [];
    return [
      `A batch's approval Task is set once, by the build that raises it, and never changes after that — ` +
        `ApprovalTaskID cannot move from ${loaded} to ${this.ApprovalTaskID ?? 'empty'}.`,
    ];
  }

  /**
   * Cross-record coherence, checked at the moment the numbers become load-bearing: on the
   * Pending→Approved transition, TotalDebits/TotalCredits must foot against the summary JE's
   * lines and TotalEntries must equal the locked member count. The approver is signing these
   * control totals — a build-time drift (or a direct edit while Pending) must not survive into
   * an approval. Not checked on every Pending save (totals are legitimately in flux mid-build).
   */
  public override async ValidateAsync(): Promise<ValidationResult> {
    const result = await super.ValidateAsync();
    if (!this.isApproving) return result;

    for (const message of await this.CheckControlTotalCoherence()) {
      result.Success = false;
      result.Errors.push(new ValidationErrorInfo('JournalEntryBatchEntityServer.ValidateAsync', message, null));
    }

    return result;
  }

  /**
   * The coherence check, shared by the Pending→Approved validation above AND the engine's dispatch
   * (`sendJournalEntryBatch` re-runs it before Approved|Failed→Sent). Returns human-readable
   * problems; empty = coherent. Reads force-refresh so a stale in-memory member/summary cache
   * cannot vouch for the batch.
   *
   * It checks that the batch agrees with itself — the control totals foot, the member count
   * matches, the summary entry carries the batch's date and company — and, once the batch has been
   * approved, that its content still hashes to the {@link ApprovedContentHash} written at approval.
   * The last is what makes it mean "unchanged since approval" rather than "coherent right now".
   */
  public async CheckControlTotalCoherence(contextUser?: UserInfo): Promise<string[]> {
    const check = await this.CheckApprovedContent(contextUser);
    return [...check.CoherenceProblems, ...check.SealProblems];
  }

  /**
   * {@link CheckControlTotalCoherence}, with the seal comparison kept apart from the rest. Dispatch
   * needs the split (#216): a Failed retry whose only problem is a broken seal is still recorded
   * Posted when the ERP already holds the batch, because nothing is sent.
   */
  public async CheckApprovedContent(contextUser?: UserInfo): Promise<ApprovedContentCheck> {
    const content = await this.loadApprovedContent(contextUser);
    if (!content) return { CoherenceProblems: ['The batch has no summary journal entry — regenerate or cancel it.'], SealProblems: [] };
    return {
      CoherenceProblems: [
        ...this.footingProblems(content.lines),
        ...this.memberCountProblems(content.memberIds),
        ...this.summaryHeaderProblems(content.summary),
      ],
      SealProblems: this.sealProblems(content),
    };
  }

  private footingProblems(lines: SummaryLineContent[]): string[] {
    let dr = 0, cr = 0;
    for (const l of lines) { dr += l.DebitAmount ?? 0; cr += l.CreditAmount ?? 0; }
    if (Math.abs(dr - (this.TotalDebits ?? 0)) <= FOOT_TOLERANCE && Math.abs(cr - (this.TotalCredits ?? 0)) <= FOOT_TOLERANCE) return [];
    return [`Control totals do not foot against the summary journal entry (batch says ${this.TotalDebits}/${this.TotalCredits}, summary lines sum ${dr.toFixed(2)}/${cr.toFixed(2)}). Regenerate the batch.`];
  }

  private memberCountProblems(memberIds: string[]): string[] {
    if (memberIds.length === (this.TotalEntries ?? 0)) return [];
    return [`TotalEntries (${this.TotalEntries}) does not match the locked member count (${memberIds.length}). Regenerate the batch.`];
  }

  /**
   * The ERP receives the batch's PostingDate as the journal date, while the subledger records the
   * summary entry's EffectiveDate. Both are set from the same value at build; a batch whose header
   * has moved away from its summary would post to one period and record another.
   */
  private summaryHeaderProblems(summary: mjBizAppsAccountingJournalEntryEntity): string[] {
    const problems: string[] = [];
    const postingDay = ToCalendarDay(this.PostingDate);
    const summaryDay = ToCalendarDay(summary.EffectiveDate);
    if (postingDay !== summaryDay) {
      problems.push(`The batch posts on ${postingDay} but its summary journal entry is dated ${summaryDay}. Regenerate or cancel the batch.`);
    }
    if (lowerId(summary.CompanyID) !== lowerId(this.CompanyID)) {
      problems.push(`The batch's company does not match its summary journal entry's company. Regenerate or cancel the batch.`);
    }
    return problems;
  }

  /**
   * Compare the content now with the seal written at approval. Skipped while this save IS the
   * approval (the seal is being written by it), and for a batch approved before the seal existed,
   * which has none to compare against — the other checks still run for it.
   */
  private sealProblems(content: ApprovedContent): string[] {
    if (this.isApproving || this.Status === 'Pending' || this.Status === 'On Hold') return [];
    if (!this.ApprovedContentHash) {
      LogStatus(`JournalEntryBatchEntityServer: batch ${this.JournalEntryBatchNumber} was approved before the approved-content seal existed; checking control totals, member count and summary header only.`);
      return [];
    }
    if (this.hashContent(content) === this.ApprovedContentHash) return [];
    return [`Batch ${this.JournalEntryBatchNumber} no longer matches the content that was approved — its header, summary entry, summary lines or member set changed after approval. Cancel it and build a new batch.`];
  }

  /**
   * The approved-content seal: a SHA-256 over the batch header fields the ERP post depends on, the
   * summary entry's company and date, every summary line with its dimension tags, and the member
   * set. Written on Pending→Approved by {@link Save}. Null when there is no summary to seal — the
   * approval's coherence check then refuses the save.
   *
   * Lines are sealed by GLAccountID, not by the ERP account number the poster sends. That is enough
   * while a GL account's ERP mapping cannot change under a batch; if it becomes editable, the number
   * sent should be sealed too.
   */
  public async ComputeApprovedContentHash(contextUser?: UserInfo): Promise<string | null> {
    const content = await this.loadApprovedContent(contextUser);
    return content ? this.hashContent(content) : null;
  }

  /**
   * A canonical serialisation of the approved content, then its hex SHA-256. Arrays with a fixed
   * field order (not objects) and sorted collections (ordinal, not locale, comparison), lower-cased
   * IDs, two-decimal amounts and calendar days, so the same content always yields the same string
   * whatever order the database returned it in.
   */
  private hashContent(content: ApprovedContent): string {
    const tagsByLine = new Map<string, string[]>();
    for (const d of content.dimensions) {
      const key = lowerId(d.JournalEntryLineID) ?? '';
      tagsByLine.set(key, [...(tagsByLine.get(key) ?? []), `${lowerId(d.DimensionID)}:${lowerId(d.DimensionValueID)}`]);
    }
    const lines = content.lines
      .map(l => [lowerId(l.ID) ?? '', lowerId(l.GLAccountID), money(l.DebitAmount), money(l.CreditAmount), (tagsByLine.get(lowerId(l.ID) ?? '') ?? []).sort()] as const)
      .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const canonical = JSON.stringify([
      [lowerId(this.ID), lowerId(this.CompanyID), ToCalendarDay(this.PostingDate), lowerId(this.SummaryJournalEntryID), this.TargetSystem, this.TotalEntries, money(this.TotalDebits), money(this.TotalCredits)],
      [lowerId(content.summary.ID), lowerId(content.summary.CompanyID), ToCalendarDay(content.summary.EffectiveDate)],
      lines,
      [...content.memberIds].sort(),
    ]);
    return createHash('sha256').update(canonical, 'utf8').digest('hex');
  }

  /** Read everything the approver signs, fresh from the database. Null when there is no summary entry. */
  private async loadApprovedContent(contextUser?: UserInfo): Promise<ApprovedContent | null> {
    const user = contextUser ?? this.ContextCurrentUser;
    const summary = await this.LoadSummaryJournalEntry(true, user);
    if (!summary) return null;
    const [{ lines, dimensions }, members] = await Promise.all([
      this.loadSummaryLines(summary.ID, user),
      this.LoadMembers(true, user),
    ]);
    // The summary JE also carries this JournalEntryBatchID (it rides the member lock machinery) — exclude it.
    const summaryId = lowerId(summary.ID);
    const memberIds = members.map(m => lowerId(m.ID) ?? '').filter(id => id !== summaryId);
    return { summary, lines, dimensions, memberIds };
  }

  /** The summary's lines, then their dimension tags filtered by the line IDs just read (no subquery, so it runs on any provider). */
  private async loadSummaryLines(summaryId: string, user: UserInfo | undefined): Promise<{ lines: SummaryLineContent[]; dimensions: SummaryLineDimensionContent[] }> {
    const rv = this.ProviderToUse as unknown as IRunViewProvider;
    const lineRes = await rv.RunView<SummaryLineContent>(
      { EntityName: JEL_ENTITY, ExtraFilter: `JournalEntryID=${sqlGuidLiteral(summaryId, 'summary journal entry')}`, Fields: ['ID', 'GLAccountID', 'DebitAmount', 'CreditAmount'], ResultType: 'simple', BypassCache: true, IgnoreMaxRows: true },
      user,
    );
    if (!lineRes.Success) throw new Error(`Could not load the batch's summary lines: ${lineRes.ErrorMessage ?? 'unknown error'}`);
    const lines = lineRes.Results ?? [];
    if (lines.length === 0) return { lines, dimensions: [] };

    const dimensions: SummaryLineDimensionContent[] = [];
    for (const chunk of chunkArray(lines)) {
      const lineIds = chunk.map(l => sqlGuidLiteral(l.ID, 'summary journal entry line')).join(', ');
      const dimRes = await rv.RunView<SummaryLineDimensionContent>(
        { EntityName: JELD_ENTITY, ExtraFilter: `JournalEntryLineID IN (${lineIds})`, Fields: ['JournalEntryLineID', 'DimensionID', 'DimensionValueID'], ResultType: 'simple', BypassCache: true, IgnoreMaxRows: true },
        user,
      );
      if (!dimRes.Success) throw new Error(`Could not load the dimensions on the batch's summary lines: ${dimRes.ErrorMessage ?? 'unknown error'}`);
      dimensions.push(...(dimRes.Results ?? []));
    }
    return { lines, dimensions };
  }

  // ─── owned collections (read-only hydration — JE.Lines-style) ─────────────

  /**
   * The journal entries locked to this batch (INCLUDING the JournalEntryBatchSummary JE, which carries the
   * JournalEntryBatchID so it rides the same lock machinery). Lazy; cached per instance; `forceRefresh` to
   * re-read. READ-ONLY by convention: mutating members happens through their own entities /
   * the engine — the batch never writes other aggregates outside its sanctioned lock-release.
   *
   * Uses `IgnoreMaxRows: true` (#488) rather than `this.Members.Load()`, because `RelatedRecordCollection.Load()`
   * does not set `IgnoreMaxRows` and would truncate batches larger than the entity's `UserViewMaxRows` cap.
   */
  public async LoadMembers(forceRefresh = false, contextUser?: UserInfo): Promise<readonly mjBizAppsAccountingJournalEntryEntity[]> {
    if (!this.IsSaved) return this.Members.Items;
    if (!forceRefresh && this.Members.IsLoaded) return this.Members.Items;
    const rv = this.ProviderToUse as unknown as IRunViewProvider;
    const res = await rv.RunView<mjBizAppsAccountingJournalEntryEntity>(
      {
        EntityName: JE_ENTITY,
        ExtraFilter: `JournalEntryBatchID=${sqlGuidLiteral(this.ID, 'batch ID')}`,
        OrderBy: this.Members.OrderByClause,
        ResultType: 'entity_object',
        BypassCache: true,
        IgnoreMaxRows: true,
      },
      contextUser ?? this.ContextCurrentUser,
    );
    if (!res.Success) throw new Error(`Could not load the batch's member entries: ${res.ErrorMessage ?? 'unknown error'}`);
    this.Members.SetLoadedItems(res.Results ?? []);
    return this.Members.Items;
  }

  /** The netted JournalEntryBatchSummary journal entry this batch points at (null when none, e.g. cancelled). */
  public async LoadSummaryJournalEntry(forceRefresh = false, contextUser?: UserInfo): Promise<mjBizAppsAccountingJournalEntryEntity | null> {
    if (this._summary !== undefined && !forceRefresh) return this._summary;
    if (!this.SummaryJournalEntryID) { this._summary = null; return null; }
    const md = this.ProviderToUse as unknown as IMetadataProvider;
    const je = await md.GetEntityObject<mjBizAppsAccountingJournalEntryEntity>(JE_ENTITY, contextUser ?? this.ContextCurrentUser);
    this._summary = (await je.Load(this.SummaryJournalEntryID)) ? je : null;
    return this._summary;
  }

  // ─── Cancel — the entity-owned reverse of the batch's lock ─────────────────

  /**
   * Reverse a Pending, Approved or Failed batch in ONE provider transaction: mark it Cancelled and
   * clear its summary pointer in one save, then return every member JE to the candidate pool (the
   * sanctioned Batched→Pending + JournalEntryBatchID→NULL unlock) and delete the summary JE.
   *
   * The status changes FIRST because that is what the triggers key on: trg_JournalEntry_Immutability
   * releases a member only while its batch is Pending or Cancelled, and
   * trg_JournalEntryBatch_Immutability lets an Approved or Failed batch clear its summary pointer only
   * in the update that cancels it.
   *
   * Before anything is written it authorizes the cancel as `contextUser` (#214), through the gate
   * {@link JournalEntryBatchDispatchServices} resolves, never one a caller passes:
   *   · Pending — either a CFO rejection the approval Task already records (#233), or (golive #302) a
   *     cancel with a reason by the company's CFO or the user who built the batch, which comments on
   *     the approval Task and closes it in the same transaction.
   *   · Approved / Failed — a reason is required, and the gate must allow the user (the company's
   *     CFO or the batch's approver). The cancel is recorded on the approval Task in the same
   *     transaction (#183).
   *   · Failed with an ERP reference — refused before anything else: the ERP accepted the batch and
   *     only the Posted save failed, so the one way forward is a retry, which records it Posted.
   *   · Failed — the ERP is looked up after authorizing (#207); see {@link JournalEntryBatchCancelOptions.confirmNotAlreadyPostedInERP}.
   *     Then, once every write is done and before the commit, it is looked up again (#215): the ERP
   *     may still have been processing a post it received before the failure was recorded, and
   *     landed it after the first lookup. If the second lookup finds this batch's posting, the cancel
   *     does not stand: the transaction rolls back, so the entries are never released, the batch is
   *     recorded Posted the way a retry records it, and {@link JournalEntryBatchPostedDuringCancelError}
   *     says so. If it finds a posting under the number that does not match the batch, and the first
   *     lookup had not reported one, the cancel is refused: the transaction rolls back, the batch
   *     stays Failed and is not recorded Posted, and {@link JournalEntryBatchMismatchDuringCancelError}
   *     says to investigate it. `confirmNotAlreadyPostedInERP` does not override that; it covered the
   *     first answer. Any other answer lets the cancel commit; the first lookup already settled it. The
   *     second lookup runs inside the transaction so the released entries cannot be batched again
   *     before it answers; the batch and its entries stay locked for as long as the ERP takes.
   * If anything fails the transaction rolls back and the instance is reloaded, so it never claims a
   * Cancelled state the database does not hold.
   */
  public async Cancel(contextUser?: UserInfo, options: JournalEntryBatchCancelOptions = {}): Promise<boolean> {
    if (!this.IsSaved) throw new Error('The batch must be saved before it can be cancelled.');
    this.assertCancellable(options);
    const user = contextUser ?? this.ContextCurrentUser;
    if (!user) throw new Error('Cancelling a batch needs a signed-in user, because the cancel is authorized as that user.');
    const authorized = await this.authorizeCancel(user, options);
    const summaryId = this.SummaryJournalEntryID;
    const dbProvider = this.ProviderToUse as unknown as DatabaseProviderBase;
    let postedRef: string | null;
    await dbProvider.BeginTransaction();
    try {
      await this.markCancelled(options, authorized.erpNotPostedBasis, user);
      await this.ReleaseMembersAndDeleteSummary(summaryId, user);
      if (authorized.record) await authorized.record();
      postedRef = authorized.erpCheck ? await this.postingFoundOnRecheck(authorized.erpCheck) : null;
      if (postedRef === null) {
        await dbProvider.CommitTransaction();
        return true;
      }
    } catch (e) {
      try { await dbProvider.RollbackTransaction(); } catch { /* rollback best-effort */ }
      await this.reloadAfterRollback();
      throw e;
    }
    // Not best-effort: the batch is recorded Posted only once the cancel is known to be gone.
    try {
      await dbProvider.RollbackTransaction();
    } finally {
      await this.reloadAfterRollback();
    }
    return await this.recordPostedDuringCancel(postedRef, user);
  }

  /**
   * The ERP reference when the second lookup finds this batch's posting (#215), otherwise null.
   * Throws {@link JournalEntryBatchMismatchDuringCancelError}, for Cancel to roll back, when it finds a
   * posting that does not match and the first lookup had not reported one.
   */
  private async postingFoundOnRecheck(erpCheck: Pick<FailedCancelErpCheck, 'recheck' | 'firstStatus'>): Promise<string | null> {
    const again = await erpCheck.recheck();
    if (again.status === 'Mismatch' && erpCheck.firstStatus !== 'Mismatch') {
      throw new JournalEntryBatchMismatchDuringCancelError(this.ID, again.detail, this.JournalEntryBatchNumber ?? this.ID);
    }
    return again.status === 'Found' ? again.externalJournalEntryBatchRef : null;
  }

  /**
   * The cancel has been rolled back because the ERP posted the batch while it ran: record the batch
   * Posted and throw {@link JournalEntryBatchPostedDuringCancelError}. A failure to record it is
   * carried in that error rather than thrown in its place, so the finding is never lost.
   */
  private async recordPostedDuringCancel(externalRef: string, user: UserInfo): Promise<never> {
    const doc = this.JournalEntryBatchNumber ?? this.ID;
    LogError(`JournalEntryBatchEntityServer.Cancel: the ERP posted batch ${doc} as ${externalRef} while it was being cancelled; the cancel was rolled back.`);
    let recordError: string | undefined;
    try {
      await recordFailedBatchPosted(this, externalRef, user, this.ProviderToUse as unknown as IMetadataProvider);
      if (this.Status !== 'Posted') recordError = this.ErrorMessage ?? 'the Posted save did not persist.';
    } catch (e) {
      recordError = e instanceof Error ? e.message : String(e);
      LogError(`JournalEntryBatchEntityServer.Cancel: recording batch ${doc} Posted failed: ${recordError}`);
      // A refused save leaves the unsaved status on the instance; the error reports what the database holds.
      try { await this.Load(this.ID); } catch { /* the status then reads as the instance last held it */ }
    }
    throw new JournalEntryBatchPostedDuringCancelError(this.ID, this.Status, externalRef, doc, recordError);
  }

  /**
   * Who may cancel, and for a Failed batch what the ERP holds (#214). Throws when the cancel must not
   * go ahead; writes nothing. Authorizes before the ERP lookup, so an unauthorized caller learns
   * nothing from the ERP.
   */
  private async authorizeCancel(user: UserInfo, options: JournalEntryBatchCancelOptions): Promise<AuthorizedCancel> {
    const provider = this.ProviderToUse as unknown as IMetadataProvider;
    const services = JournalEntryBatchDispatchServices.Resolve();
    const gate = services.CreateCancelGate(provider);
    // Captured now: the record runs after the batch was saved Cancelled.
    const fromStatus = this.Status;
    if (fromStatus === 'Pending' || fromStatus === 'On Hold') {
      if (fromStatus === 'Pending' && await gate.isRejected(this.ID, user)) return {};
      await gate.assertMayCancelPending(this.ID, user);
      this.assertReason(options);
      const cancellation = { reason: options.reason ?? '', fromStatus };
      return { record: () => gate.recordCancellation(this.ID, cancellation, user) };
    }
    await gate.assertMayCancelApproved(this.ID, user);
    const erpCheck = fromStatus === 'Failed'
      ? await checkFailedBatchBeforeCancel(this, user, provider, services.CreateLookup(provider), options.confirmNotAlreadyPostedInERP === true)
      : undefined;
    const cancellation = { reason: options.reason ?? '', fromStatus, erpCheck: erpCheck?.description };
    return {
      erpNotPostedBasis: erpCheck?.basis,
      record: () => gate.recordCancellation(this.ID, cancellation, user),
      erpCheck,
    };
  }

  /** Put the instance back to what the database holds after a rolled-back Cancel. Best-effort: the original error is what the caller needs. */
  private async reloadAfterRollback(): Promise<void> {
    try {
      await this.Load(this.ID);
    } catch {
      /* the rollback is authoritative; a failed reload leaves a stale instance, never a wrong database */
    }
    this._summary = undefined;
  }

  private assertCancellable(options: JournalEntryBatchCancelOptions): void {
    const label = this.JournalEntryBatchNumber ?? this.ID;
    if (!CANCELLABLE_FROM.includes(this.Status)) {
      throw new Error(`The batch was not cancelled: batch ${label} is ${this.Status}, and only a ${CANCELLABLE_FROM.join(' or ')} batch can be cancelled.`);
    }
    if (this.Status === 'Failed' && this.ExternalJournalEntryBatchRef) {
      throw new Error(
        `The batch was not cancelled: the ERP accepted batch ${label} as ${this.ExternalJournalEntryBatchRef}; only recording it Posted failed. ` +
          'Cancelling would release its entries to post again. Retry it from Dispatch status instead: the retry records it Posted without sending it again.',
      );
    }
    if (this.Status !== 'Pending' && this.Status !== 'On Hold' && !options.reason?.trim()) {
      throw new Error(`The batch was not cancelled: batch ${label} is ${this.Status}, and cancelling it discards an approved summary, so a reason is required.`);
    }
  }

  /**
   * A Pending cancel nobody rejected needs a reason (golive #302). Checked after authorizing, so a
   * user who may not cancel learns only that; the rejected path needs none, the decision is the record.
   */
  private assertReason(options: JournalEntryBatchCancelOptions): void {
    if (!options.reason?.trim()) {
      throw new Error(`The batch was not cancelled: batch ${this.JournalEntryBatchNumber ?? this.ID} is Pending and was not rejected, so a reason is required to cancel it.`);
    }
  }

  /**
   * The single update that commits the batch to cancelling: status, cleared summary pointer, the
   * audit triple and — for a batch that had been sent — the ERP check: when, by whose cancel, and
   * whether the lookup or the canceller's attestation established it. The basis comes only from
   * {@link authorizeCancel}'s ERP check.
   */
  private async markCancelled(options: JournalEntryBatchCancelOptions, erpNotPostedBasis: ERPNotPostedBasis | undefined, user: UserInfo): Promise<void> {
    const fromStatus = this.Status;
    const now = new Date();
    this.SummaryJournalEntryID = null;
    this.CancelReason = options.reason?.trim() || null;
    this.CancelledAt = now;
    this.CancelledByUserID = user.ID;
    if (this.SentAt && erpNotPostedBasis) {
      this.ERPNotPostedConfirmedAt = now;
      this.ERPNotPostedConfirmedByUserID = user.ID;
      this.ERPNotPostedBasis = erpNotPostedBasis;
    }
    this.Status = 'Cancelled';
    await this.saveCancelled(`Saving the cancel of ${fromStatus} batch ${this.JournalEntryBatchNumber ?? this.ID}`);
  }

  /**
   * Approve a Pending or On Hold batch as `contextUser` (#447, golive #567): the one way to the
   * Approved status. Status, ApprovedAt and ApprovedByUserID are set here, from the user this runs
   * as, so the record names who approved and nobody can name someone else. When approving from
   * On Hold, `options.postingDate` may change the batch's PostingDate (and its summary JE's
   * EffectiveDate) before the approved-content seal is computed and saved.
   */
  public async Approve(contextUser?: UserInfo, options?: { postingDate?: string | null }): Promise<boolean> {
    const label = this.JournalEntryBatchNumber ?? this.ID;
    if (!this.IsSaved) throw new Error('JournalEntryBatchEntityServer.Approve: the batch must be saved.');
    const fromOnHold = this.Status === 'On Hold';
    if (this.Status !== 'Pending' && !fromOnHold) {
      throw new Error(`JournalEntryBatchEntityServer.Approve: batch ${label} is ${this.Status}; only a Pending or On Hold batch can be approved.`);
    }
    const user = contextUser ?? this.ContextCurrentUser;
    if (!user) throw new Error('JournalEntryBatchEntityServer.Approve: a context user is required; the approval is recorded as that user.');

    const requestedPostingDay = options?.postingDate?.trim() || null;
    if (requestedPostingDay && !fromOnHold) {
      throw new Error(`JournalEntryBatchEntityServer.Approve: posting date can only be changed when approving a batch from On Hold.`);
    }
    const changingPostingDate = Boolean(requestedPostingDay && fromOnHold && requestedPostingDay !== ToCalendarDay(this.PostingDate));
    if (requestedPostingDay && fromOnHold) {
      if (!IsCalendarDay(requestedPostingDay)) {
        throw new Error(`The batch was not approved: posting date '${requestedPostingDay}' is not a valid YYYY-MM-DD date.`);
      }
      if (changingPostingDate) {
        await this.assertPostingDateNotClosed(requestedPostingDay, user);
        await this.assertPostingDateNotBeforeMembers(requestedPostingDay, user);
      }
    }

    const dbProvider = this.ProviderToUse as unknown as Partial<DatabaseProviderBase>;
    const useTx = changingPostingDate && typeof dbProvider?.BeginTransaction === 'function';
    if (useTx) await dbProvider.BeginTransaction!();
    try {
      if (changingPostingDate && requestedPostingDay) {
        await this.applyOnHoldPostingDateChange(requestedPostingDay, user);
      }

      if (fromOnHold) {
        this.HoldReason = null;
        this.HeldAt = null;
        this.HeldByUserID = null;
      }
      this.Status = 'Approved';
      this.ApprovedAt = new Date();
      this.ApprovedByUserID = user.ID;
      this._approving = true;
      let saved: boolean;
      try {
        saved = await this.Save();
      } finally {
        this._approving = false;
      }
      if (useTx) {
        if (saved) {
          await dbProvider.CommitTransaction!();
        } else {
          try { await dbProvider.RollbackTransaction!(); } catch { /* rollback best-effort */ }
          await this.reloadAfterRollback();
        }
      }
      return saved;
    } catch (e) {
      if (useTx) {
        try { await dbProvider.RollbackTransaction!(); } catch { /* rollback best-effort */ }
        await this.reloadAfterRollback();
      }
      throw e;
    }
  }

  /**
   * Apply a validated posting date change when approving a batch from On Hold (golive #567).
   * Updates the summary JE's EffectiveDate so the approved-content seal and summary header agree.
   */
  private async applyOnHoldPostingDateChange(postingDay: string, user: UserInfo): Promise<void> {
    const summary = await this.LoadSummaryJournalEntry(true, user);
    if (!summary) {
      throw new Error(`The batch was not approved: batch ${this.JournalEntryBatchNumber ?? this.ID} has no summary journal entry.`);
    }
    const summaryServer = summary as JournalEntryEntityServer;
    if (typeof summaryServer.SaveSummaryPostingDate === 'function') {
      if (!(await summaryServer.SaveSummaryPostingDate(postingDay))) {
        throw new Error(`The batch was not approved: updating the summary entry's date failed: ${summary.LatestResult?.CompleteMessage ?? 'unknown error'}`);
      }
    } else {
      summary.EffectiveDate = FromCalendarDay(postingDay);
      if (!(await summary.Save())) {
        throw new Error(`The batch was not approved: updating the summary entry's date failed: ${summary.LatestResult?.CompleteMessage ?? 'unknown error'}`);
      }
    }
    this.PostingDate = FromCalendarDay(postingDay);
  }

  private async assertPostingDateNotClosed(postingDay: string, user: UserInfo): Promise<void> {
    const md = this.ProviderToUse as unknown as IMetadataProvider;
    const profile = await md.GetEntityObject<mjBizAppsAccountingAccountingCompanyProfileEntity>(
      'MJ_BizApps_Accounting: Accounting Company Profiles',
      user,
    );
    if (!(await profile.Load(this.CompanyID))) return;
    const closedThrough = profile.BooksClosedThroughDate ? ToCalendarDay(profile.BooksClosedThroughDate) : null;
    if (closedThrough && postingDay <= closedThrough) {
      throw new Error(
        `The batch was not approved: posting date ${postingDay} is on or before this company's Books Closed Through Date (${closedThrough}). Choose a later posting date.`,
      );
    }
  }

  private async assertPostingDateNotBeforeMembers(postingDay: string, user: UserInfo): Promise<void> {
    const members = await this.LoadMembers(true, user);
    const summaryId = lowerId(this.SummaryJournalEntryID);
    const latestMemberDay = members
      .filter(m => lowerId(m.ID) !== summaryId)
      .map(m => ToCalendarDay(m.EffectiveDate))
      .filter((d): d is string => !!d)
      .sort()
      .at(-1);
    if (latestMemberDay && postingDay < latestMemberDay) {
      throw new Error(
        `The batch was not approved: posting date ${postingDay} is earlier than the newest entry in the batch (${latestMemberDay}). Choose ${latestMemberDay} or later.`,
      );
    }
  }

  /**
   * Place a Pending or Approved batch On Hold with a required reason (golive #567).
   * Entries remain locked in the batch so nightly/monthly builds skip them, and dispatch skips
   * On Hold batches. An Approved batch placed On Hold clears its approval stamp and reopens its
   * approval Task so it must be approved again before dispatch.
   */
  public async Hold(reason: string, contextUser?: UserInfo): Promise<boolean> {
    if (!this.IsSaved) throw new Error('The batch must be saved before it can be placed on hold.');
    const user = contextUser ?? this.ContextCurrentUser;
    if (!user) throw new Error('The batch was not placed on hold: a signed-in user is required.');
    const provider = this.ProviderToUse as unknown as IMetadataProvider;
    const gate = JournalEntryBatchDispatchServices.Resolve().CreateCancelGate(provider);
    if (gate.assertMayHold) {
      await gate.assertMayHold(this.ID, user);
    } else {
      await gate.assertMayCancelPending(this.ID, user);
    }
    const label = this.JournalEntryBatchNumber ?? this.ID;
    if (this.Status !== 'Pending' && this.Status !== 'Approved') {
      throw new Error(`The batch was not placed on hold: batch ${label} is ${this.Status}, and only a Pending or Approved batch can be placed On Hold.`);
    }
    if (!reason?.trim()) {
      throw new Error(`The batch was not placed on hold: a reason is required.`);
    }
    const fromStatus = this.Status;
    const trimmed = reason.trim();
    const dbProvider = this.ProviderToUse as unknown as DatabaseProviderBase;
    await dbProvider.BeginTransaction();
    try {
      if (fromStatus === 'Approved') {
        this.ApprovedAt = null;
        this.ApprovedByUserID = null;
        this.ApprovedContentHash = null;
      }
      this.HoldReason = trimmed;
      this.HeldAt = new Date();
      this.HeldByUserID = user.ID;
      this.Status = 'On Hold';
      this._holding = true;
      try {
        if (!(await this.Save())) {
          throw new Error(`The batch was not placed on hold: saving it failed: ${this.LatestResult?.CompleteMessage ?? 'unknown error'}`);
        }
      } finally {
        this._holding = false;
      }
      if (gate.recordHold) {
        await gate.recordHold(this.ID, { reason: trimmed, fromStatus }, user);
      }
      await dbProvider.CommitTransaction();
      return true;
    } catch (e) {
      try { await dbProvider.RollbackTransaction(); } catch { /* rollback best-effort */ }
      await this.reloadAfterRollback();
      throw e;
    }
  }

  /**
   * Release an On Hold batch back to Pending (golive #567). Allowed for the company's approver
   * or the batch's builder.
   */
  public async ReleaseHold(reason?: string | null, contextUser?: UserInfo): Promise<boolean> {
    if (!this.IsSaved) throw new Error('The batch must be saved before its hold can be released.');
    const user = contextUser ?? this.ContextCurrentUser;
    if (!user) throw new Error('The batch hold was not released: a signed-in user is required.');
    const provider = this.ProviderToUse as unknown as IMetadataProvider;
    const gate = JournalEntryBatchDispatchServices.Resolve().CreateCancelGate(provider);
    if (gate.assertMayHold) {
      await gate.assertMayHold(this.ID, user);
    } else {
      await gate.assertMayCancelPending(this.ID, user);
    }
    const label = this.JournalEntryBatchNumber ?? this.ID;
    if (this.Status !== 'On Hold') {
      throw new Error(`The batch hold was not released: batch ${label} is ${this.Status}, and only an On Hold batch can be released to Pending.`);
    }
    const dbProvider = this.ProviderToUse as unknown as DatabaseProviderBase;
    await dbProvider.BeginTransaction();
    try {
      this.HoldReason = null;
      this.HeldAt = null;
      this.HeldByUserID = null;
      this.Status = 'Pending';
      this._holding = true;
      try {
        if (!(await this.Save())) {
          throw new Error(`The batch hold was not released: saving it failed: ${this.LatestResult?.CompleteMessage ?? 'unknown error'}`);
        }
      } finally {
        this._holding = false;
      }
      if (gate.recordReleaseHold) {
        await gate.recordReleaseHold(this.ID, { reason: reason?.trim() || null }, user);
      }
      await dbProvider.CommitTransaction();
      return true;
    } catch (e) {
      try { await dbProvider.RollbackTransaction(); } catch { /* rollback best-effort */ }
      await this.reloadAfterRollback();
      throw e;
    }
  }

  /**
   * Return an Archived batch back to Pending with a required reason (golive #567 decision #5).
   * Clears the archive audit (and any prior approval stamp) and reopens its approval Task.
   */
  public async Unarchive(reason: string, contextUser?: UserInfo): Promise<boolean> {
    if (!this.IsSaved) throw new Error('The batch must be saved before it can be unarchived.');
    const user = contextUser ?? this.ContextCurrentUser;
    if (!user) throw new Error('The batch was not unarchived: a signed-in user is required.');
    const provider = this.ProviderToUse as unknown as IMetadataProvider;
    const gate = JournalEntryBatchDispatchServices.Resolve().CreateCancelGate(provider);
    if (gate.assertMayUnarchive) {
      await gate.assertMayUnarchive(this.ID, user);
    } else {
      await gate.assertMayArchive(this.ID, user);
    }
    const label = this.JournalEntryBatchNumber ?? this.ID;
    if (this.Status !== 'Archived') {
      throw new Error(`The batch was not unarchived: batch ${label} is ${this.Status}, and only an Archived batch can be unarchived.`);
    }
    if (this.SentAt || (this.SendAttemptCount ?? 0) > 0) {
      throw new Error(
        `The batch was not unarchived: batch ${label} was previously sent to the ERP and cannot be returned to Pending (re-approving it would bypass Failed-retry duplicate-posting checks).`,
      );
    }
    if (!reason?.trim()) {
      throw new Error(`The batch was not unarchived: a reason is required.`);
    }
    const trimmed = reason.trim();
    const dbProvider = this.ProviderToUse as unknown as DatabaseProviderBase;
    await dbProvider.BeginTransaction();
    try {
      this.ArchiveReason = null;
      this.ArchivedAt = null;
      this.ArchivedByUserID = null;
      this.ApprovedAt = null;
      this.ApprovedByUserID = null;
      this.ApprovedContentHash = null;
      this.Status = 'Pending';
      this._unarchiving = true;
      try {
        if (!(await this.Save())) {
          throw new Error(`The batch was not unarchived: saving it failed: ${this.LatestResult?.CompleteMessage ?? 'unknown error'}`);
        }
      } finally {
        this._unarchiving = false;
      }
      if (gate.recordUnarchive) {
        await gate.recordUnarchive(this.ID, { reason: trimmed }, user);
      }
      await dbProvider.CommitTransaction();
      return true;
    } catch (e) {
      try { await dbProvider.RollbackTransaction(); } catch { /* rollback best-effort */ }
      await this.reloadAfterRollback();
      throw e;
    }
  }

  /**
   * Save a → Sent or → Posted update for the dispatch engine (JournalEntryBatchEngine), with the
   * {@link _dispatching} flag up so {@link Validate} lets the edge through. Returns what Save returns.
   */
  public async SaveDispatchTransition(): Promise<boolean> {
    this._dispatching = true;
    try {
      return await this.Save();
    } finally {
      this._dispatching = false;
    }
  }

  /** Save the → Cancelled update with the {@link _cancelling} flag up, so {@link Validate} lets the edge through. */
  private async saveCancelled(label: string): Promise<void> {
    this._cancelling = true;
    try {
      if (!(await this.Save())) throw new Error(`${label} failed: ${this.LatestResult?.CompleteMessage ?? 'unknown error'}`);
    } finally {
      this._cancelling = false;
    }
  }

  /**
   * Close a batch that must NEVER reach the ERP (golive #214): mark it Archived with a required
   * reason, and leave everything else exactly where it is. Legal from Pending, Approved and Failed,
   * except a Failed batch carrying the ERP's reference (#413): the ERP accepted it, so only a retry,
   * which records it Posted, is allowed.
   *
   * The contrast with `Cancel()` is the whole point and is load-bearing: Cancel RELEASES the member
   * entries back to the candidate pool, so the nightly/monthly runs pick them up again. Archive must
   * NOT — the entries stay at `Batched` with their JournalEntryBatchID, which keeps them out of every
   * candidate pool (those filter `Status='Pending'`) and, once this save lands, out of reach of
   * trg_JournalEntry_Immutability's unlock (it sanctions Batched→Pending only while the owning batch
   * is Pending or Cancelled).
   *
   * Who may archive is checked first, before anything is written (#448, golive #325): before approval
   * the company's configured approver or a holder of the batch-operator Authorization (the Finance
   * role), past approval the configured approver or the batch's approver. Archiving keeps the member
   * entries out of every future batch for good, so unlike a cancel, which can be undone by rebuilding,
   * a builder without that Authorization may not archive a Pending batch.
   *
   * The archive is recorded on the batch's approval Task in the same transaction (golive #325):
   * a Pending batch's Task is closed, so the approver is no longer asked to decide on it; past
   * approval the Task gets a comment, which needs the user's linked Person. If the recording fails
   * the archive rolls back and the instance is reloaded.
   */
  public async Archive(reason: string, contextUser?: UserInfo): Promise<boolean> {
    if (!this.IsSaved) throw new Error('The batch must be saved before it can be archived.');
    const user = contextUser ?? this.ContextCurrentUser;
    if (!user) throw new Error('The batch was not archived: no user was given, and the archive is recorded on the approval task as a user.');
    const provider = this.ProviderToUse as unknown as IMetadataProvider;
    const gate = JournalEntryBatchDispatchServices.Resolve().CreateCancelGate(provider);
    // Authorize before the state checks: their messages name the ERP's reference, and an unauthorized caller learns nothing.
    await gate.assertMayArchive(this.ID, user);
    this.assertArchivable(reason);
    const archive = { reason: reason.trim(), fromStatus: this.Status };
    const dbProvider = this.ProviderToUse as unknown as DatabaseProviderBase;
    await dbProvider.BeginTransaction();
    try {
      await this.markArchived(archive.reason, user);
      await gate.recordArchive(this.ID, archive, user);
      await dbProvider.CommitTransaction();
      return true;
    } catch (e) {
      try { await dbProvider.RollbackTransaction(); } catch { /* rollback best-effort */ }
      await this.reloadAfterRollback();
      throw e;
    }
  }

  /** Throws when the batch may not be archived: wrong status, an ERP-accepted Failed batch, or no reason. */
  private assertArchivable(reason: string): void {
    if (!ARCHIVABLE_FROM.includes(this.Status)) {
      throw new Error(`The batch was not archived: batch ${this.JournalEntryBatchNumber} is ${this.Status}, and only a ${ARCHIVABLE_FROM.join(' or ')} batch can be archived.`);
    }
    // Same reason Cancel refuses it: the ERP holds this batch, and Archived would leave its entries Batched for good.
    if (this.Status === 'Failed' && this.ExternalJournalEntryBatchRef) {
      throw new Error(
        `The batch was not archived: the ERP accepted batch ${this.JournalEntryBatchNumber ?? this.ID} as ${this.ExternalJournalEntryBatchRef}; only recording it Posted failed. ` +
          'Archiving would leave its entries Batched although the ERP holds the posting. Retry it from Dispatch status instead: the retry records it Posted without sending it again.',
      );
    }
    if (!reason?.trim()) {
      throw new Error(`The batch was not archived: a reason is required, because it is the only record of why batch ${this.JournalEntryBatchNumber} will never post.`);
    }
  }

  /** The single → Archived update, with the {@link _archiving} flag up so {@link Validate} lets the edge through. */
  private async markArchived(reason: string, user: UserInfo): Promise<void> {
    this.ArchiveReason = reason;
    this.ArchivedAt = new Date();
    this.ArchivedByUserID = user.ID;
    this.Status = 'Archived';
    this._archiving = true;
    try {
      if (!(await this.Save())) throw new Error(`The batch was not archived: saving it failed: ${this.LatestResult?.CompleteMessage ?? 'unknown error'}`);
    } finally {
      this._archiving = false;
    }
  }

  /**
   * Teardown for the engine's regenerate (batch MUST still be Pending): clear the summary pointer
   * (so 50023 doesn't trip), unlock the members, delete the summary. The batch stays Pending.
   * Owns NO transaction — regenerateJournalEntryBatch's rebuild transaction does.
   */
  public async TearDownSummaryAndUnlock(contextUser?: UserInfo): Promise<void> {
    const user = contextUser ?? this.ContextCurrentUser;
    const summaryId = this.SummaryJournalEntryID;
    if (summaryId) {
      this.SummaryJournalEntryID = null;
      if (!(await this.Save())) throw new Error(`Could not release the batch's entries: clearing its summary entry link failed: ${this.LatestResult?.CompleteMessage ?? 'unknown error'}`);
    }
    await this.ReleaseMembersAndDeleteSummary(summaryId, user);
  }

  /**
   * Regenerate's empty cancel: mark a Pending batch Cancelled once {@link TearDownSummaryAndUnlock}
   * has already deleted its summary and released its members, because nothing remained to rebuild.
   * The teardown has run, so this is the status change only. Refused while the summary pointer is
   * still set, which is the mark of a teardown that did not run. Owns NO transaction —
   * regenerateJournalEntryBatch's does.
   */
  public async CancelAfterTeardown(): Promise<void> {
    const label = this.JournalEntryBatchNumber ?? this.ID;
    if (this.Status !== 'Pending') {
      throw new Error(`Batch ${label} is ${this.Status}; only a Pending batch can be cancelled after its entries are released.`);
    }
    if (this.SummaryJournalEntryID) {
      throw new Error(`Batch ${label} still points at its summary journal entry; release its entries first (TearDownSummaryAndUnlock), or cancel it with Cancel.`);
    }
    this.CancelledAt = new Date();
    this.CancelledByUserID = this.ContextCurrentUser?.ID ?? null;
    this.Status = 'Cancelled';
    await this.saveCancelled(`Saving the cancel of Pending batch ${this.JournalEntryBatchNumber ?? this.ID}`);
  }

  /**
   * Release OUR locks and remove the summary: every Batched JE in the batch's orbit returns to
   * Pending — INCLUDING the summary JE, which must be unlocked BEFORE its lines can be deleted (a
   * line delete on a still-Batched JE trips the 50006 lock trigger, whose ROLLBACK the provider
   * transaction machinery cannot survive — proven live 2026-07-29). The batch must already be
   * Pending or Cancelled, with its summary pointer cleared; owns NO transaction.
   */
  public async ReleaseMembersAndDeleteSummary(summaryId: string | null, contextUser?: UserInfo): Promise<void> {
    const user = contextUser ?? this.ContextCurrentUser;
    await this.releaseMembers(user);
    if (summaryId) await this.deleteSummary(summaryId, user);

    // Force the next read to go to the database: the teardown above deleted rows this collection may
    // be holding, and a stale member list is a batch claiming to lock entries that are gone.
    await this.LoadMembers(true, user);
    this._summary = undefined;
  }

  private async releaseMembers(user: UserInfo | undefined): Promise<void> {
    const rv = this.ProviderToUse as unknown as IRunViewProvider;
    const md = this.ProviderToUse as unknown as IMetadataProvider;
    const res = await rv.RunView<{ ID: string }>(
      { EntityName: JE_ENTITY, ExtraFilter: `JournalEntryBatchID=${sqlGuidLiteral(this.ID, 'batch ID')} AND Status='Batched'`, Fields: ['ID'], ResultType: 'simple', BypassCache: true, IgnoreMaxRows: true },
      user,
    );
    if (!res.Success) throw new Error(`Could not release the batch's entries: loading them failed: ${res.ErrorMessage ?? 'unknown error'}`);
    for (const row of res.Results ?? []) {
      const je = await md.GetEntityObject<mjBizAppsAccountingJournalEntryEntity>(JE_ENTITY, user);
      await je.Load(row.ID);
      je.Status = 'Pending';
      je.JournalEntryBatchID = null;
      if (!(await je.Save())) throw new Error(`Could not release the batch's entries: journal entry ${row.ID} could not be set back to Pending: ${je.LatestResult?.CompleteMessage ?? 'unknown error'}`);
    }
  }

  private async deleteSummary(summaryId: string, user: UserInfo | undefined): Promise<void> {
    const rv = this.ProviderToUse as unknown as IRunViewProvider;
    const md = this.ProviderToUse as unknown as IMetadataProvider;
    const lineRes = await rv.RunView<mjBizAppsAccountingJournalEntryLineEntity>(
      { EntityName: JEL_ENTITY, ExtraFilter: `JournalEntryID=${sqlGuidLiteral(summaryId, 'summary journal entry')}`, ResultType: 'entity_object', BypassCache: true, IgnoreMaxRows: true },
      user,
    );
    if (!lineRes.Success) throw new Error(`Could not delete the batch's summary entry: loading its lines failed: ${lineRes.ErrorMessage ?? 'unknown error'}`);
    for (const line of lineRes.Results ?? []) {
      if (!(await line.Delete())) throw new Error(`Could not delete the batch's summary entry: deleting line ${line.ID} failed: ${line.LatestResult?.CompleteMessage ?? 'unknown error'}`);
    }
    const je = await md.GetEntityObject<mjBizAppsAccountingJournalEntryEntity>(JE_ENTITY, user);
    if (!(await je.Load(summaryId))) throw new Error(`Could not delete the batch's summary entry: entry ${summaryId} was not found.`);
    if (!(await je.Delete())) throw new Error(`Could not delete the batch's summary entry: ${je.LatestResult?.CompleteMessage ?? 'unknown error'}`);
  }

  private async assignJournalEntryBatchNumber(): Promise<void> {
    if (!this.ContextCurrentUser) {
      throw new Error('A batch number cannot be assigned without a signed-in user.');
    }
    const batchNumber = await getNextJournalEntryBatchNumber(
      this.ContextCurrentUser,
      this.ProviderToUse as unknown as IMetadataProvider,
    );
    this.JournalEntryBatchNumber = batchNumber;
  }
}
