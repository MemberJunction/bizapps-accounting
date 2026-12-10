# @mj-biz-apps/accounting-actions

## 1.1.0

### Minor Changes

- 62a5c44: Approving or rejecting a journal entry batch's approval task in the Tasks app now approves or cancels the batch (#468). Before, the task recorded the decision and the batch stayed Pending. New batches get a `Journal Entry Batch Approval` task type (metadata) whose complete and reject hooks run the new `Accounting.ApplyJournalEntryBatchTaskDecision` action. It applies the decision through the step the Accounting app's own decision now shares, with the same approver and separation-of-duties checks, under a per-batch lock so the two never act on one batch at once. A decision from someone who may not make it leaves the batch Pending and reopens the task with a comment. The approval task's description no longer sends approvers to the Accounting app. Batches built before this change keep the generic Approval Request type, and their decision is still made in the Accounting app.

### Patch Changes

- Updated dependencies [62a5c44]
  - @mj-biz-apps/accounting-core-entities-server@1.1.0

## 1.0.0

### Minor Changes

- 65dd999: A GL account can name the Business Central bank account it sits behind (`GLAccount.ExternalBankAccountNumber`). A batch then sends that account's lines to Business Central as Bank Account lines, so they post through the bank ledger, and a cash account with Direct Posting turned off no longer fails the batch. The GL account forms show the field; only Business Central asset accounts can carry it.

### Patch Changes

- 381efc4: Restrict the `Accounting.BuildJournalEntryBatches` (attended path) and `Accounting.RunERPSync` scheduled actions to the MJ system user (failing closed when the user cache does not hold the system user), and route the remaining batch/GL-account `ExtraFilter` UUID interpolations in `JournalEntryBatchEngine` and `JournalEntryBatchEntityServer` through `sqlGuidLiteral`.
- Updated dependencies [65dd999]
- Updated dependencies [381efc4]
- Updated dependencies [337333e]
  - @mj-biz-apps/accounting-core-entities-server@1.0.0

## 0.28.1

### Patch Changes

- Updated dependencies [5b5a825]
- Updated dependencies [4e693af]
- Updated dependencies [0a22d28]
  - @mj-biz-apps/accounting-core-entities-server@0.28.1

## 0.28.0

### Patch Changes

- Updated dependencies [83d6f43]
  - @mj-biz-apps/accounting-core-entities-server@0.28.0

## 0.27.1

### Patch Changes

- @mj-biz-apps/accounting-core-entities-server@0.27.1

## 0.27.0

### Patch Changes

- @mj-biz-apps/accounting-core-entities-server@0.27.0

## 0.26.0

### Minor Changes

