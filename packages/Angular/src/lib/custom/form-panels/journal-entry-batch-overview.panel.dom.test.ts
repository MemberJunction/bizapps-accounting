import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { RunView } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { LoadCustomForms } from '../custom-forms.module';
import {
  JournalEntryBatchOverviewComponent,
  JournalEntryBatchOverviewPanel,
} from './journal-entry-batch-overview.panel';
import { viewResult } from '../../../__tests__/support/business-clock';
import { entityObject, installStubProvider, stubEntityInfo } from '../../../__tests__/support/entity-stubs';

const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';

describe('JournalEntryBatchOverviewPanel & Component — ui-primitives-core & registration (DOM)', () => {
  beforeEach(() => {
    installStubProvider([
      stubEntityInfo(BATCH_ENTITY, [
        'ID',
        'JournalEntryBatchNumber',
        'Status',
        'TargetSystem',
        'TotalEntries',
        'TotalDebits',
        'PostingDate',
        'BatchedAt',
        'ExternalJournalEntryBatchRef',
      ]),
    ]);
  });

  it('retains BaseFormPanel ClassFactory registration with unchanged slot and sortKey', () => {
    LoadCustomForms();
    void JournalEntryBatchOverviewPanel;

    const regs = MJGlobal.Instance.ClassFactory.GetAllRegistrations(BaseFormPanel);
    const reg = regs.find((r) => r.Key === 'form-panel:JournalEntryBatches:overview');

    expect(reg).toBeDefined();
    expect(reg?.SubClass).toBe(JournalEntryBatchOverviewPanel);
    expect(reg?.Metadata).toMatchObject({
      entity: BATCH_ENTITY,
      slot: 'before-fields',
      sortKey: 100,
      contributionKey: 'overview',
    });
  });

  it('renders bare frameless mj-surface, 4 mj-cards, mj-rows, mj-icons, mj-badges, and footer mj-metrics', async () => {
    vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue(
      viewResult([
        { ID: 'je-1', EntryNumber: 'JE-1001', EffectiveDate: '2026-10-05', Description: 'Invoice batch', Status: 'Batched' },
      ]),
    );

    const batch = await entityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY);
    batch.NewRecord();
    batch.ID = '33333333-3333-4333-8333-333333333301';
    batch.Status = 'Approved';
    batch.TargetSystem = 'QuickBooks';
    batch.TotalEntries = 5;
    batch.TotalDebits = 4200;
    batch.ExternalJournalEntryBatchRef = 'QB-991';

    const fixture = TestBed.createComponent(JournalEntryBatchOverviewComponent);
    fixture.componentRef.setInput('Record', batch);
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
    expect(el.textContent).toContain('$4,200.00');
    expect(el.textContent).toContain('5 JEs');
    expect(el.textContent).toContain('QB-991');
    expect(el.textContent).toContain('JE-1001');
  });

  it('renders explicit Error badge when RunView fails or throws', async () => {
    vi.spyOn(RunView.prototype, 'RunView').mockRejectedValue(new Error('Member query timeout'));

    const batch = await entityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY);
    batch.NewRecord();
    batch.ID = '33333333-3333-4333-8333-333333333302';

    const fixture = TestBed.createComponent(JournalEntryBatchOverviewComponent);
    fixture.componentRef.setInput('Record', batch);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Member query timeout');
    expect(el.textContent).toContain('Error');
  });
});
