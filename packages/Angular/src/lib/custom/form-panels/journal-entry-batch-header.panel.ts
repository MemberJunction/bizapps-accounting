import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { RegisterClassEx } from '@memberjunction/global';
import { Metadata } from '@memberjunction/core';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { NavigationService } from '@memberjunction/ng-shared';
import type { MJAlertVariant } from '@memberjunction/ng-ui-components';
export type PrimitiveTone = 'neutral' | 'info' | 'success' | 'warning' | 'error';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { formatJournalDate } from './journal-entry-panel.helpers';
import type { BatchFormActionOutcome } from './journal-entry-batch-actions.component';
import {
    BATCH_DAY_FORMAT,
    BuildBatchTimeline,
    FormatBatchCount,
    FormatBatchMoney,
    FormatBatchTimestamp,
    TargetSystemLabel,
    type BatchTimelineEvent,
} from './journal-entry-batch-form.model';

/** The Accounting app's nav item where a batch is approved, sent, cancelled and archived. */
const ACCOUNTING_APP = 'Accounting';
const BATCHES_NAV_ITEM = 'Batches';

/** What an alert above the facts says. */
interface BatchHeaderAlert {
    Key: string;
    Variant: MJAlertVariant;
    Title: string;
    Message: string;
}

/**
 * Journal Entry Batch header strip: what the batch is, where it stands and the dates that matter.
 *
 * Every value is a field on the batch record. A date the batch does not carry shows as a dash, and
 * the status line is the latest entry of the same timeline the Journal entry section lists, so the
 * two cannot disagree. The batch's actions (approve, reject, dispatch, retry, archive, cancel) sit
 * beside the number, shown by the Batches screen's rules.
 *
 * Registered in `before-fields` as a `bare` strip that replaces no section, which is how a form
 * shows a header above every group. (The earlier registration named a `header` slot; no form has
 * one, so the strip was never mounted.)
 */
@RegisterClassEx(BaseFormPanel, {
    key: 'form-panel:JournalEntryBatches:header',
    metadata: {
        entity: 'MJ_BizApps_Accounting: Journal Entry Batches',
        slot: 'before-fields',
        sortKey: 300,
        contributionKey: 'header',
        presentation: 'bare',
    },
})
@Component({
    standalone: false,
    selector: 'mja-journal-entry-batch-header-panel',
    styleUrls: ['./journal-entry-batch-form.css'],
    template: `
        @if (Record.IsSaved) {
            <div class="mja-bf-surface">
                <section class="mja-bf-head" aria-label="Journal entry batch summary">
                    <div class="mja-bf-head__top">
                        <h2 class="mja-bf-head__number">{{ Record.JournalEntryBatchNumber }}</h2>
                        <span [class]="'mja-bf-badge mja-bf-badge--' + StatusTone">{{ Record.Status }}</span>
                        <span class="mja-bf-head__company">{{ Record.Company }}</span>
                        <span class="mja-bf-head__spacer"></span>
                        @if (!EditMode) {
                            <mja-journal-entry-batch-actions [Batch]="Record" (Done)="OnActionDone($event)" />
                        }
                        @if (CanOpenBatches) {
                            <button type="button" class="mja-bf-btn" (click)="OpenBatches()"
                                title="Open the Batches screen, where batches are approved, sent, cancelled and archived">
                                <i class="fa-solid fa-layer-group" aria-hidden="true"></i> All Batches
                            </button>
                        }
                    </div>

                    @if (ActionOutcome; as outcome) {
                        <mj-alert [Variant]="outcome.IsError ? 'error' : 'success'" [Message]="outcome.Message" Dismissible (Dismissed)="DismissActionOutcome()"></mj-alert>
                    }
                    @for (alert of Alerts; track alert.Key) {
                        <mj-alert [Variant]="alert.Variant" [Title]="alert.Title" [Message]="alert.Message"></mj-alert>
                    }

                    <div class="mja-bf-facts">
                        <div class="mja-bf-metric"><span class="mja-bf-metric__label">Posting date</span><span class="mja-bf-metric__value">{{ PostingDateLabel }}</span></div>
                        <div class="mja-bf-metric"><span class="mja-bf-metric__label">Posted on</span><span class="mja-bf-metric__value">{{ PostedOnLabel }}</span></div>
                        <div class="mja-bf-metric"><span class="mja-bf-metric__label">Amount</span><span class="mja-bf-metric__value">{{ AmountLabel }}</span></div>
                        <div class="mja-bf-metric"><span class="mja-bf-metric__label">Entries</span><span class="mja-bf-metric__value">{{ EntriesLabel }}</span></div>
                        <div class="mja-bf-metric"><span class="mja-bf-metric__label">Target system</span><span class="mja-bf-metric__value">{{ TargetLabel }}</span></div>
                        <div class="mja-bf-metric"><span class="mja-bf-metric__label">ERP reference</span><span class="mja-bf-metric__value">{{ Record.ExternalJournalEntryBatchRef || '—' }}</span></div>
                    </div>

                    @if (StatusNote; as note) {
                        <p class="mja-bf-head__note">
                            <strong>{{ note.Label }}</strong>{{ StatusNoteTail(note) }}
                        </p>
                    }
                </section>
            </div>
        }
    `,
})
export class JournalEntryBatchHeaderPanel extends BaseFormPanel<mjBizAppsAccountingJournalEntryBatchEntity> {
    /** Optional: a panel can be mounted outside Explorer (tests, harnesses), where there is no shell. */
    private navService = inject(NavigationService, { optional: true });

