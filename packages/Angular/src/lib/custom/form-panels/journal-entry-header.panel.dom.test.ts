import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ChangeDetectorRef, NO_ERRORS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { UserInfoEngine } from '@memberjunction/core-entities';
import { BaseFormComponent, BaseFormsModule } from '@memberjunction/ng-base-forms';
import { LinkDirectivesModule } from '@memberjunction/ng-link-directives';
import {
  MJBadgeComponent,
  MJMetricComponent,
  MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import type {
  mjBizAppsAccountingJournalEntryEntity,
  mjBizAppsAccountingJournalEntryLineEntity,
} from '@mj-biz-apps/accounting-entities';
import { JournalEntryHeaderPanel } from './journal-entry-header.panel';
import { entityObject, installStubProvider, stubEntityInfo } from '../../../__tests__/support/entity-stubs';

const JE_ENTITY = 'MJ_BizApps_Accounting: Journal Entries';
const JEL_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Lines';
const JELD_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Line Dimensions';

describe('JournalEntryHeaderPanel (DOM)', () => {
  beforeEach(async () => {
    installStubProvider([
      stubEntityInfo(JE_ENTITY, [
        'ID',
        'EntryNumber',
        'Status',
        'EntryType',
        'CompanyID',
        'Company',
        'EffectiveDate',
        'Description',
        'ReversesJournalEntryID',
      ]),
      stubEntityInfo(JEL_ENTITY, ['ID', 'JournalEntryID', 'LineNumber', 'DebitAmount', 'CreditAmount']),
      stubEntityInfo(JELD_ENTITY, ['ID', 'JournalEntryLineID']),
    ]);

    vi.spyOn(UserInfoEngine.Instance, 'GetSetting').mockReturnValue(undefined);
    vi.spyOn(UserInfoEngine.Instance, 'SetSettingDebounced').mockImplementation(() => undefined);

    await TestBed.configureTestingModule({
      declarations: [JournalEntryHeaderPanel],
      imports: [
        CommonModule,
        BaseFormsModule,
        LinkDirectivesModule,
        MJSurfaceComponent,
        MJBadgeComponent,
        MJMetricComponent,
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
  });

  function stubFormHost(): BaseFormComponent {
    const host: Pick<BaseFormComponent, 'cdr' | 'OnFormNavigate'> = {
      cdr: { detectChanges: () => undefined } as ChangeDetectorRef,
      OnFormNavigate: () => undefined,
    };
    return host as never;
  }

  it('renders bare frameless mj-surface root, status/type mj-badges, and preserved stat field order for balanced entry', async () => {
    const entry = await entityObject<mjBizAppsAccountingJournalEntryEntity>(JE_ENTITY);
    await entry.LoadFromData({
      ID: 'je-hdr-1',
      EntryNumber: 'JE-2026-0419',
      Status: 'GLPosted',
      CompanyID: 'comp-1',
      Company: 'Meridian Holdings Inc.',
      EffectiveDate: '2026-11-15T00:00:00.000Z',
      Description: 'Monthly revenue recognition',
    });
    vi.spyOn(entry, 'LoadRelatedRecords').mockResolvedValue(undefined);

    const dr = (await entry.Lines.Create()) as mjBizAppsAccountingJournalEntryLineEntity;
    dr.DebitAmount = 1250;
    const cr = (await entry.Lines.Create()) as mjBizAppsAccountingJournalEntryLineEntity;
    cr.CreditAmount = 1250;

    const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
    fixture.componentInstance.Record = entry;
    fixture.componentInstance.FormComponent = stubFormHost();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const rootSurface = el.querySelector('mj-surface');
    expect(rootSurface).not.toBeNull();
    expect(rootSurface?.classList.contains('mj-surface-bare')).toBe(true);
    expect(rootSurface?.classList.contains('mj-surface-frameless')).toBe(true);
    expect(el.querySelector('mj-card')).toBeNull();

    const statusBadge = el.querySelector('mj-badge');
    expect(statusBadge?.textContent?.trim()).toBe('GLPosted');
    expect(statusBadge?.getAttribute('style')).toContain('--mj-tone-success-text');

    const statLabels = Array.from(el.querySelectorAll('.mja-je-hero__stats .mj-metric-label, .mja-je-hero__stats .mja-je-stat__label')).map(
      (n) => n.textContent?.trim(),
    );
    expect(statLabels).toEqual(['Debits', 'Credits', 'Difference', 'Company']);

    const metricValues = Array.from(el.querySelectorAll('mj-metric .mj-metric-value')).map((n) =>
      n.textContent?.trim(),
    );
    expect(metricValues).toEqual(['1,250.00', '1,250.00', 'Balanced']);
    expect(el.textContent).toContain('Meridian Holdings Inc.');
  });

  it('handles optional/null fields safely without throwing when Record fields are blank or unbalanced', async () => {
    const entry = await entityObject<mjBizAppsAccountingJournalEntryEntity>(JE_ENTITY);
    entry.NewRecord();
    const dr = (await entry.Lines.Create()) as mjBizAppsAccountingJournalEntryLineEntity;
    dr.DebitAmount = 500;
    const cr = (await entry.Lines.Create()) as mjBizAppsAccountingJournalEntryLineEntity;
    cr.CreditAmount = 325;

    const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
    fixture.componentInstance.Record = entry;
    fixture.componentInstance.FormComponent = stubFormHost();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1.mja-je-hero__title')?.textContent?.trim()).toBe('New journal entry');
    const metricValues = Array.from(el.querySelectorAll('mj-metric .mj-metric-value')).map((n) =>
      n.textContent?.trim(),
    );
    expect(metricValues).toEqual(['500.00', '325.00', '175.00']);
  });
});
