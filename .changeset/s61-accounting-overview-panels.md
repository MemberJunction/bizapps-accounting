---
"@mj-biz-apps/accounting-ng": patch
---

Migrate the 6 accounting header and overview form panels (`CompanyAccountingHeaderPanel`, `CompanyAccountingOverviewPanel`, `JournalEntryBatchHeaderPanel`, `JournalEntryBatchOverviewPanel`, `JournalEntryHeaderPanel`, `JournalEntryOverviewPanel`) to `@memberjunction/ui-primitives-core/angular`, add a loading-safe Journal Entry balance badge helper (`deriveJournalBalanceState`), and harden `RunView` scope guards and error logging.
