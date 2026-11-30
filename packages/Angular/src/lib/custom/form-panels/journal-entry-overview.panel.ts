import { ChangeDetectorRef, Component, DestroyRef, inject, OnInit, PendingTasks, signal } from '@angular/core';
import { CompositeKey, Metadata } from '@memberjunction/core';
import { RegisterClassEx } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { NavigationService } from '@memberjunction/ng-shared';
import type { mjBizAppsAccountingJournalEntryEntity } from '@mj-biz-apps/accounting-entities';
import { UserCanOperateJournalEntryBatches } from '@mj-biz-apps/accounting-engine-base';
import { awaitsApproval, isBalanced } from '../shared/je-rules';
import {
    ensureJournalEntryLines,
    formatJournalTimestamp,
    JOURNAL_ENTRY_BATCH_ENTITY,
    JOURNAL_ENTRY_ENTITY,
    journalLineTotals,
    journalStatusBadgeProps,
    type StatusBadgeAppearance,
} from './journal-entry-panel.helpers';

interface TimelineStep {
    Key: mjBizAppsAccountingJournalEntryEntity['Status'];
    Label: string;
    Icon: string;
    Done: boolean;
    Current: boolean;
}

/** The Accounting app's nav item that hosts the build flow — see `metadata/applications/`. */
const BATCHES_NAV_ITEM = 'Batches';

const STATUS_ORDER: Record<mjBizAppsAccountingJournalEntryEntity['Status'], number> = {
    Pending: 0,
    Batched: 1,
    GLPosted: 2,
};

/**
 * Journal Entry Overview — lifecycle, posting, source, and reversal facts.
 * Replaces the generated Lifecycle and Posting field dump.
 */
@RegisterClassEx(BaseFormPanel, {
    key: 'form-panel:JournalEntries:overview',
    metadata: {
        entity: JOURNAL_ENTRY_ENTITY,
        slot: 'before-fields',
        sortKey: 90,
        contributionKey: 'overview',
        inclusion: 'Primary',
        replacesSectionKey: 'lifecycleAndPosting',
    },
})
@Component({
    standalone: false,
    selector: 'mja-journal-entry-overview-panel',
    templateUrl: './journal-entry-overview.panel.html',
    styleUrls: ['./journal-entry-form-panels.css'],
})
export class JournalEntryOverviewPanel extends BaseFormPanel<mjBizAppsAccountingJournalEntryEntity> implements OnInit {
    /** Optional: a panel can be mounted outside Explorer (tests, harnesses), where there is no shell. */
    private navService = inject(NavigationService, { optional: true });
    private cdr = inject(ChangeDetectorRef, { optional: true });
    private destroyRef = inject(DestroyRef, { optional: true });
    private pendingTasks = inject(PendingTasks, { optional: true });
    private destroyed = false;
    private loadSeq = 0;
    private readonly linesReady = signal(false);

    /** True once `ensureJournalEntryLines` has resolved for the active record. */
    public get LinesReady(): boolean {
        return this.linesReady();
    }

    constructor() {
        super();
        this.destroyRef?.onDestroy(() => {
            this.destroyed = true;
        });
    }

    public async ngOnInit(): Promise<void> {
        await this.loadLines();
    }

    public override OnRecordRefreshed(_record: mjBizAppsAccountingJournalEntryEntity): void {
        void this.loadLines(true);
    }

    public get Timeline(): TimelineStep[] {
        const status = this.Record?.Status ?? 'Pending';
        const reached = STATUS_ORDER[status] ?? 0;
        return [
            { Key: 'Pending', Label: 'Pending', Icon: 'fa-solid fa-pen', Done: reached >= 0, Current: status === 'Pending' },
            { Key: 'Batched', Label: 'Batched', Icon: 'fa-solid fa-layer-group', Done: reached >= 1, Current: status === 'Batched' },
            { Key: 'GLPosted', Label: 'GL Posted', Icon: 'fa-solid fa-circle-check', Done: reached >= 2, Current: status === 'GLPosted' },
        ];
    }

