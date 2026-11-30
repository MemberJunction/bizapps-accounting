# Specification: S6.1 MJE-Native Primitives for Read-Only Company & Journal Entry Form Panels

- **Task / LeafSlice**: `4CB8FA14-D2AC-487D-AC6E-42A0027BB4D0` (`Slice 1: MJE-native primitives for read-only Company and Journal Entry header and overview panels`)
- **Package**: `@mj-biz-apps/accounting-ng` (`packages/Angular`)
- **FactoryPlan**: `94408ED6-25A7-44A4-9D35-C91493F76416`

## 1. Scope & Primitive Composition

The six read-only Company, Journal Entry Batch, and Journal Entry header and overview `BaseFormPanel` contributions in `packages/Angular/src/lib/custom/form-panels/` render using `@memberjunction/ui-primitives-core/angular` components:

1. **CompanyAccountingHeaderPanel** (`company-accounting-header.panel.ts`):
   - Slots: `MJ: Companies` (`header`, `sortKey: 20`) and `MJ_BizApps_Accounting: Accounting Company Profiles` (`header`, `sortKey: 100`).
   - Composition: `<mj-surface Level="bare" [Frameless]="true" Padding="none">` root, inner `<mj-surface Level="base">` hero container, `<mj-badge>` chips (`LegalStructure`, `CurrencyCode`), and 4 `<mj-metric>` KPIs (`Legal Structure`, `Currency`, `Operating Timezone`, `Fiscal Year Start`).
2. **CompanyAccountingOverviewPanel & CompanyAccountingOverviewComponent** (`company-accounting-overview.panel.ts`):
   - Slots: `MJ: Companies` (`before-fields`, `sortKey: 20`) and `MJ_BizApps_Accounting: Accounting Company Profiles` (`before-fields`, `sortKey: 100`).
   - Composition: `<mj-surface Level="bare" [Frameless]="true" Padding="none">` root, 4 `<mj-card>` sections (matching baseline 2x2 grid), `<mj-badge>` status/header pills, `<mj-row>` summary rows, `<mj-icon>` indicators, and 12 `<mj-metric>` footer KPIs.
3. **JournalEntryBatchHeaderPanel** (`journal-entry-batch-header.panel.ts`):
   - Slot: `MJ_BizApps_Accounting: Journal Entry Batches` (`header`, `sortKey: 100`).
   - Composition: `<mj-surface Level="bare" [Frameless]="true" Padding="none">` root, `<mj-surface Level="base">` hero container, `<mj-badge>` chips powered by `batchStatusBadgeProps()`, and 4 `<mj-metric>` KPIs (`Total Volume`, `Member Entries`, `Target ERP`, `Transmission Status`).
4. **JournalEntryBatchOverviewPanel & JournalEntryBatchOverviewComponent** (`journal-entry-batch-overview.panel.ts`):
   - Slot: `MJ_BizApps_Accounting: Journal Entry Batches` (`before-fields`, `sortKey: 100`).
   - Composition: `<mj-surface Level="bare" [Frameless]="true" Padding="none">` root, 4 `<mj-card>` sections, `<mj-badge>` status/stage indicators, `<mj-row>` pipeline/config rows, `<mj-icon>` indicators, and 12 `<mj-metric>` footer KPIs.
5. **JournalEntryHeaderPanel** (`journal-entry-header.panel.ts`, `journal-entry-header.panel.html`):
   - Slot: `MJ_BizApps_Accounting: Journal Entries` (`before-fields`, `sortKey: 100`, `replacesSectionKey: 'entryDetails'`).
   - Composition: `<mj-surface Level="bare" [Frameless]="true" Padding="none">` root, `<mj-surface Level="base">` hero container, `<mj-badge>` status/entryType chips via `journalStatusBadgeProps()`, `<mj-metric>` stats (`Debits`, `Credits`, `Difference`), and preserved `Company` record link + `EditMode` `<mj-form-field>` controls.
6. **JournalEntryOverviewPanel** (`journal-entry-overview.panel.ts`, `journal-entry-overview.panel.html`):
   - Slot: `MJ_BizApps_Accounting: Journal Entries` (`before-fields`, `sortKey: 90`, `replacesSectionKey: 'lifecycleAndPosting'`).
   - Composition: `<mj-surface Level="bare" [Frameless]="true" Padding="none">` root, 4 `<mj-card>` sections (`Lifecycle`, `Posting`, `Source`, `Reversal`) inside `<mj-collapsible-panel>`, and `<mj-badge>` lifecycle status and `Balanced`/`Unbalanced` pills (gated on `LinesReady` after `ensureJournalEntryLines()` resolves so unloaded entries never flash a false `Balanced` state).

## 2. Preserved Contracts & Out-of-Scope Boundaries

- **Helper Addition (`journal-entry-panel.helpers.ts`)**: Added `journalStatusBadgeProps()` and `batchStatusBadgeProps()` with strict `PrimitiveTone` / `BadgeVariant` return types; existing `journalStatusChipClass()` and date/money helpers remain intact for interactive siblings.
- **Interactive Panels Unchanged**: `company-profile-hierarchy.panel.ts`, `dimension-value-hierarchy.panel.ts`, `gl-account-hierarchy.panel.ts`, `journal-entry-batch-new-record.panel.ts`, `journal-entry-lines.panel.ts`, `journal-entry-lines.panel.html`, `journal-entry-reversal.panel.ts`, `journal-entry-reversal.panel.html`, and `tax-jurisdiction-hierarchy.panel.ts` are untouched.
- **Dependencies & Tokens**: `@memberjunction/ui-primitives-core` (`^6.3.0-edge.1`) and `@angular/*` (`^21.1.3`) remain caret-pinned with zero `pnpm-lock.yaml` changes; all remaining CSS uses semantic `--mj-*` tokens exclusively.

## 3. Verification

- **Tier 1 Unit & Registration/Hygiene Specs**: `packages/Angular/src/__tests__/form-panels-primitives.test.ts` and `packages/Angular/src/__tests__/journal-entry-panel.helpers.test.ts` (`pnpm --filter @mj-biz-apps/accounting-ng run test`).
- **Tier 2 Angular TestBed DOM Specs**: `packages/Angular/src/lib/custom/form-panels/*.panel.dom.test.ts` (`pnpm --filter @mj-biz-apps/accounting-ng run test:dom`).
- **Typecheck & Build**: `pnpm --filter @mj-biz-apps/accounting-ng run test:types` and `pnpm --filter @mj-biz-apps/accounting-ng run build`.
- **Changeset**: `.changeset/s61-accounting-overview-panels.md`.
