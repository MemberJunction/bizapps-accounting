import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Metadata } from '@memberjunction/core';
import { MJCompanyEntity, UserInfoEngine } from '@memberjunction/core-entities';
import {
  MJBadgeComponent,
  MJMetricComponent,
  MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import { AccountingEngineBase } from '@mj-biz-apps/accounting-engine-base';
import type { mjBizAppsAccountingAccountingCompanyProfileEntity } from '@mj-biz-apps/accounting-entities';
import { entityObject, installStubProvider, stubEntityInfo } from '../../../__tests__/support/entity-stubs';
import { CompanyAccountingHeaderPanel } from './company-accounting-header.panel';

interface CompanyFixtureSpec {
  id: string;
  name: string;
  code: string;
  currency: string;
  legalStructure: string;
  jurisdiction: string;
  taxId: string;
  tz: string;
  fiscalMonth: number;
  fiscalDay: number;
  expectedFiscalLabel: string;
}

const COMPANY_FIXTURES: readonly CompanyFixtureSpec[] = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    name: 'Meridian Holdings Inc.',
    code: 'MERIDIAN',
    currency: 'USD',
    legalStructure: 'C-Corporation',
    jurisdiction: 'US',
    taxId: '94-3829104',
    tz: 'America/New_York',
    fiscalMonth: 1,
    fiscalDay: 1,
    expectedFiscalLabel: 'Jan 1',
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    name: 'Nordic Timber GmbH',
    code: 'NORDIC-DE',
    currency: 'EUR',
    legalStructure: 'GmbH',
    jurisdiction: 'DE',
    taxId: 'DE-812904411',
    tz: 'Europe/Berlin',
    fiscalMonth: 4,
    fiscalDay: 1,
    expectedFiscalLabel: 'Apr 1',
  },
  {
    id: '10000000-0000-4000-8000-000000000003',
    name: 'Pacific Freight Pty Ltd',
    code: 'PACFRT',
    currency: 'AUD',
    legalStructure: 'Proprietary Limited',
    jurisdiction: 'AU',
    taxId: 'AU-550192837',
    tz: 'Australia/Sydney',
    fiscalMonth: 7,
    fiscalDay: 1,
    expectedFiscalLabel: 'Jul 1',
  },
];

const PROFILE_ENTITY = 'MJ_BizApps_Accounting: Accounting Company Profiles';

async function buildProfileRow(
  spec: CompanyFixtureSpec,
): Promise<mjBizAppsAccountingAccountingCompanyProfileEntity> {
  const profile = await entityObject<mjBizAppsAccountingAccountingCompanyProfileEntity>(PROFILE_ENTITY);
  await profile.LoadFromData({
    ID: `prof-${spec.id}`,
    CompanyID: spec.id,
    CompanyCode: spec.code,
    FunctionalCurrencyCode: spec.currency,
    LegalStructureType: spec.legalStructure,
    EntityType: spec.legalStructure,
    JurisdictionCountry: spec.jurisdiction,
    FederalTaxID: spec.taxId,
    OperatingTimeZone: spec.tz,
    FiscalYearStartMonth: spec.fiscalMonth,
    FiscalYearStartDay: spec.fiscalDay,
  });
  return profile;
}

describe('CompanyAccountingHeaderPanel (DOM)', () => {
  beforeEach(async () => {
    installStubProvider([
      stubEntityInfo(PROFILE_ENTITY, [
        'ID',
        'CompanyID',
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
    vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue(undefined as never);
    vi.spyOn(AccountingEngineBase.Instance, 'Config').mockResolvedValue(undefined);

    await TestBed.configureTestingModule({
      declarations: [CompanyAccountingHeaderPanel],
      imports: [CommonModule, MJSurfaceComponent, MJBadgeComponent, MJMetricComponent],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
  });

  it('renders bare frameless mj-surface root, badges, and 4 mj-metric KPIs in exact baseline label order across 3 companies', async () => {
    const profileEntries = await Promise.all(
      COMPANY_FIXTURES.map(async (c): Promise<[string, mjBizAppsAccountingAccountingCompanyProfileEntity]> => [
        c.id,
        await buildProfileRow(c),
      ]),
    );
    const profileById = new Map<string, mjBizAppsAccountingAccountingCompanyProfileEntity>(profileEntries);
    vi.spyOn(AccountingEngineBase.Instance, 'CompanyProfileByID').mockImplementation(
      (id: string | null | undefined) => (id ? profileById.get(id) : undefined),
    );

    for (const companySpec of COMPANY_FIXTURES) {
      const fixture = TestBed.createComponent(CompanyAccountingHeaderPanel);
      fixture.componentInstance.Record = {
        ID: companySpec.id,
        Name: companySpec.name,
      } as MJCompanyEntity;

      fixture.detectChanges();
      await fixture.componentInstance.LoadProfile();
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      const rootSurface = el.querySelector('mj-surface');
      expect(rootSurface).not.toBeNull();
      expect(rootSurface?.classList.contains('mj-surface-bare')).toBe(true);
      expect(rootSurface?.classList.contains('mj-surface-frameless')).toBe(true);
      expect(el.querySelector('mj-card')).toBeNull();

      const badges = Array.from(el.querySelectorAll('mj-badge')).map((b) => b.textContent?.trim());
      expect(badges).toEqual([companySpec.legalStructure, companySpec.currency]);

      const metricLabels = Array.from(el.querySelectorAll('mj-metric .mj-metric-label')).map((n) =>
        n.textContent?.trim(),
      );
      expect(metricLabels).toEqual([
        'Legal Structure',
        'Currency',
        'Operating Timezone',
        'Fiscal Year Start',
      ]);

      const metricValues = Array.from(el.querySelectorAll('mj-metric .mj-metric-value')).map((n) =>
        n.textContent?.trim(),
      );
      expect(metricValues).toEqual([
        companySpec.legalStructure,
        companySpec.currency,
        companySpec.tz,
        companySpec.expectedFiscalLabel,
      ]);

      expect(el.textContent).toContain(`Functional Currency: ${companySpec.currency}`);
      expect(el.textContent).toContain(`Jurisdiction: ${companySpec.jurisdiction}`);
      expect(el.textContent).toContain(`Tax ID: ${companySpec.taxId}`);
    }
  });

  it('toggles collapse state cleanly and falls back safely when Record is missing', async () => {
    const fixture = TestBed.createComponent(CompanyAccountingHeaderPanel);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1.mja-comp-hero__title')?.textContent?.trim()).toBe('Accounting Company');
    expect(el.querySelectorAll('mj-metric')).toHaveLength(4);

    fixture.componentInstance.ToggleCollapse();
    fixture.detectChanges();
    expect(fixture.componentInstance.IsCollapsed).toBe(true);
    expect(el.querySelectorAll('mj-metric')).toHaveLength(0);
  });
});
