import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { EntityInfo, IMetadataProvider, RunView, UserInfo, type RunViewParams } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { BaseDashboardPart, CompiledWidgetComponentInstance } from '@memberjunction/ng-dashboard-viewer';
import { NavigationService } from '@memberjunction/ng-shared';
import { LoadBizAppsAccountingClient } from '../../public-api';
import { stubEntityInfo } from '../../__tests__/support/entity-stubs';
import { viewResult } from '../../__tests__/support/business-clock';
import {
  JournalEntryApprovalsQueueWidgetComponent,
  type ApprovalQueueEntryRow,
} from './journal-entry-approvals-queue-widget.component';
import {
  BatchDispatchStatusWidgetComponent,
  type DispatchStatusBatchRow,
} from './batch-dispatch-status-widget.component';
import {
  ChartOfAccountsSummaryWidgetComponent,
  type ChartOfAccountsRow,
} from './chart-of-accounts-summary-widget.component';
import {
  RecentJournalEntryBatchesWidgetComponent,
  type RecentJournalEntryBatchRow,
} from './recent-journal-entry-batches-widget.component';
import {
  FinanceExceptionsQueueWidgetComponent,
  type FinanceExceptionWidgetRow,
} from './finance-exceptions-queue-widget.component';

const ENTITY_PROFILES = 'MJ_BizApps_Accounting: Accounting Company Profiles';
const ENTITY_BATCHES = 'MJ_BizApps_Accounting: Journal Entry Batches';
const ENTITY_ENTRIES = 'MJ_BizApps_Accounting: Journal Entries';
const ENTITY_GL_ACCOUNTS = 'MJ_BizApps_Accounting: GL Accounts';
const ENTITY_FINANCE_EXCEPTIONS = 'MJ_BizApps_Accounting: Finance Exceptions';

function createProvider(canRead = true): IMetadataProvider {
  const user = new UserInfo();
  user.ID = '00000000-0000-0000-0000-0000000000a1';

  const makeInfo = (name: string, fields: string[]): EntityInfo => {
    const info = stubEntityInfo(name, fields);
    vi.spyOn(info, 'GetUserPermisions').mockReturnValue({
      CanRead: canRead,
      CanCreate: false,
      CanUpdate: false,
      CanDelete: false,
    } as ReturnType<EntityInfo['GetUserPermisions']>);
    return info;
  };

  const catalog = [
    makeInfo(ENTITY_PROFILES, ['ID', 'FunctionalCurrencyCode']),
    makeInfo(ENTITY_BATCHES, ['ID', 'JournalEntryBatchNumber', 'CompanyID', 'Status']),
    makeInfo(ENTITY_ENTRIES, ['ID', 'EntryNumber', 'CompanyID', 'Status']),
    makeInfo(ENTITY_GL_ACCOUNTS, ['ID', 'CompanyID', 'AccountType']),
    makeInfo(ENTITY_FINANCE_EXCEPTIONS, ['ID', 'CompanyID', 'Status']),
  ];

  const provider: Pick<IMetadataProvider, 'CurrentUser' | 'Entities' | 'EntityByName'> = {
    CurrentUser: user,
    Entities: catalog,
    EntityByName: (name: string) => catalog.find((e) => e.Name === name),
  };
  return provider as never;
}

