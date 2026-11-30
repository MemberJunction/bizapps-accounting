import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Metadata } from '@memberjunction/core';
import { MJCompanyEntity, UserInfoEngine } from '@memberjunction/core-entities';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { AccountingEngineBase } from '@mj-biz-apps/accounting-engine-base';
import { mjBizAppsAccountingAccountingCompanyProfileEntity } from '@mj-biz-apps/accounting-entities';
import { CustomFormsModule, LoadCustomForms } from '../custom-forms.module';
import { CompanyAccountingHeaderPanel } from './company-accounting-header.panel';
import { entityObject, installStubProvider, stubEntityInfo } from '../../../__tests__/support/entity-stubs';

const COMPANY_ENTITY = 'MJ: Companies';
const PROFILE_ENTITY = 'MJ_BizApps_Accounting: Accounting Company Profiles';
const COMPANY_ID = '11111111-1111-4111-8111-111111111101';

describe('CompanyAccountingHeaderPanel (DOM + primitives + registration)', () => {
  beforeEach(() => {
    installStubProvider([
      stubEntityInfo(COMPANY_ENTITY, ['ID', 'Name']),
      stubEntityInfo(PROFILE_ENTITY, [
        'ID',
        'CompanyCode',
        'FunctionalCurrencyCode',
        'LegalStructureType',
        'EntityType',
        'JurisdictionCountry',
        'FederalTaxID',
        'OperatingTimeZone',
        'FiscalYearStartMonth',
        'FiscalYearStartDay',
      ]),
    ]);
    vi.spyOn(UserInfoEngine.Instance, 'GetSetting').mockReturnValue(undefined);
    vi.spyOn(UserInfoEngine.Instance, 'SetSettingDebounced').mockImplementation(() => undefined);
  });

  it('retains both BaseFormPanel ClassFactory registrations with unchanged slots and sortKeys', () => {
    LoadCustomForms();
    void CompanyAccountingHeaderPanel;

    const regs = MJGlobal.Instance.ClassFactory.GetAllRegistrations(BaseFormPanel);
    const companyReg = regs.find((r) => r.Key === 'form-panel:Companies:accounting-header');
    const profileReg = regs.find((r) => r.Key === 'form-panel:AccountingCompanyProfiles:header');

    expect(companyReg).toBeDefined();
    expect(companyReg?.SubClass).toBe(CompanyAccountingHeaderPanel);
    expect(companyReg?.Metadata).toMatchObject({
      entity: COMPANY_ENTITY,
      slot: 'header',
      sortKey: 20,
      contributionKey: 'header',
    });

    expect(profileReg).toBeDefined();
    expect(profileReg?.SubClass).toBe(CompanyAccountingHeaderPanel);
    expect(profileReg?.Metadata).toMatchObject({
      entity: PROFILE_ENTITY,
      slot: 'header',
      sortKey: 100,
      contributionKey: 'header',
    });
  });

  it('renders bare frameless mj-surface, mj-badge chips, and mj-metric stats with loaded profile parity', async () => {
    const company = await entityObject<MJCompanyEntity>(COMPANY_ENTITY);
    company.NewRecord();
    company.ID = COMPANY_ID;
    company.Name = 'Cheese Federation HQ';

    const profile = await entityObject<mjBizAppsAccountingAccountingCompanyProfileEntity>(PROFILE_ENTITY);
    profile.NewRecord();
    profile.ID = COMPANY_ID;
    profile.CompanyCode = 'CFHQ';
    profile.FunctionalCurrencyCode = 'EUR';
    profile.LegalStructureType = 'C-Corp';
    profile.JurisdictionCountry = 'CH';
    profile.FederalTaxID = 'CHE-123.456';
    profile.OperatingTimeZone = 'Europe/Zurich';
    profile.FiscalYearStartMonth = 4;
    profile.FiscalYearStartDay = 1;

    vi.spyOn(AccountingEngineBase.Instance, 'Config').mockResolvedValue(true);
    vi.spyOn(AccountingEngineBase.Instance, 'CompanyProfileByID').mockReturnValue(profile);
    vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue(Metadata.Provider);

    await TestBed.configureTestingModule({
      imports: [CustomFormsModule],
    }).compileComponents();

    const fixture = TestBed.createComponent(CompanyAccountingHeaderPanel);
    const panel = fixture.componentInstance;
    panel.Record = company;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const surface = el.querySelector('mj-surface');
    expect(surface).not.toBeNull();
    expect(surface?.classList.contains('mj-surface-bare')).toBe(true);
    expect(surface?.classList.contains('mj-surface-frameless')).toBe(true);

    const badges = Array.from(el.querySelectorAll('mj-badge')).map((b) => b.textContent?.trim());
    expect(badges).toEqual(['C-Corp', 'EUR']);

    const metrics = Array.from(el.querySelectorAll('mj-metric'));
    expect(metrics).toHaveLength(4);
    expect(el.textContent).toContain('CFHQ');
    expect(el.textContent).toContain('Cheese Federation HQ');
    expect(el.textContent).toContain('Legal Structure');
    expect(el.textContent).toContain('Currency');
    expect(el.textContent).toContain('Operating Timezone');
    expect(el.textContent).toContain('Europe/Zurich');
    expect(el.textContent).toContain('Fiscal Year Start');
    expect(el.textContent).toContain('Apr 1');

    panel.ToggleCollapse();
    expect(panel.IsCollapsed).toBe(true);
    expect(el.querySelectorAll('mj-metric')).toHaveLength(0);
  });
});
