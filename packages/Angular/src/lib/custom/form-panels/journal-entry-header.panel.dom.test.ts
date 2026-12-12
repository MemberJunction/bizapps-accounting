import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { LogError, RunView, type RunViewResult } from '@memberjunction/core';
import { UserInfoEngine } from '@memberjunction/core-entities';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { NavigationService } from '@memberjunction/ng-shared';
import type { mjBizAppsAccountingJournalEntryEntity } from '@mj-biz-apps/accounting-entities';
import { CustomFormsModule, LoadJournalEntryFormPanels } from '../custom-forms.module';
import { JournalEntryHeaderPanel } from './journal-entry-header.panel';
import { JOURNAL_ENTRY_ENTITY, type JournalLineAmountRow } from './journal-entry-panel.helpers';
import { viewResult } from '../../../__tests__/support/business-clock';
import {
    AuthenticatedPanelTestProvider,
    buildPanelEntityInfo,
    createPanelTestUser,
    createTestHostFormComponent,
    installTypedPanelProvider,
    UnauthenticatedPanelTestProvider,
} from '../../../__tests__/support/form-panel-test-stubs';

vi.mock('@memberjunction/core', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@memberjunction/core')>();
    return {
        ...actual,
        LogError: vi.fn(),
    };
});

const JE_ID = '33333333-3333-4333-8333-333333333333';
const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const JE_FIELDS = ['ID', 'EntryNumber', 'Status', 'EntryType', 'CompanyID', 'Company', 'EffectiveDate', 'Description', 'ReversesJournalEntryID'];

async function savedJournalEntry(
    provider: AuthenticatedPanelTestProvider | UnauthenticatedPanelTestProvider,
    id: string = JE_ID,
    companyId: string = COMPANY_ID,
): Promise<mjBizAppsAccountingJournalEntryEntity> {
    const je = await provider.GetEntityObject<mjBizAppsAccountingJournalEntryEntity>(JOURNAL_ENTRY_ENTITY);
    await je.LoadFromData({
        ID: id,
        EntryNumber: 'JE-2026-0891',
        Status: 'Batched',
        EntryType: 'Automated',
        CompanyID: companyId,
        Company: 'International Cheese Federation',
        EffectiveDate: '2026-11-15',
        Description: 'November cheese export recognition',
    });
    return je;
}

