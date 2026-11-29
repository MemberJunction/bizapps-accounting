import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { EntityInfo, IMetadataProvider, RunView, UserInfo, type RunViewParams } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import {
  BaseDashboardPart,
  CompiledWidgetComponentInstance,
  DiscoverCompiledWidgets,
} from '@memberjunction/ng-dashboard-viewer';
import { NavigationService } from '@memberjunction/ng-shared';
import {
  AccountingPeriodHealthWidgetComponent,
  LoadAccountingPeriodHealthWidget,
  type PeriodHealthBatchRow,
  type PeriodHealthCompanyProfileRow,
  type PeriodHealthJournalEntryRow,
} from './accounting-period-health-widget.component';
import { LoadBizAppsAccountingClient } from '../../public-api';
import { stubEntityInfo } from '../../__tests__/support/entity-stubs';
import { useBusinessClock, viewResult } from '../../__tests__/support/business-clock';

const ENTITY_PROFILES = 'MJ_BizApps_Accounting: Accounting Company Profiles';
const ENTITY_BATCHES = 'MJ_BizApps_Accounting: Journal Entry Batches';
const ENTITY_ENTRIES = 'MJ_BizApps_Accounting: Journal Entries';

const NOVEMBER_29_IN_CHICAGO = {
  BusinessZone: 'America/Chicago',
  BusinessSqlZone: 'Central Standard Time',
  MachineZone: 'Asia/Tokyo',
  Instant: new Date('2026-11-29T18:00:00.000Z'),
};

function createWidgetProvider(options: { canReadProfiles?: boolean } = {}): IMetadataProvider {
  const canReadProfiles = options.canReadProfiles ?? true;
  const user = new UserInfo();
  user.ID = '00000000-0000-0000-0000-0000000000a1';

  const profilesInfo = stubEntityInfo(ENTITY_PROFILES, ['ID', 'Name', 'CompanyCode']);
  vi.spyOn(profilesInfo, 'GetUserPermisions').mockReturnValue({
    CanRead: canReadProfiles,
    CanCreate: false,
    CanUpdate: false,
    CanDelete: false,
  } as ReturnType<EntityInfo['GetUserPermisions']>);

  const batchesInfo = stubEntityInfo(ENTITY_BATCHES, ['ID', 'CompanyID', 'Status']);
  vi.spyOn(batchesInfo, 'GetUserPermisions').mockReturnValue({
    CanRead: true,
    CanCreate: false,
    CanUpdate: false,
    CanDelete: false,
  } as ReturnType<EntityInfo['GetUserPermisions']>);

  const entriesInfo = stubEntityInfo(ENTITY_ENTRIES, ['ID', 'CompanyID', 'Status']);
  vi.spyOn(entriesInfo, 'GetUserPermisions').mockReturnValue({
    CanRead: true,
    CanCreate: false,
    CanUpdate: false,
    CanDelete: false,
  } as ReturnType<EntityInfo['GetUserPermisions']>);

  const catalog = [profilesInfo, batchesInfo, entriesInfo];
  return {
    CurrentUser: user,
    Entities: catalog,
    EntityByName: (name: string) => catalog.find((e) => e.Name === name),
    FindEntityByName: (name: string) => catalog.find((e) => e.Name === name),
  } as unknown as IMetadataProvider;
}

