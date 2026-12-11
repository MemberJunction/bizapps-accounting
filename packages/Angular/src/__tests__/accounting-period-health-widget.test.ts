import '@angular/compiler';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MJGlobal } from '@memberjunction/global';
import {
  BaseDashboardPart,
  DiscoverCompiledWidgets,
} from '@memberjunction/ng-dashboard-viewer';
import {
  ACCOUNTING_PERIOD_HEALTH_WIDGET_CLASS,
  AccountingPeriodHealthWidgetComponent,
  LoadAccountingPeriodHealthWidget,
  NormalizeCalendarDay,
  SummarizeFiscalPeriodHealth,
  type PeriodHealthBatchRow,
  type PeriodHealthCompanyProfileRow,
  type PeriodHealthJournalEntryRow,
} from '../lib/widgets/accounting-period-health-widget.component';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const PKG_ROOT = join(HERE, '..', '..');
const REPO_ROOT = join(PKG_ROOT, '..', '..');
const WIDGET_DIR = join(PKG_ROOT, 'src', 'lib', 'widgets');

function readWidgetFile(name: string): string {
  return readFileSync(join(WIDGET_DIR, name), 'utf8');
}

describe('AccountingPeriodHealthWidget (Tier 1 Contract, Rollup & Hygiene)', () => {
  it('AC-S1-1: declares @memberjunction/ng-dashboard-viewer and @memberjunction/ui-primitives-core as 6.3-line peer & devDependencies', () => {
    const pkgJson = JSON.parse(readFileSync(join(PKG_ROOT, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };

    expect(pkgJson.dependencies?.['@memberjunction/ng-dashboard-viewer']).toBeUndefined();
    expect(pkgJson.dependencies?.['@memberjunction/ui-primitives-core']).toBeUndefined();
    expect(pkgJson.peerDependencies?.['@memberjunction/ng-dashboard-viewer']).toMatch(/^>=6\.3\.\d+.* <6\.4\.0$/);
    expect(pkgJson.peerDependencies?.['@memberjunction/ui-primitives-core']).toMatch(/^>=6\.3\.\d+.* <6\.4\.0$/);
    expect(pkgJson.devDependencies?.['@memberjunction/ng-dashboard-viewer']).toMatch(/^6\.3\.\d+/);
    expect(pkgJson.devDependencies?.['@memberjunction/ui-primitives-core']).toMatch(/^6\.3\.\d+/);
  });

  it('AC-S1-2: registers under BaseDashboardPart, exposes WidgetDiscoveryMetadata, and anchors in public-api.ts', () => {
    LoadAccountingPeriodHealthWidget();

    const registration = MJGlobal.Instance.ClassFactory.GetRegistration(
      BaseDashboardPart,
      ACCOUNTING_PERIOD_HEALTH_WIDGET_CLASS,
    );
    expect(registration).toBeDefined();
    expect(registration?.SubClass).toBe(AccountingPeriodHealthWidgetComponent);

    const meta = AccountingPeriodHealthWidgetComponent.WidgetDiscoveryMetadata;
    expect(meta.WidgetId).toBe('AccountingPeriodHealthWidget');
    expect(meta.Name).toBe('AccountingPeriodHealthWidget');
    expect(meta.Kind).toBe('compiled-angular');
    expect(meta.CompiledWidgetClassName).toBe('AccountingPeriodHealthWidget');
    expect(meta.Icon).toBe('fa-solid fa-calendar-check');
    expect(meta.Icon).toMatch(/^fa-solid\s+fa-[a-z0-9-]+$/);
    expect(meta.SupportedSurfaces).toEqual(['home', 'dashboard', 'desktop-widget']);
    expect(meta.Properties?.map((p) => p.name)).toEqual(['companyId', 'maxCompanies']);
    expect(meta.SettingsSchema?.properties?.['companyId']).toBeDefined();
    expect(meta.SettingsSchema?.properties?.['maxCompanies']).toBeDefined();

    const compiled = DiscoverCompiledWidgets(BaseDashboardPart);
    const match = compiled.find((w) => w.CompiledWidgetClassName === 'AccountingPeriodHealthWidget');
    expect(match).toBeDefined();
    for (const surface of ['home', 'dashboard', 'desktop-widget'] as const) {
      expect(
        match?.SupportedSurfaces.includes(surface),
        `Widget must support surface '${surface}'`,
      ).toBe(true);
    }

    const publicApi = readFileSync(join(PKG_ROOT, 'src', 'public-api.ts'), 'utf8');
    expect(publicApi).toContain('AccountingPeriodHealthWidgetComponent');
    expect(publicApi).toContain('LoadAccountingPeriodHealthWidget()');
    expect(publicApi).not.toContain('@memberjunction/ui-primitives-core');
    expect(publicApi).not.toContain('@memberjunction/ng-dashboard-viewer');
  });

  it('AC-S1-3: enforces UI primitives composition, RunView simple reads, zero-any, no .Get()/.Set(), no localStorage, no FA-Pro, and semantic CSS tokens', () => {
    const ts = readWidgetFile('accounting-period-health-widget.component.ts');
    const domTest = readWidgetFile('accounting-period-health-widget.component.dom.test.ts');
    const html = readWidgetFile('accounting-period-health-widget.component.html');
    const css = readWidgetFile('accounting-period-health-widget.component.css');

    expect(ts).toContain("from '@memberjunction/ui-primitives-core/angular'");
    expect(ts).toContain('RunView.FromMetadataProvider');
    expect(ts).toContain("ResultType: 'simple'");
    expect(ts).toContain("@RegisterClass(BaseDashboardPart, 'AccountingPeriodHealthWidget')");

    for (const source of [ts, domTest]) {
      expect(source).not.toMatch(/:\s*any\b|\bas\s+any\b|<any>/);
      expect(source).not.toMatch(/\bunknown\b/);
      expect(source).not.toMatch(/\.\s*(Get|Set)\s*\(/);
      expect(source).not.toMatch(/\blocalStorage\b|\bsessionStorage\b/);
    }
    expect(ts).not.toMatch(/\bfa-(light|thin|duotone|sharp)\b/);

    for (const tag of ['<mj-card', '<mj-surface', '<mj-stat-tile', '<mj-badge', '<mj-row']) {
      expect(html).toContain(tag);
    }
    expect(html).not.toMatch(/\bfa-(light|thin|duotone|sharp)\b/);
    expect(html).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(/);

    expect(css).toContain('var(--mj-');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(/);
  });

  it('AC-S1-3: normalizes simple-result date values cleanly', () => {
    expect(NormalizeCalendarDay(null)).toBeNull();
    expect(NormalizeCalendarDay(undefined)).toBeNull();
    expect(NormalizeCalendarDay('invalid')).toBeNull();
    expect(NormalizeCalendarDay('2026-10-31')).toBe('2026-10-31');
    expect(NormalizeCalendarDay('2026-10-31T00:00:00.000Z')).toBe('2026-10-31');
    expect(NormalizeCalendarDay(new Date('2026-11-15T12:00:00.000Z'))).toBe('2026-11-15');
    expect(NormalizeCalendarDay(new Date('invalid'))).toBeNull();
  });

  it('AC-S1-3: summarizes multi-company healthy, closing, and warning fiscal period states and open-period balances', () => {
    const profiles: PeriodHealthCompanyProfileRow[] = [
      {
        ID: '11111111-1111-1111-1111-111111111111',
        Name: 'Acme Healthy Co',
        CompanyCode: 'ACME',
        FunctionalCurrencyCode: 'USD',
        FiscalYearStartMonth: 1,
        FiscalYearStartDay: 1,
        BooksClosedThroughDate: '2026-10-31',
        PostingStartDate: '2026-01-01',
        IsActive: true,
      },
      {
        ID: '22222222-2222-2222-2222-222222222222',
        Name: 'Beta Closing Co',
        CompanyCode: 'BETA',
        FunctionalCurrencyCode: 'EUR',
        FiscalYearStartMonth: 7,
        FiscalYearStartDay: 1,
        BooksClosedThroughDate: '2026-09-30',
        PostingStartDate: '2026-01-01',
        IsActive: true,
      },
      {
        ID: '33333333-3333-3333-3333-333333333333',
        Name: 'Gamma Failed Co',
        CompanyCode: 'GAMMA',
        FunctionalCurrencyCode: 'USD',
        FiscalYearStartMonth: 1,
        FiscalYearStartDay: 1,
        BooksClosedThroughDate: '2026-10-31',
        PostingStartDate: '2026-01-01',
        IsActive: true,
      },
      {
        ID: '44444444-4444-4444-4444-444444444444',
        Name: 'Inactive Archive Co',
        CompanyCode: 'INACT',
        FunctionalCurrencyCode: 'USD',
        FiscalYearStartMonth: 1,
        FiscalYearStartDay: 1,
        BooksClosedThroughDate: '2026-09-30',
        IsActive: false,
      },
    ];

    const batches: PeriodHealthBatchRow[] = [
      {
        ID: 'b1',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        PostingDate: '2026-11-10',
        Status: 'Posted',
        TotalEntries: 4,
        TotalDebits: 12000,
        TotalCredits: 12000,
      },
      {
        ID: 'b2',
        CompanyID: '22222222-2222-2222-2222-222222222222',
        PostingDate: '2026-10-15',
        Status: 'Sent',
        TotalEntries: 2,
        TotalDebits: 5000,
        TotalCredits: 5000,
      },
      {
        ID: 'b3',
        CompanyID: '33333333-3333-3333-3333-333333333333',
        PostingDate: '2026-11-18',
        Status: 'Failed',
        TotalEntries: 1,
        TotalDebits: 3500,
        TotalCredits: 3500,
      },
      // Cancelled batches and pre-cutoff historical batches must be excluded
      {
        ID: 'b4',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        PostingDate: '2026-11-12',
        Status: 'Cancelled',
        TotalEntries: 1,
        TotalDebits: 99999,
        TotalCredits: 99999,
      },
      {
        ID: 'b5',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        PostingDate: '2026-10-20',
        Status: 'Failed',
        TotalEntries: 1,
        TotalDebits: 500,
        TotalCredits: 500,
      },
    ];

    const entries: PeriodHealthJournalEntryRow[] = [
      {
        ID: 'e1',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        EffectiveDate: '2026-11-20',
        Status: 'GLPosted',
        TotalDebitAmount: 12000,
      },
      {
        ID: 'e2',
        CompanyID: '22222222-2222-2222-2222-222222222222',
        EffectiveDate: '2026-11-22',
        Status: 'Pending',
        TotalDebitAmount: 4250,
      },
      {
        ID: 'e3',
        CompanyID: '33333333-3333-3333-3333-333333333333',
        EffectiveDate: '2026-11-25',
        Status: 'Pending',
        TotalDebitAmount: 1750,
      },
      // Closed-period entry must not pollute open-period balances
      {
        ID: 'e4',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        EffectiveDate: '2026-10-05',
        Status: 'GLPosted',
        TotalDebitAmount: 88000,
      },
    ];

    const summary = SummarizeFiscalPeriodHealth(profiles, batches, entries, '2026-11-29', 2);

    expect(summary.OpenPeriodCount).toBe(3);
    expect(summary.AttentionPeriodCount).toBe(1);
    expect(summary.ClosingPeriodCount).toBe(1);
    expect(summary.HealthState).toBe('warning');
    expect(summary.HealthTone).toBe('error');
    expect(summary.HealthBadgeLabel).toBe('Attention');
    expect(summary.TotalPendingEntries).toBe(2);
    expect(summary.TotalPendingBalance).toBe(6000);
    expect(summary.TotalPostedBalance).toBe(12000);

    // Capped at maxCompanies=2, sorted warning -> closing -> healthy
    expect(summary.Periods).toHaveLength(2);
    expect(summary.Periods[0].CompanyCode).toBe('GAMMA');
    expect(summary.Periods[0].Status).toBe('warning');
    expect(summary.Periods[0].StatusLabel).toBe('Failed Batch');

    expect(summary.Periods[1].CompanyCode).toBe('BETA');
    expect(summary.Periods[1].Status).toBe('closing');
    expect(summary.Periods[1].StatusLabel).toBe('Closing Ready');
    expect(summary.Periods[1].FiscalYearLabel).toBe('FY 2026');
    expect(summary.Periods[1].CanClosePeriod).toBe(true);

    // Uncapped view also surfaces healthy Acme
    const full = SummarizeFiscalPeriodHealth(profiles, batches, entries, '2026-11-29', 10);
    expect(full.Periods[2].CompanyCode).toBe('ACME');
    expect(full.Periods[2].Status).toBe('healthy');
    expect(full.Periods[2].StatusLabel).toBe('Healthy');
    expect(full.Periods[2].PostedBalance).toBe(12000);
  });

  it('AC-S1-3: detects out-of-balance open batches as warning state', () => {
    const profiles: PeriodHealthCompanyProfileRow[] = [
      {
        ID: '11111111-1111-1111-1111-111111111111',
        Name: 'Imbalanced Co',
        CompanyCode: 'IMB',
        FunctionalCurrencyCode: 'USD',
        BooksClosedThroughDate: '2026-10-31',
        IsActive: true,
      },
    ];
    const batches: PeriodHealthBatchRow[] = [
      {
        ID: 'b-imb',
        CompanyID: '11111111-1111-1111-1111-111111111111',
        PostingDate: '2026-11-15',
        Status: 'Posted',
        TotalDebits: 1000,
        TotalCredits: 950,
      },
    ];

    const summary = SummarizeFiscalPeriodHealth(profiles, batches, [], '2026-11-29');
    expect(summary.HealthState).toBe('warning');
    expect(summary.Periods[0].IsBalanced).toBe(false);
    expect(summary.Periods[0].StatusLabel).toBe('Out of Balance');
  });

  it('AC-S1-4: ships changeset, README documentation, and .mj/specs specification', () => {
    const changesetPath = join(REPO_ROOT, '.changeset', 's6-accounting-period-widget.md');
    expect(existsSync(changesetPath)).toBe(true);
    expect(readFileSync(changesetPath, 'utf8')).toContain('"@mj-biz-apps/accounting-ng"');

    const readme = readFileSync(join(PKG_ROOT, 'README.md'), 'utf8');
    expect(readme).toContain('AccountingPeriodHealthWidgetComponent');
    expect(readme).toContain('AccountingPeriodHealthWidget');

    const specPath = join(REPO_ROOT, '.mj', 'specs', 's6-accounting-period-health-widget', 'README.md');
    expect(existsSync(specPath)).toBe(true);
    expect(readFileSync(specPath, 'utf8')).toContain('AccountingPeriodHealthWidgetComponent');
  });
});
