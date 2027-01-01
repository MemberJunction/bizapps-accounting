/**
 * @mj-biz-apps/accounting-core-entities-server
 *
 * Server-side entity subclasses for BizApps Accounting entities. These
 * @RegisterClass-decorated classes override Save() / Delete() to add
 * lifecycle hooks that previously lived in stored procs — and now flow
 * through BaseEntity so __mj.RecordChange captures audit history for every
 * row created or modified.
 *
 * See `workflows-and-agents.plan.md` for the full W1–W9 hook design.
 *
 * Import this package from your server bootstrap (already wired in
 * `@mj-biz-apps/accounting-server/src/index.ts`) to ensure @RegisterClass
 * decorators fire at startup.
 */
export { AccountingCompanyProfileEntityServer } from './AccountingCompanyProfileEntityServer.js';
export { JournalEntryEntityServer } from './JournalEntryEntityServer.js';
export { JournalEntryLineEntityServer } from './JournalEntryLineEntityServer.js';
export { JournalEntryLineDimensionEntityServer, LoadJournalEntryLineDimensionEntityServer } from './JournalEntryLineDimensionEntityServer.js';
export { JournalEntryBatchEntityServer, type ApprovedContentCheck, type ERPNotPostedBasis, type JournalEntryBatchCancelOptions } from './JournalEntryBatchEntityServer.js';
export { GLAccountEntityServer, BusinessCentralAccountNumberError, ExternalBankAccountNumberError, BUSINESS_CENTRAL_ACCOUNT_NUMBER_MAX_LENGTH } from './GLAccountEntityServer.js';
export { DimensionEntityServer, LoadDimensionEntityServer } from './DimensionEntityServer.js';
export { DimensionValueEntityServer, LoadDimensionValueEntityServer } from './DimensionValueEntityServer.js';
export { GLAccountLinkEntityServer, LoadGLAccountLinkEntityServer } from './GLAccountLinkEntityServer.js';
export { IntercompanyAccountMatchEntityServer } from './IntercompanyAccountMatchEntityServer.js';
export { JournalEntryTypeEntityServer, LoadJournalEntryTypeEntityServer } from './JournalEntryTypeEntityServer.js';
export { FinanceExceptionEntityServer, LoadFinanceExceptionEntityServer } from './FinanceExceptionEntityServer.js';
// (AccountingPeriodEntityServer removed 2026-07-06 — AccountingPeriod retired, CH-1.)

// Internal helpers exported for use by future EntityServer classes (period
// close, FX revaluation, etc.) and by the AccountingService façade in
// `@mj-biz-apps/accounting-server`.
export {
  DEFAULT_CHART_OF_ACCOUNTS,
  DEFAULT_GL_ACCOUNT_REFS,
} from './SeedData.js';
export type { SeededGLAccount } from './SeedData.js';
export { getNextJournalEntryNumber, getNextJournalEntryBatchNumber } from './SequenceService.js';
// Validate-don't-escape UUID guards for SQL predicate interpolation (2026-09-05 security sweep) —
// use these anywhere a client-supplied id reaches an ExtraFilter string.
export { isSqlGuid, requireSqlGuid, sqlGuidLiteral } from './SqlGuards.js';
export { requireDateBound, loadTodayBusiness, type DateBound } from './BusinessDay.js';
export {
  LookupJournalEntryTypeByCode,
  LookupJournalEntryTypeByID,
  RequireJournalEntryTypeID,
  GetJournalEntryBatchSummaryEntryType,
} from './JournalEntryTypes.js';
export type { JournalEntryTypeRow } from './JournalEntryTypes.js';

// (JournalEntryValidation retired 2026-07-24, phase-2 sweep — its per-record rules live in
//  JournalEntryEntityServer.Validate/ValidateAsync; nothing consumed the standalone module.
//  Git history keeps it if a batch-side pre-lock validator is ever wanted again.)

