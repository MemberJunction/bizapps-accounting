---
"@mj-biz-apps/accounting-core-entities-server": minor
"@mj-biz-apps/accounting-ng": patch
---

- **Approval task assignment authorization (`ManualJournalEntryApproval` & `TasksAppApprovalGate`)**: pass `this.provider` and a `BeforeSave` hook calling `AuthorizeApprovalAssignment()` when creating manual-JE and batch approval tasks so non-Owner Finance Controllers can submit approval requests under `bizapps-tasks@6.3`.
- **Batch-summary line deletion guard (`ManualJournalEntryApproval.AssertStandaloneLineChangeAllowed`)**: exempt `JournalEntryBatchSummary` entries so cancelling or rejecting a pending ERP batch on a company with `ManualJournalEntryApprovalThreshold` enabled cleanly deletes the summary JE's lines and releases member JEs back to `Pending`.
- **Overview volume chart badge (`AccountingOverviewComponent`)**: show the total charted journal entries count (`TotalChartEntries`) instead of `KPIs.PendingJournalEntries`.
- **Overview form panel card footer metrics (`JournalEntryBatchOverviewPanel` & `CompanyAccountingOverviewPanel`)**: add missing `.card-metric` flex-row spacing styles so card footer labels and values render cleanly aligned instead of colliding.