describe('AccountingPeriodHealthWidgetComponent (DOM + ClassFactory)', () => {
  useBusinessClock(NOVEMBER_29_IN_CHICAGO);

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('retains @RegisterClass(BaseDashboardPart, AccountingPeriodHealthWidget) via LoadBizAppsAccountingClient()', () => {
    LoadBizAppsAccountingClient();
    LoadAccountingPeriodHealthWidget();

    const reg = MJGlobal.Instance.ClassFactory.GetRegistration(
      BaseDashboardPart,
      'AccountingPeriodHealthWidget',
    );
    expect(reg).toBeDefined();
    expect(reg?.SubClass).toBe(AccountingPeriodHealthWidgetComponent);

    const discovered = DiscoverCompiledWidgets(BaseDashboardPart);
    const match = discovered.find((d) => d.CompiledWidgetClassName === 'AccountingPeriodHealthWidget');
    expect(match).toBeDefined();
    expect(match?.SupportedSurfaces).toEqual(['home', 'dashboard', 'desktop-widget']);
    expect(match?.Icon).toBe('fa-solid fa-calendar-check');
  });

  it('renders open/closing fiscal period health and balances using <mj-card>, <mj-stat-tile>, and <mj-badge>', async () => {
    const profiles: PeriodHealthCompanyProfileRow[] = [
      {
        ID: '11111111-1111-1111-1111-111111111111',
        Name: 'Cheese Federation HQ',
        CompanyCode: 'CFHQ',
        FunctionalCurrencyCode: 'USD',
        FiscalYearStartMonth: 1,
        FiscalYearStartDay: 1,
        BooksClosedThroughDate: '2026-10-31',
        IsActive: true,
      },
      {
        ID: '22222222-2222-2222-2222-222222222222',
        Name: 'Euro Dairy Ops',
        CompanyCode: 'EDOP',
        FunctionalCurrencyCode: 'USD',
        FiscalYearStartMonth: 1,
        FiscalYearStartDay: 1,
        BooksClosedThroughDate: '2026-09-30',
        IsActive: true,
      },
    ];
    const batches: PeriodHealthBatchRow[] = [
      {
        ID: 'b1',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        PostingDate: '2026-11-10',
        Status: 'Posted',
        TotalDebits: 24000,
        TotalCredits: 24000,
      },
      {
        ID: 'b2',
        CompanyID: '22222222-2222-2222-2222-222222222222',
        PostingDate: '2026-10-18',
        Status: 'Approved',
        TotalDebits: 8500,
        TotalCredits: 8500,
      },
    ];
    const entries: PeriodHealthJournalEntryRow[] = [
      {
        ID: 'e1',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        EffectiveDate: '2026-11-10',
        Status: 'GLPosted',
        TotalDebitAmount: 24000,
      },
      {
        ID: 'e2',
        CompanyID: '22222222-2222-2222-2222-222222222222',
        EffectiveDate: '2026-11-24',
        Status: 'Pending',
        TotalDebitAmount: 3200,
      },
    ];

    const runViewsSpy = vi
      .spyOn(RunView.prototype, 'RunViews')
      .mockImplementation(async (params: RunViewParams[]) => {
        expect(params.every((p) => p.ResultType === 'simple')).toBe(true);
        return [viewResult(profiles), viewResult(batches), viewResult(entries)];
      });

    await TestBed.configureTestingModule({
      imports: [AccountingPeriodHealthWidgetComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(AccountingPeriodHealthWidgetComponent);
    const component = fixture.componentInstance;
    component.Provider = createWidgetProvider();
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(component.IsLoading).toBe(false));
    fixture.detectChanges();

    expect(runViewsSpy).toHaveBeenCalledTimes(1);
    expect(component.componentRole).toBe('widget');

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('mj-card').length).toBeGreaterThanOrEqual(2);
    expect(el.querySelectorAll('mj-stat-tile').length).toBe(3);
    expect(el.querySelectorAll('mj-badge').length).toBeGreaterThanOrEqual(3);
    expect(el.textContent).toContain('Fiscal Period Health');
    expect(el.textContent).toContain('Euro Dairy Ops');
    expect(el.textContent).toContain('Cheese Federation HQ');
    expect(el.textContent).toContain('Closing Ready');
    expect(el.textContent).toContain('Healthy');
    expect(el.textContent).toContain('$3,200');
    expect(el.textContent).toContain('$24,000');
  });

  it('renders empty state when no active company profiles exist or user lacks CanRead', async () => {
    vi.spyOn(RunView.prototype, 'RunViews').mockResolvedValue([viewResult([]), viewResult([]), viewResult([])]);

    await TestBed.configureTestingModule({
      imports: [AccountingPeriodHealthWidgetComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(AccountingPeriodHealthWidgetComponent);
    fixture.componentInstance.Provider = createWidgetProvider({ canReadProfiles: true });
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('No active accounting company profiles found.');

    const restrictedFixture = TestBed.createComponent(AccountingPeriodHealthWidgetComponent);
    restrictedFixture.componentInstance.Provider = createWidgetProvider({ canReadProfiles: false });
    restrictedFixture.detectChanges();
    await vi.waitFor(() => expect(restrictedFixture.componentInstance.IsLoading).toBe(false));
    restrictedFixture.detectChanges();
    expect((restrictedFixture.nativeElement as HTMLElement).textContent).toContain(
      'No active accounting company profiles found.',
    );
  });

  it('renders error alert badge when RunViews returns an unsuccessful result', async () => {
    vi.spyOn(RunView.prototype, 'RunViews').mockResolvedValue([
      {
        Success: false,
        Results: [],
        RowCount: 0,
        TotalRowCount: 0,
        ExecutionTime: 0,
        ErrorMessage: 'Ledger metadata unreachable',
      },
    ]);

    await TestBed.configureTestingModule({
      imports: [AccountingPeriodHealthWidgetComponent],
    }).compileComponents();

    const fixture = TestBed.createComponent(AccountingPeriodHealthWidgetComponent);
    fixture.componentInstance.Provider = createWidgetProvider();
    fixture.detectChanges();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Ledger metadata unreachable');
    expect(el.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('supports compact desktop-widget host surface, WidgetHostProps settings, and upward onOpenRecord intent', async () => {
    const targetCompanyId = '11111111-1111-1111-1111-111111111111';
    const profiles: PeriodHealthCompanyProfileRow[] = [
      {
        ID: targetCompanyId,
        Name: 'Single Scoped Co',
        CompanyCode: 'SSC',
        FunctionalCurrencyCode: 'USD',
        BooksClosedThroughDate: '2026-10-31',
        IsActive: true,
      },
    ];
    const runViewsSpy = vi
      .spyOn(RunView.prototype, 'RunViews')
      .mockResolvedValue([viewResult(profiles), viewResult([]), viewResult([])]);

    const onOpenRecord = vi.fn();
    const onSaveUserSettings = vi.fn();
    const onInvokeAction = vi.fn(async () => ({ success: true }));
    const onNotify = vi.fn();

    const hostProps: NonNullable<CompiledWidgetComponentInstance['WidgetHostProps']> = {
      componentRole: 'widget',
      surface: 'desktop-widget',
      placementId: 'desktop-acct-period-1',
      sizeClass: 'sm',
      hostContext: { isCompact: true },
      userSettings: { companyId: targetCompanyId, maxCompanies: 1 },
      onOpenRecord,
      onInvokeAction,
      onNotify,
      onSaveUserSettings,
    };

    const navSpy = { OpenEntityRecord: vi.fn(), OpenNavItemByName: vi.fn() };

    await TestBed.configureTestingModule({
      imports: [AccountingPeriodHealthWidgetComponent],
      providers: [{ provide: NavigationService, useValue: navSpy }],
    }).compileComponents();

    const fixture = TestBed.createComponent(AccountingPeriodHealthWidgetComponent);
    const component = fixture.componentInstance;
    component.Provider = createWidgetProvider();
    component.WidgetHostProps = hostProps;
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(component.IsLoading).toBe(false));
    fixture.detectChanges();

    expect(component.IsCompactSurface).toBe(true);
    expect(component.surface).toBe('desktop-widget');
    expect(component.placementId).toBe('desktop-acct-period-1');
    expect(runViewsSpy.mock.calls[0]?.[0]?.[0]?.ExtraFilter).toContain(targetCompanyId);

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.aphw-widget--compact')).not.toBeNull();

    component.OnOpenCompanyProfile(component.Summary.Periods[0]);
    expect(onOpenRecord).toHaveBeenCalledWith({
      entityName: ENTITY_PROFILES,
      primaryKey: [{ fieldName: 'ID', value: targetCompanyId }],
      openMode: 'default',
    });

    const settingsChangedSpy = vi.fn();
    component.UserSettingsChanged.subscribe(settingsChangedSpy);
    await component.onSaveUserSettings({ maxCompanies: 3 });
    expect(settingsChangedSpy).toHaveBeenCalledWith({ maxCompanies: 3 });
    expect(onSaveUserSettings).toHaveBeenCalledWith({ maxCompanies: 3 });
  });
});
