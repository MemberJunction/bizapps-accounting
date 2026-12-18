---
"@mj-biz-apps/accounting-ng": minor
---

Expose five additional compiled Angular Home / dashboard widgets alongside `AccountingPeriodHealthWidget`, and register them in `metadata/applications/.bizapps-accounting-application.json` under `MJ: Components`:

- `JournalEntryApprovalsQueueWidget` — pending manual and flagged journal entries awaiting review
- `BatchDispatchStatusWidget` — ERP batch dispatch pipeline counts, ready-to-send batches, and failed dispatch alerts
- `ChartOfAccountsSummaryWidget` — active GL account counts, control accounts, and breakdown by account type
- `RecentJournalEntryBatchesWidget` — latest journal entry batches with posting dates, entry counts, and balance checks
- `FinanceExceptionsQueueWidget` — open and reviewed finance exceptions with exposure totals
