import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { UserInfoEngine } from '@memberjunction/core-entities';
import { NavigationService } from '@memberjunction/ng-shared';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { CustomFormsModule, LoadJournalEntryFormPanels } from '../custom-forms.module';
import { JournalEntryBatchHeaderPanel } from './journal-entry-batch-header.panel';
import {
    AuthenticatedPanelTestProvider,
    buildPanelEntityInfo,
    createPanelTestUser,
    createTestHostFormComponent,
    installTypedPanelProvider,
} from '../../../__tests__/support/form-panel-test-stubs';

const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';
const BATCH_ID = '22222222-2222-4222-8222-222222222222';

describe('JournalEntryBatchHeaderPanel (DOM + ClassFactory + ui-primitives-core)', () => {
    beforeEach(async () => {
        LoadJournalEntryFormPanels();
        void JournalEntryBatchHeaderPanel;

        const provider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(BATCH_ENTITY, ['ID', 'JournalEntryBatchNumber', 'Status', 'TargetSystem', 'TotalEntries', 'TotalDebits', 'PostingDate'])],
            createPanelTestUser(),
        );
        installTypedPanelProvider(provider);

        vi.spyOn(UserInfoEngine.Instance, 'GetSetting').mockReturnValue('');
        vi.spyOn(UserInfoEngine.Instance, 'SetSettingDebounced').mockImplementation(() => undefined);

        await TestBed.configureTestingModule({
            imports: [CustomFormsModule],
            providers: [
                {
                    provide: NavigationService,
                    useValue: { OpenEntityRecord: vi.fn(), OpenNavItemByName: vi.fn(async () => undefined) },
                },
            ],
        }).compileComponents();
    });

    it('preserves BaseFormPanel ClassFactory registration and slot/sortKey metadata', () => {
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

    it('renders mj-surface, mj-card, mj-badge chips, and 4 mj-metric blocks in unchanged order', async () => {
        const provider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(BATCH_ENTITY, ['ID', 'JournalEntryBatchNumber', 'Status', 'TargetSystem', 'TotalEntries', 'TotalDebits', 'PostingDate'])],
            createPanelTestUser(),
        );
        const batch = await provider.GetEntityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY);
        batch.NewRecord();
        batch.ID = BATCH_ID;
        batch.JournalEntryBatchNumber = 'BAT-2026-014';
        batch.TargetSystem = 'BusinessCentral';
        batch.Status = 'Posted';
        batch.TotalEntries = 4;
        batch.TotalDebits = 48250;

        const fixture = TestBed.createComponent(JournalEntryBatchHeaderPanel);
        fixture.componentRef.setInput('Record', batch);
        fixture.componentRef.setInput('FormComponent', createTestHostFormComponent());
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        const el = fixture.nativeElement as HTMLElement;
        expect(el.querySelector('mj-surface')).not.toBeNull();
        expect(el.querySelector('mj-card.mj-batch-hero')).not.toBeNull();

        const badges = Array.from(el.querySelectorAll('mj-badge')).map((b) => b.textContent?.trim());
        expect(badges).toEqual(['Posted', 'BusinessCentral']);

        const labels = Array.from(el.querySelectorAll('mj-metric .mj-metric-label')).map((n) => n.textContent?.trim());
        expect(labels).toEqual(['Total Volume', 'Member Entries', 'Target ERP', 'Transmission Status']);
        expect(el.textContent).toContain('BAT-2026-014');
        expect(el.textContent).toContain('$48,250.00');
    });
});
