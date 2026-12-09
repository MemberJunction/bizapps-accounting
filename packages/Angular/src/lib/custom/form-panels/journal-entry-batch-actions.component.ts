import { ChangeDetectorRef, Component, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { Metadata } from '@memberjunction/core';
import { GraphQLDataProvider } from '@memberjunction/graphql-dataprovider';
import { UserCanOperateJournalEntryBatches } from '@mj-biz-apps/accounting-engine-base';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { BatchActionDialogComponent } from '../JournalEntryBatchDispatch/batch-action-dialog/batch-action-dialog.component';
import { BatchActionDialogState, type BatchAction } from '../JournalEntryBatchDispatch/batch-action-dialog/batch-action-dialog.state';
import {
    IsErpAcceptedFailedBatch,
    LoadCompanyApproversFromEngine,
    MayArchiveBatch,
    MayCancelApprovedBatch,
    MayCancelPendingBatch,
    MayDecideBatch,
    type CompanyApprovers,
} from '../JournalEntryBatchDispatch/batch-action-permission';
import { JournalEntryBatchDispatchClient } from '../JournalEntryBatchDispatch/journal-entry-batch-dispatch.client';
import { RetryConfirmDialogComponent } from '../JournalEntryBatchDispatch/retry-confirm-dialog/retry-confirm-dialog.component';
import { RetryConfirmState } from '../JournalEntryBatchDispatch/retry-confirm-dialog/retry-confirm-dialog.state';
import { TargetSystemLabel } from './journal-entry-batch-form.model';

/** The actions a batch record can offer. The Batches screen offers the same six on its rows. */
export type BatchFormAction = 'Dispatch' | 'Retry' | 'Approve' | 'Reject' | 'Archive' | 'Cancel';

/** What an action answered, for the form to show once it has read the batch again. */
export interface BatchFormActionOutcome {
    Message: string;
    IsError: boolean;
}

/** Who is looking at the batch, as the rules below need it. */
export interface BatchFormViewer {
    UserID: string | undefined;
    MayOperateBatches: boolean;
    Approvers: CompanyApprovers;
}

type Batch = mjBizAppsAccountingJournalEntryBatchEntity;

/** The batch fields the rules read. */
export type BatchFormActionBatch = Pick<Batch, 'Status' | 'CompanyID' | 'BatchedByUserID' | 'ApprovedByUserID' | 'ExternalJournalEntryBatchRef'>;

const STOPPABLE: ReadonlyArray<string> = ['Pending', 'Approved', 'Failed'];

/**
 * The actions to offer on `batch` to `viewer`, in button order. These are the Batches screen's rules
 * (`CanDispatch`, `CanRetry`, `CanDecide`, `CanArchive`, `CanCancel`), read from the same permission
 * functions, so a button shows here exactly when it shows on the batch's row. The server decides.
 */
export function BatchFormActionsFor(batch: BatchFormActionBatch, viewer: BatchFormViewer): BatchFormAction[] {
    const actions: BatchFormAction[] = [];
    if (batch.Status === 'Approved' && viewer.MayOperateBatches) actions.push('Dispatch');
    if (batch.Status === 'Failed' && viewer.MayOperateBatches) actions.push('Retry');
    if (batch.Status === 'Pending' && MayDecideBatch(batch, viewer.UserID, viewer.Approvers)) actions.push('Approve', 'Reject');
    if (!STOPPABLE.includes(batch.Status) || IsErpAcceptedFailedBatch(batch)) return actions;
    if (MayArchiveBatch(batch, viewer.UserID, viewer.Approvers, viewer.MayOperateBatches)) actions.push('Archive');
    const mayCancel = batch.Status === 'Pending'
        ? MayCancelPendingBatch(batch, viewer.UserID, viewer.Approvers)
        : MayCancelApprovedBatch(batch, viewer.UserID, viewer.Approvers);
    if (mayCancel) actions.push('Cancel');
    return actions;
}

/** How each button reads. The hints are the Batches screen's. */
interface ActionButton {
    Action: BatchFormAction;
    Label: string;
    Icon: string;
    Hint: string;
    Primary: boolean;
}

function buttonFor(action: BatchFormAction, target: string): ActionButton {
    switch (action) {
        case 'Dispatch':
            return { Action: action, Label: 'Dispatch', Icon: 'fa-solid fa-paper-plane', Primary: true, Hint: `Send this approved batch to ${target}.` };
        case 'Retry':
            return {
                Action: action, Label: 'Retry', Icon: 'fa-solid fa-rotate-right', Primary: true,
                Hint: `Send this batch to ${target} again. The ERP is checked first, so a batch it already holds is not posted twice.`,
            };
        case 'Approve':
            return { Action: action, Label: 'Approve', Icon: 'fa-solid fa-thumbs-up', Primary: true, Hint: 'Approve this batch so it can be dispatched to the ERP.' };
        case 'Reject':
            return { Action: action, Label: 'Reject', Icon: 'fa-solid fa-thumbs-down', Primary: false, Hint: 'Reject this batch. It is cancelled and its journal entries return to the next build.' };
        case 'Archive':
            return {
                Action: action, Label: 'Archive', Icon: 'fa-solid fa-box-archive', Primary: false,
                Hint: 'Close this batch permanently without sending it to the ERP. Its journal entries stay locked to it.',
            };
        default:
            return { Action: action, Label: 'Cancel', Icon: 'fa-solid fa-ban', Primary: false, Hint: 'Cancel this batch and return its journal entries to the next build.' };
    }
}

/**
 * The batch's own action buttons, for the record form's header: Dispatch, Retry, Approve, Reject,
 * Archive and Cancel, each shown to the users the server would let run it. It runs the same server
 * calls as the Batches screen through the same dialogs (the reason dialog, and the retry's ERP check),
 * then tells the form what happened so the form can read the batch again.
 */
@Component({
    standalone: true,
    selector: 'mja-journal-entry-batch-actions',
    imports: [BatchActionDialogComponent, RetryConfirmDialogComponent],
    styleUrls: ['./journal-entry-batch-form.css'],
    template: `
        @for (button of Buttons; track button.Action) {
            <button type="button" class="mja-bf-btn" [class.mja-bf-btn--primary]="button.Primary"
                [disabled]="Busy !== null" [title]="button.Hint" (click)="Run(button.Action)">
                <i [class]="button.Icon" aria-hidden="true"></i> {{ button.Label }}
            </button>
        }
        <mja-batch-action-dialog [State]="ActionDialog" (Confirm)="ConfirmActionDialog()" (Dismiss)="CloseActionDialog()" />
        <mja-retry-confirm-dialog [State]="RetryConfirm" (Confirm)="ConfirmRetry()" (Dismiss)="CancelRetry()" />
    `,
    host: { class: 'mja-bf-actions' },
})
export class JournalEntryBatchActionsComponent implements OnInit {
    @Input({ required: true }) Batch!: Batch;

    /** An action finished, whatever it answered. The batch may have changed: read it again. */
    @Output() Done = new EventEmitter<BatchFormActionOutcome>();

    private cdr = inject(ChangeDetectorRef);

    /** The action whose server call is in flight; every button waits for it. */
    public Busy: BatchFormAction | null = null;
    public ActionDialog = new BatchActionDialogState<Batch>();
    public RetryConfirm = new RetryConfirmState<Batch>();

    private approvers: CompanyApprovers = new Map();

    public async ngOnInit(): Promise<void> {
        this.approvers = await LoadCompanyApproversFromEngine(Metadata.Provider);
        this.cdr.markForCheck();
    }

    public get Buttons(): ActionButton[] {
        const target = TargetSystemLabel(this.Batch.TargetSystem);
        return BatchFormActionsFor(this.Batch, this.viewer).map((action) => buttonFor(action, target));
    }

    private get viewer(): BatchFormViewer {
        const provider = Metadata.Provider;
        return {
            UserID: provider?.CurrentUser?.ID,
            MayOperateBatches: UserCanOperateJournalEntryBatches(provider?.CurrentUser, provider?.Authorizations),
            Approvers: this.approvers,
        };
    }

    private get client(): JournalEntryBatchDispatchClient {
        return new JournalEntryBatchDispatchClient(Metadata.Provider as GraphQLDataProvider);
    }

    private get number(): string {
        return this.Batch.JournalEntryBatchNumber;
    }

    /** A button was pressed. The three actions that need a reason open the dialog; the rest run. */
    public async Run(action: BatchFormAction): Promise<void> {
        if (this.Busy || !BatchFormActionsFor(this.Batch, this.viewer).includes(action)) return;
        if (action === 'Reject' || action === 'Archive' || action === 'Cancel') {
            this.ActionDialog.Open(this.Batch, action, Metadata.Provider);
            this.cdr.markForCheck();
            return;
        }
        await this.runBusy(action, () => (action === 'Approve' ? this.approve() : this.dispatch(false)));
    }

    /** Retry with the operator's word that the batch has not posted in the ERP. */
    public async ConfirmRetry(): Promise<void> {
        if (!this.RetryConfirm.Batch || !this.RetryConfirm.CanConfirm) return;
        this.RetryConfirm.Close();
        // The batch may have moved while the dialog was open: retry only what may still be retried.
        if (!BatchFormActionsFor(this.Batch, this.viewer).includes('Retry')) return;
        await this.runBusy('Retry', () => this.dispatch(true));
    }

    public CancelRetry(): void {
        this.RetryConfirm.Close();
        this.cdr.markForCheck();
    }

    public CloseActionDialog(): void {
        if (this.ActionDialog.Busy) return;
        this.ActionDialog.Close();
        this.cdr.markForCheck();
    }

    /**
     * Run the dialog's action with its reason. A cancel the server cannot settle against the ERP keeps
     * the dialog open and asks; every other answer closes it and reports.
     */
    public async ConfirmActionDialog(): Promise<void> {
        const dialog = this.ActionDialog;
        const action = dialog.Action;
        if (!dialog.Batch || !action || !dialog.CanConfirm) return;
        dialog.Busy = true;
        try {
            await this.runBusy(action, async () => {
                const outcome = await this.runDialogAction(action);
                dialog.Busy = false;
                if (outcome) dialog.Close();
                return outcome;
            });
        } finally {
            dialog.Busy = false;
        }
    }

    /** Hold the buttons while `work` runs, then report its outcome. Null means it is waiting on a dialog. */
    private async runBusy(action: BatchFormAction, work: () => Promise<BatchFormActionOutcome | null>): Promise<void> {
        this.Busy = action;
        this.cdr.markForCheck();
        try {
            const outcome = await work();
            if (outcome) this.Done.emit(outcome);
        } finally {
            this.Busy = null;
            this.cdr.markForCheck();
        }
    }

    private runDialogAction(action: BatchAction): Promise<BatchFormActionOutcome | null> {
        const reason = this.ActionDialog.TrimmedReason;
        if (action === 'Archive') return this.archive(reason);
        return action === 'Reject' ? this.reject(reason) : this.cancel(reason);
    }

    private async approve(): Promise<BatchFormActionOutcome> {
        const res = await this.client.RecordDecision(this.Batch.ID, 'Approved');
        return res.Success
            ? { IsError: false, Message: `Approved batch ${this.number}. It can now be dispatched to ${TargetSystemLabel(this.Batch.TargetSystem)}.` }
            : { IsError: true, Message: res.ErrorMessage ?? `Your approval of batch ${this.number} was not recorded. Try again.` };
    }

    /**
     * Send an Approved batch, or retry a Failed one. `Success` means only that the call returned: an
     * ERP rejection comes back as `Success` with the batch at `Failed`, so anything other than `Posted`
     * is an error. A retry the server's ERP lookup cannot settle opens the retry dialog.
     */
    private async dispatch(confirmNotAlreadyPostedInERP: boolean): Promise<BatchFormActionOutcome | null> {
        const res = await this.client.DispatchJournalEntryBatch(this.Batch.ID, confirmNotAlreadyPostedInERP);
        if (res.Success && res.ConfirmationRequired) {
            this.RetryConfirm.Open(this.Batch, res.ConfirmationRequired, res.ConfirmationKind ?? null);
            return null;
        }
        const target = TargetSystemLabel(this.Batch.TargetSystem);
        if (res.Success && res.Status === 'Posted') {
            const ref = res.ExternalJournalEntryBatchRef ? ` (ref ${res.ExternalJournalEntryBatchRef})` : '';
            return { IsError: false, Message: `Dispatched batch ${this.number} to ${target}: Posted${ref}.` };
        }
        return {
            IsError: true,
            Message: res.Success
                ? `Batch ${this.number} did not post; it is ${res.Status ?? 'unknown'}.`
                : (res.ErrorMessage ?? `Batch ${this.number} was not sent to the ERP. Try again.`),
        };
    }

    private async reject(reason: string): Promise<BatchFormActionOutcome> {
        const res = await this.client.RecordDecision(this.Batch.ID, 'Rejected', reason);
        return res.Success
            ? { IsError: false, Message: `Rejected batch ${this.number}. It is cancelled, and its journal entries return to the next build.` }
            : { IsError: true, Message: res.ErrorMessage ?? `Your rejection of batch ${this.number} was not recorded. Try again.` };
    }

    private async archive(reason: string): Promise<BatchFormActionOutcome> {
        const res = await this.client.ArchiveBatch(this.Batch.ID, reason);
        return res.Success
            ? { IsError: false, Message: `Archived batch ${this.number}. Nothing was sent to the ERP; its journal entries stay locked to it.` }
            : { IsError: true, Message: res.ErrorMessage ?? `Batch ${this.number} was not archived. Try again.` };
    }

    /** Cancel; null when the server asks for the ERP check and the dialog must stay open. */
    private async cancel(reason: string): Promise<BatchFormActionOutcome | null> {
        const dialog = this.ActionDialog;
        const res = await this.client.CancelBatch(this.Batch.ID, reason, dialog.ConfirmsNotPostedInERP);
        if (res.Success && res.ConfirmationRequired) {
            dialog.AskForERPCheck(res.ConfirmationRequired, res.ConfirmationKind ?? null);
            return null;
        }
        return res.Success
            ? { IsError: false, Message: `Cancelled batch ${this.number}. Its journal entries return to the next build.` }
            : { IsError: true, Message: res.ErrorMessage ?? `Batch ${this.number} was not cancelled. Try again.` };
    }
}