// S1 — batching engine: net a company's Pending JEs into a SINGLE-COMPANY batch (D7) whose
// summary is a JournalEntryBatchSummary JournalEntry, lock + dispatch (CFO-approval gate + ERP-post seam).
export {
  buildJournalEntryBatch,
  buildJournalEntryBatchFromExplicitIds,
  buildJournalEntryBatchFromView,
  classifyViewEntries,
  previewBatch,
  pendingCandidateFilter,
  APPROVED_OR_NO_APPROVAL_NEEDED_CLAUSE,
  IsAwaitingManualApproval,
  outOfOrderSkipCount,
  perCompanySubtotals,
  pendingCompanies,
  EmptyJournalEntryBatchError,
  JournalEntryBatchFromViewError,
  JournalEntryBatchPostingDateError,
  approveJournalEntryBatch,
  sendJournalEntryBatch,
  autoPostJournalEntryBatch,
  assertAutoPostPolicy,
  assertAutoPostCaller,
  AutoPostDispatchError,
  resumeJournalEntryBatchPosting,
  findStrandedJournalEntries,
  recordDispatchFailure,
  JournalEntryBatchFailureNotRecordedError,
  cancelJournalEntryBatch,
  regenerateJournalEntryBatch,
  netLines,
  resolveExternalAccount,
  resolveERPAccount,
  resolveExternalDimensions,
  mockErpPoster,
  unavailableErpLookup,
  ErpPostingUnconfirmedError,
  JournalEntryBatchSendRefusedError,
  JournalEntryBatchPostedDuringCancelError,
  JournalEntryBatchMismatchDuringCancelError,
  AutoApproveGate,
} from './JournalEntryBatchEngine.js';
export type {
  JournalEntryBatchTargetSystem,
  DimRef,
  ExternalDimensionRef,
  ERPAccountRef,
  NettableLine,
  NetGroup,
  BuildJournalEntryBatchResult,
  BuildJournalEntryBatchOptions,
  BuildJournalEntryBatchFromViewOptions,
  JournalEntryBatchPreviewEntry,
  AffectedAccount,
  JournalEntryBatchPreviewResult,
  ErpPostResult,
  ErpPoster,
  ErpJournalLookup,
  ErpJournalLookupResult,
  ErpPostingUnconfirmedKind,
  JournalEntryBatchApprovalGate,
  JournalEntryBatchCancelGate,
  CancelJournalEntryBatchOptions,
  RecordedCancellation,
  RecordedArchive,
  SendJournalEntryBatchOptions,
  AutoPostJournalEntryBatchResult,
  DispatchFailureRecord,
  ResumeJournalEntryBatchPostingResult,
  StrandedJournalEntryBatch,
  StrandedJournalEntryRecovery,
} from './JournalEntryBatchEngine.js';

// S1 — the REAL CFO-approval gate, backed by the bizapps-tasks app (replaces AutoApproveGate in
// production). See TasksAppApprovalGate.ts.
export { TasksAppApprovalGate } from './TasksAppApprovalGate.js';
export type { RecordedTaskDecision } from './TasksAppApprovalGate.js';
export {
  applyApprovalTaskDecision,
  recordJournalEntryBatchDecision,
  withBatchDecisionLock,
  type ApprovalTaskDecisionResult,
} from './JournalEntryBatchTaskDecision.js';

// Where sendJournalEntryBatch and cancelJournalEntryBatch get their gate, ERP poster and lookup (#233). Register a subclass at a higher
// priority to replace them; callers can no longer pass their own.
export { JournalEntryBatchDispatchServices } from './JournalEntryBatchDispatchServices.js';

// (ScheduledJournalEntryService retired 2026-07-23 — the schedule tables were dropped in the
//  rewritten baseline (plan D15: rev-rec is REAL forward-dated JEs written at booking).
//  ChartOfAccountsMappingService retired 2026-07-23 — the mapping table was dropped; the account
//  Code / GLAccount.ExternalAccountID is the ERP wire identity. Both live in git history.)

// (AssociationDemoSeedData moved to test-harnesses/server/ 2026-07-27 — demo fixtures are dev/test
//  assets and must not ship in this package; seed-demo.ts consumes it locally via tsx.)

