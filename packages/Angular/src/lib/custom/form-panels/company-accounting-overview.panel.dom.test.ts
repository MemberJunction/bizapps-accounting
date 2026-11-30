import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { BaseFormPanel, BaseFormsModule } from '@memberjunction/ng-base-forms';
import { MJGlobal } from '@memberjunction/global';
import { RunView, RunViewParams, type RunViewResult } from '@memberjunction/core';
import type { MJCompanyEntity } from '@memberjunction/core-entities';
import { LoadCustomForms } from '../custom-forms.module';
import {
  CompanyAccountingOverviewComponent,
  CompanyAccountingOverviewPanel,
} from './company-accounting-overview.panel';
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
const COMPANY_ENTITY = 'MJ: Companies';
const PROFILE_ENTITY = 'MJ_BizApps_Accounting: Accounting Company Profiles';

describe('CompanyAccountingOverviewComponent — PostingDate reads as the stored day west of UTC (DOM)', () => {
  useBusinessClock(WEST_OF_UTC);

  beforeEach(() => {
    installStubProvider([stubEntityInfo(COMPANY_ENTITY, ['ID', 'Name'])]);
    TestBed.overrideComponent(CompanyAccountingOverviewComponent, { set: { imports: [CommonModule, BaseFormsModule], schemas: [CUSTOM_ELEMENTS_SCHEMA] } });
    // `simple` results arrive as JSON: the DATE column is an ISO string at UTC midnight.
    vi.spyOn(RunView.prototype, 'RunView').mockImplementation(async (p: RunViewParams) =>
      p.EntityName === BATCH_ENTITY
        ? viewResult([{ ID: 'b-1', JournalEntryBatchNumber: 'JEB-0001', PostingDate: '2026-10-01T00:00:00.000Z', TotalDebits: 100, Status: 'Posted' }])
        : viewResult([], 0),
    );
  });

  it('shows a PostingDate of 1 October as Oct 1, not the evening before', async () => {
    const company = await entityObject<MJCompanyEntity>(COMPANY_ENTITY);
    company.NewRecord();
    company.ID = '11111111-0000-4000-8000-000000000001';

    const fixture = TestBed.createComponent(CompanyAccountingOverviewComponent);
    fixture.componentInstance.Record = company;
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

describe('CompanyAccountingOverviewPanel & Component — ui-primitives-core & registration (DOM)', () => {
  beforeEach(() => {
    installStubProvider([stubEntityInfo(COMPANY_ENTITY, ['ID', 'Name'])]);
  });

  it('retains both BaseFormPanel ClassFactory registrations with unchanged slots and sortKeys', () => {
    LoadCustomForms();
    void CompanyAccountingOverviewPanel;

    const regs = MJGlobal.Instance.ClassFactory.GetAllRegistrations(BaseFormPanel);
    const companyReg = regs.find((r) => r.Key === 'form-panel:Companies:accounting-overview');
    const profileReg = regs.find((r) => r.Key === 'form-panel:AccountingCompanyProfiles:overview');

    expect(companyReg?.SubClass).toBe(CompanyAccountingOverviewPanel);
    expect(companyReg?.Metadata).toMatchObject({
      entity: COMPANY_ENTITY,
      slot: 'before-fields',
      sortKey: 20,
      contributionKey: 'overview',
    });

    expect(profileReg?.SubClass).toBe(CompanyAccountingOverviewPanel);
    expect(profileReg?.Metadata).toMatchObject({
      entity: PROFILE_ENTITY,
      slot: 'before-fields',
      sortKey: 100,
      contributionKey: 'overview',
    });
  });

  it('renders bare frameless mj-surface, 4 mj-cards, mj-rows, mj-icons, mj-badges, and footer mj-metrics', async () => {
    vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue(
      viewResult([
        {
          ID: 'b-10',
          JournalEntryBatchNumber: 'BAT-200',
          PostingDate: '2026-10-15T00:00:00.000Z',
          TotalDebits: 5000,
          Status: 'Posted',
          TargetSystem: 'BusinessCentral',
        },
      ]),
    );

    const company = await entityObject<MJCompanyEntity>(COMPANY_ENTITY);
    company.NewRecord();
    company.ID = '11111111-0000-4000-8000-000000000010';

    const fixture = TestBed.createComponent(CompanyAccountingOverviewComponent);
    fixture.componentRef.setInput('Record', company);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const surface = el.querySelector('mj-surface');
    expect(surface?.classList.contains('mj-surface-bare')).toBe(true);
    expect(surface?.classList.contains('mj-surface-frameless')).toBe(true);
    expect(el.querySelectorAll('mj-card')).toHaveLength(4);
    expect(el.querySelectorAll('mj-row')).toHaveLength(4);
    expect(el.querySelectorAll('mj-icon').length).toBeGreaterThanOrEqual(4);
    expect(el.querySelectorAll('mj-badge').length).toBeGreaterThanOrEqual(8);
    expect(el.querySelectorAll('mj-metric')).toHaveLength(12);
    expect(el.textContent).toContain('6-Month ERP Batch Volume');
    expect(el.textContent).toContain('Core GL Account Mappings');
    expect(el.textContent).toContain('Recent ERP Batches');
    expect(el.textContent).toContain('Tax Nexus & Structure');
    expect(el.textContent).toContain('BAT-200');
  });

  it('renders explicit Error badge when RunView returns Success:false', async () => {
    vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue({
      Success: false,
      Results: [],
      RowCount: 0,
      TotalRowCount: 0,
      ExecutionTime: 0,
      ErrorMessage: 'Batch query failed',
    });

    const company = await entityObject<MJCompanyEntity>(COMPANY_ENTITY);
    company.NewRecord();
    company.ID = '11111111-0000-4000-8000-000000000011';

    const fixture = TestBed.createComponent(CompanyAccountingOverviewComponent);
    fixture.componentRef.setInput('Record', company);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Batch query failed');
    expect(el.textContent).toContain('Error');
  });

  it('renders mj-loading while batches are loading and replaces it once RunView settles', async () => {
    let resolveView!: (res: RunViewResult) => void;
    const pending = new Promise<RunViewResult>((resolve) => {
      resolveView = resolve;
    });
    vi.spyOn(RunView.prototype, 'RunView').mockReturnValue(pending);

    const company = await entityObject<MJCompanyEntity>(COMPANY_ENTITY);
    company.NewRecord();
    company.ID = '11111111-0000-4000-8000-000000000012';

    const fixture = TestBed.createComponent(CompanyAccountingOverviewComponent);
    fixture.componentRef.setInput('Record', company);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.IsLoading).toBe(true);
    expect(el.querySelector('mj-loading')).not.toBeNull();
    expect(el.textContent).not.toContain('No recent ERP batches found');

    resolveView(viewResult([], 0));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.componentInstance.IsLoading).toBe(false);
    expect(el.querySelector('mj-loading')).toBeNull();
    expect(el.textContent).toContain('No recent ERP batches found for this company.');
  });
});
