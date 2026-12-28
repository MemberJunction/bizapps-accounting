/**
 * TasksAppApprovalGate — the REAL CFO approval gate for JE-batch dispatch (Block 2 completion).
 *
 * Replaces the placeholder AutoApproveGate in production. It backs the JournalEntryBatchApprovalGate seam
 * (JournalEntryBatchEngine.ts) with the bizapps-tasks app so a JE batch can only be sent once a CFO has
 * recorded a terminal Approved / ApprovedWithConditions decision against the linked approval Task.
 *
 *   onBatchBuilt(batchId): batches are SINGLE-COMPANY (D7) — resolve the batch's CompanyID →
 *     that company's AccountingCompanyProfile.ApprovalCFOUserID (a __mj.User), then that user's
 *     active linked Person. If either is missing, HARD-FAIL (per the per-company-field decision —
 *     no role fallback). Then CreateApprovalRequest ONE "Approve JE Batch #<JournalEntryBatchNumber>
 *     (posting date <day>)" Task linked to the batch (polymorphic Task Link), assigned to the CFO's
 *     Person (#387). The Tasks app lists a viewer's tasks by their Person, so a task assigned to
 *     the User record reached no one's inbox.
 *   assertApproved(batchId): load the Task named by the batch's stamped ApprovalTaskID (not a Task
 *     Link, which anyone with tasks-app write access can create); require a terminal Approved /
 *     ApprovedWithConditions Task Decision made by an allowed decider — the company's CFO (golive #320
 *     §3; a decision saved straight into the tasks app by anyone else does not count); otherwise THROW
 *     (blocks the send). Fails closed when ApprovalTaskID is empty.
 *     The Task records the batch's builder as its creator (CreatedByPersonID).
 *     It also requires the batch's recorded approver (written only by the approval, #447), not its
 *     builder (#446) — unless the builder is the company's CFO (golive #450, IsRefusedSelfApproval).
 *   recordDecision(batchId, outcome, decidedByPersonId, notes): record the decision on the batch's
 *     stamped approval Task via TaskOrchestrationService (#313). The shared entry point for BOTH the in-app approve
 *     control and the Tasks inbox. It refuses first, writing nothing, when the batch is no longer
 *     Pending (#306) or a rejection's notes would not fit the batch's CancelReason (#307).
 *   isRejected(batchId) (#233): whether the batch's Task carries a terminal rejection, which
 *     recordDecision writes before a rejected Pending batch is cancelled.
 *   assertMayCancelPending(batchId) (golive #302): a Pending batch nobody rejected may be cancelled by
 *     the company's CFO or by the user who built it; recordCancellation then closes its approval
 *     Task, with a comment when the canceller has a linked Person (golive #325).
 *   assertMayCancelApproved(batchId) / recordCancellation(batchId, cancellation) (#183): only the company's
 *     CFO or the batch's recorded approver may cancel a batch past approval, and the cancel is
 *     written to the approval Task as a comment, so the approver's record shows what became of it.
 *     The comment needs the canceller's linked Person, so the authorization refuses a cancel
 *     without one before any work starts (#212).
 *   assertMayArchive(batchId) (#448, golive #325): who may archive: before approval the company's CFO
 *     or a holder of the batch-operator authorization (the Finance role); past approval the CFO or the
 *     batch's approver, as for a cancel.
 *   recordArchive(batchId, archive) (golive #325): an archive is recorded on the approval Task the
 *     same way as a cancel, so archiving no longer leaves the Task open.
 *
 * PROVIDER: the gate is a plain helper with no provider of its own, so the correct
 * IMetadataProvider is INJECTED at construction — required, no global fallback (the system
 * uses the right provider through correct retrieval or injection only). Resolvers construct
 * it with the per-request provider (GetReadWriteProvider).
 *
 * CONNECTS TO:
 *   READS:  Journal Entry Batches · Accounting Company Profiles · Task Links · Task Decisions
 *           · Task Decision Outcomes · Task Types · People · Users (the CFO's, builder's and deciders'
 *           People links, through person-user-link.ts)
 *   WRITES (via TaskOrchestrationService): Tasks · Task Links · Task Assignments · Task Decisions
 *   WRITES (directly): Task Comments (a cancelled or archived batch) · Tasks (Status, closing a Pending batch's Task)
 *   ENTITY (gated): 'MJ_BizApps_Accounting: Journal Entry Batches'
 *   DOC:    JournalEntryBatchEngine.ts (JournalEntryBatchApprovalGate seam) · plan §S1 (CFO-approval workflow gate)
 */
import { IMetadataProvider, IRunViewProvider, LogError, RunViewParams, RunViewResult, UserInfo } from '@memberjunction/core';
import { UUIDsEqual } from '@memberjunction/global';
import { UserCanOperateJournalEntryBatches } from '@mj-biz-apps/accounting-engine-base';
import { ToCalendarDay } from '@mj-biz-apps/common-entities';
import {
  IsApprovalOutcome,
  IsTaskDecisionOutcomeCode,
  TaskOrchestrationService,
  type TaskDecisionOutcomeCode,
} from '@mj-biz-apps/tasks-core';
import type {
  mjBizAppsTasksTaskCommentEntity,
  mjBizAppsTasksTaskEntity,
  mjBizAppsTasksTaskTypeEntity,
  mjBizAppsTasksTaskLinkEntity,
  mjBizAppsTasksTaskDecisionEntity,
  mjBizAppsTasksTaskDecisionOutcomeEntity,
} from '@mj-biz-apps/tasks-entities';
import type {
  mjBizAppsAccountingJournalEntryBatchEntity,
  mjBizAppsAccountingAccountingCompanyProfileEntity,
} from '@mj-biz-apps/accounting-entities';
import type {
  JournalEntryBatchApprovalGate,
  JournalEntryBatchCancelGate,
  RecordedArchive,
  RecordedCancellation,
  RecordedHold,
  RecordedReleaseHold,
  RecordedUnarchive,
} from './JournalEntryBatchEngine.js';
import { ResolveAllPersonIDsForUser, ResolvePersonIDForUser, ResolvePersonIDsForUsers } from './person-user-link.js';
import { requireSqlGuid } from './SqlGuards.js';

const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';
const ACP_ENTITY = 'MJ_BizApps_Accounting: Accounting Company Profiles';
const TASK_TYPE_ENTITY = 'MJ_BizApps_Tasks: Task Types';
const TASK_LINK_ENTITY = 'MJ_BizApps_Tasks: Task Links';
const TASK_DECISION_ENTITY = 'MJ_BizApps_Tasks: Task Decisions';
const TASK_DECISION_OUTCOME_ENTITY = 'MJ_BizApps_Tasks: Task Decision Outcomes';
const TASK_COMMENT_ENTITY = 'MJ_BizApps_Tasks: Task Comments';
const TASK_ACTIVITY_ENTITY = 'MJ_BizApps_Tasks: Task Activities';
const PERSON_ENTITY = 'MJ_BizApps_Common: People';

/** What closed or changed a batch, for the approval Task's comment and errors. */
type BatchCloseAction = 'cancel' | 'archive' | 'hold' | 'release' | 'unarchive';

/**
 * The approval TaskType this app seeds for batch approvals (metadata/task-types, #468). Unlike the
 * tasks app's generic 'Approval Request' type, its OnComplete and OnReject hooks run
 * Accounting.ApplyJournalEntryBatchTaskDecision, so a decision recorded in the Tasks app approves or
 * cancels the batch. Batches built before it existed keep the generic type; their decision is made in
 * the Accounting app.
 */
