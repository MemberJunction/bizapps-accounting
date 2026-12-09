import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ApplicationInfo, Metadata } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { NavigationService } from '@memberjunction/ng-shared';
import { AccountingEngineBase } from '@mj-biz-apps/accounting-engine-base';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { CustomFormsModule, LoadJournalEntryFormPanels } from '../custom-forms.module';
import { JournalEntryBatchHeaderPanel } from './journal-entry-batch-header.panel';
import {
    assignPanelRecordFields,
    AuthenticatedPanelTestProvider,
    buildPanelEntityInfo,
    createPanelTestUser,
    createTestHostFormComponent,
    installTypedPanelProvider,
} from '../../../__tests__/support/form-panel-test-stubs';

const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';
const BATCH_ID = '22222222-2222-4222-8222-222222222222';
const BATCH_FIELDS = [
    'ID', 'JournalEntryBatchNumber', 'Company', 'Status', 'TargetSystem', 'TotalEntries', 'TotalDebits', 'PostingDate',
    'BatchedAt', 'BatchedByUser', 'ApprovalTaskID', 'ApprovalTaskRaisedAt', 'ApprovedAt', 'ApprovedByUser',
    'SentAt', 'SentByUser', 'SendAttemptCount', 'PostedAt', 'ExternalJournalEntryBatchRef',
    'ERPNotPostedConfirmedAt', 'ERPNotPostedConfirmedByUser', 'ERPNotPostedBasis', 'SealMismatchDetectedAt',
    'CancelledAt', 'CancelledByUser', 'CancelReason', 'ArchivedAt', 'ArchivedByUser', 'ArchiveReason', 'ErrorMessage',
];

