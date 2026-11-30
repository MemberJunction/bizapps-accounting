import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { UserInfoEngine, type MJCompanyEntity } from '@memberjunction/core-entities';
import { AccountingEngineBase } from '@mj-biz-apps/accounting-engine-base';
import { CustomFormsModule } from '../custom-forms.module';
import { CompanyAccountingHeaderPanel } from './company-accounting-header.panel';
import { entityObject, installStubProvider, stubEntityInfo } from '../../../__tests__/support/entity-stubs';

const COMPANY_ENTITY = 'MJ: Companies';

describe('CompanyAccountingHeaderPanel (DOM + ClassFactory)', () => {
    beforeEach(async () => {
        installStubProvider([stubEntityInfo(COMPANY_ENTITY, ['ID', 'Name'])]);
        vi.spyOn(UserInfoEngine.Instance, 'GetSetting').mockReturnValue(undefined);
        vi.spyOn(UserInfoEngine.Instance, 'SetSettingDebounced').mockImplementation(() => {});
        vi.spyOn(AccountingEngineBase.Instance, 'Config').mockResolvedValue(true);
        vi.spyOn(AccountingEngineBase.Instance, 'CompanyProfileByID').mockReturnValue(undefined);

        await TestBed.configureTestingModule({
            imports: [CustomFormsModule],
        }).compileComponents();
    });

    it('keeps BaseFormPanel ClassFactory registrations for Companies and Accounting Company Profiles', () => {
        const companyReg = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseFormPanel,
            'form-panel:Companies:accounting-header',
        );
        expect(companyReg).toBeDefined();
        expect(companyReg?.SubClass).toBe(CompanyAccountingHeaderPanel);
        expect(companyReg?.Metadata).toMatchObject({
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

    it('renders bare frameless mj-surface, mj-card, mj-badge, and mj-metric with baseline label order', async () => {
        const company = await entityObject<MJCompanyEntity>(COMPANY_ENTITY);
        company.NewRecord();
        company.Name = 'Swiss Cheese Federation';

        const fixture = TestBed.createComponent(CompanyAccountingHeaderPanel);
        fixture.componentInstance.Record = company;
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
        expect(badges).toEqual(['Legal Entity', 'USD']);

        const metricLabels = Array.from(el.querySelectorAll('mj-metric .mj-metric-label')).map((m) =>
            m.textContent?.trim(),
        );
        expect(metricLabels).toEqual([
            'Legal Structure',
            'Currency',
            'Operating Timezone',
            'Fiscal Year Start',
        ]);
    });

    it('collapses expanded metrics and persists toggle state via UserInfoEngine', async () => {
        const company = await entityObject<MJCompanyEntity>(COMPANY_ENTITY);
        company.NewRecord();
        company.Name = 'Swiss Cheese Federation';

        const fixture = TestBed.createComponent(CompanyAccountingHeaderPanel);
        fixture.componentInstance.Record = company;
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        const el = fixture.nativeElement as HTMLElement;
        expect(el.querySelectorAll('mj-metric').length).toBe(4);

        const toggleBtn = el.querySelector('.mja-comp-hero__collapse-btn') as HTMLButtonElement | null;
        expect(toggleBtn).not.toBeNull();
        toggleBtn!.click();
        fixture.detectChanges();

        expect(el.querySelectorAll('mj-metric').length).toBe(0);
        expect(UserInfoEngine.Instance.SetSettingDebounced).toHaveBeenCalled();
    });
});
