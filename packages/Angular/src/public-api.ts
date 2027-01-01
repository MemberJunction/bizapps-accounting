/**
 * BizApps Accounting Angular Bootstrap
 *
 * Client-side bootstrap package for the BizApps Accounting Open App.
 * Imports all entity classes and form components to ensure @RegisterClass
 * decorators fire and components are available to MJ's class factory.
 */

// Import entity package to trigger @RegisterClass decorators for entity subclasses
import '@mj-biz-apps/accounting-entities';

// Register the framework-agnostic JE Batch approval detail plugin for TaskApprovalNotificationCard
import {
    JournalEntryBatchApprovalDetailPlugin,
    LoadJournalEntryBatchApprovalDetailPlugin,
} from '@mj-biz-apps/accounting-engine-base';

// Import generated form components (triggers @RegisterClass for form components)
import './lib/generated/generated-forms.module';

// Import custom form components (must come AFTER generated to override via @RegisterClass priority)
import './lib/custom/custom-forms.module';
import { LoadCustomForms } from './lib/custom/custom-forms.module';

// Import custom Explorer resource components (dashboards). Static import + the Load* calls in
// LoadBizAppsAccountingClient() keep their @RegisterClass decorators from being tree-shaken out.
import { JournalEntryBatchDispatchModule } from './lib/custom/JournalEntryBatchDispatch/journal-entry-batch-dispatch.module';
import { LoadJournalEntryBatchDispatchDashboard } from './lib/custom/JournalEntryBatchDispatch/journal-entry-batch-dispatch-dashboard.component';
import { LoadJournalEntryBatchDispatchResource } from './lib/custom/JournalEntryBatchDispatch/journal-entry-batch-dispatch-resource.component';

// Batch Status dashboard (embedded by the Batches category shell). Its former ReadModelsModule
// siblings — TrialBalanceAR / RevenueTax / IntercompanyFlow / JEConsole — were DELETED 2026-07-29
// (dead-code sweep): their vw_* backends were removed 2026-07-22 and the new category
// shells replaced their nav items; git history keeps them if reporting (item f) resurrects one.
import { ReadModelsModule } from './lib/custom/shared/read-models.module';
import { LoadJournalEntryBatchStatusDashboard } from './lib/custom/JournalEntryBatchStatus/journal-entry-batch-status-dashboard.component';
import { LoadJournalEntryBatchStatusResource } from './lib/custom/JournalEntryBatchStatus/journal-entry-batch-status-resource.component';

// Chart of Accounts tree + Company Setup hub. (The Approvals inbox was removed — redundant with Batches.)
import { ChartOfAccountsModule } from './lib/custom/ChartOfAccounts/chart-of-accounts.module';
import { LoadChartOfAccountsResource } from './lib/custom/ChartOfAccounts/coa-resource.component';
import { CompanySetupModule } from './lib/custom/CompanySetup/company-setup.module';
import { LoadCompanySetupResource } from './lib/custom/CompanySetup/company-setup-resource.component';

// App shell (UI plan §8.0) — the category shells hosting MJ's mj-left-nav + their pages.
import { AccountingShellModule } from './lib/custom/shell/shell.module';
import { LoadAccountsCategory } from './lib/custom/shell/accounts-category.component';
import { LoadAccountsCategoryResource } from './lib/custom/shell/accounts-category-resource.component';
import { LoadConfigurationCategory } from './lib/custom/shell/configuration-category.component';
import { LoadConfigurationCategoryResource } from './lib/custom/shell/configuration-category-resource.component';
import { LoadReportsCategory } from './lib/custom/shell/reports-category.component';
import { LoadReportsCategoryResource } from './lib/custom/shell/reports-category-resource.component';
import { LoadBatchesCategory } from './lib/custom/shell/batches-category.component';
import { LoadBatchesCategoryResource } from './lib/custom/shell/batches-category-resource.component';
import { LoadJournalEntriesCategory } from './lib/custom/shell/journal-entries-category.component';
import { LoadJournalEntriesCategoryResource } from './lib/custom/shell/journal-entries-category-resource.component';

