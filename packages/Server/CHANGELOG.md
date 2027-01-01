# @mj-biz-apps/accounting-server

## 7.3.0

### Patch Changes

- Updated dependencies [e774f01]
  - @mj-biz-apps/accounting-core-entities-server@7.3.0
  - @mj-biz-apps/accounting-actions@7.3.0
  - @mj-biz-apps/accounting-entities@7.3.0

## 7.2.0

### Patch Changes

- Updated dependencies [6118a2d]
- Updated dependencies [2e906eb]
- Updated dependencies [2512371]
- Updated dependencies [47ed3ae]
- Updated dependencies [ecfc1f1]
  - @mj-biz-apps/accounting-entities@7.2.0
  - @mj-biz-apps/accounting-core-entities-server@7.2.0
  - @mj-biz-apps/accounting-actions@7.2.0

## 7.1.0

### Minor Changes

- 8051960: Fix GL Account Link, Journal Entry and Finance Exception saves failing on SQL Server with "Column name or number of supplied values does not match table definition", and Journal Entry records failing to open with "Field LinkedRecordUUID does not exist" (#563). `V202612170200__v7.1.x__RecordUUID_EntityFields` registers the persisted computed `GLAccountLink.RecordUUID`, `JournalEntry.LinkedRecordUUID` and `FinanceException.SourceRecordUUID` columns as read-only entity fields and refreshes their views. It carries the full output of the pinned MJ 6.3.0-edge.4 CodeGen, so this schema's views, procedures, hierarchy functions, entity indexes and unique keys, generated classes, GraphQL types and forms are now in edge.4's shape. Join-name fields such as `Company` are typed `string | null`, and four check-constraint validators are generated. JournalEntry's reversal pointers are opted out of hierarchy generation. On PostgreSQL the base views never return these columns, so the counterpart only adds column comments, and the three fields read `null` there.

### Patch Changes

- Updated dependencies [64194b1]
- Updated dependencies [8051960]
  - @mj-biz-apps/accounting-entities@7.1.0
  - @mj-biz-apps/accounting-actions@7.1.0
  - @mj-biz-apps/accounting-core-entities-server@7.1.0

## 7.0.0

### Major Changes

- a9d3638: Release BizApps Accounting `v7.0.0` for MemberJunction `6.3` (`>=6.3.0-edge.4 <6.4.0`), `@mj-biz-apps/common-*` `7.x` (`>=7.0.0 <8.0.0`), and `@mj-biz-apps/tasks-*` `7.x` (`>=7.0.0 <8.0.0`). Ships consolidated MJ 6.3 edge migrations (`V202612170000`) and full v7.0.x metadata sync (`V202612170100`) on SQL Server and PostgreSQL.

### Minor Changes

- 8e8743c: Add the `Accounting & Subledger` Chief of Staff skill under `metadata/chief-of-staff-skills/`, granted to `@lookup:MJ: AI Agents.Name=Chief of Staff`, along with metadata integrity and two-user RLS isolation tests.
- dffe40d: Distill MJ 6.3 edge-only migration (`V202612081400__v6.3.x__RecordAccess_Slice7_Accounting`) into a single consolidated migration pair (`V202612170000__v7.0.x__MJ_6_3_Consolidated_Edge.sql` / `.pg.sql`) stamped +1 week after the latest `lts/6.2` migration (`V202612092330__v1.1.x__Metadata_Sync.sql`), port the band-aware timestamp watermark to `changes.yml`, and add the hardened `prepare-metadata-sync.yml` workflow.

### Patch Changes

- Updated dependencies [7fb6d30]
- Updated dependencies [e00f315]
- Updated dependencies [478cfb5]
- Updated dependencies [a9d3638]
- Updated dependencies [ba85479]
- Updated dependencies [d38da1b]
  - @mj-biz-apps/accounting-core-entities-server@7.0.0
  - @mj-biz-apps/accounting-entities@7.0.0
  - @mj-biz-apps/accounting-actions@7.0.0

## 0.28.1

### Patch Changes

- Updated dependencies [5b5a825]
- Updated dependencies [4e693af]
- Updated dependencies [0a22d28]
  - @mj-biz-apps/accounting-core-entities-server@0.28.1
  - @mj-biz-apps/accounting-actions@0.28.1
  - @mj-biz-apps/accounting-entities@0.28.1

## 0.28.0

### Patch Changes

- Updated dependencies [83d6f43]
  - @mj-biz-apps/accounting-core-entities-server@0.28.0
  - @mj-biz-apps/accounting-actions@0.28.0
  - @mj-biz-apps/accounting-entities@0.28.0

## 0.27.1

### Patch Changes

- @mj-biz-apps/accounting-actions@0.27.1
- @mj-biz-apps/accounting-core-entities-server@0.27.1
- @mj-biz-apps/accounting-entities@0.27.1

## 0.27.0

### Patch Changes

- Updated dependencies [959fd73]
  - @mj-biz-apps/accounting-entities@0.27.0
  - @mj-biz-apps/accounting-core-entities-server@0.27.0
  - @mj-biz-apps/accounting-actions@0.27.0

## 0.26.0

### Minor Changes

- 167a3dc: New remote operation `Accounting.RedatePendingJournalEntries` (bc-aidp-next-golive#448) moves Pending, unbatched journal entries to a corrected day in place, all or nothing, named by their source record (LinkedEntity + LinkedRecordIDs) or by ID. It needs the batch-operator Authorization (the Finance role) and refuses a batched or posted entry, a reversed entry, a day on or before the books-closed-through date or before the posting start date, and a move across fiscal years. `JournalEntryEntityServer.SaveRedatedEffectiveDate` is the one save that may change a saved entry's date, and `EffectiveDateChangeAllowed` tells a date-immutability rule to let it through.

  The batch preview now reports entries dated after the posting date: `AfterPostingDateCount`, and the oldest 50 in `AfterPostingDateEntries` with the reason each is held back. The Build Batch dialog and the batch workspace show them next to the posting start date notice.

### Patch Changes

- Updated dependencies [b78bf88]
- Updated dependencies [a56dd15]
- Updated dependencies [167a3dc]
- Updated dependencies [ccee5c0]
- Updated dependencies [81b934e]
  - @mj-biz-apps/accounting-entities@0.26.0
  - @mj-biz-apps/accounting-core-entities-server@0.26.0
  - @mj-biz-apps/accounting-actions@0.26.0

## 0.25.1

### Patch Changes

- Updated dependencies [a2783f1]
  - @mj-biz-apps/accounting-core-entities-server@0.25.1
  - @mj-biz-apps/accounting-actions@0.25.1
  - @mj-biz-apps/accounting-entities@0.25.1

## 0.25.0

### Patch Changes

- Updated dependencies [1d11c39]
- Updated dependencies [b3592ca]
- Updated dependencies [69680e9]
- Updated dependencies [a54fd4e]
  - @mj-biz-apps/accounting-entities@0.25.0
  - @mj-biz-apps/accounting-actions@0.25.0
  - @mj-biz-apps/accounting-core-entities-server@0.25.0

## 0.24.0

### Minor Changes

- 266cf9c: New nullable column `AccountingCompanyProfile.BooksClosedThroughDate` (DATE): the last day of the latest month finance has closed for the company. A date on or before it is in a closed month. NULL means nothing is closed; existing profiles read NULL. Includes the CodeGen output for the column (entity subclass, GraphQL types, profile form field).
- a577db6: A journal entry batch's cancel reason holds 1,000 characters, up from 500 (`JournalEntryBatch.CancelReason` is `NVARCHAR(1000)`). Migration `V202610201000` widens the column and regenerates the batch's base view and create/update/delete procedures, whose `@CancelReason` parameter was `nvarchar(500)` (#307).
- d51bb87: Three column descriptions now say what the code does (#352): `JournalEntryBatchNumber` gives the global `BATCH-{seq:000000}` format with no company segment; `FinanceException.DedupeKey` says a repeat raise refreshes an Open row's creator fields and summary; `GLAccount.IsSystemSeeded` names `AccountingCompanyProfileEntityServer.SeedDefaultChartOfAccounts()` instead of the removed procedure. A new migration updates the extended properties and, through its CodeGen block, the entity field metadata.

### Patch Changes

- Updated dependencies [96b1a48]
- Updated dependencies [ff56bcc]
- Updated dependencies [201d11f]
- Updated dependencies [5ee4741]
- Updated dependencies [0ffa7e7]
- Updated dependencies [7b88d06]
- Updated dependencies [ea5f9f7]
- Updated dependencies [803a7ab]
- Updated dependencies [6d866b6]
- Updated dependencies [266cf9c]
- Updated dependencies [74e2ad9]
- Updated dependencies [a577db6]
- Updated dependencies [47d5474]
- Updated dependencies [ea5f9f7]
- Updated dependencies [d51bb87]
- Updated dependencies [140106d]
- Updated dependencies [fa4f5fa]
- Updated dependencies [ecdc1e0]
- Updated dependencies [003d4e6]
- Updated dependencies [ea5f9f7]
- Updated dependencies [4c0476c]
- Updated dependencies [aff9c70]
- Updated dependencies [ea5f9f7]
- Updated dependencies [a7c8e83]
- Updated dependencies [074060f]
- Updated dependencies [ea5f9f7]
- Updated dependencies [da5d2c6]
- Updated dependencies [a74ce5f]
- Updated dependencies [5677f94]
- Updated dependencies [f7b9b1c]
  - @mj-biz-apps/accounting-core-entities-server@0.24.0
  - @mj-biz-apps/accounting-entities@0.24.0
  - @mj-biz-apps/accounting-actions@0.24.0

## 0.23.0

### Patch Changes

- b5646b8: Requires MemberJunction 6.1.6, the 6.1 LTS release QA runs. Every `@memberjunction/*` range and both root overrides are `^6.1.6`, and `mj-app.json` declares `>=6.1.6 <7.0.0`.
- Updated dependencies [12a7026]
- Updated dependencies [b5646b8]
  - @mj-biz-apps/accounting-core-entities-server@0.23.0
  - @mj-biz-apps/accounting-entities@0.23.0
  - @mj-biz-apps/accounting-actions@0.23.0

## 0.22.2

### Patch Changes

- Updated dependencies [de62630]
  - @mj-biz-apps/accounting-core-entities-server@0.22.2
  - @mj-biz-apps/accounting-actions@0.22.2
  - @mj-biz-apps/accounting-entities@0.22.2

## 0.22.1

### Patch Changes

- 95623ed: The packages' dependencies on each other are caret ranges (`^0.22.0`) instead of exact versions. A host that pins or overrides one package of this app at a later compatible version no longer forces an exact-match copy of its siblings. Changesets keeps the caret and moves its floor on each release.
- Updated dependencies [95623ed]
  - @mj-biz-apps/accounting-actions@0.22.1
  - @mj-biz-apps/accounting-core-entities-server@0.22.1
  - @mj-biz-apps/accounting-entities@0.22.1

## 0.22.0

### Patch Changes

- 37536eb: MemberJunction and other BizApps packages are peer dependencies with caret ranges (`^6.1.5`,
  `^5.50.2` for common, `^1.4.1` for tasks; no `~`, nothing in `dependencies`), so a 6.2 host keeps
  one copy of each instead of installing a second 6.1 tree. MemberJunction
  devDependencies and the root `pnpm.overrides` use the same `^6.1.5` floor. Adds `check-dependency-model` to CI.
- Updated dependencies [3974848]
- Updated dependencies [3888284]
- Updated dependencies [37536eb]
  - @mj-biz-apps/accounting-core-entities-server@0.22.0
  - @mj-biz-apps/accounting-actions@0.22.0
  - @mj-biz-apps/accounting-entities@0.22.0

## 0.21.2

### Patch Changes

- @mj-biz-apps/accounting-actions@0.21.2
- @mj-biz-apps/accounting-core-entities-server@0.21.2
- @mj-biz-apps/accounting-entities@0.21.2

## 0.21.1

### Patch Changes

- Updated dependencies [3c91c38]
- Updated dependencies [5b5db24]
- Updated dependencies [96e5830]
- Updated dependencies [56f60bd]
- Updated dependencies [fd193bf]
  - @mj-biz-apps/accounting-core-entities-server@0.21.1
  - @mj-biz-apps/accounting-actions@0.21.1
  - @mj-biz-apps/accounting-entities@0.21.1

## 0.21.0

### Minor Changes

- 4b5fdac: A company profile's parent may itself have a parent. `trg_ACP_NoChains` (error 50010) now refuses a cycle instead of any chain, so a Division can sit under a legal entity that sits under a holding company. A profile pointing at itself stays refused by `CK_AccountingCompanyProfile_NoSelfParent`. The `ParentAccountingCompanyID` description is rewritten: a Division, Department or Branch uses the books of the first company up the chain of any other type. Includes the CodeGen output for the description.

### Patch Changes

- Updated dependencies [4b5fdac]
- Updated dependencies [1af981d]
- Updated dependencies [6a30d91]
  - @mj-biz-apps/accounting-entities@0.21.0
  - @mj-biz-apps/accounting-core-entities-server@0.21.0
  - @mj-biz-apps/accounting-actions@0.21.0

## 0.20.0

### Minor Changes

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

- b2de2f7: Dimension tags on a locked journal entry line are frozen, and a batch can record that a retry adopted the ERP's posting over a broken approved-content seal (#216).

  - New trigger `trg_JELD_Immutability` (error 50033) refuses insert, update and delete of a `JournalEntryLineDimension` row whose journal entry is `Batched` or `GLPosted`, as `trg_JEL_Immutability` does for the line. The PostgreSQL twin ships as a PG-only migration, since the converter does not convert triggers.
  - New nullable column `JournalEntryBatch.SealMismatchDetectedAt`: when a Failed batch's retry finds its journal already in the ERP although the batch no longer matches its seal, this records when it was recorded Posted, so the batch can be listed and its local tags reviewed. Existing batches read NULL.
  - `SealMismatchDetectedAt` is frozen. `trg_JournalEntryBatch_Immutability` (error 50034) lets it be set only by the update that records a retried batch `Posted` (`Sent` → `Posted` with `SendAttemptCount` above 1), and refuses any later change or clear and any insert that carries it. The trigger now also fires on insert. Its PostgreSQL twin is `trg_JournalEntryBatch_SealMismatchFreeze` in the same PG-only migration.

- a8e560f: New nullable column `AccountingCompanyProfile.PostingStartDate` (DATE): the first `EffectiveDate` a company posts to the ERP. Journal entries dated before it are meant never to enter a posting batch, for example history brought in at cutover that the ERP already holds. NULL means no floor; existing profiles read NULL. Includes the CodeGen output for the column (entity subclass, GraphQL types, profile form field).

### Patch Changes

- Updated dependencies [5ce8759]
- Updated dependencies [525d657]
- Updated dependencies [77e4756]
- Updated dependencies [416d250]
- Updated dependencies [c7a1af4]
- Updated dependencies [d3a99ff]
- Updated dependencies [3c5be1e]
- Updated dependencies [346dc14]
- Updated dependencies [01888bc]
- Updated dependencies [6931f2c]
- Updated dependencies [b2de2f7]
- Updated dependencies [c0c06e0]
- Updated dependencies [a8e560f]
- Updated dependencies [37ff531]
- Updated dependencies [d8629a1]
  - @mj-biz-apps/accounting-core-entities-server@0.20.0
  - @mj-biz-apps/accounting-actions@0.20.0
  - @mj-biz-apps/accounting-entities@0.20.0

## 0.19.0

### Patch Changes

- Updated dependencies [571a7a1]
- Updated dependencies [dd98450]
- Updated dependencies [f9e5be1]
- Updated dependencies [6f1515e]
  - @mj-biz-apps/accounting-core-entities-server@0.19.0
  - @mj-biz-apps/accounting-actions@0.19.0
  - @mj-biz-apps/accounting-entities@0.19.0

## 0.18.0

### Patch Changes

- Updated dependencies [905d1c0]
- Updated dependencies [a08677e]
- Updated dependencies [cc21d7c]
  - @mj-biz-apps/accounting-core-entities-server@0.18.0
  - @mj-biz-apps/accounting-entities@0.18.0
  - @mj-biz-apps/accounting-actions@0.18.0

## 0.17.0

### Minor Changes

- a36297a: Adds a finance exception list for month-end review (golive #279). New tables `FinanceExceptionType` (the catalog of exception kinds: a stable `Code`, the owning app, `IsActive`, and a JSON `Configuration` of detector thresholds) and `FinanceException` (one row per record a reviewer must look at, unique on type and `DedupeKey`, with `Status` `Open` → `Reviewed` | `Corrected` and a review audit that `CK_FinanceException_Review` keeps consistent with it). Five types are seeded as metadata: `PROGRESS_JUDGMENT_CALL`, `PROGRESS_UNATTESTED`, `WON_DEAL_ORDER_NOT_CONFIRMED`, `PRICE_BELOW_ENGINE_UNAPPROVED` and `OVERLAPPING_SUBSCRIPTION`. Three remote operations: `Accounting.GetFinanceExceptionTypes` returns each type's parsed thresholds; `Accounting.RaiseFinanceExceptions` raises exceptions idempotently (an existing row is returned rather than duplicated, and a repeat raise of an Open row refreshes its creator fields and summary; an inactive type is skipped; an unknown type or entity fails the whole call and writes nothing), joins the caller's transaction, reads under an update lock so a concurrent raise of the same item returns the first one's row, and requires the system user when called through the API, so only server code raises; `Accounting.ClearFinanceException` clears an Open exception with a required note, locking the row so a concurrent clear finds it no longer Open, and requires the new `MJ.BizApps.Accounting.FinanceExceptions.Clear` authorization, held by a new `Finance` role, while refusing the source record's creator and any exception whose creator has no linked login. `FinanceExceptionEntityServer` refuses a status or review change made outside that operation, any change to a cleared exception, and any delete. A saved query, "Finance Exceptions Ready To Close", groups the list by company and month; a month is ready when it has no Open exceptions. Remote operation typed bases are now emitted into `@mj-biz-apps/accounting-entities` (`generated/remote_operations.ts`).

### Patch Changes

- be40504: Accounting Company Profiles, Tax Authorities and Tax Jurisdictions open and save again on hosts where a record has no geocode (MemberJunction/bc-aidp-next-golive#295). Their GraphQL output types declared `_mj__Latitude` / `_mj__Longitude` non-null, but on a host those view columns come from a LEFT JOIN to the geocode cache and are NULL for any record that isn't geocoded, which is every Company Profile on AIDP. GraphQL answered with "Cannot return null for non-nullable field", so every single-record load failed, and every save committed and then reported failure, because the mutation returns the record through the same type. The six fields are now `@Field(() => Float, {nullable: true})` / `?: number`. Input types are unchanged.

  The root cause is MemberJunction's GraphQL generator. On 6.1.x, including the 6.1.0-edge.7 CodeGen this repo pins, `isNonNullableServerField` returns `IsUnrestrictableField` and ignores `AllowsNull`, so an unrestrictable `__mj_` field comes out non-null even when it allows NULL. MJ `next` fixed it in #4635 (`!AllowsNull && IsUnrestrictableField`); `lts/6.1` does not have the fix yet. The generated file was edited by hand to match the fixed generator's output exactly. Until the fix reaches the CodeGen this repo runs, a regeneration puts the non-null declarations back, and a new test in the server package fails if it does: it checks every entity output field declared non-null against the generated entity class's nullability.

- Updated dependencies [7210151]
- Updated dependencies [c46af6c]
- Updated dependencies [12b1513]
- Updated dependencies [3af15bb]
- Updated dependencies [a36297a]
- Updated dependencies [39ca6d0]
- Updated dependencies [972696b]
  - @mj-biz-apps/accounting-entities@0.17.0
  - @mj-biz-apps/accounting-core-entities-server@0.17.0
  - @mj-biz-apps/accounting-actions@0.17.0

## 0.16.0

### Patch Changes

- abc01e3: New read-only remote operation `Accounting.GetJournalEntryStates { JournalEntryIDs }` (#193). For each id it returns `Found`, `Status`, `EffectiveDate` (a `YYYY-MM-DD` calendar day), `JournalEntryBatchID` and the owning batch's `JournalEntryBatchStatus` (null when unbatched), in request order, from two reads: the entries, then their batches. An unknown id is reported `Found: false`. Every id is validated as a UUID before it reaches a filter, and one malformed id refuses the whole call; at most 500 ids per call.
- Updated dependencies [23a2473]
- Updated dependencies [61da309]
- Updated dependencies [12629ee]
- Updated dependencies [844cb02]
- Updated dependencies [abc01e3]
- Updated dependencies [c595e57]
  - @mj-biz-apps/accounting-core-entities-server@0.16.0
  - @mj-biz-apps/accounting-entities@0.16.0
  - @mj-biz-apps/accounting-actions@0.16.0

## 0.15.0

### Minor Changes

- 0587bfa: A `Failed` journal entry batch's content is now frozen, and an `Approved` or `Failed` batch can be cancelled (#183). A `Failed` batch is retried under its original approval, but `trg_JournalEntryBatch_Immutability` did not freeze it, so its `PostingDate` — the journal date the ERP receives — control totals and summary pointer could be edited before the retry, and the dispatch check (self-consistency only) would not notice. The trigger now freezes `Failed` alongside `Approved` / `Sent` / `Posted` / `Archived`, and also `Cancelled`, whose approval pair and cancel audit can no longer be rewritten or deleted. It polices the status door too: `Posted`, `Cancelled` and `Archived` are terminal, no batch returns to `Pending`, only a `Pending` batch is approved, a `Sent` batch is not archived, `Cancelled` is reachable only from `Pending`, `Approved` or `Failed`, and an `Approved`/`Failed` batch becomes `Cancelled` only with its summary pointer cleared in the same update. The cancel audit and ERP check are written only by the update that cancels the batch, and `SentAt` is never cleared once set. So that a batch with genuinely wrong content is not left with only retry or archive, `JournalEntryBatchEntityServer.Cancel(contextUser, { reason, confirmNotAlreadyPostedInERP })` now takes an `Approved` or `Failed` batch — and is the only way to: it marks the batch `Cancelled`, then releases the member entries to the next build and deletes the summary, in one transaction. Past approval, only the company's CFO or the batch's approver may cancel, a reason is required (entity plus `CK_JournalEntryBatch_CancelAudit`) and written to the approval Task, and cancelling a `Failed` batch looks its number up in the ERP first (#207): its entries would otherwise be batched again under a new number that no later lookup can connect to a journal that did post. A matching posting refuses the cancel with no override (retry it instead, which records it `Posted`); nothing found lets it through; a mismatch, a failed lookup or no lookup needs the operator's confirmation, and the operation answers `ConfirmationRequired` / `ConfirmationKind` to ask for it. The check is persisted as `ERPNotPostedConfirmedAt` / `ERPNotPostedConfirmedByUserID` / `ERPNotPostedBasis` (`ERPLookup` or `UserAttested`; `CK_JournalEntryBatch_CancelERPCheck`), and the approval Task comment says whether the lookup or the operator established it. `trg_JournalEntry_Immutability` sanctions the member unlock while the owning batch is `Pending` or `Cancelled`. Approval also writes a new `ApprovedContentHash`, a SHA-256 of the batch header, summary entry and lines and member set, frozen by the trigger; `CheckControlTotalCoherence` compares against it and checks the summary entry carries the batch's date and company, so dispatch refuses a batch that changed since approval. Batches approved before this have no hash and get the other checks. Exposed as the `Accounting.CancelJournalEntryBatch` remote operation (Approved/Failed only; Pending is rejected through Batch approvals) and a Cancel action on Dispatch status, Batch Dispatch and the Batches overview.

### Patch Changes

- Updated dependencies [0587bfa]
  - @mj-biz-apps/accounting-core-entities-server@0.15.0
  - @mj-biz-apps/accounting-entities@0.15.0
  - @mj-biz-apps/accounting-actions@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [6f6fc37]
  - @mj-biz-apps/accounting-core-entities-server@0.14.0
  - @mj-biz-apps/accounting-actions@0.14.0
  - @mj-biz-apps/accounting-entities@0.14.0

## 0.13.0

### Patch Changes

- Updated dependencies [d6d6ca8]
- Updated dependencies [995ab69]
  - @mj-biz-apps/accounting-core-entities-server@0.13.0
  - @mj-biz-apps/accounting-actions@0.13.0
  - @mj-biz-apps/accounting-entities@0.13.0

## 0.12.0

### Patch Changes

- Updated dependencies [ba62339]
- Updated dependencies [541595e]
- Updated dependencies [a64b1e0]
- Updated dependencies [9659501]
  - @mj-biz-apps/accounting-actions@0.12.0
  - @mj-biz-apps/accounting-core-entities-server@0.12.0
  - @mj-biz-apps/accounting-entities@0.12.0

## 0.11.0

### Patch Changes

- Updated dependencies [dc4235d]
- Updated dependencies [8ae3395]
  - @mj-biz-apps/accounting-core-entities-server@0.11.0
  - @mj-biz-apps/accounting-actions@0.11.0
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

- Updated dependencies [74b1ee0]
- Updated dependencies [2919ad0]
  - @mj-biz-apps/accounting-core-entities-server@0.10.0
  - @mj-biz-apps/accounting-actions@0.10.0
  - @mj-biz-apps/accounting-entities@0.10.0

## 0.9.0

### Patch Changes

- Updated dependencies [b1f3c53]
  - @mj-biz-apps/accounting-entities@0.9.0
  - @mj-biz-apps/accounting-core-entities-server@0.9.0
  - @mj-biz-apps/accounting-actions@0.9.0

## 0.8.0

### Minor Changes

- 21accf9: A terminal `Archived` status for journal entry batches that must never post to the ERP (golive #214). Until now the only two terminal states were `Posted`, reachable only through a successful ERP send, and `Cancelled`, which releases the member entries back to the candidate pool — so "close this batch, it must never go to Business Central" had no expression. `Archived` is reachable from `Pending`, `Approved` and `Failed` (not from `Sent`, which may still be posting), makes no ERP call, and leaves the member entries locked at `Batched`: they stay invisible to the nightly and monthly builds, and `trg_JournalEntry_Immutability` refuses to unlock them once the owning batch is no longer `Pending`. A required `ArchiveReason` plus `ArchivedAt` / `ArchivedByUserID` are enforced by the entity and by a new `CK_JournalEntryBatch_ArchiveAudit` CHECK, and `trg_JournalEntryBatch_Immutability` now freezes an `Archived` batch alongside `Approved` / `Sent` / `Posted` so its status cannot be edited back to `Pending` by direct SQL. Exposed as `JournalEntryBatchEntityServer.Archive(reason)`, the `Accounting.ArchiveJournalEntryBatch` remote operation, and an Archive action on the Batch Dispatch dashboard.

### Patch Changes

- Updated dependencies [21accf9]
  - @mj-biz-apps/accounting-core-entities-server@0.8.0
  - @mj-biz-apps/accounting-entities@0.8.0
  - @mj-biz-apps/accounting-actions@0.8.0

## 0.7.0

### Patch Changes

- Updated dependencies [28550c3]
- Updated dependencies [db9c8bb]
- Updated dependencies [ea01c8e]
  - @mj-biz-apps/accounting-core-entities-server@0.7.0
  - @mj-biz-apps/accounting-actions@0.7.0
  - @mj-biz-apps/accounting-entities@0.7.0

## 0.6.1

### Patch Changes

- 553ee29: License declarations now agree on BUSL-1.1 everywhere.

  The README badge was the last thing in the repo still advertising ISC — `LICENSE`,
  `package.json`, `mj-app.json` and every workspace package already declare BUSL-1.1.
  A green ISC badge at the top of the README is the first thing a reader sees, so it
  outranked all of them in practice. The badge now reads BUSL-1.1 and links to `LICENSE`.

- Updated dependencies [553ee29]
- Updated dependencies [b6d3dda]
  - @mj-biz-apps/accounting-actions@0.6.1
  - @mj-biz-apps/accounting-core-entities-server@0.6.1
  - @mj-biz-apps/accounting-entities@0.6.1

## 0.6.0

### Patch Changes

- Updated dependencies [434df96]
- Updated dependencies [71fc375]
  - @mj-biz-apps/accounting-entities@0.6.0
  - @mj-biz-apps/accounting-core-entities-server@0.6.0
  - @mj-biz-apps/accounting-actions@0.6.0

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
  - @mj-biz-apps/accounting-actions@0.5.0
  - @mj-biz-apps/accounting-core-entities-server@0.5.0

## 0.4.0

### Patch Changes

- Updated dependencies [15c31a7]
  - @mj-biz-apps/accounting-entities@0.4.0
  - @mj-biz-apps/accounting-core-entities-server@0.4.0
  - @mj-biz-apps/accounting-actions@0.4.0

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
  - @mj-biz-apps/accounting-core-entities-server@0.3.0
  - @mj-biz-apps/accounting-actions@0.3.0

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
  - @mj-biz-apps/accounting-core-entities-server@0.2.0
  - @mj-biz-apps/accounting-actions@0.2.0

## 0.1.1

### Patch Changes

- 4ecb890: Rebuilds the baseline's generated half with CodeGen's AI advanced-generation enabled, so the shipped metadata carries semantic form layouts and sensible view defaults instead of bare structural ones. Every field gains a semantic Category (291/291), driving real grouped forms rather than one flat list; `DefaultInView` goes from 9 fields to 106 and search flags are set across the searchable text fields, so a newly-created User View is useful without hand-configuration; four entities that had no name field gain the right one (Journal Entries → `EntryNumber`, Journal Entry Batches → `JournalEntryBatchNumber`, plus Currency Spot Rates and Tax Rates); `Validate()` bodies are generated from CHECK constraints; and field DisplayNames read better (the mirrored parent `Name` on the accounting company profile is now "Company Name", which also stops it colliding with the currency picker's own "Name" column). Entity descriptions are deliberately left as the hand-authored 23/23 — `EntityDescriptions` stays off, since those were written and reviewed rather than generated. No entity or field IDs change: metadata IDs come from the baseline's own INSERTs, so a from-zero deploy reproduces them exactly, verified name-wise and order-independently at zero differences.

  Adds `V202608062100`, a migration that corrects two things the AI got wrong on `AccountingCompanyProfile` — the IS-A child of `__mj.Company` whose parent columns are mirrored as virtual fields and therefore sequenced last. `Name` and `Description` are both NOT NULL but were grouped into a section rendering fifth, so the create dialog hid two required fields; they now sit in the leading section. And `IsNameField` had been cleared on `Name` with nothing nominated, leaving the entity with no name field at all, so anything resolving its display value fell back to a raw UUID; that is restored. Both are pinned with MJ's `AutoUpdate*` opt-outs so a later enrichment run cannot revert them. The corrections live in a V migration rather than the baseline because the baseline's generated half is replaced wholesale on every regeneration — a V migration runs after it on every deploy and therefore survives. Filed upstream as MemberJunction/MJ#3551.

  Removes the Orders Product Catalog Playwright spec from this app's harness. It drove the Orders app from accounting's test suite because Orders had no harness of its own, which inverts the dependency — Orders depends on accounting, never the reverse.

- 7d8d115: Cross-app FK discipline, final piece (#22 item 1): JournalEntryBatch.ApprovalTaskID is now a REAL nullable FK to **mj_BizAppsTasks.Task — bizapps-tasks is a declared dependency that installs before this app, so the target always exists; the both-or-neither CHECK with ApprovalTaskRaisedAt is unchanged (D10 retryable task-raise semantics). rebuild-db.sh gains a bizapps-tasks step, applies bizapps-common via `mj migrate --schema **mj_BizAppsCommon`(its old sqlcmd loop mapped ${flyway:defaultSchema} to __mj AND swallowed SQL errors without`-b`, silently skipping common's V migrations — including the Person.DisplayName computed column that tasks' generated views join on), and defaults MJ core to v5.50.0. Baseline re-baked from zero (codegen tail regenerated; ApprovalTaskID's entity metadata now relates to MJ_BizApps_Tasks: Tasks).
- 87079db: Donor-line port onto the realigned baseline (2026-07-28 rulings). Data access moves to the four-surface doctrine: all three custom resolvers are deleted and the UI drives 7 typed Remote Operations (batch preview/build/build-from-view/cancel/regenerate, CreateJournalEntry, GenerateReversal) via RouteOperation. Batch build is ONE provider transaction — netting, summary JE, member locking, and the CFO approval-task raise (ApprovalTaskID stamped in-transaction; soft FK until CodeGen cross-app FKs land) commit or roll back together, with a pre-write assertCanRaise precondition and a never-persist-empty guard. JournalEntryBatch is a real encapsulated entity: transition-graph Validate, approval-coherence ValidateAsync (summary foots vs members at Pending→Approved), cached LoadMembers/LoadSummaryJournalEntry hydration, and a one-transaction Cancel() that returns member JEs to Pending. GLAccount identity (CompanyID/Code/AccountType/CurrencyCode) is locked unconditionally from creation; GLAccountLink gains a per-(record, role, company, window) tie guard and derives company through the account FK; ResolveLinkedAccount takes forCompanyID. Pipeline stage 5 rejects multi-company drafts with typed MULTI_COMPANY_DRAFT. TaxRemittance (remit-to-authority is an ERP concern) and JournalEntryLine.CounterpartyOrganizationID (handled at the orders biz-logic level) are REMOVED from the schema. Donor category-shell UI ported (transfer-pending workspace, shared components, RouteOperation clients). Test scaffolding no longer ships: CoreEntitiesServer excludes src/**tests** from its build (dist previously carried compiled test files) and pure engine-internal specs move to test-harnesses/.
- e91285e: Recapture the codegen baseline from a from-zero database, restoring the guarded `__mj.Application`
  producer and its three `ApplicationRole` grants that the 2026-08-06 recapture silently dropped
  (taken from a lived-in DB where the Application row had survived a drop-schema cycle) — clean
  deploys no longer fail on `FK_ApplicationEntity_Application`. Also: V202608062100 trimmed to the
  form-layout override only (MJ#3651 landed, so the recapture bakes the correct name field); the
  `metadata/schema-info` record removed (three writers fought over one row, causing the recurring
  sync checksum misalignment); and the `Accounting` app is now visible to new users by default
  instead of only the codegen bucket app. Regenerated entity/server/Angular packages included.
- 04ae8cf: Refactor (Amith ruling 2026-08-04): every bare `Batch`-prefixed identifier referring to the JournalEntryBatch entity is renamed to carry the full entity name. Columns: `JournalEntry.BatchID → JournalEntryBatchID`, `JournalEntryBatch.BatchNumber → JournalEntryBatchNumber`, `JournalEntryBatch.ExternalBatchRef → ExternalJournalEntryBatchRef`, `JournalEntryType.IsBatchSummary → IsJournalEntryBatchSummary`. Named off them: `spAssignNextBatchNumber → spAssignNextJournalEntryBatchNumber`, triggers `trg_JEBatch_* → trg_JournalEntryBatch_*`, constraints/indexes `FK_JE_Batch → FK_JE_JournalEntryBatch`, `FK_JEBatch_* → FK_JournalEntryBatch_*`, `CK_JournalEntry_BatchedHasBatch → …HasJournalEntryBatch`, `UX_JournalEntryType_BatchSummary → …_JournalEntryBatchSummary` — plus the full generated + hand-written code, harness, metadata, and ERD surface. Deliberately unchanged: the verb-form lifecycle columns `BatchedAt`/`BatchedByUserID`, the `Status` value `'Batched'` (they name the action, not the entity), the `BATCH-…` number format string, and user-facing DisplayNames ("Batch ID", "Batch Number" stay compact). Applied by editing the consolidated baseline in place (pre-prod, house convention) — clean deploys re-create the schema under the new names; existing instances re-apply via drop-schema + migrate.

  Round 2 (Marcelo rulings 2026-08-05): **DisplayNames** now carry the full name too ("Journal Entry Batch ID", "Journal Entry Batch Number", "External Journal Entry Batch Ref", "Is Journal Entry Batch Summary") — updated in the baseline seed and reflected in generated code. **Files/classes align:** `BatchingEngine.ts → JournalEntryBatchEngine.ts`, `BatchOperations.ts → JournalEntryBatchOperations.ts` (+ test file), and every exported bare-`Batch` identifier renamed (`BuildBatchOperation → BuildJournalEntryBatchOperation`, `BatchApprovalGate → JournalEntryBatchApprovalGate`, `BatchTargetSystem → JournalEntryBatchTargetSystem`, all Input/Output/Result/Options types, error classes, `LoadJournalEntryBatchOperations`). The remotable-op WIRE KEYS (`Accounting.BuildBatch` etc.) are deliberately unchanged pending an explicit ruling — they are a cross-app contract (bizapps-orders drives them). Angular FILE renames (`BatchDispatch/`, `batch-workspace.page.*`) deferred to the UI line to avoid rename-vs-delete conflicts with in-flight PRs #43/#44.

  Round 3 (Marcelo rulings 2026-08-05): **remotable-op wire keys renamed** — `Accounting.{Preview,Build,Regenerate,Dispatch}Batch → …JournalEntryBatch`, `Accounting.RecordBatchDecision → …RecordJournalEntryBatchDecision`, `Accounting.GetBatchApprovalState → …GetJournalEntryBatchApprovalState` — safe because bizapps-orders' current tip has ZERO references (verified; heads-up filed as bizapps-orders#37). **Angular files/classes renamed too:** `BatchDispatch/ → JournalEntryBatchDispatch/`, `BatchStatus/ → JournalEntryBatchStatus/`, `batch-workspace.page/client → journal-entry-batch-workspace.*`, `batches-dashboard.page → journal-entry-batches-dashboard.page` (+ the gui dom spec), with all 9 component/client/module classes, wire types, and tree-shake loaders carrying the full prefix. Kept: component selectors and `@RegisterClass` resource keys (metadata-bound), and `batches-category.*` (named for the visible "Batches" nav category, not the entity).

- dca6970: Schema realignment (issues #22 + #24, BA-D29/BA-D30): the closed JournalEntry.EntryType CHECK enum is replaced by the extensible JournalEntryType lookup (EntryTypeID FK; accounting seeds only its 8 IsSystem ledger-mechanics rows via metadata, consuming apps seed their own domain types; IsBatchSummary flag replaces the 'BatchSummary' magic string in triggers 50012/50023 and all batch queries; system rows are identity-locked at the entity layer). AccountingCompanyProfile.DefaultPaymentTermsTypeID is DROPPED — accounting never references its dependents, hard or soft (per-company default terms move to orders). The draft contract now carries the type CODE, validated against live reference data (ENTRY_TYPE_UNKNOWN / ENTRY_TYPE_INACTIVE). mj-app.json's mj-bizapps-common range is fixed to the published 5.x line (installer was hard-blocked). Baseline edited in place and re-proven from zero; ERD/ARCHITECTURE refreshed; stale plans/handoff-next-steps.md removed.
- 0458a71: Tax model rework (PR #28): CustomerTaxProfile is DROPPED — it asked "is this CUSTOMER exempt", a customer-shaped concern that now lives in bizapps-orders as CustomerTaxExemption (accounting is the general JE/ERP engine; customer attributes start at the orders layer). CompanyTaxNexus replaces it with the opposite, accounting-shaped question: where OUR legal entity must collect — NexusType (Economic/Physical/Marketplace/Voluntary), RegisteredFrom/RegisteredTo separate from ObligationEndsAt (the duty to collect routinely outlasts the registration activity), FK to \_\_mj.Company. TaxRate.Rate widens DECIMAL(7,4) → DECIMAL(9,6): four decimal places cannot store real US rates (San Mateo 9.375%, California's 0.125% district increments), and orders' OrderCharge.Rate was already DECIMAL(9,6) so orders could record a rate accounting could not hold. CK_TaxRate_Source is dropped so a new rate source (e.g. the Streamlined Sales Tax state files) is data, not a schema migration. Baseline edited in place per the pre-1.0 convention and re-proven from zero.
- 77b79d0: Initial BizApps Accounting build — AR subledger + journal-entry primitives (Blocks 0–6):GL accounts, AccountingCompanyProfile (IsA child of Company), accounting periods, balanced/immutableJEs, dimensions, tax, scheduled/recurring JEs, ChartOfAccountsMapping, and read-model views; batchingengine with the bizapps-tasks CFO approval gate. Clean-deploy hardening: IS-A Entity.ParentID is nowserialized into the migration (GAP-1), numbering-sproc EXECUTE grants added (GAP-2), and codegen scopedto the accounting schema (excludes bizapps-tasks/common). Validated end-to-end on a migrations-onlyclean deploy (full harness green).
- Updated dependencies [7e00cbd]
- Updated dependencies [4ecb890]
- Updated dependencies [7d8d115]
- Updated dependencies [87079db]
- Updated dependencies [22c66cf]
- Updated dependencies [6435f26]
- Updated dependencies [84b0629]
- Updated dependencies [808f172]
- Updated dependencies [e91285e]
- Updated dependencies [1cdcf7c]
- Updated dependencies [b014af6]
- Updated dependencies [04ae8cf]
- Updated dependencies [d098f63]
- Updated dependencies [06eed73]
- Updated dependencies [19e6ebe]
- Updated dependencies [6ab6f78]
- Updated dependencies [dca6970]
- Updated dependencies [0458a71]
- Updated dependencies [77b79d0]
  - @mj-biz-apps/accounting-entities@0.1.1
  - @mj-biz-apps/accounting-core-entities-server@0.1.1
  - @mj-biz-apps/accounting-actions@0.1.1
