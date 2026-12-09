import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { IMetadataProvider, Metadata, RunView, RunViewParams, RunViewResult, UserInfo } from '@memberjunction/core';
import { NavigationService } from '@memberjunction/ng-shared';
import { DashboardFilterBarComponent } from '@mj-biz-apps/common-ng';
import { AccountingOverviewPageComponent } from './accounting-overview.component';
import { CompanyScopeService } from '../shared/company-scope.service';
import { useBusinessClock, viewResult, type BusinessClock } from '../../../__tests__/support/business-clock';
import { ACME, BIRCH, stubDashboardFilterSources } from '../../../__tests__/support/dashboard-filters';
import { BatchOperatorCatalog } from '../../../__tests__/support/batch-operator';
import { ComponentCss, RuleBody } from '../../../__tests__/support/component-styles';

/**
 * The Overview reads its figures for the filter bar's companies and period, on the server: the
 * period's batches (every one, not a sample), journal-entry counts, and one count per chart month.
 * A failed read shows dashes and the reason, never invented numbers.
 *
 * The machine zone is Chicago, so a batch PostingDate delivered as UTC midnight on 1 October must
 * still read as 1 October (golive #168). "Today" is 20 October in the business zone: this quarter
 * is October to December.
 */
const OCTOBER_IN_CHICAGO: BusinessClock = {
  BusinessZone: 'America/Chicago',
  BusinessSqlZone: 'Central Standard Time',
  MachineZone: 'America/Chicago',
  Instant: new Date('2026-10-20T15:00:00.000Z'),
};
const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';
const JE_ENTITY = 'MJ_BizApps_Accounting: Journal Entries';
const FIRST_OF_OCTOBER = '2026-10-01T00:00:00.000Z';
const Q4 = "PostingDate >= '2026-10-01' AND PostingDate <= '2026-12-31'";

const BATCH = {
  ID: '00000000-0000-0000-0000-000000000001',
  JournalEntryBatchNumber: 'JEB-TEST-0001',
  Status: 'Pending',
  TargetSystem: 'BusinessCentral',
  PostingDate: new Date(FIRST_OF_OCTOBER),
  TotalEntries: 3,
  TotalDebits: 100,
  TotalCredits: 100,
  Company: 'Acme Test Co',
  CompanyID: ACME.ID,
};
const POSTED_BATCH = { ...BATCH, ID: '00000000-0000-0000-0000-000000000002', JournalEntryBatchNumber: 'JEB-TEST-0002', Status: 'Posted', TotalDebits: 250 };
const APPROVED_BATCH = { ...BATCH, ID: '00000000-0000-0000-0000-000000000003', JournalEntryBatchNumber: 'JEB-TEST-0003', Status: 'Approved', TotalDebits: 400 };
const FAILED_BATCH = { ...BATCH, ID: '00000000-0000-0000-0000-000000000004', JournalEntryBatchNumber: 'JEB-TEST-0004', Status: 'Failed', TotalDebits: 150, Company: 'Birch Test Co', CompanyID: BIRCH.ID };
const UNBATCHED_JE = {
  ID: '00000000-0000-0000-0000-000000000099',
  EntryNumber: 'JE-ACME-2026-0001',
  EffectiveDate: FIRST_OF_OCTOBER,
  EntryType: 'OrderBooking',
  Description: 'Booking entry waiting for batch',
  Company: 'Acme Test Co',
  CompanyID: ACME.ID,
  Status: 'Pending',
};

/** Monthly counts by the month a filter names: October 2, November 0, December 1. */
const MONTH_COUNTS: Record<string, number> = { '2026-10': 2, '2026-11': 0, '2026-12': 1 };

const filterOf = (p: RunViewParams): string => (typeof p.ExtraFilter === 'string' ? p.ExtraFilter : '');

