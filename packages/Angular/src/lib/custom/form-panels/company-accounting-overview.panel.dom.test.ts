import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel, BaseFormsModule } from '@memberjunction/ng-base-forms';
import { RunView, RunViewParams } from '@memberjunction/core';
import type { MJCompanyEntity } from '@memberjunction/core-entities';
import { CustomFormsModule } from '../custom-forms.module';
import { CompanyAccountingOverviewComponent, CompanyAccountingOverviewPanel } from './company-accounting-overview.panel';
import { AUGUST_CLOSE_IN_CHICAGO, useBusinessClock, viewResult } from '../../../__tests__/support/business-clock';
import { entityObject, installStubProvider, stubEntityInfo } from '../../../__tests__/support/entity-stubs';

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

describe('CompanyAccountingOverviewPanel — UI Primitives & ClassFactory (DOM)', () => {
  beforeEach(async () => {
    installStubProvider([stubEntityInfo('MJ: Companies', ['ID', 'Name'])]);
    vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue(viewResult([], 0));

    await TestBed.configureTestingModule({
      imports: [CustomFormsModule],
    }).compileComponents();
  });

  it('keeps BaseFormPanel ClassFactory registrations for Companies and Accounting Company Profiles', () => {
    const companyReg = MJGlobal.Instance.ClassFactory.GetRegistration(
      BaseFormPanel,
      'form-panel:Companies:accounting-overview',
    );
    expect(companyReg).toBeDefined();
    expect(companyReg?.SubClass).toBe(CompanyAccountingOverviewPanel);
    expect(companyReg?.Metadata).toMatchObject({
      entity: 'MJ: Companies',
      slot: 'before-fields',
      sortKey: 20,
      contributionKey: 'overview',
    });

    const profileReg = MJGlobal.Instance.ClassFactory.GetRegistration(
      BaseFormPanel,
      'form-panel:AccountingCompanyProfiles:overview',
    );
    expect(profileReg).toBeDefined();
    expect(profileReg?.SubClass).toBe(CompanyAccountingOverviewPanel);
    expect(profileReg?.Metadata).toMatchObject({
      entity: 'MJ_BizApps_Accounting: Accounting Company Profiles',
      slot: 'before-fields',
      sortKey: 100,
      contributionKey: 'overview',
    });
  });

  it('renders bare frameless mj-surface, 4 mj-cards, mj-badge, mj-row, and all 12 mj-metrics in baseline order', async () => {
    const company = await entityObject<MJCompanyEntity>('MJ: Companies');
    company.LoadFromData({ ID: '11111111-0000-4000-8000-000000000002', Name: 'Emmental Holdings' });

    const fixture = TestBed.createComponent(CompanyAccountingOverviewComponent);
    fixture.componentRef.setInput('Record', company);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const surface = el.querySelector('mj-surface');
    expect(surface).not.toBeNull();
    expect(surface?.classList.contains('mj-surface-bare')).toBe(true);
    expect(surface?.classList.contains('mj-surface-frameless')).toBe(true);

    expect(el.querySelectorAll('mj-card').length).toBe(4);
    expect(el.querySelectorAll('mj-row').length).toBe(4);
    expect(el.querySelectorAll('mj-badge').length).toBeGreaterThanOrEqual(8);

    const metricLabels = Array.from(el.querySelectorAll('mj-metric .mj-metric-label')).map((m) =>
      m.textContent?.trim(),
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
  });
});
