import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { UserInfoEngine } from '@memberjunction/core-entities';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { CustomFormsModule, LoadCustomForms } from '../custom-forms.module';
import { JournalEntryBatchHeaderPanel } from './journal-entry-batch-header.panel';
import { entityObject, installStubProvider, stubEntityInfo } from '../../../__tests__/support/entity-stubs';

const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';

describe('JournalEntryBatchHeaderPanel (DOM + primitives + registration)', () => {
  beforeEach(() => {
    installStubProvider([
      stubEntityInfo(BATCH_ENTITY, [
        'ID',
        'JournalEntryBatchNumber',
        'TargetSystem',
        'Status',
        'TotalEntries',
        'TotalDebits',
        'PostingDate',
      ]),
    ]);
    vi.spyOn(UserInfoEngine.Instance, 'GetSetting').mockReturnValue(undefined);
    vi.spyOn(UserInfoEngine.Instance, 'SetSettingDebounced').mockImplementation(() => undefined);
  });

  it('retains BaseFormPanel ClassFactory registration with unchanged slot and sortKey', () => {
    LoadCustomForms();
    void JournalEntryBatchHeaderPanel;

    const regs = MJGlobal.Instance.ClassFactory.GetAllRegistrations(BaseFormPanel);
    const reg = regs.find((r) => r.Key === 'form-panel:JournalEntryBatches:header');

    expect(reg).toBeDefined();
    expect(reg?.SubClass).toBe(JournalEntryBatchHeaderPanel);
    expect(reg?.Metadata).toMatchObject({
      entity: BATCH_ENTITY,
      slot: 'header',
      sortKey: 100,
      contributionKey: 'header',
    });
  });

  it('renders bare frameless mj-surface, mj-badge chips, and mj-metric KPIs with status tones', async () => {
    const batch = await entityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY);
    batch.NewRecord();
    batch.ID = '22222222-2222-4222-8222-222222222201';
    batch.JournalEntryBatchNumber = 'BAT-2026-042';
    batch.TargetSystem = 'BusinessCentral';
    batch.Status = 'Posted';
    batch.TotalEntries = 14;
    batch.TotalDebits = 12345.5;
    batch.PostingDate = new Date('2026-10-15T00:00:00.000Z');

    await TestBed.configureTestingModule({
      imports: [CustomFormsModule],
    }).compileComponents();

    const fixture = TestBed.createComponent(JournalEntryBatchHeaderPanel);
    const panel = fixture.componentInstance;
    panel.Record = batch;
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const surface = el.querySelector('mj-surface');
    expect(surface).not.toBeNull();
    expect(surface?.classList.contains('mj-surface-bare')).toBe(true);
    expect(surface?.classList.contains('mj-surface-frameless')).toBe(true);

    const badges = Array.from(el.querySelectorAll('mj-badge'));
    expect(badges.map((b) => b.textContent?.trim())).toEqual(['Posted', 'BusinessCentral']);
    expect(badges[0]?.getAttribute('style')).toContain('--mj-tone-success-text');

    expect(el.querySelectorAll('mj-metric')).toHaveLength(4);
    expect(el.textContent).toContain('BAT-2026-042');
    expect(el.textContent).toContain('$12,345.50');
    expect(el.textContent).toContain('14 JEs');
    expect(el.textContent).toContain('Oct 15, 2026');

    panel.ToggleCollapse();
    expect(panel.IsCollapsed).toBe(true);
    fixture.detectChanges();
    expect(el.querySelectorAll('mj-metric')).toHaveLength(0);
  });

  it('renders error tone badge when batch status is Failed', async () => {
    const batch = await entityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY);
    batch.NewRecord();
    batch.ID = '22222222-2222-4222-8222-222222222202';
    batch.Status = 'Failed';

    await TestBed.configureTestingModule({
      imports: [CustomFormsModule],
    }).compileComponents();

    const fixture = TestBed.createComponent(JournalEntryBatchHeaderPanel);
    const panel = fixture.componentInstance;
    panel.Record = batch;
    fixture.detectChanges();

    expect(panel.StatusBadgeTone).toBe('error');
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('mj-badge')?.getAttribute('style')).toContain('--mj-tone-error-text');
  });
});
