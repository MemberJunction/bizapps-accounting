import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { LogError, RunView } from '@memberjunction/core';
import { MJCompanyEntity } from '@memberjunction/core-entities';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { NavigationService } from '@memberjunction/ng-shared';
import { CustomFormsModule, LoadJournalEntryFormPanels } from '../custom-forms.module';
import {
    CompanyAccountingOverviewComponent,
    CompanyAccountingOverviewPanel,
} from './company-accounting-overview.panel';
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

const COMPANY_ENTITY = 'MJ: Companies';
const COMPANY_ID = '11111111-1111-4111-8111-111111111111';

describe('CompanyAccountingOverviewPanel (DOM + ClassFactory + ui-primitives-core)', () => {
    beforeEach(async () => {
        LoadJournalEntryFormPanels();
        void CompanyAccountingOverviewPanel;
        vi.mocked(LogError).mockClear();

        const provider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(COMPANY_ENTITY, ['ID', 'Name'])],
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

    it('preserves BaseFormPanel ClassFactory registrations for Companies and AccountingCompanyProfiles', () => {
        const compReg = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseFormPanel,
            'form-panel:Companies:accounting-overview',
        );
        expect(compReg).toBeDefined();
        expect(compReg?.SubClass).toBe(CompanyAccountingOverviewPanel);
        expect(compReg?.Metadata).toMatchObject({
            entity: 'MJ: Companies',
            slot: 'before-fields',
            sortKey: 20,
            contributionKey: 'overview',
        });

        const profileReg = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseFormPanel,
            'form-panel:AccountingCompanyProfiles:overview',
        );
        expect(profileReg).toBeDefined();
        expect(profileReg?.SubClass).toBe(CompanyAccountingOverviewPanel);
        expect(profileReg?.Metadata).toMatchObject({
            entity: 'MJ_BizApps_Accounting: Accounting Company Profiles',
            slot: 'before-fields',
            sortKey: 100,
            contributionKey: 'overview',
        });
    });

    it('renders mj-surface, 4 mj-card panels, mj-row summary items, and mj-badge tools', async () => {
        vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue(viewResult([
            {
                ID: '22222222-2222-4222-8222-222222222222',
                JournalEntryBatchNumber: 'BAT-2026-014',
                PostingDate: '2026-11-15T00:00:00.000Z',
                TotalDebits: 1200,
                Status: 'Posted',
                TargetSystem: 'BusinessCentral',
            },
        ]));

        const provider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(COMPANY_ENTITY, ['ID', 'Name'])],
            createPanelTestUser(),
        );
        const company = await provider.GetEntityObject<MJCompanyEntity>(COMPANY_ENTITY);
        company.NewRecord();
        company.ID = COMPANY_ID;

        const fixture = TestBed.createComponent(CompanyAccountingOverviewComponent);
        fixture.componentRef.setInput('Record', company);
        fixture.componentRef.setInput('FormComponent', createTestHostFormComponent());
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        const el = fixture.nativeElement as HTMLElement;
        expect(el.querySelector('mj-surface.mja-comp-overview')).not.toBeNull();
        expect(el.querySelectorAll('mj-card.mja-overview-card')).toHaveLength(4);
        expect(el.querySelectorAll('mj-row.mja-deck-row')).toHaveLength(4);
        expect(el.querySelectorAll('mj-badge').length).toBeGreaterThanOrEqual(8);

        const cardTitles = Array.from(el.querySelectorAll('.mja-card-head__title')).map((n) => n.textContent?.trim());
        expect(cardTitles).toEqual([
            '6-Month ERP Batch Volume',
            'Core GL Account Mappings',
            'Recent ERP Batches',
            'Tax Nexus & Structure',
        ]);
    });

    it('skips RunView and renders empty state when Company ID is an invalid UUID', async () => {
        const runViewSpy = vi.spyOn(RunView.prototype, 'RunView');
        const provider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(COMPANY_ENTITY, ['ID', 'Name'])],
            createPanelTestUser(),
        );
        const company = await provider.GetEntityObject<MJCompanyEntity>(COMPANY_ENTITY);
        company.NewRecord();
        company.ID = 'invalid-company-scope';

        const fixture = TestBed.createComponent(CompanyAccountingOverviewComponent);
        fixture.componentRef.setInput('Record', company);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(runViewSpy).not.toHaveBeenCalled();
        expect(fixture.componentInstance.IsLoading).toBe(false);
        expect((fixture.nativeElement as HTMLElement).textContent).toContain('No recent ERP batches found for this company.');
    });

    it('logs via LogError and renders error state when RunView returns Success:false', async () => {
        vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue({
            Success: false,
            Results: [],
            RowCount: 0,
            TotalRowCount: 0,
            ExecutionTime: 1,
            ErrorMessage: 'Query failed in LoadBatches',
        });

        const provider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(COMPANY_ENTITY, ['ID', 'Name'])],
            createPanelTestUser(),
        );
        const company = await provider.GetEntityObject<MJCompanyEntity>(COMPANY_ENTITY);
        company.NewRecord();
        company.ID = COMPANY_ID;

        const fixture = TestBed.createComponent(CompanyAccountingOverviewComponent);
        fixture.componentRef.setInput('Record', company);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.componentInstance.IsLoading).toBe(false);
        expect(LogError).toHaveBeenCalledWith(expect.stringContaining('CompanyAccountingOverviewComponent.LoadBatches failed'));
        const alertEl = (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]');
        expect(alertEl?.textContent).toContain('Query failed in LoadBatches');
    });

    it('logs via LogError and renders error state when RunView throws (AC-3)', async () => {
        vi.spyOn(RunView.prototype, 'RunView').mockRejectedValue(new Error('Network drop in LoadBatches'));

        const provider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(COMPANY_ENTITY, ['ID', 'Name'])],
            createPanelTestUser(),
        );
        const company = await provider.GetEntityObject<MJCompanyEntity>(COMPANY_ENTITY);
        company.NewRecord();
        company.ID = COMPANY_ID;

        const fixture = TestBed.createComponent(CompanyAccountingOverviewComponent);
        fixture.componentRef.setInput('Record', company);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.componentInstance.IsLoading).toBe(false);
        expect(LogError).toHaveBeenCalledWith(expect.stringContaining('CompanyAccountingOverviewComponent.LoadBatches failed'));
        const alertEl = (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]');
        expect(alertEl?.textContent).toContain('Network drop in LoadBatches');
    });
});
