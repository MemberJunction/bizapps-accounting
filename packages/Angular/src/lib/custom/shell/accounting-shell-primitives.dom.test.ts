import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA, type Type } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RunView, type RunViewParams } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { BaseResourceComponent } from '@memberjunction/ng-shared';
import {
  MJBadgeComponent,
  MJCardBodyDirective,
  MJCardComponent,
  MJCardHeaderDirective,
  MJMetricComponent,
  MJRowComponent,
  MJRowContentDirective,
  MJRowLeadingDirective,
  MJRowTrailingDirective,
  MJStatTileComponent,
  MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import {
  MJAlertComponent,
  MJButtonDirective,
  MJEmptyStateComponent,
  MJLeftNavContentComponent,
  MJPageBodyComponent,
  MJPageBodyInteriorComponent,
  MJPageHeaderComponent,
  MJPageHeaderInteriorComponent,
  MJPageLayoutComponent,
} from '@memberjunction/ng-ui-components';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { AccountsCategoryComponent } from './accounts-category.component';
import { AccountsCategoryResourceComponent, LoadAccountsCategoryResource } from './accounts-category-resource.component';
import { BatchesCategoryComponent } from './batches-category.component';
import { BatchesCategoryResourceComponent, LoadBatchesCategoryResource } from './batches-category-resource.component';
import { ReportsCategoryComponent } from './reports-category.component';
import { ReportsCategoryResourceComponent, LoadReportsCategoryResource } from './reports-category-resource.component';
import { JournalEntriesCategoryComponent } from './journal-entries-category.component';
import { JournalEntriesCategoryResourceComponent, LoadJournalEntriesCategoryResource } from './journal-entries-category-resource.component';
import { ConfigurationCategoryResourceComponent, LoadConfigurationCategoryResource } from './configuration-category-resource.component';
import { AccountingOverviewResourceComponent, LoadAccountingOverviewResource } from '../resources/accounting-overview-resource.component';
import { BatchesResourceComponent, LoadBatchesResource } from '../resources/batches-resource.component';
import { JournalEntriesResourceComponent, LoadJournalEntriesResource } from '../resources/journal-entries-resource.component';
import { JournalEntryBatchesDashboardPageComponent } from './pages/journal-entry-batches-dashboard.page';
import { AllBatchesPageComponent } from './pages/all-batches.page';
import { AllJournalEntriesPageComponent } from './pages/all-journal-entries.page';
import { ERPSyncPageComponent } from './pages/erp-sync.page';
import { JEApprovalsPageComponent } from './pages/je-approvals.page';
import { ShellPagePendingComponent } from './pages/shell-page-pending.component';
import { PageRefreshService } from '../../transfer-pending/shell-refresh/page-refresh.service';
import { CompanyScopeService } from '../shared/company-scope.service';
import { AccountingEngineBase } from '@mj-biz-apps/accounting-engine-base';
import { stubbedReadsProvider, viewResult } from '../../../__tests__/support/business-clock';
import { installStubProvider, stubEntityInfo } from '../../../__tests__/support/entity-stubs';

describe('Accounting Shell UI Primitives Composition (DOM)', () => {
  beforeEach(() => {
    installStubProvider([
      stubEntityInfo('MJ_BizApps_Accounting: Journal Entries', ['ID', 'EntryType']),
      stubEntityInfo('MJ_BizApps_Accounting: Journal Entry Batches', ['ID', 'Status']),
    ]);
    vi.spyOn(CompanyScopeService.prototype, 'Load').mockResolvedValue(undefined);
    vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue(viewResult([], 0));
    vi.spyOn(RunView.prototype, 'RunViews').mockImplementation(async (params: RunViewParams[]) =>
      params.map(() => viewResult([], 0)),
    );
  });

  it('retains BaseResourceComponent ClassFactory registrations for all category shells', () => {
    LoadAccountsCategoryResource();
    LoadBatchesCategoryResource();
    LoadReportsCategoryResource();
    LoadJournalEntriesCategoryResource();
    LoadConfigurationCategoryResource();
    LoadAccountingOverviewResource();
    LoadBatchesResource();
    LoadJournalEntriesResource();
    void AccountsCategoryResourceComponent;
    void BatchesCategoryResourceComponent;
    void ReportsCategoryResourceComponent;
    void JournalEntriesCategoryResourceComponent;
    void ConfigurationCategoryResourceComponent;
    void AccountingOverviewResourceComponent;
    void BatchesResourceComponent;
    void JournalEntriesResourceComponent;

    for (const driverClass of [
      'AccountsCategoryResource',
      'BatchesCategoryResource',
      'ReportsCategoryResource',
      'JournalEntriesCategoryResource',
      'ConfigurationCategoryResource',
      'AccountingOverviewResource',
      'BatchesResource',
      'JournalEntriesResource',
    ]) {
      expect(
        MJGlobal.Instance.ClassFactory.GetRegistration(BaseResourceComponent, driverClass),
        `Missing BaseResourceComponent registration for ${driverClass}`,
      ).toBeDefined();
    }
  });

  it('renders ShellPagePendingComponent with <mj-card> and <mj-badge>', async () => {
    await TestBed.configureTestingModule({
      imports: [ShellPagePendingComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(ShellPagePendingComponent);
    fixture.componentRef.setInput('PageName', 'Trial balance (AR)');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('mj-card')).not.toBeNull();
    expect(el.querySelector('mj-badge')?.textContent?.trim()).toBe('Planned');
    expect(el.querySelector('mj-empty-state')).not.toBeNull();
  });

  it('renders ReportsCategoryComponent with <mj-page-layout>, <mj-surface>, <mj-card>, <mj-row>, and <mj-badge> and switches report on row activation', async () => {
    await TestBed.configureTestingModule({
      declarations: [ReportsCategoryComponent],
      imports: [
        CommonModule,
        SharedGenericModule,
        MJPageLayoutComponent,
        MJPageHeaderComponent,
        MJPageBodyComponent,
        MJPageBodyInteriorComponent,
        MJLeftNavContentComponent,
        MJSurfaceComponent,
        MJCardComponent,
        MJCardHeaderDirective,
        MJCardBodyDirective,
        MJRowComponent,
        MJRowContentDirective,
        MJRowTrailingDirective,
        MJBadgeComponent,
        ShellPagePendingComponent,
      ],
      providers: [PageRefreshService],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    const fixture = TestBed.createComponent(ReportsCategoryComponent);
    fixture.componentRef.setInput('Provider', stubbedReadsProvider());
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('mj-page-layout')).not.toBeNull();
    expect(el.querySelector('mj-surface.shell-content-surface')).not.toBeNull();
    const rows = Array.from(el.querySelectorAll('mj-row')) as HTMLElement[];
    expect(rows.length).toBe(7);

    // Click first row (AR Aging) and confirm ActivePageId updates from default 'trial-balance'
    rows[0].click();
    fixture.detectChanges();
    expect(fixture.componentInstance.ActivePageId).toBe('ar-aging');
    expect(rows[0].querySelector('mj-badge')?.textContent?.trim()).toBe('Selected');
  });

  it('renders <mj-surface> and <mj-page-layout> across Accounts, Batches, and JournalEntries category shells', async () => {
    await TestBed.configureTestingModule({
      declarations: [
        AccountsCategoryComponent,
        BatchesCategoryComponent,
        JournalEntriesCategoryComponent,
      ],
      imports: [
        CommonModule,
        SharedGenericModule,
        MJPageLayoutComponent,
        MJPageHeaderComponent,
        MJPageBodyComponent,
        MJLeftNavContentComponent,
        MJSurfaceComponent,
        MJBadgeComponent,
        ShellPagePendingComponent,
      ],
      providers: [PageRefreshService],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    const assertCategoryShell = async <T extends object>(cmp: Type<T>): Promise<void> => {
      const fixture = TestBed.createComponent(cmp);
      fixture.componentRef.setInput('Provider', stubbedReadsProvider());
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('mj-page-layout')).not.toBeNull();
      expect(el.querySelector('mj-surface.shell-content-surface')).not.toBeNull();
    };

    await assertCategoryShell(AccountsCategoryComponent);
    await assertCategoryShell(BatchesCategoryComponent);
    await assertCategoryShell(JournalEntriesCategoryComponent);

    const batchesFixture = TestBed.createComponent(BatchesCategoryComponent);
    batchesFixture.componentRef.setInput('Provider', stubbedReadsProvider());
    batchesFixture.componentInstance.BuildMessage = 'No pending journal entries to batch.';
    batchesFixture.componentRef.changeDetectorRef.markForCheck();
    batchesFixture.detectChanges();
    const badge = (batchesFixture.nativeElement as HTMLElement).querySelector('[role="status"] mj-badge');
    expect(badge?.textContent?.trim()).toBe('No pending journal entries to batch.');
  });

  it('renders JournalEntryBatchesDashboardPageComponent with <mj-surface>, <mj-stat-tile>, <mj-card>, <mj-badge>, and <mj-row>', async () => {
    vi.spyOn(RunView.prototype, 'RunViews').mockImplementation(async (params: RunViewParams[]) =>
      params.map((p) => {
        if (p.MaxRows === 1) {
          return viewResult([], String(p.ExtraFilter).includes("Status='Pending'") ? 3 : 2);
        }
        return viewResult([
          {
            ID: 'B-1',
            JournalEntryBatchNumber: 'BATCH-1001',
            Status: 'Pending',
            TargetSystem: 'BusinessCentral',
            __mj_CreatedAt: '2026-11-28T10:00:00Z',
          },
        ], 1);
      }),
    );

    await TestBed.configureTestingModule({
      declarations: [JournalEntryBatchesDashboardPageComponent],
      imports: [
        CommonModule,
        SharedGenericModule,
        MJPageBodyInteriorComponent,
        MJEmptyStateComponent,
        MJAlertComponent,
        MJSurfaceComponent,
        MJStatTileComponent,
        MJCardComponent,
        MJCardHeaderDirective,
        MJCardBodyDirective,
        MJBadgeComponent,
        MJRowComponent,
        MJRowContentDirective,
        MJRowTrailingDirective,
      ],
      providers: [PageRefreshService],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    const fixture = TestBed.createComponent(JournalEntryBatchesDashboardPageComponent);
    fixture.componentRef.setInput('Provider', stubbedReadsProvider());
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('mj-surface.dash-kpi-surface')).not.toBeNull();
    expect(el.querySelectorAll('mj-stat-tile').length).toBe(5);
    expect(el.querySelectorAll('mj-card').length).toBe(4);
    expect(el.querySelectorAll('mj-row').length).toBeGreaterThan(0);
    expect(el.querySelectorAll('mj-badge').length).toBeGreaterThan(0);
  });

  it('renders KPI summary strips with <mj-surface>, <mj-metric>, <mj-badge>, and <mj-stat-tile> across AllBatches, AllJournalEntries, ERPSync, and JEApprovals', async () => {
    vi.spyOn(AccountingEngineBase.Instance, 'Config').mockResolvedValue(undefined);
    vi.spyOn(AccountingEngineBase.Instance, 'AccountingEngineExtensions', 'get').mockReturnValue([]);

    await TestBed.configureTestingModule({
      declarations: [
        AllBatchesPageComponent,
        AllJournalEntriesPageComponent,
        ERPSyncPageComponent,
        JEApprovalsPageComponent,
      ],
      imports: [
        CommonModule,
        SharedGenericModule,
        MJPageHeaderInteriorComponent,
        MJPageBodyInteriorComponent,
        MJButtonDirective,
        MJEmptyStateComponent,
        MJAlertComponent,
        MJSurfaceComponent,
        MJCardComponent,
        MJCardHeaderDirective,
        MJCardBodyDirective,
        MJStatTileComponent,
        MJMetricComponent,
        MJBadgeComponent,
        MJRowComponent,
        MJRowLeadingDirective,
        MJRowContentDirective,
        MJRowTrailingDirective,
      ],
      providers: [PageRefreshService],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();

    const batchesList = TestBed.createComponent(AllBatchesPageComponent);
    batchesList.detectChanges();
    await batchesList.whenStable();
    batchesList.detectChanges();
    expect((batchesList.nativeElement as HTMLElement).querySelector('mj-surface.abt-subheader')).not.toBeNull();
    expect((batchesList.nativeElement as HTMLElement).querySelectorAll('mj-metric').length).toBeGreaterThanOrEqual(2);
    expect((batchesList.nativeElement as HTMLElement).querySelector('mj-badge')?.textContent?.trim()).toBe('Filtered scope');

    const jeList = TestBed.createComponent(AllJournalEntriesPageComponent);
    jeList.detectChanges();
    await jeList.whenStable();
    jeList.detectChanges();
    expect((jeList.nativeElement as HTMLElement).querySelector('mj-surface.aje-subheader')).not.toBeNull();
    expect((jeList.nativeElement as HTMLElement).querySelectorAll('mj-metric').length).toBeGreaterThanOrEqual(2);

    const erpSync = TestBed.createComponent(ERPSyncPageComponent);
    erpSync.componentRef.setInput('Provider', stubbedReadsProvider());
    erpSync.detectChanges();
    await vi.waitFor(() => expect(erpSync.componentInstance.IsLoading).toBe(false));
    erpSync.detectChanges();
    expect((erpSync.nativeElement as HTMLElement).querySelector('mj-surface.erp-kpi-surface')).not.toBeNull();
    expect((erpSync.nativeElement as HTMLElement).querySelectorAll('mj-stat-tile').length).toBe(2);

    const approvals = TestBed.createComponent(JEApprovalsPageComponent);
    approvals.componentRef.setInput('Provider', stubbedReadsProvider());
    approvals.detectChanges();
    await vi.waitFor(() => expect(approvals.componentInstance.IsLoading).toBe(false));
    approvals.detectChanges();
    expect((approvals.nativeElement as HTMLElement).querySelector('mj-surface.jea__notice')).not.toBeNull();
    expect((approvals.nativeElement as HTMLElement).querySelector('mj-badge')?.textContent?.trim()).toContain('Nothing awaiting review');
  });
});
