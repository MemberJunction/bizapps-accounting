import { ChangeDetectorRef, Component, Input, OnChanges, SimpleChanges, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CompositeKey, LogError, Metadata, type IMetadataProvider } from '@memberjunction/core';
import { RegisterClassEx } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { NavigationService } from '@memberjunction/ng-shared';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import {
    MJBadgeComponent,
    MJCardBodyDirective,
    MJCardComponent,
    MJCardHeaderDirective,
    MJRowComponent,
    MJRowContentDirective,
    MJRowLeadingDirective,
    MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { isBalanced } from '../shared/je-rules';
import {
    formatJournalDate,
    formatJournalMoney,
    isValidAccountingUuid,
    journalLineTotals,
    JOURNAL_ENTRY_ENTITY,
    JOURNAL_ENTRY_LINE_ENTITY,
} from './journal-entry-panel.helpers';
import { DownloadCsvFile, LoadJournalReferenceLookup, LoadLineDimensionTags, ReadEveryRow } from './journal-entry-batch-form.data';
import { JournalEntryBatchEntriesComponent } from './journal-entry-batch-entries.component';
import {
    AriaSort,
    SortIconClass,
    BATCH_DAY_FORMAT,
    BatchExportFileName,
    BuildBatchTimeline,
    BuildDimensionColumns,
    BuildJournalLineRows,
    DimensionSortKey,
    FormatBatchTimestamp,
    JournalLinesCsv,
    NextSort,
    SortJournalLines,
    SummaryLineLabel,
    TargetSystemLabel,
    type BatchTimelineEvent,
    type DimensionColumn,
    type JournalLineRow,
    type JournalLineSortKey,
    type JournalLineSource,
    type JournalReferenceLookup,
    type SummaryLineFocus,
    type TableSort,
} from './journal-entry-batch-form.model';

/** The summary entry's own header, as read from the Journal Entries view. */
interface SummaryEntryHeader {
    ID: string;
    EntryNumber: string;
    Status: string;
    EffectiveDate: Date | string | null;
    GLReferenceID: string | null;
}

/**
 * The body of the Journal Entry Batch form, top to bottom: the journal entry the batch posts (its
 * summary entry's lines, with a column per dimension), the source entries behind it, and the
 * batch's timeline.
 *
 * Totals and the balance check are computed from the lines read, and compared with the totals the
 * batch stores; nothing on screen is a fixed label.
 */
@Component({
    standalone: true,
    selector: 'mja-journal-entry-batch-journal',
    imports: [
        CommonModule,
        SharedGenericModule,
        MJSurfaceComponent,
        MJCardComponent,
        MJCardHeaderDirective,
        MJCardBodyDirective,
        MJBadgeComponent,
        MJRowComponent,
        MJRowLeadingDirective,
        MJRowContentDirective,
        JournalEntryBatchEntriesComponent,
    ],
    styleUrls: ['./journal-entry-batch-form.css'],
    template: `
        <mj-surface class="mja-bf" Level="bare" [Frameless]="true" Padding="none">
                <mj-card class="mja-bf__journal" Level="base" Elevation="none" Padding="md" Gap="sm" AriaLabel="Journal entry">
                    <div mjCardHeader class="mja-bf-h">
                        <h3>Summary journal entry</h3>
                        @if (Summary; as summary) {
                            <button type="button" class="mja-bf-link" (click)="OpenSummaryEntry()" title="Open the summary journal entry">{{ summary.EntryNumber }}</button>
                            <span class="mja-bf-h__meta">Dated {{ FormatDay(summary.EffectiveDate) }}</span>
                            @if (summary.GLReferenceID) {
                                <span class="mja-bf-h__meta">GL reference {{ summary.GLReferenceID }}</span>
                            }
                        }
                        <span class="mja-bf-h__spacer"></span>
                        @if (LinesReady && Rows.length > 0) {
                            <mj-badge [Tone]="Balanced ? 'success' : 'warning'" Variant="subtle" Size="xs" Pill>
                                {{ Balanced ? 'Balanced' : 'Out of balance by ' + FormatAmount(Variance) }}
                            </mj-badge>
                            <button type="button" class="mja-bf-btn" (click)="Export()" title="Download these lines as a CSV file">
                                <i class="fa-solid fa-download" aria-hidden="true"></i> Export
                            </button>
                        }
                    </div>
                    <div mjCardBody>
                    <p class="mja-bf-hint">The one entry this batch posts. Each line is the net of the source entries below with that account and those dimension values.</p>

                    @if (IsLoading) {
                        <div class="mja-bf-pad"><mj-loading text="Loading journal entry…" size="small"></mj-loading></div>
                    } @else if (LoadError) {
                        <div class="mja-bf-note mja-bf-note--error" role="alert">{{ LoadError }}</div>
                    } @else if (!Record?.SummaryJournalEntryID) {
                        <div class="mja-bf-empty">{{ NoSummaryText }}</div>
                    } @else if (Rows.length === 0) {
                        <div class="mja-bf-empty">The summary entry has no lines.</div>
                    } @else {
                        @if (StoredTotalsDiffer) {
                            <div class="mja-bf-note mja-bf-note--warning" role="alert">{{ StoredTotalsText }}</div>
                        }
                        <div class="mja-bf-scroll">
                            <table class="mja-bf-table" aria-label="Journal entry lines">
                                <thead>
                                    <tr>
                                        <th [attr.aria-sort]="SortState('line')">
                                            <button type="button" class="mja-bf-sort" (click)="SortBy('line')"># <i [class]="SortIcon('line')" aria-hidden="true"></i></button>
                                        </th>
                                        <th [attr.aria-sort]="SortState('account')">
                                            <button type="button" class="mja-bf-sort" (click)="SortBy('account')">Account <i [class]="SortIcon('account')" aria-hidden="true"></i></button>
                                        </th>
                                        @for (column of Columns; track column.DimensionID) {
                                            <th [title]="column.Name" [attr.aria-sort]="SortState(DimensionKey(column))">
                                            <button type="button" class="mja-bf-sort" (click)="SortBy(DimensionKey(column))">{{ column.Code }} <i [class]="SortIcon(DimensionKey(column))" aria-hidden="true"></i></button>
                                        </th>
                                        }
                                        <th class="mja-bf-num" [attr.aria-sort]="SortState('debit')">
                                            <button type="button" class="mja-bf-sort" (click)="SortBy('debit')">Debit <i [class]="SortIcon('debit')" aria-hidden="true"></i></button>
                                        </th>
                                        <th class="mja-bf-num" [attr.aria-sort]="SortState('credit')">
                                            <button type="button" class="mja-bf-sort" (click)="SortBy('credit')">Credit <i [class]="SortIcon('credit')" aria-hidden="true"></i></button>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    @for (row of SortedRows; track row.ID) {
                                        <!-- The whole row picks the line; the account is the button a keyboard or screen reader uses. -->
                                        <tr class="mja-bf-row--pick" [class.mja-bf-row--picked]="Focus?.LineID === row.ID" (click)="ToggleFocus(row)">
                                            <td class="mja-bf-num">{{ row.LineNumber ?? '' }}</td>
                                            <td>
                                                <button type="button" class="mja-bf-pick mja-bf-acct__name" [attr.aria-pressed]="Focus?.LineID === row.ID"
                                                    title="List the source entries netted into this line" (click)="ToggleFocus(row); $event.stopPropagation()">
                                                    @if (row.AccountCode) { <span class="mja-bf-code">{{ row.AccountCode }}</span> }
                                                    {{ row.AccountName }}
                                                </button>
                                                @if (row.Description) {
                                                    <span class="mja-bf-acct__memo">{{ row.Description }}</span>
                                                }
                                            </td>
                                            @for (cell of row.Cells; track $index) {
                                                <td class="mja-bf-code mja-bf-dim" [title]="cell?.Name || 'No value'">{{ cell?.Code || '' }}</td>
                                            }
                                            <td class="mja-bf-num">{{ FormatAmount(row.Debit) }}</td>
                                            <td class="mja-bf-num">{{ FormatAmount(row.Credit) }}</td>
                                        </tr>
                                    }
                                </tbody>
                                <tfoot>
                                    <tr>
                                        <td [attr.colspan]="2 + Columns.length">Total</td>
                                        <td class="mja-bf-num">{{ FormatAmount(Totals.Debits) }}</td>
                                        <td class="mja-bf-num">{{ FormatAmount(Totals.Credits) }}</td>
                                    </tr>
                                </tfoot>
                            </table>
                        </div>
                    }
                    </div>
                </mj-card>

            @if (LinesReady) {
                <mj-card Level="base" Elevation="none" Padding="md" Gap="sm" AriaLabel="Source entries">
                    <mja-journal-entry-batch-entries
                        [SummaryJournalEntryID]="Record?.SummaryJournalEntryID ?? null"
                        [Columns]="Columns"
                        [Lookup]="Lookup"
                        [Focus]="Focus"
                        [BatchNumber]="Record?.JournalEntryBatchNumber ?? null"
                        [BatchID]="Record?.ID ?? null"
                        (FocusCleared)="Focus = null">
                    </mja-journal-entry-batch-entries>
                </mj-card>
            }

                <mj-card class="mja-bf__timeline" Level="base" Elevation="none" Padding="md" Gap="sm" AriaLabel="Timeline">
                    <div mjCardHeader class="mja-bf-h"><h3>Timeline</h3></div>
                    <div mjCardBody>
                    <div class="mja-bf-tl" role="list">
                        @for (event of Timeline; track event.Key) {
                            <mj-row [class]="'mja-bf-tl__item mja-bf-tl__item--' + event.Tone" Density="sm" role="listitem">
                                <span mjRowLeading class="mja-bf-tl__dot" aria-hidden="true"></span>
                                <span mjRowContent class="mja-bf-tl__text">
                                    <span class="mja-bf-tl__label">{{ event.Label }}</span>
                                    @if (event.At) {
                                        <span class="mja-bf-tl__when">{{ FormatTimestamp(event.At) }}{{ event.By ? ' by ' + event.By : '' }}</span>
                                    }
                                    @if (event.Detail) {
                                        <span class="mja-bf-tl__detail">{{ event.Detail }}</span>
                                    }
                                </span>
                            </mj-row>
                        }
                    </div>
                    <details class="mja-bf-tech">
                        <summary>Record details</summary>
                        <dl>
                            <dt>Approval task</dt><dd>{{ Record?.ApprovalTask || Record?.ApprovalTaskID || '—' }}</dd>
                            <dt>Approved content hash</dt><dd>{{ Record?.ApprovedContentHash || '—' }}</dd>
                            <dt>Send attempts</dt><dd>{{ Record?.SendAttemptCount ?? 0 }}</dd>
                        </dl>
                    </details>
                    </div>
                </mj-card>
        </mj-surface>
    `,
})
export class JournalEntryBatchJournalComponent implements OnChanges {
    @Input() public Record: mjBizAppsAccountingJournalEntryBatchEntity | null = null;

    private cdr = inject(ChangeDetectorRef);
    private navService = inject(NavigationService, { optional: true });

    public Summary: SummaryEntryHeader | null = null;
    public Rows: JournalLineRow[] = [];
    public Columns: DimensionColumn[] = [];
    public Lookup: JournalReferenceLookup | null = null;
    public Focus: SummaryLineFocus | null = null;
    /** Null leaves the lines in line order, the way the entry was written. */
    public Sort: TableSort<JournalLineSortKey> | null = null;
    public IsLoading = false;
    /** True once the journal read has finished, whatever it found: the entries list waits for it. */
    public LinesReady = false;
    public LoadError: string | null = null;

    private loadToken = 0;

    private get provider(): IMetadataProvider {
        return Metadata.Provider;
    }

    public ngOnChanges(changes: SimpleChanges): void {
        if (changes['Record']) void this.Load();
    }

    public get Timeline(): BatchTimelineEvent[] {
        return this.Record ? BuildBatchTimeline(this.Record) : [];
    }

    public get Totals(): { Debits: number; Credits: number } {
        return journalLineTotals(this.Rows.map((r) => ({ DebitAmount: r.Debit, CreditAmount: r.Credit })));
    }

    public get Balanced(): boolean {
        return isBalanced(this.Totals.Debits, this.Totals.Credits);
    }

    public get Variance(): number {
        return Math.abs(this.Totals.Debits - this.Totals.Credits);
    }

    /** The lines read do not add up to the totals stored on the batch. */
    public get StoredTotalsDiffer(): boolean {
        const batch = this.Record;
        if (!batch) return false;
        return !isBalanced(this.Totals.Debits, Number(batch.TotalDebits ?? 0)) || !isBalanced(this.Totals.Credits, Number(batch.TotalCredits ?? 0));
    }

    public get StoredTotalsText(): string {
        const batch = this.Record;
        return `These lines total ${this.FormatAmount(this.Totals.Debits)} in debits and ${this.FormatAmount(this.Totals.Credits)} in credits. `
            + `The batch records ${this.FormatAmount(batch?.TotalDebits)} and ${this.FormatAmount(batch?.TotalCredits)}.`;
    }

    /** A cancelled batch keeps no summary entry; any other batch without one is worth saying so plainly. */
    public get NoSummaryText(): string {
        return this.Record?.Status === 'Cancelled'
            ? 'This batch was cancelled, so it has no journal entry. Its source entries went back to Pending.'
            : `This batch has no summary journal entry to send to ${TargetSystemLabel(this.Record?.TargetSystem)}.`;
    }

    public get SortedRows(): JournalLineRow[] {
        return SortJournalLines(this.Rows, this.Sort, this.Columns);
    }

    public SortBy(key: JournalLineSortKey): void {
        this.Sort = NextSort(this.Sort, key);
    }

    public SortState(key: JournalLineSortKey): 'ascending' | 'descending' | 'none' {
        return AriaSort(this.Sort, key);
    }

    public SortIcon(key: JournalLineSortKey): string {
        return SortIconClass(AriaSort(this.Sort, key));
    }

    public DimensionKey(column: DimensionColumn): JournalLineSortKey {
        return DimensionSortKey(column);
    }

    /** The summary entry's lines, in the order on screen, as a CSV file. */
    public Export(): void {
        DownloadCsvFile(BatchExportFileName(this.Record?.JournalEntryBatchNumber, 'summary-entry'), JournalLinesCsv(this.SortedRows, this.Columns));
    }

    public FormatAmount(amount: number | null | undefined): string {
        return formatJournalMoney(amount);
    }

    public FormatDay(value: Date | string | null): string {
        return formatJournalDate(value, BATCH_DAY_FORMAT);
    }

    public FormatTimestamp(value: Date | null): string {
        return FormatBatchTimestamp(value);
    }

    /** Pick a line to list the entries netted into it; pick it again to list every entry. */
    public ToggleFocus(row: JournalLineRow): void {
        this.Focus = this.Focus?.LineID === row.ID
            ? null
            : { LineID: row.ID, GLAccountID: row.GLAccountID, DimensionValueIDs: row.DimensionValueIDs, Label: SummaryLineLabel(row) };
        this.cdr.markForCheck();
    }

    public OpenSummaryEntry(): void {
        if (!this.Summary) return;
        this.navService?.OpenEntityRecord(JOURNAL_ENTRY_ENTITY, CompositeKey.FromID(this.Summary.ID));
    }

    public async Load(): Promise<void> {
        const token = ++this.loadToken;
        this.resetJournal();
        const summaryId = this.Record?.SummaryJournalEntryID;
        if (!this.Record?.IsSaved || !isValidAccountingUuid(this.Record.ID)) return;
        if (!isValidAccountingUuid(summaryId)) {
            this.LinesReady = true;
            this.cdr.markForCheck();
            return;
        }
        this.IsLoading = true;
        this.cdr.markForCheck();
        try {
            const error = await this.loadJournal(summaryId, token);
            if (token !== this.loadToken) return;
            this.LoadError = error;
        } catch (e) {
            if (token !== this.loadToken) return;
            const message = e instanceof Error ? e.message : String(e);
            LogError(`JournalEntryBatchJournalComponent.Load failed: ${message}`);
            this.LoadError = message;
        } finally {
            if (token === this.loadToken) {
                this.IsLoading = false;
                this.LinesReady = true;
                this.cdr.markForCheck();
            }
        }
    }

    private resetJournal(): void {
        this.Summary = null;
        this.Rows = [];
        this.Columns = [];
        this.Focus = null;
        this.Sort = null;
        this.LinesReady = false;
        this.LoadError = null;
        this.IsLoading = false;
    }

    /** The summary entry and every one of its lines in one batched read, then the lines' tags by line ID. */
    private async loadJournal(summaryId: string, token: number): Promise<string | null> {
        const provider = this.provider;
        const lookup = await LoadJournalReferenceLookup(provider);
        const read = await ReadEveryRow<SummaryEntryHeader | JournalLineSource>(provider, [
            { EntityName: JOURNAL_ENTRY_ENTITY, ExtraFilter: `ID='${summaryId}'`, Fields: SUMMARY_FIELDS, OrderBy: 'ID ASC' },
            { EntityName: JOURNAL_ENTRY_LINE_ENTITY, ExtraFilter: `JournalEntryID='${summaryId}'`, Fields: SUMMARY_LINE_FIELDS, OrderBy: 'LineNumber ASC, ID ASC' },
        ], 'journal entry lines');
        if (read.Error) return read.Error;
        const lineRows = read.Rows.filter(isLine);
        const tags = await LoadLineDimensionTags(provider, lineRows.map((l) => l.ID));
        if (tags.Error) return tags.Error;
        if (token !== this.loadToken) return null;

        this.Lookup = lookup;
        this.Summary = read.Rows.find((row): row is SummaryEntryHeader => !isLine(row)) ?? null;
        this.Columns = BuildDimensionColumns(tags.Rows, lookup);
        this.Rows = BuildJournalLineRows(lineRows, tags.Rows, this.Columns, lookup);
        return null;
    }
}

const SUMMARY_FIELDS = ['ID', 'EntryNumber', 'Status', 'EffectiveDate', 'GLReferenceID'];
const SUMMARY_LINE_FIELDS = ['ID', 'JournalEntryID', 'LineNumber', 'GLAccountID', 'GLAccount', 'DebitAmount', 'CreditAmount', 'Description'];

/** Tells a line from the summary entry's own row: both come back from the one batched read. */
function isLine(row: SummaryEntryHeader | JournalLineSource): row is JournalLineSource {
    return 'GLAccountID' in row;
}

const GENERATED_ENTRIES_SECTION = 'mJBizAppsAccountingJournalEntries';

/**
 * Journal Entry Batch form: the summary journal entry, the timeline and the source entries.
 *
 * Drawn bare, straight on the form like the header strip: the three cards are the sections, so a
 * collapsible section around them only took width and added a second scroll.
 *
 * Stands in for the four generated field sections. Everything they listed is on the header strip,
 * in the journal table, on the timeline or under "Record details", and a batch is never edited by
 * hand: it is built, approved, sent, cancelled and archived by the batch operations. It also stands
 * in for the generated "Journal Entries" grid, which listed the same rows as "Source entries".
 */
@RegisterClassEx(BaseFormPanel, {
    key: 'form-panel:JournalEntryBatches:journal',
    metadata: {
        entity: 'MJ_BizApps_Accounting: Journal Entry Batches',
        slot: 'before-fields',
        sortKey: 100,
        contributionKey: 'journal',
        presentation: 'bare',
        inclusion: 'Primary',
        replacesSectionKeys: ['batchDetails', 'statusAndLifecycle', 'financialSummary', 'approvalAndDispatch', GENERATED_ENTRIES_SECTION],
    },
})
@Component({
    standalone: false,
    selector: 'mja-journal-entry-batch-journal-panel',
    template: `
        @if (Record.IsSaved) {
            <mja-journal-entry-batch-journal [Record]="Record"></mja-journal-entry-batch-journal>
        }
    `,
})
export class JournalEntryBatchJournalPanel extends BaseFormPanel<mjBizAppsAccountingJournalEntryBatchEntity> {
    @ViewChild(JournalEntryBatchJournalComponent) private journal?: JournalEntryBatchJournalComponent;

    /** The form reloaded the batch in place: the record object is the same, so the journal is read again by hand. */
    public override OnRecordRefreshed(_record: mjBizAppsAccountingJournalEntryBatchEntity): void {
        void this.journal?.Load();
    }
}
