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
  - **Read-Only Form Header & Overview Panels** (`src/lib/custom/form-panels/`):
    - `CompanyAccountingHeaderPanel`, `CompanyAccountingOverviewComponent` (`CompanyAccountingOverviewPanel`), `JournalEntryBatchHeaderPanel`, `JournalEntryBatchOverviewComponent` (`JournalEntryBatchOverviewPanel`), `JournalEntryHeaderPanel`, and `JournalEntryOverviewPanel` wrap their layouts in `<mj-surface Level="bare" [Frameless]="true" Padding="none">` and compose `<mj-card>`, `<mj-metric>`, `<mj-badge>`, and `<mj-row>` from `@memberjunction/ui-primitives-core/angular` with semantic `--mj-*` design tokens only, preserving all `BaseFormPanel` (`@RegisterClassEx`) slot/sortKey registrations, bindings, and field order.
    - `JournalEntryHeaderPanel` tracks line loading via `journalBalanceStatus` (`'loading' | 'balanced' | 'unbalanced' | 'error'`) in `journal-entry-panel.helpers.ts`: the Difference `<mj-badge>` renders a neutral `'Loading…'` state until the `Journal Entry Lines` `RunView` (`ResultType: 'simple'`) settles (including when zero lines exist), preventing false `'Balanced'` flashes, and transitions to a warning `'Unavailable'` badge if the query fails.
    - Interactive and specialized form panels (`src/lib/custom/GLAccount/`, hierarchy panels, `JournalEntryBatchNewRecordPanel`, `JournalEntryLinesPanel`, `JournalEntryReversalPanel`, and `src/lib/generated/Entities/`) remain untouched.
- **Compiled Dashboard Widgets (`BaseDashboardPart` / P13)** (`src/lib/widgets/`):
  - `AccountingPeriodHealthWidgetComponent` (`@RegisterClass(BaseDashboardPart, 'AccountingPeriodHealthWidget')`): Standalone Angular 21 `OnPush` widget implementing `WidgetHostProps` and `CompiledWidgetComponentInstance`, exposing `static readonly WidgetDiscoveryMetadata` (`SupportedSurfaces: ['home', 'dashboard', 'desktop-widget']`, `Icon: 'fa-solid fa-calendar-check'`, `Kind: 'compiled-angular'`), composing `<mj-card>`, `<mj-surface>`, `<mj-stat-tile>`, `<mj-badge>`, and `<mj-row>` from `@memberjunction/ui-primitives-core/angular`, loading open/closing fiscal period health and balances via batched `RunView` (`ResultType: 'simple'`), exported from `src/public-api.ts`, and anchored against tree-shaking in `LoadBizAppsAccountingClient()`.
- **Preserved Lifecycles & Non-Re-Export Policy**:
  - All `BaseResourceComponent` and `BaseFormPanel` registrations (`@RegisterClass` / `@RegisterClassEx`) and `NotifyLoadComplete()` / `BaseDashboard` lifecycles remain intact.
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
