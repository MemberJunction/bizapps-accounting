import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { IMetadataProvider, Metadata, RunView, RunViewParams, RunViewResult, UserInfo } from '@memberjunction/core';
import { AccountingOverviewPageComponent } from './accounting-overview.component';
import { AUGUST_CLOSE_IN_CHICAGO, useBusinessClock, viewResult } from '../../../__tests__/support/business-clock';
import { BatchOperatorCatalog } from '../../../__tests__/support/batch-operator';
import { ComponentCss, RuleBody } from '../../../__tests__/support/component-styles';

/**
 * The overview reads two DATE columns — `PostingDate` (recent batches) and `EffectiveDate` (the
 * monthly volume chart) — and must show the STORED day for a viewer west of UTC (golive #168).
 *
 * The driver delivers a DATE as UTC midnight, so in Chicago `2026-10-01T00:00:00Z` is 30 September,
 * 7 PM. Local getters and a zone-less `date` pipe both read it as 30 September. The machine zone is
 * pinned to Chicago here so a regression to either fails on any laptop and on CI.
 */
const WEST_OF_UTC = { ...AUGUST_CLOSE_IN_CHICAGO, MachineZone: 'America/Chicago' };
const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';
const JE_ENTITY = 'MJ_BizApps_Accounting: Journal Entries';
const FIRST_OF_OCTOBER = '2026-10-01T00:00:00.000Z';

const BATCH = {
  ID: '00000000-0000-0000-0000-000000000001',
  JournalEntryBatchNumber: 'JEB-TEST-0001',
  Status: 'Pending',
  TargetSystem: 'BusinessCentral',
  PostingDate: new Date(FIRST_OF_OCTOBER),
  TotalEntries: 3,
  TotalDebits: 100,
  TotalCredits: 100,
  Company: 'Test Company',
};

/** A journal-entry ledger as the database holds it: one `YYYY-MM-DD` EffectiveDate per entry. */
type Ledger = string[];