const APPROVAL_REQUEST_TASK_TYPE = 'Journal Entry Batch Approval';

/** A terminal decision recorded on a batch's approval Task: what was decided, the decider's notes, and who decided. */
export interface RecordedTaskDecision {
  outcome: TaskDecisionOutcomeCode;
  notes: string | null;
  /** The Person who recorded the decision, when known; null for a Person-less decision. */
  decidedByPersonId?: string | null;
}

/** The Task Decision columns latestTerminalDecision reads. */
interface TaskDecisionRow {
  OutcomeID: string;
  DecisionNotes: string | null;
  DecidedByPersonID?: string | null;
  __mj_CreatedAt?: Date | string | null;
  DecidedAt?: Date | string | null;
}

/** The Task Decision Outcome columns latestTerminalDecision reads. */
interface TaskDecisionOutcomeRow { ID: string; Code: string }

/** The Task Activity columns latestTerminalDecision reads to ignore decisions from before a reopen. */
interface TaskActivityRow { __mj_CreatedAt?: Date | string | null }

/** Parse a Date or ISO timestamp into epoch milliseconds, or null when absent or unparseable. */
function toTimestamp(value: Date | string | null | undefined): number | null {
  if (value == null) return null;
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isNaN(ms) ? null : ms;
}

// Which terminal outcomes count as "approved to send" is tasks-core's answer, asked per row via
// IsApprovalOutcome. It used to be a Set literal here. A Set of a subset of the union is a
// perfectly legal value, so widening the union upstream produced no error and no warning — a new
// approving outcome would simply have stopped counting as approved, and the batch would never send.

/**
 * SEPARATION OF DUTIES, with one deliberate exception (golive #450): whether the builder-is-not-approver
 * rule refuses `approverUserId` on a batch `builderUserId` built.
 *
 * The rule: the user who built a batch may not approve it. The exception: the company's configured
 * approver (`AccountingCompanyProfile.ApprovalCFOUserID`, `cfoUserId`) may approve a batch they built.
 * Reason: the CFO is the company's only approver, so under the plain rule a batch the CFO built could
 * never be approved or sent, and finance asked for its lead to build, approve and dispatch any batch.
 * The CFO already holds the final say on every batch, so a second person would add a hand-off, not a
 * check the CFO could not override. Everyone else stays under the rule.
 *
 * Every builder/approver comparison in this gate goes through here, so the exception is applied the
 * same way when a decision is recorded and when a batch is sent. The Accounting app's
 * `MayDecideBatch` mirrors it to decide whether Approve and Reject show.
 */
export function IsRefusedSelfApproval(
  approverUserId: string | null | undefined, builderUserId: string | null | undefined, cfoUserId: string | null | undefined,
): boolean {
  if (!approverUserId || !builderUserId || !UUIDsEqual(approverUserId, builderUserId)) return false;
  return !(cfoUserId && UUIDsEqual(approverUserId, cfoUserId));
}

/**
 * Real CFO-approval gate, backed by bizapps-tasks. Stateless — one instance can serve every batch.
 * The correct IMetadataProvider is injected at construction (required; no global fallback).
 */
export class TasksAppApprovalGate implements JournalEntryBatchApprovalGate, JournalEntryBatchCancelGate {
  private readonly orchestration = new TaskOrchestrationService();

  constructor(private readonly provider: IMetadataProvider) {
    if (!provider) throw new Error('The batch approval gate was created without a database provider; the calling code must pass one.');
  }

  /** The injected provider viewed through its RunView interface. */
  private get viewProvider(): IRunViewProvider {
    return this.provider as unknown as IRunViewProvider;
  }

  /**
   * PRECONDITION (D10 rev. 2026-07-29): run by the engine BEFORE any batch write. A company with
   * no configured CFO, or whose CFO has no linked Person, could never have its batch approved from
   * the Tasks app, so the build fails fast, before a row exists.
   */
  async assertCanRaise(companyId: string, contextUser: UserInfo): Promise<void> {
    await this.resolveCFOPersonIdForCompany(companyId, contextUser);
  }

  /**
   * Build the approval Task when a batch is built and return its ID (stamped onto
   * `JournalEntryBatch.ApprovalTaskID` by the engine, inside the same build transaction —
   * D10 rev. 2026-07-29). Throws if the batch's company lacks a CFO.
   */
  async onBatchBuilt(batchId: string, contextUser: UserInfo): Promise<string | null> {
    const batch = await this.loadBatch(batchId, contextUser);
    const cfoPersonId = await this.resolveCFOPersonIdForCompany(batch.CompanyID, contextUser);
    const typeId = await this.resolveApprovalTaskTypeId(contextUser);
    // Task Link's EntityID / assignee EntityID are UUID FKs to __mj.Entity.ID — resolve names → IDs.
    const batchEntityId = this.batchEntityId();
    const personEntityId = this.personEntityId();
    // The posting date is the journal date the ERP receives, so the approver approves it too (golive #315).
    const postingDay = ToCalendarDay(batch.PostingDate);
    // The builder is the requester (golive #320 §3): recorded as the Task's creator, so the tasks app's
    // PreventSelfApproval setting (bizapps-tasks#136, not yet released, ships off) can refuse them a
    // decision on it once it is released and enabled. ResolvePersonIDsForUsers gives the one Person the
    // tasks app resolves for the builder (own People link, else LinkedUserID), the same rule as the
    // CFO's assignee above. A builder with no Person leaves it blank.
    const builderPersonId = batch.BatchedByUserID ? await this.builderPersonId(batch.BatchedByUserID, contextUser) : undefined;
    await this.orchestration.CreateApprovalRequest({
      Name: `Approve Journal Entry Batch #${batch.JournalEntryBatchNumber} (posting date ${postingDay})`,
      TypeID: typeId,
      Description: `CFO approval required to dispatch Journal Entry Batch #${batch.JournalEntryBatchNumber} to ${batch.TargetSystem}, ` +
        `posting date ${postingDay} — the journal date ${batch.TargetSystem} receives. ` +
        // A decision on this Task approves or cancels the batch through the task type's hooks (#468).
        'Approve or reject it here or in the Accounting app, under Batches.',
      Priority: 'High',
      CreatedByPersonID: builderPersonId,
      LinkEntityID: batchEntityId,
      LinkRecordID: batchId,
      ApproverPersonEntityID: personEntityId,
      ApproverPersonRecordIDs: [cfoPersonId],
      BeforeSave: (pendingTask) => {
        for (const item of pendingTask.Assignments?.Items ?? []) {
          const sanctionable = item as { AuthorizeApprovalAssignment?: () => void };
          if (typeof sanctionable.AuthorizeApprovalAssignment === 'function') {
            sanctionable.AuthorizeApprovalAssignment();
          }
        }
      },
    }, contextUser, this.provider);
    // CreateApprovalRequest logs (not throws) on a failed link — verify the link actually persisted,
    // else assertApproved would block the send forever with no recoverable signal. (This read runs
    // on the same provider as the open build transaction, so it sees the uncommitted Task.)
    const task = await this.resolveBatchTask(batchId, contextUser);
    if (!task) {
      throw new Error(`The approval task for batch ${batchId} was created, but its link to the batch was not saved. Check the Tasks app setup and permissions.`);
    }
    // Hand the ID back so the engine stamps JournalEntryBatch.ApprovalTaskID in the build
    // transaction — "does this batch have a task?" becomes a column read, not a Task-Link walk.
    return task.ID;
  }

