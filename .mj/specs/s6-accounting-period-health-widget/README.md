# Specification: S6 Accounting Period Health Compiled Widget

- **Task / LeafSlice**: `25827984-78C1-4E34-9656-BA53BE1BA654` (`Slice 1: S6-Accounting-Period-Health-Widget`)
- **Package**: `@mj-biz-apps/accounting-ng` (`packages/Angular`)
- **FactoryPlan**: `7B531A0B-1169-48BA-AFAC-3D4A59CBF421`

## 1. Architecture & Widget Discovery

`AccountingPeriodHealthWidgetComponent` (`packages/Angular/src/lib/widgets/accounting-period-health-widget.component.ts`) is a standalone Angular 21 `OnPush` compiled widget registered for MJ P13 pluggable dashboard discovery:

- **ClassFactory Registration**: `@RegisterClass(BaseDashboardPart, 'AccountingPeriodHealthWidget')` (`ACCOUNTING_PERIOD_HEALTH_WIDGET_CLASS`).
- **Retention**: Exported from `packages/Angular/src/public-api.ts` and retained inside `LoadBizAppsAccountingClient()` via `LoadAccountingPeriodHealthWidget()`.
- **Host Contract**: Extends `BaseDashboardPart` and implements `WidgetHostProps` and `CompiledWidgetComponentInstance` (`WidgetHostProps`, `UserStateScope`, `UserSettingsChanged`).
- **Discovery Metadata**: `static readonly WidgetDiscoveryMetadata` built via `BuildWidgetDiscoveryFromCompiledClass` with:
  - `Kind: 'compiled-angular'`
  - `CompiledWidgetClassName: 'AccountingPeriodHealthWidget'`
  - `Icon: 'fa-solid fa-calendar-check'` (FA6 Free Solid)
  - `SupportedSurfaces: ['home', 'dashboard', 'desktop-widget']`
  - `Properties` / `SettingsSchema`: optional `companyId` (UUID filter) and `maxCompanies` (row cap, default `5`).

## 2. Data Hydration & Domain Semantics

1. **Single-Request Batched `RunViews` (`ResultType: 'simple'`)**:
   - Guards reads on `provider.EntityByName(...)` and `EntityInfo.GetUserPermisions(provider.CurrentUser)?.CanRead`.
   - Uses `RunView.FromMetadataProvider(provider).RunViews([...], provider.CurrentUser)` to query:
     - `MJ_BizApps_Accounting: Accounting Company Profiles` (active profiles, `BooksClosedThroughDate`, `PostingStartDate`, `FiscalYearStartMonth`, `FiscalYearStartDay`, `FunctionalCurrencyCode`).
     - `MJ_BizApps_Accounting: Journal Entry Batches` (non-cancelled, non-archived batches, `PostingDate`, `Status`, `TotalDebits`, `TotalCredits`).
     - `MJ_BizApps_Accounting: Journal Entries` (`EffectiveDate`, `Status`, `TotalDebitAmount`).
2. **Fiscal Period Health Rollup (`SummarizeFiscalPeriodHealth`)**:
   - Evaluates open-period bounds using `@mj-biz-apps/accounting-engine-base` (`FiscalYearOf`, `FirstOpenDay`, `CanCloseMonth`, `CloseMonthThrough`) and `BusinessTimeZoneEngine.Instance.Today()`.
   - Classifies each active company into `warning` (`Failed Batch` / `Out of Balance`), `closing` (`Closing Ready` / `In-Flight Close`), or `healthy` (`Healthy`), and aggregates open-period pending vs. posted ledger balances.

## 3. UI Primitives & Standards Compliance

- Composes `<mj-card>`, `<mj-surface>`, `<mj-stat-tile>`, `<mj-badge>`, `<mj-row>`, and `<mj-icon>` directly from `@memberjunction/ui-primitives-core/angular` (zero cross-package re-exports).
- Uses semantic `--mj-*` CSS design tokens exclusively with zero raw color literals, zero `any`/`unknown` casts, zero `BaseEntity.Get()/Set()`, zero `localStorage`, and zero FA-Pro icons.
- Preserves all existing `JournalEntry` and `GLAccount` entity form panels untouched.

## 4. Verification

- **Unit & Hygiene Tests**: `packages/Angular/src/__tests__/accounting-period-health-widget.test.ts` (`pnpm --filter @mj-biz-apps/accounting-ng run test`).
- **Angular TestBed DOM Tests**: `packages/Angular/src/lib/widgets/accounting-period-health-widget.component.dom.test.ts` (`pnpm --filter @mj-biz-apps/accounting-ng run test:dom`).
- **Typecheck & Build**: `pnpm --filter @mj-biz-apps/accounting-ng run test:types` and `pnpm --filter @mj-biz-apps/accounting-ng run build`.
- **Changeset**: `.changeset/s6-accounting-period-widget.md`.
