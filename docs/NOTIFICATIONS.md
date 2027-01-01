# BizApps Accounting — Unified Inbox Notifications

## 1. Overview & Architecture

BizApps Accounting integrates with MemberJunction's **Unified Inbox** through `@memberjunction/notifications` (`NotificationEngine.Instance.SendNotification`) for Accounting-owned operational alerts, while strictly delegating **Journal Entry Batch** (and manual JE) approvals to [`bizapps-tasks`](https://github.com/MemberJunction/bizapps-tasks) and enriching those approval cards via `JournalEntryBatchApprovalDetailPlugin`.

Key architectural properties:

1. **Metadata-Driven Notification Types**: Accounting ships its `MJ: User Notification Types` records in [`metadata/notification-types/.accounting-notification-types.json`](../metadata/notification-types/.accounting-notification-types.json), synced via [`metadata/notification-types/.mj-sync.json`](../metadata/notification-types/.mj-sync.json).
2. **Forward-Compatible Unified Inbox Envelope**: `packages/CoreEntitiesServer/src/AccountingNotifications.ts` defines `ExtendedSendNotificationParams` (carrying `priority`, `needsAction`, `sourceApplicationId`, `resourceEntityName`) and stamps every notification with `ACCOUNTING_APPLICATION_ID` (`08BC1CF8-7BBE-4798-A933-091BD87547BC`, from `metadata/applications/.bizapps-accounting-application.json`). This compiles cleanly against MJ `6.3.0-edge.4` and enables full Unified Inbox prioritization, filtering, and `ActionCompletedAt` resolution on MJ `6.3.0-edge.10+`.
3. **Post-Commit, Best-Effort Delivery**: Every notification helper (`NotifyFinanceExceptionRaised`, `NotifyERPSyncFailed`, `NotifyBatchDispatchFailed`, `StampAccountingActionNotificationsCompleted`) runs *after* primary transactions commit, catches and logs all errors via `LogError`, and never rolls back accounting writes or ERP sync runs.
4. **Automatic `Needs you` Resolution (`ActionCompletedAt`)**: When `Accounting.ClearFinanceException` clears an exception (`Reviewed` or `Corrected`), `StampAccountingActionNotificationsCompleted` stamps `ActionCompletedAt = now` on every open `MJ: User Notifications` row referencing that `FinanceException.ID`, immediately clearing the item from every reviewer's Unified Inbox `Needs you` queue.

```mermaid
flowchart LR
    FE["Accounting.RaiseFinanceExceptions"] -->|"New Open exception (SoD excludes creator)"| NE["MJ NotificationEngine"]
    CLR["Accounting.ClearFinanceException"] -->|"Stamp ActionCompletedAt"| UN["MJ: User Notifications"]
    SYNC["AccountingERPEngine.SyncMasterData"] -->|"Connection failure"| NE
    DISP["dispatchApprovedJournalEntryBatches"] -->|"Failed / unposted batch"| NE
    NE --> UN --> INBOX["MJ Unified Inbox"]

    BATCH["BuildJournalEntryBatch"] -->|"TasksAppApprovalGate (CFO Person)"| TASKS["bizapps-tasks (Task Approval Requested)"]
    TASKS --> CARD["TaskApprovalNotificationCard"]
    PLUGIN["JournalEntryBatchApprovalDetailPlugin (@mj-biz-apps/accounting-engine-base)"] -.->|"ClassFactory StampClassName"| CARD
    CARD --> INBOX
```

---

## 2. Notification Types