describe('AccountingOverviewPageComponent (DOM)', () => {
  useBusinessClock(OCTOBER_IN_CHICAGO);
  let reads: RunViewParams[];
  let failBatches: boolean;
  /** Changes the chart's count read before it is returned; identity unless a test breaks it. */
  let breakChart: (r: RunViewResult) => RunViewResult;

  /** Answers each read by what it asks for, and records it. */
  function answer(p: RunViewParams): RunViewResult {
    reads.push(p);
    const filter = filterOf(p);
    if (p.EntityName === BATCH_ENTITY) {
      if (failBatches) return { ...viewResult([]), Success: false, ErrorMessage: 'batches unavailable' };
      if (filter.includes("Status IN ('Pending', 'Approved', 'Failed')")) {
        return viewResult([BATCH, APPROVED_BATCH, FAILED_BATCH]);
      }
      return viewResult([BATCH, POSTED_BATCH]);
    }
    if (filter.includes("Status='Pending'") && p.MaxRows !== 1) return viewResult([UNBATCHED_JE], 1);
    if (filter.includes("Status='Pending'")) return viewResult([{ ID: 'je' }], 7);
    if (p.OrderBy === 'EffectiveDate ASC') return viewResult([{ ID: 'je1', EffectiveDate: FIRST_OF_OCTOBER }], 3);
    if (p.OrderBy === 'EffectiveDate DESC') return viewResult([{ ID: 'je3', EffectiveDate: '2026-12-02T00:00:00.000Z' }], 3);
    if (p.Aggregates) {
      // The chart's one read: each aggregate counts the month its CASE names. Values come back as
      // text, as they do over GraphQL.
      const AggregateResults = p.Aggregates.map((a) => {
        const month = /EffectiveDate >= '(\d{4}-\d{2})-/.exec(a.expression)?.[1] ?? '';
        return { expression: a.expression, alias: a.alias ?? a.expression, value: String(MONTH_COUNTS[month] ?? 0) };
      });
      return breakChart({ ...viewResult([], 3), AggregateResults });
    }
    return viewResult([], 0);
  }

  beforeEach(() => {
    reads = [];
    failBatches = false;
    breakChart = (r) => r;
    stubDashboardFilterSources([ACME, BIRCH]);
    vi.spyOn(RunView.prototype, 'RunViews').mockImplementation(async (ps: RunViewParams[]) => ps.map(answer));
    vi.spyOn(RunView.prototype, 'RunView').mockImplementation(async (p: RunViewParams) => answer(p));
  });

  async function settle(fixture: ComponentFixture<AccountingOverviewPageComponent>): Promise<void> {
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    fixture.detectChanges();
  }

  async function render(): Promise<ComponentFixture<AccountingOverviewPageComponent>> {
    const fixture = TestBed.createComponent(AccountingOverviewPageComponent);
    fixture.detectChanges();
    await vi.waitFor(() => expect(reads.length).toBeGreaterThan(0));
    await settle(fixture);
    return fixture;
  }

  const text = (fixture: ComponentFixture<AccountingOverviewPageComponent>, testid: string): string =>
    (fixture.nativeElement.querySelector(`[data-testid="${testid}"]`) as HTMLElement | null)?.textContent?.trim() ?? '';

  it('reads every batch posting in the period on the server, with no row cap', async () => {
    const fixture = await render();

    const batchRead = reads.find((p) => p.EntityName === BATCH_ENTITY);
    // The company scope composes the period clause into one parenthesised filter.
    expect(filterOf(batchRead!)).toBe(`(${Q4})`);
    expect(batchRead!.MaxRows).toBeUndefined();
    expect(text(fixture, 'overview-kpi-batches')).toBe('2');
    expect(text(fixture, 'overview-kpi-volume')).toBe('$350.00');
    expect(text(fixture, 'dashboard-period-window')).toBe('Oct 1, 2026 – Dec 31, 2026');
  });

  it('counts pending entries for every date, and the period\'s entries on the server', async () => {
    const fixture = await render();

    const pending = reads.find((p) => filterOf(p).includes("Status='Pending'"));
    expect(filterOf(pending!)).not.toContain('EffectiveDate');
    expect(pending!.MaxRows).toBe(1);
    expect(text(fixture, 'overview-kpi-pending-entries')).toBe('7');
    expect(text(fixture, 'overview-entries-in-period')).toBe('3');
  });

  it('draws one bar per month of the period from server counts, each bounded to its month', async () => {
    const fixture = await render();

    expect(fixture.componentInstance.MonthlyBars.map((b) => [b.Period, b.Count])).toEqual([
      ['2026-10', 2],
      ['2026-11', 0],
      ['2026-12', 1],
    ]);
    // One read counts every month: the table is scanned once, not once a month, and no rows are sent.
    const chartReads = reads.filter((p) => p.Aggregates);
    expect(chartReads).toHaveLength(1);
    expect(chartReads[0].ResultType).toBe('count_only');
    expect(filterOf(chartReads[0])).toBe("(EffectiveDate >= '2026-10-01' AND EffectiveDate <= '2026-12-31')");
    expect(chartReads[0].Aggregates!.map((a) => a.expression)).toEqual([
      "COUNT(CASE WHEN EffectiveDate >= '2026-10-01' AND EffectiveDate <= '2026-10-31' THEN 1 END)",
      "COUNT(CASE WHEN EffectiveDate >= '2026-11-01' AND EffectiveDate <= '2026-11-30' THEN 1 END)",
      "COUNT(CASE WHEN EffectiveDate >= '2026-12-01' AND EffectiveDate <= '2026-12-31' THEN 1 END)",
    ]);
    const labels = [...fixture.nativeElement.querySelectorAll('.mja-bar-label')].map((el: Element) => el.textContent?.trim());
    expect(labels).toEqual(["Oct '26", "Nov '26", "Dec '26"]);
  });

  it('shows a batch PostingDate of 1 October as Oct 1, not the evening before', async () => {
    const fixture = await render();

    const row = fixture.nativeElement.querySelector('.mja-batch-num')?.closest('tr') as HTMLTableRowElement | null;
    expect(row, 'the recent-batches row rendered').not.toBeNull();
    expect(row!.cells[2].textContent?.trim()).toBe('Oct 1, 2026');
  });

  it('a company picked in the bar becomes the app-wide scope, and every read is narrowed to it', async () => {
    const fixture = await render();
    const scope = TestBed.inject(CompanyScopeService);
    reads = [];

    fixture.debugElement.query(By.directive(DashboardFilterBarComponent)).componentInstance.ToggleCompany(ACME.ID);
    await vi.waitFor(() => expect(reads.length).toBeGreaterThan(0));
    await settle(fixture);

    expect(scope.SelectedIDs).toEqual([ACME.ID]);
    const batchRead = reads.find((p) => p.EntityName === BATCH_ENTITY);
    expect(filterOf(batchRead!)).toBe(`(${Q4}) AND (CompanyID IN ('${ACME.ID}'))`);
    expect(reads.filter((p) => p.EntityName === JE_ENTITY).every((p) => filterOf(p).includes(`CompanyID IN ('${ACME.ID}')`))).toBe(true);
  });

  it('a period picked in the dropdown re-reads with its bounds', async () => {
    const fixture = await render();
    reads = [];

    const select = fixture.nativeElement.querySelector('[data-testid="dashboard-period"]') as HTMLSelectElement;
    select.value = 'lastquarter';
    select.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(reads.length).toBeGreaterThan(0));
    await settle(fixture);

    expect(filterOf(reads.find((p) => p.EntityName === BATCH_ENTITY)!)).toBe("(PostingDate >= '2026-07-01' AND PostingDate <= '2026-09-30')");
    expect(text(fixture, 'dashboard-period-window')).toBe('Jul 1, 2026 – Sep 30, 2026');
  });

  it('a failed read shows the reason and dashes, not invented numbers', async () => {
    failBatches = true;
    const fixture = await render();

    expect(fixture.componentInstance.LoadError).toBe('batches unavailable');
    expect(fixture.nativeElement.querySelector('mj-alert')).not.toBeNull();
    expect(text(fixture, 'overview-kpi-batches')).toBe('—');
    expect(text(fixture, 'overview-kpi-pending-entries')).toBe('—');
    expect(text(fixture, 'overview-kpi-volume')).toBe('—');
    expect(fixture.componentInstance.MonthlyBars).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('Posting history could not be loaded.');
  });

  it.each([
    ['the count read fails', (r: RunViewResult) => ({ ...r, Success: false, ErrorMessage: 'timeout' }), 'timeout'],
    // A value beside an error is not a count: drawing it would show a quiet month.
    ['a month is refused', (r: RunViewResult) => ({ ...r, AggregateResults: r.AggregateResults!.map((a, i) => (i === 1 ? { ...a, value: '0', error: 'refused' } : a)) }), "Nov '26: refused"],
    ['a count is not a whole number', (r: RunViewResult) => ({ ...r, AggregateResults: r.AggregateResults!.map((a, i) => (i === 1 ? { ...a, value: 'n/a' } : a)) }), "Nov '26"],
    ['a month is missing', (r: RunViewResult) => ({ ...r, AggregateResults: r.AggregateResults!.slice(0, 2) }), "Dec '26"],
  ])('draws no chart, and says why, when %s', async (_case, change, reason) => {
    breakChart = change;
    const fixture = await render();

    expect(fixture.componentInstance.MonthlyBars).toEqual([]);
    expect(fixture.componentInstance.LoadError).toContain(reason);
    expect(fixture.nativeElement.textContent).toContain('Posting history could not be loaded.');
  });

  it('renders action tiles by company for the selected companies and narrows when a company is picked (#368, #369)', async () => {
    const fixture = await render();

    const rows = fixture.nativeElement.querySelectorAll('.mja-company-action-row');
    expect(rows.length).toBe(2);
    expect(text(fixture, `action-tile-pending-${ACME.ID}`)).toContain('1');
    expect(text(fixture, `action-tile-approved-${ACME.ID}`)).toContain('1');
    expect(text(fixture, `action-tile-failed-${ACME.ID}`)).toContain('0');
    expect(text(fixture, `action-tile-unbatched-${ACME.ID}`)).toContain('7');
    expect(text(fixture, `action-tile-failed-${BIRCH.ID}`)).toContain('1');

    reads = [];
    fixture.debugElement.query(By.directive(DashboardFilterBarComponent)).componentInstance.ToggleCompany(ACME.ID);
    await vi.waitFor(() => expect(reads.length).toBeGreaterThan(0));
    await settle(fixture);

    const narrowedRows = fixture.nativeElement.querySelectorAll('.mja-company-action-row');
    expect(narrowedRows.length).toBe(1);
    expect(narrowedRows[0].getAttribute('data-company-id')).toBe(ACME.ID);
  });

  it('clicking a company batch tile filters the batch table and opens the batch on row click (#368)', async () => {
    const nav = { OpenEntityRecord: vi.fn(), OpenNewEntityRecord: vi.fn(), OpenNavItemByName: vi.fn() };
    TestBed.overrideProvider(NavigationService, { useValue: nav });
    const fixture = await render();

    const approvedBtn = fixture.nativeElement.querySelector(`[data-testid="action-tile-approved-${ACME.ID}"]`) as HTMLButtonElement;
    approvedBtn.click();
    fixture.detectChanges();

    expect(text(fixture, 'overview-filtered-title')).toContain('Acme Test Co — Approved Batches Not Sent');
    const batchRows = fixture.nativeElement.querySelectorAll('[data-testid="overview-batches-table"] tbody tr');
    expect(batchRows.length).toBe(1);
    expect(batchRows[0].textContent).toContain('JEB-TEST-0003');

    (batchRows[0] as HTMLTableRowElement).click();
    expect(nav.OpenEntityRecord).toHaveBeenCalledWith(BATCH_ENTITY, expect.anything());

    const clearBtn = fixture.nativeElement.querySelector('[data-testid="overview-clear-tile-filter"]') as HTMLButtonElement;
    clearBtn.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.ActiveTile).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('[data-testid="overview-batches-table"] tbody tr').length).toBe(2);
  });

  it('clicking unbatched past cutoff loads and renders unbatched entries for that company and opens the entry on row click (#368)', async () => {
    const nav = { OpenEntityRecord: vi.fn(), OpenNewEntityRecord: vi.fn(), OpenNavItemByName: vi.fn() };
    TestBed.overrideProvider(NavigationService, { useValue: nav });
    const fixture = await render();

    const unbatchedBtn = fixture.nativeElement.querySelector(`[data-testid="action-tile-unbatched-${ACME.ID}"]`) as HTMLButtonElement;
    unbatchedBtn.click();
    await settle(fixture);

    expect(text(fixture, 'overview-filtered-title')).toContain('Acme Test Co — Unbatched Entries Past Cutoff');
    const entryRows = fixture.nativeElement.querySelectorAll('[data-testid="overview-unbatched-table"] tbody tr');
    expect(entryRows.length).toBe(1);
    expect(entryRows[0].textContent).toContain('JE-ACME-2026-0001');

    (entryRows[0] as HTMLTableRowElement).click();
    expect(nav.OpenEntityRecord).toHaveBeenCalledWith(JE_ENTITY, expect.anything());
  });
});

