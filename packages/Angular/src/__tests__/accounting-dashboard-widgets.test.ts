import '@angular/compiler';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MJGlobal } from '@memberjunction/global';
import {
  BaseDashboardPart,
  DiscoverCompiledWidgets,
} from '@memberjunction/ng-dashboard-viewer';
import {
  JOURNAL_ENTRY_APPROVALS_QUEUE_WIDGET_CLASS,
  JournalEntryApprovalsQueueWidgetComponent,
  LoadJournalEntryApprovalsQueueWidget,
  SummarizeApprovalsQueue,
  type ApprovalQueueEntryRow,
} from '../lib/widgets/journal-entry-approvals-queue-widget.component';
import {
  BATCH_DISPATCH_STATUS_WIDGET_CLASS,
  BatchDispatchStatusWidgetComponent,
  LoadBatchDispatchStatusWidget,
  SummarizeBatchDispatchStatus,
  type DispatchStatusBatchRow,
} from '../lib/widgets/batch-dispatch-status-widget.component';
import {
  CHART_OF_ACCOUNTS_SUMMARY_WIDGET_CLASS,
  ChartOfAccountsSummaryWidgetComponent,
  LoadChartOfAccountsSummaryWidget,
  SummarizeChartOfAccounts,
  type ChartOfAccountsRow,
} from '../lib/widgets/chart-of-accounts-summary-widget.component';
import {
  RECENT_JOURNAL_ENTRY_BATCHES_WIDGET_CLASS,
  LoadRecentJournalEntryBatchesWidget,
  RecentJournalEntryBatchesWidgetComponent,
  SummarizeRecentBatches,
  type RecentJournalEntryBatchRow,
} from '../lib/widgets/recent-journal-entry-batches-widget.component';
import {
  FINANCE_EXCEPTIONS_QUEUE_WIDGET_CLASS,
  FinanceExceptionsQueueWidgetComponent,
  LoadFinanceExceptionsQueueWidget,
  SummarizeFinanceExceptions,
  type FinanceExceptionWidgetRow,
} from '../lib/widgets/finance-exceptions-queue-widget.component';
import {
  NormalizeWidgetCalendarDay,
  ToFiniteAmount,
  type WidgetCompanyCurrencyRow,
} from '../lib/widgets/accounting-widget.utils';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const PKG_ROOT = join(HERE, '..', '..');
const REPO_ROOT = join(PKG_ROOT, '..', '..');
const WIDGET_DIR = join(PKG_ROOT, 'src', 'lib', 'widgets');

interface MetadataComponentEntry {
  fields: {
    Name: string;
    Namespace: string;
    Version: string;
    Title: string;
    Description: string;
    Type: string;
    Status: string;
    ApprovalStatus: string;
    ExecutionMode: string;
    DriverClass: string;
    Icon: string;
    Category: string;
    SupportedSurfaces: string;
    Specification: {
      name: string;
      driverClass: string;
      type: string;
      supportedSurfaces: string[];
    };
  };
  primaryKey: { ID: string };
}

interface ApplicationMetadataFile {
  relatedEntities: {
    'MJ: Components': MetadataComponentEntry[];
  };
}

const NEW_WIDGETS = [
  {
    key: JOURNAL_ENTRY_APPROVALS_QUEUE_WIDGET_CLASS,
    loader: LoadJournalEntryApprovalsQueueWidget,
    component: JournalEntryApprovalsQueueWidgetComponent,
    fileBase: 'journal-entry-approvals-queue-widget.component',
    icon: 'fa-solid fa-user-check',
  },
  {
    key: BATCH_DISPATCH_STATUS_WIDGET_CLASS,
    loader: LoadBatchDispatchStatusWidget,
    component: BatchDispatchStatusWidgetComponent,
    fileBase: 'batch-dispatch-status-widget.component',
    icon: 'fa-solid fa-paper-plane',
  },
  {
    key: CHART_OF_ACCOUNTS_SUMMARY_WIDGET_CLASS,
    loader: LoadChartOfAccountsSummaryWidget,
    component: ChartOfAccountsSummaryWidgetComponent,
    fileBase: 'chart-of-accounts-summary-widget.component',
    icon: 'fa-solid fa-sitemap',
  },
  {
    key: RECENT_JOURNAL_ENTRY_BATCHES_WIDGET_CLASS,
    loader: LoadRecentJournalEntryBatchesWidget,
    component: RecentJournalEntryBatchesWidgetComponent,
    fileBase: 'recent-journal-entry-batches-widget.component',
    icon: 'fa-solid fa-layer-group',
  },
  {
    key: FINANCE_EXCEPTIONS_QUEUE_WIDGET_CLASS,
    loader: LoadFinanceExceptionsQueueWidget,
    component: FinanceExceptionsQueueWidgetComponent,
    fileBase: 'finance-exceptions-queue-widget.component',
    icon: 'fa-solid fa-triangle-exclamation',
  },
] as const;