| Type Name | Trigger | Recipients | Priority | NeedsAction | Default Channels | Card Driver | Code Location |
|---|---|---|---|---|---|---|---|
| **Accounting: Finance Exception Raised** | `Accounting.RaiseFinanceExceptions` inserts a **new** `Open` `FinanceException` row (`Created === true`). Duplicate raises and inactive exception types emit nothing. | Active, non-system MJ users authorized under `FinanceExceptionClearPolicy` (`ResolveFinanceExceptionReviewerUserIDs`), **strictly excluding `SourceCreatedByUserID`** (separation of duties). Falls back to Finance/Admin roles if the authorization catalog is empty. | `High` | `true` | In-App, Email (`DefaultInApp: true`, `DefaultEmail: true`, `DefaultSMS: false`) | Standard Unified Inbox card (deep-links to `MJ_BizApps_Accounting: Finance Exceptions`; auto-completed via `ActionCompletedAt` when cleared) | `packages/CoreEntitiesServer/src/AccountingNotifications.ts`, `packages/CoreEntitiesServer/src/FinanceExceptions.ts` |
| **Accounting: ERP Sync / Dispatch Failed** | 1. `AccountingERPEngine.SyncMasterData` completes with one or more failed ERP connections (`!r.Success`).<br>2. `dispatchApprovedJournalEntryBatches` completes with one or more batches needing attention (`needsAttention === true`: ERP returned `Failed`, or pre-send refusal left the batch `Approved`). | Active, non-system holders of `JournalEntryBatches.Operate`, `FinanceExceptions.Clear`, or Finance/Accounting/Administrator roles (`ResolveAccountingAdminUserIDs`). For batch dispatch failures, also merges each failed batch's `BatchedByUserID` and `ApprovedByUserID`. | `High` | `true` | In-App, Email (`DefaultInApp: true`, `DefaultEmail: true`, `DefaultSMS: false`) | Standard Unified Inbox card (deep-links to `MJ: Company Integrations` for single-connection sync failure or `MJ_BizApps_Accounting: Journal Entry Batches` for single-batch dispatch failure) | `packages/CoreEntitiesServer/src/AccountingNotifications.ts`, `packages/CoreEntitiesServer/src/AccountingERPEngine.ts`, `packages/CoreEntitiesServer/src/ApprovedBatchDispatch.ts` |

### Metadata Details (`metadata/notification-types/.accounting-notification-types.json`)

| Type Name | Seeded Primary Key (`ID`) | `AllowUserPreference` | `AutoExpireDays` | `WrapInBrandKit` | `Icon` / `Color` | Sort `Priority` |
|---|---|---|---|---|---|---|
| **Accounting: Finance Exception Raised** | `9E4A6B12-3C7D-4E81-A5F2-1B8C9D4E7A01` | `true` | `30` | `true` | `fa-scale-unbalanced` / `#B3261E` | `10` |
| **Accounting: ERP Sync / Dispatch Failed** | `9E4A6B12-3C7D-4E81-A5F2-1B8C9D4E7A02` | `true` | `30` | `true` | `fa-arrows-rotate` / `#D32F2F` | `15` |

> **Delegated Approval Notifications (Owned by `bizapps-tasks`)**
> Journal Entry Batch approvals (task type `ACCOUNTING_JE_BATCH_APPROVAL`) and manual JE approvals are **not** Accounting notification types — they delegate to `bizapps-tasks` (`Task Approval Requested`), enriched in the Unified Inbox by `JournalEntryBatchApprovalDetailPlugin` (see §3.1 & §3.2).

---

## 3. App-Specific Deep Dives

### 3.1 Why JE Batch Approvals Delegate to `bizapps-tasks`

BizApps Accounting deliberately **does not** create an `Accounting: JE Batch Approval Requested` notification type. Instead, every Journal Entry Batch approval flows end-to-end through `bizapps-tasks` as the single system of record for CFO Separation of Duties (SoD):