    public get StatusLabel(): string {
        return this.Record?.Status || 'Pending';
    }

    public get StatusBadge(): StatusBadgeAppearance {
        return journalStatusBadgeProps(this.Record?.Status);
    }

    public get Balanced(): boolean {
        if (!this.LinesReady) {
            return false;
        }
        const totals = journalLineTotals(this.Record?.Lines?.Items ?? []);
        return isBalanced(totals.Debits, totals.Credits);
    }

    public get AwaitsReview(): boolean {
        return this.Record ? awaitsApproval(this.Record) : false;
    }

    public get PostedAtLabel(): string {
        // GLPostedAt is a DATETIMEOFFSET (a true timestamp), not a DATE column, so it stays on
        // local-parts formatting — see `formatJournalTimestamp`'s doc comment.
        return formatJournalTimestamp(this.Record?.GLPostedAt);
    }

    public OpenBatch(): void {
        if (!this.Record?.JournalEntryBatchID) {
            return;
        }
        this.FormComponent?.OnFormNavigate({
            Kind: 'record',
            EntityName: JOURNAL_ENTRY_BATCH_ENTITY,
            PrimaryKey: CompositeKey.FromID(this.Record.JournalEntryBatchID),
        });
    }

    /**
     * Whether the signed-in user holds the batch-operator Authorization (the Finance role) that a
     * build requires on the server (#448). Without it the Posting card offers no "Build a batch…" link.
     */
    public get MayBuild(): boolean {
        return UserCanOperateJournalEntryBatches(Metadata.Provider?.CurrentUser, Metadata.Provider?.Authorizations);
    }

    /**
     * Take the operator to where batches are actually built (golive #193).
     *
     * The unbatched state used to be a dead sentence — "Assigned when the next batch is built" —
     * with nothing on this form, on either grid, or in the record's menu saying where that happens.
     * 'Batches' is the app nav item; the label is resolved at runtime against the Application row,
     * so this follows a nav rename without a code change (and no-ops if the item is absent).
     */
    public async OpenBatchBuilder(): Promise<void> {
        if (!this.navService || !this.MayBuild) return;
        await this.navService.OpenNavItemByName(BATCHES_NAV_ITEM);
    }

    public OpenSource(): void {
        if (!this.Record.LinkedEntity || !this.Record.LinkedRecordID) {
            return;
        }
        this.FormComponent.OnFormNavigate({
            Kind: 'record',
            EntityName: this.Record.LinkedEntity,
            PrimaryKey: CompositeKey.FromID(this.Record.LinkedRecordID),
        });
    }

    public OpenReverses(): void {
        if (!this.Record.ReversesJournalEntryID) {
            return;
        }
        this.FormComponent.OnFormNavigate({
            Kind: 'record',
            EntityName: JOURNAL_ENTRY_ENTITY,
            PrimaryKey: CompositeKey.FromID(this.Record.ReversesJournalEntryID),
        });
    }

    public OpenReversedBy(): void {
        if (!this.Record.ReversedByJournalEntryID) {
            return;
        }
        this.FormComponent.OnFormNavigate({
            Kind: 'record',
            EntityName: JOURNAL_ENTRY_ENTITY,
            PrimaryKey: CompositeKey.FromID(this.Record.ReversedByJournalEntryID),
        });
    }

    private async loadLines(force = false): Promise<void> {
        const seq = ++this.loadSeq;
        if (!this.Record) {
            this.linesReady.set(true);
            return;
        }
        if (this.linesReady()) {
            this.linesReady.set(false);
            this.cdr?.markForCheck();
        }
        const removePendingTask = this.pendingTasks?.add();
        try {
            await ensureJournalEntryLines(this.Record, force);
            if (seq === this.loadSeq) {
                this.linesReady.set(true);
            }
        } catch {
            if (seq === this.loadSeq) {
                this.linesReady.set(false);
            }
        } finally {
            removePendingTask?.();
            if (seq === this.loadSeq && !this.destroyed) {
                this.cdr?.markForCheck();
                this.FormComponent?.cdr?.detectChanges();
            }
        }
    }
}