describe('JournalEntryBatchHeaderPanel (DOM + ClassFactory + ui-primitives-core)', () => {
    const switchToApp = vi.fn(async () => undefined);
    const ACCOUNTING_APP_ID = '90000000-0000-4000-8000-000000000001';

    beforeEach(async () => {
        LoadJournalEntryFormPanels();
        void JournalEntryBatchHeaderPanel;
        switchToApp.mockClear();
        // The action buttons read each company's approver from the engine; none is set here, so none show.
        vi.spyOn(AccountingEngineBase.Instance, 'Config').mockResolvedValue(undefined);
        vi.spyOn(AccountingEngineBase.Instance, 'CompanyProfiles', 'get').mockReturnValue([]);
        vi.spyOn(Metadata.prototype, 'Applications', 'get').mockReturnValue([new ApplicationInfo({ ID: ACCOUNTING_APP_ID, Name: 'Accounting' }, Metadata.Provider)]);
        installTypedPanelProvider(new AuthenticatedPanelTestProvider([buildPanelEntityInfo(BATCH_ENTITY, BATCH_FIELDS)], createPanelTestUser()));
        await TestBed.configureTestingModule({
            imports: [CustomFormsModule],
            providers: [{ provide: NavigationService, useValue: { OpenEntityRecord: vi.fn(), SwitchToApp: switchToApp } }],
        }).compileComponents();
    });

    /** A saved batch built on 2 March 2026, with the given fields on top. */
    async function batchWith(fields: Partial<mjBizAppsAccountingJournalEntryBatchEntity>): Promise<mjBizAppsAccountingJournalEntryBatchEntity> {
        const provider = new AuthenticatedPanelTestProvider([buildPanelEntityInfo(BATCH_ENTITY, BATCH_FIELDS)], createPanelTestUser());
        const batch = await provider.GetEntityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY);
        batch.NewRecord();
        assignPanelRecordFields(batch, {
            ID: BATCH_ID, JournalEntryBatchNumber: 'BATCH-000014', TargetSystem: 'BusinessCentral', Status: 'Pending',
            TotalEntries: 3413, TotalDebits: 48250, SendAttemptCount: 0,
            PostingDate: new Date('2026-03-02T00:00:00Z'), BatchedAt: new Date('2026-03-02T15:00:00Z'), BatchedByUser: 'Builder',
            ...fields,
        });
        vi.spyOn(batch, 'IsSaved', 'get').mockReturnValue(true);
        return batch;
    }

    async function render(batch: mjBizAppsAccountingJournalEntryBatchEntity): Promise<HTMLElement> {
        const fixture = TestBed.createComponent(JournalEntryBatchHeaderPanel);
        fixture.componentRef.setInput('Record', batch);
        fixture.componentRef.setInput('FormComponent', createTestHostFormComponent());
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    }

    const metric = (el: HTMLElement, label: string): string | undefined =>
        Array.from(el.querySelectorAll('.mja-bf-metric')).find((m) => m.textContent?.includes(label))?.textContent?.replace(label, '').trim();

    it('registers in a slot the form has, as a bare strip above every group', () => {
        const reg = MJGlobal.Instance.ClassFactory.GetRegistration(BaseFormPanel, 'form-panel:JournalEntryBatches:header');
        expect(reg?.SubClass).toBe(JournalEntryBatchHeaderPanel);
        // 'header' is not a form slot: a panel registered there is never mounted.
        expect(reg?.Metadata).toMatchObject({ entity: BATCH_ENTITY, slot: 'before-fields', contributionKey: 'header', presentation: 'bare' });
    });

    it('mounts the batch\'s action buttons, and after an action reads the batch again and shows what happened', async () => {
        const fixture = TestBed.createComponent(JournalEntryBatchHeaderPanel);
        const form = createTestHostFormComponent();
        const refresh = vi.spyOn(form, 'RefreshRecord').mockResolvedValue(true);
        fixture.componentRef.setInput('Record', await batchWith({}));
        fixture.componentRef.setInput('FormComponent', form);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        expect(el.querySelector('mja-journal-entry-batch-actions')).not.toBeNull();

        await fixture.componentInstance.OnActionDone({ IsError: false, Message: 'Approved batch BATCH-000014.' });
        fixture.detectChanges();
        expect(refresh).toHaveBeenCalledWith({ ShowSuccessNotification: false });
        expect(el.querySelector('mj-alert')?.textContent).toContain('Approved batch BATCH-000014.');
    });

    it('shows a posted batch: number, status, posting date with its year, when it posted and the ERP reference', async () => {
        const el = await render(await batchWith({
            Status: 'Posted', ApprovedAt: new Date('2026-03-03T15:00:00Z'), ApprovedByUser: 'Approver',
            SentAt: new Date('2026-03-03T15:05:00Z'), SendAttemptCount: 1,
            PostedAt: new Date('2026-03-03T15:05:30Z'), ExternalJournalEntryBatchRef: 'GJ-0042',
        }));
        expect(el.querySelector('.mja-bf-surface .mja-bf-head')).not.toBeNull();
        expect(el.querySelector('.mja-bf-head__number')?.textContent).toBe('BATCH-000014');
        expect(el.querySelector('.mja-bf-badge')?.textContent?.trim()).toBe('Posted');
        expect(metric(el, 'Posting date')).toBe('03/02/2026');
        expect(metric(el, 'Posted on')).toContain('03/03/2026');
        expect(metric(el, 'Amount')).toBe('$48,250.00');
        expect(metric(el, 'Entries')).toBe('3,413');
        expect(metric(el, 'Target system')).toBe('Business Central');
        expect(metric(el, 'ERP reference')).toBe('GJ-0042');
        expect(el.querySelector('.mja-bf-head__note')?.textContent).toContain('Posted in Business Central');
    });

    it('shows a dash for a batch with no target system, not "Other"', async () => {
        const el = await render(await batchWith({ TargetSystem: undefined }));
        expect(metric(el, 'Target system')).toBe('—');
        expect(metric(await render(await batchWith({ TargetSystem: 'Other' })), 'Target system')).toBe('Other');
    });

    it('says a batch is not posted rather than leaving the date out, and shows no reference it does not have', async () => {
        const el = await render(await batchWith({ ApprovalTaskID: BATCH_ID, ApprovalTaskRaisedAt: new Date('2026-03-02T15:00:05Z') }));
        expect(metric(el, 'Posted on')).toBe('Not posted');
        expect(metric(el, 'ERP reference')).toBe('—');
        expect(el.querySelector('.mja-bf-head__note')?.textContent).toContain('Awaiting approval');
    });

    it('says who archived a batch, when and why', async () => {
        const el = await render(await batchWith({
            Status: 'Archived', ArchivedAt: new Date('2026-03-02T15:00:12Z'), ArchivedByUser: 'Finance', ArchiveReason: 'Booked another way',
        }));
        const note = el.querySelector('.mja-bf-head__note')?.textContent ?? '';
        expect(note).toContain('Archived');
        expect(note).toContain('03/02/2026');
        expect(note).toContain('by Finance: Booked another way');
        expect(el.querySelector('mj-alert')).toBeNull();
        expect(el.textContent).not.toContain('Approved');
    });

    it('puts the ERP message on a failed batch', async () => {
        const el = await render(await batchWith({ Status: 'Failed', ErrorMessage: 'Posting date is in a closed period' }));
        expect(el.querySelector('mj-alert')?.textContent).toContain('Posting date is in a closed period');
    });

    it('opens the Batches screen, where a batch is approved, sent, cancelled and archived', async () => {
        const el = await render(await batchWith({}));
        const button = Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes('All Batches'));
        button?.click();
        expect(switchToApp).toHaveBeenCalledWith(ACCOUNTING_APP_ID, 'Batches');
    });

    it('offers no Batches button to a user without the Accounting app', async () => {
        vi.spyOn(Metadata.prototype, 'Applications', 'get').mockReturnValue([]);
        const el = await render(await batchWith({}));
        expect(Array.from(el.querySelectorAll('button')).some((b) => b.textContent?.includes('All Batches'))).toBe(false);
    });

    it('puts the status line under the facts', async () => {
        const el = await render(await batchWith({}));
        const facts = el.querySelector('.mja-bf-facts') as Element;
        const note = el.querySelector('.mja-bf-head__note') as Element;
        expect(facts.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('draws nothing for a batch that is not saved', async () => {
        const batch = await batchWith({});
        vi.spyOn(batch, 'IsSaved', 'get').mockReturnValue(false);
        const el = await render(batch);
        expect(el.querySelector('.mja-bf-head')).toBeNull();
    });
});