1. **Task Creation & CFO Resolution (`TasksAppApprovalGate`)**: When a batch is built, `TasksAppApprovalGate.onBatchBuilt(batchId)` (`packages/CoreEntitiesServer/src/TasksAppApprovalGate.ts`) resolves the company's `AccountingCompanyProfile.ApprovalCFOUserID` → active linked `MJ_BizApps_Common: People` record (hard-failing if missing — no silent role fallback) and calls `TaskOrchestrationService.CreateApprovalRequest` under task type `ACCOUNTING_JE_BATCH_APPROVAL` (`Journal Entry Batch Approval`, seeded in `metadata/task-types/.accounting-task-types.json`), stamping `JournalEntryBatch.ApprovalTaskID` in the same transaction.
2. **Single Notification Emission**: Creating and assigning the approval Task causes `bizapps-tasks` to emit **`Task Approval Requested`** to the CFO's Unified Inbox. Emitting a second notification from Accounting would double-notify the CFO for the same decision and split action completion state across two cards.
3. **Bi-Directional Decision Execution (`JournalEntryBatchTaskDecision.ts`)**:
   - The `ACCOUNTING_JE_BATCH_APPROVAL` task type binds `OnCompleteActionID` and `OnRejectActionID` to `Accounting.ApplyJournalEntryBatchTaskDecision` (`B4242C42-1856-4D8D-A5A1-255202B11855`).
   - Whether the CFO clicks **Approve Batch** / **Return Batch** directly on the Unified Inbox `TaskApprovalNotificationCard`, acts in the Tasks app, or uses the Accounting Batches page (`Accounting.RecordJournalEntryBatchDecision`), both paths converge under `withBatchDecisionLock` in `packages/CoreEntitiesServer/src/JournalEntryBatchTaskDecision.ts`, enforce CFO authority and `IsRefusedSelfApproval`, and transition the batch to `Approved` or `Cancelled`.