describe('Accounting Dashboard Widgets (DOM + ClassFactory)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('retains all 5 new @RegisterClass(BaseDashboardPart) registrations via LoadBizAppsAccountingClient()', () => {
    LoadBizAppsAccountingClient();

    for (const [key, cls] of [
      ['JournalEntryApprovalsQueueWidget', JournalEntryApprovalsQueueWidgetComponent],
      ['BatchDispatchStatusWidget', BatchDispatchStatusWidgetComponent],
      ['ChartOfAccountsSummaryWidget', ChartOfAccountsSummaryWidgetComponent],
      ['RecentJournalEntryBatchesWidget', RecentJournalEntryBatchesWidgetComponent],
      ['FinanceExceptionsQueueWidget', FinanceExceptionsQueueWidgetComponent],
    ] as const) {
      const reg = MJGlobal.Instance.ClassFactory.GetRegistration(BaseDashboardPart, key);
      expect(reg?.SubClass).toBe(cls);
    }
  });

  it('renders JournalEntryApprovalsQueueWidget with UI primitives and upward onOpenRecord', async () => {
    const entries: ApprovalQueueEntryRow[] = [
      {
        ID: 'e-1',
        EntryNumber: 'JE-2001',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        Company: 'Northwind Holdings',
        EffectiveDate: '2026-11-22',
        EntryType: 'Manual',
        Status: 'Pending',
        Description: 'Revenue accrual',
        TotalDebitAmount: 18500,
        LineCount: 2,
        PredictedAnomalyRiskBand: 'High',
      },
    ];
    vi.spyOn(RunView.prototype, 'RunViews').mockImplementation(async (params: RunViewParams[]) => {
      expect(params.every((p) => p.ResultType === 'simple')).toBe(true);
      return [viewResult(entries), viewResult([{ ID: '11111111-1111-1111-1111-111111111111', FunctionalCurrencyCode: 'USD' }])];
    });

    const onOpenRecord = vi.fn();
    const hostProps: NonNullable<CompiledWidgetComponentInstance['WidgetHostProps']> = {
      componentRole: 'widget',
      surface: 'home',
      placementId: 'home-je-approvals',
      sizeClass: 'md',
      hostContext: {},
      userSettings: {},
      onOpenRecord,
      onInvokeAction: vi.fn(async () => ({ success: true })),
      onNotify: vi.fn(),
      onSaveUserSettings: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [JournalEntryApprovalsQueueWidgetComponent],
      providers: [{ provide: NavigationService, useValue: { OpenEntityRecord: vi.fn(), OpenNavItemByName: vi.fn() } }],
    }).compileComponents();

    const fixture = TestBed.createComponent(JournalEntryApprovalsQueueWidgetComponent);
    fixture.componentInstance.Provider = createProvider();
    fixture.componentInstance.WidgetHostProps = hostProps;
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Journal Entry Approvals');
    expect(el.textContent).toContain('JE-2001');
    expect(el.textContent).toContain('$18,500');
    expect(el.querySelectorAll('mj-stat-tile').length).toBe(3);

    fixture.componentInstance.OnOpenEntry(fixture.componentInstance.Summary.Items[0]);
    expect(onOpenRecord).toHaveBeenCalledWith({
      entityName: ENTITY_ENTRIES,
      primaryKey: [{ fieldName: 'ID', value: 'e-1' }],
      openMode: 'default',
    });
  });

  it('renders BatchDispatchStatusWidget in compact desktop-widget mode', async () => {
    const batches: DispatchStatusBatchRow[] = [
      {
        ID: 'b-1',
        JournalEntryBatchNumber: 'BATCH-900',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        Company: 'Northwind Holdings',
        PostingDate: '2026-11-25',
        BatchedAt: '2026-11-25T10:00:00Z',
        TargetSystem: 'BusinessCentral',
        Status: 'Failed',
        TotalEntries: 4,
        TotalDebits: 12000,
        TotalCredits: 12000,
        ErrorMessage: 'Auth token expired',
      },
    ];
    vi.spyOn(RunView.prototype, 'RunViews').mockResolvedValue([
      viewResult(batches),
      viewResult([{ ID: '11111111-1111-1111-1111-111111111111', FunctionalCurrencyCode: 'USD' }]),
    ]);

    await TestBed.configureTestingModule({
      imports: [BatchDispatchStatusWidgetComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(BatchDispatchStatusWidgetComponent);
    fixture.componentInstance.Provider = createProvider();
    fixture.componentInstance.WidgetHostProps = {
      componentRole: 'widget',
      surface: 'desktop-widget',
      placementId: 'desktop-dispatch',
      sizeClass: 'sm',
      hostContext: { isCompact: true },
      userSettings: {},
      onOpenRecord: vi.fn(),
      onInvokeAction: vi.fn(async () => ({ success: true })),
      onNotify: vi.fn(),
      onSaveUserSettings: vi.fn(),
    };
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.bdsw-widget--compact')).not.toBeNull();
    expect(el.textContent).toContain('Batch Dispatch Status');
    expect(el.textContent).toContain('BATCH-900');
    expect(el.textContent).toContain('Attention');
  });

  it('renders ChartOfAccountsSummaryWidget breakdown and handles restricted user gracefully', async () => {
    const accounts: ChartOfAccountsRow[] = [
      { ID: 'a-1', CompanyID: '1', Code: '1000', Name: 'Cash', AccountType: 'Asset', IsActive: true, IsControlAccount: false },
      { ID: 'a-2', CompanyID: '1', Code: '2000', Name: 'AP', AccountType: 'Liability', IsActive: true, IsControlAccount: true },
    ];
    vi.spyOn(RunView.prototype, 'RunViews').mockResolvedValue([viewResult(accounts)]);

    await TestBed.configureTestingModule({
      imports: [ChartOfAccountsSummaryWidgetComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(ChartOfAccountsSummaryWidgetComponent);
    fixture.componentInstance.Provider = createProvider(true);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Chart of Accounts');
    expect(el.textContent).toContain('Asset');
    expect(el.textContent).toContain('Liability');
    expect(el.textContent).toContain('Configured');

    const restricted = TestBed.createComponent(ChartOfAccountsSummaryWidgetComponent);
    restricted.componentInstance.Provider = createProvider(false);
    restricted.detectChanges();
    await vi.waitFor(() => expect(restricted.componentInstance.IsLoading).toBe(false));
    restricted.detectChanges();
    expect((restricted.nativeElement as HTMLElement).textContent).toContain(
      'No GL accounts found for the selected scope.',
    );
  });

  it('renders RecentJournalEntryBatchesWidget and error alert on failure', async () => {
    const batches: RecentJournalEntryBatchRow[] = [
      {
        ID: 'r-1',
        JournalEntryBatchNumber: 'RB-777',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        Company: 'Northwind Holdings',
        PostingDate: '2026-11-28',
        BatchedAt: '2026-11-28T11:00:00Z',
        TargetSystem: 'NetSuite',
        Status: 'Posted',
        TotalEntries: 3,
        TotalDebits: 5000,
        TotalCredits: 5000,
      },
    ];
    vi.spyOn(RunView.prototype, 'RunViews')
      .mockResolvedValueOnce([
        viewResult(batches),
        viewResult([{ ID: '11111111-1111-1111-1111-111111111111', FunctionalCurrencyCode: 'USD' }]),
      ])
      .mockResolvedValueOnce([
        { Success: false, Results: [], RowCount: 0, TotalRowCount: 0, ExecutionTime: 0, ErrorMessage: 'Batch query failed' },
      ]);

    await TestBed.configureTestingModule({
      imports: [RecentJournalEntryBatchesWidgetComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(RecentJournalEntryBatchesWidgetComponent);
    fixture.componentInstance.Provider = createProvider(true);
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('RB-777');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Balanced');

    await fixture.componentInstance.loadContent();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent).toContain('Batch query failed');
  });

  it('renders FinanceExceptionsQueueWidget with open exposure and record drill-down', async () => {
    const exceptions: FinanceExceptionWidgetRow[] = [
      {
        ID: 'x-1',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        Company: 'Northwind Holdings',
        FinanceExceptionType: 'Cutoff Variance',
        Amount: 2750,
        ExceptionDate: '2026-11-26',
        DetectedAt: '2026-11-26T09:00:00Z',
        Summary: 'Late invoice posted after cutoff',
        Status: 'Open',
      },
    ];
    vi.spyOn(RunView.prototype, 'RunViews').mockResolvedValue([
      viewResult(exceptions),
      viewResult([{ ID: '11111111-1111-1111-1111-111111111111', FunctionalCurrencyCode: 'USD' }]),
    ]);

    const onOpenRecord = vi.fn();
    await TestBed.configureTestingModule({
      imports: [FinanceExceptionsQueueWidgetComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(FinanceExceptionsQueueWidgetComponent);
    fixture.componentInstance.Provider = createProvider(true);
    fixture.componentInstance.WidgetHostProps = {
      componentRole: 'widget',
      surface: 'dashboard',
      placementId: 'dash-exceptions',
      sizeClass: 'md',
      hostContext: {},
      userSettings: {},
      onOpenRecord,
      onInvokeAction: vi.fn(async () => ({ success: true })),
      onNotify: vi.fn(),
      onSaveUserSettings: vi.fn(),
    };
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Finance Exceptions');
    expect(el.textContent).toContain('Late invoice posted after cutoff');
    expect(el.textContent).toContain('$2,750');

    fixture.componentInstance.OnOpenException(fixture.componentInstance.Summary.Items[0]);
    expect(onOpenRecord).toHaveBeenCalledWith({
      entityName: ENTITY_FINANCE_EXCEPTIONS,
      primaryKey: [{ fieldName: 'ID', value: 'x-1' }],
      openMode: 'default',
    });
  });
});