// Direct top-level Explorer resources
import { LoadAccountingOverviewResource, AccountingOverviewResourceComponent } from './lib/custom/resources/accounting-overview-resource.component';
import { LoadJournalEntriesResource, JournalEntriesResourceComponent } from './lib/custom/resources/journal-entries-resource.component';
import { LoadBatchesResource, BatchesResourceComponent } from './lib/custom/resources/batches-resource.component';
import { LoadPeriodsResource } from './lib/custom/resources/periods-resource.component';
import { LoadApprovalsResource, ApprovalsResourceComponent } from './lib/custom/resources/approvals-resource.component';
import { LoadDimensionsResource, DimensionsResourceComponent } from './lib/custom/resources/dimensions-resource.component';

// Pluggable compiled-Angular dashboard widgets (P13 BaseDashboardPart)
import {
    AccountingPeriodHealthWidgetComponent,
    LoadAccountingPeriodHealthWidget,
} from './lib/widgets/accounting-period-health-widget.component';
import {
    JournalEntryApprovalsQueueWidgetComponent,
    LoadJournalEntryApprovalsQueueWidget,
} from './lib/widgets/journal-entry-approvals-queue-widget.component';
import {
    BatchDispatchStatusWidgetComponent,
    LoadBatchDispatchStatusWidget,
} from './lib/widgets/batch-dispatch-status-widget.component';
import {
    ChartOfAccountsSummaryWidgetComponent,
    LoadChartOfAccountsSummaryWidget,
} from './lib/widgets/chart-of-accounts-summary-widget.component';
import {
    RecentJournalEntryBatchesWidgetComponent,
    LoadRecentJournalEntryBatchesWidget,
} from './lib/widgets/recent-journal-entry-batches-widget.component';
import {
    FinanceExceptionsQueueWidgetComponent,
    LoadFinanceExceptionsQueueWidget,
} from './lib/widgets/finance-exceptions-queue-widget.component';

// Import class registrations manifest
import { CLASS_REGISTRATIONS } from './lib/generated/class-registrations-manifest';

// Re-export for consumers
export { CLASS_REGISTRATIONS } from './lib/generated/class-registrations-manifest';
export { GeneratedFormsModule } from './lib/generated/generated-forms.module';
export { CustomFormsModule } from './lib/custom/custom-forms.module';
export { JournalEntryBatchHeaderPanel } from './lib/custom/form-panels/journal-entry-batch-header.panel';
export { JournalEntryBatchJournalPanel, JournalEntryBatchJournalComponent } from './lib/custom/form-panels/journal-entry-batch-journal.panel';
export { JournalEntryBatchEntriesComponent } from './lib/custom/form-panels/journal-entry-batch-entries.component';
export { CompanyAccountingHeaderPanel } from './lib/custom/form-panels/company-accounting-header.panel';
export { CompanyAccountingOverviewPanel, CompanyAccountingOverviewComponent } from './lib/custom/form-panels/company-accounting-overview.panel';
export { GLAccountHierarchyPanel } from './lib/custom/form-panels/gl-account-hierarchy.panel';
export { DimensionValueHierarchyPanel } from './lib/custom/form-panels/dimension-value-hierarchy.panel';
export { CompanyProfileHierarchyPanel } from './lib/custom/form-panels/company-profile-hierarchy.panel';
export { TaxJurisdictionHierarchyPanel } from './lib/custom/form-panels/tax-jurisdiction-hierarchy.panel';
export { JournalEntryBatchDispatchModule } from './lib/custom/JournalEntryBatchDispatch/journal-entry-batch-dispatch.module';
export { ReadModelsModule } from './lib/custom/shared/read-models.module';
// Shared bizapps detail surfaces (slide-in + centered dialog over the MJ form host). Exported so orders reuses the
// same two standardized surfaces across the suite.
export { openBizDetail, type BizDetailMode, type BizDetailOptions } from './lib/custom/shared/biz-detail-form';
export { AccountingShellModule } from './lib/custom/shell/shell.module';
// App-wide company scope (rail-top chip). Exported so orders can share the same scope surface.
export { CompanyScopeService, type ScopeCompany } from './lib/custom/shared/company-scope.service';
// GL-resolution preview — accounting-domain, SHARED with orders (its product panel + Confirm-failure
// UX). Presentation only: orders resolves with its own fallback chain and hands the result in.
export { GlResolutionPreviewComponent, type GlResolutionResult, type GlResolutionStep } from './lib/custom/shared/gl-resolution-preview.component';
export { CompanyScopeChipComponent } from './lib/custom/shared/company-scope-chip.component';
// Deferred-revenue waterfall — consumed by orders Subscription / Subscription Term / Order Header forms.
export {
    DeferredRevenueWaterfallComponent,
    type WaterfallMonthCell,
    type WaterfallRow,
    type WaterfallSummary,
    type WaterfallYearGroup,
} from './lib/components/deferred-revenue-waterfall/deferred-revenue-waterfall.component';
export { DeferredRevenueWaterfallModule } from './lib/components/deferred-revenue-waterfall/deferred-revenue-waterfall.module';
// (CustomerARBaseComponent + ReadModelsClient DELETED 2026-07-29 — dead-code sweep.
//  Their vw_* backends were removed 2026-07-22; when reporting returns (item f) the A/R reads get
//  rebuilt on RunQuery per the four-surface doctrine, not resurrected from these. Git history has
//  both if the shapes are ever wanted as reference.)

