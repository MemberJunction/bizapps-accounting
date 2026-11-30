---
"@mj-biz-apps/accounting-ng": minor
---

Migrate the six read-only Company, Journal Entry Batch, and Journal Entry header/overview `BaseFormPanel` components to `@memberjunction/ui-primitives-core/angular` (`<mj-surface Level="bare" [Frameless]="true" Padding="none">`, `<mj-card>`, `<mj-metric>`, `<mj-badge>`, `<mj-row>`, `<mj-icon>`) with semantic `--mj-*` design tokens only, and harden the Journal Entry header balance badge with tri-state (`Loading` / `Balanced` / `Unbalanced` / `Error`) `RunView` (`ResultType: 'simple'`) loading and a `finally`-block ready flag.
