import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { AccountingEngineBase } from '@mj-biz-apps/accounting-engine-base';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { BatchActionDialogState } from '../JournalEntryBatchDispatch/batch-action-dialog/batch-action-dialog.state';
import { JournalEntryBatchDispatchClient } from '../JournalEntryBatchDispatch/journal-entry-batch-dispatch.client';
import {
    BatchFormActionsFor,
    JournalEntryBatchActionsComponent,
    type BatchFormActionBatch,
    type BatchFormActionOutcome,
    type BatchFormViewer,
} from './journal-entry-batch-actions.component';
import { BatchOperatorCatalog } from '../../../__tests__/support/batch-operator';
import {
    assignPanelRecordFields,
    AuthenticatedPanelTestProvider,
    buildPanelEntityInfo,
    createPanelTestUser,
    installTypedPanelProvider,
} from '../../../__tests__/support/form-panel-test-stubs';

const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';
const BATCH_ID = '22222222-2222-4222-8222-222222222222';
const COMPANY = '33333333-3333-4333-8333-333333333333';
const APPROVER = '44444444-4444-4444-8444-444444444444';
const BUILDER = '55555555-5555-4555-8555-555555555555';
const FIELDS = ['ID', 'JournalEntryBatchNumber', 'CompanyID', 'Status', 'TargetSystem', 'TotalEntries', 'BatchedByUserID', 'ApprovedByUserID', 'ExternalJournalEntryBatchRef'];

const batch = (fields: Partial<BatchFormActionBatch>): BatchFormActionBatch => ({
    Status: 'Pending', CompanyID: COMPANY, BatchedByUserID: BUILDER, ApprovedByUserID: null, ExternalJournalEntryBatchRef: null, ...fields,
});
const viewer = (fields: Partial<BatchFormViewer>): BatchFormViewer => ({
    UserID: APPROVER, MayOperateBatches: false, Approvers: new Map([[COMPANY, APPROVER]]), ...fields,
});

describe('BatchFormActionsFor', () => {
    it('offers the approver approve, hold, archive and unified cancel on a pending batch (#567)', () => {
        expect(BatchFormActionsFor(batch({}), viewer({}))).toEqual(['Approve', 'Hold', 'Archive', 'Cancel']);
    });

    it('offers a batch operator who is not the approver archive on a pending batch, and nothing to decide', () => {
        expect(BatchFormActionsFor(batch({}), viewer({ UserID: '66666666-6666-4666-8666-666666666666', MayOperateBatches: true }))).toEqual(['Archive']);
    });

    it('offers the builder hold and cancel on their own pending batch, and no approval', () => {
        expect(BatchFormActionsFor(batch({}), viewer({ UserID: BUILDER }))).toEqual(['Hold', 'Cancel']);
    });

    it('offers dispatch and hold on an approved batch and retry on a failed one to a batch operator', () => {
        const operator = viewer({ MayOperateBatches: true });
        expect(BatchFormActionsFor(batch({ Status: 'Approved', ApprovedByUserID: APPROVER }), operator)).toEqual(['Dispatch', 'Hold', 'Archive', 'Cancel']);
        expect(BatchFormActionsFor(batch({ Status: 'Failed', ApprovedByUserID: APPROVER }), operator)).toEqual(['Retry', 'Archive', 'Cancel']);
    });

    it('offers only retry on a failed batch the ERP accepted', () => {
        const accepted = batch({ Status: 'Failed', ApprovedByUserID: APPROVER, ExternalJournalEntryBatchRef: 'GJ-0042' });
        expect(BatchFormActionsFor(accepted, viewer({ MayOperateBatches: true }))).toEqual(['Retry']);
    });

    it('offers nothing once a batch is sent, posted or cancelled, and unarchive on archived (#567)', () => {
        for (const Status of ['Sent', 'Posted', 'Cancelled'] as const) {
            expect(BatchFormActionsFor(batch({ Status, ApprovedByUserID: APPROVER }), viewer({ MayOperateBatches: true }))).toEqual([]);
        }
        expect(BatchFormActionsFor(batch({ Status: 'Archived', ApprovedByUserID: APPROVER }), viewer({ MayOperateBatches: true }))).toEqual(['Unarchive']);
    });
});

