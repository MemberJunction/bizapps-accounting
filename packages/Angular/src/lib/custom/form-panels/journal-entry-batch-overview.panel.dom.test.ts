import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { RunView } from '@memberjunction/core';
import { BaseFormsModule } from '@memberjunction/ng-base-forms';
import { LinkDirectivesModule } from '@memberjunction/ng-link-directives';
import {
  MJBadgeComponent,
  MJCardBodyDirective,
  MJCardComponent,
  MJCardFooterDirective,
  MJCardHeaderDirective,
  MJIconComponent,
  MJMetricComponent,
  MJRowComponent,
  MJRowContentDirective,
  MJRowLeadingDirective,
  MJRowTrailingDirective,
  MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { JournalEntryBatchOverviewComponent } from './journal-entry-batch-overview.panel';
import { viewResult } from '../../../__tests__/support/business-clock';
import { entityObject, installStubProvider, stubEntityInfo } from '../../../__tests__/support/entity-stubs';

const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';

describe('JournalEntryBatchOverviewComponent (DOM)', () => {
  beforeEach(async () => {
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

    await TestBed.configureTestingModule({
      imports: [
        CommonModule,
        BaseFormsModule,
        LinkDirectivesModule,
        MJSurfaceComponent,
        MJCardComponent,
        MJCardHeaderDirective,
        MJCardBodyDirective,
        MJCardFooterDirective,
        MJBadgeComponent,
        MJMetricComponent,
        MJRowComponent,
        MJRowLeadingDirective,
        MJRowContentDirective,
        MJRowTrailingDirective,
        MJIconComponent,
        JournalEntryBatchOverviewComponent,
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
  });

  it('renders bare frameless mj-surface root, 4 mj-cards, mj-rows, and 12 mj-metrics with populated batch totals and entries', async () => {
    vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue(
      viewResult([
        {
          ID: 'je-101',
          EntryNumber: 'JE-2026-0101',
          EffectiveDate: '2026-11-15T00:00:00.000Z',
          Description: 'USD billing run',
          Status: 'Batched',
        },
        {
          ID: 'je-102',
          EntryNumber: 'JE-2026-0102',
          EffectiveDate: '2026-11-15T00:00:00.000Z',
          Description: 'EUR billing run',
          Status: 'Batched',
        },
      ]),
    );

    const batch = await entityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY);
    batch.NewRecord();
    batch.ID = 'batch-100';
    batch.JournalEntryBatchNumber = 'JEB-2026-100';
    batch.Status = 'Posted';
    batch.TargetSystem = 'Other';
    batch.TotalEntries = 2;
    batch.TotalDebits = 48250.75;
    batch.ExternalJournalEntryBatchRef = 'EXT-8821';

    const fixture = TestBed.createComponent(JournalEntryBatchOverviewComponent);
    fixture.componentRef.setInput('Record', batch);
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.MemberEntries).toHaveLength(2));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const rootSurface = el.querySelector('mj-surface');
    expect(rootSurface).not.toBeNull();
    expect(rootSurface?.classList.contains('mj-surface-bare')).toBe(true);
    expect(rootSurface?.classList.contains('mj-surface-frameless')).toBe(true);

    expect(el.querySelectorAll('mj-card')).toHaveLength(4);
    expect(el.querySelectorAll('mj-row')).toHaveLength(4);
    expect(el.querySelectorAll('mj-badge').length).toBeGreaterThanOrEqual(8);

    const metricLabels = Array.from(el.querySelectorAll('mj-metric .mj-metric-label')).map((n) =>
      n.textContent?.trim(),
    );
    expect(metricLabels).toEqual([
      'Total Debits',
      'Total Entries',
      'Net Variance',
      'Target ERP',
      'Posting Date',
      'Status',
      'Total Members',
      'Audit Check',
      'Bridge State',
      'Connector',
      'External Ref',
      'Health',
    ]);

    const metricValues = Array.from(el.querySelectorAll('mj-metric .mj-metric-value')).map((n) =>
      n.textContent?.trim(),
    );
    expect(metricValues[0]).toBe('$48,250.75');
    expect(metricValues[1]).toBe('2 JEs');
    expect(metricValues[6]).toBe('2 Records');
    expect(metricValues[10]).toBe('EXT-8821');
    expect(el.textContent).toContain('2 Loaded');
  });

  it('handles empty batch and null Record cleanly with zero counts and empty state', async () => {
    vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue(viewResult([], 0));

    const fixture = TestBed.createComponent(JournalEntryBatchOverviewComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('0 Loaded');
    expect(el.textContent).toContain('No member journal entries loaded for this batch.');
    const metricValues = Array.from(el.querySelectorAll('mj-metric .mj-metric-value')).map((n) =>
      n.textContent?.trim(),
    );
    expect(metricValues[0]).toBe('$0.00');
    expect(metricValues[1]).toBe('0 JEs');
    expect(metricValues[6]).toBe('0 Records');
  });
});
