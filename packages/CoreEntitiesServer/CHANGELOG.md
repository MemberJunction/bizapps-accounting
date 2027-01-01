# @mj-biz-apps/accounting-core-entities-server

## 7.3.0

### Minor Changes

- e774f01: Add Wave 4A Unified Inbox notifications for BizApps Accounting:

  - Seed `Accounting: Finance Exception Raised` and `Accounting: ERP Sync / Dispatch Failed` notification types in `metadata/notification-types/` (keeping JE Batch approvals delegated exclusively to `bizapps-tasks`).
  - Route Finance Exception Raised notifications (strictly excluding `SourceCreatedByUserID` per `FinanceExceptionClearPolicy`), post-clear `ActionCompletedAt` sync (guarded for Edge 10+ schemas), and ERP Sync / Batch Dispatch failure alerts through `@memberjunction/notifications` (`NotificationEngine`).
  - Register `JournalEntryBatchApprovalDetailPlugin` in `MJGlobal.Instance.ClassFactory` under `'MJ_BizApps_Accounting: Journal Entry Batches'` via a `StampClassName('BaseTaskApprovalDetailPlugin')` anchor and bootstrap it from `@mj-biz-apps/accounting-ng`.

### Patch Changes

- Updated dependencies [e774f01]
  - @mj-biz-apps/accounting-engine-base@7.3.0
  - @mj-biz-apps/accounting-entities@7.3.0

## 7.2.0

### Patch Changes