// The accounting ENGINE (plan §2.2-2.3): server write path over the browser-safe cache, plus the
// Accounting.CreateJournalEntry remotable op (code-only — registered via LoadCreateJournalEntryOperation).
// The contract + pure pipeline types live in @mj-biz-apps/accounting-engine-base — import them from there.
export { AccountingEngine } from './AccountingEngine.js';
export {
  AccountingERPEngine,
  createAccountingERPPoster,
  createAccountingERPLookup,
  LoadAccountingERPEngine,
} from './AccountingERPEngine.js';
export {
  BaseAccountingERPProvider,
  BusinessCentralERPProvider,
  QuickBooksERPProvider,
  LoadAccountingERPProviders,
} from './BaseAccountingERPProvider.js';
export type {
  CreateERPJournalInput,
  FindERPJournalInput,
  ERPPostedJournalLine,
  FindERPJournalResult,
} from './BaseAccountingERPProvider.js';
export { RunERPSyncOperation, LoadRunERPSyncOperation } from './RunERPSyncOperation.js';
export { CreateJournalEntryOperation, LoadCreateJournalEntryOperation } from './CreateJournalEntryOperation.js';
export { CreateJournalEntriesOperation, LoadCreateJournalEntriesOperation } from './CreateJournalEntriesOperation.js';
export {
  GenerateReversalOperation,
  LoadGenerateReversalOperation,
  type GenerateReversalInput,
  type GenerateReversalOutput,
} from './GenerateReversalOperation.js';
export {
  RedatePendingJournalEntriesOperation,
  LoadRedatePendingJournalEntriesOperation,
  RedateProblems,
  NamedEntriesFilter,
  type RedatePendingJournalEntriesInput,
  type RedatePendingJournalEntriesOutput,
  type RedatedJournalEntry,
  type RedateCandidate,
  type CompanyDateRules,
} from './RedatePendingJournalEntriesOperation.js';
export {
  GetJournalEntryStatesOperation,
  LoadGetJournalEntryStatesOperation,
  MAX_JOURNAL_ENTRY_STATE_IDS,
  type GetJournalEntryStatesInput,
  type GetJournalEntryStatesOutput,
  type JournalEntryState,
} from './GetJournalEntryStatesOperation.js';
export {
  BuildJournalEntryBatchOperation,
  PreviewJournalEntryBatchOperation,
  RegenerateJournalEntryBatchOperation,
  DispatchJournalEntryBatchOperation,
  DispatchApprovedJournalEntryBatchesOperation,
  RecordJournalEntryBatchDecisionOperation,
  GetJournalEntryBatchApprovalStateOperation,
  ArchiveJournalEntryBatchOperation,
  CancelJournalEntryBatchOperation,
  ResumeJournalEntryBatchPostingOperation,
  GetStrandedJournalEntriesOperation,
  LoadJournalEntryBatchOperations,
  type JournalEntryBatchCriteriaInput,
  type PreviewJournalEntryBatchInput,
  type BuildJournalEntryBatchInput,
  type BuildJournalEntryBatchOutput,
  type RegenerateJournalEntryBatchInput,
  type DispatchJournalEntryBatchInput,
  type DispatchJournalEntryBatchOutput,
  type DispatchApprovedJournalEntryBatchesInput,
  type DispatchApprovedJournalEntryBatchesOutput,
  type DispatchApprovedJournalEntryBatchOutcome,
  type JournalEntryBatchDecisionOutcome,
  type RecordJournalEntryBatchDecisionInput,
  type RecordJournalEntryBatchDecisionOutput,
  type GetJournalEntryBatchApprovalStateInput,
  type GetJournalEntryBatchApprovalStateOutput,
  type ArchiveJournalEntryBatchInput,
  type ArchiveJournalEntryBatchOutput,
  type CancelJournalEntryBatchInput,
  type CancelJournalEntryBatchOutput,
  type ResumeJournalEntryBatchPostingInput,
  type ResumeJournalEntryBatchPostingOutput,
  type GetStrandedJournalEntriesOutput,
} from './JournalEntryBatchOperations.js';
// Every Approved batch through the per-batch send: shared by the hourly dispatch action and the
// Send approved batches operation (bc-aidp-next-golive#451).
export {
  approvedBatchFilter,
  readApprovedJournalEntryBatches,
  dispatchApprovedJournalEntryBatch,
  dispatchApprovedJournalEntryBatches,
  type ApprovedBatchDispatchFilter,
  type ApprovedBatchDispatchOutcome,
} from './ApprovedBatchDispatch.js';

