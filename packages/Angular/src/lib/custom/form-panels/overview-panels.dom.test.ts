import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { RunView } from '@memberjunction/core';
import type { MJCompanyEntity } from '@memberjunction/core-entities';
import { CompanyAccountingOverviewComponent } from './company-accounting-overview.panel';
import { viewResult } from '../../../__tests__/support/business-clock';
import { entityObject, installStubProvider, stubEntityInfo } from '../../../__tests__/support/entity-stubs';

/**
 * golive #300: the company overview mini-dashboard must mount. `mj-card`'s tools and footer slots
 * are TemplateRef directives, so they only work on an `<ng-template>`; on a `<div>` Angular throws
 * NG0201 (No provider for TemplateRef) and the form-panel slot drops the whole panel. The batch
 * form's own mount is covered in `journal-entry-batch-journal.panel.dom.test.ts`.
 */
const COMPANY_ENTITY = 'MJ: Companies';
const BATCH_ID = '00000000-0000-0000-0000-000000000300';

describe('the company overview panel mounts with its card tools and footers (#300)', () => {
  beforeEach(() => {
    installStubProvider([
      stubEntityInfo(COMPANY_ENTITY, ['ID', 'Name']),
    ]);
  });

  it('renders a company\'s recent batches', async () => {
    vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue(viewResult([
      { ID: 'b-1', JournalEntryBatchNumber: 'BATCH-0001', PostingDate: '2026-09-29', TotalDebits: 100, Status: 'Pending', TargetSystem: 'BusinessCentral' },
    ]));
    const company = await entityObject<MJCompanyEntity>(COMPANY_ENTITY);
    company.NewRecord();
    company.ID = BATCH_ID;

    const fixture = TestBed.createComponent(CompanyAccountingOverviewComponent);
    fixture.componentRef.setInput('Record', company);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('1 Logged');
    expect(el.textContent).toContain('BATCH-0001');
  });
});
