---
"@mj-biz-apps/accounting-ng": patch
---

Migrate the six read-only accounting header and overview form panels (`CompanyAccountingHeaderPanel`, `CompanyAccountingOverviewComponent`, `JournalEntryBatchHeaderPanel`, `JournalEntryBatchOverviewComponent`, `JournalEntryHeaderPanel`, and `JournalEntryOverviewPanel`) to `@memberjunction/ui-primitives-core/angular` primitives (`<mj-surface Level="bare" [Frameless]="true" Padding="none">`, `<mj-card>`, `<mj-metric>`, `<mj-badge>`, `<mj-row>`) with semantic `--mj-*` tokens, and add a neutral loading state (`'loading' | 'balanced' | 'unbalanced' | 'error'`) to the Journal Entry header balance badge until lines settle.