    /** The Accounting app, when this user has it. The Batches screen is one of its nav items. */
    private get accountingAppID(): string | null {
        return new Metadata().Applications.find((app) => app.Name === ACCOUNTING_APP)?.ID ?? null;
    }

    private cdr = inject(ChangeDetectorRef);

    /** What the last action pressed here answered. Shown until dismissed or the next action. */
    public ActionOutcome: BatchFormActionOutcome | null = null;

    /**
     * An action finished. Every answer reads the batch again: a call that reported an error can land
     * after the batch has already moved. The refresh tells the other panels, so the journal follows.
     */
    public async OnActionDone(outcome: BatchFormActionOutcome): Promise<void> {
        this.ActionOutcome = outcome;
        this.cdr.markForCheck();
        await this.FormComponent?.RefreshRecord({ ShowSuccessNotification: false });
        this.cdr.markForCheck();
    }

    public DismissActionOutcome(): void {
        this.ActionOutcome = null;
        this.cdr.markForCheck();
    }

    public get CanOpenBatches(): boolean {
        return !!this.navService && !!this.accountingAppID;
    }

    /**
     * Switches to the Accounting app's Batches screen. The app is named, not taken from the active
     * app: a batch opened from Home or a link is not in Accounting, and has no Batches nav item.
     */
    public async OpenBatches(): Promise<void> {
        const appID = this.accountingAppID;
        if (appID) await this.navService?.SwitchToApp(appID, BATCHES_NAV_ITEM);
    }

    public get EntriesLabel(): string {
        return FormatBatchCount(this.Record.TotalEntries);
    }

    public get StatusTone(): PrimitiveTone {
        switch (this.Record.Status) {
            case 'Posted':
                return 'success';
            case 'Failed':
                return 'error';
            case 'Pending':
                return 'warning';
            case 'Approved':
            case 'Sent':
                return 'info';
            default:
                return 'neutral';
        }
    }

    /** When the status note happened, who did it and the reason they gave, to follow its label. */
    public StatusNoteTail(note: BatchTimelineEvent): string {
        const reason = note.Tone === 'stopped' && note.Detail ? `: ${note.Detail}` : '';
        return (note.At ? ` ${FormatBatchTimestamp(note.At)}` : '') + (note.By ? ` by ${note.By}` : '') + reason;
    }

    /** The latest thing that happened to the batch, or the step it is waiting for. A failure is an alert instead. */
    public get StatusNote(): BatchTimelineEvent | null {
        const timeline = BuildBatchTimeline(this.Record).filter((event) => event.Tone !== 'error' && event.Key !== 'sealMismatch');
        return timeline.length ? timeline[timeline.length - 1] : null;
    }

    public get Alerts(): BatchHeaderAlert[] {
        const batch = this.Record;
        const alerts: BatchHeaderAlert[] = [];
        if (batch.Status === 'Failed') {
            alerts.push({ Key: 'failed', Variant: 'error', Title: 'This batch failed', Message: batch.ErrorMessage || 'No message was recorded.' });
        }
        if (batch.SealMismatchDetectedAt) {
            alerts.push({
                Key: 'sealMismatch', Variant: 'warning', Title: 'Dimension tags changed after approval',
                Message: 'A retry found this batch already posted in the ERP and recorded it Posted without sending it again. Its summary lines no longer match what was approved and sent. Review them against the ERP.',
            });
        }
        return alerts;
    }

    /** `PostingDate` is a `DATE` column, so it is read as a calendar day, never through local parts. */
    public get PostingDateLabel(): string {
        return formatJournalDate(this.Record.PostingDate, BATCH_DAY_FORMAT);
    }

    /** `PostedAt` is a true timestamp: when the ERP accepted the batch, in the viewer's time. */
    public get PostedOnLabel(): string {
        return this.Record.PostedAt ? FormatBatchTimestamp(this.Record.PostedAt) : 'Not posted';
    }

    public get AmountLabel(): string {
        return FormatBatchMoney(this.Record.TotalDebits);
    }

    public get TargetLabel(): string {
        if (!this.Record.TargetSystem) return '—';
        const label = TargetSystemLabel(this.Record.TargetSystem);
        return label === 'the ERP' ? 'Other' : label;
    }
}
