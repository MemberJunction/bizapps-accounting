import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { RunView, type RunViewResult } from '@memberjunction/core';
import { UserInfoEngine } from '@memberjunction/core-entities';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import type { mjBizAppsAccountingJournalEntryEntity } from '@mj-biz-apps/accounting-entities';
import { CustomFormsModule, LoadCustomForms } from '../custom-forms.module';
import { JournalEntryHeaderPanel } from './journal-entry-header.panel';
import type { JournalLineAmount } from './journal-entry-panel.helpers';
import { viewResult } from '../../../__tests__/support/business-clock';
import { entityObject, installStubProvider, stubEntityInfo } from '../../../__tests__/support/entity-stubs';

const JE_ENTITY = 'MJ_BizApps_Accounting: Journal Entries';

function deferred<T>(): { promise: Promise<T>; resolve: (val: T) => void; reject: (err: unknown) => void } {
  let resolve!: (val: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('JournalEntryHeaderPanel — tri-state balance badge & primitives (DOM)', () => {
  beforeEach(() => {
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
    ]);
    vi.spyOn(UserInfoEngine.Instance, 'GetSetting').mockReturnValue(undefined);
    vi.spyOn(UserInfoEngine.Instance, 'SetSettingDebounced').mockImplementation(() => undefined);
  });

  it('retains BaseFormPanel ClassFactory registration with unchanged slot, sortKey, and replacesSectionKey', () => {
    LoadCustomForms();
    void JournalEntryHeaderPanel;

    const regs = MJGlobal.Instance.ClassFactory.GetAllRegistrations(BaseFormPanel);
    const reg = regs.find((r) => r.Key === 'form-panel:JournalEntries:header');

    expect(reg).toBeDefined();
    expect(reg?.SubClass).toBe(JournalEntryHeaderPanel);
    expect(reg?.Metadata).toMatchObject({
      entity: JE_ENTITY,
      slot: 'before-fields',
      sortKey: 100,
      contributionKey: 'header',
      replacesSectionKey: 'entryDetails',
    });
  });

  it('renders neutral Loading badge while lines are loading (never Balanced on zero lines), then Balanced after load', async () => {
    const pending = deferred<RunViewResult<JournalLineAmount>>();
    vi.spyOn(RunView.prototype, 'RunView').mockReturnValue(pending.promise);

    const je = await entityObject<mjBizAppsAccountingJournalEntryEntity>(JE_ENTITY);
    await je.LoadFromData({
      ID: '44444444-4444-4444-8444-444444444401',
      EntryNumber: 'JE-2026-001',
      Status: 'Pending',
      EntryType: 'Manual',
      Company: 'Cheese Federation HQ',
    });

    await TestBed.configureTestingModule({
      imports: [CustomFormsModule],
    }).compileComponents();

    const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
    const panel = fixture.componentInstance;
    panel.Record = je;
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const surface = el.querySelector('mj-surface');
    expect(surface?.classList.contains('mj-surface-bare')).toBe(true);
    expect(surface?.classList.contains('mj-surface-frameless')).toBe(true);

    // While RunView is still pending (zero lines loaded so far), must show Loading and NEVER Balanced.
    expect(panel.LinesReady).toBe(false);
    expect(panel.LinesStatus).toBe('loading');
    const balanceBadgeLoading = el.querySelector('.mja-je-balance-badge');
    expect(balanceBadgeLoading?.textContent?.trim()).toBe('Loading');
    expect(balanceBadgeLoading?.classList.contains('mj-badge')).toBe(true);
    expect(balanceBadgeLoading?.getAttribute('style') ?? '').not.toContain('--mj-tone-success-text');
    expect(el.textContent).not.toContain('Balanced');

    pending.resolve(
      viewResult([
        { DebitAmount: 150, CreditAmount: null },
        { DebitAmount: null, CreditAmount: 150 },
      ]),
    );
    await fixture.whenStable();
    await vi.waitFor(() => expect(panel.LinesReady).toBe(true));
    fixture.detectChanges();

    expect(panel.LinesStatus).toBe('ready');
    const balanceBadgeReady = el.querySelector('.mja-je-balance-badge');
    expect(balanceBadgeReady?.textContent?.trim()).toBe('Balanced');
    expect(balanceBadgeReady?.getAttribute('style')).toContain('--mj-tone-success-text');
    expect(el.textContent).toContain('150.00');
  });

  it('renders Unbalanced badge when loaded lines do not balance', async () => {
    vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue(
      viewResult([
        { DebitAmount: 200, CreditAmount: null },
        { DebitAmount: null, CreditAmount: 175 },
      ]),
    );

    const je = await entityObject<mjBizAppsAccountingJournalEntryEntity>(JE_ENTITY);
    await je.LoadFromData({
      ID: '44444444-4444-4444-8444-444444444402',
      EntryNumber: 'JE-2026-002',
      Status: 'Pending',
    });

    await TestBed.configureTestingModule({
      imports: [CustomFormsModule],
    }).compileComponents();

    const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
    const panel = fixture.componentInstance;
    panel.Record = je;
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(panel.LinesReady).toBe(true));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const balanceBadge = el.querySelector('.mja-je-balance-badge');
    expect(balanceBadge?.textContent?.trim()).toBe('Unbalanced');
    expect(balanceBadge?.getAttribute('style')).toContain('--mj-tone-error-text');
    expect(el.textContent).toContain('25.00');
  });

  it('sets LinesReady in finally and renders Error badge when RunView returns Success:false', async () => {
    vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue({
      Success: false,
      Results: [],
      RowCount: 0,
      TotalRowCount: 0,
      ExecutionTime: 0,
      ErrorMessage: 'RLS denied line access',
    });

    const je = await entityObject<mjBizAppsAccountingJournalEntryEntity>(JE_ENTITY);
    await je.LoadFromData({
      ID: '44444444-4444-4444-8444-444444444403',
      EntryNumber: 'JE-2026-003',
      Status: 'Pending',
    });

    await TestBed.configureTestingModule({
      imports: [CustomFormsModule],
    }).compileComponents();

    const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
    const panel = fixture.componentInstance;
    panel.Record = je;
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(panel.LinesReady).toBe(true));
    fixture.detectChanges();

    expect(panel.LinesStatus).toBe('error');
    const el = fixture.nativeElement as HTMLElement;
    const balanceBadge = el.querySelector('.mja-je-balance-badge');
    expect(balanceBadge?.textContent?.trim()).toBe('Error');
    expect(balanceBadge?.getAttribute('style')).toContain('--mj-tone-error-text');
    expect(balanceBadge?.getAttribute('role')).toBe('alert');
    expect(el.textContent).not.toContain('Balanced');
  });

  it('sets LinesReady in finally and renders Error badge when RunView throws', async () => {
    vi.spyOn(RunView.prototype, 'RunView').mockRejectedValue(new Error('GraphQL transport error'));

    const je = await entityObject<mjBizAppsAccountingJournalEntryEntity>(JE_ENTITY);
    await je.LoadFromData({
      ID: '44444444-4444-4444-8444-444444444404',
      EntryNumber: 'JE-2026-004',
      Status: 'Batched',
    });

    await TestBed.configureTestingModule({
      imports: [CustomFormsModule],
    }).compileComponents();

    const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
    const panel = fixture.componentInstance;
    panel.Record = je;
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(panel.LinesReady).toBe(true));
    fixture.detectChanges();

    expect(panel.LinesStatus).toBe('error');
    const el = fixture.nativeElement as HTMLElement;
    const balanceBadge = el.querySelector('.mja-je-balance-badge');
    expect(balanceBadge?.textContent?.trim()).toBe('Error');
    expect(balanceBadge?.getAttribute('style')).toContain('--mj-tone-error-text');
    expect(balanceBadge?.getAttribute('role')).toBe('alert');
    expect(el.textContent).not.toContain('Balanced');
  });
});