// Finance exceptions (golive #279): the month-end review list. Three remote operations —
// Accounting.GetFinanceExceptionTypes / RaiseFinanceExceptions / ClearFinanceException — over the
// typed bases CodeGen emits into @mj-biz-apps/accounting-entities. Registered via
// LoadFinanceExceptionOperations. The status guard on FinanceException is FinanceExceptionEntityServer.
export {
  GetFinanceExceptionTypesOperation,
  RaiseFinanceExceptionsOperation,
  ClearFinanceExceptionOperation,
  LoadFinanceExceptionOperations,
} from './FinanceExceptionOperations.js';
export {
  FINANCE_EXCEPTION_TYPE_ENTITY,
  FinanceExceptionClearContextFor,
  UserCanClearFinanceExceptions,
  ParseFinanceExceptionConfiguration,
} from './FinanceExceptions.js';
// Who may clear which finance exception (golive #320 §4): per-type, unattributed-creator and
// escalated-creator rights a host turns on by granting them to its roles.
export {
  FINANCE_EXCEPTIONS_CLEAR_AUTH,
  FINANCE_EXCEPTIONS_CLEAR_TYPE_AUTH_PREFIX,
  FINANCE_EXCEPTIONS_CLEAR_UNATTRIBUTED_AUTH,
  FINANCE_EXCEPTIONS_ESCALATED_CREATOR_AUTH,
  FINANCE_EXCEPTIONS_CLEAR_ESCALATED_AUTH,
  FinanceExceptionClearTypeAuthName,
  IsFinanceExceptionRuleGranted,
  HoldsAnyFinanceExceptionClearRight,
  ResolveFinanceExceptionClearRule,
  HoldsFinanceExceptionClearRule,
  FinanceExceptionClearRuleRefusal,
  type FinanceExceptionClearRuleKind,
  type FinanceExceptionClearRule,
  type FinanceExceptionClearRefusal,
  type FinanceExceptionClearSubject,
  type FinanceExceptionClearContext,
  type FinanceExceptionClearResolution,
} from './FinanceExceptionClearPolicy.js';
export { FINANCE_EXCEPTION_ENTITY } from './FinanceExceptionEntityServer.js';

// Manual journal entry approval (golive #353, #320 §3): a manual entry saved while its company has a
// ManualJournalEntryApprovalThreshold is routed to the approver role or the Approval CFO and stays out
// of every batch until approved. Decided through Accounting.RecordManualJournalEntryDecision.
export {
  ManualJournalEntryApprovalService,
  ManualJournalEntryApprovalError,
  RouteManualJournalEntryApproval,
  AssertMayDecideManualJournalEntry,
  IsManualJournalEntry,
  type ManualJournalEntryApprovalLevel,
  type ManualJournalEntryApprovalPolicy,
  type ManualJournalEntryApprovalPlan,
  type ManualJournalEntryRoutingInput,
  type ManualJournalEntryDeciderInput,
  type ManualJournalEntryDecisionResult,
  type ManualJournalEntrySaveAction,
} from './ManualJournalEntryApproval.js';
export {
  RecordManualJournalEntryDecisionOperation,
  LoadManualJournalEntryOperations,
  type RecordManualJournalEntryDecisionInput,
  type RecordManualJournalEntryDecisionOutput,
} from './ManualJournalEntryOperations.js';

// Unified Inbox notifications (Wave 4A): NotificationEngine delivery for Finance Exceptions
// and ERP Sync / Batch Dispatch failures, plus ActionCompletedAt sync on clear.
export {
  ACCOUNTING_APPLICATION_ID,
  ACCOUNTING_FINANCE_EXCEPTION_RAISED_TYPE,
  ACCOUNTING_ERP_SYNC_DISPATCH_FAILED_TYPE,
  SendAccountingNotifications,
  ResolveFinanceExceptionReviewerUserIDs,
  ResolveAccountingAdminUserIDs,
  NotifyFinanceExceptionRaised,
  StampAccountingActionNotificationsCompleted,
  NotifyERPSyncFailed,
  NotifyBatchDispatchFailed,
  type AccountingNotificationPriority,
  type ExtendedSendNotificationParams,
  type AccountingNotificationPayload,
  type FinanceExceptionRaisedNotificationInput,
  type FailedBatchDispatchSummary,
} from './AccountingNotifications.js';