- ccee5c0: Add a "Send approved batches" button to the Batches page (bc-aidp-next-golive#451). It calls the new `Accounting.DispatchApprovedJournalEntryBatches` Remote Operation, which requires the batch-operator Authorization (the Finance role), takes an optional company filter, sends every Approved batch through the same send as the per-batch Dispatch button, and returns each batch's outcome; one batch failing does not stop the rest. The hourly dispatch action now shares that selection and send and still runs only as the system user. The ERP sync panel is relabelled "Pull accounts and dimensions from ERP" and points to the Batches page for posting.

### Patch Changes

- Updated dependencies [a56dd15]
- Updated dependencies [167a3dc]
- Updated dependencies [ccee5c0]
- Updated dependencies [81b934e]
  - @mj-biz-apps/accounting-core-entities-server@0.26.0

## 0.25.1

### Patch Changes

- Updated dependencies [a2783f1]
  - @mj-biz-apps/accounting-core-entities-server@0.25.1

## 0.25.0

### Minor Changes

- b3592ca: Add `Accounting.DispatchApprovedJournalEntryBatches` and an hourly scheduled job that runs it. The job sends every Approved journal entry batch to its ERP through the same send as the Dispatch button, so each send passes the CFO approval gate, the approved-content check and the ERP lookup. It approves nothing and never retries a Failed batch. Only the MJ system user may run it.

### Patch Changes

- @mj-biz-apps/accounting-core-entities-server@0.25.0

## 0.24.0

### Patch Changes

- Updated dependencies [96b1a48]
- Updated dependencies [201d11f]
- Updated dependencies [5ee4741]
- Updated dependencies [7b88d06]
- Updated dependencies [ea5f9f7]
- Updated dependencies [803a7ab]
- Updated dependencies [6d866b6]
- Updated dependencies [74e2ad9]
- Updated dependencies [47d5474]
- Updated dependencies [ea5f9f7]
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
  - @mj-biz-apps/accounting-core-entities-server@0.24.0

## 0.23.0

### Patch Changes

- b5646b8: Requires MemberJunction 6.1.6, the 6.1 LTS release QA runs. Every `@memberjunction/*` range and both root overrides are `^6.1.6`, and `mj-app.json` declares `>=6.1.6 <7.0.0`.
- Updated dependencies [12a7026]
- Updated dependencies [b5646b8]
  - @mj-biz-apps/accounting-core-entities-server@0.23.0

## 0.22.2

### Patch Changes

- Updated dependencies [de62630]
  - @mj-biz-apps/accounting-core-entities-server@0.22.2

## 0.22.1

### Patch Changes

- 95623ed: The packages' dependencies on each other are caret ranges (`^0.22.0`) instead of exact versions. A host that pins or overrides one package of this app at a later compatible version no longer forces an exact-match copy of its siblings. Changesets keeps the caret and moves its floor on each release.
- Updated dependencies [95623ed]
  - @mj-biz-apps/accounting-core-entities-server@0.22.1

## 0.22.0

### Patch Changes

- 3888284: A journal entry batch's `PostingDate` — the journal date the ERP receives — can now be chosen (golive #315), and scheduled batches are dated the last day of their sweep window instead of the run date (golive #314).

  - **Engine.** `BuildJournalEntryBatchOptions.postingDate` (and `PostingDate` on `Accounting.BuildJournalEntryBatch` / `Accounting.PreviewJournalEntryBatch`) sets it, read by the same shape rules as a cutoff. Omitted, it is today's business day, as before. A selection holding an entry dated after the posting date is refused (`JournalEntryBatchPostingDateError`, naming the entries). `buildJournalEntryBatchFromExplicitIds` takes it as a new trailing parameter.
  - **The posting date bounds the candidate pool.** Candidates end at the earlier of the cutoff and the posting date, in preview and build alike. A build with no cutoff no longer sweeps forward-dated entries (e.g. future revenue recognition); they wait for a batch dated on or after them. `regenerateJournalEntryBatch` re-gathers only through the batch's own posting date.
  - **Approval.** The approval Task's name and description carry the posting date. A posting date cannot change after approval (the batch is frozen); cancel the batch and rebuild it, which raises a new approval.
  - **Scheduled runs.** `Accounting.BuildJournalEntryBatches` dates each batch its cutoff day, or today when the cutoff is later: the nightly run on 1 September (cutoff 31 August) posts on 31 August. New export `postingDateForCutoff`.
  - **UI.** The batch workspace and the Batches page's build modal have a Posting date input (default today); the workspace blocks the build while the date is empty or earlier than an included entry. The no-cutoff hint now says the pool runs through the posting date.

- 37536eb: MemberJunction and other BizApps packages are peer dependencies with caret ranges (`^6.1.5`,
  `^5.50.2` for common, `^1.4.1` for tasks; no `~`, nothing in `dependencies`), so a 6.2 host keeps
  one copy of each instead of installing a second 6.1 tree. MemberJunction
  devDependencies and the root `pnpm.overrides` use the same `^6.1.5` floor. Adds `check-dependency-model` to CI.
- Updated dependencies [3974848]
- Updated dependencies [3888284]
- Updated dependencies [37536eb]
  - @mj-biz-apps/accounting-core-entities-server@0.22.0

## 0.21.2

### Patch Changes

- @mj-biz-apps/accounting-core-entities-server@0.21.2

## 0.21.1

### Patch Changes

- 5b5db24: Action dates follow the business day (golive #168). `Accounting.BuildJournalEntryBatches`: an explicit `Cutoff` written as a date-time is the business day it falls on (`2026-09-30T19:00:00-05:00` is 30 September, not 1 October), `StartDate` reaches the engine as written so it resolves by the same rule, and a malformed `Cutoff` or `StartDate` (`garbage`, `2026-02-30`, a date-time with no offset) fails with an error naming the parameter. The Business Central journal-entry action posts with today's business day when no `EntryDate` is given, instead of the UTC day — which from about 7 PM Central is already tomorrow.
- Updated dependencies [3c91c38]
- Updated dependencies [96e5830]
- Updated dependencies [56f60bd]
  - @mj-biz-apps/accounting-core-entities-server@0.21.1

## 0.21.0

### Patch Changes

- Updated dependencies [1af981d]
- Updated dependencies [6a30d91]
  - @mj-biz-apps/accounting-core-entities-server@0.21.0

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

### Patch Changes

- 5ce8759: A batch the ERP accepted can no longer be posted a second time. A `Failed` batch that carries the ERP's reference (the ERP accepted it and only its `Posted` save failed) is recorded `Posted` by a retry under that reference, with no lookup and no post, whatever the lookup would answer and whether or not the operator confirmed. `Cancel()` refuses it, and Dispatch status no longer offers Cancel for it. When the ERP returns no reference, the batch number is kept in its place.

  When the `Sent → Failed` save itself fails, the send reloads the batch and throws `JournalEntryBatchFailureNotRecordedError`, carrying the status the database holds and any ERP reference, instead of reporting a `Failed` the database does not hold. The scheduled run's triage writes that reference with `Failed`.

  A batch moves to `Sent` or `Posted` only through `JournalEntryBatchEntityServer.SaveDispatchTransition()`, which the dispatch engine calls; a plain save to either is refused, so a batch cannot be marked `Sent` and then `Posted` without the ERP being called.

  A lookup that finds nothing is not trusted while the `ERP_POSTING_NOT_READ_BACK` finance exception type is missing or inactive, since a post that could not be read back would then raise no exception. An over-long account number names the account and points at its External Account ID instead of saying to shorten it. Both batch previews show how many entries a company's posting start date holds back.

- Updated dependencies [5ce8759]
- Updated dependencies [525d657]
- Updated dependencies [416d250]
- Updated dependencies [c7a1af4]
- Updated dependencies [3c5be1e]
- Updated dependencies [346dc14]
- Updated dependencies [01888bc]
- Updated dependencies [6931f2c]
- Updated dependencies [c0c06e0]
- Updated dependencies [37ff531]
- Updated dependencies [d8629a1]
  - @mj-biz-apps/accounting-core-entities-server@0.20.0

## 0.19.0

### Patch Changes

- 571a7a1: Auto-posting is restricted to the MJ system user (#269). `autoPostJournalEntryBatch` approves the batch as its context user with no approval Task, so until now any signed-in user who ran `Accounting.BuildJournalEntryBatches` with `AutoPost: true` could build, approve and post a batch without CFO approval. The new `assertAutoPostCaller` refuses any context user other than the system user the scheduled posting jobs run as, and refuses when the user cache does not hold the system user. `autoPostJournalEntryBatch` checks it before the build, and the action checks it before any company is read. A run without `AutoPost` is unchanged: it builds behind the approval gate for any user.
- Updated dependencies [571a7a1]
- Updated dependencies [dd98450]
- Updated dependencies [f9e5be1]
- Updated dependencies [6f1515e]
  - @mj-biz-apps/accounting-core-entities-server@0.19.0

## 0.18.0

### Patch Changes

- Updated dependencies [905d1c0]
- Updated dependencies [a08677e]
  - @mj-biz-apps/accounting-core-entities-server@0.18.0

## 0.17.0

### Minor Changes

- 12b1513: `sendJournalEntryBatch` and `cancelJournalEntryBatch` resolve their approval gate, ERP poster and ERP lookup themselves (#233), so a server caller can no longer pass a gate that allows everything or leave the ERP lookup out. They come from the new `JournalEntryBatchDispatchServices` class through the MJ ClassFactory: the defaults are `TasksAppApprovalGate` and the AccountingERPEngine poster and lookup, and a subclass registered at a higher priority replaces them (unit tests and harnesses do).

  **Breaking:** `SendJournalEntryBatchOptions` loses `gate`, `poster` and `lookup`, and `CancelJournalEntryBatchOptions` loses `gate` and `lookup`. `JournalEntryBatchCancelGate` gains `assertRejected`.

  The scheduled-posting approval waiver moves into one engine function, `autoPostJournalEntryBatch`: it enforces the include-list policy (`assertAutoPostPolicy`, moved from the action), builds with `AutoApproveGate`, approves as the context user and sends. It is the only send without an approval Task. `Accounting.BuildJournalEntryBatches` with `AutoPost` calls it per company; a failure after the build throws `AutoPostDispatchError`, which carries the build.

  Cancelling a `Pending` batch now requires a terminal rejection recorded on its approval Task (`TasksAppApprovalGate.assertRejected`). Rejecting from Batch approvals records it first, so it works as before. A `Pending` batch with no approval Task has nothing to reject and cannot be cancelled; archive it instead.

### Patch Changes

- 3af15bb: A batch now posts through one chosen connection, and the ERP verb is told which one (#256).

  - **The chosen connection reaches the ERP.** `CreateERPJournalInput` and `FindERPJournalInput` carry `CompanyIntegrationID`, and every verb call a provider makes (`CreateJournalEntry`, and the Business Central and QuickBooks Online `GetGLEntries` lookups) sends it as a `CompanyIntegrationID` param. It takes effect once MJ's accounting verbs accept that param (MemberJunction/MJ#4867); until then they ignore it and resolve their own connection as before.
  - **One rule chooses the connection for the post and for the pre-flight lookup**, so the two always agree. The candidates are the batch company's active Company Integrations whose Integration matches the batch's target. None: the batch is refused as before. One: it is used. Several: the one whose Configuration JSON has `"postJournalEntries": true` is used when it is the only one marked; otherwise the post is refused and the lookup reports an error, naming the connections and saying how to fix it (mark exactly one, or deactivate the others). Before, a company with two active connections for its target (production plus a sandbox, say) posted through whichever row the database returned first. A Configuration that is not JSON does not mark its connection, and is logged.
  - **One posting connection per company works** (option A in #256): a Company Integration owned by the company, on the shared ERP Credential and carrying that company's ERP company, with no entity maps and no schedule, posts the company's batches and is skipped by the master-data sync.
  - **The nightly master-data sync reads ERP connections only, and skips a connection with nothing to pull.** `SyncMasterData` no longer tries a company's HubSpot, IRS or Asana connection, which reported a false failure every night. An ERP connection with no entity maps for the requested objects, such as a posting-only connection, is reported with `Skipped: true` and `Success: true`, and does not fail the run. A failed entity-map query is now a failure rather than being read as "no maps". `RunERPSyncCompanyResult` gains the optional `Skipped` field, and the `Accounting.RunERPSync` action's message gives a skipped connection's reason.

- Updated dependencies [c46af6c]
- Updated dependencies [12b1513]
- Updated dependencies [3af15bb]
- Updated dependencies [a36297a]
- Updated dependencies [39ca6d0]
- Updated dependencies [972696b]
  - @mj-biz-apps/accounting-core-entities-server@0.17.0

## 0.16.0

### Patch Changes

- Updated dependencies [23a2473]
- Updated dependencies [61da309]
- Updated dependencies [12629ee]
- Updated dependencies [abc01e3]
- Updated dependencies [c595e57]
  - @mj-biz-apps/accounting-core-entities-server@0.16.0

## 0.15.0

### Patch Changes

- Updated dependencies [0587bfa]
  - @mj-biz-apps/accounting-core-entities-server@0.15.0

## 0.14.0

### Patch Changes

- Updated dependencies [6f6fc37]
  - @mj-biz-apps/accounting-core-entities-server@0.14.0

## 0.13.0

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

- Updated dependencies [d6d6ca8]
- Updated dependencies [995ab69]
  - @mj-biz-apps/accounting-core-entities-server@0.13.0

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

### Patch Changes

- ba62339: Declare `@mj-biz-apps/accounting-actions` under `packages.server` in `mj-app.json` instead of
  `packages.shared`.

  The Open App engine imports every `shared` package into the Explorer client bundle. Every
  action in this package extends `BaseAction` from `@memberjunction/actions`, and two of them run
  engines from `@mj-biz-apps/accounting-core-entities-server`; both chains reach Node built-ins, so
  `ng serve` failed on `node:*` imports after installing the app. The package is only used by
  `@mj-biz-apps/accounting-server`, which still imports and registers it. Its manifest role is now
  `actions`.

  Upgrading an existing install removes the package's `dynamicPackages.client` entry, which is what
  put it in the browser bundle. It does not remove the npm dependency from the client workspace
  (`MJExplorer/package.json`): upgrade only adds dependencies, and only `mj app remove` removes them.
  The dependency is no longer imported, but `pnpm install` still resolves `mssql` and builds
  `isolated-vm` for it; remove it by hand if the client workspace must install without native build
  tools.

- Updated dependencies [541595e]
- Updated dependencies [9659501]
  - @mj-biz-apps/accounting-core-entities-server@0.12.0

## 0.11.0

### Minor Changes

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

### Patch Changes

- Updated dependencies [dc4235d]
- Updated dependencies [8ae3395]
  - @mj-biz-apps/accounting-core-entities-server@0.11.0

## 0.10.0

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

## 0.9.0

### Patch Changes

- @mj-biz-apps/accounting-core-entities-server@0.9.0

## 0.8.0

### Patch Changes

- Updated dependencies [21accf9]
  - @mj-biz-apps/accounting-core-entities-server@0.8.0

## 0.7.0

### Minor Changes

- ea01c8e: Scheduled posting of journal entry batches. `Accounting.BuildJournalEntryBatches` gains a relative `CutoffMode` (`PriorDay` / `PriorMonth`, resolved in TypeScript because scheduled-job params have no relative-date type) and an `AutoPost` mode that waives the CFO approval Task, stamps the context user as approver, and dispatches each built batch to the ERP in the same run — include-list only, so an entry type never auto-posts unless named. Ships the nightly Order/Payment and monthly RevenueRecognition scheduled-job rows. `recordDispatchFailure` is exported to triage a dispatch that threw: `Failed` is reachable only from `Sent`, so a batch left `Pending`, `Approved` or `Posted` is reported as what it actually is rather than mislabelled — a `Posted` batch in particular is left alone, because calling it `Failed` would invite a re-post and a duplicate ERP journal.

### Patch Changes

- Updated dependencies [28550c3]
- Updated dependencies [db9c8bb]
- Updated dependencies [ea01c8e]
  - @mj-biz-apps/accounting-core-entities-server@0.7.0

## 0.6.1

### Patch Changes

- 553ee29: License declarations now agree on BUSL-1.1 everywhere.

  The README badge was the last thing in the repo still advertising ISC — `LICENSE`,
  `package.json`, `mj-app.json` and every workspace package already declare BUSL-1.1.
  A green ISC badge at the top of the README is the first thing a reader sees, so it
  outranked all of them in practice. The badge now reads BUSL-1.1 and links to `LICENSE`.

- Updated dependencies [553ee29]
- Updated dependencies [b6d3dda]
  - @mj-biz-apps/accounting-core-entities-server@0.6.1

## 0.6.0

### Patch Changes

- @mj-biz-apps/accounting-core-entities-server@0.6.0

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
  - @mj-biz-apps/accounting-core-entities-server@0.5.0

## 0.4.0

### Patch Changes

- @mj-biz-apps/accounting-core-entities-server@0.4.0

## 0.3.0

### Patch Changes

- 6a247d6: Raise the platform floor to MJ 6.1.0-edge.4 and the app dependency floors to the
  versions actually exercised together: bizapps-common >=5.35.1, bizapps-tasks
  > =1.3.0. All @memberjunction/\* dependencies now pin ^6.1.0-edge.4 (caret, never
  > exact — an exact edge pin in a published package forces two MJ copies into a
  > consumer's tree and splits the ClassFactory registry).
- Updated dependencies [6a247d6]
  - @mj-biz-apps/accounting-core-entities-server@0.3.0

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

- 77b79d0: Initial BizApps Accounting build — AR subledger + journal-entry primitives (Blocks 0–6):GL accounts, AccountingCompanyProfile (IsA child of Company), accounting periods, balanced/immutableJEs, dimensions, tax, scheduled/recurring JEs, ChartOfAccountsMapping, and read-model views; batchingengine with the bizapps-tasks CFO approval gate. Clean-deploy hardening: IS-A Entity.ParentID is nowserialized into the migration (GAP-1), numbering-sproc EXECUTE grants added (GAP-2), and codegen scopedto the accounting schema (excludes bizapps-tasks/common). Validated end-to-end on a migrations-onlyclean deploy (full harness green).
