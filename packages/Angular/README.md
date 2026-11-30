# `@mj-biz-apps/accounting-ng`

Angular 21 bootstrap, category shells, dashboards, and custom entity forms for the **BizApps Accounting** MemberJunction Open App.

## Package Responsibilities

- **Explorer Category Shells & Pages** (`src/lib/custom/shell/`): Hosts the category workspaces registered under `BaseResourceComponent` / `BaseDashboard`, wrapping each view in `<mj-page-layout>` with `<mj-page-header>`, `<mj-shell-rail>`, `<mj-left-nav-content>`, and `<mj-surface>`.
- **MJ UI Primitives Adoption** (`@memberjunction/ui-primitives-core/angular`):
  - **Read-Only Company & Journal Entry Header and Overview Form Panels (`src/lib/custom/form-panels/`)**:
    - `CompanyAccountingHeaderPanel`, `CompanyAccountingOverviewPanel` (`CompanyAccountingOverviewComponent`), `JournalEntryBatchHeaderPanel`, `JournalEntryBatchOverviewPanel` (`JournalEntryBatchOverviewComponent`), `JournalEntryHeaderPanel`, and `JournalEntryOverviewPanel` wrap their panel roots in `<mj-surface Level="bare" [Frameless]="true" Padding="none">` and compose `<mj-card>` (strictly where cards existed before), `<mj-metric>`, `<mj-badge>`, `<mj-row>`, and `<mj-icon>` with semantic `--mj-*` design tokens while preserving all `BaseFormPanel` slots, `sortKey`s, `BaseFormComponent` registrations, and field/label ordering.
    - `journal-entry-panel.helpers.ts` exports strictly typed `journalStatusBadgeProps()` and `batchStatusBadgeProps()` status-to-`mj-badge` mappers alongside existing date/money helpers.
    - Interactive form panels (`CompanyProfileHierarchyPanel`, `DimensionValueHierarchyPanel`, `GLAccountHierarchyPanel`, `JournalEntryBatchNewRecordPanel`, `JournalEntryLinesPanel`, `JournalEntryReversalPanel`, `TaxJurisdictionHierarchyPanel`) remain unchanged.
  - **Category Shells**: `AccountsCategoryComponent` (`accounts-category`), `BatchesCategoryComponent` (`batches-category`), `ReportsCategoryComponent` (`reports-category`), `JournalEntriesCategoryComponent` (`journal-entries-category`), and `ConfigurationCategoryComponent` (`configuration-category`) wrap their `<mj-left-nav-content>` panes in `<mj-surface Level="base" Padding="none" Radius="none">`, while `ReportsCategoryComponent` also composes `<mj-card>`, `<mj-row>`, and `<mj-badge>` for the interactive subledger report catalog and `BatchesCategoryComponent` renders `<mj-badge>` build feedback.
  - **Dashboard & KPI Summary Strips**:
    - `JournalEntryBatchesDashboardPageComponent` (`batches-dashboard.page.html`) composes `<mj-surface>`, `<mj-stat-tile>`, `<mj-card>`, `<mj-badge>`, and `<mj-row>` for pipeline KPIs, breakdown cards, and actionable batch lists.
    - `AllBatchesPageComponent` (`all-batches.page.html`) and `AllJournalEntriesPageComponent` (`all-journal-entries.page.html`) compose `<mj-surface>`, `<mj-metric>`, and `<mj-badge>` in their filtered KPI summary strips.
    - `ERPSyncPageComponent` (`erp-sync.page.html`) composes `<mj-surface>` and `<mj-stat-tile>` for connection and extension metrics.
    - `JEApprovalsPageComponent`, `DispatchStatusPageComponent`, `AccountLinksPageComponent`, `DimensionsPageComponent`, and `ShellPagePendingComponent` compose `<mj-surface>`, `<mj-card>`, `<mj-row>`, and `<mj-badge>` with semantic `--mj-*` design tokens.
- **Compiled Dashboard Widgets (`BaseDashboardPart` / P13)** (`src/lib/widgets/`):
  - `AccountingPeriodHealthWidgetComponent` (`@RegisterClass(BaseDashboardPart, 'AccountingPeriodHealthWidget')`): Standalone Angular 21 `OnPush` widget implementing `WidgetHostProps` and `CompiledWidgetComponentInstance`, exposing `static readonly WidgetDiscoveryMetadata` (`SupportedSurfaces: ['home', 'dashboard', 'desktop-widget']`, `Icon: 'fa-solid fa-calendar-check'`, `Kind: 'compiled-angular'`), composing `<mj-card>`, `<mj-surface>`, `<mj-stat-tile>`, `<mj-badge>`, and `<mj-row>` from `@memberjunction/ui-primitives-core/angular`, loading open/closing fiscal period health and balances via batched `RunView` (`ResultType: 'simple'`), exported from `src/public-api.ts`, and anchored against tree-shaking in `LoadBizAppsAccountingClient()`.
- **Preserved Lifecycles & Custom Form Modules**:
  - All `BaseResourceComponent` registrations (`@RegisterClass(BaseResourceComponent, ...)`) and `NotifyLoadComplete()` / `BaseDashboard` lifecycles remain intact.
  - `CustomFormsModule` (`LoadCustomForms()` / `LoadJournalEntryFormPanels()`) imports `@memberjunction/ui-primitives-core/angular` primitives and anchors all `BaseFormPanel` (`@RegisterClassEx`) and `GLAccountFormComponentExtended` (`@RegisterClass`) registrations without modifying generated entity form classes under `src/lib/generated/Entities/`.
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