- 2512371: Save `GLPosted` journal entry status flips sequentially in `markJournalEntriesGLPosted` so a failed save on one entry cannot nest into savepoints on the shared provider and roll back earlier entries already reported posted (#539).
- Updated dependencies [6118a2d]
- Updated dependencies [2e906eb]
- Updated dependencies [47ed3ae]
- Updated dependencies [ecfc1f1]
  - @mj-biz-apps/accounting-engine-base@7.2.0
  - @mj-biz-apps/accounting-entities@7.2.0

## 7.1.0

### Patch Changes

- Updated dependencies [64194b1]
- Updated dependencies [8051960]
  - @mj-biz-apps/accounting-entities@7.1.0
  - @mj-biz-apps/accounting-engine-base@7.1.0

## 7.0.0

### Major Changes

- a9d3638: Release BizApps Accounting `v7.0.0` for MemberJunction `6.3` (`>=6.3.0-edge.4 <6.4.0`), `@mj-biz-apps/common-*` `7.x` (`>=7.0.0 <8.0.0`), and `@mj-biz-apps/tasks-*` `7.x` (`>=7.0.0 <8.0.0`). Ships consolidated MJ 6.3 edge migrations (`V202612170000`) and full v7.0.x metadata sync (`V202612170100`) on SQL Server and PostgreSQL.

### Minor Changes

- ba85479: - **Approval task assignment authorization (`ManualJournalEntryApproval` & `TasksAppApprovalGate`)**: pass `this.provider` and a `BeforeSave` hook calling `AuthorizeApprovalAssignment()` when creating manual-JE and batch approval tasks so non-Owner Finance Controllers can submit approval requests under `bizapps-tasks@6.3`.
  - **Batch-summary line deletion guard (`ManualJournalEntryApproval.AssertStandaloneLineChangeAllowed`)**: exempt `JournalEntryBatchSummary` entries so cancelling or rejecting a pending ERP batch on a company with `ManualJournalEntryApprovalThreshold` enabled cleanly deletes the summary JE's lines and releases member JEs back to `Pending`.
  - **Overview volume chart badge (`AccountingOverviewComponent`)**: show the total charted journal entries count (`TotalChartEntries`) instead of `KPIs.PendingJournalEntries`.
  - **Overview form panel card footer metrics (`JournalEntryBatchOverviewPanel` & `CompanyAccountingOverviewPanel`)**: add missing `.card-metric` flex-row spacing styles so card footer labels and values render cleanly aligned instead of colliding.
- d38da1b: Onboard Accounting (13 scoped business entities) to the MJ Core Cross-Entity Record Access & Hierarchy RLS Framework (Slice 7A): declarative `MJ: Entity Access Policies`, dual-DB SQL Server & PostgreSQL projection triggers and atomic backfill-before-flip migrations, and `Native / Native` RLS filters leaving zero entities in `'LegacyRowFilter'`.

### Patch Changes

- 7fb6d30: Perf Wave 3: upgrade `AccountingEngineBase` with remaining bounded reference/config entities (`Accounting Engine Extensions`, `Finance Exception Types`, `Tax Authorities`, `Tax Jurisdictions`, `Tax Rates`, `Company Tax Nexus`), `CacheLocal: true`, O(1) indexed lookup helpers, multi-provider `ProviderToUse`, client-side user-change eviction, `InvalidateCache()`, and `IsConfiguredForUser()`; collapse unbatched `RunView` waterfalls and replace repeated taxonomy `RunView`s with `AccountingEngineBase` reads and single-request `RunViews` batches across Angular dashboards/panels and server entities.
- Updated dependencies [7fb6d30]
- Updated dependencies [e00f315]
- Updated dependencies [478cfb5]
- Updated dependencies [a9d3638]
  - @mj-biz-apps/accounting-engine-base@7.0.0
  - @mj-biz-apps/accounting-entities@7.0.0

## 0.28.1

### Patch Changes

- 5b5a825: Security: the company's Approval CFO may approve a journal entry batch the CFO built (bc-aidp-next-golive#450). The builder-is-not-approver rule still applies to everyone else. Before, a batch the CFO built could never be approved or sent, because the CFO is the company's only approver. The exception is one rule, `IsRefusedSelfApproval`, applied when a decision is recorded (`recordDecision`) and when a batch is sent (`assertApproved`: the decision check and the recorded-approver check). The Batch Dispatch screen shows Approve and Reject to the CFO on a batch the CFO built.
- 4e693af: A new Accounting Company Profile whose company has no ID yet skips the check for active GL accounts instead of failing on the missing ID; that company is new and owns nothing.
- 0a22d28: Permission refusals no longer show authorization names or operation names. Building, regenerating, sending and re-dating journal entries, archiving a batch before approval, clearing a finance exception and deciding a manual journal entry each say what the person cannot do and who can (bc-aidp-next-golive#493). Messages that send a person to Finance or an administrator now ask politely ("Please request that Finance…", "Please ask your administrator to…"). `FinanceExceptionClearRuleRefusal` no longer takes the exception's type code.
- Updated dependencies [0a22d28]
  - @mj-biz-apps/accounting-engine-base@0.28.1
  - @mj-biz-apps/accounting-entities@0.28.1

## 0.28.0

### Minor Changes

- 83d6f43: An Archived journal entry batch's archive audit (ArchiveReason, ArchivedAt, ArchivedByUserID) can no longer be rewritten. The entity refuses a plain save that changes ArchiveReason, as it already did for ArchivedAt and ArchivedByUserID, and trg_JournalEntryBatch_Immutability (50032) lets the three change only in the update that archives the batch.

### Patch Changes

- @mj-biz-apps/accounting-engine-base@0.28.0
- @mj-biz-apps/accounting-entities@0.28.0

## 0.27.1

### Patch Changes

- @mj-biz-apps/accounting-engine-base@0.27.1
- @mj-biz-apps/accounting-entities@0.27.1

## 0.27.0

### Patch Changes

- Updated dependencies [959fd73]
  - @mj-biz-apps/accounting-entities@0.27.0
  - @mj-biz-apps/accounting-engine-base@0.27.0

## 0.26.0

### Minor Changes

- a56dd15: A Periods page for month close, and a Finance gate on the posting start date (golive #447).

  - Only holders of the new `MJ.BizApps.Accounting.PostingStartDate.Set` authorization (granted to the Finance role) can set, move or clear a company's `PostingStartDate` on its Accounting Company Profile, the same way `BooksClosedThroughDate` is gated.
  - The Accounting app gains a Periods nav item: one row per active company with its books-closed and posting start dates. Close month / Reopen month move the books-closed date by whole calendar months, and a month still under way cannot be closed. The posting start date is read-only with an Edit behind a confirmation, and shows how many pending entries it holds back (the batch preview's count). The buttons show only to holders of each authorization.
  - `@mj-biz-apps/accounting-engine-base` exports `UserCanSetBooksClosedThroughDate`, `UserCanSetPostingStartDate` and both authorization names, plus `CloseMonthThrough`, `ReopenMonthThrough` and `CanCloseMonth`.

- 167a3dc: New remote operation `Accounting.RedatePendingJournalEntries` (bc-aidp-next-golive#448) moves Pending, unbatched journal entries to a corrected day in place, all or nothing, named by their source record (LinkedEntity + LinkedRecordIDs) or by ID. It needs the batch-operator Authorization (the Finance role) and refuses a batched or posted entry, a reversed entry, a day on or before the books-closed-through date or before the posting start date, and a move across fiscal years. `JournalEntryEntityServer.SaveRedatedEffectiveDate` is the one save that may change a saved entry's date, and `EffectiveDateChangeAllowed` tells a date-immutability rule to let it through.

  The batch preview now reports entries dated after the posting date: `AfterPostingDateCount`, and the oldest 50 in `AfterPostingDateEntries` with the reason each is held back. The Build Batch dialog and the batch workspace show them next to the posting start date notice.

- ccee5c0: Add a "Send approved batches" button to the Batches page (bc-aidp-next-golive#451). It calls the new `Accounting.DispatchApprovedJournalEntryBatches` Remote Operation, which requires the batch-operator Authorization (the Finance role), takes an optional company filter, sends every Approved batch through the same send as the per-batch Dispatch button, and returns each batch's outcome; one batch failing does not stop the rest. The hourly dispatch action now shares that selection and send and still runs only as the system user. The ERP sync panel is relabelled "Pull accounts and dimensions from ERP" and points to the Batches page for posting.

### Patch Changes

- 81b934e: The batch detail panel and the batch workspace list each entry's source record in a new Source column, which opens that record (the payment line or order line that created the entry). The record is named by its entity's name field when it has one, otherwise by the entity; names load in one batched read. The batch preview now returns each candidate's LinkedEntity and LinkedRecordID. What is sent to the ERP is unchanged.
- Updated dependencies [b78bf88]
- Updated dependencies [501999c]
- Updated dependencies [a56dd15]
  - @mj-biz-apps/accounting-entities@0.26.0
  - @mj-biz-apps/accounting-engine-base@0.26.0

## 0.25.1

### Patch Changes

- a2783f1: Uncap journal entry batch `RunView` reads and chunk `IN` clauses for >1,000 entries, require single-company selection in the Build Batch dialog, restore Archive permissions for the company approver and Finance on Pending batches, remove email addresses from person-link approval gate errors, and compact the Batches overview action column at 1024px viewports.
  - @mj-biz-apps/accounting-engine-base@0.25.1
  - @mj-biz-apps/accounting-entities@0.25.1

## 0.25.0

### Patch Changes

- Updated dependencies [1d11c39]
- Updated dependencies [69680e9]
- Updated dependencies [a54fd4e]
  - @mj-biz-apps/accounting-entities@0.25.0
  - @mj-biz-apps/accounting-engine-base@0.25.0

## 0.24.0

### Minor Changes

- ea5f9f7: Batch approval and archive checks (#446, #447, #448, #451, #452):

  - A batch moves to Approved only through the approval decision; a plain save (the generic form or the GraphQL update) that sets Status = Approved is refused, and the approver is always the user who approved (#447).
  - The batch audit fields (who built, approved, archived, cancelled or sent it, and when) are written by the server only; a plain save that changes one is refused (#451).
  - Sending a batch re-checks its approval: the batch must record an approver who did not build it, and an approval decision attributed to another person does not count (#446).
  - Building, regenerating, dispatching and archiving a batch require the Finance role, through the new `MJ.BizApps.Accounting.JournalEntryBatches.Operate` Authorization (metadata); the batch pages hide those actions from users without it. The scheduled build and auto-post are unaffected (#448).
  - Archiving a batch is possible only through the Archive action: before approval only the company's configured approver may archive it (the builder may still cancel it), past approval the approver or whoever approved the batch; the batch pages show Archive only to them (#448). `Archive()` checks who may archive before the batch's status, so a refused user does not see the ERP's reference.
  - Another server package can no longer silently replace the batch approval gate, ERP poster and ERP lookup: a replacement is used only in unit tests or when the `ACCOUNTING_DISPATCH_SERVICES_OVERRIDE` environment variable names it, and is logged either way (#452).

- 74e2ad9: A company's `BooksClosedThroughDate` closes its months (golive #316).

  - Only holders of the new `MJ.BizApps.Accounting.BooksClosedThroughDate.Set` authorization (granted to the Finance role) can set, move or clear it on the Accounting Company Profile. Every change is kept in the profile's record-change history.
  - Every batch build refuses a posting date on or before it, and the batch workspace and the Build Batch dialog say so before the click. A failed read of the date refuses the build.
  - Regenerating a Pending batch refuses too when the month of its posting date has closed since it was built, because Regenerate keeps that date; the message says to cancel the batch and build a new one.
  - A batch the ERP rejects still goes `Failed` with the ERP's message, and now also raises a new `ERP_POSTING_REJECTED` finance exception, one per failed send.
  - `@mj-biz-apps/accounting-engine-base` exports the shared rule (`IsInClosedBooks`, `FirstOpenDay`, `ClosedBooksPostingDateProblem`) and `AccountingEngineBase.BooksClosedThroughFor`, for apps that date entries into the ledger.

- 140106d: Finance exception clearing rights by type (golive #320 §4). `Accounting.ClearFinanceException` now decides per exception which authorization the reviewer must hold, after the checks that always apply (still Open, not the source record's creator, a note): `MJ.BizApps.Accounting.FinanceExceptions.ClearUnattributed` for an exception whose creator is unresolved or the system user; `ClearEscalated` for one on a record created by a holder of the `EscalatedCreator` marker; the type's `ClearType.<TYPE CODE>`; otherwise `Clear`, as before. The package ships the nine new authorizations granted to no role, and a rule is on only while its authorization is granted (Allow) to some role, so an install that grants none behaves exactly as before. A grant's `Type` is read as MJ reads it (trimmed, any case), so a hand-authored `"allow"` row turns its rule on just as it grants the right in `UserCanExecute`. The rule rights are direct grants with no parent: holding `Clear` never confers them. New refusal codes: `TYPE_NOT_AUTHORIZED`, `UNATTRIBUTED_NOT_AUTHORIZED`, `ESCALATED_NOT_AUTHORIZED`, `TYPE_UNKNOWN`; the pre-read `NOT_AUTHORIZED` gate now admits a holder of any clearing right. Exported: `FinanceExceptionClearPolicy`'s pure `ResolveFinanceExceptionClearRule` and helpers, the authorization-name constants, and `FinanceExceptionClearContextFor`.

  New saved query "Finance Exceptions Cleared": every cleared exception by month, with type, outcome, reviewer, note and the source record's creator.

  The new authorizations and query are metadata: they reach a host through the release's Metadata_Sync migration.

- ea5f9f7: Journal entry dates and the deferred-revenue waterfall:

  - `vwJournalEntries` computes `EffectiveDayOfWeek` and `IsWeekend` the same way whatever the session's `DATEFIRST` (#395). Values on a `DATEFIRST 7` (US English) host are unchanged: 1 is Sunday, 7 is Saturday, and only Saturday and Sunday are the weekend. The PostgreSQL view reads the weekday from the date itself (`ISODOW`), so its values do not depend on the session time zone.
  - `Accounting.CreateJournalEntry` / `CreateJournalEntries` store a draft's `EffectiveDate` as the business day it names (#427). A date-time with an offset is filed on the business day it falls on, not its UTC day; a `YYYY-MM-DD` day or a UTC-midnight string is that day. A date-time with no offset, or a day that does not exist, is refused with `MALFORMED_DRAFT`.
  - The waterfall shows "Partly released" for a month only part of which is recognized, and "Released" only once all of it is (#429).
  - The waterfall keeps counting a reversed entry until its reversal's day arrives, loading the reversal's date when the caller did not pass the reversal in (#430).

- aff9c70: Manual journal entry approval (golive #353, from #320 §3). A manual journal entry (no D25 origin pair, not a batch summary) saved while its company's Accounting Company Profile has a `ManualJournalEntryApprovalThreshold` is routed for approval and raises an "Approval Request" Task in the same transaction: to the company's Approval CFO when its total debits are above the threshold, when any line is on a GL account flagged `IsControlAccount`, or when no approver role or other holder of it exists; otherwise to every active holder of `ManualJournalEntryApproverRoleID`. Nobody is ever assigned their own entry, and a CFO-level entry the CFO raised is refused with a message saying so. An entry awaiting approval is in no batch: the candidate filter leaves it out of every build, preview and sweep, an explicit selection naming it is refused, a view build drops it with a warning, and `CK_JournalEntry_ApprovedBeforeBatch` is the database floor. The batch preview reports `AwaitingApprovalCount`. Changing an entry's amounts, accounts, date or company re-routes it: the open Task is closed, any approval is cleared and a new Task is raised. New remote operation `Accounting.RecordManualJournalEntryDecision` approves (stamping `ApprovedAt` / `ApprovedByUserID`) or rejects (a reason is required); the requester may never decide, a CFO-level entry only the Approval CFO, a Standard entry a holder of the approver role or the Approval CFO.

  The approval cannot be forged by an ordinary save. `JournalEntryEntityServer.Validate` refuses any write to the five approval columns except the entity's own approval routing and the decision path (`SaveApprovalStamp`), so the entry's author cannot type a date into Approved At and pick themselves; the D25 origin pair (`LinkedEntityID` / `LinkedRecordID`), which decides whether an entry is manual, cannot change once the entry exists, and a new entry's pair must name a real source record. A dimension tag written on its own (`JournalEntryLineDimensionEntityServer`) is refused on a Pending manual entry under approval, as a line is. Approving without Update on Journal Entries is refused up front with a message naming the missing permission.

  Schema (migration `V202610181300`): `GLAccount.IsControlAccount`; `AccountingCompanyProfile.ManualJournalEntryApprovalThreshold` and `ManualJournalEntryApproverRoleID`; `JournalEntry.ApprovalLevel`, `ApprovalRequestedByUserID`, `ApprovalTaskID`, `ApprovedAt`, `ApprovedByUserID`; `trg_JournalEntry_ApprovalIntegrity` (50035 never approved by the requester, 50036 a stamp only from the Approval CFO or an approver-role holder on an entry with an approval Task, 50037 no level cleared while the company has a threshold, 50038 the approval frozen once Batched/GLPosted, 50039 the origin pair fixed after insert), with its PostgreSQL twin in `V202610181301` (PG-only). An empty threshold, the default, switches the feature off, so existing installs behave exactly as before.

- ea5f9f7: Metadata seeds and one filter guard:

  - A `Gift Card Liability` GL account role (sequence 120), the name orders resolves when it books a gift card sale or redemption. Until a company links an account to it, orders books the card to Deferred Revenue and warns (#250).
  - A `SUBSCRIPTION_TERM_LENGTH` finance exception type owned by orders, so a subscription line sold for a length other than its type's term is raised for finance review (#454).
  - The Deferred Revenue role's description now says only what the role means (#441).
  - The two Accounting actions look up their category by the ID this app seeds, not by the name `Accounting`, which MJ core also uses for a category (#406).
  - Seeding the default chart of accounts validates the company ID as a UUID before putting it in a filter (#384).

  All metadata changes reach a host with the next Metadata_Sync (`mj sync push`).

- 074060f: PostgreSQL migration (`.pg-only.sql`) adding `spAssignNextJournalEntryNumber` and `spAssignNextJournalEntryBatchNumber` as PL/pgSQL functions: the same names, number formats and gap-free counters as the SQL Server procedures, which the SQL converter cannot translate. Runs after the PostgreSQL counterpart of the baseline.
- ea5f9f7: PostgreSQL fixes (#374, #436, #437).

  - `pnpm run mj:migrate` no longer passes `--dir ./migrations`, so with `DB_PLATFORM=postgresql` it runs `migrations-pg/` instead of the T-SQL set. `mj.config.cjs` now sets `migrationsLocation`.
  - Every file in `migrations-pg/` names the schema quoted, `"__mj_BizAppsAccounting"`. Unquoted, PostgreSQL folded it to `__mj_bizappsaccounting`, a schema neither `mj migrate --schema` nor MJ's runtime SQL uses. **Upgrade note:** the three PostgreSQL migrations released in 0.20–0.22 are edited in place. They could not have applied to a database whose schema `mj migrate` or the installer created, because their first statement against an existing table looked in the lowercase schema. A failed run may have left an empty lowercase `__mj_bizappsaccounting` schema behind; nothing reads it.
  - Raising and clearing a finance exception on PostgreSQL quote the schema, table and column names, and a raise matches `DedupeKey` case-insensitively, as SQL Server's collation does, so `KEY-A` and `key-a` return one row. This does not run on PostgreSQL yet: no `migrations-pg/` file creates the Finance Exceptions table (#321).

### Patch Changes

- 96b1a48: Ship the `accounting`, `accounting:read` and `accounting:write` API scopes with an MJAPI ceiling, so an API key can be granted the Accounting remote operations (#310). The 15 code-only Accounting operations now carry a `RequiredScope`, so MJAPI's API-key scope gate applies to them: an API key that calls them needs `accounting:read` or `accounting:write` (or `full_access`) after upgrading. `accounting:write` does not include `accounting:read`; a key that needs both is granted both. `Accounting.RecordManualJournalEntryDecision` requires `accounting:write`, as the batch decision does.
- 201d11f: Add the `accounting:post` API scope with an MJAPI ceiling, and require it on the three operations that act on the ERP: `Accounting.DispatchJournalEntryBatch`, `Accounting.ResumeJournalEntryBatchPosting` and `Accounting.RunERPSync` (#329). A key that only creates journal entries or raises finance exceptions can no longer send batches to the ERP. **Upgrade note:** an API key that calls any of these three operations with `accounting:write` is refused after upgrading until it is granted `accounting:post` (or `full_access`). Scopes match exactly: `accounting:post` does not include `accounting:write`, and the reverse. Interactive users and the system key are not affected.
- 5ee4741: A batch's approval Task can no longer be changed through the entity once it is set, and the approval decision is recorded on that stamped Task (#313). `JournalEntryBatchEntityServer.Validate` refuses a new `ApprovalTaskID` on a batch that already has one, and `TasksAppApprovalGate.recordDecision` records on the batch's stamped `ApprovalTaskID` instead of the newest Task Link, which a forged link could redirect. A batch with no stamped approval Task is refused a decision; it could not be sent anyway.
- 7b88d06: Security: a journal entry batch is sent only on an approval from an allowed decider (bc-aidp-next-golive#320 §3). `TasksAppApprovalGate.assertApproved` used to accept any Approved decision on the batch's approval Task, so a decision saved straight into the tasks app (the Tasks inbox, or anyone allowed to create a Task Decision) counted. It now counts a decision only when it is attributed to a Person bound to the company's Approval CFO and not to the batch's builder; a decision with no Person counts only when the batch's approval audit names the Approval CFO. A refused send says which of these failed: no Approval CFO configured, the Approval CFO built the batch, the approving Person is also linked to the builder, or nobody allowed approved. `JournalEntryBatchEntityServer` now refuses a save that sets or changes `ApprovedByUserID` (the Pending → Approved save, or a rewrite on an Approved batch) unless it names the signed-in user, and refuses it when there is no signed-in user. The approval Task also records the builder's Person as its creator (`CreatedByPersonID`, the builder's own People link first). That has no effect yet: the tasks app's `PreventSelfApproval` setting will refuse the builder a decision on the Task once bizapps-tasks ships it and it is enabled. Until then the send-time check above is what refuses the builder. The in-app CFO approval path is unchanged. A batch approved by a former Approval CFO is no longer sendable; cancel and rebuild it.
- 803a7ab: A journal entry batch approval decision is refused before it is written to the approval Task when the batch can no longer carry it out, so the Task and the batch cannot disagree. A decision on a batch that is no longer Pending is refused (#306): before, approving a batch its builder had cancelled marked the Task Approved. Rejection notes longer than the batch's cancel reason holds are refused (#307): before, the Task recorded the rejection and the batch stayed Pending. The limit is read from `JournalEntryBatch.CancelReason`'s field metadata. The Reject and Cancel prompts on JE batch approvals ask again, with the text kept, when a reason is too long, and the Batches screen's Cancel dialog limits the reason to the same length.
- 6d866b6: A journal entry batch can now be approved, rejected and sent from the Accounting app's Batches page (#466). Since the app's nav was reduced to Overview and Batches, the only screens with Approve, Reject and Dispatch were no longer reachable, so a batch built from the Batches page stayed Pending. Each row now offers Approve and Reject on a Pending batch to the company's approver who did not build it, Dispatch on an Approved batch and Retry on a Failed one to holders of the batch-operator grant. Reject asks for a reason, which becomes the batch's cancel reason. A retry the server's ERP lookup cannot settle asks the operator to check the ERP first; that dialog is now one component shared with Dispatch status. The approval Task's description now says to approve or reject the batch in the Accounting app, since a decision recorded on the Task alone does not change the batch.
- 47d5474: A new Accounting Company Profile saved as a Division, Department or Branch is refused when its company already owns an active GL account (#304). GL accounts reference `__mj.Company`, so a company can own accounts before its profile exists; the owner check ran only when a saved profile's EntityType changed. It now runs on create as well. Deactivate the company's accounts first, or create the profile as a type that keeps books.

  Profiles saved before this release are not re-checked unless their EntityType is edited, and releases before v0.21.0 had no owner check at all (#328). After upgrading, find any Division, Department or Branch profile that still owns active GL accounts:

  ```sql
  SELECT p.ID, p.EntityType, COUNT(*) AS ActiveAccounts
  FROM __mj_BizAppsAccounting.AccountingCompanyProfile p
  JOIN __mj_BizAppsAccounting.GLAccount a ON a.CompanyID = p.ID AND a.IsActive = 1
  WHERE p.EntityType IN ('Division', 'Department', 'Branch')
  GROUP BY p.ID, p.EntityType;
  ```

  For each row, deactivate the profile's GL accounts; its entries already post to its legal entity's accounts. Change the profile to a type that keeps books only if the company should keep its own books.

- ea5f9f7: A Failed batch the ERP already accepted (it carries the ERP's reference) is no longer offered Cancel on Dispatch status and the Batches overview (#412), and can no longer be archived: `Archive()` refuses it and points to Retry, and the screens hide Archive for it (#413). When raising `ERP_POSTING_NOT_READ_BACK` fails, the engine now holds the raise in the process, answers `Unavailable` instead of trusting "nothing found" in that company, and tries the raise again at each such lookup outside a transaction until it lands (#414). A lookup inside a transaction, such as a cancel's recheck before it commits, keeps the hold and does not write. An Integration named `BC` now matches Business Central batches (#418). QuickBooks Online is matched by its own name (or bare `QuickBooks`), so a QuickBooks Desktop or other QuickBooks Integration no longer matches QuickBooks batches or resolves to the QuickBooks Online provider (#419).
- fa4f5fa: Raising and clearing finance exceptions works on PostgreSQL: the locking reads pick their SQL by database platform and bind positional parameters, and a raise on PostgreSQL takes an advisory lock per (type, DedupeKey) so a concurrent raise of the same new item still finds the first one's row.
- ecdc1e0: A Pending journal entry batch can be cancelled by its builder or approver even when that user has no linked Person: its approval Task is closed, and the cancel comment is written only when there is a Person to sign it. A cancel past approval still needs one. Archiving a batch now records the archive on its approval Task the same way, in the same transaction: a Pending batch's Task is closed, and an Approved or Failed batch's Task gets a comment. The batch screens reload their list after a cancel or archive that answers with an error, so a call that went through on the server but timed out on the way back shows the batch's real status.
- 003d4e6: Add the saved query "Journal Entries Held Back By Posting Start Date" (Accounting category): every Pending journal entry dated before its company's PostingStartDate, one row per line, with company, entry number, effective date, entry type, GL account and amount, exportable from the query grid (#292). These entries never enter a batch, so finance reconciles them against what was booked directly in the ERP. It ships with the next Metadata_Sync migration.
- 4c0476c: Journal entry and batch numbering now run on PostgreSQL. `SequenceService` picks the numbering SQL by the provider's `PlatformKey`: the SQL Server procedure call as before, or a `SELECT` of the PostgreSQL function of the same name, called as `__mj_bizappsaccounting."spAssignNext…"`: the migrations create the schema unquoted, so PostgreSQL folds it to lowercase, and the function names quoted. Parameters are positional on both platforms. A platform with no numbering SQL fails before anything runs.
- a7c8e83: The Tasks approval gate and journal entry batch decisions find the current user's Person through the user's own People link first: `LinkedEntityRecordID`, when the user's `LinkedEntityID` is People or an IS-A subtype of it. `People.LinkedUserID`, which bizapps-common deprecated and a platform that binds users through a People subtype leaves empty, is the fallback for users without that link. Before, such a user could not cancel an approved batch ("has no linked Person"), and their batch decisions recorded no Person.
- Updated dependencies [ff56bcc]
- Updated dependencies [0ffa7e7]
- Updated dependencies [ea5f9f7]
- Updated dependencies [266cf9c]
- Updated dependencies [74e2ad9]
- Updated dependencies [a577db6]
- Updated dependencies [d51bb87]
- Updated dependencies [ea5f9f7]
- Updated dependencies [ea5f9f7]
- Updated dependencies [ea5f9f7]
- Updated dependencies [da5d2c6]
- Updated dependencies [a74ce5f]
- Updated dependencies [5677f94]
- Updated dependencies [f7b9b1c]
  - @mj-biz-apps/accounting-entities@0.24.0
  - @mj-biz-apps/accounting-engine-base@0.24.0

## 0.23.0

### Minor Changes

- 12a7026: A journal entry batch's approval task is assigned to the Person linked to the company's Approval CFO, not to the CFO's user record, so it appears in the CFO's My Tasks and Approvals in the Tasks app. The Person is found by the user's own People link first, then `People.LinkedUserID`, and must be Active. Building a batch is refused, before anything is written, when the CFO has no such Person. A migration moves open approval tasks already assigned to a user to that user's Person and lists any it cannot move.

### Patch Changes

- b5646b8: Requires MemberJunction 6.1.6, the 6.1 LTS release QA runs. Every `@memberjunction/*` range and both root overrides are `^6.1.6`, and `mj-app.json` declares `>=6.1.6 <7.0.0`.
- Updated dependencies [b5646b8]
  - @mj-biz-apps/accounting-entities@0.23.0
  - @mj-biz-apps/accounting-engine-base@0.23.0

## 0.22.2

### Patch Changes

- de62630: Rewrite the Accounting app's error and warning messages so they say what went wrong and what to do next, without internal class, field or action names.
  - @mj-biz-apps/accounting-engine-base@0.22.2
  - @mj-biz-apps/accounting-entities@0.22.2

## 0.22.1

### Patch Changes

- 95623ed: The packages' dependencies on each other are caret ranges (`^0.22.0`) instead of exact versions. A host that pins or overrides one package of this app at a later compatible version no longer forces an exact-match copy of its siblings. Changesets keeps the caret and moves its floor on each release.
- Updated dependencies [95623ed]
  - @mj-biz-apps/accounting-engine-base@0.22.1
  - @mj-biz-apps/accounting-entities@0.22.1

## 0.22.0

### Minor Changes

- 3888284: A journal entry batch's `PostingDate` — the journal date the ERP receives — can now be chosen (golive #315), and scheduled batches are dated the last day of their sweep window instead of the run date (golive #314).

  - **Engine.** `BuildJournalEntryBatchOptions.postingDate` (and `PostingDate` on `Accounting.BuildJournalEntryBatch` / `Accounting.PreviewJournalEntryBatch`) sets it, read by the same shape rules as a cutoff. Omitted, it is today's business day, as before. A selection holding an entry dated after the posting date is refused (`JournalEntryBatchPostingDateError`, naming the entries). `buildJournalEntryBatchFromExplicitIds` takes it as a new trailing parameter.
  - **The posting date bounds the candidate pool.** Candidates end at the earlier of the cutoff and the posting date, in preview and build alike. A build with no cutoff no longer sweeps forward-dated entries (e.g. future revenue recognition); they wait for a batch dated on or after them. `regenerateJournalEntryBatch` re-gathers only through the batch's own posting date.
  - **Approval.** The approval Task's name and description carry the posting date. A posting date cannot change after approval (the batch is frozen); cancel the batch and rebuild it, which raises a new approval.
  - **Scheduled runs.** `Accounting.BuildJournalEntryBatches` dates each batch its cutoff day, or today when the cutoff is later: the nightly run on 1 September (cutoff 31 August) posts on 31 August. New export `postingDateForCutoff`.
  - **UI.** The batch workspace and the Batches page's build modal have a Posting date input (default today); the workspace blocks the build while the date is empty or earlier than an included entry. The no-cutoff hint now says the pool runs through the posting date.

### Patch Changes

- 3974848: Batch posting date: a prior or future month is confirmed, not refused (golive #315).

  - **Engine.** A future `PostingDate` is no longer refused. The candidate pool still ends at the earlier of the cutoff and the posting date, and a selection holding an entry dated after the posting date is still refused.
  - **UI.** The batch workspace and the Batches page's build modal offer any date. When the posting date is outside the current month, they show an "are you sure?" warning naming the month the ERP books the batch in, and Build stays disabled until the user ticks the confirmation. Changing the date asks again.

- 37536eb: MemberJunction and other BizApps packages are peer dependencies with caret ranges (`^6.1.5`,
  `^5.50.2` for common, `^1.4.1` for tasks; no `~`, nothing in `dependencies`), so a 6.2 host keeps
  one copy of each instead of installing a second 6.1 tree. MemberJunction
  devDependencies and the root `pnpm.overrides` use the same `^6.1.5` floor. Adds `check-dependency-model` to CI.
- Updated dependencies [37536eb]
  - @mj-biz-apps/accounting-engine-base@0.22.0
  - @mj-biz-apps/accounting-entities@0.22.0

## 0.21.2

### Patch Changes

- @mj-biz-apps/accounting-engine-base@0.21.2
- @mj-biz-apps/accounting-entities@0.21.2

## 0.21.1

### Patch Changes

- 3c91c38: Security: resolve the CFO approval gate from the batch's stamped ApprovalTaskID instead of the newest Task Link, closing an approval-forgery path where a user who can create a Task Link could point a self-approved task at a batch and dispatch journal entries to the ERP.
- 96e5830: A journal-entry batch cutoff is now always a whole business day (golive #168). `EffectiveDate` is a `DATE` column, but the batch workspace sent its cutoff as a UTC instant ("now"), and the engine compared it directly, so from about 7 PM Central the preview included journal entries dated tomorrow and the build batched them. The workspace's cutoff is now a date input that defaults to today's business day.

  The SHAPE of a cutoff or start date decides what it means: `YYYY-MM-DD` is that day; an ISO date-time with an offset is the business day it falls on (`BusinessTimeZoneEngine`), so `2026-09-30T19:00:00-05:00` — exactly UTC midnight — is 30 September, not 1 October. `StartDate` follows the same rule as `Cutoff`, so a start and cutoff at the same evening instant no longer select an empty window. `BuildJournalEntryBatchOptions.cutoff`/`startDate` accept these strings as well as a `Date`; a `Date` at UTC midnight is still read as a day (the in-process shape `FromCalendarDay` produces), any other `Date` as an instant.

  A malformed `Cutoff` or `StartDate` — `garbage`, `2026-02-30`, a date-time with no offset — is now refused at the boundary with an error naming the field, instead of a bare `RangeError` or a silent roll-over into March. New public export: `requireDateBound(value, context)`. The batch `PostingDate` now looks up the business day for the batch's company, the same lookup the cutoff makes.

- 56f60bd: Security: record a cancel past approval on the batch's stamped ApprovalTaskID instead of the newest Task Link, so a forged Task Link can no longer redirect or suppress the cancel's comment on the approval Task. A stamped Task that fails to load now rolls the cancel back rather than letting it commit unrecorded.

  A Pending cancel also reads the stamped ApprovalTaskID: whether the batch was rejected, whether the canceller needs a linked Person, and which Task is closed as Cancelled. A newer Task Link to a self-rejected Task no longer counts as the CFO's rejection.

- Updated dependencies [fd193bf]
  - @mj-biz-apps/accounting-entities@0.21.1
  - @mj-biz-apps/accounting-engine-base@0.21.1

## 0.21.0

### Minor Changes

- 6a30d91: A Pending journal entry batch can be cancelled with a reason by the company's configured approver or by the user who built it. Its journal entries return to the candidate pool, and its approval Task gets a comment and is closed as Cancelled. `Accounting.CancelJournalEntryBatch` now accepts a Pending batch. A CFO rejection still cancels a Pending batch through `Accounting.RecordJournalEntryBatchDecision`, and its notes become the batch's `CancelReason`.

  The Batches screen and JE batch approvals offer Cancel on a Pending batch, and Reject asks for a reason.

  Breaking change to `JournalEntryBatchCancelGate`: `assertRejected` is replaced by `isRejected`, which returns a boolean, and `assertMayCancelPending` is added.

### Patch Changes

- 1af981d: `AccountingEngineBase.LegalEntityFor(companyId)` returns the company whose books a company uses. A Division, Department or Branch walks up `ParentAccountingCompanyID` to the first company of any other type; every other type, and a company with no profile, is its own legal entity. A Division with no parent, a parent with no profile, or a loop throws `AccountingResolutionError` with code `LEGAL_ENTITY_UNRESOLVED`, naming the company. Also exported: the pure `ResolveLegalEntity`, `UsesParentBooks` and `PARENT_BOOKS_ENTITY_TYPES`.

  A company that keeps no books owns no active GL accounts: `GLAccountEntityServer` refuses creating or reactivating an active account on a Division, Department or Branch, and `AccountingCompanyProfileEntityServer` refuses changing a company that owns an active account to one of those types.

- Updated dependencies [4b5fdac]
- Updated dependencies [1af981d]
  - @mj-biz-apps/accounting-entities@0.21.0
  - @mj-biz-apps/accounting-engine-base@0.21.0

## 0.20.0

### Minor Changes

- 416d250: `JournalEntryBatchEntityServer.Cancel()` now authorizes itself (#214). It resolves the cancel gate and the ERP lookup through `JournalEntryBatchDispatchServices` and runs them before writing anything: a Pending cancel needs the rejection recorded on the approval Task, a cancel past approval needs the gate to allow the user and is recorded on the approval Task inside the cancel's transaction, and a Failed batch is looked up in the ERP first. A server caller that loads the entity and calls `Cancel()` directly can no longer skip any of these. `cancelJournalEntryBatch` now loads the batch and calls `Cancel()`.

  Breaking change to `JournalEntryBatchCancelOptions` (and `CancelJournalEntryBatchOptions`): `erpNotPostedBasis` and `onCancelled` are removed. `ERPNotPostedBasis` comes only from the lookup's result, and `confirmNotAlreadyPostedInERP` counts only when the lookup cannot settle whether the batch posted. `Cancel()` also requires a context user.

- c7a1af4: A journal entry batch can no longer be sent to the ERP twice, and every send is recorded (#184).

  - New trigger `trg_JournalEntryBatch_SendOnce` (error 50030). A send must start from `Approved` or `Failed`
    and advance `SendAttemptCount` by exactly one; no update may keep a batch `Sent`; and `SentAt`,
    `SentByUserID` and `SendAttemptCount` change at no other time. When two operators, two browser tabs, or a
    scheduled run and an operator send the same batch, the second save fails and its ERP call never runs,
    whether the first send is still `Sent`, has `Posted`, or has `Failed` again.
  - `sendJournalEntryBatch` throws `JournalEntryBatchSendRefusedError` for that refusal, naming the status the
    batch reads now. `Accounting.BuildJournalEntryBatches` does not mark the batch `Failed` on it.
  - New columns `SentByUserID` and `SendAttemptCount` on `JournalEntryBatch`. Every transition into `Sent`
    stamps them, with `SentAt`, from the context user and the loaded count. The count is dispatch attempts that
    entered `Sent`, including a retry adopted from the ERP and a first send the pre-flight lookup refuses.
    Batches sent before this release read `SendAttemptCount = 1`, with no sender.
  - The batch detail panel and the Dispatch status page show who sent a batch and how many attempts it took.
  - A successful retry still clears `ErrorMessage`. The earlier value, and each overwritten `SentAt` and
    sender, remain in `__mj.RecordChange`.

- 6931f2c: A Failed batch that did post, but whose summary-line dimension tags changed locally, can be recorded Posted again (#216). Its retry was refused by the approved-content seal before the ERP lookup could find the posting, and its cancel was refused because the lookup did find it, so archiving was the only way out.

  - `sendJournalEntryBatch` now judges a broken seal on a `Failed` retry after the ERP lookup. When the ERP already holds the batch, it is recorded `Posted` with no second post and `SealMismatchDetectedAt` is set; the local tags are left as they are. A lookup that finds nothing, a mismatch, another batch's journal, a failed lookup or no lookup still refuses the retry. A first send from `Approved`, and any retry whose footing, member count or summary header is off, are refused before the lookup as before.
  - New `JournalEntryBatchEntityServer.CheckApprovedContent()` returns the dispatch checks split into `CoherenceProblems` and `SealProblems`; `CheckControlTotalCoherence()` is unchanged.
  - The batch detail panel shows a warning and the time when a batch carries `SealMismatchDetectedAt`.

- c0c06e0: A `Pending` journal entry batch can no longer be set to `Cancelled` by an ordinary save (#213). The generic form or the GraphQL update could take that edge and skip `Cancel()`'s teardown, leaving the summary journal entry in place and the member entries `Batched` under a `Cancelled` batch, where any journal entry save could release them. Every `→ Cancelled` edge now goes through `JournalEntryBatchEntityServer.Cancel()`, as `Approved` and `Failed` already did; regenerate's empty cancel uses the new `CancelAfterTeardown()`, which refuses a batch whose summary pointer is still set. `trg_JournalEntryBatch_Immutability` (50031) now refuses a move to `Cancelled` from any status while `SummaryJournalEntryID` is set.
- 37ff531: A company's `PostingStartDate` keeps journal entries dated before it out of every posting batch, for example history brought in at cutover that the ERP already holds.

  - `pendingCandidateFilter` excludes an entry whose `EffectiveDate` is before its own company's `PostingStartDate` on every build, preview and scheduled sweep. NULL, or a company with no profile row, means no floor. It composes with the per-call `startDate`: the later of the two wins.
  - `buildJournalEntryBatchFromExplicitIds` refuses a selection holding such an entry, naming it; `buildJournalEntryBatchFromView` drops them with a warning.
  - `previewBatch` reports `BeforePostingStartCount`: how many entries the other criteria matched that a posting start date held back.

### Patch Changes

- 5ce8759: A batch the ERP accepted can no longer be posted a second time. A `Failed` batch that carries the ERP's reference (the ERP accepted it and only its `Posted` save failed) is recorded `Posted` by a retry under that reference, with no lookup and no post, whatever the lookup would answer and whether or not the operator confirmed. `Cancel()` refuses it, and Dispatch status no longer offers Cancel for it. When the ERP returns no reference, the batch number is kept in its place.

  When the `Sent → Failed` save itself fails, the send reloads the batch and throws `JournalEntryBatchFailureNotRecordedError`, carrying the status the database holds and any ERP reference, instead of reporting a `Failed` the database does not hold. The scheduled run's triage writes that reference with `Failed`.

  A batch moves to `Sent` or `Posted` only through `JournalEntryBatchEntityServer.SaveDispatchTransition()`, which the dispatch engine calls; a plain save to either is refused, so a batch cannot be marked `Sent` and then `Posted` without the ERP being called.

  A lookup that finds nothing is not trusted while the `ERP_POSTING_NOT_READ_BACK` finance exception type is missing or inactive, since a post that could not be read back would then raise no exception. An over-long account number names the account and points at its External Account ID instead of saying to shorten it. Both batch previews show how many entries a company's posting start date holds back.

- 525d657: A batch the ERP accepted whose `Sent → Posted` save then failed is now marked `Failed` instead of throwing (#30). On a manual dispatch the throw left the batch at `Sent`, where no retry, archive or stranded-entry report reaches it, with its entries held at `Batched`. The `Failed` batch keeps the ERP reference, and the retry records it `Posted` under that reference without sending it again. `sendJournalEntryBatch` returns the batch `Failed` in this case, as it does for a send the ERP rejects.
- 3c5be1e: The ERP lookup finds a Business Central posting that BC renumbered (#205). A BC journal batch with a Posting No. Series gives the posting a document number of its own, so the lookup by batch number found nothing and a Failed retry sent the batch again. When nothing has posted under the batch number, the lookup now searches the posting date's G/L entries on the batch's first account for the batch token, and reads the posting under BC's number. After a post, the provider reads the journal back the same way and records BC's number as the batch's reference instead of the batch number. A readback that fails leaves the post a success under the batch number, and raises a new `ERP_POSTING_NOT_READ_BACK` finance exception on the batch. While one is Open for a company, a lookup there that finds nothing answers Unavailable, so a Failed retry or cancel in that company needs the operator's confirmation. A renumbered posting on a date other than the batch's posting date is not found.
- 346dc14: Reject values too long for Business Central instead of letting the post fail at BC. A dimension or dimension value code longer than BC's `code` field is refused on save when any company posts to BC. Before a batch is sent, every account number, batch number, line description and dimension code is checked against BC's journal-line limits, and the batch is not sent if any is over. The message names the field and the limit. Limits are read from the Business Central connector's integration metadata; nothing is truncated.
- 01888bc: Cancelling a Failed batch now looks its number up in the ERP a second time, after the cancel's writes and before they commit (#215). The first lookup's "nothing posted" means nothing has posted yet; a post the ERP was still processing can land after it. If the second lookup finds this batch's posting, the cancel is rolled back, so its entries are never released, the batch is recorded Posted the way a retry records it (no second ERP post), and `Cancel()` throws the new `JournalEntryBatchPostedDuringCancelError`. If it finds a posting under the number that does not match the batch, one the first lookup had not reported, the cancel is refused: it is rolled back, the batch stays Failed and is not recorded Posted, and `Cancel()` throws the new `JournalEntryBatchMismatchDuringCancelError`, telling the operator to investigate that posting before cancelling or retrying. `confirmNotAlreadyPostedInERP` does not override it. Any other answer lets the cancel commit.
- d8629a1: Batch preview now shows each candidate's own debit total in its Amount column whether or not it is ticked. Unticked entries previously read $0.00 (#253). The totals still cover only the ticked entries.
- Updated dependencies [77e4756]
- Updated dependencies [c7a1af4]
- Updated dependencies [d3a99ff]
- Updated dependencies [b2de2f7]
- Updated dependencies [a8e560f]
  - @mj-biz-apps/accounting-entities@0.20.0
  - @mj-biz-apps/accounting-engine-base@0.20.0

## 0.19.0

### Patch Changes

- 571a7a1: Auto-posting is restricted to the MJ system user (#269). `autoPostJournalEntryBatch` approves the batch as its context user with no approval Task, so until now any signed-in user who ran `Accounting.BuildJournalEntryBatches` with `AutoPost: true` could build, approve and post a batch without CFO approval. The new `assertAutoPostCaller` refuses any context user other than the system user the scheduled posting jobs run as, and refuses when the user cache does not hold the system user. `autoPostJournalEntryBatch` checks it before the build, and the action checks it before any company is read. A run without `AutoPost` is unchanged: it builds behind the approval gate for any user.
- dd98450: `SyncMasterData` now checks, before it pulls, that the Dimensions entity map matches on exactly `Code` and the Dimension Values map on exactly `DimensionID` and `Code` (#268). Dimensions are shared by every company, so these keys make a second company's sync merge onto the existing row instead of colliding on `UQ_Dimension_Code`. A connection whose maps key on anything else fails with a message naming the map and the fix. `docs/ARCHITECTURE.md` §2.1 documents the full ERP master-data mapping contract, including the `AccountType` lookup transform.
- f9e5be1: GenerateReversal dates a reversal on the later of today's business day and the original entry's EffectiveDate, so reversing a future-dated entry no longer lands the reversal in an earlier period (#266).
- 6f1515e: The deferred-revenue waterfall adds a "Recognized YTD" KPI (#231): entries recognized between the first day of the company's fiscal year and the business day, inclusive. The fiscal-year start comes from the company's Accounting Company Profile, 1 January when it has none. The rule (`FiscalYearOf`, `IsInFiscalYearToDate`, `AccountingEngineBase.FiscalYearStartFor`) moves to accounting-engine-base, and journal-entry numbering now uses it too, with no change in the fiscal years it assigns.
- Updated dependencies [6f1515e]
  - @mj-biz-apps/accounting-engine-base@0.19.0
  - @mj-biz-apps/accounting-entities@0.19.0

## 0.18.0

### Patch Changes

- 905d1c0: A Business Central account's External Account ID must be a BC account number (bc-aidp-next-golive#282).

  For Business Central, `GLAccount.ExternalAccountID` is the BC account number the account posts under: the remap for an account whose `Code` (immutable) is not its BC number. Blank posts under the `Code`. Dispatch has always sent it as the journal line's `accountNumber`. The AIDP Next data conversion wrote BC's account id there instead, a 36-character GUID, which BC's `accountNumber` (20 characters at most) would reject on every batch.

  - **At save.** A GL account with External System `BusinessCentral` and an External Account ID longer than 20 characters is refused, naming the account and saying to enter the BC account number or clear the field.
  - **At dispatch.** A batch bound for Business Central whose GL account resolves to an External Account ID longer than 20 characters is refused before BC is called, with the same message. The pre-send lookup reports it as an error rather than a mismatch. This also covers accounts with External System blank, and accounts already saved with an id.
  - `BusinessCentralAccountNumberError` and `BUSINESS_CENTRAL_ACCOUNT_NUMBER_MAX_LENGTH` are exported from `GLAccountEntityServer`.

  Accounts already holding BC's account id need their External Account ID cleared, or set to the BC account number (for converted accounts, their `Code`), before a batch posts to Business Central.

- a08677e: The journal entry anomaly models no longer carry `ArtifactFileID` in `metadata/ml-models/.ml-models.json`. The key was set to null, and push writes every key it finds, nulls included, so pushing to the host where a model was trained cleared its link to the trained artifact. With the key absent, a fresh database gets null and an existing value is left alone. `ml-models/.mj-sync.json` now excludes `ArtifactFileID` on pull so the next pull does not write the File ID back (bizapps-accounting#222).

  The `Validate Changes` workflow now fails when a folder under `metadata/` is missing from `directoryOrder` in `metadata/.mj-sync.json`.

- Updated dependencies [cc21d7c]
  - @mj-biz-apps/accounting-entities@0.18.0
  - @mj-biz-apps/accounting-engine-base@0.18.0

## 0.17.0

### Minor Changes

- 12b1513: `sendJournalEntryBatch` and `cancelJournalEntryBatch` resolve their approval gate, ERP poster and ERP lookup themselves (#233), so a server caller can no longer pass a gate that allows everything or leave the ERP lookup out. They come from the new `JournalEntryBatchDispatchServices` class through the MJ ClassFactory: the defaults are `TasksAppApprovalGate` and the AccountingERPEngine poster and lookup, and a subclass registered at a higher priority replaces them (unit tests and harnesses do).

  **Breaking:** `SendJournalEntryBatchOptions` loses `gate`, `poster` and `lookup`, and `CancelJournalEntryBatchOptions` loses `gate` and `lookup`. `JournalEntryBatchCancelGate` gains `assertRejected`.

  The scheduled-posting approval waiver moves into one engine function, `autoPostJournalEntryBatch`: it enforces the include-list policy (`assertAutoPostPolicy`, moved from the action), builds with `AutoApproveGate`, approves as the context user and sends. It is the only send without an approval Task. `Accounting.BuildJournalEntryBatches` with `AutoPost` calls it per company; a failure after the build throws `AutoPostDispatchError`, which carries the build.

  Cancelling a `Pending` batch now requires a terminal rejection recorded on its approval Task (`TasksAppApprovalGate.assertRejected`). Rejecting from Batch approvals records it first, so it works as before. A `Pending` batch with no approval Task has nothing to reject and cannot be cancelled; archive it instead.

- a36297a: Adds a finance exception list for month-end review (golive #279). New tables `FinanceExceptionType` (the catalog of exception kinds: a stable `Code`, the owning app, `IsActive`, and a JSON `Configuration` of detector thresholds) and `FinanceException` (one row per record a reviewer must look at, unique on type and `DedupeKey`, with `Status` `Open` → `Reviewed` | `Corrected` and a review audit that `CK_FinanceException_Review` keeps consistent with it). Five types are seeded as metadata: `PROGRESS_JUDGMENT_CALL`, `PROGRESS_UNATTESTED`, `WON_DEAL_ORDER_NOT_CONFIRMED`, `PRICE_BELOW_ENGINE_UNAPPROVED` and `OVERLAPPING_SUBSCRIPTION`. Three remote operations: `Accounting.GetFinanceExceptionTypes` returns each type's parsed thresholds; `Accounting.RaiseFinanceExceptions` raises exceptions idempotently (an existing row is returned rather than duplicated, and a repeat raise of an Open row refreshes its creator fields and summary; an inactive type is skipped; an unknown type or entity fails the whole call and writes nothing), joins the caller's transaction, reads under an update lock so a concurrent raise of the same item returns the first one's row, and requires the system user when called through the API, so only server code raises; `Accounting.ClearFinanceException` clears an Open exception with a required note, locking the row so a concurrent clear finds it no longer Open, and requires the new `MJ.BizApps.Accounting.FinanceExceptions.Clear` authorization, held by a new `Finance` role, while refusing the source record's creator and any exception whose creator has no linked login. `FinanceExceptionEntityServer` refuses a status or review change made outside that operation, any change to a cleared exception, and any delete. A saved query, "Finance Exceptions Ready To Close", groups the list by company and month; a month is ready when it has no Open exceptions. Remote operation typed bases are now emitted into `@mj-biz-apps/accounting-entities` (`generated/remote_operations.ts`).

### Patch Changes

- c46af6c: The batch preview returns `GrossDebits` and `GrossCredits`, the ticked entries' line totals before netting, beside
  the netted `TotalDebits` and `TotalCredits` the batch carries. The Build Batch modal shows both as "Entry Totals" and
  "Net to Post", with a note when netting reduces the total, and the batch workspace's summary strip shows both. A
  recognition entry's Dr Deferred Revenue nets against its booking's Cr Deferred Revenue, so the netted pair alone read
  as if recognition entries were left out. The modal's ordering warning now says the count is of excluded entries older
  than an included one; it described them as included entries.
- 3af15bb: A batch now posts through one chosen connection, and the ERP verb is told which one (#256).

  - **The chosen connection reaches the ERP.** `CreateERPJournalInput` and `FindERPJournalInput` carry `CompanyIntegrationID`, and every verb call a provider makes (`CreateJournalEntry`, and the Business Central and QuickBooks Online `GetGLEntries` lookups) sends it as a `CompanyIntegrationID` param. It takes effect once MJ's accounting verbs accept that param (MemberJunction/MJ#4867); until then they ignore it and resolve their own connection as before.
  - **One rule chooses the connection for the post and for the pre-flight lookup**, so the two always agree. The candidates are the batch company's active Company Integrations whose Integration matches the batch's target. None: the batch is refused as before. One: it is used. Several: the one whose Configuration JSON has `"postJournalEntries": true` is used when it is the only one marked; otherwise the post is refused and the lookup reports an error, naming the connections and saying how to fix it (mark exactly one, or deactivate the others). Before, a company with two active connections for its target (production plus a sandbox, say) posted through whichever row the database returned first. A Configuration that is not JSON does not mark its connection, and is logged.
  - **One posting connection per company works** (option A in #256): a Company Integration owned by the company, on the shared ERP Credential and carrying that company's ERP company, with no entity maps and no schedule, posts the company's batches and is skipped by the master-data sync.
  - **The nightly master-data sync reads ERP connections only, and skips a connection with nothing to pull.** `SyncMasterData` no longer tries a company's HubSpot, IRS or Asana connection, which reported a false failure every night. An ERP connection with no entity maps for the requested objects, such as a posting-only connection, is reported with `Skipped: true` and `Success: true`, and does not fail the run. A failed entity-map query is now a failure rather than being read as "no maps". `RunERPSyncCompanyResult` gains the optional `Skipped` field, and the `Accounting.RunERPSync` action's message gives a skipped connection's reason.

- 39ca6d0: QuickBooks Online batches can now post, and every send to QuickBooks Online first checks whether the batch is already there (#182).

  - **Posting.** MJ's QuickBooks Online `CreateJournalEntry` verb requires each line's QBO account id as `accountId`; the engine sent only `accountNumber`, so every QBO post failed. `QuickBooksERPProvider` now sends the account's `ExternalAccountID` as `accountId`. A GL account with no QBO account id is refused before the call, naming the account, rather than sending its `Code`, which QBO would read as the id of some other account. Nothing in this repo fills in the QBO id during an account sync: set each GL account's External Account ID to its QBO account id, with External System blank or `QuickBooks`, before posting to QuickBooks Online.
  - **Lookup.** `QuickBooksERPProvider.FindJournalEntry` reads the posting date's journal entries through `GetGLEntries` and keeps those under the batch number, reading each line's description back for the batch token (#206), so another environment's journal under the same number in a shared QBO company is refused as `Foreign`, never adopted. A `Failed` QBO retry is now settled by the lookup like a Business Central one: a matching, tagged entry is recorded `Posted` with no second send, and the operator's confirmation is asked only on a mismatch or a failed lookup. The verb cannot filter by document number, so the lookup reads one day, and a posting under the number on another day is not found. A batch's posting date is frozen once sent, so a retry looks on the day it posted. A day with 1,000 or more QBO journal entries fails the lookup rather than answering from a partial page.
  - **First sends to QuickBooks Online now run the lookup too.** When it fails, the first send is refused and the batch goes `Failed`, to be retried once QuickBooks Online answers or with the operator's confirmation; before, a first send went straight through.
  - `resolveExternalAccount` takes an optional `requireExternalAccountID`.

- 972696b: `GenerateReversal` now dates the reversal's `EffectiveDate` with today's business day (`BusinessTimeZoneEngine`) instead of the server clock, so a reversal created near midnight no longer lands on the wrong calendar day, month or period (#230). The business-day helper `JournalEntryBatchEngine` used for `PostingDate` moved to a shared `BusinessDay` module that both now use.
- Updated dependencies [7210151]
- Updated dependencies [3af15bb]
- Updated dependencies [a36297a]
  - @mj-biz-apps/accounting-entities@0.17.0
  - @mj-biz-apps/accounting-engine-base@0.17.0

## 0.16.0

### Patch Changes

- 23a2473: Cancelling a journal entry batch past approval now refuses a user with no linked Person before any work starts (#212). The cancel is recorded on the approval Task as a comment, which requires the canceller's Person; that was checked only inside the cancel's transaction, after the authorization, the ERP lookup and the member release, so the whole cancel rolled back. `TasksAppApprovalGate.assertMayCancelApproved` now makes the check when the batch has an approval Task, after authorization, and the refusal says an administrator must link the user to a Person.
- 61da309: `AccountingERPEngine` could never sync ERP master data and could not post to a Business Central connection named the way the MJ connector names it. Three fixes:

  - `SyncMasterData` looked up a connection's entity maps with `IsActive = 1`, but `MJ: Company Integration Entity Maps` has no `IsActive` column (it has `Status` and `SyncEnabled`). The RunView failed, the lookup returned nothing, and every run reported "No entity maps for accounts, dimensions, dimensionValues" however the maps were configured. It now filters on `Status = 'Active' AND SyncEnabled = 1`.
  - `namesMatch` compared names with only whitespace removed, so the MJ connector's `business-central` Integration never matched a `BusinessCentral` / `BC` TargetSystem. It now compares letters and digits only.
  - `providerFor` resolved the ERP provider by the Integration's exact name, so `business-central` found no provider (they register as `Microsoft Dynamics 365 Business Central` and `QuickBooks Online`). It now falls back to the registered provider key the name matches under the same rule.

- 12629ee: The pre-send ERP lookup no longer takes another environment's journal for this batch (#206). Batch numbers restart at `BATCH-000001` in every database, and the lookup matched on document number, account, amounts and posting date only, so a Failed retry could record another environment's matching journal as `Posted` without sending the batch. Every line the batch sends now carries its token, `[JEB <batch ID>]`, after the line's description, and Business Central's G/L entries carry it back. A posting counts as this batch only when every line carries the token. A posting whose lines carry only other batches' tokens is a new `Foreign` lookup result: the send or retry is refused with no override, and a Failed cancel treats the batch as not posted. A posting with no tokens, including one this batch made before tagging, is a `Mismatch` the operator settles.
- abc01e3: New read-only remote operation `Accounting.GetJournalEntryStates { JournalEntryIDs }` (#193). For each id it returns `Found`, `Status`, `EffectiveDate` (a `YYYY-MM-DD` calendar day), `JournalEntryBatchID` and the owning batch's `JournalEntryBatchStatus` (null when unbatched), in request order, from two reads: the entries, then their batches. An unknown id is reported `Found: false`. Every id is validated as a UUID before it reaches a filter, and one malformed id refuses the whole call; at most 500 ids per call.
- c595e57: `metadata/.mj-sync.json` now lists `record-processes`, `ml-training-pipelines`, `ml-models` and `ml-model-scoring-bindings` in `directoryOrder`. Folders left out of the list are pushed afterwards in alphabetical order, so on a fresh database `ml-model-scoring-bindings` was pushed before the models and record process it references, and `mj sync push --dir metadata` rolled back on `FK_MLModelScoringBinding_MLModel`. The new order follows the foreign keys: a model references its pipeline, and a scoring binding references its model and record process.
- Updated dependencies [844cb02]
  - @mj-biz-apps/accounting-entities@0.16.0
  - @mj-biz-apps/accounting-engine-base@0.16.0

## 0.15.0

### Minor Changes

- 0587bfa: A `Failed` journal entry batch's content is now frozen, and an `Approved` or `Failed` batch can be cancelled (#183). A `Failed` batch is retried under its original approval, but `trg_JournalEntryBatch_Immutability` did not freeze it, so its `PostingDate` — the journal date the ERP receives — control totals and summary pointer could be edited before the retry, and the dispatch check (self-consistency only) would not notice. The trigger now freezes `Failed` alongside `Approved` / `Sent` / `Posted` / `Archived`, and also `Cancelled`, whose approval pair and cancel audit can no longer be rewritten or deleted. It polices the status door too: `Posted`, `Cancelled` and `Archived` are terminal, no batch returns to `Pending`, only a `Pending` batch is approved, a `Sent` batch is not archived, `Cancelled` is reachable only from `Pending`, `Approved` or `Failed`, and an `Approved`/`Failed` batch becomes `Cancelled` only with its summary pointer cleared in the same update. The cancel audit and ERP check are written only by the update that cancels the batch, and `SentAt` is never cleared once set. So that a batch with genuinely wrong content is not left with only retry or archive, `JournalEntryBatchEntityServer.Cancel(contextUser, { reason, confirmNotAlreadyPostedInERP })` now takes an `Approved` or `Failed` batch — and is the only way to: it marks the batch `Cancelled`, then releases the member entries to the next build and deletes the summary, in one transaction. Past approval, only the company's CFO or the batch's approver may cancel, a reason is required (entity plus `CK_JournalEntryBatch_CancelAudit`) and written to the approval Task, and cancelling a `Failed` batch looks its number up in the ERP first (#207): its entries would otherwise be batched again under a new number that no later lookup can connect to a journal that did post. A matching posting refuses the cancel with no override (retry it instead, which records it `Posted`); nothing found lets it through; a mismatch, a failed lookup or no lookup needs the operator's confirmation, and the operation answers `ConfirmationRequired` / `ConfirmationKind` to ask for it. The check is persisted as `ERPNotPostedConfirmedAt` / `ERPNotPostedConfirmedByUserID` / `ERPNotPostedBasis` (`ERPLookup` or `UserAttested`; `CK_JournalEntryBatch_CancelERPCheck`), and the approval Task comment says whether the lookup or the operator established it. `trg_JournalEntry_Immutability` sanctions the member unlock while the owning batch is `Pending` or `Cancelled`. Approval also writes a new `ApprovedContentHash`, a SHA-256 of the batch header, summary entry and lines and member set, frozen by the trigger; `CheckControlTotalCoherence` compares against it and checks the summary entry carries the batch's date and company, so dispatch refuses a batch that changed since approval. Batches approved before this have no hash and get the other checks. Exposed as the `Accounting.CancelJournalEntryBatch` remote operation (Approved/Failed only; Pending is rejected through Batch approvals) and a Cancel action on Dispatch status, Batch Dispatch and the Batches overview.

### Patch Changes

- Updated dependencies [0587bfa]
  - @mj-biz-apps/accounting-entities@0.15.0
  - @mj-biz-apps/accounting-engine-base@0.15.0

## 0.14.0

### Minor Changes

- 6f6fc37: Stop defaulting `AccountingCompanyProfile.OperatingTimeZone` to `'UTC'` on create (#158).

  The field is an optional per-company display override; blank inherits the instance's
  `BizApps.BusinessTimeZone`. The first-save default stamped `'UTC'` on every new profile, so the
  company header's fallback to the business zone never fired and new companies showed UTC. A new
  profile now keeps whatever the caller supplied, including blank.

  **Data change:** the migration clears `OperatingTimeZone` on every profile that holds `'UTC'`, so
  existing companies show the business zone too. The stamp was written before the first save, so a
  chosen UTC cannot be told apart from the default. The field is display only, so no calculation
  changes; a company that genuinely operates in UTC shows the business zone until the value is
  entered again.

### Patch Changes

- @mj-biz-apps/accounting-engine-base@0.14.0
- @mj-biz-apps/accounting-entities@0.14.0

## 0.13.0

### Minor Changes

- d6d6ca8: Seed the `Customer Deposits` GL account role, paired with bizapps-orders #234.

  A customer can pay an instalment before it is invoiced. No receivable exists yet, so that cash is a liability: money held for something not yet billed. Orders credits this role when the cash lands, debits it when that cash is refunded, and clears it against Accounts Receivable when the instalment is issued. Its balance is only ever cash held ahead of billing.

  `metadata/gl-account-roles/.gl-account-roles.json` gains one row: `Customer Deposits`, ID `30F23B36-3BEB-4687-BF49-A5607A9B268A`, Active, Cardinality `One`, Sequence 110. The JSON is the only thing this change contributes. Hosts receive it through the single `*__Metadata_Sync.sql` the build engineer generates per release, not through a migration in this PR.

  `docs/customer-deposits-seeding.md` covers the link. Finance picks the account: a dedicated Customer Deposits liability, or the Deferred Revenue account if they want fewer accounts. The entries come out the same either way. With no link, orders refuses a payment that needs the deposit leg, naming the role and the company; it does not fall back to another account.

### Patch Changes

- 995ab69: Journal entry batch dispatch no longer posts a journal the ERP already holds (#182).

  - Every send first looks up the batch number in the ERP. On a Failed retry, a posting that matches
    the batch line for line, on account, amounts and posting date, is recorded as Posted without a
    second send. That recovers a batch whose post succeeded but was recorded Failed. On a first send
    a match is another journal under the same number, so the send is refused and the batch stays
    Approved. A posting that differs, or a lookup that fails, refuses the send unless the operator
    confirms the batch has not posted. Business Central is looked up through `GetGLEntries`.
    QuickBooks Online has no lookup yet and keeps the confirmation on Failed retries.
  - The lookup reads posted G/L entries only. Business Central posting now refuses to write into a
    journal that already holds unposted lines, such as lines left by an earlier rejected post, since
    posting the journal would send them to the GL with the batch.
  - An `afterPost` extension hook that throws no longer turns a post the ERP accepted into a failure.
  - A Business Central post is recorded under its document number. The previous reference was the id
    of the general journal, the same for every batch.
  - The Dispatch status page's Retry sends straight away, and asks for the ERP check only when the
    server says the lookup could not settle it, showing why. A mismatch gets its own dialog that
    defaults to Cancel and needs the batch number retyped to post again.
  - @mj-biz-apps/accounting-engine-base@0.13.0
  - @mj-biz-apps/accounting-entities@0.13.0

## 0.12.0

### Minor Changes

- 541595e: Give a journal entry batch that fails after approval a way back (#145).

  A `Failed` batch can now be retried: `sendJournalEntryBatch` (and `Accounting.DispatchJournalEntryBatch`)
  accepts `Failed` as well as `Approved`, taking the `Failed → Sent` edge the status graph already
  allowed. The retry reuses the batch's existing approval, re-running the approval gate and the
  coherence check before it sends. Because a `Failed` batch may already be in the ERP, a retry
  requires `ConfirmNotAlreadyPostedInERP: true`; the Dispatch status page's Retry dispatch button,
  which the server previously refused, now asks the operator to check the ERP for the batch number
  first, and reports a retry the ERP rejects as a failure. A successful retry clears the earlier
  attempt's `ErrorMessage`. A poster that throws now marks the batch `Failed` instead of leaving it
  at `Sent`, and the summary lines load before the `→Sent` save.

  A `Posted` batch whose member `Batched → GLPosted` flip stopped partway is finished by the new
  `resumeJournalEntryBatchPosting` / `Accounting.ResumeJournalEntryBatchPosting`, which makes no ERP
  call. Entries it finishes carry the batch's `PostedAt` and ERP reference.

  `findStrandedJournalEntries` / `Accounting.GetStrandedJournalEntries` report the entries held by
  either state. `Accounting.BuildJournalEntryBatches` appends that count to every run's message, and
  the Dispatch status page shows it with a Finish GL posting action for Posted batches. Scheduled
  runs do not retry failed batches themselves.

- 9659501: Seed the `Unbilled Receivable` GL account role (contract asset) — orders D92, golive #240.

  Revenue can be earned before it is billed: service already delivered that the contract does not yet allow us to invoice. That is a contract asset, distinct from a receivable because no customer owes anything until they are billed, and it needs its own name on the balance sheet.

  Orders keeps the position on the order line (`BilledToDate` and `RecognizedToDate`) and this account is where the gap lands. Both of its ordering rules use it: recognising revenue debits Deferred Revenue down to what has been billed and then debits this account for the rest, and invoicing an instalment credits this account first, down to zero, before opening any new Deferred. So the balance here is only ever revenue earned ahead of billing.

  `metadata/gl-account-roles/.gl-account-roles.json` gains one row — `Unbilled Receivable`, ID `3EFC77F3-2468-463F-9197-D0A8A6762A36`, Active, Cardinality `One`, Sequence 100. The JSON is the source of truth and the only thing this change contributes: hosts receive it through the single `*__Metadata_Sync.sql` the build engineer generates per release, not through a migration in this PR.

  `docs/unbilled-receivable-seeding.md` is the runbook for the company-level `GLAccountLink` rows, one per company against that company's own `11300 Unbilled Revenue (Contract Asset)`. **Until a company has that link its contract asset does not appear on the balance sheet at all** — orders folds the amount into Deferred Revenue and logs a warning, so nothing fails and nothing is misstated, but one number stands where there should be two and a reader cannot tell revenue earned ahead of billing from billing taken ahead of performance. The runbook also records that the role's `Name` is a cross-repo contract: bizapps-orders resolves roles by accounting's exact `Name` string, so a one-character difference makes the role silently unresolvable while every entry still balances.

### Patch Changes

- Updated dependencies [a64b1e0]
  - @mj-biz-apps/accounting-entities@0.12.0
  - @mj-biz-apps/accounting-engine-base@0.12.0

## 0.11.0

### Minor Changes

- dc4235d: Make the journal entry batch build reachable, selective and the only way to create a batch.

  The Batches page's Build Batch dialog now carries an Include checkbox per candidate entry, so an
  operator can hold specific entries back and batch the rest. Ticking re-previews, so the netted
  totals, the covered date range and the out-of-order warning always describe the ticked set; the
  build sends exactly that selection. The server contract for this already existed and was unused.

  The preview operation now distinguishes an empty `IncludedJournalEntryIDs` array ("nothing is
  ticked") from an omitted one ("no selection filter"); collapsing the two netted the whole pool
  behind a header that said nothing was included.

  An unbatched journal entry no longer says only "Assigned when the next batch is built" — it links
  to the Batches page. Creating a batch through Explorer's generic New form is now refused by
  `JournalEntryBatchEntityServer`, and a new batch record opens on an explainer that points at the
  build flow instead of a blank form with control totals to type.

### Patch Changes

- 8ae3395: Effective dates, posting dates and batch cutoffs are judged on the business day (bc-aidp-next-golive#168).

  A journal entry drafted at 9 PM Eastern on 31 August defaulted to 1 September, because the default
  was the UTC calendar day; the prior-day batch run at 1 AM UTC on the 1st judged "yesterday" in UTC
  too and skipped it. The draft now defaults to today in the instance's business time zone
  (`BusinessTimeZoneEngine` from bizapps-common), the picker writes UTC midnight of the chosen day and
  the draft reads it back from UTC parts, so the two never disagree by a browser offset. The batch
  engine's posting date and `resolveCutoff`'s prior-day and prior-month arithmetic take the business
  zone as an argument. The dashboards' month window, the batch-build modal's default cutoff and the
  "last N days" list windows on Dispatch status, All batches and All journal entries all anchor on the
  same day. CLAUDE.md's "display/zone is a presentation concern" line is replaced with the
  calendar-day doctrine.

  `AccountingCompanyProfile.OperatingTimeZone` is unchanged as the per-company OVERRIDE: the company
  profile panel still prefers it and falls back to `BusinessTimeZoneEngine.Instance.Zone` when it is
  blank, replacing a hardcoded `'America/New_York'`. It migrates into MJ Companies at 6.2, at which
  point the override/fallback split goes away. Note that new profiles are stamped with a non-blank
  `'UTC'`, so the fallback rarely fires in practice — tracked separately.

  **The two posting jobs now schedule on the business clock.** `Timezone` on
  `accounting-post-orders-payments-nightly` and `accounting-post-subscriptions-monthly` moves from
  `UTC` to `America/Chicago`, because the cutoff is resolved from the BUSINESS day at the firing
  instant and a job that fires before that day has rolled over resolves a day early. With the cron on
  UTC and the business zone on Central, the nightly run fired at 20:00 Central the previous evening —
  so PriorDay excluded that whole day's entries, and PriorMonth closed JULY on the 1 September run,
  leaving all of August to wait for October. **A host in another zone must set these two rows to their
  own business zone.** A test reads the committed job metadata and fails if the two stop agreeing on a
  zone or name one the runtime cannot resolve.

  Two window filters compared an instant against a calendar day and are corrected: Dispatch status
  bounds `BatchedAt` (a `datetimeoffset`) on the instants the business day actually starts and ends
  via `DayStartUtc`, rather than pasting `YYYY-MM-DD` into the SQL — which hid the 01:00 UTC nightly
  run's own batches from the page that exists to triage them; and the batch-status dashboard's span
  filter parses both ends as UTC midnight, where the upper end had been parsed in the browser's zone.
  The journal-entry posting-date picker no longer throws on an out-of-range date: `<input type="date">` accepts
  years beyond four digits, and `FromCalendarDay` raises a `RangeError` on anything that is
  not a calendar day, so the handler now leaves the draft's date alone instead.

  `timeWindowFilter`, exported from this package's public API, now takes `now` and `zone` as required
  arguments rather than defaulting them. It had no callers inside this repo, but the change is
  source-breaking for anyone outside it: a silent `'UTC'` default would have let a caller believe it
  had the business-day fix when it did not, so the argument is now forced. `timeWindowRange` keeps its
  optional parameters and its existing behaviour.

  `resolveCutoff`, exported from `@mj-biz-apps/accounting-actions`'s public API (`export *` in
  `packages/Actions/src/index.ts`), gained a required 4th parameter, `zone: string` — callers now pass
  `resolveCutoff(explicitCutoff, mode, now, zone)` instead of the old 3-argument form. Same reasoning
  as `timeWindowFilter`: an optional/defaulted zone would have let a caller believe prior-day/prior-month
  cutoffs were business-zone-aware when they were not, so the argument is required rather than
  defaulted. This is source-breaking for anyone outside this repo calling `resolveCutoff` directly.

  Requires `@mj-biz-apps/common-entities` >= 5.43.0.

  - @mj-biz-apps/accounting-engine-base@0.11.0
  - @mj-biz-apps/accounting-entities@0.11.0

## 0.10.0

### Minor Changes

- 2919ad0: Add predictive journal entry anomaly outcome columns, layered base views (vwJournalEntriesGenerated and vwJournalEntries), and scoring binding write-back.

### Patch Changes

- 74b1ee0: Posting a journal entry batch to Business Central dropped every dimension tag on the lines.

  The batch engine already groups summary lines by GL account **plus dimension combination** and
  writes the tags onto the summary journal entry, so the values exist at post time. They were lost
  at the last two steps: `CreateERPJournalInput.Lines` had no dimension field, and MJ's Business
  Central `CreateJournalEntry` plugin never reads `line.dimensions` at all — its QuickBooks sibling
  already does. A fully tagged batch landed in Business Central bare, so the consolidated chart
  could not report by venture, product, new-vs-renewal, event or counterparty.

  `resolveExternalDimensions` now resolves a line's tags into ERP wire codes the same way
  `resolveExternalAccount` resolves the account number, and `PostJournalBatch` attaches them per
  line in one batched lookup. Unlike GL accounts — which carry `ExternalSystem` /
  `ExternalAccountID` and so can hold a per-ERP override — `Dimension` and `DimensionValue` have
  only `Code`, which the pull sync fills with the ERP's own code. A tag whose dimension or value
  has no code fails the post instead of posting an untagged line.

  `CreateBusinessCentralJournalEntryWithDimensionsAction` writes them. It registers for the
  `CreateJournalEntry:Microsoft Dynamics 365 Business Central` plugin key, which the ClassFactory's
  priority auto-increment resolves to ahead of the platform's own registration. **Known, accepted
  footprint:** that overrides Business Central journal posting for every app in the instance, not
  just Accounting — the predictable cost of keeping the fix in the app repo rather than editing the
  platform.

  Note on the wire format: the Business Central standard API v2.0 `journalLine` resource has **no**
  `shortcutDimension1Code` / `shortcutDimension2Code` properties. Its only dimension surface is the
  `dimensionSetLines` child collection, which accepts POST with `journalLine` as a parent. So every
  dimension travels the same way and Business Central derives Shortcut Dimension 1 and 2 on the
  posted G/L entry from the dimension set — the two global dimensions land in their slots on their
  own, provided they are configured as global dimensions in that Business Central company.

- Updated dependencies [2919ad0]
  - @mj-biz-apps/accounting-entities@0.10.0
  - @mj-biz-apps/accounting-engine-base@0.10.0

## 0.9.0

### Patch Changes

- Updated dependencies [b1f3c53]
  - @mj-biz-apps/accounting-entities@0.9.0
  - @mj-biz-apps/accounting-engine-base@0.9.0

## 0.8.0

### Minor Changes

- 21accf9: A terminal `Archived` status for journal entry batches that must never post to the ERP (golive #214). Until now the only two terminal states were `Posted`, reachable only through a successful ERP send, and `Cancelled`, which releases the member entries back to the candidate pool — so "close this batch, it must never go to Business Central" had no expression. `Archived` is reachable from `Pending`, `Approved` and `Failed` (not from `Sent`, which may still be posting), makes no ERP call, and leaves the member entries locked at `Batched`: they stay invisible to the nightly and monthly builds, and `trg_JournalEntry_Immutability` refuses to unlock them once the owning batch is no longer `Pending`. A required `ArchiveReason` plus `ArchivedAt` / `ArchivedByUserID` are enforced by the entity and by a new `CK_JournalEntryBatch_ArchiveAudit` CHECK, and `trg_JournalEntryBatch_Immutability` now freezes an `Archived` batch alongside `Approved` / `Sent` / `Posted` so its status cannot be edited back to `Pending` by direct SQL. Exposed as `JournalEntryBatchEntityServer.Archive(reason)`, the `Accounting.ArchiveJournalEntryBatch` remote operation, and an Archive action on the Batch Dispatch dashboard.

### Patch Changes

- Updated dependencies [21accf9]
  - @mj-biz-apps/accounting-entities@0.8.0
  - @mj-biz-apps/accounting-engine-base@0.8.0

## 0.7.0

### Minor Changes

- ea01c8e: Scheduled posting of journal entry batches. `Accounting.BuildJournalEntryBatches` gains a relative `CutoffMode` (`PriorDay` / `PriorMonth`, resolved in TypeScript because scheduled-job params have no relative-date type) and an `AutoPost` mode that waives the CFO approval Task, stamps the context user as approver, and dispatches each built batch to the ERP in the same run — include-list only, so an entry type never auto-posts unless named. Ships the nightly Order/Payment and monthly RevenueRecognition scheduled-job rows. `recordDispatchFailure` is exported to triage a dispatch that threw: `Failed` is reachable only from `Sent`, so a batch left `Pending`, `Approved` or `Posted` is reported as what it actually is rather than mislabelled — a `Posted` batch in particular is left alone, because calling it `Failed` would invite a re-post and a duplicate ERP journal.

### Patch Changes

- 28550c3: Join an already-open caller transaction when booking journal-entry drafts (TransactionDepth), and throw if EntryNumber assignment fails instead of returning a silent false.
- db9c8bb: Move to MemberJunction 6.1.0-edge.7, which is what `AccountingEngine` already assumes.

  `AccountingEngine.ts` reads `DatabaseProviderBase.TransactionDepth` — the PascalCase getter
  introduced by MemberJunction/MJ#4225. That rename landed in **edge.6**, but every
  `@memberjunction/*` dependency here was pinned `^6.1.0-edge.5` and the lockfile resolved
  edge.5, so the build failed on every commit:

      src/AccountingEngine.ts(128,47): error TS2339:
      Property 'TransactionDepth' does not exist on type 'DatabaseProviderBase'

  accounting has therefore been unreleasable since that code merged. Pins and `mj-app.json`'s
  `mjVersionRange` now target edge.7 and the lockfile is regenerated; all 7 packages build.

  Pinned to **edge.7 rather than edge.6** — edge.6 is the floor the `TransactionDepth` getter actually requires, but AIDP stage now runs edge.7, and building against one edge release while running on another is avoidable skew for no benefit. Verified: all 7 packages build at edge.7.

  - @mj-biz-apps/accounting-engine-base@0.7.0
  - @mj-biz-apps/accounting-entities@0.7.0

## 0.6.1

### Patch Changes

- 553ee29: License declarations now agree on BUSL-1.1 everywhere.

  The README badge was the last thing in the repo still advertising ISC — `LICENSE`,
  `package.json`, `mj-app.json` and every workspace package already declare BUSL-1.1.
  A green ISC badge at the top of the README is the first thing a reader sees, so it
  outranked all of them in practice. The badge now reads BUSL-1.1 and links to `LICENSE`.

- b6d3dda: CreateJournalEntries joins a caller-owned provider transaction instead of wrapping a second one. Journal entry numbering failures throw with the SQL error instead of returning false with an unknown message.
- Updated dependencies [553ee29]
  - @mj-biz-apps/accounting-engine-base@0.6.1
  - @mj-biz-apps/accounting-entities@0.6.1

## 0.6.0

### Patch Changes

- Updated dependencies [434df96]
- Updated dependencies [71fc375]
  - @mj-biz-apps/accounting-entities@0.6.0
  - @mj-biz-apps/accounting-engine-base@0.6.0

## 0.5.0

### Minor Changes

- 9966206: Accounting engine extension registry (`AccountingEngineExtension`) — host-visible
  enable/disable, run order, optional company scope, and a JSON `Configuration` bag
  typed as `IAccountingEngineExtensionConfiguration`.

  Hook participation is not columns: `BaseAccountingEngineExtension` getters and
  Before/After overrides (later in this PR). Empty seed — consumers such as FP&A
  insert their own row. Schema change, so `minor`.

- 51012f5: AccountingERPEngine: Integration Engine pull for COA/dimensions, MJ CreateJournalEntry for batch post, BaseAccountingEngineExtension seam, Accounting.RunERPSync, daily job metadata, and Configuration > ERP sync UI (reusable widgets + Explorer page).
- fa6ae13: BA-D34: `GLAccountRole.Cardinality` (`One` | `Many`) and the `BankAccount` role.

  Separates "where does a receipt post?" (role `Cash`, One, unchanged) from "what
  is cash, for a position?" (role `BankAccount`, Many). Existing roles are
  backfilled to `One`, so payment routing and the BA-D32 tie guard are unaffected.
  Enables FP&A to build `CashBalance` as the sum of a company's Active
  `BankAccount` links. Schema change, so `minor`.

### Patch Changes

- Updated dependencies [9966206]
- Updated dependencies [51012f5]
- Updated dependencies [fa6ae13]
  - @mj-biz-apps/accounting-entities@0.5.0
  - @mj-biz-apps/accounting-engine-base@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [15c31a7]
  - @mj-biz-apps/accounting-entities@0.4.0
  - @mj-biz-apps/accounting-engine-base@0.4.0

## 0.3.0

### Patch Changes

- 6a247d6: Raise the platform floor to MJ 6.1.0-edge.4 and the app dependency floors to the
  versions actually exercised together: bizapps-common >=5.35.1, bizapps-tasks
  > =1.3.0. All @memberjunction/\* dependencies now pin ^6.1.0-edge.4 (caret, never
  > exact — an exact edge pin in a published package forces two MJ copies into a
  > consumer's tree and splits the ClassFactory registry).
- Updated dependencies [cb7aae2]
- Updated dependencies [6a247d6]
- Updated dependencies [804f67e]
- Updated dependencies [e2e867c]
  - @mj-biz-apps/accounting-entities@0.3.0
  - @mj-biz-apps/accounting-engine-base@0.3.0

## 0.2.0

### Minor Changes

- fb2899b: Ship the release-time metadata migration, and realign the release plumbing that 0.1.1 exposed.

  **The metadata migration.** Everything under `metadata/` reached a host only by
  someone running `mj sync push` against it; nothing carried it into a database built
  from migrations alone. A clean deploy therefore came up with the schema but without
  the seeded currencies, journal entry types, GL account roles, the application
  record, the entity/field metadata, the entity actions, or the
  `RelatedRecordCollection` declarations that CodeGen reads to emit the typed `Lines`,
  `Dimensions` and `Members` accessors. This adds that state as a versioned migration,
  captured by pushing into a database built purely from migrations and keeping the
  emitted SQL.

  **Migration filenames realigned to the published version.** The two existing files
  said `v1.0.x` while every package, `mj-app.json`, and npm say `0.1.x`. That segment
  is Flyway/Skyway _description_ text — `ParseMigrationFilename` takes the version from
  the leading digits only, `ComputeChecksum` hashes file content and never the
  filename, and `validate()` compares version and checksum while using the description
  purely in message text — so the rename cannot re-run or invalidate anything on a
  database that already applied them. Renamed with `git mv` (zero content change), plus
  the three places that referenced the baseline by name: the ERD, the migrations doc,
  and `scripts/append-codegen.sh`, where it was the default argument.

  **`pnpm-lock.yaml` refreshed.** The 0.1.1 bump rewrote every internal
  `@mj-biz-apps/accounting-*` dependency to `0.1.1` without updating the lockfile, so
  `pnpm install --frozen-lockfile` failed on `next`, on PRs to `main`, and on every
  feature branch — `ERR_PNPM_OUTDATED_LOCKFILE`. The publish workflow's own
  `mergemain:update-lock` step exists to prevent exactly this; a hand-run bump skips it.

  **Three cross-schema form-chrome entries removed.** `metadata/entity-relationships/.form-chrome.json`
  configured `inclusion` for relationships whose related entity lives in **bizapps-orders** — Journal
  Entries → Order Lines and → Payment Headers, and Dimensions → Order Line Dimensions. Those
  relationship rows exist only because orders' tables carry the FKs, so CodeGen creates them when
  orders installs: on a database with accounting and no orders there are none, the `@lookup:` resolved
  nothing, and `mj sync push` aborted with a full transaction rollback. Accounting's metadata could not
  be applied on any host that installs it without orders — every standalone install. Removed here and
  re-homed in orders, which may legally reference accounting's entities (MemberJunction/bizapps-orders#92).
  No behaviour is lost: `inclusion` is layer 1 of the runtime chrome stack, not a CodeGen input.

### Patch Changes

- Updated dependencies [fb2899b]
  - @mj-biz-apps/accounting-entities@0.2.0
  - @mj-biz-apps/accounting-engine-base@0.2.0

## 0.1.1

### Patch Changes

- 7e00cbd: The last hand-rolled child collections become related-record collections. `JournalEntryLine.Dimensions` replaces `_dimensions` / `_deletedDimensions` plus their save and delete ordering, and is now available on BOTH tiers rather than server-only. `JournalEntryBatch.Members` replaces `_members`, a lazy cache with its own forceRefresh flag, and is declared `ReadOnly: true` / `OnRemove: 'refuse'` — the code already said "read-only by convention" in a comment, and a convention in a comment is enforced by whoever reads it. The GL accounts editor binds the `GLAccount` entity instead of an `AccountDraft` mirror of eleven columns filled by hand in two places and copied back by a third.
- 7d8d115: Cross-app FK discipline, final piece (#22 item 1): JournalEntryBatch.ApprovalTaskID is now a REAL nullable FK to **mj_BizAppsTasks.Task — bizapps-tasks is a declared dependency that installs before this app, so the target always exists; the both-or-neither CHECK with ApprovalTaskRaisedAt is unchanged (D10 retryable task-raise semantics). rebuild-db.sh gains a bizapps-tasks step, applies bizapps-common via `mj migrate --schema **mj_BizAppsCommon`(its old sqlcmd loop mapped ${flyway:defaultSchema} to __mj AND swallowed SQL errors without`-b`, silently skipping common's V migrations — including the Person.DisplayName computed column that tasks' generated views join on), and defaults MJ core to v5.50.0. Baseline re-baked from zero (codegen tail regenerated; ApprovalTaskID's entity metadata now relates to MJ_BizApps_Tasks: Tasks).
- 87079db: Donor-line port onto the realigned baseline (2026-07-28 rulings). Data access moves to the four-surface doctrine: all three custom resolvers are deleted and the UI drives 7 typed Remote Operations (batch preview/build/build-from-view/cancel/regenerate, CreateJournalEntry, GenerateReversal) via RouteOperation. Batch build is ONE provider transaction — netting, summary JE, member locking, and the CFO approval-task raise (ApprovalTaskID stamped in-transaction; soft FK until CodeGen cross-app FKs land) commit or roll back together, with a pre-write assertCanRaise precondition and a never-persist-empty guard. JournalEntryBatch is a real encapsulated entity: transition-graph Validate, approval-coherence ValidateAsync (summary foots vs members at Pending→Approved), cached LoadMembers/LoadSummaryJournalEntry hydration, and a one-transaction Cancel() that returns member JEs to Pending. GLAccount identity (CompanyID/Code/AccountType/CurrencyCode) is locked unconditionally from creation; GLAccountLink gains a per-(record, role, company, window) tie guard and derives company through the account FK; ResolveLinkedAccount takes forCompanyID. Pipeline stage 5 rejects multi-company drafts with typed MULTI_COMPANY_DRAFT. TaxRemittance (remit-to-authority is an ERP concern) and JournalEntryLine.CounterpartyOrganizationID (handled at the orders biz-logic level) are REMOVED from the schema. Donor category-shell UI ported (transfer-pending workspace, shared components, RouteOperation clients). Test scaffolding no longer ships: CoreEntitiesServer excludes src/**tests** from its build (dist previously carried compiled test files) and pure engine-internal specs move to test-harnesses/.
- 22c66cf: New companies start with an EMPTY chart of accounts: the W1 auto-seed on AccountingCompanyProfile
  first-save is retired (auto-seeding collided with the immediate GL-account identity lock, forcing
  ten locked-identity accounts on every company). The starter chart remains available as the explicit,
  idempotent, audited `AccountingCompanyProfileEntityServer.SeedDefaultChartOfAccounts()`. UI line:
  All-journal-entries gains a "New journal entry" verb routed to the JE workspace; batch drill-downs
  no longer double-count by including the batch's own summary JE; company/account pickers dedupe by
  normalized UUID and self-heal stale caches (reactive scope roster, one-shot workspace re-check);
  GL editor shows human save errors instead of raw SQL; COA editor currency is a searchable
  code-or-name combobox; nav-rail hover-peek is off by default, the collapse toggle highlights only
  its own chip, and count badges no longer shift layout (row-edge pill expanded / icon-corner
  count collapsed).
- 6435f26: Author the first Entity Action bindings as metadata: `JournalEntryBatch · AfterUpdate` and
  `JournalEntry · AfterCreate`, in a new `metadata/entity-actions/`. Both ship `Pending` rather than
  `Active` — MJ dispatches only `Active` bindings, so they are inert until an administrator sets a
  recipient and a company scope. Two of the four bindings the adoption plan proposed were dropped:
  they bind `AccountingPeriod`, which this repo removed on 2026-07-06 when the ERP took ownership of
  periods. No transition `ActionFilter` is authored either — MJ #3408 did not seed the reusable
  "field changed to value" filters the plan assumed, and the generated-filter runtime that replaced
  them is not in the installed `actions-base@6.1.0-edge.1`, so `AfterUpdate` would still fire on every
  save. Shape tests cover the rules that are checkable without a database: nothing `Active`, no
  `Before*`/`Validate` invocation (they would run inside the same transaction as the deferrable
  balanced-JE and batch-lock constraint triggers), scope columns set together or not at all, and every
  `Script` param actually compiling.
- 1cdcf7c: Fix (PR #29): a perfectly balanced journal entry could be rejected as unbalanced. Rule 2 in JournalEntryEntityServer.Validate compared accumulated float sums with strict inequality, so a four-line entry whose credits sum to 302.59000000000003 in IEEE-754 failed while the error printed both sides as the same number. Balance is now compared at penny precision (half-penny tolerance against DECIMAL(18,2) storage — no real imbalance can hide inside it); a one-penny imbalance is still rejected.
- b014af6: The JE workspace composes a real `JournalEntryEntity` with its `Lines` collection instead of a hand-maintained `JEDraftState`/`JEDraftLine` mirror, so the screen and the ledger run the same `Validate()`. New shared `JournalEntryLineEntity` carries the per-line rules that need nothing but the line — an account, exactly one side, neither side negative — which were server-only and restated by hand in the editor. `JournalEntryEntityServer.Validate()` loses the three rules it duplicated from the shared subclass (every unbalanced entry was reporting itself twice) and gains the one that is genuinely its own: a blank line reaching a save is named by number rather than failing at a NOT NULL constraint. The double-entry line count now counts lines somebody actually typed in, so an untouched two-row draft can no longer satisfy it.
- 04ae8cf: Refactor (Amith ruling 2026-08-04): every bare `Batch`-prefixed identifier referring to the JournalEntryBatch entity is renamed to carry the full entity name. Columns: `JournalEntry.BatchID → JournalEntryBatchID`, `JournalEntryBatch.BatchNumber → JournalEntryBatchNumber`, `JournalEntryBatch.ExternalBatchRef → ExternalJournalEntryBatchRef`, `JournalEntryType.IsBatchSummary → IsJournalEntryBatchSummary`. Named off them: `spAssignNextBatchNumber → spAssignNextJournalEntryBatchNumber`, triggers `trg_JEBatch_* → trg_JournalEntryBatch_*`, constraints/indexes `FK_JE_Batch → FK_JE_JournalEntryBatch`, `FK_JEBatch_* → FK_JournalEntryBatch_*`, `CK_JournalEntry_BatchedHasBatch → …HasJournalEntryBatch`, `UX_JournalEntryType_BatchSummary → …_JournalEntryBatchSummary` — plus the full generated + hand-written code, harness, metadata, and ERD surface. Deliberately unchanged: the verb-form lifecycle columns `BatchedAt`/`BatchedByUserID`, the `Status` value `'Batched'` (they name the action, not the entity), the `BATCH-…` number format string, and user-facing DisplayNames ("Batch ID", "Batch Number" stay compact). Applied by editing the consolidated baseline in place (pre-prod, house convention) — clean deploys re-create the schema under the new names; existing instances re-apply via drop-schema + migrate.

  Round 2 (Marcelo rulings 2026-08-05): **DisplayNames** now carry the full name too ("Journal Entry Batch ID", "Journal Entry Batch Number", "External Journal Entry Batch Ref", "Is Journal Entry Batch Summary") — updated in the baseline seed and reflected in generated code. **Files/classes align:** `BatchingEngine.ts → JournalEntryBatchEngine.ts`, `BatchOperations.ts → JournalEntryBatchOperations.ts` (+ test file), and every exported bare-`Batch` identifier renamed (`BuildBatchOperation → BuildJournalEntryBatchOperation`, `BatchApprovalGate → JournalEntryBatchApprovalGate`, `BatchTargetSystem → JournalEntryBatchTargetSystem`, all Input/Output/Result/Options types, error classes, `LoadJournalEntryBatchOperations`). The remotable-op WIRE KEYS (`Accounting.BuildBatch` etc.) are deliberately unchanged pending an explicit ruling — they are a cross-app contract (bizapps-orders drives them). Angular FILE renames (`BatchDispatch/`, `batch-workspace.page.*`) deferred to the UI line to avoid rename-vs-delete conflicts with in-flight PRs #43/#44.

  Round 3 (Marcelo rulings 2026-08-05): **remotable-op wire keys renamed** — `Accounting.{Preview,Build,Regenerate,Dispatch}Batch → …JournalEntryBatch`, `Accounting.RecordBatchDecision → …RecordJournalEntryBatchDecision`, `Accounting.GetBatchApprovalState → …GetJournalEntryBatchApprovalState` — safe because bizapps-orders' current tip has ZERO references (verified; heads-up filed as bizapps-orders#37). **Angular files/classes renamed too:** `BatchDispatch/ → JournalEntryBatchDispatch/`, `BatchStatus/ → JournalEntryBatchStatus/`, `batch-workspace.page/client → journal-entry-batch-workspace.*`, `batches-dashboard.page → journal-entry-batches-dashboard.page` (+ the gui dom spec), with all 9 component/client/module classes, wire types, and tree-shake loaders carrying the full prefix. Kept: component selectors and `@RegisterClass` resource keys (metadata-bound), and `batches-category.*` (named for the visible "Batches" nav category, not the entity).

- d098f63: Move journal entry lines onto an MJ 6.1 related-record collection.

  `Lines` is declared as `EntityRelationship.RelatedRecordCollection` metadata, so CodeGen emits a
  typed accessor onto the generated entity class and both tiers have it. That replaces `_lines`,
  `_deletedLines`, and the hand-written save sequence on `JournalEntryEntityServer`.

  Adds `JournalEntryEntity`, a shared client+server subclass carrying the double-entry invariants —
  at least two lines, and debits equal to credits at penny precision — so the browser refuses an
  unbalanced entry before a round trip rather than after one.

  Also fixes two defects that made the baseline uninstallable on a fresh database: the `Application`
  row its generated half references was never created, and `V202608062100` threw when CodeGen metadata
  was absent, which made `scripts/rebuild-db.sh` impossible to complete.

- 06eed73: Promote the pure JE rollup to `NetLines` on accounting-engine-base (browser + server) and emit groups in journal order: per company, every debit, then every credit.
- 19e6ebe: Ask bizapps-tasks what a decision outcome means instead of keeping four copies of the answer.

  The approve/reject knowledge was spelled out in four places here: `JournalEntryBatchDecisionOutcome`
  (an independently-declared union), `VALID_DECISIONS` (a `Set` of the same literals),
  `APPROVED_OUTCOME_CODES` (the approving subset), and an inline
  `=== 'Approved' || === 'ApprovedWithConditions'`. All four typechecked cleanly against a widened
  `TaskDecisionOutcomeCode`, so an outcome added in bizapps-tasks would have been rejected as invalid
  by the operation and classified as not-approved by the gate — with no error anywhere.

  All four now derive from tasks-core's outcome table via `IsTaskDecisionOutcomeCode` and
  `IsApprovalOutcome`. `JournalEntryBatchDecisionOutcome` is kept as an alias so the operation's public
  input type is unchanged. The blind `input.Decision as TaskDecisionOutcomeCode` cast is gone — the
  guard narrows it.

  No behaviour change for the three outcomes that exist today; verified by rebuilding the chain and
  re-running the accounting and orders suites.

- dca6970: Schema realignment (issues #22 + #24, BA-D29/BA-D30): the closed JournalEntry.EntryType CHECK enum is replaced by the extensible JournalEntryType lookup (EntryTypeID FK; accounting seeds only its 8 IsSystem ledger-mechanics rows via metadata, consuming apps seed their own domain types; IsBatchSummary flag replaces the 'BatchSummary' magic string in triggers 50012/50023 and all batch queries; system rows are identity-locked at the entity layer). AccountingCompanyProfile.DefaultPaymentTermsTypeID is DROPPED — accounting never references its dependents, hard or soft (per-company default terms move to orders). The draft contract now carries the type CODE, validated against live reference data (ENTRY_TYPE_UNKNOWN / ENTRY_TYPE_INACTIVE). mj-app.json's mj-bizapps-common range is fixed to the published 5.x line (installer was hard-blocked). Baseline edited in place and re-proven from zero; ERD/ARCHITECTURE refreshed; stale plans/handoff-next-steps.md removed.
- 0458a71: Tax model rework (PR #28): CustomerTaxProfile is DROPPED — it asked "is this CUSTOMER exempt", a customer-shaped concern that now lives in bizapps-orders as CustomerTaxExemption (accounting is the general JE/ERP engine; customer attributes start at the orders layer). CompanyTaxNexus replaces it with the opposite, accounting-shaped question: where OUR legal entity must collect — NexusType (Economic/Physical/Marketplace/Voluntary), RegisteredFrom/RegisteredTo separate from ObligationEndsAt (the duty to collect routinely outlasts the registration activity), FK to \_\_mj.Company. TaxRate.Rate widens DECIMAL(7,4) → DECIMAL(9,6): four decimal places cannot store real US rates (San Mateo 9.375%, California's 0.125% district increments), and orders' OrderCharge.Rate was already DECIMAL(9,6) so orders could record a rate accounting could not hold. CK_TaxRate_Source is dropped so a new rate source (e.g. the Streamlined Sales Tax state files) is data, not a schema migration. Baseline edited in place per the pre-1.0 convention and re-proven from zero.
- 77b79d0: Initial BizApps Accounting build — AR subledger + journal-entry primitives (Blocks 0–6):GL accounts, AccountingCompanyProfile (IsA child of Company), accounting periods, balanced/immutableJEs, dimensions, tax, scheduled/recurring JEs, ChartOfAccountsMapping, and read-model views; batchingengine with the bizapps-tasks CFO approval gate. Clean-deploy hardening: IS-A Entity.ParentID is nowserialized into the migration (GAP-1), numbering-sproc EXECUTE grants added (GAP-2), and codegen scopedto the accounting schema (excludes bizapps-tasks/common). Validated end-to-end on a migrations-onlyclean deploy (full harness green).
- Updated dependencies [7e00cbd]
- Updated dependencies [4ecb890]
- Updated dependencies [7d8d115]
- Updated dependencies [87079db]
- Updated dependencies [84b0629]
- Updated dependencies [808f172]
- Updated dependencies [e91285e]
- Updated dependencies [b014af6]
- Updated dependencies [04ae8cf]
- Updated dependencies [d098f63]
- Updated dependencies [06eed73]
- Updated dependencies [6ab6f78]
- Updated dependencies [dca6970]
- Updated dependencies [0458a71]
- Updated dependencies [77b79d0]
  - @mj-biz-apps/accounting-entities@0.1.1
  - @mj-biz-apps/accounting-engine-base@0.1.1
