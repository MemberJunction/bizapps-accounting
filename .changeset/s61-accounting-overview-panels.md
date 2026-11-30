---
"@mj-biz-apps/accounting-ng": minor
---

Migrate the six read-only Company, Journal Entry Batch, and Journal Entry header and overview `BaseFormPanel` components to `@memberjunction/ui-primitives-core/angular` (`<mj-surface>`, `<mj-card>`, `<mj-metric>`, `<mj-badge>`, `<mj-row>`, `<mj-icon>`) with semantic `--mj-*` tokens, additive `journalStatusBadgeProps`/`batchStatusBadgeProps` helpers, and full unit/DOM regression specs while preserving baseline layout and ClassFactory registrations.
