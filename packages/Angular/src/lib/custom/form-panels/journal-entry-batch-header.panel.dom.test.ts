import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { UserInfoEngine } from '@memberjunction/core-entities';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { CustomFormsModule } from '../custom-forms.module';
import { JournalEntryBatchHeaderPanel } from './journal-entry-batch-header.panel';
import { entityObject, installStubProvider, stubEntityInfo } from '../../../__tests__/support/entity-stubs';

const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';

describe('JournalEntryBatchHeaderPanel (DOM + ClassFactory)', () => {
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
            ]),
        ]);
        vi.spyOn(UserInfoEngine.Instance, 'GetSetting').mockReturnValue(undefined);
        vi.spyOn(UserInfoEngine.Instance, 'SetSettingDebounced').mockImplementation(() => {});

        await TestBed.configureTestingModule({
            imports: [CustomFormsModule],
        }).compileComponents();
    });

    it('keeps BaseFormPanel ClassFactory registration for Journal Entry Batches header', () => {
        const reg = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseFormPanel,
            'form-panel:JournalEntryBatches:header',
        );
        expect(reg).toBeDefined();
        expect(reg?.SubClass).toBe(JournalEntryBatchHeaderPanel);
        expect(reg?.Metadata).toMatchObject({
            entity: BATCH_ENTITY,
            slot: 'header',
            sortKey: 100,
            contributionKey: 'header',
        });
    });

    it('renders bare frameless mj-surface, mj-card, mj-badge, and mj-metric with baseline label order', async () => {
        const batch = await entityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY);
        batch.NewRecord();
        batch.JournalEntryBatchNumber = 'BAT-2026-01';
        batch.Status = 'Posted';
        batch.TargetSystem = 'BusinessCentral';
        batch.TotalEntries = 4;
        batch.TotalDebits = 1250;

        const fixture = TestBed.createComponent(JournalEntryBatchHeaderPanel);
        fixture.componentInstance.Record = batch;
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        const el = fixture.nativeElement as HTMLElement;
        const surface = el.querySelector('mj-surface');
        expect(surface).not.toBeNull();
        expect(surface?.classList.contains('mj-surface-bare')).toBe(true);
        expect(surface?.classList.contains('mj-surface-frameless')).toBe(true);

        expect(el.querySelector('mj-card')).not.toBeNull();
        const badges = Array.from(el.querySelectorAll('mj-badge')).map((b) => b.textContent?.trim());
        expect(badges).toEqual(['Posted', 'BusinessCentral']);

        const metricLabels = Array.from(el.querySelectorAll('mj-metric .mj-metric-label')).map((m) =>
            m.textContent?.trim(),
        );
        expect(metricLabels).toEqual([
            'Total Volume',
            'Member Entries',
            'Target ERP',
            'Transmission Status',
        ]);
    });

    it('maps StatusBadgeTone across batch statuses', async () => {
        const batch = await entityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY);
        batch.NewRecord();
        const fixture = TestBed.createComponent(JournalEntryBatchHeaderPanel);
        fixture.componentInstance.Record = batch;

        const cases: Array<[mjBizAppsAccountingJournalEntryBatchEntity['Status'], string]> = [
            ['Posted', 'success'],
            ['Approved', 'info'],
            ['Sent', 'warning'],
            ['Failed', 'error'],
            ['Pending', 'neutral'],
        ];

        for (const [status, expectedTone] of cases) {
            batch.Status = status;
            expect(fixture.componentInstance.StatusBadgeTone).toBe(expectedTone);
        }
    });
});