4. **Clean Operational Division**:
   - **`FinanceExceptions.ts` → `AccountingNotifications.ts`**: `RaiseFinanceExceptions` calls `NotifyFinanceExceptionRaised` post-commit only for newly created exceptions (`item.Created === true`), respecting `FinanceExceptionClearPolicy` and excluding `SourceCreatedByUserID`. `ClearFinanceException` calls `StampAccountingActionNotificationsCompleted` post-commit to mark all open reviewer notifications done.
   - **`AccountingERPEngine.ts` → `AccountingNotifications.ts`**: `SyncMasterData` (run nightly by `Accounting — ERP master data (daily)` or on demand) calls `NotifyERPSyncFailed(results, user, provider)` whenever any active ERP connection fails. (Connections skipped because they have no entity maps for the requested objects return `Success: true` and do not trigger alerts.)
   - **`ApprovedBatchDispatch.ts` → `AccountingNotifications.ts`**: `dispatchApprovedJournalEntryBatches` (run hourly by `Accounting — Dispatch approved journal entry batches (hourly)` or via the UI's "Send approved batches" button) collects every batch with `needsAttention === true` (ERP returned `Failed` or pre-send refusal left the batch `Approved`, excluding batches claimed concurrently by another send via `JournalEntryBatchSendRefusedError`) and sends one aggregated `NotifyBatchDispatchFailed` alert per run to admins plus `BatchedByUserID` and `ApprovedByUserID`.

### 3.2 `JournalEntryBatchApprovalDetailPlugin` (`TaskApprovalNotificationCard` Integration)

- **Source File**: `packages/EngineBase/src/JournalEntryBatchApprovalDetailPlugin.ts` (exported from `@mj-biz-apps/accounting-engine-base`, framework-agnostic L0 package).
- **Registration & Tree-Shaking Anchor**:
  - Defines a local `BaseTaskApprovalDetailPluginAnchor` class stamped via `StampClassName(BaseTaskApprovalDetailPluginAnchor, 'BaseTaskApprovalDetailPlugin')` so `@mj-biz-apps/accounting-engine-base` stays browser-safe with zero build-time dependency on `@mj-biz-apps/tasks-core`, while `MJGlobal.Instance.ClassFactory` resolves it when `TaskApprovalNotificationCard` queries for `BaseTaskApprovalDetailPlugin`.
  - Registered with `@RegisterClass(BaseTaskApprovalDetailPluginAnchor, 'MJ_BizApps_Accounting: Journal Entry Batches')` and `StampClassName(JournalEntryBatchApprovalDetailPlugin, 'JournalEntryBatchApprovalDetailPlugin')`.
  - Declares `PluginKey = 'MJ_BizApps_Accounting: Journal Entry Batches'` and `AlternateKeys = ['ACCOUNTING_JE_BATCH_APPROVAL', 'Journal Entry Batch Approval']`.
  - Imported and anchored in `@mj-biz-apps/accounting-ng`'s `LoadBizAppsAccountingClient()` (`packages/Angular/src/public-api.ts`) via `LoadJournalEntryBatchApprovalDetailPlugin()` so Angular bundlers retain the `@RegisterClass` side effect at Explorer startup.
- **Synchronous `BuildSummary` & Live `LoadEnrichedSummary`**:
  - `CanHandle(context)` matches case-insensitively against `LinkedEntityName`, `TaskTypeCode`, `TaskTypeName`, or any `context.Links[].EntityName`.
  - `LoadEnrichedSummary(context, provider, contextUser)` validates the batch UUID via `IsValidUUID`, reads live fields (`ID`, `JournalEntryBatchNumber`, `Company`, `TargetSystem`, `PostingDate`, `Status`, `TotalEntries`, `TotalDebits`, `TotalCredits`) via `RunView` (`ResultType: 'simple'`, `MaxRows: 1`), merges them into `DomainPayload`, and delegates to `BuildSummary`. Returns `null` safely on RLS denial or missing records so card rendering never breaks.
- **Displayed Fields & Actions**:
  - **Header**: Category `Journal Entry Batch`, icon `fa-solid fa-book`, subtitle `<BatchNumber> · <Target ERP>` (humanizing `BusinessCentral` → `Business Central`, `QuickBooks`, `NetSuite`, `Sage`, `Xero`).
  - **Badges**: Target ERP (`info`), Batch Status (`Approved`/`Posted` = `success`, `Failed`/`Cancelled` = `danger`, `Pending`/`Sent` = `warning`), and Balance Check (`Balanced` in `success` when `|TotalDebits - TotalCredits| < 0.005`, otherwise `Out of Balance` in `danger`).
  - **KPI Metrics**: `Total Debits`, `Total Credits`, `Entries` (or `Lines` when `lineCount` is supplied), `Posting Date` (`YYYY-MM-DD`).
  - **Metadata Rows**: `Batch`, `Company`, `Target ERP`, `Posting Date`, `Entry Count` / `Line Count`, `Total Debits`, `Total Credits`, `Requested By`, `Assigned Role`.
  - **Actions**: `Open JE Batch` (navigates to `MJ_BizApps_Accounting: Journal Entry Batches` record, falling back to the Task record), `Approve Batch`, `Return Batch`.

---

## 4. Deduplication Rules & Internal vs. External Boundary

### Deduplication & Separation-of-Duties Rules

| Mechanism | Rule / Invariant | Enforcement Point |
|---|---|---|
| **Finance Exception raise idempotency** | `RaiseFinanceExceptions` locks `(FinanceExceptionTypeID, DedupeKey)` (SQL Server `UPDLOCK, HOLDLOCK`; PostgreSQL `pg_advisory_xact_lock` + `FOR UPDATE`) and only calls `NotifyFinanceExceptionRaised` when `item.Created === true`. Repeat raises of an existing exception (including creator refreshes on `Open` rows) emit **zero** notifications. | `RaiseFinanceExceptions()` in `packages/CoreEntitiesServer/src/FinanceExceptions.ts` |
| **Strict SoD creator exclusion** | `ResolveFinanceExceptionReviewerUserIDs` unconditionally excludes `SourceCreatedByUserID`, inactive users, and the MJ system user. A user who created the underlying record is never notified to clear their own exception. | `ResolveFinanceExceptionReviewerUserIDs()` in `packages/CoreEntitiesServer/src/AccountingNotifications.ts` |
| **Unattributed exception routing** | When `CreatorUnresolved = true` and no `ClearUnattributed` grant resolves a specific rule, `ResolveFinanceExceptionReviewerUserIDs` alerts all active holders of any Finance clear right (`HoldsAnyFinanceExceptionClearRight`) so a login can be linked and the exception unblocked. | `ResolveFinanceExceptionReviewerUserIDs()` in `packages/CoreEntitiesServer/src/AccountingNotifications.ts` |
| **Auto-completion of `Needs you` on clear** | `ClearFinanceException` calls `StampAccountingActionNotificationsCompleted(financeExceptionId)` post-commit to stamp `ActionCompletedAt` on every open `MJ: User Notifications` row for that exception (safely no-oping on pre-Edge-10 schemas that lack `ActionCompletedAt`). | `ClearFinanceException()` in `FinanceExceptions.ts`, `StampAccountingActionNotificationsCompleted()` in `AccountingNotifications.ts` |
| **Recipient list deduplication** | `SendAccountingNotifications` and `ResolveAccountingAdminUserIDs` deduplicate user IDs case-insensitively (`deduplicateUserIds`), so a user holding both `JournalEntryBatches.Operate` and `BatchedByUserID` receives exactly one notification per run. | `AccountingNotifications.ts` |
| **Aggregated run-level failure alerts** | `NotifyERPSyncFailed` and `NotifyBatchDispatchFailed` emit **one** notification per recipient per run summarizing all failed connections or batches in that run (rather than flooding N notifications for N failed batches). | `NotifyERPSyncFailed()`, `NotifyBatchDispatchFailed()` in `AccountingNotifications.ts` |
| **Concurrent batch-dispatch suppression** | Batches already claimed by a concurrent dispatch throw `JournalEntryBatchSendRefusedError`, setting `takenByAnotherSend: true, needsAttention: false` so no spurious failure alert fires. | `dispatchApprovedJournalEntryBatch()` in `packages/CoreEntitiesServer/src/ApprovedBatchDispatch.ts` |
| **Zero duplicate JE approval alerts** | Accounting emits no approval notification type; `bizapps-tasks` owns `Task Approval Requested` and `Accounting.ApplyJournalEntryBatchTaskDecision` keeps approval state consistent. | `TasksAppApprovalGate.ts`, `JournalEntryBatchTaskDecision.ts` |

### Internal (`NotificationEngine`) vs. External (`CommunicationEngine`) Boundary

BizApps Accounting is an internal back-office subsidiary ledger and has **zero external customer email (`CommunicationEngine`) paths**:

| Flow | Audience | Engine / Transport | Notes |
|---|---|---|---|
| `Accounting: Finance Exception Raised` | Internal authorized Finance reviewers (excluding creator) | `NotificationEngine` (`SendNotification`) | In-App + Email default; subject to user preferences & Brand Kit |
| `Accounting: ERP Sync / Dispatch Failed` | Internal Finance/Accounting admins, operators, and batch creators/approvers | `NotificationEngine` (`SendNotification`) | In-App + Email default; subject to user preferences & Brand Kit |
| JE Batch & Manual JE Approvals | Company CFO (`AccountingCompanyProfile.ApprovalCFOUserID`) | `bizapps-tasks` (`Task Approval Requested`) | Rendered via `TaskApprovalNotificationCard` + `JournalEntryBatchApprovalDetailPlugin` |
| External customer billing / statements | External customers | *(None in Accounting — handled upstream in `bizapps-orders` via `CommunicationEngine`)* | Accounting never emails external parties |

---

## 5. Testing & Verification in MJ Explorer

### 5.1 Sync & Verify Notification Type & Task Type Metadata

Push the notification type and task type metadata to your MJ database:

```bash
mj sync push --dir metadata/notification-types
mj sync push --dir metadata/task-types
```

In **MJ Explorer**, verify:
1. **Admin → User Notification Types** (`MJ: User Notification Types`) contains:
   - **`Accounting: Finance Exception Raised`** (`9E4A6B12-3C7D-4E81-A5F2-1B8C9D4E7A01`): `DefaultPriority = High`, `DefaultNeedsAction = true`, `DefaultInApp = true`, `DefaultEmail = true`, `Icon = fa-scale-unbalanced`, `Color = #B3261E`, `AutoExpireDays = 30`.
   - **`Accounting: ERP Sync / Dispatch Failed`** (`9E4A6B12-3C7D-4E81-A5F2-1B8C9D4E7A02`): `DefaultPriority = High`, `DefaultNeedsAction = true`, `DefaultInApp = true`, `DefaultEmail = true`, `Icon = fa-arrows-rotate`, `Color = #D32F2F`, `AutoExpireDays = 30`.
2. **Tasks → Task Types** contains **`Journal Entry Batch Approval`** (`ACCOUNTING_JE_BATCH_APPROVAL`) with `IsApproval = true` and `OnCompleteActionID` / `OnRejectActionID` pointing to `Accounting.ApplyJournalEntryBatchTaskDecision`.

### 5.2 Manual End-to-End Verification in MJ Explorer

1. **`Accounting: Finance Exception Raised` + `ActionCompletedAt` Auto-Completion**:
   - Trigger `Accounting.RaiseFinanceExceptions` with a new `DedupeKey` (for example, via a detector or a system-user call) naming User A as `SourceCreatedByUserID`.
   - Sign in as **User A** (creator): confirm **no** notification appears in User A's Unified Inbox (SoD exclusion).
   - Sign in as **User B** (authorized Finance reviewer): confirm a **High** priority, **Needs you** notification titled `Finance exception raised: <TypeCode> (<amount>)` appears and deep-links to the `Finance Exceptions` record.
   - Clear the exception as **User B** (`Accounting.ClearFinanceException` with `Reviewed` or `Corrected` and a note). Refresh the Unified Inbox and confirm the notification's `ActionCompletedAt` is stamped and it immediately leaves `Needs you` for all reviewers.
2. **`Accounting: ERP Sync / Dispatch Failed`**:
   - Trigger `AccountingERPEngine.SyncMasterData` against a connection with an invalid credential or missing shared-dimension match key, OR run `Accounting.DispatchApprovedJournalEntryBatches` against an approved batch whose ERP rejects posting.
   - Sign in as a Finance admin or the batch's `BatchedByUserID` / `ApprovedByUserID` and verify a **High** priority, **Needs you** notification (`ERP sync failed (...)` or `JE batch dispatch failed: <BatchNumber>`) appears in Unified Inbox.
3. **JE Batch Approval Card (`JournalEntryBatchApprovalDetailPlugin`)**:
   - Build a new Journal Entry Batch for a company with `ApprovalCFOUserID` linked to an active `Person` record.
   - Sign in as the CFO and open the **Unified Inbox**: verify the `Task Approval Requested` card renders via `JournalEntryBatchApprovalDetailPlugin` showing the **Journal Entry Batch** category, Target ERP badge, **Balanced** badge, `Total Debits`, `Total Credits`, `Entries`, `Posting Date`, **Open JE Batch**, **Approve Batch**, and **Return Batch** buttons.
   - Click **Approve Batch** directly from the card and verify the batch transitions from `Pending` to `Approved`.

### 5.3 Local Unit Test Commands

Run the Accounting notification and JE Batch approval plugin unit test suites from the repository root:

```bash
# Server notification tests (SoD exclusion, ActionCompletedAt sync, ERP sync & batch dispatch failures)
pnpm --filter @mj-biz-apps/accounting-core-entities-server exec vitest run src/__tests__/AccountingNotifications.test.ts

# JE Batch Approval Detail Plugin tests (ClassFactory StampClassName, BuildSummary, LoadEnrichedSummary)
pnpm --filter @mj-biz-apps/accounting-engine-base exec vitest run src/__tests__/JournalEntryBatchApprovalDetailPlugin.test.ts

# Or run the full workspace test suite
pnpm run test
```
