import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { RunView, type RunViewResult } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { UserInfoEngine } from '@memberjunction/core-entities';
import type { mjBizAppsAccountingJournalEntryEntity } from '@mj-biz-apps/accounting-entities';
import { CustomFormsModule } from '../custom-forms.module';
import { JournalEntryHeaderPanel } from './journal-entry-header.panel';
import type { JournalLineAmount } from './journal-entry-panel.helpers';
import { viewResult } from '../../../__tests__/support/business-clock';
import { entityObject, installStubProvider, stubEntityInfo } from '../../../__tests__/support/entity-stubs';

const JE_ENTITY = 'MJ_BizApps_Accounting: Journal Entries';
const JE_ID = '00000000-0000-0000-0000-000000000501';

function createDeferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((res) => {
        resolve = res;
    });
    return { promise, resolve };
}

async function createSavedEntry(): Promise<mjBizAppsAccountingJournalEntryEntity> {
    const entry = await entityObject<mjBizAppsAccountingJournalEntryEntity>(JE_ENTITY);
    entry.LoadFromData({
        ID: JE_ID,
        EntryNumber: 'JE-2026-0042',
        Status: 'Pending',
        EntryType: 'Manual',
        CompanyID: '00000000-0000-0000-0000-000000000011',
        Company: 'Zurich Dairy Co',
        EffectiveDate: '2026-09-15T00:00:00.000Z',
        Description: 'Monthly accrual',
    });
    return entry;
}