describe('JournalEntryHeaderPanel (DOM + ClassFactory + Balance Badge + Fail-Closed)', () => {
    let authProvider: AuthenticatedPanelTestProvider;

    beforeEach(async () => {
        LoadJournalEntryFormPanels();
        void JournalEntryHeaderPanel;
        vi.mocked(LogError).mockClear();

        authProvider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(JOURNAL_ENTRY_ENTITY, JE_FIELDS)],
            createPanelTestUser(),
        );
        installTypedPanelProvider(authProvider);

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

    it('preserves BaseFormPanel ClassFactory registration and replacesSectionKey metadata', () => {
        const reg = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseFormPanel,
            'form-panel:JournalEntries:header',
        );
        expect(reg).toBeDefined();
        expect(reg?.SubClass).toBe(JournalEntryHeaderPanel);
        expect(reg?.Metadata).toMatchObject({
            entity: JOURNAL_ENTRY_ENTITY,
            slot: 'before-fields',
            sortKey: 100,
            contributionKey: 'header',
            replacesSectionKey: 'entryDetails',
        });
    });

    it('renders neutral Loading while lines RunView is pending, even with zero lines (AC-2)', async () => {
        let resolveLines!: (value: RunViewResult<JournalLineAmountRow>) => void;
        const pendingPromise = new Promise<RunViewResult<JournalLineAmountRow>>((resolve) => {
            resolveLines = resolve;
        });
        vi.spyOn(RunView.prototype, 'RunView').mockReturnValue(pendingPromise);

        const je = await savedJournalEntry(authProvider);
        const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
        fixture.componentRef.setInput('Record', je);
        fixture.componentRef.setInput('FormComponent', createTestHostFormComponent());
        fixture.detectChanges();

        const el = fixture.nativeElement as HTMLElement;
        expect(el.querySelector('mj-surface')).not.toBeNull();
        expect(el.querySelector('mj-card.mja-je-hero')).not.toBeNull();

        const badge = el.querySelector('mj-badge.mja-je-balance-badge');
        expect(badge).not.toBeNull();
        expect(badge?.textContent?.trim()).toBe('Loading');
        expect(badge?.getAttribute('style') ?? '').not.toContain('--mj-tone-');

        const labels = Array.from(el.querySelectorAll('mj-metric .mj-metric-label')).map((n) => n.textContent?.trim());
        expect(labels).toEqual(['Debits', 'Credits', 'Difference', 'Company']);

        resolveLines(viewResult<JournalLineAmountRow>([
            { ID: 'l-1', DebitAmount: 12500, CreditAmount: null },
            { ID: 'l-2', DebitAmount: null, CreditAmount: 12500 },
        ]));
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.componentInstance.LinesReady).toBe(true);
        expect(badge?.textContent?.trim()).toBe('Balanced');
        expect(badge?.getAttribute('style')).toContain('--mj-tone-success-');
    });

    it('transitions from neutral Loading to Balanced only after zero-line RunView resolves (AC-2)', async () => {
        let resolveLines!: (value: RunViewResult<JournalLineAmountRow>) => void;
        const pendingPromise = new Promise<RunViewResult<JournalLineAmountRow>>((resolve) => {
            resolveLines = resolve;
        });
        vi.spyOn(RunView.prototype, 'RunView').mockReturnValue(pendingPromise);

        const je = await savedJournalEntry(authProvider);
        const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
        fixture.componentRef.setInput('Record', je);
        fixture.componentRef.setInput('FormComponent', createTestHostFormComponent());
        fixture.detectChanges();

        const badge = (fixture.nativeElement as HTMLElement).querySelector('mj-badge.mja-je-balance-badge');
        expect(fixture.componentInstance.LinesReady).toBe(false);
        expect(badge?.textContent?.trim()).toBe('Loading');

        resolveLines(viewResult<JournalLineAmountRow>([]));
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.componentInstance.LinesReady).toBe(true);
        expect(badge?.textContent?.trim()).toBe('Balanced');
        expect(badge?.getAttribute('style')).toContain('--mj-tone-success-');
    });

    it('renders Unbalanced when loaded debits and credits differ', async () => {
        vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue(viewResult<JournalLineAmountRow>([
            { ID: 'l-1', DebitAmount: 250, CreditAmount: null },
            { ID: 'l-2', DebitAmount: null, CreditAmount: 100 },
        ]));

        const je = await savedJournalEntry(authProvider);
        const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
        fixture.componentRef.setInput('Record', je);
        fixture.componentRef.setInput('FormComponent', createTestHostFormComponent());
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        const el = fixture.nativeElement as HTMLElement;
        const badge = el.querySelector('mj-badge.mja-je-balance-badge');
        expect(badge?.textContent?.trim()).toBe('Unbalanced');
        expect(badge?.getAttribute('style')).toContain('--mj-tone-warning-');
        expect(el.textContent).toContain('150.00');
    });

    it('sets LinesReady in finally, renders Error, and calls LogError when RunView returns Success:false (AC-3)', async () => {
        vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue({
            Success: false,
            Results: [],
            RowCount: 0,
            TotalRowCount: 0,
            ExecutionTime: 1,
            ErrorMessage: 'Permission denied on Journal Entry Lines',
        });

        const je = await savedJournalEntry(authProvider);
        const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
        fixture.componentRef.setInput('Record', je);
        fixture.componentRef.setInput('FormComponent', createTestHostFormComponent());
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.componentInstance.LinesReady).toBe(true);
        expect(fixture.componentInstance.LinesError).toBe(true);
        expect(LogError).toHaveBeenCalledWith(expect.stringContaining('JournalEntryHeaderPanel.loadLines failed'));

        const badge = (fixture.nativeElement as HTMLElement).querySelector('mj-badge.mja-je-balance-badge');
        expect(badge?.textContent?.trim()).toBe('Error');
        expect(badge?.getAttribute('style')).toContain('--mj-tone-error-');
    });

    it('sets LinesReady in finally, renders Error, and calls LogError when RunView throws (AC-3)', async () => {
        vi.spyOn(RunView.prototype, 'RunView').mockRejectedValue(new Error('Network drop loading lines'));

        const je = await savedJournalEntry(authProvider);
        const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
        fixture.componentRef.setInput('Record', je);
        fixture.componentRef.setInput('FormComponent', createTestHostFormComponent());
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.componentInstance.LinesReady).toBe(true);
        expect(fixture.componentInstance.LinesError).toBe(true);
        expect(LogError).toHaveBeenCalledWith(expect.stringContaining('JournalEntryHeaderPanel.loadLines failed'));

        const badge = (fixture.nativeElement as HTMLElement).querySelector('mj-badge.mja-je-balance-badge');
        expect(badge?.textContent?.trim()).toBe('Error');
        expect(badge?.getAttribute('style')).toContain('--mj-tone-error-');
    });

    it('yields empty state with zero RunView calls when CurrentUser is missing (AC-4)', async () => {
        const unauthProvider = new UnauthenticatedPanelTestProvider([
            buildPanelEntityInfo(JOURNAL_ENTRY_ENTITY, JE_FIELDS),
        ]);
        installTypedPanelProvider(unauthProvider);
        const runViewSpy = vi.spyOn(RunView.prototype, 'RunView');

        const je = await savedJournalEntry(unauthProvider);
        const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
        fixture.componentRef.setInput('Record', je);
        fixture.componentRef.setInput('FormComponent', createTestHostFormComponent());
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(runViewSpy).not.toHaveBeenCalled();
        expect(fixture.componentInstance.LinesReady).toBe(true);
        expect(fixture.componentInstance.HasValidScope).toBe(false);
        const badge = (fixture.nativeElement as HTMLElement).querySelector('mj-badge.mja-je-balance-badge');
        expect(badge?.textContent?.trim()).toBe('No lines');
        expect(badge?.getAttribute('style') ?? '').not.toContain('--mj-tone-');
    });

    it('yields empty state with zero RunView calls when record or company scope UUID is invalid (AC-4)', async () => {
        const runViewSpy = vi.spyOn(RunView.prototype, 'RunView');

        const jeInvalidRecord = await savedJournalEntry(authProvider, 'not-a-uuid', COMPANY_ID);
        const fixture1 = TestBed.createComponent(JournalEntryHeaderPanel);
        fixture1.componentRef.setInput('Record', jeInvalidRecord);
        fixture1.componentRef.setInput('FormComponent', createTestHostFormComponent());
        fixture1.detectChanges();
        await fixture1.whenStable();
        fixture1.detectChanges();

        expect(runViewSpy).not.toHaveBeenCalled();
        expect(fixture1.componentInstance.HasValidScope).toBe(false);
        expect((fixture1.nativeElement as HTMLElement).querySelector('mj-badge.mja-je-balance-badge')?.textContent?.trim()).toBe('No lines');

        const jeInvalidCompany = await savedJournalEntry(authProvider, JE_ID, 'bad-company-uuid');
        const fixture2 = TestBed.createComponent(JournalEntryHeaderPanel);
        fixture2.componentRef.setInput('Record', jeInvalidCompany);
        fixture2.componentRef.setInput('FormComponent', createTestHostFormComponent());
        fixture2.detectChanges();
        await fixture2.whenStable();
        fixture2.detectChanges();

        expect(runViewSpy).not.toHaveBeenCalled();
        expect(fixture2.componentInstance.HasValidScope).toBe(false);
        expect((fixture2.nativeElement as HTMLElement).querySelector('mj-badge.mja-je-balance-badge')?.textContent?.trim()).toBe('No lines');
    });
});
