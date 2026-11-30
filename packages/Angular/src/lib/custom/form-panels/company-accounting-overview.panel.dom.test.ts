import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { BaseFormsModule } from '@memberjunction/ng-base-forms';
import { RunView, RunViewParams } from '@memberjunction/core';
import type { MJCompanyEntity } from '@memberjunction/core-entities';
import { CompanyAccountingOverviewComponent } from './company-accounting-overview.panel';
import { AUGUST_CLOSE_IN_CHICAGO, useBusinessClock, viewResult } from '../../../__tests__/support/business-clock';

/**
 * The Company form's "Recent ERP Batches" card shows each batch's `PostingDate`, a DATE column the
 * driver delivers as UTC midnight (golive #168). In Chicago `2026-10-01T00:00:00Z` is 30 September,
 * 7 PM, so a local-getter `toLocaleDateString` printed "Sep 30". The machine zone is pinned west of
 * UTC so a regression fails on any laptop and on CI.
 *
 * The component's own template renders; only the MJ card shell is swapped for plain elements — its
 * structural directives need a host card that has no bearing on how a date is printed.
 */
const WEST_OF_UTC = { ...AUGUST_CLOSE_IN_CHICAGO, MachineZone: 'America/Chicago' };
const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';

describe('CompanyAccountingOverviewComponent — PostingDate reads as the stored day west of UTC (DOM)', () => {
  useBusinessClock(WEST_OF_UTC);

  beforeEach(() => {
    TestBed.overrideComponent(CompanyAccountingOverviewComponent, { set: { imports: [CommonModule, BaseFormsModule], schemas: [CUSTOM_ELEMENTS_SCHEMA] } });
    // `simple` results arrive as JSON: the DATE column is an ISO string at UTC midnight.
    vi.spyOn(RunView.prototype, 'RunView').mockImplementation(async (p: RunViewParams) =>
      p.EntityName === BATCH_ENTITY
        ? viewResult([{ ID: 'b-1', JournalEntryBatchNumber: 'JEB-0001', PostingDate: '2026-10-01T00:00:00.000Z', TotalDebits: 100, Status: 'Posted' }])
        : viewResult([], 0),
    );
  });

  it('shows a PostingDate of 1 October as Oct 1, not the evening before', async () => {
    const fixture = TestBed.createComponent(CompanyAccountingOverviewComponent);
    fixture.componentInstance.Record = { ID: '11111111-0000-4000-8000-000000000001' } as MJCompanyEntity;
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.Batches).toHaveLength(1));
    fixture.detectChanges();

    const row = [...fixture.nativeElement.querySelectorAll('tr')].find((tr: HTMLTableRowElement) =>
      tr.cells[0]?.textContent?.trim() === 'JEB-0001',
    ) as HTMLTableRowElement | undefined;
    expect(row, 'the recent-batches row rendered').toBeDefined();
    expect(row!.cells[1].textContent?.trim()).toBe('Oct 1');
  });
});

describe('CompanyAccountingOverviewComponent — ui-primitives-core KPI, card, and null/zero handling (DOM)', () => {
  beforeEach(() => {
    vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue(viewResult([], 0));
  });

  it('renders bare mj-surface root, 4 mj-cards, mj-rows, mj-badges, and 12 mj-metrics with zero batches', async () => {
    const fixture = TestBed.createComponent(CompanyAccountingOverviewComponent);
    fixture.componentInstance.Record = { ID: '11111111-0000-4000-8000-000000000002' } as MJCompanyEntity;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const rootSurface = el.querySelector('mj-surface');
    expect(rootSurface).not.toBeNull();
    expect(rootSurface?.classList.contains('mj-surface-bare')).toBe(true);
    expect(rootSurface?.classList.contains('mj-surface-frameless')).toBe(true);

    const cards = Array.from(el.querySelectorAll('mj-card'));
    expect(cards).toHaveLength(4);
    expect(Array.from(el.querySelectorAll('mj-row')).length).toBe(4);
    expect(Array.from(el.querySelectorAll('mj-badge')).length).toBeGreaterThanOrEqual(8);

    const metricLabels = Array.from(el.querySelectorAll('mj-metric .mj-metric-label')).map((n) =>
      n.textContent?.trim(),
    );
    expect(metricLabels).toEqual([
      'Avg / Mo',
      'Total Batches',
      'Pace',
      'Role Mappings',
      'Netting Rules',
      'GL Health',
      'Batches',
      'Last Sync',
      'Integrity',
      'Nexus Count',
      'Intercompany',
      'Compliance',
    ]);

    const metricValues = Array.from(el.querySelectorAll('mj-metric .mj-metric-value')).map((n) =>
      n.textContent?.trim(),
    );
    expect(metricValues[1]).toBe('0 Recent');
    expect(metricValues[6]).toBe('0 Total');
    expect(el.textContent).toContain('0 Logged');
    expect(el.textContent).toContain('No recent ERP batches found for this company.');
  });

  it('formats null and zero TotalDebits cleanly without throwing when batches have 0 or null amounts', async () => {
    vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue(
      viewResult([
        { ID: 'b-zero', JournalEntryBatchNumber: 'JEB-ZERO', PostingDate: '2026-10-02T00:00:00.000Z', TotalDebits: 0, Status: 'Draft' },
        { ID: 'b-null', JournalEntryBatchNumber: 'JEB-NULL', PostingDate: null, TotalDebits: null, Status: 'Pending' },
      ]),
    );

    const fixture = TestBed.createComponent(CompanyAccountingOverviewComponent);
    fixture.componentInstance.Record = { ID: '11111111-0000-4000-8000-000000000003' } as MJCompanyEntity;
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.Batches).toHaveLength(2));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('2 Logged');
    expect(el.textContent).toContain('$0.00');
    expect(el.textContent).toContain('—');
  });
});
