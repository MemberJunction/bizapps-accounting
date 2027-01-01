# @mj-biz-apps/accounting-entities

## 7.3.0

## 7.2.0

### Minor Changes

- 2e906eb: Ship five Layer 2 built-in Data Explorer `MJ: User Views` for BizApps Accounting (`GL Accounts — Chart of Accounts Hierarchy`, `Journal Entry Batches — ERP Dispatch Console`, `Journal Entries — Monthly Posting Volume`, `Finance Exceptions — Close Readiness Triage`, and `Tax Jurisdictions — Hierarchy & Nexus Console`) with paired `UI`-role `MJ: Resource Permissions`, updated `metadata/.mj-sync.json` sync ordering, and `docs/BUILT_IN_VIEWS.md`.
- 47ed3ae: Add PostgreSQL stored query variants, fix pg-migrations.yml dependency bootstrap, and add CI query/filter parity guard.
- ecfc1f1: Add consolidated v7.2.x Metadata_Sync migration (SQL Server + PostgreSQL) shipping new Accounting compiled widgets and PostgreSQL QuerySQL stored query variants.

### Patch Changes

- 6118a2d: Add exact `Decimal.js` money/rate/calendar primitives, ASC 606 revenue recognition engine, ASC 842 lease PV and amortization engine, and FX revaluation engine. Harden `checkDraftBalance` and `JournalEntryEntity.Validate()` against IEEE-754 floating-point drift while preserving SQL Server `ROUND_HALF_UP` cent rounding. Default ASC 842 and FX draft builders to seeded `JournalEntryType` codes (`Adjustment`, `PeriodEndAccrual`, `FXRevaluation`), with optional overrides for consumer-seeded codes (BA-D29). Emit `DECIMAL(18,2)`-storable FX drafts for 3-decimal functional currencies (e.g., KWD/BHD/OMR) and guard ASC 606/842 draft builders against `scale > 2`.

## 7.1.0

### Minor Changes