// ─── Shell primitives, shared with orders (orders UI plan §13.0) ─────────────
// The category-shell pattern (Explorer nav item -> <mj-left-nav> + local page switching) is
// IDENTICAL in both apps, so it exists once here rather than as two drifting copies. Exported —
// not re-homed in bizapps-common — because the dependency direction already allows it
// (common -> accounting -> orders) and orders must import accounting-homed surfaces regardless
// (the GL-resolution preview above, and the Customer A/R base view). CategoryShellBase's only
// app-specific binding is CompanyScopeService, which orders shares.
export { CategoryShellBase } from './lib/custom/shell/category-shell.base';
// The category-dashboard base (cheap filtered COUNTS only — the §0 no-heavy-aggregates ruling).
// Its `count()` helper + stat shape are app-agnostic despite the historical name; orders' dashboards
// extend it so the "MaxRows 1 + TotalRowCount" discipline exists once. Their ~25-line stat-grid
// TEMPLATE is duplicated rather than shared: it is pure presentation, and refactoring two working
// dashboards mid-wave to save it would cost more than the drift risk it removes.
export { AccountingDashboardBase, type DashboardStat } from './lib/custom/shell/pages/accounting-dashboard.base';
/** The dashboard composition-card view model — shared with orders' dashboards (one copy, not two). */
export {
  BreakdownTotal,
  BreakdownPercent,
  type DashboardTone,
  type DashboardBreakdown,
  type DashboardBreakdownSegment,
} from './lib/custom/shell/pages/dashboard-breakdown';
export { ShellPagePendingComponent } from './lib/custom/shell/pages/shell-page-pending.component';
/** Standalone — shared with orders' shell (both apps' category shells render the same rail). */
export { ShellRailComponent } from './lib/custom/shell/shell-rail.component';

// The workspace-tab framework (parked, framework-clean — TRANSFER-BACKLOG target: common -> MJ
// base). Orders' Order editor uses the same session-tab semantics as the JE/Batch workspaces.
export { WorkspaceTabStripComponent } from './lib/transfer-pending/workspace-tabs/workspace-tab-strip.component';
// The full card (tab strip + identity band + scrollable body + footer). Exported so a sibling app
// can adopt the whole workspace structure rather than re-deriving it from the strip — bizapps-contracts
// is the first consumer. Same TRANSFER-BACKLOG destination as the strip.
export { WorkspaceCardComponent } from './lib/transfer-pending/workspace-tabs/workspace-card.component';
export { WorkspaceTabStore } from './lib/transfer-pending/workspace-tabs/workspace-tab-store';
export type { WorkspaceTab, WorkspaceTabState } from './lib/transfer-pending/workspace-tabs/workspace-tabs.types';

// The list-scaffold helpers (parked, framework-clean). Every list in BOTH apps needs the same
// time-window default (§0) and the same SQL-escaping discipline — RunView.ExtraFilter is a string
// with no parameter binding, so a second copy of `sqlLiteral` is a second chance to get escaping
// wrong. Shared deliberately.
export { TIME_WINDOWS, timeWindowRange, timeWindowFilter, andFilters } from './lib/transfer-pending/list-scaffold/time-window';
export type { TimeWindowId } from './lib/transfer-pending/list-scaffold/time-window';
export { sqlLiteral, sqlLikePattern, likeContains } from './lib/transfer-pending/list-scaffold/sql-filter';
export { rowKeyToId } from './lib/transfer-pending/list-scaffold/grid-row-key';