const SAMPLE_PROFILES: WidgetCompanyCurrencyRow[] = [
  { ID: '11111111-1111-1111-1111-111111111111', FunctionalCurrencyCode: 'USD' },
  { ID: '22222222-2222-2222-2222-222222222222', FunctionalCurrencyCode: 'EUR' },
];

describe('Accounting Dashboard Widgets (Discovery, Metadata & Rollups)', () => {
  it('registers all 5 new widgets under BaseDashboardPart and matches metadata/applications JSON', () => {
    const appMeta = JSON.parse(
      readFileSync(join(REPO_ROOT, 'metadata/applications/.bizapps-accounting-application.json'), 'utf8'),
    ) as ApplicationMetadataFile;
    const components = appMeta.relatedEntities['MJ: Components'];
    const publicApi = readFileSync(join(PKG_ROOT, 'src/public-api.ts'), 'utf8');

    const ids = new Set<string>();
    for (const entry of components) {
      expect(entry.primaryKey.ID).toMatch(/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/);
      expect(ids.has(entry.primaryKey.ID)).toBe(false);
      ids.add(entry.primaryKey.ID);
    }

    const compiled = DiscoverCompiledWidgets(BaseDashboardPart);

    for (const widget of NEW_WIDGETS) {
      widget.loader();

      const registration = MJGlobal.Instance.ClassFactory.GetRegistration(BaseDashboardPart, widget.key);
      expect(registration).toBeDefined();
      expect(registration?.SubClass).toBe(widget.component);

      const discovery = widget.component.WidgetDiscoveryMetadata;
      expect(discovery.WidgetId).toBe(widget.key);
      expect(discovery.Name).toBe(widget.key);
      expect(discovery.Kind).toBe('compiled-angular');
      expect(discovery.CompiledWidgetClassName).toBe(widget.key);
      expect(discovery.Icon).toBe(widget.icon);
      expect(discovery.SupportedSurfaces).toEqual(['home', 'dashboard', 'desktop-widget']);
      expect(discovery.SettingsSchema?.type).toBe('object');

      const foundCompiled = compiled.find((c) => c.CompiledWidgetClassName === widget.key);
      expect(foundCompiled).toBeDefined();

      const metaEntry = components.find((c) => c.fields.Name === widget.key);
      expect(metaEntry, `Missing MJ: Components metadata for ${widget.key}`).toBeDefined();
      expect(metaEntry?.fields.Type).toBe('Widget');
      expect(metaEntry?.fields.Status).toBe('Published');
      expect(metaEntry?.fields.ApprovalStatus).toBe('Approved');
      expect(metaEntry?.fields.ExecutionMode).toBe('Compiled');
      expect(metaEntry?.fields.DriverClass).toBe(widget.key);
      expect(metaEntry?.fields.Icon).toBe(widget.icon);
      expect(metaEntry?.fields.SupportedSurfaces).toBe('home,dashboard,desktop-widget');
      expect(metaEntry?.fields.Specification.driverClass).toBe(widget.key);
      expect(metaEntry?.fields.Specification.type).toBe('widget');
      expect(metaEntry?.fields.Specification.supportedSurfaces).toEqual(['home', 'dashboard', 'desktop-widget']);

      expect(publicApi).toContain(widget.component.name);
      expect(publicApi).toContain(`${widget.loader.name}()`);
    }
  });

  it('enforces UI primitives, RunView simple reads, zero-any, no unknown, no .Get()/.Set(), and semantic CSS tokens', () => {
    const utilsTs = readFileSync(join(WIDGET_DIR, 'accounting-widget.utils.ts'), 'utf8');
    expect(utilsTs).not.toMatch(/:\s*any\b|\bas\s+any\b|<any>/);
    expect(utilsTs).not.toMatch(/\bunknown\b/);
    expect(utilsTs).not.toMatch(/\.\s*(Get|Set)\s*\(/);
    expect(utilsTs).not.toMatch(/\blocalStorage\b|\bsessionStorage\b/);

    for (const widget of NEW_WIDGETS) {
      const ts = readFileSync(join(WIDGET_DIR, `${widget.fileBase}.ts`), 'utf8');
      const html = readFileSync(join(WIDGET_DIR, `${widget.fileBase}.html`), 'utf8');
      const css = readFileSync(join(WIDGET_DIR, `${widget.fileBase}.css`), 'utf8');

      expect(ts).toContain("from '@memberjunction/ui-primitives-core/angular'");
      expect(ts).not.toContain("from '@memberjunction/ng-ui-components'");
      expect(ts).toContain('RunView.FromMetadataProvider');
      expect(ts).toContain("ResultType: 'simple'");
      expect(ts).toContain(`@RegisterClass(BaseDashboardPart, '${widget.key}')`);
      expect(ts).not.toMatch(/:\s*any\b|\bas\s+any\b|<any>/);
      expect(ts).not.toMatch(/\bunknown\b/);
      expect(ts).not.toMatch(/\.\s*(Get|Set)\s*\(/);
      expect(ts).not.toMatch(/\blocalStorage\b|\bsessionStorage\b/);
      expect(ts).not.toMatch(/\bfa-(light|thin|duotone|sharp)\b/);

      for (const tag of ['<mj-card', '<mj-surface', '<mj-stat-tile', '<mj-badge', '<mj-row']) {
        expect(html).toContain(tag);
      }
      expect(html).not.toMatch(/\bfa-(light|thin|duotone|sharp)\b/);
      expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(/);

      expect(css).toContain('var(--mj-');
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(/);
    }
  });

  it('normalizes shared helper values cleanly', () => {
    expect(NormalizeWidgetCalendarDay('2026-12-01T15:30:00Z')).toBe('2026-12-01');
    expect(NormalizeWidgetCalendarDay(new Date('2026-12-02T00:00:00.000Z'))).toBe('2026-12-02');
    expect(NormalizeWidgetCalendarDay('bad')).toBeNull();
    expect(ToFiniteAmount(42.5)).toBe(42.5);
    expect(ToFiniteAmount(Number.NaN)).toBe(0);
    expect(ToFiniteAmount(null)).toBe(0);
  });

  it('summarizes JournalEntryApprovalsQueue with manual filter and anomaly risk sorting', () => {
    const entries: ApprovalQueueEntryRow[] = [
      {
        ID: 'e1',
        EntryNumber: 'JE-1001',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        Company: 'Northwind Holdings',
        EffectiveDate: '2026-11-10',
        EntryType: 'Manual',
        Status: 'Pending',
        Description: 'Accrued bonus adjustment',
        TotalDebitAmount: 15000,
        LineCount: 2,
        PredictedAnomalyRiskBand: 'Low',
      },
      {
        ID: 'e2',
        EntryNumber: 'JE-1002',
        CompanyID: '22222222-2222-2222-2222-222222222222',
        Company: 'Alpine Ops',
        EffectiveDate: '2026-11-20',
        EntryType: 'Manual',
        Status: 'Pending',
        Description: 'Year-end reserve true-up',
        TotalDebitAmount: 42000,
        LineCount: 4,
        PredictedAnomalyRiskBand: 'High',
      },
      {
        ID: 'e3',
        EntryNumber: 'JE-1003',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        Company: 'Northwind Holdings',
        EffectiveDate: '2026-11-05',
        EntryType: 'Invoice',
        Status: 'Pending',
        Description: 'Automated AR posting',
        TotalDebitAmount: 8000,
        LineCount: 2,
        PredictedAnomalyRiskBand: null,
      },
      {
        ID: 'e4',
        EntryNumber: 'JE-1004',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        Company: 'Northwind Holdings',
        EffectiveDate: '2026-11-01',
        EntryType: 'Manual',
        Status: 'GLPosted',
        Description: 'Already posted',
        TotalDebitAmount: 9000,
        LineCount: 2,
      },
    ];

    const manualSummary = SummarizeApprovalsQueue(entries, SAMPLE_PROFILES, { manualOnly: true, maxItems: 5 });
    expect(manualSummary.TotalPendingCount).toBe(3);
    expect(manualSummary.ManualPendingCount).toBe(2);
    expect(manualSummary.HighRiskCount).toBe(1);
    expect(manualSummary.HealthTone).toBe('error');
    expect(manualSummary.BadgeLabel).toBe('High Risk');
    expect(manualSummary.Items[0].EntryNumber).toBe('JE-1002');
    expect(manualSummary.Items[0].CurrencyCode).toBe('EUR');
    expect(manualSummary.Items[1].EntryNumber).toBe('JE-1001');

    const allSummary = SummarizeApprovalsQueue(entries, SAMPLE_PROFILES, { manualOnly: false, maxItems: 2 });
    expect(allSummary.Items).toHaveLength(2);
    expect(allSummary.TotalAmount).toBe(65000);
  });

  it('summarizes BatchDispatchStatus by urgency and excludes cancelled/archived batches', () => {
    const batches: DispatchStatusBatchRow[] = [
      {
        ID: 'b1',
        JournalEntryBatchNumber: 'B-001',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        Company: 'Northwind Holdings',
        PostingDate: '2026-11-15',
        BatchedAt: '2026-11-15T10:00:00Z',
        TargetSystem: 'BusinessCentral',
        Status: 'Posted',
        TotalEntries: 10,
        TotalDebits: 50000,
        TotalCredits: 50000,
      },
      {
        ID: 'b2',
        JournalEntryBatchNumber: 'B-002',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        Company: 'Northwind Holdings',
        PostingDate: '2026-11-18',
        BatchedAt: '2026-11-18T10:00:00Z',
        TargetSystem: 'NetSuite',
        Status: 'Approved',
        TotalEntries: 5,
        TotalDebits: 12000,
        TotalCredits: 12000,
      },
      {
        ID: 'b3',
        JournalEntryBatchNumber: 'B-003',
        CompanyID: '22222222-2222-2222-2222-222222222222',
        Company: 'Alpine Ops',
        PostingDate: '2026-11-19',
        BatchedAt: '2026-11-19T10:00:00Z',
        TargetSystem: 'Xero',
        Status: 'Failed',
        TotalEntries: 3,
        TotalDebits: 7500,
        TotalCredits: 7500,
        ErrorMessage: 'Period locked in ERP',
        SendAttemptCount: 2,
      },
      {
        ID: 'b4',
        JournalEntryBatchNumber: 'B-004',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        TargetSystem: 'QuickBooks',
        Status: 'Cancelled',
        TotalDebits: 99999,
      },
    ];

    const summary = SummarizeBatchDispatchStatus(batches, SAMPLE_PROFILES, 5);
    expect(summary.FailedCount).toBe(1);
    expect(summary.ApprovedCount).toBe(1);
    expect(summary.PostedCount).toBe(1);
    expect(summary.ActiveCount).toBe(2);
    expect(summary.TotalActiveDebits).toBe(19500);
    expect(summary.HealthTone).toBe('error');
    expect(summary.BadgeLabel).toBe('Attention');
    expect(summary.Batches[0].BatchNumber).toBe('B-003');
    expect(summary.Batches[1].BatchNumber).toBe('B-002');
    expect(summary.Batches[2].BatchNumber).toBe('B-001');
  });

  it('summarizes ChartOfAccounts across all 5 generated account types', () => {
    const accounts: ChartOfAccountsRow[] = [
      { ID: 'a1', CompanyID: '1', Code: '1000', Name: 'Cash', AccountType: 'Asset', IsActive: true, IsControlAccount: false },
      { ID: 'a2', CompanyID: '1', Code: '1200', Name: 'AR Control', AccountType: 'Asset', ParentGLAccountID: 'a1', IsActive: true, IsControlAccount: true },
      { ID: 'a3', CompanyID: '1', Code: '2000', Name: 'AP', AccountType: 'Liability', IsActive: true, IsControlAccount: true },
      { ID: 'a4', CompanyID: '1', Code: '4000', Name: 'Revenue', AccountType: 'Revenue', IsActive: false, IsControlAccount: false },
      { ID: 'a5', CompanyID: '1', Code: '5000', Name: 'Rent', AccountType: 'Expense', IsActive: true, IsControlAccount: false },
    ];

    const activeOnly = SummarizeChartOfAccounts(accounts, false);
    expect(activeOnly.ActiveAccounts).toBe(4);
    expect(activeOnly.InactiveAccounts).toBe(1);
    expect(activeOnly.ControlAccounts).toBe(2);
    expect(activeOnly.RootAccounts).toBe(3);
    expect(activeOnly.TotalAccounts).toBe(4);
    expect(activeOnly.ByType.map((t) => t.AccountType)).toEqual([
      'Asset',
      'Liability',
      'Equity',
      'Revenue',
      'Expense',
    ]);
    expect(activeOnly.ByType[0].ActiveCount).toBe(2);
    expect(activeOnly.ByType[0].SharePercent).toBe(50);

    const withInactive = SummarizeChartOfAccounts(accounts, true);
    expect(withInactive.TotalAccounts).toBe(5);
    expect(withInactive.ByType[3].TotalCount).toBe(1);
  });

  it('summarizes RecentJournalEntryBatches with scope filters and out-of-balance detection', () => {
    const batches: RecentJournalEntryBatchRow[] = [
      {
        ID: 'r1',
        JournalEntryBatchNumber: 'RB-100',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        Company: 'Northwind Holdings',
        PostingDate: '2026-11-10',
        BatchedAt: '2026-11-10T09:00:00Z',
        TargetSystem: 'BusinessCentral',
        Status: 'Posted',
        TotalEntries: 6,
        TotalDebits: 10000,
        TotalCredits: 10000,
      },
      {
        ID: 'r2',
        JournalEntryBatchNumber: 'RB-101',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        Company: 'Northwind Holdings',
        PostingDate: '2026-11-12',
        BatchedAt: '2026-11-12T09:00:00Z',
        TargetSystem: 'NetSuite',
        Status: 'Pending',
        TotalEntries: 2,
        TotalDebits: 4000,
        TotalCredits: 3900,
      },
    ];

    const all = SummarizeRecentBatches(batches, SAMPLE_PROFILES, { maxBatches: 5, statusFilter: 'All' });
    expect(all.BatchCount).toBe(2);
    expect(all.TotalEntries).toBe(8);
    expect(all.OutOfBalanceCount).toBe(1);
    expect(all.HealthTone).toBe('error');
    expect(all.BadgeLabel).toBe('Needs Review');
    expect(all.Batches[0].BatchNumber).toBe('RB-101');

    const postedOnly = SummarizeRecentBatches(batches, SAMPLE_PROFILES, { maxBatches: 5, statusFilter: 'Posted' });
    expect(postedOnly.BatchCount).toBe(1);
    expect(postedOnly.HealthTone).toBe('success');
    expect(postedOnly.BadgeLabel).toBe('Balanced');
  });

  it('summarizes FinanceExceptionsQueue prioritizing Open over Reviewed and Corrected', () => {
    const exceptions: FinanceExceptionWidgetRow[] = [
      {
        ID: 'x1',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        Company: 'Northwind Holdings',
        FinanceExceptionType: 'Duplicate Invoice',
        Amount: 1200,
        ExceptionDate: '2026-11-20',
        DetectedAt: '2026-11-20T08:00:00Z',
        Summary: 'Duplicate billing detected',
        Status: 'Reviewed',
      },
      {
        ID: 'x2',
        CompanyID: '22222222-2222-2222-2222-222222222222',
        Company: 'Alpine Ops',
        FinanceExceptionType: 'Unbalanced Batch',
        Amount: 4500,
        ExceptionDate: '2026-11-18',
        DetectedAt: '2026-11-18T12:00:00Z',
        Summary: 'Batch debit/credit mismatch',
        Status: 'Open',
      },
      {
        ID: 'x3',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        FinanceExceptionType: 'Tax Variance',
        Amount: 300,
        ExceptionDate: '2026-11-01',
        Status: 'Corrected',
      },
    ];

    const summary = SummarizeFinanceExceptions(exceptions, SAMPLE_PROFILES, 5);
    expect(summary.OpenCount).toBe(1);
    expect(summary.ReviewedCount).toBe(1);
    expect(summary.CorrectedCount).toBe(1);
    expect(summary.OpenExposureAmount).toBe(4500);
    expect(summary.HealthTone).toBe('error');
    expect(summary.BadgeLabel).toBe('Open');
    expect(summary.Items[0].ExceptionID).toBe('x2');
    expect(summary.Items[0].CurrencyCode).toBe('EUR');
    expect(summary.Items[1].ExceptionID).toBe('x1');
    expect(summary.Items[2].ExceptionID).toBe('x3');
  });
});