describe('JournalEntryHeaderPanel (DOM + Balance Loading + ClassFactory)', () => {
    beforeEach(async () => {
        installStubProvider([
            stubEntityInfo(JE_ENTITY, [
                'ID',
                'EntryNumber',
                'Status',
                'EntryType',
                'EntryTypeID',
                'CompanyID',
                'Company',
                'EffectiveDate',
                'Description',
                'ReversesJournalEntryID',
            ]),
        ]);
        vi.spyOn(UserInfoEngine.Instance, 'GetSetting').mockReturnValue(undefined);
        vi.spyOn(UserInfoEngine.Instance, 'SetSettingDebounced').mockImplementation(() => {});

        await TestBed.configureTestingModule({
            imports: [CustomFormsModule],
        }).compileComponents();
    });

    it('keeps BaseFormPanel ClassFactory registration for Journal Entries header', () => {
        const reg = MJGlobal.Instance.ClassFactory.GetRegistration(
            BaseFormPanel,
            'form-panel:JournalEntries:header',
        );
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

    it('renders neutral loading badge while lines RunView is pending (even with zero lines), then shows Balanced', async () => {
        const deferred = createDeferred<RunViewResult<JournalLineAmount>>();
        const runViewSpy = vi.spyOn(RunView.prototype, 'RunView').mockReturnValue(deferred.promise);

        const entry = await createSavedEntry();
        const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
        fixture.componentInstance.Record = entry;
        fixture.detectChanges();

        // While the RunView promise has not yet resolved (zero lines loaded), badge must stay neutral loading — never Balanced
        const el = fixture.nativeElement as HTMLElement;
        expect(fixture.componentInstance.BalanceStatus).toBe('loading');
        expect(fixture.componentInstance.BalanceBadgeTone).toBe('neutral');
        const loadingBadge = el.querySelector('.mja-je-hero__stats mj-badge') as HTMLElement | null;
        expect(loadingBadge).not.toBeNull();
        expect(loadingBadge?.style.getPropertyValue('--_mj-tone-text')).toBe('');
        expect(loadingBadge?.textContent?.trim()).toBe('Loading…');

        expect(runViewSpy).toHaveBeenCalledWith(
            expect.objectContaining({
                EntityName: 'MJ_BizApps_Accounting: Journal Entry Lines',
                Fields: ['DebitAmount', 'CreditAmount'],
                ResultType: 'simple',
            }),
        );

        // Resolve with balanced lines
        deferred.resolve(
            viewResult<JournalLineAmount>([
                { DebitAmount: 500, CreditAmount: 0 },
                { DebitAmount: 0, CreditAmount: 500 },
            ]),
        );
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.componentInstance.BalanceStatus).toBe('balanced');
        expect(fixture.componentInstance.BalanceBadgeTone).toBe('success');
        const balancedBadge = el.querySelector('.mja-je-hero__stats mj-badge') as HTMLElement | null;
        expect(balancedBadge?.style.getPropertyValue('--_mj-tone-text')).toContain('--mj-tone-success-text');
        expect(balancedBadge?.textContent?.trim()).toBe('Balanced');
    });

    it('transitions from neutral loading to Balanced when RunView resolves with zero lines', async () => {
        const deferred = createDeferred<RunViewResult<JournalLineAmount>>();
        vi.spyOn(RunView.prototype, 'RunView').mockReturnValue(deferred.promise);

        const entry = await createSavedEntry();
        const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
        fixture.componentInstance.Record = entry;
        fixture.detectChanges();

        expect(fixture.componentInstance.BalanceStatus).toBe('loading');
        expect(fixture.componentInstance.BalanceBadgeTone).toBe('neutral');
        deferred.resolve(viewResult<JournalLineAmount>([]));
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.componentInstance.BalanceStatus).toBe('balanced');
        expect(fixture.componentInstance.BalanceBadgeTone).toBe('success');
        const badge = (fixture.nativeElement as HTMLElement).querySelector('.mja-je-hero__stats mj-badge') as HTMLElement | null;
        expect(badge?.style.getPropertyValue('--_mj-tone-text')).toContain('--mj-tone-success-text');
        expect(badge?.textContent?.trim()).toBe('Balanced');
    });

    it('renders Unbalanced error badge with variance when debits do not equal credits', async () => {
        vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue(
            viewResult<JournalLineAmount>([
                { DebitAmount: 500, CreditAmount: 0 },
                { DebitAmount: 0, CreditAmount: 325 },
            ]),
        );

        const entry = await createSavedEntry();
        const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
        fixture.componentInstance.Record = entry;
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.componentInstance.BalanceStatus).toBe('unbalanced');
        expect(fixture.componentInstance.BalanceBadgeTone).toBe('error');
        const el = fixture.nativeElement as HTMLElement;
        const badge = el.querySelector('.mja-je-hero__stats mj-badge') as HTMLElement | null;
        expect(badge?.style.getPropertyValue('--_mj-tone-text')).toContain('--mj-tone-error-text');
        expect(badge?.textContent?.trim()).toBe('Unbalanced (175.00)');
    });

    it('recovers out of loading into error state when RunView returns Success: false', async () => {
        vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue({
            Success: false,
            Results: [],
            RowCount: 0,
            TotalRowCount: 0,
            ExecutionTime: 0,
            ErrorMessage: 'Permission denied',
            UserViewRunID: '',
        });

        const entry = await createSavedEntry();
        const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
        fixture.componentInstance.Record = entry;
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.componentInstance.LinesReady).toBe(true);
        expect(fixture.componentInstance.LinesLoadError).toBe(true);
        expect(fixture.componentInstance.BalanceStatus).toBe('error');
        expect(fixture.componentInstance.BalanceBadgeTone).toBe('warning');
        const badge = (fixture.nativeElement as HTMLElement).querySelector(
            '.mja-je-hero__stats mj-badge',
        ) as HTMLElement | null;
        expect(badge?.style.getPropertyValue('--_mj-tone-text')).toContain('--mj-tone-warning-text');
        expect(badge?.textContent?.trim()).toBe('Unavailable');
    });

    it('recovers out of loading into error state when RunView rejects', async () => {
        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(RunView.prototype, 'RunView').mockRejectedValue(new Error('Network failure'));

        const entry = await createSavedEntry();
        const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
        fixture.componentInstance.Record = entry;
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.componentInstance.LinesReady).toBe(true);
        expect(fixture.componentInstance.LinesLoadError).toBe(true);
        expect(fixture.componentInstance.BalanceStatus).toBe('error');
        expect(fixture.componentInstance.BalanceBadgeTone).toBe('warning');
        const badge = (fixture.nativeElement as HTMLElement).querySelector(
            '.mja-je-hero__stats mj-badge',
        ) as HTMLElement | null;
        expect(badge?.style.getPropertyValue('--_mj-tone-text')).toContain('--mj-tone-warning-text');
        expect(badge?.textContent?.trim()).toBe('Unavailable');
        expect(warnSpy).toHaveBeenCalled();
    });

    it('renders bare frameless mj-surface, mj-card, mj-metric, and baseline stat label order', async () => {
        vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue(viewResult<JournalLineAmount>([]));

        const entry = await createSavedEntry();
        const fixture = TestBed.createComponent(JournalEntryHeaderPanel);
        fixture.componentInstance.Record = entry;
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        const el = fixture.nativeElement as HTMLElement;
        const surface = el.querySelector('mj-surface');
        expect(surface).not.toBeNull();
        expect(surface?.classList.contains('mj-surface-bare')).toBe(true);
        expect(surface?.classList.contains('mj-surface-frameless')).toBe(true);
        expect(el.querySelector('mj-card')).not.toBeNull();

        const metricLabels = Array.from(el.querySelectorAll('mj-metric .mj-metric-label')).map((m) =>
            m.textContent?.trim(),
        );
        expect(metricLabels).toEqual(['Debits', 'Credits']);

        const statLabels = Array.from(
            el.querySelectorAll('.mja-je-hero__stats .mj-metric-label, .mja-je-hero__stats .mja-je-stat__label'),
        ).map((s) => s.textContent?.trim());
        expect(statLabels).toEqual(['Debits', 'Credits', 'Difference', 'Company']);
    });
});