  /**
   * Block the send unless the batch was approved through the approval decision (#446).
   *
   * The batch's stamped approval Task must carry a terminal approval made by an allowed decider
   * (approvalRefusal). The batch must also record an approver, which only the approval writes
   * (JournalEntryBatchEntityServer.Approve, after recordDecision checked the approver; #447, #451),
   * and that approver must not have built the batch.
   */
  async assertApproved(batchId: string, contextUser: UserInfo): Promise<void> {
    // SECURITY: resolve the approval Task from the batch's STAMPED ApprovalTaskID column, not
    // from the newest Task Link. Task Links are writable through the ordinary tasks-app surface,
    // so a user who can create a Task + Task Link could otherwise point a newer link at this
    // batch, self-approve their own Task, and have the newest-link lookup resolve to it —
    // forging approval and dispatching real journal lines to the ERP. The engine stamps
    // ApprovalTaskID inside the build transaction, so a legitimately-built batch always has it;
    // a missing value fails closed.
    const stamped = await this.resolveStampedApprovalTask(batchId, contextUser);
    if (!stamped) throw new Error(`Batch ${batchId} cannot be sent: it has no approval task, so it was not built through the approval process.`);
    const { task, batch } = stamped;
    const approvals = await this.terminalDecisions(task.ID, 'Approval', contextUser);
    if (approvals.length === 0) {
      throw new Error(`Batch ${batchId} is not approved yet: its approval task has no Approved decision.`);
    }
    const cfoUserId = await this.readCFOUserIdForCompany(batch.CompanyID, contextUser);
    const refusal = await this.approvalRefusal(batch, approvals, cfoUserId, contextUser);
    if (refusal) throw new Error(`Batch ${batch.JournalEntryBatchNumber ?? batchId} cannot be sent: ${refusal}`);
    this.assertRecordedApprover(batch, cfoUserId);
  }

  /**
   * SECURITY (golive #320 §3): why none of the approval Task's Approved decisions came from an
   * allowed decider — the company's configured CFO (who may approve a batch they built, golive #450;
   * see IsRefusedSelfApproval) — or null when one did. recordDecision enforces that at the write, but a decision can also be saved straight into
   * the tasks app (the Tasks inbox, or any user allowed to create a Task Decision), so the read
   * checks it too:
   *   - a decision with no Person (an approver User with no linked Person, which recordDecision
   *     permits) counts only when the batch's own approval audit names the CFO, because that is what
   *     the sanctioned approval writes (RecordJournalEntryBatchDecision → approveJournalEntryBatch,
   *     whose ApprovedByUserID JournalEntryBatchEntityServer requires to be the approving user);
   *   - a decision attributed to a Person counts only when that Person is bound to the CFO user and,
   *     when someone other than the CFO built the batch, not to the builder. One Person can be bound
   *     to two users (the builder through People.LinkedUserID, the CFO through
   *     User.LinkedEntityRecordID), which the user-level check cannot see.
   * Each refusal names its own cause: no approver configured, the approver's Person is also the
   * (non-CFO) builder's, or nobody allowed decided. The CFO and builder Person
   * lookups run only when a decision needs them.
   * The CFO is read as configured NOW: a batch approved by a former CFO is cancelled and rebuilt.
   */
  private async approvalRefusal(
    batch: mjBizAppsAccountingJournalEntryBatchEntity, approvals: mjBizAppsTasksTaskDecisionEntity[], cfoUserId: string | null,
    contextUser: UserInfo,
  ): Promise<string | null> {
    if (!cfoUserId) {
      return `company ${batch.CompanyID} has no approver configured, so no decision on its approval task can count. ` +
        `Set the Approval CFO on the company's Accounting Company Profile.`;
    }
    if (approvals.some(d => !d.DecidedByPersonID) && UUIDsEqual(batch.ApprovedByUserID, cfoUserId)) return null;
    const deciderPersonIds = approvals.map(d => d.DecidedByPersonID).filter((id): id is string => !!id);
    const among = (ids: string[], id: string): boolean => ids.some(p => UUIDsEqual(p, id));
    const cfoPersonIds = deciderPersonIds.length > 0 ? await this.personIdsForUserId(cfoUserId, contextUser) : [];
    const byCfo = deciderPersonIds.filter(id => among(cfoPersonIds, id));
    if (byCfo.length > 0) {
      // The CFO built it: IsRefusedSelfApproval's exception (golive #450) lets the CFO approve their
      // own batch, so the builder exclusion below does not apply; every CFO Person is the builder's too.
      if (UUIDsEqual(cfoUserId, batch.BatchedByUserID)) return null;
      const builderPersonIds = batch.BatchedByUserID ? await this.personIdsForUserId(batch.BatchedByUserID, contextUser) : [];
      if (byCfo.some(id => !among(builderPersonIds, id))) return null;
      return `its approval came from a Person linked to the company's Approval CFO (user ${cfoUserId}) who is also linked to ` +
        `the user who built the batch, and the builder may not approve their own batch. Someone other than the builder must approve it.`;
    }
    return `its approval task has an Approved decision, but not one made by the company's configured approver ` +
      `(the Approval CFO on its Accounting Company Profile, user ${cfoUserId}). A decision recorded by anyone else does not count.`;
  }

  /**
   * Throws when the batch records no approver, or records its builder when the builder is not the
   * company's CFO (#446, #447; the CFO exception is golive #450, see IsRefusedSelfApproval). Only the
   * approval writes ApprovedByUserID, so a batch without one was not approved through the approval decision.
   */
  private assertRecordedApprover(batch: mjBizAppsAccountingJournalEntryBatchEntity, cfoUserId: string | null): void {
    const label = batch.JournalEntryBatchNumber ?? batch.ID;
    if (!batch.ApprovedByUserID) {
      throw new Error(`Batch ${label} cannot be sent: it records no approver, so it was never approved through the approval decision.`);
    }
    if (IsRefusedSelfApproval(batch.ApprovedByUserID, batch.BatchedByUserID, cfoUserId)) {
      throw new Error(
        `Batch ${label} cannot be sent: its recorded approver is the user who built it, and only the company's Approval CFO ` +
        `may approve a batch they built.`,
      );
    }
  }