describe('AccountingOverviewPageComponent — Build Batch needs the batch-operator grant (#448, DOM)', () => {
  const USER_ID = '00000000-0000-0000-0000-0000000000a1';

  useBusinessClock(OCTOBER_IN_CHICAGO);

  beforeEach(() => {
    stubDashboardFilterSources([ACME, BIRCH]);
    const answer = (p: RunViewParams): RunViewResult => (p.EntityName === BATCH_ENTITY ? viewResult([BATCH]) : viewResult([], 0));
    vi.spyOn(RunView.prototype, 'RunViews').mockImplementation(async (ps: RunViewParams[]) => ps.map(answer));
    vi.spyOn(RunView.prototype, 'RunView').mockImplementation(async (p: RunViewParams) => answer(p));
  });

  async function buildButtonsFor(holdsGrant: boolean): Promise<string[]> {
    const user = new UserInfo();
    user.ID = USER_ID;
    const provider = { CurrentUser: user, Authorizations: BatchOperatorCatalog(holdsGrant ? [USER_ID] : []) };
    vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue(provider as unknown as IMetadataProvider);
    const fixture = TestBed.createComponent(AccountingOverviewPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.RecentBatches.length).toBeGreaterThan(0));
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    fixture.detectChanges();
    return [...fixture.nativeElement.querySelectorAll('button')]
      .map((b: HTMLButtonElement) => b.textContent?.trim() ?? '')
      .filter((label: string) => label.startsWith('Build Batch'));
  }

  it('shows a holder both Build Batch buttons', async () => {
    expect(await buildButtonsFor(true)).toEqual(['Build Batch', 'Build Batch']);
  });

  it('shows anyone else none', async () => {
    expect(await buildButtonsFor(false)).toEqual([]);
  });
});