describe('JournalEntryBatchActionsComponent (DOM)', () => {
    beforeEach(async () => {
        vi.restoreAllMocks();
        installTypedPanelProvider(new AuthenticatedPanelTestProvider([buildPanelEntityInfo(BATCH_ENTITY, FIELDS)], createPanelTestUser(APPROVER)));
        vi.spyOn(AccountingEngineBase.Instance, 'Config').mockResolvedValue(undefined);
        vi.spyOn(AccountingEngineBase.Instance, 'CompanyProfiles', 'get').mockReturnValue([
            { ID: COMPANY, ApprovalCFOUserID: APPROVER },
        ] as typeof AccountingEngineBase.Instance.CompanyProfiles);
        await TestBed.configureTestingModule({ imports: [JournalEntryBatchActionsComponent] }).compileComponents();
    });

    async function render(fields: Partial<mjBizAppsAccountingJournalEntryBatchEntity>) {
        const provider = new AuthenticatedPanelTestProvider([buildPanelEntityInfo(BATCH_ENTITY, FIELDS)], createPanelTestUser(APPROVER));
        const record = await provider.GetEntityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY);
        record.NewRecord();
        assignPanelRecordFields(record, {
            ID: BATCH_ID, JournalEntryBatchNumber: 'BATCH-000014', CompanyID: COMPANY, Status: 'Pending', TargetSystem: 'BusinessCentral',
            TotalEntries: 6, BatchedByUserID: BUILDER, ...fields,
        });
        const fixture = TestBed.createComponent(JournalEntryBatchActionsComponent);
        fixture.componentRef.setInput('Batch', record);
        const outcomes: BatchFormActionOutcome[] = [];
        fixture.componentInstance.Done.subscribe((o) => outcomes.push(o));
        fixture.detectChanges();
        // The approvers are read after the first render; the buttons follow them.
        await new Promise((resolve) => setTimeout(resolve));
        await fixture.whenStable();
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;
        const button = (label: string) => Array.from(el.querySelectorAll<HTMLButtonElement>('button.mja-bf-btn')).find((b) => b.textContent?.trim() === label);
        return { fixture, el, outcomes, button };
    }

    it('shows the approver the pending batch\'s buttons, approval first', async () => {
        const { el } = await render({});
        expect(Array.from(el.querySelectorAll('button.mja-bf-btn')).map((b) => b.textContent?.trim())).toEqual(['Approve', 'Put on hold', 'Archive', 'Cancel']);
        expect(el.querySelector('button.mja-bf-btn--primary')?.textContent?.trim()).toBe('Approve');
    });

    it('records an approval and reports it', async () => {
        const decide = vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'RecordDecision').mockResolvedValue({ Success: true });
        const { fixture, outcomes, button } = await render({});
        button('Approve')?.click();
        await new Promise((resolve) => setTimeout(resolve));
        expect(decide).toHaveBeenCalledWith(BATCH_ID, 'Approved');
        expect(outcomes).toEqual([{ IsError: false, Message: 'Approved batch BATCH-000014. It can now be dispatched to Business Central.' }]);
    });

    it('reports the server\'s refusal as an error', async () => {
        vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'RecordDecision').mockResolvedValue({ Success: false, ErrorMessage: 'No approval was requested.' });
        const { fixture, outcomes, button } = await render({});
        button('Approve')?.click();
        await new Promise((resolve) => setTimeout(resolve));
        expect(outcomes).toEqual([{ IsError: true, Message: 'No approval was requested.' }]);
    });

    it('asks for a reason before it cancels, and sends nothing until one is given', async () => {
        const cancel = vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'CancelBatch').mockResolvedValue({ Success: true });
        // The reason's length comes from field metadata this provider does not carry.
        vi.spyOn(BatchActionDialogState.prototype, 'Open').mockImplementation(function (this: BatchActionDialogState, opened, action) {
            this.Batch = opened;
            this.Action = action;
            this.ReasonMaxLength = 500;
        });
        const { fixture, outcomes, button } = await render({});
        button('Cancel')?.click();
        fixture.detectChanges();
        const actions = fixture.componentInstance;
        expect(actions.ActionDialog.Action).toBe('Cancel');
        await actions.ConfirmActionDialog();
        expect(cancel).not.toHaveBeenCalled();
        actions.ActionDialog.Reason = ' Wrong posting date ';
        await actions.ConfirmActionDialog();
        expect(cancel).toHaveBeenCalledWith(BATCH_ID, 'Wrong posting date', false);
        expect(actions.ActionDialog.IsOpen).toBe(false);
        expect(outcomes[0]).toEqual({ IsError: false, Message: 'Cancelled batch BATCH-000014. Its entries are available for a new batch.' });
    });

    it('opens the retry check when the ERP lookup cannot settle a failed batch, and retries on the operator\'s word', async () => {
        // Retry needs the batch-operator Authorization as well as the approver's standing.
        vi.spyOn(AuthenticatedPanelTestProvider.prototype, 'Authorizations', 'get').mockReturnValue(BatchOperatorCatalog());
        const dispatch = vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'DispatchJournalEntryBatch')
            .mockResolvedValueOnce({ Success: true, ConfirmationRequired: 'The ERP could not be reached.', ConfirmationKind: 'Unavailable' })
            .mockResolvedValueOnce({ Success: true, Status: 'Posted', ExternalJournalEntryBatchRef: 'GJ-0042' });
        const { fixture, outcomes } = await render({ Status: 'Failed', ApprovedByUserID: APPROVER });
        const actions = fixture.componentInstance;
        (Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button.mja-bf-btn')).find((b) => b.textContent?.trim() === 'Retry') as HTMLButtonElement).click();
        await new Promise((resolve) => setTimeout(resolve));
        expect(actions.RetryConfirm.IsOpen).toBe(true);
        expect(outcomes).toEqual([]);
        await actions.ConfirmRetry();
        expect(dispatch).toHaveBeenLastCalledWith(BATCH_ID, true);
        expect(outcomes).toEqual([{ IsError: false, Message: 'Dispatched batch BATCH-000014 to Business Central. Posted (ref GJ-0042).' }]);
    });
});
