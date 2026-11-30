import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { RunView } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { CustomFormsModule } from '../custom-forms.module';
import { JournalEntryBatchOverviewComponent, JournalEntryBatchOverviewPanel } from './journal-entry-batch-overview.panel';
import { viewResult } from '../../../__tests__/support/business-clock';
import { entityObject, installStubProvider, stubEntityInfo } from '../../../__tests__/support/entity-stubs';

const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';
const BATCH_ID = '00000000-0000-0000-0000-000000000502';

describe('JournalEntryBatchOverviewPanel (DOM + ClassFactory)', () => {
    beforeEach(async () => {
        installStubProvider([
            stubEntityInfo(BATCH_ENTITY, [
                'ID',
                'JournalEntryBatchNumber',
                'Status',
                'TargetSystem',
                'PostingDate',
                'TotalEntries',
                'TotalDebits',
                'BatchedAt',
                'ExternalJournalEntryBatchRef',
            ]),
        ]);
        await TestBed.configureTestingModule({
            imports: [CustomFormsModule],
        }).compileComponents();
    });

    it('keeps BaseFormPanel ClassFactory registration for Journal Entry Batches overview', () => {
        const reg = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseFormPanel,
            'form-panel:JournalEntryBatches:overview',
        );
        expect(reg).toBeDefined();
        expect(reg?.SubClass).toBe(JournalEntryBatchOverviewPanel);
        expect(reg?.Metadata).toMatchObject({
            entity: BATCH_ENTITY,
            slot: 'before-fields',
            sortKey: 100,
            contributionKey: 'overview',
        });
    });

    it('renders bare frameless mj-surface, 4 mj-cards, mj-badge, mj-row, and all 12 mj-metrics in baseline order', async () => {
        vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue(
            viewResult([
                {
                    ID: 'je-1',
                    EntryNumber: 'JE-0001',
                    EffectiveDate: '2026-09-29',
                    Description: 'AR Invoice Revenue',
                    Status: 'Batched',
                },
            ]),
        );

        const batch = await entityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY);
        batch.LoadFromData({
            ID: BATCH_ID,
            JournalEntryBatchNumber: 'BAT-2026-09',
            Status: 'Approved',
            TargetSystem: 'BusinessCentral',
            PostingDate: '2026-09-30T00:00:00.000Z',
            TotalEntries: 1,
            TotalDebits: 4200,
            ExternalJournalEntryBatchRef: 'BC-100',
        });

        const fixture = TestBed.createComponent(JournalEntryBatchOverviewComponent);
        fixture.componentRef.setInput('Record', batch);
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
    });
});
