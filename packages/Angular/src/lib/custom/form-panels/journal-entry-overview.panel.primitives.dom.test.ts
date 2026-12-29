import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { NavigationService } from '@memberjunction/ng-shared';
import type { mjBizAppsAccountingJournalEntryEntity } from '@mj-biz-apps/accounting-entities';
import { CustomFormsModule, LoadJournalEntryFormPanels } from '../custom-forms.module';
import { JournalEntryOverviewPanel } from './journal-entry-overview.panel';
import { JOURNAL_ENTRY_ENTITY } from './journal-entry-panel.helpers';
import {
    AuthenticatedPanelTestProvider,
    buildPanelEntityInfo,
    createPanelTestUser,
    createTestHostFormComponent,
    installTypedPanelProvider,
} from '../../../__tests__/support/form-panel-test-stubs';

const JE_ID = '33333333-3333-4333-8333-333333333333';
const BATCH_ID = '22222222-2222-4222-8222-222222222222';
const JE_FIELDS = [
    'ID',
    'EntryNumber',
    'Status',
    'EntryType',
    'JournalEntryBatchID',
    'JournalEntryBatch',
    'GLPostedAt',
    'GLReferenceID',
    'LinkedEntity',
    'LinkedRecordID',
    'ReversesJournalEntryID',
    'ReversedByJournalEntryID',
];

describe('JournalEntryOverviewPanel (DOM + ClassFactory + ui-primitives-core)', () => {
    let authProvider: AuthenticatedPanelTestProvider;

    beforeEach(async () => {
        LoadJournalEntryFormPanels();
        void JournalEntryOverviewPanel;

        authProvider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(JOURNAL_ENTRY_ENTITY, JE_FIELDS)],
            createPanelTestUser(),
        );
        installTypedPanelProvider(authProvider);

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

    it('preserves BaseFormPanel ClassFactory registration and replacesSectionKey metadata', () => {
        const reg = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseFormPanel,
            'form-panel:JournalEntries:overview',
        );
        expect(reg).toBeDefined();
        expect(reg?.SubClass).toBe(JournalEntryOverviewPanel);
        expect(reg?.Metadata).toMatchObject({
            entity: JOURNAL_ENTRY_ENTITY,
            slot: 'before-fields',
            sortKey: 90,
            contributionKey: 'overview',
            inclusion: 'Primary',
            replacesSectionKey: 'lifecycleAndPosting',
        });
    });

    it('renders mj-surface, 4 mj-card sections, mj-metric facts, and identical section labels', async () => {
        const je = await authProvider.GetEntityObject<mjBizAppsAccountingJournalEntryEntity>(JOURNAL_ENTRY_ENTITY);
        await je.LoadFromData({
            ID: JE_ID,
            EntryNumber: 'JE-2026-0891',
            Status: 'Batched',
            EntryType: 'Automated',
            JournalEntryBatchID: BATCH_ID,
            JournalEntryBatch: 'BAT-2026-014',
            GLReferenceID: 'GL-REF-442',
            LinkedEntity: 'Invoices',
            LinkedRecordID: '55555555-5555-4555-8555-555555555555',
        });

        const fixture = TestBed.createComponent(JournalEntryOverviewPanel);
        fixture.componentRef.setInput('Record', je);
        fixture.componentRef.setInput('FormComponent', createTestHostFormComponent());
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        const el = fixture.nativeElement as HTMLElement;
        expect(el.querySelector('mj-surface')).not.toBeNull();
        expect(el.querySelectorAll('mj-card.mja-je-ov-card')).toHaveLength(4);
        expect(el.querySelectorAll('mj-metric.mja-je-ov-metric')).toHaveLength(3);

        const headers = Array.from(el.querySelectorAll('.mja-je-ov-card__h h3')).map((h) => h.textContent?.trim());
        expect(headers).toEqual(['Lifecycle', 'Posting', 'Source', 'Reversal']);
        expect(el.textContent).toContain('BAT-2026-014');
        expect(el.textContent).toContain('GL-REF-442');
        expect(el.textContent).toContain('Invoices');
    });
});