// Backdrop-click + Escape dismissal for a scrim editor, with the confirm-on-dirty gate (parked,
// framework-clean). Shared, not repeated: every roster editor in BOTH apps is the same dialog by
// construction, so the rule "clean closes, dirty asks" exists once instead of six drifting copies.
export { DismissableDialogDirective } from './lib/transfer-pending/dialog-dismiss/dismissable-dialog.directive';
export { DiscardConfirmComponent } from './lib/transfer-pending/dialog-dismiss/discard-confirm.component';

// The shell header's page-aware Refresh. Provided PER SHELL (never root) — Explorer keeps tabs
// alive, so a root-provided instance would let one open category refresh another's page.
export { PageRefreshService } from './lib/transfer-pending/shell-refresh/page-refresh.service';

// Cross-app deep linking (parked, framework-clean — §0 lists it as a shared component targeted at
// MJ base). Explorer is a TABBED SPA: a URL only navigates on a cold load, so a cross-app "link"
// must go through NavigationService, not an <a href>. Both apps' plans specify these links.
export { CrossAppLinkService } from './lib/transfer-pending/cross-app-link/cross-app-link.service';

// Top-level direct resources
export { AccountingOverviewPageComponent } from './lib/custom/overview/accounting-overview.component';
export { AccountingBatchesPageComponent } from './lib/custom/overview/accounting-batches.component';
export { AccountingOverviewResourceComponent, LoadAccountingOverviewResource } from './lib/custom/resources/accounting-overview-resource.component';
export { JournalEntriesResourceComponent, LoadJournalEntriesResource } from './lib/custom/resources/journal-entries-resource.component';
export { BatchesResourceComponent, LoadBatchesResource } from './lib/custom/resources/batches-resource.component';
export { PeriodsPageComponent } from './lib/custom/periods/periods.page';
export { PeriodsResourceComponent, LoadPeriodsResource } from './lib/custom/resources/periods-resource.component';
export { ApprovalsResourceComponent, LoadApprovalsResource } from './lib/custom/resources/approvals-resource.component';
export { DimensionsResourceComponent, LoadDimensionsResource } from './lib/custom/resources/dimensions-resource.component';

// Pluggable compiled-Angular dashboard widgets (P13 BaseDashboardPart)
export {
    ACCOUNTING_PERIOD_HEALTH_WIDGET_CLASS,
    AccountingPeriodHealthWidgetComponent,
    LoadAccountingPeriodHealthWidget,
    NormalizeCalendarDay,
    SummarizeFiscalPeriodHealth,
    type BatchStatus,
    type CompanyPeriodHealthItem,
    type FiscalPeriodHealthSummary,
    type JournalEntryStatus,
    type PeriodHealthBatchRow,
    type PeriodHealthCompanyProfileRow,
    type PeriodHealthJournalEntryRow,
    type PeriodHealthState,
    type PeriodHealthTone,
} from './lib/widgets/accounting-period-health-widget.component';
export {
    JOURNAL_ENTRY_APPROVALS_QUEUE_WIDGET_CLASS,
    JournalEntryApprovalsQueueWidgetComponent,
    LoadJournalEntryApprovalsQueueWidget,
    SummarizeApprovalsQueue,
    type ApprovalEntryStatus,
    type ApprovalQueueEntryRow,
    type ApprovalQueueItem,
    type ApprovalRiskBand,
    type JournalEntryApprovalsSummary,
    type SummarizeApprovalsOptions,
} from './lib/widgets/journal-entry-approvals-queue-widget.component';
export {
    BATCH_DISPATCH_STATUS_WIDGET_CLASS,
    BatchDispatchStatusWidgetComponent,
    LoadBatchDispatchStatusWidget,
    SummarizeBatchDispatchStatus,
    type BatchDispatchItem,
    type BatchDispatchStatusSummary,
    type DispatchBatchStatus,
    type DispatchStatusBatchRow,
    type DispatchTargetSystem,
} from './lib/widgets/batch-dispatch-status-widget.component';
export {
    CHART_OF_ACCOUNTS_SUMMARY_WIDGET_CLASS,
    ChartOfAccountsSummaryWidgetComponent,
    LoadChartOfAccountsSummaryWidget,
    SummarizeChartOfAccounts,
    type AccountTypeSummaryItem,
    type ChartOfAccountsRow,
    type ChartOfAccountsSummary,
    type GLAccountTypeValue,
} from './lib/widgets/chart-of-accounts-summary-widget.component';
export {
    RECENT_JOURNAL_ENTRY_BATCHES_WIDGET_CLASS,
    RecentJournalEntryBatchesWidgetComponent,
    LoadRecentJournalEntryBatchesWidget,
    SummarizeRecentBatches,
    type RecentBatchItem,
    type RecentBatchScopeFilter,
    type RecentBatchStatus,
    type RecentBatchTargetSystem,
    type RecentJournalEntryBatchesSummary,
    type RecentJournalEntryBatchRow,
    type SummarizeRecentBatchesOptions,
} from './lib/widgets/recent-journal-entry-batches-widget.component';
export {
    FINANCE_EXCEPTIONS_QUEUE_WIDGET_CLASS,
    FinanceExceptionsQueueWidgetComponent,
    LoadFinanceExceptionsQueueWidget,
    SummarizeFinanceExceptions,
    type FinanceExceptionItem,
    type FinanceExceptionStatus,
    type FinanceExceptionsSummary,
    type FinanceExceptionWidgetRow,
} from './lib/widgets/finance-exceptions-queue-widget.component';

