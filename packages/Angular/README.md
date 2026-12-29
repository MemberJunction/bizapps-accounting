# `@mj-biz-apps/accounting-ng`

Angular 21 bootstrap, category shells, dashboards, and custom entity forms for the **BizApps Accounting** MemberJunction Open App.

## Package Responsibilities

- **Explorer Category Shells & Pages** (`src/lib/custom/shell/`): Hosts the category workspaces registered under `BaseResourceComponent` / `BaseDashboard`, wrapping each view in `<mj-page-layout>` with `<mj-page-header>`, `<mj-shell-rail>`, `<mj-left-nav-content>`, and `<mj-surface>`.
- **MJ UI Primitives Adoption** (`@memberjunction/ui-primitives-core/angular`):
  - **Category Shells**: `AccountsCategoryComponent` (`accounts-category`), `BatchesCategoryComponent` (`batches-category`), `ReportsCategoryComponent` (`reports-category`), `JournalEntriesCategoryComponent` (`journal-entries-category`), and `ConfigurationCategoryComponent` (`configuration-category`) wrap their `<mj-left-nav-content>` panes in `<mj-surface Level="base" Padding="none" Radius="none">`, while `ReportsCategoryComponent` also composes `<mj-card>`, `<mj-row>`, and `<mj-badge>` for the interactive subledger report catalog and `BatchesCategoryComponent` renders `<mj-badge>` build feedback.
  - **Dashboard & KPI Summary Strips**:
    - `JournalEntryBatchesDashboardPageComponent` (`batches-dashboard.page.html`) composes `<mj-surface>`, `<mj-stat-tile>`, `<mj-card>`, `<mj-badge>`, and `<mj-row>` for pipeline KPIs, breakdown cards, and actionable batch lists.
    - `AllBatchesPageComponent` (`all-batches.page.html`) and `AllJournalEntriesPageComponent` (`all-journal-entries.page.html`) compose `<mj-surface>`, `<mj-metric>`, and `<mj-badge>` in their filtered KPI summary strips.
    - `ERPSyncPageComponent` (`erp-sync.page.html`) composes `<mj-surface>` and `<mj-stat-tile>` for connection and extension metrics.
    - `JEApprovalsPageComponent`, `DispatchStatusPageComponent`, `AccountLinksPageComponent`, `DimensionsPageComponent`, and `ShellPagePendingComponent` compose `<mj-surface>`, `<mj-card>`, `<mj-row>`, and `<mj-badge>` with semantic `--mj-*` design tokens.
  - **Form Header & Overview Panels (`src/lib/custom/form-panels/`)**:
    - `CompanyAccountingHeaderPanel` (`mja-company-accounting-header-panel`), `CompanyAccountingOverviewPanel` (`mja-company-accounting-overview`), `JournalEntryBatchHeaderPanel` (`mja-journal-entry-batch-header-panel`), `JournalEntryBatchJournalPanel` (`mja-journal-entry-batch-journal-panel`), `JournalEntryHeaderPanel` (`mja-journal-entry-header-panel`), and `JournalEntryOverviewPanel` (`mja-journal-entry-overview-panel`) compose `<mj-surface Level="bare" [Frameless]="true" Padding="none">`, `<mj-card>`, `<mj-metric>`, `<mj-badge>`, `<mj-row>`, and `<mj-icon>` from `@memberjunction/ui-primitives-core/angular` registered through `BaseFormPanel` `@RegisterClassEx`. The two Journal Entry Batch panels are `bare` strips in `before-fields`: the header above every group, and the journal panel in place of the generated field sections and related-entries grid.
    - `JournalEntryHeaderPanel` derives its header balance badge via `deriveJournalBalanceState` / `deriveJournalBalanceBadge` (`Loading` | `Balanced` | `Unbalanced` | `Error`), guarding `RunView` behind `CurrentUser` and valid UUID scope (`isValidAccountingUuid`), rendering neutral `Loading` until lines finish loading (even with zero lines), setting `LinesReady = true` in `finally`, and logging `RunView` errors via `LogError`.
- **Compiled Dashboard Widgets (`BaseDashboardPart` / P13)** (`src/lib/widgets/`):
  - `AccountingPeriodHealthWidgetComponent` (`@RegisterClass(BaseDashboardPart, 'AccountingPeriodHealthWidget')`): Standalone Angular 21 `OnPush` widget implementing `WidgetHostProps` and `CompiledWidgetComponentInstance`, exposing `static readonly WidgetDiscoveryMetadata` (`SupportedSurfaces: ['home', 'dashboard', 'desktop-widget']`, `Icon: 'fa-solid fa-calendar-check'`, `Kind: 'compiled-angular'`), composing `<mj-card>`, `<mj-surface>`, `<mj-stat-tile>`, `<mj-badge>`, and `<mj-row>` from `@memberjunction/ui-primitives-core/angular`, loading open/closing fiscal period health and balances via batched `RunView` (`ResultType: 'simple'`), exported from `src/public-api.ts`, and anchored against tree-shaking in `LoadBizAppsAccountingClient()`.
- **Preserved Lifecycles & Deferred Entity Forms**:
  - All `BaseResourceComponent` registrations (`@RegisterClass(BaseResourceComponent, ...)`) and `NotifyLoadComplete()` / `BaseDashboard` lifecycles remain intact.
  - Interactive form panels (`JournalEntryLinesPanel`, `JournalEntryBatchNewRecordPanel`, hierarchy panels) and `GLAccountFormComponentExtended` (`src/lib/custom/GLAccount/`, `src/lib/generated/Entities/`) are intentionally untouched in this wave.
  - `@memberjunction/ui-primitives-core` and `@memberjunction/ng-dashboard-viewer` are declared as `peerDependencies` and `devDependencies` (`^6.3.0-edge.1`) and are never re-exported from `src/public-api.ts`.

## Design & Coding Invariants

- **Semantic Design Tokens Only**: All styles use `--mj-*` custom properties defined by MemberJunction (`@memberjunction/ng-shared-generic` and `@memberjunction/ui-primitives-core/tokens.css`). Raw `#hex`, `rgb()`, `rgba()`, and `hsl()` literals are prohibited in upgraded shell templates and stylesheets.
- **Strict Type Safety**: Zero `any` types, zero `BaseEntity.Get()` / `.Set()` calls, and value-list unions derived directly from generated entity types.
- **Persistence**: User preferences (such as collapsed rail state and company scope) persist via `UserInfoEngine.Instance` — never `localStorage` or `sessionStorage`.

## Build & Verification

```bash
# Compile with Angular compiler (ngc)
pnpm run build

# Run Tier 1 unit & static token/architecture tests
pnpm run test

# Run Tier 2 Angular TestBed DOM tests
pnpm run test:dom

# Type-check test specs
pnpm run test:types
```