/** `perMonth[i]` entries in each month from `firstMonth` (`YYYY-MM`) on, spread over days 1–28. */
function ledgerOf(firstMonth: string, perMonth: number[]): Ledger {
  const [year, month] = firstMonth.split('-').map(Number);
  return perMonth.flatMap((n, i) => {
    const index = year * 12 + (month - 1) + i;
    const ym = `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
    return Array.from({ length: n }, (_, k) => `${ym}-${String((k % 28) + 1).padStart(2, '0')}`);
  });
}

/** The page writes every filter as plain T-SQL text, never a per-platform `PlatformSQL`. */
function filterText(p: RunViewParams): string {
  return typeof p.ExtraFilter === 'string' ? p.ExtraFilter : '';
}

/** The days in `ledger` inside the first `EffectiveDate >= '…' AND EffectiveDate < '…'` range of `sql`. */
function inRange(ledger: Ledger, sql: string): Ledger {
  const from = /EffectiveDate >= '([\d-]+)'/.exec(sql)?.[1];
  const before = /EffectiveDate < '([\d-]+)'/.exec(sql)?.[1];
  return from ? ledger.filter(day => day >= from && (!before || day < before)) : [];
}

/**
 * Answers a journal-entry read the way SQL Server would over `ledger`: the EffectiveDate range in
 * `ExtraFilter` selects rows, each aggregate's CASE range counts within them, `count_only` returns
 * no rows, and `MaxRows` caps any rows sent. Aggregate values come back as text, as they do over
 * GraphQL. Anything else this page asks (the Pending count) gets zero.
 */
function answerFromLedger(ledger: Ledger, p: RunViewParams): RunViewResult {
  if (!filterText(p).includes('EffectiveDate')) return viewResult([], 0);
  const matched = inRange(ledger, filterText(p));
  const AggregateResults = p.Aggregates?.map(a => ({
    expression: a.expression,
    alias: a.alias ?? a.expression,
    value: String(inRange(matched, a.expression).length),
  }));
  if (p.ResultType === 'count_only') return { ...viewResult([], matched.length), AggregateResults };
  const rows = matched.map(day => ({ EffectiveDate: `${day}T00:00:00.000Z` }));
  return { ...viewResult(p.MaxRows ? rows.slice(0, p.MaxRows) : rows, matched.length), AggregateResults };
}

/** The page's one journal-entry read for the volume chart. */
function chartRead(spy: ReturnType<typeof stubReads>): RunViewParams {
  const reads = spy.mock.calls[0][0].filter(p => p.EntityName === JE_ENTITY && filterText(p).includes('EffectiveDate'));
  expect(reads).toHaveLength(1);
  return reads[0];
}

/** A RunViews stub over `ledger` whose chart read comes back changed by `change`. */
function stubChartRead(ledger: Ledger, change: (r: RunViewResult) => RunViewResult): void {
  vi.spyOn(RunView.prototype, 'RunViews').mockImplementation(async (ps: RunViewParams[]) =>
    ps.map(p => {
      if (p.EntityName === BATCH_ENTITY) return viewResult([BATCH]);
      const answer = answerFromLedger(ledger, p);
      return p.Aggregates ? change(answer) : answer;
    }),
  );
}

async function renderOverview(): Promise<ComponentFixture<AccountingOverviewPageComponent>> {
  const fixture = TestBed.createComponent(AccountingOverviewPageComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
  fixture.detectChanges();
  return fixture;
}

function stubReads(ledger: Ledger) {
  return vi.spyOn(RunView.prototype, 'RunViews').mockImplementation(async (ps: RunViewParams[]) =>
    ps.map(p => (p.EntityName === BATCH_ENTITY ? viewResult([BATCH]) : answerFromLedger(ledger, p))),
  );
}

describe('AccountingOverviewPageComponent — DATE columns read as the stored day west of UTC (DOM)', () => {
  useBusinessClock(WEST_OF_UTC);

  it('counts an entry dated the 1st in its own month in the volume chart', async () => {
    // Two entries on 1 August and one mid-July; west of UTC a local reading would file the
    // 1 August pair under July.
    stubReads(['2026-07-15', '2026-08-01', '2026-08-01']);
    const fixture = await renderOverview();

    const bars = fixture.componentInstance.MonthlyBars.map(b => [b.Period, b.Count]);
    expect(bars.slice(-2)).toEqual([
      ['2026-07', 1],
      ['2026-08', 2],
    ]);
    const labels = [...fixture.nativeElement.querySelectorAll('.mja-bar-label')].map((el: Element) => el.textContent?.trim());
    expect(labels.slice(-2)).toEqual(["Jul '26", "Aug '26"]);
  });

  it('shows a batch PostingDate of 1 October as Oct 1, not the evening before', async () => {
    stubReads([]);
    const fixture = await renderOverview();

    const row = fixture.nativeElement.querySelector('.mja-batch-num')?.closest('tr') as HTMLTableRowElement | null;
    expect(row, 'the recent-batches row rendered').not.toBeNull();
    expect(row!.cells[2].textContent?.trim()).toBe('Oct 1, 2026');
  });
});

/**
 * The volume chart covers the 14 months up to the current business month, and each bar is a COUNT
 * the database computes, all 14 in one read that scans the window once. The chart used to fetch the entries themselves with `MaxRows: 1500`, so a
 * ledger posting more than ~107 entries a month lost its oldest months and the badge under-reported
 * the total (PR #556 review). Business today is 31 August 2026 in Chicago (1 September in UTC and in
 * Tokyo, the machine zone), so the window is July 2025 to August 2026.
 */
describe('AccountingOverviewPageComponent — the volume chart counts every month in its window (DOM)', () => {
  useBusinessClock(AUGUST_CLOSE_IN_CHICAGO);

  it('asks one read for a count per business month, July 2025 to August 2026, and no entry rows', async () => {
    const spy = stubReads([]);
    await renderOverview();

    expect(spy).toHaveBeenCalledTimes(1);
    const read = chartRead(spy);
    expect(read.ResultType).toBe('count_only');
    expect(read.ExtraFilter).toBe("EffectiveDate >= '2025-07-01' AND EffectiveDate < '2026-09-01'");
    const expressions = (read.Aggregates ?? []).map(a => a.expression);
    expect(expressions).toHaveLength(14);
    expect(expressions[0]).toBe("COUNT(CASE WHEN EffectiveDate >= '2025-07-01' AND EffectiveDate < '2025-08-01' THEN 1 END)");
    expect(expressions[13]).toBe("COUNT(CASE WHEN EffectiveDate >= '2026-08-01' AND EffectiveDate < '2026-09-01' THEN 1 END)");
  });

  it('charts all 14 months exactly on a ledger far past the old 1,500-row cap', async () => {
    // 150 entries a month: 2,100 in the window. The row-fetching chart showed 10 months and 1500.
    // An entry before the window and one dated after this month are not part of the chart.
    stubReads([...ledgerOf('2025-07', Array(14).fill(150)), '2025-06-30', '2026-10-05']);
    const fixture = await renderOverview();

    const bars = fixture.componentInstance.MonthlyBars;
    expect(bars.map(b => b.Period)).toEqual(ledgerOf('2025-07', Array(14).fill(1)).map(day => day.slice(0, 7)));
    expect(bars.every(b => b.Count === 150)).toBe(true);
    expect(fixture.componentInstance.TotalChartEntries).toBe(2100);
    expect(fixture.nativeElement.querySelector('.mja-chart-badge strong')?.textContent?.trim()).toBe('2100');
  });

  it('shows a month with no entries as an empty bar, not a dropped one', async () => {
    stubReads(ledgerOf('2025-07', [5, 0, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 10]));
    const fixture = await renderOverview();

    const august2025 = fixture.componentInstance.MonthlyBars.find(b => b.Period === '2025-08');
    expect(august2025).toMatchObject({ Count: 0, Percentage: 0 });
    expect(fixture.componentInstance.MonthlyBars).toHaveLength(14);
  });

  /** Renders over a 5-a-month ledger whose chart read is changed by `change`; returns what was logged. */
  async function renderWithBrokenChart(change: (r: RunViewResult) => RunViewResult) {
    stubChartRead(ledgerOf('2025-07', Array(14).fill(5)), change);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const fixture = await renderOverview();
    expect(fixture.componentInstance.MonthlyBars).toEqual([]);
    expect(fixture.nativeElement.querySelector('.mja-chart-error')?.textContent).toContain('Could not load posting history');
    expect(fixture.nativeElement.textContent).not.toContain('Loading posting history');
    return error;
  }

  it('draws no chart, and says why, when the read fails', async () => {
    const error = await renderWithBrokenChart(r => ({ ...r, Success: false, ErrorMessage: 'timeout' }));
    expect(error).toHaveBeenCalledWith(expect.stringContaining('volume chart: timeout'));
  });

  it('draws no chart, and says why, when one month cannot be counted', async () => {
    // A value beside an error is not a count: drawing it would show a quiet month.
    const error = await renderWithBrokenChart(r => ({
      ...r,
      AggregateResults: r.AggregateResults?.map((a, i) => (i === 7 ? { ...a, value: '0', error: 'refused' } : a)),
    }));
    expect(error).toHaveBeenCalledWith(expect.stringContaining('month 2026-02: refused'));
  });

  it('draws no chart when a count comes back as something other than a whole number', async () => {
    const error = await renderWithBrokenChart(r => ({
      ...r,
      AggregateResults: r.AggregateResults?.map((a, i) => (i === 7 ? { ...a, value: 'n/a' } : a)),
    }));
    expect(error).toHaveBeenCalledWith(expect.stringContaining('month 2026-02: no count returned'));
  });

  it('draws no chart when fewer counts come back than months asked', async () => {
    const error = await renderWithBrokenChart(r => ({ ...r, AggregateResults: r.AggregateResults?.slice(0, 13) }));
    expect(error).toHaveBeenCalledWith(expect.stringContaining('month 2026-08: no count returned'));
  });

  it('asks only for the batch columns the page shows or tallies', async () => {
    const spy = stubReads([]);
    await renderOverview();

    const batches = spy.mock.calls[0][0].find(p => p.EntityName === BATCH_ENTITY);
    expect([...(batches?.Fields ?? [])].sort()).toEqual(
      ['Company', 'ID', 'JournalEntryBatchNumber', 'PostingDate', 'Status', 'TargetSystem', 'TotalDebits', 'TotalEntries'],
    );
  });
});

describe('AccountingOverviewPageComponent — the volume chart window crosses a year boundary (DOM)', () => {
  // 15 January 2027, midday in Chicago: the window is December 2025 to January 2027.
  useBusinessClock({ ...AUGUST_CLOSE_IN_CHICAGO, Instant: new Date('2027-01-15T18:00:00.000Z') });

  it('starts in December two years back and ends with January', async () => {
    const spy = stubReads([]);
    await renderOverview();

    const read = chartRead(spy);
    expect(read.ExtraFilter).toBe("EffectiveDate >= '2025-12-01' AND EffectiveDate < '2027-02-01'");
    const expressions = (read.Aggregates ?? []).map(a => a.expression);
    expect(expressions[0]).toBe("COUNT(CASE WHEN EffectiveDate >= '2025-12-01' AND EffectiveDate < '2026-01-01' THEN 1 END)");
    expect(expressions[13]).toBe("COUNT(CASE WHEN EffectiveDate >= '2027-01-01' AND EffectiveDate < '2027-02-01' THEN 1 END)");
  });
});

describe('AccountingOverviewPageComponent — Build Batch needs the batch-operator grant (#448, DOM)', () => {
  const USER_ID = '00000000-0000-0000-0000-0000000000a1';

  beforeEach(() => {
    stubReads([]);
  });

  async function buildButtonsFor(holdsGrant: boolean): Promise<string[]> {
    const user = new UserInfo();
    user.ID = USER_ID;
    const provider = { CurrentUser: user, Authorizations: BatchOperatorCatalog(holdsGrant ? [USER_ID] : []) };
    vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue(provider as unknown as IMetadataProvider);
    const fixture = TestBed.createComponent(AccountingOverviewPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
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