- 64194b1: Ship the v7.1 metadata to hosts: `V202612170300__v7.1.x__Metadata_Sync` marks JournalEntry's `ReversesJournalEntryID` and `ReversedByJournalEntryID` as not hierarchies (the opt-out added to `metadata/` with #563), so hosts that run CodeGen do not add Root/Path/Depth columns to `vwJournalEntries`.
- 8051960: Fix GL Account Link, Journal Entry and Finance Exception saves failing on SQL Server with "Column name or number of supplied values does not match table definition", and Journal Entry records failing to open with "Field LinkedRecordUUID does not exist" (#563). `V202612170200__v7.1.x__RecordUUID_EntityFields` registers the persisted computed `GLAccountLink.RecordUUID`, `JournalEntry.LinkedRecordUUID` and `FinanceException.SourceRecordUUID` columns as read-only entity fields and refreshes their views. It carries the full output of the pinned MJ 6.3.0-edge.4 CodeGen, so this schema's views, procedures, hierarchy functions, entity indexes and unique keys, generated classes, GraphQL types and forms are now in edge.4's shape. Join-name fields such as `Company` are typed `string | null`, and four check-constraint validators are generated. JournalEntry's reversal pointers are opted out of hierarchy generation. On PostgreSQL the base views never return these columns, so the counterpart only adds column comments, and the three fields read `null` there.

## 7.0.0

### Major Changes

- a9d3638: Release BizApps Accounting `v7.0.0` for MemberJunction `6.3` (`>=6.3.0-edge.4 <6.4.0`), `@mj-biz-apps/common-*` `7.x` (`>=7.0.0 <8.0.0`), and `@mj-biz-apps/tasks-*` `7.x` (`>=7.0.0 <8.0.0`). Ships consolidated MJ 6.3 edge migrations (`V202612170000`) and full v7.0.x metadata sync (`V202612170100`) on SQL Server and PostgreSQL.

### Minor Changes

- e00f315: Fix SQL Server `Msg 10609` filtered-index creation failure in `V202612081400__v6.3.x__RecordAccess_Slice7_Accounting` (and its PostgreSQL twin) by filtering on the non-computed `*EntityID` columns instead of persisted computed `*RecordUUID` columns, and remove the duplicate `AccountingCompanyProfile.ParentAccountingCompanyID` hierarchy entry from `.entity-field-hierarchy-configurations.json` (superseded by `.record-access-hierarchy.json`).

### Patch Changes

- 478cfb5: `next` now builds against MJ 6.3: every `@memberjunction/*` range, the overrides and `mj-app.json`'s `mjVersionRange` start at `6.3.0-edge.1`, the newest 6.3 build, as every BizApps Open App now does. Release lines keep their own MJ caps.

## 0.28.1

## 0.28.0

## 0.27.1

## 0.27.0

### Minor Changes

- 959fd73: Move to MemberJunction's 6.2 LTS line: every `@memberjunction/*` range and the core/global overrides are `^6.2.1` (exact `6.2.1` devDependency anchors), and `mjVersionRange` is `>=6.2.1 <7.0.0`. Hosts must run MJ 6.2.1 or later to install this release.

## 0.26.0

### Minor Changes

- b78bf88: The 0.26 Metadata_Sync ships the PostingStartDate.Set authorization and its Finance grant, the Accounting application's navigation, and the JournalEntryBatches.Operate description, so a host that upgrades by migration gets the same metadata as one that ran `mj sync push`. It has a Postgres counterpart. Scheduled jobs stay out of the seed, as in earlier releases.

## 0.25.1

## 0.25.0

### Minor Changes

- 1d11c39: Release seed for 0.25: `V202610231900__v0.25.x__Metadata_Sync.sql` and its PostgreSQL counterpart create the Dispatch Approved Journal Entry Batches action with its four params, and set `EntityIDFieldName` on the three polymorphic record-ID fields (Finance Exceptions, GL Account Links, Journal Entries), for hosts, which install by migration and never read `metadata/`. As in earlier releases, `metadata/scheduled-jobs` is not seeded, so the new hourly dispatch job is not created on hosts.
- 69680e9: Populate `EntityField.EntityIDFieldName` metadata on polymorphic foreign-key record-ID fields so MemberJunction forms, grids, cards, and detail panels resolve target record names and render smart clickable record links.
- a54fd4e: `metadata/entities/.polymorphic-fk-entity-fields.json` gives every `MJ: Entity Fields` entry a `primaryKey` lookup (`@lookup:MJ: Entity Fields.EntityID=@lookup:MJ: Entities.Name=<entity>&Name=<field>`). The entries had none, and `mj sync push` creates a new row for any record without a `primaryKey`, so on a fresh database it tried to insert a second field row with a NULL `EntityID` and the app's whole metadata push rolled back. With the lookup, push updates the field row CodeGen created and sets its `EntityIDFieldName`.

## 0.24.0

### Minor Changes

- ff56bcc: The 0.24 Metadata_Sync ships what metadata/ gained since 0.23, so hosts receive it through migrations: five finance exception types, the Gift Card Liability GL account role, the accounting API scopes and their MJAPI application scopes, eleven authorizations with two Finance grants, the Finance Exceptions Cleared and Journal Entries Held Back By Posting Start Date queries, form categories on 60 entity fields, and updated descriptions and action categories. A PostgreSQL counterpart carries the same records. The seed is idempotent and safe on a host that already ran `mj sync push`. As before, the Active posting scheduled jobs are not included.
- 0ffa7e7: A journal entry batch's approval Task pointer is now set once (#313). Once `ApprovalTaskID` is set, neither it nor `ApprovalTaskRaisedAt` can change or clear, in any status (trigger error 50035), and a filtered unique index stops two batches from carrying the same approval Task. **Upgrade note:** the index fails to build if two batches already share an `ApprovalTaskID`, which only a hand-edited stamp can produce. The migration header has the query that finds them.
- 266cf9c: New nullable column `AccountingCompanyProfile.BooksClosedThroughDate` (DATE): the last day of the latest month finance has closed for the company. A date on or before it is in a closed month. NULL means nothing is closed; existing profiles read NULL. Includes the CodeGen output for the column (entity subclass, GraphQL types, profile form field).
- a577db6: A journal entry batch's cancel reason holds 1,000 characters, up from 500 (`JournalEntryBatch.CancelReason` is `NVARCHAR(1000)`). Migration `V202610201000` widens the column and regenerates the batch's base view and create/update/delete procedures, whose `@CancelReason` parameter was `nvarchar(500)` (#307).
- d51bb87: Three column descriptions now say what the code does (#352): `JournalEntryBatchNumber` gives the global `BATCH-{seq:000000}` format with no company segment; `FinanceException.DedupeKey` says a repeat raise refreshes an Open row's creator fields and summary; `GLAccount.IsSystemSeeded` names `AccountingCompanyProfileEntityServer.SeedDefaultChartOfAccounts()` instead of the removed procedure. A new migration updates the extended properties and, through its CodeGen block, the entity field metadata.
- ea5f9f7: Journal entry dates and the deferred-revenue waterfall:

  - `vwJournalEntries` computes `EffectiveDayOfWeek` and `IsWeekend` the same way whatever the session's `DATEFIRST` (#395). Values on a `DATEFIRST 7` (US English) host are unchanged: 1 is Sunday, 7 is Saturday, and only Saturday and Sunday are the weekend. The PostgreSQL view reads the weekday from the date itself (`ISODOW`), so its values do not depend on the session time zone.
  - `Accounting.CreateJournalEntry` / `CreateJournalEntries` store a draft's `EffectiveDate` as the business day it names (#427). A date-time with an offset is filed on the business day it falls on, not its UTC day; a `YYYY-MM-DD` day or a UTC-midnight string is that day. A date-time with no offset, or a day that does not exist, is refused with `MALFORMED_DRAFT`.
  - The waterfall shows "Partly released" for a month only part of which is recognized, and "Released" only once all of it is (#429).
  - The waterfall keeps counting a reversed entry until its reversal's day arrives, loading the reversal's date when the caller did not pass the reversal in (#430).

- ea5f9f7: Metadata seeds and one filter guard:

  - A `Gift Card Liability` GL account role (sequence 120), the name orders resolves when it books a gift card sale or redemption. Until a company links an account to it, orders books the card to Deferred Revenue and warns (#250).
  - A `SUBSCRIPTION_TERM_LENGTH` finance exception type owned by orders, so a subscription line sold for a length other than its type's term is raised for finance review (#454).
  - The Deferred Revenue role's description now says only what the role means (#441).
  - The two Accounting actions look up their category by the ID this app seeds, not by the name `Accounting`, which MJ core also uses for a category (#406).
  - Seeding the default chart of accounts validates the company ID as a UUID before putting it in a filter (#384).

  All metadata changes reach a host with the next Metadata_Sync (`mj sync push`).

- ea5f9f7: PostgreSQL fixes (#374, #436, #437).

  - `pnpm run mj:migrate` no longer passes `--dir ./migrations`, so with `DB_PLATFORM=postgresql` it runs `migrations-pg/` instead of the T-SQL set. `mj.config.cjs` now sets `migrationsLocation`.
  - Every file in `migrations-pg/` names the schema quoted, `"__mj_BizAppsAccounting"`. Unquoted, PostgreSQL folded it to `__mj_bizappsaccounting`, a schema neither `mj migrate --schema` nor MJ's runtime SQL uses. **Upgrade note:** the three PostgreSQL migrations released in 0.20–0.22 are edited in place. They could not have applied to a database whose schema `mj migrate` or the installer created, because their first statement against an existing table looked in the lowercase schema. A failed run may have left an empty lowercase `__mj_bizappsaccounting` schema behind; nothing reads it.
  - Raising and clearing a finance exception on PostgreSQL quote the schema, table and column names, and a raise matches `DedupeKey` case-insensitively, as SQL Server's collation does, so `KEY-A` and `key-a` return one row. This does not run on PostgreSQL yet: no `migrations-pg/` file creates the Finance Exceptions table (#321).

- da5d2c6: Move the predictive-scoring bench (training pipelines, models, scoring record process and binding) from `metadata/` to `demo-data/`, so the install seed no longer carries untrained models or an `Active` monthly scoring job. The record process is now pushed `Disabled` with its schedule off. Load it with `pnpm run demo:load`.
- a74ce5f: A finance exception type for orders: `PROVIDER_PAYMENT_ORDER_DUPLICATE`, a keyed order that may duplicate one orders created from a card payment that matched no order. Shipped as metadata; it reaches a host with the next Metadata_Sync.
- 5677f94: Two finance exception types for orders' payment-gateway checks: `PROVIDER_REFUND_NOT_BOOKED` (a refund made at the gateway that orders could not book against the payment by itself) and `PROVIDER_CHARGE_MISMATCH` (a difference the charge reconciliation found between the gateway's charges and orders' payments). Shipped as metadata; they reach a host with the next Metadata_Sync.
- f7b9b1c: A migration now stores the generated validator code for eight CHECK constraints on Journal Entry Batches, Finance Exception Types and Finance Exceptions. Before it, a database built from migrations had no stored code for them, so every CodeGen run asked the AI again and wrote new method names and bodies. The rows carry the validators already committed, so generated code is unchanged and reproducible from migrations.

## 0.23.0

### Patch Changes

- b5646b8: Requires MemberJunction 6.1.6, the 6.1 LTS release QA runs. Every `@memberjunction/*` range and both root overrides are `^6.1.6`, and `mj-app.json` declares `>=6.1.6 <7.0.0`.

## 0.22.2

## 0.22.1

## 0.22.0

### Patch Changes

- 37536eb: MemberJunction and other BizApps packages are peer dependencies with caret ranges (`^6.1.5`,
  `^5.50.2` for common, `^1.4.1` for tasks; no `~`, nothing in `dependencies`), so a 6.2 host keeps
  one copy of each instead of installing a second 6.1 tree. MemberJunction
  devDependencies and the root `pnpm.overrides` use the same `^6.1.5` floor. Adds `check-dependency-model` to CI.

## 0.21.2

## 0.21.1

### Patch Changes

- fd193bf: Move MemberJunction to the 6.1 LTS line AIDP Next runs (`~6.1.5`) and `@mj-biz-apps/common-*` to `^5.50.2`, leaving one copy of each package. Regenerated from a database built from migrations: `_mj__Latitude` / `_mj__Longitude` are nullable in the GraphQL schema on Accounting Company Profile, Tax Authority and Tax Jurisdiction (#267).

## 0.21.0

### Minor Changes

- 4b5fdac: A company profile's parent may itself have a parent. `trg_ACP_NoChains` (error 50010) now refuses a cycle instead of any chain, so a Division can sit under a legal entity that sits under a holding company. A profile pointing at itself stays refused by `CK_AccountingCompanyProfile_NoSelfParent`. The `ParentAccountingCompanyID` description is rewritten: a Division, Department or Branch uses the books of the first company up the chain of any other type. Includes the CodeGen output for the description.

## 0.20.0

### Minor Changes

- 77e4756: The 0.20 Metadata_Sync seeds the ERP Posting Not Read Back finance exception type (`ERP_POSTING_NOT_READ_BACK`), which the batch engine raises when the ERP accepts a journal batch it cannot then read back, so hosts have the type the new code raises and not only a developer's own database. The seed is idempotent and safe on a host that already ran `mj sync push`. As in 0.17, the Active posting scheduled jobs and the ML bench output under metadata/ are not included.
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

- d3a99ff: A journal entry batch becomes `Posted` or `Failed` only from `Sent`, at the database as well as in the entity (#221). `trg_JournalEntryBatch_Immutability` (50031) let a raw `UPDATE` record a `Pending` or `Approved` batch as `Posted` or `Failed` without it being sent, or a `Failed` batch as `Posted` without a retry; it now refuses these. With `trg_JournalEntryBatch_SendOnce` (50030), which refuses `→ Sent` from anything but `Approved` or `Failed`, the database enforces the whole of `JournalEntryBatchEntityServer`'s transition graph. No engine path changes: every send already saves `Sent` before recording its outcome.
- b2de2f7: Dimension tags on a locked journal entry line are frozen, and a batch can record that a retry adopted the ERP's posting over a broken approved-content seal (#216).

  - New trigger `trg_JELD_Immutability` (error 50033) refuses insert, update and delete of a `JournalEntryLineDimension` row whose journal entry is `Batched` or `GLPosted`, as `trg_JEL_Immutability` does for the line. The PostgreSQL twin ships as a PG-only migration, since the converter does not convert triggers.
  - New nullable column `JournalEntryBatch.SealMismatchDetectedAt`: when a Failed batch's retry finds its journal already in the ERP although the batch no longer matches its seal, this records when it was recorded Posted, so the batch can be listed and its local tags reviewed. Existing batches read NULL.
  - `SealMismatchDetectedAt` is frozen. `trg_JournalEntryBatch_Immutability` (error 50034) lets it be set only by the update that records a retried batch `Posted` (`Sent` → `Posted` with `SendAttemptCount` above 1), and refuses any later change or clear and any insert that carries it. The trigger now also fires on insert. Its PostgreSQL twin is `trg_JournalEntryBatch_SealMismatchFreeze` in the same PG-only migration.

- a8e560f: New nullable column `AccountingCompanyProfile.PostingStartDate` (DATE): the first `EffectiveDate` a company posts to the ERP. Journal entries dated before it are meant never to enter a posting batch, for example history brought in at cutover that the ERP already holds. NULL means no floor; existing profiles read NULL. Includes the CodeGen output for the column (entity subclass, GraphQL types, profile form field).

## 0.19.0

## 0.18.0

### Minor Changes

- cc21d7c: A save or delete refused by an accounting trigger now reports the trigger's own error (for example 50009, "JournalEntryBatch is locked …") instead of SQL Server error 3915, "Cannot use the ROLLBACK statement within an INSERT-EXEC statement" (#211). The entity layer runs each write inside `INSERT … EXEC`, where the `ROLLBACK TRANSACTION` every trigger ran before its `THROW` is itself an error, so the reason for the refusal never reached the caller. Migration `V202610011000` re-creates all twelve triggers with their current conditions, error numbers and messages, minus the `ROLLBACK`: a trigger runs with `XACT_ABORT` on, so `THROW` alone still rolls the write back. Which writes are refused has not changed.

## 0.17.0

### Minor Changes

- 7210151: The 0.17 Metadata_Sync ships the finance-exception review (#228) to hosts. That's the five exception types, the Finance role and its permissions, the clear authorization, the Ready To Close query, and the three finance-exception remote operations. It also ships the user-search curation on accounting's entities. The Active posting jobs and the ML bench output are not included.
- a36297a: Adds a finance exception list for month-end review (golive #279). New tables `FinanceExceptionType` (the catalog of exception kinds: a stable `Code`, the owning app, `IsActive`, and a JSON `Configuration` of detector thresholds) and `FinanceException` (one row per record a reviewer must look at, unique on type and `DedupeKey`, with `Status` `Open` → `Reviewed` | `Corrected` and a review audit that `CK_FinanceException_Review` keeps consistent with it). Five types are seeded as metadata: `PROGRESS_JUDGMENT_CALL`, `PROGRESS_UNATTESTED`, `WON_DEAL_ORDER_NOT_CONFIRMED`, `PRICE_BELOW_ENGINE_UNAPPROVED` and `OVERLAPPING_SUBSCRIPTION`. Three remote operations: `Accounting.GetFinanceExceptionTypes` returns each type's parsed thresholds; `Accounting.RaiseFinanceExceptions` raises exceptions idempotently (an existing row is returned rather than duplicated, and a repeat raise of an Open row refreshes its creator fields and summary; an inactive type is skipped; an unknown type or entity fails the whole call and writes nothing), joins the caller's transaction, reads under an update lock so a concurrent raise of the same item returns the first one's row, and requires the system user when called through the API, so only server code raises; `Accounting.ClearFinanceException` clears an Open exception with a required note, locking the row so a concurrent clear finds it no longer Open, and requires the new `MJ.BizApps.Accounting.FinanceExceptions.Clear` authorization, held by a new `Finance` role, while refusing the source record's creator and any exception whose creator has no linked login. `FinanceExceptionEntityServer` refuses a status or review change made outside that operation, any change to a cleared exception, and any delete. A saved query, "Finance Exceptions Ready To Close", groups the list by company and month; a month is ready when it has no Open exceptions. Remote operation typed bases are now emitted into `@mj-biz-apps/accounting-entities` (`generated/remote_operations.ts`).

## 0.16.0

### Minor Changes

- 844cb02: Ships the Customer Deposits and Unbilled Receivable GL account roles to hosts. Until now they existed only in `metadata/`, so no install had them. bizapps-orders 5.20 posts to both, and without Customer Deposits it refuses payments on scheduled orders. The seed covers these two roles and nothing else, and it skips a role a host already has.

## 0.15.0

### Minor Changes

- 0587bfa: A `Failed` journal entry batch's content is now frozen, and an `Approved` or `Failed` batch can be cancelled (#183). A `Failed` batch is retried under its original approval, but `trg_JournalEntryBatch_Immutability` did not freeze it, so its `PostingDate` — the journal date the ERP receives — control totals and summary pointer could be edited before the retry, and the dispatch check (self-consistency only) would not notice. The trigger now freezes `Failed` alongside `Approved` / `Sent` / `Posted` / `Archived`, and also `Cancelled`, whose approval pair and cancel audit can no longer be rewritten or deleted. It polices the status door too: `Posted`, `Cancelled` and `Archived` are terminal, no batch returns to `Pending`, only a `Pending` batch is approved, a `Sent` batch is not archived, `Cancelled` is reachable only from `Pending`, `Approved` or `Failed`, and an `Approved`/`Failed` batch becomes `Cancelled` only with its summary pointer cleared in the same update. The cancel audit and ERP check are written only by the update that cancels the batch, and `SentAt` is never cleared once set. So that a batch with genuinely wrong content is not left with only retry or archive, `JournalEntryBatchEntityServer.Cancel(contextUser, { reason, confirmNotAlreadyPostedInERP })` now takes an `Approved` or `Failed` batch — and is the only way to: it marks the batch `Cancelled`, then releases the member entries to the next build and deletes the summary, in one transaction. Past approval, only the company's CFO or the batch's approver may cancel, a reason is required (entity plus `CK_JournalEntryBatch_CancelAudit`) and written to the approval Task, and cancelling a `Failed` batch looks its number up in the ERP first (#207): its entries would otherwise be batched again under a new number that no later lookup can connect to a journal that did post. A matching posting refuses the cancel with no override (retry it instead, which records it `Posted`); nothing found lets it through; a mismatch, a failed lookup or no lookup needs the operator's confirmation, and the operation answers `ConfirmationRequired` / `ConfirmationKind` to ask for it. The check is persisted as `ERPNotPostedConfirmedAt` / `ERPNotPostedConfirmedByUserID` / `ERPNotPostedBasis` (`ERPLookup` or `UserAttested`; `CK_JournalEntryBatch_CancelERPCheck`), and the approval Task comment says whether the lookup or the operator established it. `trg_JournalEntry_Immutability` sanctions the member unlock while the owning batch is `Pending` or `Cancelled`. Approval also writes a new `ApprovedContentHash`, a SHA-256 of the batch header, summary entry and lines and member set, frozen by the trigger; `CheckControlTotalCoherence` compares against it and checks the summary entry carries the batch's date and company, so dispatch refuses a batch that changed since approval. Batches approved before this have no hash and get the other checks. Exposed as the `Accounting.CancelJournalEntryBatch` remote operation (Approved/Failed only; Pending is rejected through Batch approvals) and a Cancel action on Dispatch status, Batch Dispatch and the Batches overview.

## 0.14.0

## 0.13.0

## 0.12.0

### Minor Changes

- a64b1e0: `Predictive_Journal_Entry_Anomaly_Fields` could not apply on a fresh install.

  The migration rebuilds `vwJournalEntries` as a layered view that no longer selects
  `RootReversesJournalEntryID` or `RootReversedByJournalEntryID`, which
  `CodeGen_Scoped_SQL_Objects` kept. Their `EntityField` rows stayed at Sequence 25 and 26, and
  `spUpdateExistingEntityFieldsFromSchema` then moved `ReversedByJournalEntry` onto 25:

      Violation of UNIQUE KEY constraint 'UQ_EntityField_EntityID_Sequence'.
      The duplicate key value is (<Journal Entries entity ID>, 25).

  A database that already had CodeGen run against it never shows this, because CodeGen deletes
  fields the base view no longer carries before it renumbers.

  The migration now does the same: after rebuilding the view it calls
  `spDeleteUnneededEntityFields`, scoped to Journal Entries and skipped when that entity row does
  not exist. A fresh install ends with the same 35 fields as the generated `JournalEntry` class.
  Databases that already applied the migration are unaffected, because `mj migrate` does not
  re-run applied scripts and does not compare checksums. A Flyway or Skyway `validate` against
  such a database will report a checksum change for this version.

## 0.11.0

## 0.10.0

### Minor Changes

- 2919ad0: Add predictive journal entry anomaly outcome columns, layered base views (vwJournalEntriesGenerated and vwJournalEntries), and scoring binding write-back.

## 0.9.0

### Minor Changes

- b1f3c53: `ArchivedJournalEntryBatchStatus` could not apply on a host whose Journal Entry Batches
  entity has more fields than the authoring database did.

  The migration parked every existing field into the 100000 band, inserted its new fields at
  literal sequences 23/24/25/31, then called `spUpdateExistingEntityFieldsFromSchema` **in the
  same batch**. That proc re-derives every field from the physical schema and puts the parked
  ones back — onto the sequences the migration had just taken:

      Violation of UNIQUE KEY constraint 'UQ_EntityField_EntityID_Sequence'.
      The duplicate key value is (87ad37e9-62f9-4f0e-a15b-f64adf009112, 23).

  On AIDP stage sequence 23 is the virtual `Company` field; the authoring database had fewer
  fields on that entity, so 23 was free there and the literals looked fine.

  Both park-shifts are removed and each new field's `Sequence` is computed per host as
  `MAX(Sequence) + 1`, so new fields append above whatever the host already has and nothing
  needs moving out of the way. Each INSERT is its own statement, so successive ones see the
  previous row.

  Worth noting for this repo: bizapps-orders carries a CI gate for exactly this
  (`check-migration-entityfield-sequence.mjs`, "EntityField Sequence must not be a literal
  placeholder"). accounting has no equivalent, which is why this reached a release.

## 0.8.0

### Minor Changes

- 21accf9: A terminal `Archived` status for journal entry batches that must never post to the ERP (golive #214). Until now the only two terminal states were `Posted`, reachable only through a successful ERP send, and `Cancelled`, which releases the member entries back to the candidate pool — so "close this batch, it must never go to Business Central" had no expression. `Archived` is reachable from `Pending`, `Approved` and `Failed` (not from `Sent`, which may still be posting), makes no ERP call, and leaves the member entries locked at `Batched`: they stay invisible to the nightly and monthly builds, and `trg_JournalEntry_Immutability` refuses to unlock them once the owning batch is no longer `Pending`. A required `ArchiveReason` plus `ArchivedAt` / `ArchivedByUserID` are enforced by the entity and by a new `CK_JournalEntryBatch_ArchiveAudit` CHECK, and `trg_JournalEntryBatch_Immutability` now freezes an `Archived` batch alongside `Approved` / `Sent` / `Posted` so its status cannot be edited back to `Pending` by direct SQL. Exposed as `JournalEntryBatchEntityServer.Archive(reason)`, the `Accounting.ArchiveJournalEntryBatch` remote operation, and an Archive action on the Batch Dispatch dashboard.

## 0.7.0

## 0.6.1

### Patch Changes

- 553ee29: License declarations now agree on BUSL-1.1 everywhere.

  The README badge was the last thing in the repo still advertising ISC — `LICENSE`,
  `package.json`, `mj-app.json` and every workspace package already declare BUSL-1.1.
  A green ISC badge at the top of the README is the first thing a reader sees, so it
  outranked all of them in practice. The badge now reads BUSL-1.1 and links to `LICENSE`.

## 0.6.0

### Minor Changes

- 71fc375: `Metadata_Sync` for the ERP release, and the `.mj-sync.json` files that made it possible.

  Release seed coverage flagged 15 metadata primaryKeys in no migration: the `Accounting` action
  category, 2 Actions with their 11 Action Params (`Build Journal Entry Batches`, `Run ERP Sync`), and
  the ERP daily-sync Scheduled Job. So `0.5.0` shipped `AccountingERPEngine` and
  `Accounting.RunERPSync` without the Action rows that expose them.

  They were unshippable for a specific reason: `metadata/action-categories/` and `metadata/actions/` had
  **no `.mj-sync.json`**. MetadataSync only walks directories that declare their entity, so it skipped
  both silently — the push reported success across 8 of 10 directories and never mentioned the other
  two. bizapps-orders and bizapps-common have one in every directory; this repo was missing exactly the
  two holding its Actions.

  Adds both configs, names all ten directories in `directoryOrder` with categories ahead of what
  references them, and adds `V202609020600__v0.1.x__Metadata_Sync.sql` (122 records — 15 created,
  2 updated, 0 errors) generated against a database built from migrations only.

  Minor, not patch: this release carries a migration.

### Patch Changes

- 434df96: Move to MJ `6.1.0-edge.5` and raise the cross-repo floors.

  44 `@memberjunction/*` pins move `^6.1.0-edge.4` → `^6.1.0-edge.5`.

  Floors now match what is published — `@mj-biz-apps/common-*` `^5.34.0` → `>=5.37.0`, and
  `@mj-biz-apps/tasks-*` `^1.2.3` → `>=1.4.1`. Stale floors are not harmless here: bizapps-orders
  declared `accounting-* >=0.1.0` and pnpm resolved the _lowest_ satisfying version as a peer, pulling
  `accounting-server@0.1.0` and 48 MJ packages at edge.2/3/4 into an otherwise-edge.5 tree.

  Verified after a clean install: a single `@memberjunction/core` at edge.5 and build passing.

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

## 0.4.0

### Minor Changes

- 15c31a7: Dependency floors to the actual latest releases: bizapps-common >=5.36.0,
  bizapps-tasks >=1.4.0. Both shipped hours before 0.3.0 was cut and its floors
  were set from a stale audit (5.35.1 / 1.3.0). The 0.3.0 ranges admit them, so
  no installation is broken; this makes the declared floor match the policy —
  lower bound = latest of every app this one relies on.

## 0.3.0

### Minor Changes

- cb7aae2: Raise this release to a minor: it carries schema migrations.

  Two migrations have landed on `next` since `v0.2.0` and both arrived with no changeset of
  their own, so the release was resolving to a patch:

  - `V202608241445__v0.1.x__ApprovalTask_FK.sql` — adds the foreign key
    `FK_JournalEntryBatch_ApprovalTask` on
    `__mj_BizAppsAccounting.JournalEntryBatch.ApprovalTaskID` → `__mj_BizAppsTasks.Task.ID`.
    A new referential constraint: an existing row whose `ApprovalTaskID` does not resolve to a
    Task now fails to insert or update where it used to succeed.
  - `V202608252220__v0.1.x__CodeGen_Scoped_SQL_Objects.sql` — folds the scoped CodeGen emit for
    the accounting schema (hierarchy views/SPs, 16 hierarchy `EntityField` rows).

  A consumer upgrading on a patch would not expect a schema change to run, which is exactly what
  `ci/check-bump-level.sh` asserts on the release. Both packages move together under the
  `fixed` group, so this takes the whole release `0.2.0 -> 0.3.0`.

- 804f67e: Scope CodeGen heal EXECs with authored excludeSchemas plus `@IncludedSchemaNames` for the Accounting schema, instead of photographing sibling Open Apps. Drop maint-script queries that imported Orders.
- e2e867c: Own the Task form's "Journal Entry Batches this task approved" chrome (counterpart to bizapps-tasks#54, which removes it there — Tasks metadata must not name Accounting). The form-chrome record pins `inclusion: More` and `DisplayName: Journal Entry Batches`; `mj sync push` resolves it by natural key on every install.

### Patch Changes

- 6a247d6: Raise the platform floor to MJ 6.1.0-edge.4 and the app dependency floors to the
  versions actually exercised together: bizapps-common >=5.35.1, bizapps-tasks
  > =1.3.0. All @memberjunction/\* dependencies now pin ^6.1.0-edge.4 (caret, never
  > exact — an exact edge pin in a published package forces two MJ copies into a
  > consumer's tree and splits the ClassFactory registry).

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

## 0.1.1

### Patch Changes

- 7e00cbd: The last hand-rolled child collections become related-record collections. `JournalEntryLine.Dimensions` replaces `_dimensions` / `_deletedDimensions` plus their save and delete ordering, and is now available on BOTH tiers rather than server-only. `JournalEntryBatch.Members` replaces `_members`, a lazy cache with its own forceRefresh flag, and is declared `ReadOnly: true` / `OnRemove: 'refuse'` — the code already said "read-only by convention" in a comment, and a convention in a comment is enforced by whoever reads it. The GL accounts editor binds the `GLAccount` entity instead of an `AccountDraft` mirror of eleven columns filled by hand in two places and copied back by a third.
- 4ecb890: Rebuilds the baseline's generated half with CodeGen's AI advanced-generation enabled, so the shipped metadata carries semantic form layouts and sensible view defaults instead of bare structural ones. Every field gains a semantic Category (291/291), driving real grouped forms rather than one flat list; `DefaultInView` goes from 9 fields to 106 and search flags are set across the searchable text fields, so a newly-created User View is useful without hand-configuration; four entities that had no name field gain the right one (Journal Entries → `EntryNumber`, Journal Entry Batches → `JournalEntryBatchNumber`, plus Currency Spot Rates and Tax Rates); `Validate()` bodies are generated from CHECK constraints; and field DisplayNames read better (the mirrored parent `Name` on the accounting company profile is now "Company Name", which also stops it colliding with the currency picker's own "Name" column). Entity descriptions are deliberately left as the hand-authored 23/23 — `EntityDescriptions` stays off, since those were written and reviewed rather than generated. No entity or field IDs change: metadata IDs come from the baseline's own INSERTs, so a from-zero deploy reproduces them exactly, verified name-wise and order-independently at zero differences.

  Adds `V202608062100`, a migration that corrects two things the AI got wrong on `AccountingCompanyProfile` — the IS-A child of `__mj.Company` whose parent columns are mirrored as virtual fields and therefore sequenced last. `Name` and `Description` are both NOT NULL but were grouped into a section rendering fifth, so the create dialog hid two required fields; they now sit in the leading section. And `IsNameField` had been cleared on `Name` with nothing nominated, leaving the entity with no name field at all, so anything resolving its display value fell back to a raw UUID; that is restored. Both are pinned with MJ's `AutoUpdate*` opt-outs so a later enrichment run cannot revert them. The corrections live in a V migration rather than the baseline because the baseline's generated half is replaced wholesale on every regeneration — a V migration runs after it on every deploy and therefore survives. Filed upstream as MemberJunction/MJ#3551.

  Removes the Orders Product Catalog Playwright spec from this app's harness. It drove the Orders app from accounting's test suite because Orders had no harness of its own, which inverts the dependency — Orders depends on accounting, never the reverse.

- 7d8d115: Cross-app FK discipline, final piece (#22 item 1): JournalEntryBatch.ApprovalTaskID is now a REAL nullable FK to **mj_BizAppsTasks.Task — bizapps-tasks is a declared dependency that installs before this app, so the target always exists; the both-or-neither CHECK with ApprovalTaskRaisedAt is unchanged (D10 retryable task-raise semantics). rebuild-db.sh gains a bizapps-tasks step, applies bizapps-common via `mj migrate --schema **mj_BizAppsCommon`(its old sqlcmd loop mapped ${flyway:defaultSchema} to __mj AND swallowed SQL errors without`-b`, silently skipping common's V migrations — including the Person.DisplayName computed column that tasks' generated views join on), and defaults MJ core to v5.50.0. Baseline re-baked from zero (codegen tail regenerated; ApprovalTaskID's entity metadata now relates to MJ_BizApps_Tasks: Tasks).
- 87079db: Donor-line port onto the realigned baseline (2026-07-28 rulings). Data access moves to the four-surface doctrine: all three custom resolvers are deleted and the UI drives 7 typed Remote Operations (batch preview/build/build-from-view/cancel/regenerate, CreateJournalEntry, GenerateReversal) via RouteOperation. Batch build is ONE provider transaction — netting, summary JE, member locking, and the CFO approval-task raise (ApprovalTaskID stamped in-transaction; soft FK until CodeGen cross-app FKs land) commit or roll back together, with a pre-write assertCanRaise precondition and a never-persist-empty guard. JournalEntryBatch is a real encapsulated entity: transition-graph Validate, approval-coherence ValidateAsync (summary foots vs members at Pending→Approved), cached LoadMembers/LoadSummaryJournalEntry hydration, and a one-transaction Cancel() that returns member JEs to Pending. GLAccount identity (CompanyID/Code/AccountType/CurrencyCode) is locked unconditionally from creation; GLAccountLink gains a per-(record, role, company, window) tie guard and derives company through the account FK; ResolveLinkedAccount takes forCompanyID. Pipeline stage 5 rejects multi-company drafts with typed MULTI_COMPANY_DRAFT. TaxRemittance (remit-to-authority is an ERP concern) and JournalEntryLine.CounterpartyOrganizationID (handled at the orders biz-logic level) are REMOVED from the schema. Donor category-shell UI ported (transfer-pending workspace, shared components, RouteOperation clients). Test scaffolding no longer ships: CoreEntitiesServer excludes src/**tests** from its build (dist previously carried compiled test files) and pure engine-internal specs move to test-harnesses/.
- 84b0629: Journal Entry, GL Account, Dimension, Currency, and Tax Jurisdiction related grids use L1 inclusion so working forms stay on lines/children and posted-source hang-ons stay off the rail.
- 808f172: Keep Journal Entry forms on RelatedRolePolicy keep-all-primary (a working form, not a hub). Accounting grids hanging off People/Organizations stay Auto so the ranker can park them in More.
- e91285e: Recapture the codegen baseline from a from-zero database, restoring the guarded `__mj.Application`
  producer and its three `ApplicationRole` grants that the 2026-08-06 recapture silently dropped
  (taken from a lived-in DB where the Application row had survived a drop-schema cycle) — clean
  deploys no longer fail on `FK_ApplicationEntity_Application`. Also: V202608062100 trimmed to the
  form-layout override only (MJ#3651 landed, so the recapture bakes the correct name field); the
  `metadata/schema-info` record removed (three writers fought over one row, causing the recurring
  sync checksum misalignment); and the `Accounting` app is now visible to new users by default
  instead of only the codegen bucket app. Regenerated entity/server/Angular packages included.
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

- 6ab6f78: Migrate the workspace from npm to pnpm, mirroring bizapps-tasks' migration. No published
  package's code, types, metadata or migrations change — build tooling only, hence a patch.

  `packageManager` moves to `pnpm@10.33.0`, `package-lock.json` is replaced by
  `pnpm-lock.yaml`, and CI installs with `pnpm install --frozen-lockfile`. Two workspace
  settings are load-bearing and mirror MJ core: `linkWorkspacePackages: true` and the
  `onlyBuiltDependencies` allowlist. The npm `overrides` block moves to `pnpm.overrides`
  in package.json (matching bizapps-common) — pnpm reads neither npm's top-level field
  nor vice versa, so the pins live in the pnpm location and npm installs are unpinned.
  `mj:migrate` gains `--schema __mj_BizAppsAccounting
--dir ./migrations` — bare `mj migrate` silently applied nothing (same fix as tasks).

  Also declares `@mj-biz-apps/accounting-core-entities-server` in mj-app.json's server
  packages: it carries @RegisterClass classes the host must load; npm hoisting resolved the
  generated manifest import by accident, pnpm does not.

  Honest validation status: `pnpm install` is green where npm ci on next is red (ERESOLVE on
  stale @memberjunction/actions@5.50.0 pins), and 4 of 5 packages build;
  accounting-core-entities-server still fails on the @mj-biz-apps/tasks-core decision-outcomes
  API, which is not yet published or on tasks `next` (pre-existing breakage, tracked
  separately). Verified green as a workspace member against MJ next once that tasks commit is
  present.

- dca6970: Schema realignment (issues #22 + #24, BA-D29/BA-D30): the closed JournalEntry.EntryType CHECK enum is replaced by the extensible JournalEntryType lookup (EntryTypeID FK; accounting seeds only its 8 IsSystem ledger-mechanics rows via metadata, consuming apps seed their own domain types; IsBatchSummary flag replaces the 'BatchSummary' magic string in triggers 50012/50023 and all batch queries; system rows are identity-locked at the entity layer). AccountingCompanyProfile.DefaultPaymentTermsTypeID is DROPPED — accounting never references its dependents, hard or soft (per-company default terms move to orders). The draft contract now carries the type CODE, validated against live reference data (ENTRY_TYPE_UNKNOWN / ENTRY_TYPE_INACTIVE). mj-app.json's mj-bizapps-common range is fixed to the published 5.x line (installer was hard-blocked). Baseline edited in place and re-proven from zero; ERD/ARCHITECTURE refreshed; stale plans/handoff-next-steps.md removed.
- 0458a71: Tax model rework (PR #28): CustomerTaxProfile is DROPPED — it asked "is this CUSTOMER exempt", a customer-shaped concern that now lives in bizapps-orders as CustomerTaxExemption (accounting is the general JE/ERP engine; customer attributes start at the orders layer). CompanyTaxNexus replaces it with the opposite, accounting-shaped question: where OUR legal entity must collect — NexusType (Economic/Physical/Marketplace/Voluntary), RegisteredFrom/RegisteredTo separate from ObligationEndsAt (the duty to collect routinely outlasts the registration activity), FK to \_\_mj.Company. TaxRate.Rate widens DECIMAL(7,4) → DECIMAL(9,6): four decimal places cannot store real US rates (San Mateo 9.375%, California's 0.125% district increments), and orders' OrderCharge.Rate was already DECIMAL(9,6) so orders could record a rate accounting could not hold. CK_TaxRate_Source is dropped so a new rate source (e.g. the Streamlined Sales Tax state files) is data, not a schema migration. Baseline edited in place per the pre-1.0 convention and re-proven from zero.
- 77b79d0: Initial BizApps Accounting build — AR subledger + journal-entry primitives (Blocks 0–6):GL accounts, AccountingCompanyProfile (IsA child of Company), accounting periods, balanced/immutableJEs, dimensions, tax, scheduled/recurring JEs, ChartOfAccountsMapping, and read-model views; batchingengine with the bizapps-tasks CFO approval gate. Clean-deploy hardening: IS-A Entity.ParentID is nowserialized into the migration (GAP-1), numbering-sproc EXECUTE grants added (GAP-2), and codegen scopedto the accounting schema (excludes bizapps-tasks/common). Validated end-to-end on a migrations-onlyclean deploy (full harness green).
