# Specification: S6.1 Accounting Header & Overview Panels UI Primitives Migration

- **Task / LeafSlice**: `030B821F-7674-4A79-8AA5-A1C4977A5355` (`Slice 1: Migrate accounting header/overview panels to ui-primitives-core with loading-safe balance badge`)
- **Package**: `@mj-biz-apps/accounting-ng` (`packages/Angular`)
- **FactoryPlan**: `213851CD-56CB-46BC-95BA-24BA9336C5F4`

## 1. Migrated Form Panels & Preserved Registrations

All 6 read-only header and overview form panels compose `@memberjunction/ui-primitives-core/angular` (`<mj-surface Level="bare" [Frameless]="true" Padding="none">`, `<mj-card>`, `<mj-metric>`, `<mj-badge>`, `<mj-row>`, `<mj-icon>`) with identical field order, labels, bindings, and `@RegisterClassEx(BaseFormPanel, ...)` slot/sortKey metadata:

1. `CompanyAccountingHeaderPanel` (`form-panel:Companies:accounting-header`, `form-panel:AccountingCompanyProfiles:header`)
2. `CompanyAccountingOverviewPanel` / `CompanyAccountingOverviewComponent` (`form-panel:Companies:accounting-overview`, `form-panel:AccountingCompanyProfiles:overview`)
3. `JournalEntryBatchHeaderPanel` (`form-panel:JournalEntryBatches:header`)
4. `JournalEntryBatchOverviewPanel` / `JournalEntryBatchOverviewComponent` (`form-panel:JournalEntryBatches:overview`)
5. `JournalEntryHeaderPanel` (`form-panel:JournalEntries:header`, `replacesSectionKey: 'entryDetails'`)
6. `JournalEntryOverviewPanel` (`form-panel:JournalEntries:overview`, `replacesSectionKey: 'lifecycleAndPosting'`)

## 2. Loading-Safe Balance Badge & Fail-Closed RunView Guards

- **`deriveJournalBalanceState` & `deriveJournalBalanceBadge`** (`packages/Angular/src/lib/custom/form-panels/journal-entry-panel.helpers.ts`):
  - Derives `'Loading' | 'Balanced' | 'Unbalanced' | 'Error'` from `{ LinesLoaded, LinesError, TotalDebits, TotalCredits }`.
  - Returns neutral `'Loading'` whenever `LinesLoaded === false` (even when `TotalDebits === 0 && TotalCredits === 0`).
- **`JournalEntryHeaderPanel.loadLines`**:
  - Guards the `Journal Entry Lines` `RunView` behind `Metadata.Provider?.CurrentUser` and valid UUID scope (`isValidAccountingUuid`); invalid/unauthenticated scope yields an empty state (`No lines`) with zero `RunView` calls.
  - Treats `Success: false` and thrown errors as `'Error'`, calls `LogError` naming `JournalEntryHeaderPanel.loadLines`, and always sets `LinesReady = true` in `finally`.
- **`CompanyAccountingOverviewComponent.LoadBatches` & `JournalEntryBatchOverviewComponent.LoadMembers`**:
  - Guard `RunView` behind `isValidAccountingUuid`, call `LogError` on `Success: false` or thrown exceptions, and clear `IsLoading` in `finally`.

## 3. Verification & Visual Regression

- **Unit & Hygiene Guard**: `packages/Angular/src/__tests__/journal-entry-panel.helpers.test.ts` and `packages/Angular/src/__tests__/accounting-form-panels-primitives.test.ts` (`pnpm --filter @mj-biz-apps/accounting-ng run test`).
- **DOM Tests**: 6 co-located `*.dom.test.ts` suites under `packages/Angular/src/lib/custom/form-panels/` (`pnpm --filter @mj-biz-apps/accounting-ng run test:dom`).
- **Typecheck & Build**: `pnpm --filter @mj-biz-apps/accounting-ng run test:types` and `pnpm --filter @mj-biz-apps/accounting-ng run build`.
- **Before / After Playwright Screenshots**: Captured under `.mj/specs/s61-accounting-overview-panels/screenshots/` (`before-*.png` and `after-*.png`).