  /**
   * Load the approval Task named by the batch's own ApprovalTaskID column (fails closed on null),
   * with the batch it was read from, so a caller needs no second batch load.
   */
  private async resolveStampedApprovalTask(
    batchId: string, contextUser: UserInfo,
  ): Promise<{ task: mjBizAppsTasksTaskEntity; batch: mjBizAppsAccountingJournalEntryBatchEntity } | null> {
    requireSqlGuid(batchId, 'TasksAppApprovalGate.resolveStampedApprovalTask');
    const batch = await this.provider.GetEntityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY, contextUser);
    if (!(await batch.Load(batchId))) return null;
    const task = await this.loadStampedApprovalTask(batch, contextUser);
    return task ? { task, batch } : null;
  }

  /** Load the Task an already-loaded batch's ApprovalTaskID names; null when it has none or it does not load. */
  private async loadStampedApprovalTask(
    batch: mjBizAppsAccountingJournalEntryBatchEntity, contextUser: UserInfo,
  ): Promise<mjBizAppsTasksTaskEntity | null> {
    if (!batch.ApprovalTaskID) return null;
    const task = await this.provider.GetEntityObject<mjBizAppsTasksTaskEntity>('MJ_BizApps_Tasks: Tasks', contextUser);
    return (await task.Load(batch.ApprovalTaskID)) ? task : null;
  }

  /**
   * True when the batch's Task carries a terminal rejection (#233). A rejected Pending batch is
   * cancelled on the CFO's recorded decision; one nobody rejected goes through assertMayCancelPending.
   *
   * SECURITY (#223): the Task comes from the batch's stamped ApprovalTaskID, as in assertApproved — never
   * the newest Task Link, which a newer link to a self-rejected Task could redirect.
   */
  async isRejected(batchId: string, contextUser: UserInfo): Promise<boolean> {
    const stamped = await this.resolveStampedApprovalTask(batchId, contextUser);
    return !!stamped && (await this.terminalDecisions(stamped.task.ID, 'Rejection', contextUser)).length > 0;
  }

  /**
   * Record an approve/reject decision on the batch's Task. Used by the in-app control AND the Tasks inbox.
   *
   * AUTHORIZATION (2026-09-05 security sweep): a decision is only accepted from the company's
   * configured approver — `contextUser` must BE the batch company's
   * `AccountingCompanyProfile.ApprovalCFOUserID`. Without this, any authenticated user (including
   * whoever built the batch) could approve their own batch. The gate is the shared entry point for
   * every decision path, so the check lives here rather than in each caller. A company with no
   * configured CFO rejects loudly (resolveCFOUserIdForCompany hard-fails) — never "anyone may approve".
   *
   * SEPARATION OF DUTIES: the user who built the batch (`JournalEntryBatch.BatchedByUserID`, NOT NULL,
   * stamped by JournalEntryBatchEngine at build time) may not approve it, with one deliberate
   * exception: the company's configured CFO may approve a batch they built (golive #450; the rule and
   * its reason are on IsRefusedSelfApproval). Since only the CFO passes the identity check above, the
   * builder check refuses no one today; it stays so the rule holds if more approvers are allowed.
   */
  async recordDecision(
    batchId: string, outcome: TaskDecisionOutcomeCode, decidedByPersonId: string | undefined, notes: string | undefined, contextUser: UserInfo,
  ): Promise<void> {
    const batch = await this.loadBatch(batchId, contextUser);
    await this.assertMayDecide(batch, outcome, notes, contextUser);
    // SECURITY (#313): the decision lands on the batch's stamped ApprovalTaskID, as assertApproved reads
    // it — never the newest Task Link, which a forged newer link could point at another Task. A batch
    // with no stamp is refused: assertApproved could never send it, whatever was decided.
    const task = await this.loadStampedApprovalTask(batch, contextUser);
    if (!task) throw new Error(`Batch ${batch.JournalEntryBatchNumber ?? batchId} has no approval task to record the decision on, so it was not built through the approval process.`);
    await this.orchestration.RecordDecision({ TaskID: task.ID, OutcomeCode: outcome, DecidedByPersonID: decidedByPersonId, Notes: notes }, contextUser);
  }

  /**
   * Refuse a decision `contextUser` may not make on `batch`: they must be the company's configured CFO,
   * must not be a builder the separation-of-duties rule refuses, and the batch must be able to carry
   * the decision out (assertDecidable). recordDecision runs it before writing a decision; the decision
   * recorded in the Tasks app runs it after (#468), since the Tasks app writes the decision first.
   */
  async assertMayDecide(
    batch: mjBizAppsAccountingJournalEntryBatchEntity, outcome: TaskDecisionOutcomeCode, notes: string | undefined, contextUser: UserInfo,
  ): Promise<void> {
    const label = batch.JournalEntryBatchNumber ?? batch.ID;
    const cfoUserId = await this.resolveCFOUserIdForCompany(batch.CompanyID, contextUser);
    if (!UUIDsEqual(cfoUserId, contextUser.ID)) {
      throw new Error(
        `Batch ${label}: only the configured approver for company ${batch.CompanyID} ` +
        `(the Approval CFO on its Accounting Company Profile) can approve or reject it, and you are not that approver.`,
      );
    }
    if (IsRefusedSelfApproval(contextUser.ID, batch.BatchedByUserID, cfoUserId)) {
      throw new Error(
        `Batch ${label}: the user who built a batch may not approve it, ` +
        `unless they are the company's Approval CFO. Someone other than the builder must approve it.`,
      );
    }
    this.assertDecidable(batch, outcome, notes);
  }

  /** The current Status of the batch's stamped approval Task, or null when it has none or does not load (#468). */
  async approvalTaskStatus(batch: mjBizAppsAccountingJournalEntryBatchEntity, contextUser: UserInfo): Promise<string | null> {
    const task = await this.loadStampedApprovalTask(batch, contextUser);
    return task?.Status ?? null;
  }

  /**
   * Whether `decidedByPersonId` is bound to `contextUser` (or absent, for a Person-less decision).
   * Prevents a hook running as the CFO from applying a decision recorded by someone else (#468).
   */
  async isDecisionByUser(decidedByPersonId: string | null | undefined, contextUser: UserInfo): Promise<boolean> {
    if (!decidedByPersonId) return true;
    const personIds = await this.personIdsForUserId(contextUser.ID, contextUser);
    return personIds.some(id => UUIDsEqual(id, decidedByPersonId));
  }

  /**
   * The most recent terminal decision on an approval Task recorded after the Task was last reopened,
   * with its outcome code, notes, and decider Person, or null when none qualifies (#468).
   *
   * A Task closed without a decision (a cancel or archive closing a Pending batch's Task) has none.
   * A refused decision stays on the Task when it is reopened; ignoring decisions at or before the
   * latest StatusChange→Open activity ensures a later close or block can never apply a stale decision.
   * Outcomes whose code tasks-core does not know are skipped.
   */
  async latestTerminalDecision(taskId: string, contextUser: UserInfo): Promise<RecordedTaskDecision | null> {
    requireSqlGuid(taskId, 'TasksAppApprovalGate.latestTerminalDecision');
    const [decRes, outRes, actRes] = await this.runViewsBatch([
      { EntityName: TASK_DECISION_ENTITY, ExtraFilter: `TaskID='${taskId}'`, OrderBy: '__mj_CreatedAt DESC', ResultType: 'simple', BypassCache: true },
      { EntityName: TASK_DECISION_OUTCOME_ENTITY, ExtraFilter: 'IsTerminal=1', ResultType: 'simple', BypassCache: true },
      {
        EntityName: TASK_ACTIVITY_ENTITY,
        ExtraFilter: `TaskID='${taskId}' AND ActivityType='StatusChange' AND NewValue='Open'`,
        OrderBy: '__mj_CreatedAt DESC',
        MaxRows: 1,
        ResultType: 'simple',
        BypassCache: true,
      },
    ], contextUser);
    if (!decRes?.Success) throw new Error(`Could not read the decisions on approval task ${taskId}: ${decRes?.ErrorMessage ?? 'unknown error'}`);
    if (!outRes?.Success) throw new Error(`Could not read the task decision outcomes: ${outRes?.ErrorMessage ?? 'unknown error'}`);
    if (!actRes?.Success) throw new Error(`Could not read the activity history on approval task ${taskId}: ${actRes?.ErrorMessage ?? 'unknown error'}`);
    const lastReopenedAt = toTimestamp((actRes.Results?.[0] as TaskActivityRow | undefined)?.__mj_CreatedAt);
    const codes = new Map<string, TaskDecisionOutcomeCode>();
    for (const o of (outRes.Results ?? []) as TaskDecisionOutcomeRow[]) {
      if (IsTaskDecisionOutcomeCode(o.Code)) codes.set(o.ID.toLowerCase(), o.Code);
    }
    for (const d of (decRes.Results ?? []) as TaskDecisionRow[]) {
      const outcome = codes.get(d.OutcomeID.toLowerCase());
      if (!outcome) continue;
      if (lastReopenedAt !== null) {
        const decidedAt = toTimestamp(d.__mj_CreatedAt) ?? toTimestamp(d.DecidedAt);
        // Decisions are ordered newest first; if the newest terminal decision predates (or matches)
        // the last reopen, every older one does too.
        if (decidedAt === null || decidedAt <= lastReopenedAt) return null;
      }
      return { outcome, notes: d.DecisionNotes ?? null, decidedByPersonId: d.DecidedByPersonID ?? null };
    }
    return null;
  }

  /**
   * Put a batch's approval Task back to Open, with a comment saying why (#468): a decision recorded in
   * the Tasks app closed it, but the batch refused that decision and is still Pending, so the approver
   * must decide again. The comment is signed by `contextUser`'s Person and skipped when they have none.
   */
  async reopenAfterRefusedDecision(batch: mjBizAppsAccountingJournalEntryBatchEntity, reason: string, contextUser: UserInfo): Promise<void> {
    const label = batch.JournalEntryBatchNumber ?? batch.ID;
    const task = await this.loadStampedApprovalTask(batch, contextUser);
    if (!task) throw new Error(`Batch ${label}: its approval task did not load, so it could not be reopened.`);
    const personId = await this.resolvePersonIdForUser(contextUser);
    if (personId) {
      const comment = await this.provider.GetEntityObject<mjBizAppsTasksTaskCommentEntity>(TASK_COMMENT_ENTITY, contextUser);
      comment.NewRecord();
      comment.TaskID = task.ID;
      comment.PersonID = personId;
      comment.Content = `The decision on this task did not change journal entry batch ${label}, so the task is open again. ` +
        `${reason} The batch is still Pending; the company's Approval CFO must approve or reject it.`;
      if (!(await comment.Save())) {
        throw new Error(`Batch ${label}: recording why its approval task was reopened failed: ${comment.LatestResult?.CompleteMessage ?? 'unknown'}`);
      }
    }
    if (task.Status === 'Open') return;
    task.Status = 'Open';
    if (!(await task.Save())) {
      throw new Error(`Batch ${label}: reopening its approval task failed: ${task.LatestResult?.CompleteMessage ?? 'unknown'}`);
    }
  }

  /**
   * Refuse a decision the batch cannot carry out, before it is written to the Task, so the Task and
   * the batch cannot disagree. The decision commits before the batch is approved or cancelled, so if
   * the batch then refused, the Task would keep an outcome the batch never took.
   *
   * - The batch must still be Pending (#306): its builder may have cancelled it while the approver had it open.
   * - A rejection's notes become the batch's CancelReason (#307), so they must fit that column. The Task's
   *   notes have no limit, so a longer note would be recorded there and then refused by the cancel.
   */
  private assertDecidable(batch: mjBizAppsAccountingJournalEntryBatchEntity, outcome: TaskDecisionOutcomeCode, notes: string | undefined): void {
    const label = batch.JournalEntryBatchNumber ?? batch.ID;
    const allowedStatus = IsApprovalOutcome(outcome)
      ? batch.Status === 'Pending' || batch.Status === 'On Hold'
      : batch.Status === 'Pending' || batch.Status === 'On Hold';
    if (!allowedStatus) {
      throw new Error(`Batch ${label} is ${batch.Status}; a decision can be recorded only on a Pending or On Hold batch.`);
    }
    if (IsApprovalOutcome(outcome)) return;
    const max = this.cancelReasonMaxLength();
    const length = notes?.trim().length ?? 0;
    if (length > max) {
      throw new Error(`Batch ${label}: a rejection's notes become the batch's cancel reason, which holds at most ${max} characters; these notes are ${length}.`);
    }
  }

  /** JournalEntryBatch.CancelReason's length, read from the entity's field metadata so it follows the column. */
  private cancelReasonMaxLength(): number {
    const max = this.provider.EntityByName(BATCH_ENTITY)?.Fields.find((f) => f.Name === 'CancelReason')?.MaxLength;
    if (!max) throw new Error(`The '${BATCH_ENTITY}' entity's CancelReason field has no length in the metadata, so a rejection's notes cannot be checked against it.`);
    return max;
  }

  /**
   * Who may cancel a batch past approval (#183): the company's configured CFO, or the user recorded
   * as the batch's approver. Cancelling discards a summary that one of them signed and returns its
   * entries to the next build, so it is theirs to decide — before this, the only cancel path was a
   * CFO rejection through recordDecision. Unlike recordDecision this does not hard-fail when no CFO
   * is configured, because the recorded approver is enough.
   *
   * It also refuses an authorized user who has no linked Person when the batch has a stamped approval Task
   * (#212): recordCancellation writes the cancel there as a TaskComment, which requires a Person.
   * Checked here, the refusal comes before the ERP lookup and the member release instead of rolling
   * them back. Authorization is checked first, so a user who may not cancel learns only that.
   */
  async assertMayCancelApproved(batchId: string, contextUser: UserInfo): Promise<void> {
    await this.assertMayCloseApproved(await this.loadBatch(batchId, contextUser), 'cancel', contextUser);
  }

  /**
   * Who may cancel a Pending batch nobody rejected (golive #302): the company's configured CFO, or
   * the user who built it (`BatchedByUserID`). Nothing has been approved or sent, so the builder may
   * undo a wrong batch; the cancel returns its entries to the next build. Like
   * assertMayCancelApproved it does not hard-fail when no CFO is configured. Unlike it, a user with
   * no linked Person may cancel (golive #325): nobody approved the batch, so closing its approval
   * Task is record enough, and recordCancellation skips the comment it cannot sign.
   */
  async assertMayCancelPending(batchId: string, contextUser: UserInfo): Promise<void> {
    await this.assertMayClosePending(await this.loadBatch(batchId, contextUser), 'cancel', contextUser);
  }

  /**
   * Who may archive a batch (#448, golive #325). Before approval the company's configured CFO or a
   * holder of the batch-operator authorization (the Finance role): an archive keeps the batch's
   * entries out of every future batch for good, so a builder without the batch-operator
   * authorization may cancel a Pending batch, not archive one. Past approval the cancel's rule:
   * the CFO or the batch's approver, who must then have a linked Person for recordArchive's comment.
   */
  async assertMayArchive(batchId: string, contextUser: UserInfo): Promise<void> {
    const batch = await this.loadBatch(batchId, contextUser);
    if (batch.Status !== 'Pending' && batch.Status !== 'On Hold') {
      await this.assertMayCloseApproved(batch, 'archive', contextUser);
      return;
    }
    const cfoUserId = await this.readCFOUserIdForCompany(batch.CompanyID, contextUser);
    const isCfo = !!cfoUserId && UUIDsEqual(cfoUserId, contextUser.ID);
    const isBatchOperator = UserCanOperateJournalEntryBatches(contextUser, this.provider.Authorizations);
    if (!isCfo && !isBatchOperator) {
      throw new Error(
        `You don't have permission to archive batch ${batch.JournalEntryBatchNumber ?? batchId} before it is approved. ` +
        `Only the company's CFO approver or the Finance role can. If you built this batch, you can cancel it instead.`,
      );
    }
  }

  /**
   * Who may place a batch On Hold or release it from On Hold (golive #567 decision #3):
   * both the company's configured approver (Approval CFO) and the user who built the batch.
   */
  async assertMayHold(batchId: string, contextUser: UserInfo): Promise<void> {
    await this.assertMayClosePending(await this.loadBatch(batchId, contextUser), 'hold', contextUser);
  }

  /**
   * Who may unarchive an Archived batch back to Pending (golive #567 decision #5):
   * the company's configured approver or a holder of the batch-operator authorization (Finance role).
   */
  async assertMayUnarchive(batchId: string, contextUser: UserInfo): Promise<void> {
    const batch = await this.loadBatch(batchId, contextUser);
    const cfoUserId = await this.readCFOUserIdForCompany(batch.CompanyID, contextUser);
    const isCfo = !!cfoUserId && UUIDsEqual(cfoUserId, contextUser.ID);
    const isBatchOperator = UserCanOperateJournalEntryBatches(contextUser, this.provider.Authorizations);
    if (!isCfo && !isBatchOperator) {
      throw new Error(
        `You don't have permission to unarchive batch ${batch.JournalEntryBatchNumber ?? batchId}. ` +
        `Only the company's CFO approver or the Finance role can.`,
      );
    }
  }

  /** The past-approval rule behind assertMayCancelApproved and assertMayArchive. */
  private async assertMayCloseApproved(
    batch: mjBizAppsAccountingJournalEntryBatchEntity, action: BatchCloseAction, contextUser: UserInfo,
  ): Promise<void> {
    const cfoUserId = await this.readCFOUserIdForCompany(batch.CompanyID, contextUser);
    const allowed = [cfoUserId, batch.ApprovedByUserID].filter((id): id is string => !!id);
    if (!allowed.some(id => UUIDsEqual(id, contextUser.ID))) {
      throw new Error(
        `Batch ${batch.JournalEntryBatchNumber ?? batch.ID}: only the company's configured approver ` +
        `(the Approval CFO on its Accounting Company Profile) or the user who approved this batch may ${action} it after approval.`,
      );
    }
    // Same condition recordCancellation uses (#223): the stamped ApprovalTaskID, not a Task Link.
    if (!batch.ApprovalTaskID) return;
    if (!(await this.resolvePersonIdForUser(contextUser))) throw this.noLinkedPersonError(batch, contextUser, action);
  }

  /** The before-approval cancel rule behind assertMayCancelPending. */
  private async assertMayClosePending(
    batch: mjBizAppsAccountingJournalEntryBatchEntity, action: BatchCloseAction, contextUser: UserInfo,
  ): Promise<void> {
    const cfoUserId = await this.readCFOUserIdForCompany(batch.CompanyID, contextUser);
    const allowed = [cfoUserId, batch.BatchedByUserID].filter((id): id is string => !!id);
    if (!allowed.some(id => UUIDsEqual(id, contextUser.ID))) {
      throw new Error(
        `Batch ${batch.JournalEntryBatchNumber ?? batch.ID}: only the company's configured approver ` +
        `(the Approval CFO on its Accounting Company Profile) or the user who built this batch may ${action} it before approval.`,
      );
    }
  }

  /**
   * Record a cancel on the batch's approval Task, as a comment by the cancelling user's Person.
   * Past approval the Task keeps its approved decision — the comment is what tells the approver the
   * batch they signed was cancelled, and why — so a user with no linked Person is refused. The
   * authorizing assert has already refused one; this refuses again in case the link was removed
   * since, and the caller runs this inside the cancel's transaction, so the cancel rolls back rather
   * than going unrecorded. Before approval (golive #302) the Task is closed as Cancelled, so the
   * approver's inbox no longer asks for a decision on a batch that is gone; no decision is recorded,
   * because the approver made none, and the comment is skipped when the user has no linked Person
   * (golive #325). A batch with no stamped approval Task has nothing to annotate. Refuses when the
   * stamped Task does not load.
   */
  async recordCancellation(batchId: string, cancellation: RecordedCancellation, contextUser: UserInfo): Promise<void> {
    // Unified Cancel (#567 §2): when the company's configured approver cancels a Pending batch,
    // record it as a 'Rejected' decision on the approval Task just as Reject used to do, so nothing
    // is lost from the audit trail.
    if (cancellation.fromStatus === 'Pending') {
      const batch = await this.loadBatch(batchId, contextUser);
      const cfoUserId = await this.readCFOUserIdForCompany(batch.CompanyID, contextUser);
      if (cfoUserId && UUIDsEqual(cfoUserId, contextUser.ID) && batch.ApprovalTaskID) {
        const personId = await this.resolvePersonIdForUser(contextUser);
        await this.orchestration.RecordDecision(
          {
            TaskID: batch.ApprovalTaskID,
            OutcomeCode: 'Rejected',
            DecidedByPersonID: personId ?? undefined,
            Notes: cancellation.reason.trim(),
          },
          contextUser,
        );
        return;
      }
    }
    const beforeApproval = cancellation.fromStatus === 'Pending' || cancellation.fromStatus === 'On Hold';
    const beforeNote = cancellation.fromStatus === 'On Hold' ? ' (it was On Hold)' : '';
    await this.recordOnApprovalTask(batchId, 'cancel', beforeApproval, (batch) =>
      (beforeApproval
        ? `Journal entry batch ${batch.JournalEntryBatchNumber} was cancelled before approval${beforeNote}, so this approval request is closed. `
        : `Journal entry batch ${batch.JournalEntryBatchNumber} was cancelled after approval (it was ${cancellation.fromStatus}). `) +
      `Its journal entries return to the next build. Reason: ${cancellation.reason.trim()}` +
      (cancellation.erpCheck ? ` ERP check: ${cancellation.erpCheck}` : ''),
    contextUser);
  }

  /**
   * Record an archive on the batch's approval Task (golive #325), by the same rules as
   * recordCancellation: before approval the Task is closed as Cancelled, with a comment when the
   * user has a linked Person; past approval the Task keeps its decision and gets a comment, which
   * needs the user's Person. The caller runs this inside the archive's transaction, so a refusal
   * rolls the archive back.
   */
  async recordArchive(batchId: string, archive: RecordedArchive, contextUser: UserInfo): Promise<void> {
    const beforeApproval = archive.fromStatus === 'Pending' || archive.fromStatus === 'On Hold';
    const beforeNote = archive.fromStatus === 'On Hold' ? ' (it was On Hold)' : '';
    await this.recordOnApprovalTask(batchId, 'archive', beforeApproval, (batch) =>
      (beforeApproval
        ? `Journal entry batch ${batch.JournalEntryBatchNumber} was archived before approval${beforeNote}, so this approval request is closed. `
        : `Journal entry batch ${batch.JournalEntryBatchNumber} was archived after approval (it was ${archive.fromStatus}). `) +
      `It will never post to the ERP, and its journal entries stay locked to it. Reason: ${archive.reason.trim()}`,
    contextUser);
  }

  /** Record placing a batch On Hold on its approval Task; reopens the Task when held from Approved. */
  async recordHold(batchId: string, hold: RecordedHold, contextUser: UserInfo): Promise<void> {
    await this.recordTaskCommentAndOptionalReopen(
      batchId,
      'hold',
      hold.fromStatus === 'Approved',
      (batch) =>
        `Journal entry batch ${batch.JournalEntryBatchNumber} was placed On Hold (from ${hold.fromStatus}). ` +
        `Reason: ${hold.reason.trim()}`,
      contextUser,
    );
  }

  /** Record releasing an On Hold batch back to Pending on its approval Task. */
  async recordReleaseHold(batchId: string, release: RecordedReleaseHold, contextUser: UserInfo): Promise<void> {
    await this.recordTaskCommentAndOptionalReopen(
      batchId,
      'release',
      true,
      (batch) =>
        `Journal entry batch ${batch.JournalEntryBatchNumber} was released from On Hold back to Pending.` +
        (release.reason ? ` Note: ${release.reason}` : ''),
      contextUser,
    );
  }

  /** Record unarchiving an Archived batch back to Pending and reopen its approval Task. */
  async recordUnarchive(batchId: string, unarchive: RecordedUnarchive, contextUser: UserInfo): Promise<void> {
    await this.recordTaskCommentAndOptionalReopen(
      batchId,
      'unarchive',
      true,
      (batch) =>
        `Journal entry batch ${batch.JournalEntryBatchNumber} was unarchived and returned to Pending. ` +
        `Reason: ${unarchive.reason.trim()}`,
      contextUser,
    );
  }

  /** Comment on the batch's stamped approval Task and optionally reopen it to Open. */
  private async recordTaskCommentAndOptionalReopen(
    batchId: string,
    action: BatchCloseAction,
    reopenIfClosed: boolean,
    content: (batch: mjBizAppsAccountingJournalEntryBatchEntity) => string,
    contextUser: UserInfo,
  ): Promise<void> {
    const batch = await this.loadBatch(batchId, contextUser);
    if (!batch.ApprovalTaskID) return;
    const task = await this.provider.GetEntityObject<mjBizAppsTasksTaskEntity>('MJ_BizApps_Tasks: Tasks', contextUser);
    if (!(await task.Load(batch.ApprovalTaskID))) return;
    const personId = await this.resolvePersonIdForUser(contextUser);
    if (personId) {
      const comment = await this.provider.GetEntityObject<mjBizAppsTasksTaskCommentEntity>(TASK_COMMENT_ENTITY, contextUser);
      comment.NewRecord();
      comment.TaskID = task.ID;
      comment.PersonID = personId;
      comment.Content = content(batch);
      if (!(await comment.Save())) {
        throw new Error(`Batch ${batch.JournalEntryBatchNumber ?? batchId}: recording the ${action} comment on approval Task ${task.ID} failed: ${comment.LatestResult?.CompleteMessage ?? 'unknown error'}`);
      }
    }
    if (reopenIfClosed && task.Status !== 'Open') {
      task.Status = 'Open';
      if (!(await task.Save())) {
        throw new Error(`Batch ${batch.JournalEntryBatchNumber ?? batchId}: reopening approval Task ${task.ID} failed: ${task.LatestResult?.CompleteMessage ?? 'unknown error'}`);
      }
    }
  }

  /**
   * The shared write behind recordCancellation and recordArchive: comment on the batch's stamped
   * approval Task as the user's Person, and close the Task when the batch never reached approval.
   * Without a linked Person the comment is skipped before approval and refused after it.
   *
   * SECURITY (#223): the Task comes from the batch's stamped ApprovalTaskID, never the newest Task
   * Link — Task Links are writable through the tasks-app surface, so a forged newer link would
   * otherwise redirect the comment (or the close) to another Task, or suppress it.
   */
  private async recordOnApprovalTask(
    batchId: string, action: BatchCloseAction, beforeApproval: boolean,
    content: (batch: mjBizAppsAccountingJournalEntryBatchEntity) => string, contextUser: UserInfo,
  ): Promise<void> {
    const batch = await this.loadBatch(batchId, contextUser);
    if (!batch.ApprovalTaskID) return;
    const label = batch.JournalEntryBatchNumber ?? batchId;
    const task = await this.provider.GetEntityObject<mjBizAppsTasksTaskEntity>('MJ_BizApps_Tasks: Tasks', contextUser);
    if (!(await task.Load(batch.ApprovalTaskID))) {
      throw new Error(`Batch ${label}: the ${action} cannot be recorded because its approval Task ${batch.ApprovalTaskID} did not load.`);
    }
    const personId = await this.resolvePersonIdForUser(contextUser);
    if (!personId && !beforeApproval) throw this.noLinkedPersonError(batch, contextUser, action);
    if (personId) {
      const comment = await this.provider.GetEntityObject<mjBizAppsTasksTaskCommentEntity>(TASK_COMMENT_ENTITY, contextUser);
      comment.NewRecord();
      comment.TaskID = task.ID;
      comment.PersonID = personId;
      // The batch loaded above already reads its new status: this runs after it was saved, so the
      // prior status comes from the caller.
      comment.Content = content(batch);
      if (!(await comment.Save())) {
        throw new Error(`Batch ${label}: recording the ${action} on its approval Task failed: ${comment.LatestResult?.CompleteMessage ?? 'unknown'}`);
      }
    }
    if (beforeApproval && task.Status !== 'Cancelled') {
      task.Status = 'Cancelled';
      if (!(await task.Save())) {
        throw new Error(`Batch ${label}: closing its approval Task failed: ${task.LatestResult?.CompleteMessage ?? 'unknown'}`);
      }
    }
  }

  // ─── helpers ───────────────────────────────────────────────────────────────

  /** Why a cancel or archive past approval is refused for a user with no linked Person (#212, golive #325, #458). */
  private noLinkedPersonError(batch: mjBizAppsAccountingJournalEntryBatchEntity, contextUser: UserInfo, action: BatchCloseAction = 'cancel'): Error {
    LogError(
      `TasksAppApprovalGate: cannot ${action} batch ${batch.JournalEntryBatchNumber ?? batch.ID} after approval — ` +
      `user ${contextUser.ID} resolved to no active Person record via user entity link or People user link.`,
    );
    return new Error(
      `Your account is not linked to a person record, so this ${action} cannot be recorded on the batch's approval request. ` +
      'Please ask your administrator to link your account, then try again.',
    );
  }

  /** The company's CFO User, or null when none is configured (no hard-fail — see assertMayCancelApproved). */
  private async readCFOUserIdForCompany(companyId: string, contextUser: UserInfo): Promise<string | null> {
    const acp = await this.provider.GetEntityObject<mjBizAppsAccountingAccountingCompanyProfileEntity>(ACP_ENTITY, contextUser);
    if (!(await acp.Load(companyId))) return null;
    return acp.ApprovalCFOUserID ?? null;
  }

  /** The bizapps-common Person linked to this MJ user (the user's People link, else Person.LinkedUserID), or null. */
  private async resolvePersonIdForUser(contextUser: UserInfo): Promise<string | null> {
    requireSqlGuid(contextUser.ID, 'TasksAppApprovalGate.resolvePersonIdForUser');
    try {
      return await ResolvePersonIDForUser(contextUser, this.provider, contextUser);
    } catch (error) {
      throw new Error(`Could not look up the person linked to the current user: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  private async loadBatch(batchId: string, contextUser: UserInfo): Promise<mjBizAppsAccountingJournalEntryBatchEntity> {
    const batch = await this.provider.GetEntityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY, contextUser);
    if (!(await batch.Load(batchId))) throw new Error(`Batch ${batchId} was not found.`);
    return batch;
  }

  /**
   * The CFO User of a company (batches are single-company, D7 — the header carries CompanyID).
   * Hard-fail when the company lacks a configured CFO. Shared by `recordDecision` and, through
   * `resolveCFOPersonIdForCompany`, by the pre-write `assertCanRaise` precondition and the
   * in-transaction `onBatchBuilt`.
   */
  private async resolveCFOUserIdForCompany(companyId: string, contextUser: UserInfo): Promise<string> {
    const acp = await this.provider.GetEntityObject<mjBizAppsAccountingAccountingCompanyProfileEntity>(ACP_ENTITY, contextUser);
    if (!(await acp.Load(companyId))) throw new Error(`Company ${companyId} has no Accounting Company Profile, so its batch approver cannot be found.`);
    const cfo = acp.ApprovalCFOUserID;
    if (!cfo) {
      throw new Error(`No CFO configured for company ${companyId}. Set the Approval CFO on the company's Accounting Company Profile before building batches for approval.`);
    }
    return cfo;
  }

  /**
   * The CFO's active linked Person: the user's own People link first, else People.LinkedUserID, the
   * same rule the Tasks app uses to find the signed-in user's tasks. The approval Task is assigned to
   * this Person, so a CFO without one would never see it; refuse instead.
   */
  private async resolveCFOPersonIdForCompany(companyId: string, contextUser: UserInfo): Promise<string> {
    const cfoUserId = await this.resolveCFOUserIdForCompany(companyId, contextUser);
    let found: Map<string, string>;
    try {
      found = await ResolvePersonIDsForUsers([cfoUserId], this.provider, contextUser, { ActiveOnly: true });
    } catch (error) {
      throw new Error(`Could not look up the Person linked to the Approval CFO of company ${companyId}: ${error instanceof Error ? error.message : String(error)}`);
    }
    const personId = found.get(cfoUserId.toLowerCase());
    if (!personId) {
      throw new Error(
        `The Approval CFO on company ${companyId}'s Accounting Company Profile (user ${cfoUserId}) is not linked to an active Person, ` +
        `so the batch's approval task would not appear in anyone's Tasks inbox. An administrator must link that user to a Person before batches are built for approval.`,
      );
    }
    return personId;
  }

  private async resolveApprovalTaskTypeId(contextUser: UserInfo): Promise<string> {
    const res = await this.viewProvider.RunView<mjBizAppsTasksTaskTypeEntity>(
      { EntityName: TASK_TYPE_ENTITY, ExtraFilter: `Name='${APPROVAL_REQUEST_TASK_TYPE.replace(/'/g, "''")}'`, MaxRows: 1, ResultType: 'entity_object', BypassCache: true },
      contextUser,
    );
    const type = res.Results?.[0];
    if (!res.Success || !type) throw new Error(`The '${APPROVAL_REQUEST_TASK_TYPE}' task type is not set up, so no approval task can be raised. Make sure the Accounting and Tasks app metadata is installed.`);
    return type.ID;
  }

  /** The People EntityID, the assignee entity of the approval Task (#387). */
  private personEntityId(): string {
    const entity = this.provider.EntityByName(PERSON_ENTITY);
    if (!entity) throw new Error(`The '${PERSON_ENTITY}' entity is missing from the metadata, so the approval task cannot be assigned.`);
    return entity.ID;
  }

  /**
   * The approval Task linked to this batch via a polymorphic Task Link. Used only by onBatchBuilt, to
   * confirm the link the build just created; every later read goes through the stamped
   * ApprovalTaskID instead (resolveStampedApprovalTask), because Task Links are writable through the
   * tasks app.
   */
  private async resolveBatchTask(batchId: string, contextUser: UserInfo): Promise<mjBizAppsTasksTaskEntity | null> {
    // batchId can arrive raw from a remote caller and is interpolated into the filter below —
    // validate, don't escape (a batch id is always a UUID; anything else is refused).
    requireSqlGuid(batchId, 'TasksAppApprovalGate.resolveBatchTask');
    const batchEntityId = this.batchEntityId();
    const linkRes = await this.viewProvider.RunView<mjBizAppsTasksTaskLinkEntity>(
      { EntityName: TASK_LINK_ENTITY, ExtraFilter: `EntityID='${batchEntityId}' AND RecordID='${batchId}'`, OrderBy: '__mj_CreatedAt DESC', ResultType: 'entity_object', BypassCache: true },
      contextUser,
    );
    const link = linkRes.Results?.[0];
    if (!link) return null;
    const task = await this.provider.GetEntityObject<mjBizAppsTasksTaskEntity>('MJ_BizApps_Tasks: Tasks', contextUser);
    return (await task.Load(link.TaskID)) ? task : null;
  }

  /** Resolve the Journal Entry Batches EntityID for Task Link filtering. */
  private batchEntityId(): string {
    const entity = this.provider.EntityByName(BATCH_ENTITY);
    if (!entity) throw new Error(`The '${BATCH_ENTITY}' entity is missing from the metadata, so the approval task cannot be linked.`);
    return entity.ID;
  }

  private async runViewsBatch(queries: RunViewParams[], contextUser: UserInfo): Promise<RunViewResult[]> {
    const vp = this.viewProvider;
    if (typeof vp.RunViews === 'function') {
      return vp.RunViews(queries, contextUser);
    }
    return Promise.all(queries.map(q => vp.RunView(q, contextUser)));
  }

  /**
   * The Task's terminal decisions of the given kind: approvals (Approved/ApprovedWithConditions) or
   * rejections (any other terminal outcome). Batches decisions and terminal outcomes in ONE RunViews
   * round-trip instead of two sequential queries.
   */
  private async terminalDecisions(taskId: string, kind: 'Approval' | 'Rejection', contextUser: UserInfo): Promise<mjBizAppsTasksTaskDecisionEntity[]> {
    requireSqlGuid(taskId, 'TasksAppApprovalGate.terminalDecisions');
    const [decRes, outcomeRes] = await this.runViewsBatch(
      [
        { EntityName: TASK_DECISION_ENTITY, ExtraFilter: `TaskID='${taskId}'`, ResultType: 'entity_object', BypassCache: true },
        { EntityName: TASK_DECISION_OUTCOME_ENTITY, ExtraFilter: `IsTerminal=1`, ResultType: 'entity_object', BypassCache: true },
      ],
      contextUser,
    );
    if (!decRes?.Success) throw new Error(`Could not read the decisions on approval task ${taskId}: ${decRes?.ErrorMessage ?? 'unknown error'}`);
    const decisions = (decRes.Results ?? []) as mjBizAppsTasksTaskDecisionEntity[];
    if (decisions.length === 0) return [];
    const outcomes = ((outcomeRes?.Results ?? []) as mjBizAppsTasksTaskDecisionOutcomeEntity[])
      .filter(o => IsTaskDecisionOutcomeCode(o.Code) && IsApprovalOutcome(o.Code) === (kind === 'Approval'))
      .map(o => o.ID);
    return decisions.filter(d => outcomes.some(oid => UUIDsEqual(oid, d.OutcomeID)));
  }

  /**
   * Every bizapps-common Person bound to an MJ user (own People link first, then LinkedUserID Persons
   * oldest first). The separation-of-duties checks need ALL of them, not the one Person
   * ResolvePersonIDsForUsers picks: a Person shared by the CFO and the builder must be caught
   * whichever link binds it to each.
   */
  private async personIdsForUserId(userId: string, contextUser: UserInfo): Promise<string[]> {
    try {
      return await ResolveAllPersonIDsForUser(userId, this.provider, contextUser);
    } catch (error) {
      throw new Error(`Could not look up the Persons linked to user ${userId}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /** The builder's Person for the Task's CreatedByPersonID, or undefined when they have none. */
  private async builderPersonId(userId: string, contextUser: UserInfo): Promise<string | undefined> {
    let found: Map<string, string>;
    try {
      found = await ResolvePersonIDsForUsers([userId], this.provider, contextUser);
    } catch (error) {
      throw new Error(`Could not look up the Person linked to the batch's builder (user ${userId}): ${error instanceof Error ? error.message : String(error)}`);
    }
    return found.get(userId.toLowerCase());
  }
}