/**
 * THE PAGE CARRIES ITS OWN SCROLLBAR (bc-aidp-next-golive#367).
 *
 * The shell sizes this host to its content pane and clips what overflows, and no window scrollbar
 * sits behind it, so a page that declares no scroller of its own simply hides everything past the
 * first screen. That is what shipped: the host was height:100% with overflow left at its initial
 * `visible`, and the layout inside it min-height:100% with no scroller either, so the content grew
 * past the host exactly as asked and then had nowhere to go.
 *
 * Measured in a browser against the shipped rules, ten cards in a 300px pane: the host reported
 * clientHeight 300 against scrollHeight 704, and setting scrollTop on the host, on the layout and
 * on the document each left it at 0 -- 404px unreachable. Under the rules below the layout reports
 * the same 704 against a 300px client and scrolls to 404, the whole overflow.
 */
describe('AccountingOverviewPageComponent — the dashboard scrolls (DOM)', () => {
  const css = ComponentCss(AccountingOverviewPageComponent);

  it('hides overflow on the host, so the scrollbar belongs to the page and not the shell', () => {
    const host = RuleBody(css, '[_nghost');
    expect(host).toContain('overflow: hidden');
    expect(host).toContain('height: 100%');
  });

  it('scrolls the layout, and does not let it grow past the host instead', () => {
    const layout = RuleBody(css, '.mja-overview[');
    expect(layout).toContain('overflow-y: auto');
    expect(layout).toContain('min-height: 0');
    // min-height:100% is what made this box taller than the thing meant to scroll it.
    expect(layout).not.toContain('min-height: 100%');
  });
});