/**
 * Bootstrap function called during MJExplorer initialization.
 * Static imports above handle most registration; the explicit Load* calls below
 * anchor the custom resource components' + custom forms' @RegisterClass decorators against tree-shaking.
 */
export function LoadBizAppsAccountingClient(): void {
    // Top-level direct nav resources
    LoadAccountingOverviewResource();
    LoadBatchesResource();
    LoadPeriodsResource();
    LoadJournalEntriesResource();
    LoadApprovalsResource();
    LoadChartOfAccountsResource();
    LoadDimensionsResource();

    // Stage 1 — Batch Dispatch.
    LoadJournalEntryBatchDispatchDashboard();
    LoadJournalEntryBatchDispatchResource();
    void JournalEntryBatchDispatchModule;

    // Batch Status (embedded by the Batches category shell).
    LoadJournalEntryBatchStatusDashboard();
    LoadJournalEntryBatchStatusResource();
    void ReadModelsModule;

    // Custom forms (Journal Entry, GL Account).
    LoadCustomForms();

    // Chart of Accounts tree + Company Setup hub.
    void ChartOfAccountsModule;
    LoadCompanySetupResource();
    void CompanySetupModule;

    // Category shells (kept for backwards compatibility if deep-linked)
    LoadJournalEntriesCategory();
    LoadJournalEntriesCategoryResource();
    LoadBatchesCategory();
    LoadBatchesCategoryResource();
    LoadAccountsCategory();
    LoadAccountsCategoryResource();
    LoadConfigurationCategory();
    LoadConfigurationCategoryResource();
    LoadReportsCategory();
    LoadReportsCategoryResource();
    void AccountingShellModule;

    // Compiled-Angular dashboard widgets (P13)
    LoadAccountingPeriodHealthWidget();
    void AccountingPeriodHealthWidgetComponent;
    LoadJournalEntryApprovalsQueueWidget();
    void JournalEntryApprovalsQueueWidgetComponent;
    LoadBatchDispatchStatusWidget();
    void BatchDispatchStatusWidgetComponent;
    LoadChartOfAccountsSummaryWidget();
    void ChartOfAccountsSummaryWidgetComponent;
    LoadRecentJournalEntryBatchesWidget();
    void RecentJournalEntryBatchesWidgetComponent;
    LoadFinanceExceptionsQueueWidget();
    void FinanceExceptionsQueueWidgetComponent;

    // Unified Inbox TaskApprovalNotificationCard detail plugin for JE Batches
    LoadJournalEntryBatchApprovalDetailPlugin();
    void JournalEntryBatchApprovalDetailPlugin;
}
