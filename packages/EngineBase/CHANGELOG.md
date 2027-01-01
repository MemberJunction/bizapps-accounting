# @mj-biz-apps/accounting-engine-base

## 7.3.0

### Minor Changes

- e774f01: Add Wave 4A Unified Inbox notifications for BizApps Accounting:

  - Seed `Accounting: Finance Exception Raised` and `Accounting: ERP Sync / Dispatch Failed` notification types in `metadata/notification-types/` (keeping JE Batch approvals delegated exclusively to `bizapps-tasks`).
  - Route Finance Exception Raised notifications (strictly excluding `SourceCreatedByUserID` per `FinanceExceptionClearPolicy`), post-clear `ActionCompletedAt` sync (guarded for Edge 10+ schemas), and ERP Sync / Batch Dispatch failure alerts through `@memberjunction/notifications` (`NotificationEngine`).
  - Register `JournalEntryBatchApprovalDetailPlugin` in `MJGlobal.Instance.ClassFactory` under `'MJ_BizApps_Accounting: Journal Entry Batches'` via a `StampClassName('BaseTaskApprovalDetailPlugin')` anchor and bootstrap it from `@mj-biz-apps/accounting-ng`.

### Patch Changes

- @mj-biz-apps/accounting-entities@7.3.0

## 7.2.0

### Patch Changes

- 6118a2d: Add exact `Decimal.js` money/rate/calendar primitives, ASC 606 revenue recognition engine, ASC 842 lease PV and amortization engine, and FX revaluation engine. Harden `checkDraftBalance` and `JournalEntryEntity.Validate()` against IEEE-754 floating-point drift while preserving SQL Server `ROUND_HALF_UP` cent rounding. Default ASC 842 and FX draft builders to seeded `JournalEntryType` codes (`Adjustment`, `PeriodEndAccrual`, `FXRevaluation`), with optional overrides for consumer-seeded codes (BA-D29). Emit `DECIMAL(18,2)`-storable FX drafts for 3-decimal functional currencies (e.g., KWD/BHD/OMR) and guard ASC 606/842 draft builders against `scale > 2`.
- Updated dependencies [6118a2d]
- Updated dependencies [2e906eb]
- Updated dependencies [47ed3ae]
- Updated dependencies [ecfc1f1]
  - @mj-biz-apps/accounting-entities@7.2.0

## 7.1.0

### Patch Changes

- Updated dependencies [64194b1]
- Updated dependencies [8051960]
  - @mj-biz-apps/accounting-entities@7.1.0

## 7.0.0

### Major Changes

- a9d3638: Release BizApps Accounting `v7.0.0` for MemberJunction `6.3` (`>=6.3.0-edge.4 <6.4.0`), `@mj-biz-apps/common-*` `7.x` (`>=7.0.0 <8.0.0`), and `@mj-biz-apps/tasks-*` `7.x` (`>=7.0.0 <8.0.0`). Ships consolidated MJ 6.3 edge migrations (`V202612170000`) and full v7.0.x metadata sync (`V202612170100`) on SQL Server and PostgreSQL.

### Patch Changes

- 7fb6d30: Perf Wave 3: upgrade `AccountingEngineBase` with remaining bounded reference/config entities (`Accounting Engine Extensions`, `Finance Exception Types`, `Tax Authorities`, `Tax Jurisdictions`, `Tax Rates`, `Company Tax Nexus`), `CacheLocal: true`, O(1) indexed lookup helpers, multi-provider `ProviderToUse`, client-side user-change eviction, `InvalidateCache()`, and `IsConfiguredForUser()`; collapse unbatched `RunView` waterfalls and replace repeated taxonomy `RunView`s with `AccountingEngineBase` reads and single-request `RunViews` batches across Angular dashboards/panels and server entities.
- Updated dependencies [e00f315]
- Updated dependencies [478cfb5]
- Updated dependencies [a9d3638]
  - @mj-biz-apps/accounting-entities@7.0.0

