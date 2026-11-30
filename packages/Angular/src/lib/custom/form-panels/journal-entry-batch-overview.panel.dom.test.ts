import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { LogError, RunView } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { NavigationService } from '@memberjunction/ng-shared';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { CustomFormsModule, LoadJournalEntryFormPanels } from '../custom-forms.module';
import {
    JournalEntryBatchOverviewComponent,
    JournalEntryBatchOverviewPanel,
} from './journal-entry-batch-overview.panel';
import { viewResult } from '../../../__tests__/support/business-clock';
import {
    AuthenticatedPanelTestProvider,
    buildPanelEntityInfo,
    createPanelTestUser,
    createTestHostFormComponent,
    installTypedPanelProvider,
} from '../../../__tests__/support/form-panel-test-stubs';

vi.mock('@memberjunction/core', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@memberjunction/core')>();
    return {
        ...actual,
        LogError: vi.fn(),
    };
});

const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';
const BATCH_ID = '22222222-2222-4222-8222-222222222222';

describe('JournalEntryBatchOverviewPanel (DOM + ClassFactory + ui-primitives-core)', () => {
    beforeEach(async () => {
        LoadJournalEntryFormPanels();
        void JournalEntryBatchOverviewPanel;
        vi.mocked(LogError).mockClear();

        const provider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(BATCH_ENTITY, ['ID', 'JournalEntryBatchNumber', 'Status', 'TargetSystem', 'TotalEntries', 'TotalDebits'])],
            createPanelTestUser(),
        );
        installTypedPanelProvider(provider);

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

    it('renders mj-surface, 4 mj-card panels, mj-row pipeline items, and mj-badge tools', async () => {
        vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue(viewResult([
            { ID: '33333333-3333-4333-8333-333333333333', EntryNumber: 'JE-2026-0891', EffectiveDate: '2026-11-15', Description: 'Export recognition', Status: 'Batched' },
        ]));

        const provider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(BATCH_ENTITY, ['ID', 'JournalEntryBatchNumber', 'Status', 'TargetSystem', 'TotalEntries', 'TotalDebits'])],
            createPanelTestUser(),
        );
        const batch = await provider.GetEntityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY);
        batch.NewRecord();
        batch.ID = BATCH_ID;
        batch.Status = 'Posted';
        batch.TargetSystem = 'BusinessCentral';
        batch.TotalEntries = 1;
        batch.TotalDebits = 12500;

        const fixture = TestBed.createComponent(JournalEntryBatchOverviewComponent);
        fixture.componentRef.setInput('Record', batch);
        fixture.componentRef.setInput('FormComponent', createTestHostFormComponent());
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        const el = fixture.nativeElement as HTMLElement;
        expect(el.querySelector('mj-surface.mja-overview')).not.toBeNull();
        expect(el.querySelectorAll('mj-card.mja-overview-card')).toHaveLength(4);
        expect(el.querySelectorAll('mj-row.mja-deck-row')).toHaveLength(4);
        expect(el.querySelectorAll('mj-badge').length).toBeGreaterThanOrEqual(8);

        const cardTitles = Array.from(el.querySelectorAll('.mja-card-head__title')).map((n) => n.textContent?.trim());
        expect(cardTitles).toEqual([
            'Batch Composition & Volume',
            'ERP Bridge Transmission Pipeline',
            'Member Journal Entries',
            'ERP Bridge Configuration',
        ]);
    });

    it('skips RunView and renders empty state when Batch ID is an invalid UUID', async () => {
        const runViewSpy = vi.spyOn(RunView.prototype, 'RunView');
        const provider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(BATCH_ENTITY, ['ID', 'JournalEntryBatchNumber', 'Status', 'TargetSystem', 'TotalEntries', 'TotalDebits'])],
            createPanelTestUser(),
        );
        const batch = await provider.GetEntityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY);
        batch.NewRecord();
        batch.ID = 'bad-batch-id';

        const fixture = TestBed.createComponent(JournalEntryBatchOverviewComponent);
        fixture.componentRef.setInput('Record', batch);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(runViewSpy).not.toHaveBeenCalled();
        expect(fixture.componentInstance.IsLoading).toBe(false);
        expect((fixture.nativeElement as HTMLElement).textContent).toContain('No member journal entries loaded for this batch.');
    });

    it('logs via LogError and renders error state when RunView throws', async () => {
        vi.spyOn(RunView.prototype, 'RunView').mockRejectedValue(new Error('Network timeout loading members'));
        const provider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(BATCH_ENTITY, ['ID', 'JournalEntryBatchNumber', 'Status', 'TargetSystem', 'TotalEntries', 'TotalDebits'])],
            createPanelTestUser(),
        );
        const batch = await provider.GetEntityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY);
        batch.NewRecord();
        batch.ID = BATCH_ID;

        const fixture = TestBed.createComponent(JournalEntryBatchOverviewComponent);
        fixture.componentRef.setInput('Record', batch);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.componentInstance.IsLoading).toBe(false);
        expect(LogError).toHaveBeenCalledWith(expect.stringContaining('JournalEntryBatchOverviewComponent.LoadMembers failed'));
        const alertEl = (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]');
        expect(alertEl?.textContent).toContain('Network timeout loading members');
    });

    it('logs via LogError and renders error state when RunView returns Success:false (AC-3)', async () => {
        vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue({
            Success: false,
            Results: [],
            RowCount: 0,
            TotalRowCount: 0,
            ExecutionTime: 1,
            ErrorMessage: 'Permission denied loading members',
        });
        const provider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(BATCH_ENTITY, ['ID', 'JournalEntryBatchNumber', 'Status', 'TargetSystem', 'TotalEntries', 'TotalDebits'])],
            createPanelTestUser(),
        );
        const batch = await provider.GetEntityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY);
        batch.NewRecord();
        batch.ID = BATCH_ID;

        const fixture = TestBed.createComponent(JournalEntryBatchOverviewComponent);
        fixture.componentRef.setInput('Record', batch);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.componentInstance.IsLoading).toBe(false);
        expect(LogError).toHaveBeenCalledWith(expect.stringContaining('JournalEntryBatchOverviewComponent.LoadMembers failed'));
        const alertEl = (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]');
        expect(alertEl?.textContent).toContain('Permission denied loading members');
    });
});
