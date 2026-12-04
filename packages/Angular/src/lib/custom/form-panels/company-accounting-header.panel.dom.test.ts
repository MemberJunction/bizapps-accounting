import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { LogError } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { MJCompanyEntity, UserInfoEngine } from '@memberjunction/core-entities';
import { NavigationService } from '@memberjunction/ng-shared';
import { AccountingEngineBase } from '@mj-biz-apps/accounting-engine-base';
import { CustomFormsModule, LoadJournalEntryFormPanels } from '../custom-forms.module';
import { CompanyAccountingHeaderPanel } from './company-accounting-header.panel';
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

const COMPANY_ENTITY = 'MJ: Companies';
const COMPANY_ID = '11111111-1111-4111-8111-111111111111';

describe('CompanyAccountingHeaderPanel (DOM + ClassFactory + ui-primitives-core)', () => {
    beforeEach(async () => {
        LoadJournalEntryFormPanels();
        void CompanyAccountingHeaderPanel;
        vi.mocked(LogError).mockClear();

        const provider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(COMPANY_ENTITY, ['ID', 'Name'])],
            createPanelTestUser(),
        );
        installTypedPanelProvider(provider);

        vi.spyOn(UserInfoEngine.Instance, 'GetSetting').mockReturnValue('');
        vi.spyOn(UserInfoEngine.Instance, 'SetSettingDebounced').mockImplementation(() => undefined);
        vi.spyOn(AccountingEngineBase.Instance, 'Config').mockResolvedValue(undefined);
        vi.spyOn(AccountingEngineBase.Instance, 'CompanyProfileByID').mockReturnValue(undefined);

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

    it('preserves both BaseFormPanel ClassFactory registrations and slot/sortKey metadata', () => {
        const compReg = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseFormPanel,
            'form-panel:Companies:accounting-header',
        );
        expect(compReg).toBeDefined();
        expect(compReg?.SubClass).toBe(CompanyAccountingHeaderPanel);
        expect(compReg?.Metadata).toMatchObject({
            entity: 'MJ: Companies',
            slot: 'header',
            sortKey: 20,
            contributionKey: 'header',
        });

        const profileReg = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseFormPanel,
            'form-panel:AccountingCompanyProfiles:header',
        );
        expect(profileReg).toBeDefined();
        expect(profileReg?.SubClass).toBe(CompanyAccountingHeaderPanel);
        expect(profileReg?.Metadata).toMatchObject({
            entity: 'MJ_BizApps_Accounting: Accounting Company Profiles',
            slot: 'header',
            sortKey: 100,
            contributionKey: 'header',
        });
    });

    it('renders mj-surface, mj-card, mj-badge, and the 4 stat mj-metric blocks in unchanged order', async () => {
        const provider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(COMPANY_ENTITY, ['ID', 'Name'])],
            createPanelTestUser(),
        );
        const company = await provider.GetEntityObject<MJCompanyEntity>(COMPANY_ENTITY);
        company.NewRecord();
        company.ID = COMPANY_ID;
        company.Name = 'International Cheese Federation';

        const fixture = TestBed.createComponent(CompanyAccountingHeaderPanel);
        fixture.componentRef.setInput('Record', company);
        fixture.componentRef.setInput('FormComponent', createTestHostFormComponent());
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        const el = fixture.nativeElement as HTMLElement;
        expect(el.querySelector('mj-surface')).not.toBeNull();
        expect(el.querySelector('mj-card.mja-comp-hero')).not.toBeNull();

        const badges = Array.from(el.querySelectorAll('mj-badge')).map((b) => b.textContent?.trim());
        expect(badges).toEqual(['Legal Entity', 'USD']);

        const labels = Array.from(el.querySelectorAll('mj-metric .mj-metric-label')).map((n) => n.textContent?.trim());
        expect(labels).toEqual(['Legal Structure', 'Currency', 'Operating Timezone', 'Fiscal Year Start']);
        expect(el.textContent).toContain('International Cheese Federation');
    });

    it('skips AccountingEngineBase.Config when CurrentUser is missing or Company ID is invalid (AC-4)', async () => {
        const configSpy = vi.mocked(AccountingEngineBase.Instance.Config);
        configSpy.mockClear();

        const unauthProvider = new UnauthenticatedPanelTestProvider([
            buildPanelEntityInfo(COMPANY_ENTITY, ['ID', 'Name']),
        ]);
        installTypedPanelProvider(unauthProvider);

        const company1 = await unauthProvider.GetEntityObject<MJCompanyEntity>(COMPANY_ENTITY);
        company1.NewRecord();
        company1.ID = COMPANY_ID;

        const fixture1 = TestBed.createComponent(CompanyAccountingHeaderPanel);
        fixture1.componentRef.setInput('Record', company1);
        fixture1.componentRef.setInput('FormComponent', createTestHostFormComponent());
        fixture1.detectChanges();
        await fixture1.whenStable();
        expect(configSpy).not.toHaveBeenCalled();

        const authProvider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(COMPANY_ENTITY, ['ID', 'Name'])],
            createPanelTestUser(),
        );
        installTypedPanelProvider(authProvider);

        const company2 = await authProvider.GetEntityObject<MJCompanyEntity>(COMPANY_ENTITY);
        company2.NewRecord();
        company2.ID = 'invalid-company-uuid';

        const fixture2 = TestBed.createComponent(CompanyAccountingHeaderPanel);
        fixture2.componentRef.setInput('Record', company2);
        fixture2.componentRef.setInput('FormComponent', createTestHostFormComponent());
        fixture2.detectChanges();
        await fixture2.whenStable();
        expect(configSpy).not.toHaveBeenCalled();
    });

    it('logs via LogError when AccountingEngineBase.Config throws (AC-3)', async () => {
        vi.mocked(AccountingEngineBase.Instance.Config).mockRejectedValueOnce(new Error('Engine config failure'));

        const authProvider = new AuthenticatedPanelTestProvider(
            [buildPanelEntityInfo(COMPANY_ENTITY, ['ID', 'Name'])],
            createPanelTestUser(),
        );
        installTypedPanelProvider(authProvider);

        const company = await authProvider.GetEntityObject<MJCompanyEntity>(COMPANY_ENTITY);
        company.NewRecord();
        company.ID = COMPANY_ID;

        const fixture = TestBed.createComponent(CompanyAccountingHeaderPanel);
        fixture.componentRef.setInput('Record', company);
        fixture.componentRef.setInput('FormComponent', createTestHostFormComponent());
        fixture.detectChanges();
        await fixture.whenStable();

        expect(LogError).toHaveBeenCalledWith(expect.stringContaining('CompanyAccountingHeaderPanel.LoadProfile failed'));
    });
});