## 0.28.1

### Patch Changes

- 0a22d28: Permission refusals no longer show authorization names or operation names. Building, regenerating, sending and re-dating journal entries, archiving a batch before approval, clearing a finance exception and deciding a manual journal entry each say what the person cannot do and who can (bc-aidp-next-golive#493). Messages that send a person to Finance or an administrator now ask politely ("Please request that Finance…", "Please ask your administrator to…"). `FinanceExceptionClearRuleRefusal` no longer takes the exception's type code.
  - @mj-biz-apps/accounting-entities@0.28.1

## 0.28.0

### Patch Changes

- @mj-biz-apps/accounting-entities@0.28.0

## 0.27.1

### Patch Changes

- @mj-biz-apps/accounting-entities@0.27.1

## 0.27.0

### Patch Changes

- Updated dependencies [959fd73]
  - @mj-biz-apps/accounting-entities@0.27.0

## 0.26.0

### Minor Changes

- 501999c: Add `ResolveFirstLinkedAccount` and `RefreshAfterLinkMiss` to `AccountingEngineBase`: when a link walk finds no GL account for a role, the engine reloads its cache once (throttled to one reload per 30 seconds, shared between concurrent callers) and retries, so GL account links written directly to the database are picked up without restarting the server (bc-aidp-next-golive#438).
- a56dd15: A Periods page for month close, and a Finance gate on the posting start date (golive #447).

  - Only holders of the new `MJ.BizApps.Accounting.PostingStartDate.Set` authorization (granted to the Finance role) can set, move or clear a company's `PostingStartDate` on its Accounting Company Profile, the same way `BooksClosedThroughDate` is gated.
  - The Accounting app gains a Periods nav item: one row per active company with its books-closed and posting start dates. Close month / Reopen month move the books-closed date by whole calendar months, and a month still under way cannot be closed. The posting start date is read-only with an Edit behind a confirmation, and shows how many pending entries it holds back (the batch preview's count). The buttons show only to holders of each authorization.
  - `@mj-biz-apps/accounting-engine-base` exports `UserCanSetBooksClosedThroughDate`, `UserCanSetPostingStartDate` and both authorization names, plus `CloseMonthThrough`, `ReopenMonthThrough` and `CanCloseMonth`.

### Patch Changes

- Updated dependencies [b78bf88]
  - @mj-biz-apps/accounting-entities@0.26.0

## 0.25.1

### Patch Changes

- @mj-biz-apps/accounting-entities@0.25.1

## 0.25.0

### Patch Changes

- Updated dependencies [1d11c39]
- Updated dependencies [69680e9]
- Updated dependencies [a54fd4e]
  - @mj-biz-apps/accounting-entities@0.25.0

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

### Patch Changes

- Updated dependencies [ff56bcc]
- Updated dependencies [0ffa7e7]
- Updated dependencies [266cf9c]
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

## 0.23.0

### Patch Changes

- b5646b8: Requires MemberJunction 6.1.6, the 6.1 LTS release QA runs. Every `@memberjunction/*` range and both root overrides are `^6.1.6`, and `mj-app.json` declares `>=6.1.6 <7.0.0`.
- Updated dependencies [b5646b8]
  - @mj-biz-apps/accounting-entities@0.23.0

## 0.22.2

### Patch Changes

- @mj-biz-apps/accounting-entities@0.22.2

## 0.22.1

### Patch Changes

- 95623ed: The packages' dependencies on each other are caret ranges (`^0.22.0`) instead of exact versions. A host that pins or overrides one package of this app at a later compatible version no longer forces an exact-match copy of its siblings. Changesets keeps the caret and moves its floor on each release.
  - @mj-biz-apps/accounting-entities@0.22.1

## 0.22.0

### Patch Changes

- 37536eb: MemberJunction and other BizApps packages are peer dependencies with caret ranges (`^6.1.5`,
  `^5.50.2` for common, `^1.4.1` for tasks; no `~`, nothing in `dependencies`), so a 6.2 host keeps
  one copy of each instead of installing a second 6.1 tree. MemberJunction
  devDependencies and the root `pnpm.overrides` use the same `^6.1.5` floor. Adds `check-dependency-model` to CI.
- Updated dependencies [37536eb]
  - @mj-biz-apps/accounting-entities@0.22.0

## 0.21.2

### Patch Changes

- @mj-biz-apps/accounting-entities@0.21.2

## 0.21.1

### Patch Changes

- Updated dependencies [fd193bf]
  - @mj-biz-apps/accounting-entities@0.21.1

## 0.21.0

### Patch Changes

- 1af981d: `AccountingEngineBase.LegalEntityFor(companyId)` returns the company whose books a company uses. A Division, Department or Branch walks up `ParentAccountingCompanyID` to the first company of any other type; every other type, and a company with no profile, is its own legal entity. A Division with no parent, a parent with no profile, or a loop throws `AccountingResolutionError` with code `LEGAL_ENTITY_UNRESOLVED`, naming the company. Also exported: the pure `ResolveLegalEntity`, `UsesParentBooks` and `PARENT_BOOKS_ENTITY_TYPES`.

  A company that keeps no books owns no active GL accounts: `GLAccountEntityServer` refuses creating or reactivating an active account on a Division, Department or Branch, and `AccountingCompanyProfileEntityServer` refuses changing a company that owns an active account to one of those types.

- Updated dependencies [4b5fdac]
  - @mj-biz-apps/accounting-entities@0.21.0

## 0.20.0

### Patch Changes

- Updated dependencies [77e4756]
- Updated dependencies [c7a1af4]
- Updated dependencies [d3a99ff]
- Updated dependencies [b2de2f7]
- Updated dependencies [a8e560f]
  - @mj-biz-apps/accounting-entities@0.20.0

## 0.19.0

### Minor Changes

- 6f1515e: The deferred-revenue waterfall adds a "Recognized YTD" KPI (#231): entries recognized between the first day of the company's fiscal year and the business day, inclusive. The fiscal-year start comes from the company's Accounting Company Profile, 1 January when it has none. The rule (`FiscalYearOf`, `IsInFiscalYearToDate`, `AccountingEngineBase.FiscalYearStartFor`) moves to accounting-engine-base, and journal-entry numbering now uses it too, with no change in the fiscal years it assigns.

### Patch Changes

- @mj-biz-apps/accounting-entities@0.19.0

## 0.18.0

### Patch Changes

- Updated dependencies [cc21d7c]
  - @mj-biz-apps/accounting-entities@0.18.0

## 0.17.0

### Patch Changes

- 3af15bb: A batch now posts through one chosen connection, and the ERP verb is told which one (#256).

  - **The chosen connection reaches the ERP.** `CreateERPJournalInput` and `FindERPJournalInput` carry `CompanyIntegrationID`, and every verb call a provider makes (`CreateJournalEntry`, and the Business Central and QuickBooks Online `GetGLEntries` lookups) sends it as a `CompanyIntegrationID` param. It takes effect once MJ's accounting verbs accept that param (MemberJunction/MJ#4867); until then they ignore it and resolve their own connection as before.
  - **One rule chooses the connection for the post and for the pre-flight lookup**, so the two always agree. The candidates are the batch company's active Company Integrations whose Integration matches the batch's target. None: the batch is refused as before. One: it is used. Several: the one whose Configuration JSON has `"postJournalEntries": true` is used when it is the only one marked; otherwise the post is refused and the lookup reports an error, naming the connections and saying how to fix it (mark exactly one, or deactivate the others). Before, a company with two active connections for its target (production plus a sandbox, say) posted through whichever row the database returned first. A Configuration that is not JSON does not mark its connection, and is logged.
  - **One posting connection per company works** (option A in #256): a Company Integration owned by the company, on the shared ERP Credential and carrying that company's ERP company, with no entity maps and no schedule, posts the company's batches and is skipped by the master-data sync.
  - **The nightly master-data sync reads ERP connections only, and skips a connection with nothing to pull.** `SyncMasterData` no longer tries a company's HubSpot, IRS or Asana connection, which reported a false failure every night. An ERP connection with no entity maps for the requested objects, such as a posting-only connection, is reported with `Skipped: true` and `Success: true`, and does not fail the run. A failed entity-map query is now a failure rather than being read as "no maps". `RunERPSyncCompanyResult` gains the optional `Skipped` field, and the `Accounting.RunERPSync` action's message gives a skipped connection's reason.

- Updated dependencies [7210151]
- Updated dependencies [a36297a]
  - @mj-biz-apps/accounting-entities@0.17.0

## 0.16.0

### Patch Changes

- Updated dependencies [844cb02]
  - @mj-biz-apps/accounting-entities@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [0587bfa]
  - @mj-biz-apps/accounting-entities@0.15.0

## 0.14.0

### Patch Changes

- @mj-biz-apps/accounting-entities@0.14.0

## 0.13.0

### Patch Changes

- @mj-biz-apps/accounting-entities@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [a64b1e0]
  - @mj-biz-apps/accounting-entities@0.12.0

## 0.11.0

### Patch Changes

- @mj-biz-apps/accounting-entities@0.11.0

## 0.10.0

### Patch Changes

- Updated dependencies [2919ad0]
  - @mj-biz-apps/accounting-entities@0.10.0

## 0.9.0

### Patch Changes

- Updated dependencies [b1f3c53]
  - @mj-biz-apps/accounting-entities@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [21accf9]
  - @mj-biz-apps/accounting-entities@0.8.0

## 0.7.0

### Patch Changes

- @mj-biz-apps/accounting-entities@0.7.0

## 0.6.1

### Patch Changes

- 553ee29: License declarations now agree on BUSL-1.1 everywhere.

  The README badge was the last thing in the repo still advertising ISC — `LICENSE`,
  `package.json`, `mj-app.json` and every workspace package already declare BUSL-1.1.
  A green ISC badge at the top of the README is the first thing a reader sees, so it
  outranked all of them in practice. The badge now reads BUSL-1.1 and links to `LICENSE`.

- Updated dependencies [553ee29]
  - @mj-biz-apps/accounting-entities@0.6.1

## 0.6.0

### Patch Changes

- Updated dependencies [434df96]
- Updated dependencies [71fc375]
  - @mj-biz-apps/accounting-entities@0.6.0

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

## 0.4.0

### Patch Changes

- Updated dependencies [15c31a7]
  - @mj-biz-apps/accounting-entities@0.4.0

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

## 0.1.1

### Patch Changes

- 7d8d115: Cross-app FK discipline, final piece (#22 item 1): JournalEntryBatch.ApprovalTaskID is now a REAL nullable FK to **mj_BizAppsTasks.Task — bizapps-tasks is a declared dependency that installs before this app, so the target always exists; the both-or-neither CHECK with ApprovalTaskRaisedAt is unchanged (D10 retryable task-raise semantics). rebuild-db.sh gains a bizapps-tasks step, applies bizapps-common via `mj migrate --schema **mj_BizAppsCommon`(its old sqlcmd loop mapped ${flyway:defaultSchema} to __mj AND swallowed SQL errors without`-b`, silently skipping common's V migrations — including the Person.DisplayName computed column that tasks' generated views join on), and defaults MJ core to v5.50.0. Baseline re-baked from zero (codegen tail regenerated; ApprovalTaskID's entity metadata now relates to MJ_BizApps_Tasks: Tasks).
- 87079db: Donor-line port onto the realigned baseline (2026-07-28 rulings). Data access moves to the four-surface doctrine: all three custom resolvers are deleted and the UI drives 7 typed Remote Operations (batch preview/build/build-from-view/cancel/regenerate, CreateJournalEntry, GenerateReversal) via RouteOperation. Batch build is ONE provider transaction — netting, summary JE, member locking, and the CFO approval-task raise (ApprovalTaskID stamped in-transaction; soft FK until CodeGen cross-app FKs land) commit or roll back together, with a pre-write assertCanRaise precondition and a never-persist-empty guard. JournalEntryBatch is a real encapsulated entity: transition-graph Validate, approval-coherence ValidateAsync (summary foots vs members at Pending→Approved), cached LoadMembers/LoadSummaryJournalEntry hydration, and a one-transaction Cancel() that returns member JEs to Pending. GLAccount identity (CompanyID/Code/AccountType/CurrencyCode) is locked unconditionally from creation; GLAccountLink gains a per-(record, role, company, window) tie guard and derives company through the account FK; ResolveLinkedAccount takes forCompanyID. Pipeline stage 5 rejects multi-company drafts with typed MULTI_COMPANY_DRAFT. TaxRemittance (remit-to-authority is an ERP concern) and JournalEntryLine.CounterpartyOrganizationID (handled at the orders biz-logic level) are REMOVED from the schema. Donor category-shell UI ported (transfer-pending workspace, shared components, RouteOperation clients). Test scaffolding no longer ships: CoreEntitiesServer excludes src/**tests** from its build (dist previously carried compiled test files) and pure engine-internal specs move to test-harnesses/.
- 04ae8cf: Refactor (Amith ruling 2026-08-04): every bare `Batch`-prefixed identifier referring to the JournalEntryBatch entity is renamed to carry the full entity name. Columns: `JournalEntry.BatchID → JournalEntryBatchID`, `JournalEntryBatch.BatchNumber → JournalEntryBatchNumber`, `JournalEntryBatch.ExternalBatchRef → ExternalJournalEntryBatchRef`, `JournalEntryType.IsBatchSummary → IsJournalEntryBatchSummary`. Named off them: `spAssignNextBatchNumber → spAssignNextJournalEntryBatchNumber`, triggers `trg_JEBatch_* → trg_JournalEntryBatch_*`, constraints/indexes `FK_JE_Batch → FK_JE_JournalEntryBatch`, `FK_JEBatch_* → FK_JournalEntryBatch_*`, `CK_JournalEntry_BatchedHasBatch → …HasJournalEntryBatch`, `UX_JournalEntryType_BatchSummary → …_JournalEntryBatchSummary` — plus the full generated + hand-written code, harness, metadata, and ERD surface. Deliberately unchanged: the verb-form lifecycle columns `BatchedAt`/`BatchedByUserID`, the `Status` value `'Batched'` (they name the action, not the entity), the `BATCH-…` number format string, and user-facing DisplayNames ("Batch ID", "Batch Number" stay compact). Applied by editing the consolidated baseline in place (pre-prod, house convention) — clean deploys re-create the schema under the new names; existing instances re-apply via drop-schema + migrate.

  Round 2 (Marcelo rulings 2026-08-05): **DisplayNames** now carry the full name too ("Journal Entry Batch ID", "Journal Entry Batch Number", "External Journal Entry Batch Ref", "Is Journal Entry Batch Summary") — updated in the baseline seed and reflected in generated code. **Files/classes align:** `BatchingEngine.ts → JournalEntryBatchEngine.ts`, `BatchOperations.ts → JournalEntryBatchOperations.ts` (+ test file), and every exported bare-`Batch` identifier renamed (`BuildBatchOperation → BuildJournalEntryBatchOperation`, `BatchApprovalGate → JournalEntryBatchApprovalGate`, `BatchTargetSystem → JournalEntryBatchTargetSystem`, all Input/Output/Result/Options types, error classes, `LoadJournalEntryBatchOperations`). The remotable-op WIRE KEYS (`Accounting.BuildBatch` etc.) are deliberately unchanged pending an explicit ruling — they are a cross-app contract (bizapps-orders drives them). Angular FILE renames (`BatchDispatch/`, `batch-workspace.page.*`) deferred to the UI line to avoid rename-vs-delete conflicts with in-flight PRs #43/#44.

  Round 3 (Marcelo rulings 2026-08-05): **remotable-op wire keys renamed** — `Accounting.{Preview,Build,Regenerate,Dispatch}Batch → …JournalEntryBatch`, `Accounting.RecordBatchDecision → …RecordJournalEntryBatchDecision`, `Accounting.GetBatchApprovalState → …GetJournalEntryBatchApprovalState` — safe because bizapps-orders' current tip has ZERO references (verified; heads-up filed as bizapps-orders#37). **Angular files/classes renamed too:** `BatchDispatch/ → JournalEntryBatchDispatch/`, `BatchStatus/ → JournalEntryBatchStatus/`, `batch-workspace.page/client → journal-entry-batch-workspace.*`, `batches-dashboard.page → journal-entry-batches-dashboard.page` (+ the gui dom spec), with all 9 component/client/module classes, wire types, and tree-shake loaders carrying the full prefix. Kept: component selectors and `@RegisterClass` resource keys (metadata-bound), and `batches-category.*` (named for the visible "Batches" nav category, not the entity).

- 06eed73: Promote the pure JE rollup to `NetLines` on accounting-engine-base (browser + server) and emit groups in journal order: per company, every debit, then every credit.
- dca6970: Schema realignment (issues #22 + #24, BA-D29/BA-D30): the closed JournalEntry.EntryType CHECK enum is replaced by the extensible JournalEntryType lookup (EntryTypeID FK; accounting seeds only its 8 IsSystem ledger-mechanics rows via metadata, consuming apps seed their own domain types; IsBatchSummary flag replaces the 'BatchSummary' magic string in triggers 50012/50023 and all batch queries; system rows are identity-locked at the entity layer). AccountingCompanyProfile.DefaultPaymentTermsTypeID is DROPPED — accounting never references its dependents, hard or soft (per-company default terms move to orders). The draft contract now carries the type CODE, validated against live reference data (ENTRY_TYPE_UNKNOWN / ENTRY_TYPE_INACTIVE). mj-app.json's mj-bizapps-common range is fixed to the published 5.x line (installer was hard-blocked). Baseline edited in place and re-proven from zero; ERD/ARCHITECTURE refreshed; stale plans/handoff-next-steps.md removed.
- 0458a71: Tax model rework (PR #28): CustomerTaxProfile is DROPPED — it asked "is this CUSTOMER exempt", a customer-shaped concern that now lives in bizapps-orders as CustomerTaxExemption (accounting is the general JE/ERP engine; customer attributes start at the orders layer). CompanyTaxNexus replaces it with the opposite, accounting-shaped question: where OUR legal entity must collect — NexusType (Economic/Physical/Marketplace/Voluntary), RegisteredFrom/RegisteredTo separate from ObligationEndsAt (the duty to collect routinely outlasts the registration activity), FK to \_\_mj.Company. TaxRate.Rate widens DECIMAL(7,4) → DECIMAL(9,6): four decimal places cannot store real US rates (San Mateo 9.375%, California's 0.125% district increments), and orders' OrderCharge.Rate was already DECIMAL(9,6) so orders could record a rate accounting could not hold. CK_TaxRate_Source is dropped so a new rate source (e.g. the Streamlined Sales Tax state files) is data, not a schema migration. Baseline edited in place per the pre-1.0 convention and re-proven from zero.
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
- Updated dependencies [6ab6f78]
- Updated dependencies [dca6970]
- Updated dependencies [0458a71]
- Updated dependencies [77b79d0]
  - @mj-biz-apps/accounting-entities@0.1.1
