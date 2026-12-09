import { ChangeDetectorRef, Component, EventEmitter, Input, OnDestroy, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CompositeKey, LogError, Metadata, RunView, type IMetadataProvider, type RunViewParams } from '@memberjunction/core';
import { MJFormPresenterService } from '@memberjunction/ng-base-forms';
import { NavigationService } from '@memberjunction/ng-shared';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJAlertComponent } from '@memberjunction/ng-ui-components';
import { openBizDetail } from '../shared/biz-detail-form';
import { LoadJournalEntrySources, SourceLabel, type JournalEntrySource } from '../shared/je-source';
import { formatJournalDate, formatJournalMoney, JOURNAL_ENTRY_ENTITY, JOURNAL_ENTRY_LINE_ENTITY } from './journal-entry-panel.helpers';
import { DownloadCsvFile, LoadLineDimensionTags, ReadEveryRow } from './journal-entry-batch-form.data';
import {
    AggregateText,
    AllUuids,
    AriaSort,
    BATCH_DAY_FORMAT,
    BATCH_FORM_ENTRY_CHUNK,
    BatchExportFileName,
    BuildDimensionColumns,
    BuildJournalLineRows,
    DimensionSortKey,
    EntriesNettedIntoLine,
    EntryOrderBy,
    EntrySearchFilter,
    EntryTotalsOf,
    FormatBatchMoney,
    GroupLineRowsByEntry,
    IdInFilters,
    LineNet,
    NextSort,
    SortEntries,
    SortJournalLines,
    ToCsv,
    type BatchEntryRow,
    type DimensionColumn,
    type EntrySortKey,
    type JournalLineRow,
    type JournalLineSortKey,
    type JournalLineSource,
    type JournalReferenceLookup,
    type SummaryLineFocus,
    SortIconClass,
    UnlabelledSourceText,
    type TableSort,
} from './journal-entry-batch-form.model';

/** Totals over every entry listed, not just the page shown. */
interface EntryTotals {
    Amount: number | null;
    FirstDate: string | null;
    LastDate: string | null;
}

interface EntryColumn {
    Key: EntrySortKey;
    Label: string;
    Numeric?: boolean;
}

const ENTRY_FIELDS = ['ID', 'EntryNumber', 'EntryType', 'EffectiveDate', 'Description', 'TotalDebitAmount', 'LinkedEntity', 'LinkedRecordID'];
const LINE_FIELDS = ['ID', 'JournalEntryID', 'LineNumber', 'GLAccountID', 'GLAccount', 'DebitAmount', 'CreditAmount', 'Description'];
const PAGE_SIZE = 25;
const DEFAULT_SORT: TableSort<EntrySortKey> = { Key: 'entry', Direction: 'asc' };
const ENTRY_COLUMNS: readonly EntryColumn[] = [
    { Key: 'entry', Label: 'Entry' },
    { Key: 'date', Label: 'Effective date' },
    { Key: 'amount', Label: 'Amount', Numeric: true },
    { Key: 'type', Label: 'Type' },
    { Key: 'source', Label: 'Source' },
    { Key: 'description', Label: 'Memo' },
];

/** Used when the parent has no reference lookup (its own read failed): names come from the views. */
const NO_LOOKUP: JournalReferenceLookup = { Account: () => undefined, Dimension: () => undefined, DimensionValue: () => undefined };

/**
 * The journal entries a batch was built from: a paged, searchable, sortable list with each entry's
 * source record and amount. A row opens to show the entry's own lines, with their dimension values.
 * The whole list, not only the page on screen, exports to a CSV file.
 *
 * `Focus` narrows the list to the entries netted into one summary line. That is worked out in two
 * steps by ID list (the members' lines on the line's account, then those lines' tags), never with
 * a subquery in the filter. The narrowed entries are then held in full, so sorting and paging them
 * need no further read.
 */
@Component({
    standalone: true,
    selector: 'mja-journal-entry-batch-entries',
    imports: [CommonModule, FormsModule, SharedGenericModule, MJAlertComponent],
    styleUrls: ['./journal-entry-batch-form.css'],
    template: `
        <div class="mja-bf-h">
            <h3>Source entries</h3>
            <span class="mja-bf-h__meta">{{ CountLabel }}</span>
            @if (DateSpanLabel) {
                <span class="mja-bf-h__meta">Effective {{ DateSpanLabel }}</span>
            }
            <span class="mja-bf-h__spacer"></span>
            <button type="button" class="mja-bf-btn" [disabled]="IsExporting || TotalCount === 0" (click)="Export()"
                title="Download all listed entries as a CSV file, one row per entry">
                <i class="fa-solid fa-download" aria-hidden="true"></i> {{ Exporting === 'entries' ? 'Exporting…' : 'Export entries' }}
            </button>
            <button type="button" class="mja-bf-btn" [disabled]="IsExporting || TotalCount === 0" (click)="ExportLines()"
                title="Download the lines of all listed entries as a CSV file, one row per line with its account and dimension values">
                <i class="fa-solid fa-download" aria-hidden="true"></i> {{ Exporting === 'lines' ? 'Exporting…' : 'Export lines' }}
            </button>
        </div>
        <p class="mja-bf-hint">The individual entries this batch netted into the summary entry. Click a summary line to list only its entries. Open a row to see its lines.</p>

        <div class="mja-bf-tools">
            @if (Focus; as focus) {
                <span class="mja-bf-chip">Netted into {{ focus.Label }}</span>
                <button type="button" class="mja-bf-btn" (click)="ClearFocus()">Show all entries</button>
            } @else {
                <input class="mja-bf-search" type="search" placeholder="Search entry number or memo"
                    aria-label="Search source entries" [ngModel]="SearchText" (ngModelChange)="OnSearch($event)" />
            }
        </div>

        @if (ExportError) {
            <mj-alert Variant="error" [Message]="ExportError"></mj-alert>
        }
        @if (LoadError) {
            <mj-alert Variant="error" [Message]="LoadError"></mj-alert>
        } @else if (IsLoading && Rows.length === 0) {
            <div class="mja-bf-pad"><mj-loading text="Loading entries…" size="small"></mj-loading></div>
        } @else if (Rows.length === 0) {
            <div class="mja-bf-empty">{{ EmptyText }}</div>
        } @else {
            <div class="mja-bf-scroll">
                <table class="mja-bf-table" aria-label="Source entries">
                    <thead>
                        <tr>
                            <th class="mja-bf-expand"><span class="mja-bf-sr">Lines</span></th>
                            @for (column of EntryColumns; track column.Key) {
                                <th [class.mja-bf-num]="column.Numeric" [attr.aria-sort]="SortState(column.Key)">
                                    <button type="button" class="mja-bf-sort" (click)="SortBy(column.Key)">
                                        {{ column.Label }} <i [class]="SortIcon(column.Key)" aria-hidden="true"></i>
                                    </button>
                                </th>
                            }
                        </tr>
                    </thead>
                    <tbody>
                        @for (row of Rows; track row.ID) {
                            <tr>
                                <td class="mja-bf-expand">
                                    <button type="button" class="mja-bf-toggle" (click)="ToggleLines(row)" [attr.aria-expanded]="IsExpanded(row)"
                                        [attr.aria-label]="(IsExpanded(row) ? 'Hide the lines of ' : 'Show the lines of ') + row.EntryNumber">
                                        <i [class]="IsExpanded(row) ? 'fa-solid fa-chevron-down' : 'fa-solid fa-chevron-right'" aria-hidden="true"></i>
                                    </button>
                                </td>
                                <td class="mja-bf-code">
                                    <button type="button" class="mja-bf-link" (click)="OpenEntry(row)" title="Open this journal entry">{{ row.EntryNumber }}</button>
                                </td>
                                <td>{{ FormatDay(row.EffectiveDate) }}</td>
                                <td class="mja-bf-num">{{ FormatAmount(row.TotalDebitAmount) }}</td>
                                <td>{{ row.EntryType || '—' }}</td>
                                <td>
                                    @if (SourceOf(row.ID); as source) {
                                        <button type="button" class="mja-bf-link" (click)="OpenSource(source)"
                                            [title]="'Open the ' + source.EntityLabel + ' record that created this entry'">{{ SourceText(source) }}</button>
                                    } @else if (row.LinkedRecordID && !SourcesLoaded) {
                                        <span class="mja-bf-none" aria-hidden="true">…</span><span class="mja-bf-sr">Loading the source record</span>
                                    } @else {
                                        <span class="mja-bf-none" [title]="row.LinkedRecordID ? 'The source record could not be named' : 'Entered by hand, with no source record'">{{ PlainSourceText(row) }}</span>
                                    }
                                </td>
                                <td><span class="mja-bf-memo" [title]="row.Description || ''">{{ row.Description || '—' }}</span></td>
                            </tr>
                            @if (IsExpanded(row)) {
                                <tr class="mja-bf-detail">
                                    <td></td>
                                    <td [attr.colspan]="EntryColumns.length">
                                        @if (LinesError) {
                                            <div class="mja-bf-note mja-bf-note--error" role="alert">{{ LinesError }}</div>
                                        } @else if (!LinesLoaded) {
                                            <mj-loading text="Loading lines…" size="small"></mj-loading>
                                        } @else if (LinesOf(row).length === 0) {
                                            <div class="mja-bf-empty">This entry has no lines.</div>
                                        } @else {
                                            <table class="mja-bf-table mja-bf-table--inner" [attr.aria-label]="'Lines of ' + row.EntryNumber">
                                                <thead>
                                                    <tr>
                                                        <th [attr.aria-sort]="LineSortState('account')">
                                                            <button type="button" class="mja-bf-sort" (click)="SortLinesBy('account')">Account <i [class]="LineSortIcon('account')" aria-hidden="true"></i></button>
                                                        </th>
                                                        @for (column of DetailColumns; track column.DimensionID) {
                                                            <th [title]="column.Name" [attr.aria-sort]="LineSortState(DimensionKey(column))">
                                                                <button type="button" class="mja-bf-sort" (click)="SortLinesBy(DimensionKey(column))">{{ column.Code }} <i [class]="LineSortIcon(DimensionKey(column))" aria-hidden="true"></i></button>
                                                            </th>
                                                        }
                                                        <th class="mja-bf-num" [attr.aria-sort]="LineSortState('debit')">
                                                            <button type="button" class="mja-bf-sort" (click)="SortLinesBy('debit')">Debit <i [class]="LineSortIcon('debit')" aria-hidden="true"></i></button>
                                                        </th>
                                                        <th class="mja-bf-num" [attr.aria-sort]="LineSortState('credit')">
                                                            <button type="button" class="mja-bf-sort" (click)="SortLinesBy('credit')">Credit <i [class]="LineSortIcon('credit')" aria-hidden="true"></i></button>
                                                        </th>
                                                        <th class="mja-bf-num" [attr.aria-sort]="LineSortState('net')">
                                                            <button type="button" class="mja-bf-sort" (click)="SortLinesBy('net')">Net <i [class]="LineSortIcon('net')" aria-hidden="true"></i></button>
                                                        </th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    @for (line of LinesOf(row); track line.ID) {
                                                        <tr>
                                                            <td>
                                                                @if (line.AccountCode) { <span class="mja-bf-code">{{ line.AccountCode }}</span> }
                                                                {{ line.AccountName }}
                                                            </td>
                                                            @for (cell of line.Cells; track $index) {
                                                                <td class="mja-bf-code mja-bf-dim" [title]="cell?.Name || 'No value'">{{ cell?.Code || '' }}</td>
                                                            }
                                                            <td class="mja-bf-num">{{ FormatAmount(line.Debit) }}</td>
                                                            <td class="mja-bf-num">{{ FormatAmount(line.Credit) }}</td>
                                                            <td class="mja-bf-num">{{ FormatNet(line) }}</td>
                                                        </tr>
                                                    }
                                                </tbody>
                                            </table>
                                        }
                                    </td>
                                </tr>
                            }
                        }
                    </tbody>
                    @if (Totals?.Amount !== null && Totals?.Amount !== undefined) {
                        <tfoot>
                            <tr>
                                <td [attr.colspan]="3">Total of {{ TotalCount.toLocaleString('en-US') }} {{ TotalCount === 1 ? 'entry' : 'entries' }}</td>
                                <td class="mja-bf-num">{{ FormatMoney(Totals?.Amount) }}</td>
                                <td [attr.colspan]="3"></td>
                            </tr>
                        </tfoot>
                    }
                </table>
            </div>
            <div class="mja-bf-pager">
                <span>{{ RangeLabel }}</span>
                <span class="mja-bf-pager__buttons">
                    <button type="button" class="mja-bf-btn" [disabled]="Page === 0 || IsLoading" (click)="GoToPage(Page - 1)">Previous</button>
                    <button type="button" class="mja-bf-btn" [disabled]="!HasNextPage || IsLoading" (click)="GoToPage(Page + 1)">Next</button>
                </span>
            </div>
        }
    `,
})
export class JournalEntryBatchEntriesComponent implements OnDestroy {
    private cdr = inject(ChangeDetectorRef);
    private navService = inject(NavigationService, { optional: true });
    private forms = inject(MJFormPresenterService, { optional: true });

    /** The batch whose entries are listed. */
    @Input()
    set BatchID(value: string | null) {
        const previous = this._batchID;
        this._batchID = value;
        if (value !== previous) this.scheduleRestart();
    }
    get BatchID(): string | null {
        return this._batchID;
    }
    private _batchID: string | null = null;

    /** The batch's number, for the export's file name. */
    @Input() BatchNumber: string | null = null;

    /** The batch's summary entry, left out of the list: it is the batch's own entry, not a source. */
    @Input()
    set SummaryJournalEntryID(value: string | null) {
        const previous = this._summaryJournalEntryID;
        this._summaryJournalEntryID = value;
        // A cancelled or rejected batch loses its summary entry and its entries: read them again.
        if (value !== previous) this.scheduleRestart();
    }
    get SummaryJournalEntryID(): string | null { return this._summaryJournalEntryID; }
    private _summaryJournalEntryID: string | null = null;

    /** The summary line to narrow the list to, or null for every entry. */
    @Input()
    set Focus(value: SummaryLineFocus | null) {
        const previous = this._focus;
        this._focus = value;
        if (value?.LineID !== previous?.LineID) this.scheduleRestart();
    }
    get Focus(): SummaryLineFocus | null {
        return this._focus;
    }
    private _focus: SummaryLineFocus | null = null;

    /** The summary entry's dimension columns, so an entry's lines line up on the same dimensions. */
    @Input() Columns: readonly DimensionColumn[] = [];
    @Input() Lookup: JournalReferenceLookup | null = null;

    /** The reader asked for every entry again; the parent owns the picked line. */
    @Output() FocusCleared = new EventEmitter<void>();

    public readonly EntryColumns = ENTRY_COLUMNS;
    public Rows: BatchEntryRow[] = [];
    public TotalCount = 0;
    public Totals: EntryTotals | null = null;
    public Page = 0;
    public SearchText = '';
    /** The search the list on screen was read with. The export uses it too, so the file is what is listed. */
    private appliedSearch = '';
    public Sort: TableSort<EntrySortKey> = DEFAULT_SORT;
    public LineSort: TableSort<JournalLineSortKey> | null = null;
    public IsLoading = false;
    public LoadError: string | null = null;
    /** Which export is running, if one is. */
    public Exporting: 'entries' | 'lines' | null = null;
    public ExportError: string | null = null;
    public Sources = new Map<string, JournalEntrySource>();
    /** The dimension columns of the lines on this page: the summary's, or the page's own without one. */
    public DetailColumns: readonly DimensionColumn[] = [];
    public LinesLoaded = false;
    /** True once the page's source records have been looked up, whatever was found. */
    public SourcesLoaded = false;
    public LinesError: string | null = null;

    /** Per entry ID (lower case): that entry's lines. */
    private lines = new Map<string, JournalLineRow[]>();
    private expanded = new Set<string>();
    /** Every entry netted into the focused line. Null when no line is focused, or before they are read. */
    private focusRows: BatchEntryRow[] | null = null;
    private loadToken = 0;
    private searchTimer: ReturnType<typeof setTimeout> | null = null;
    private restartScheduled = false;

    private get provider(): IMetadataProvider {
        return Metadata.Provider;
    }

    public get IsExporting(): boolean {
        return this.Exporting !== null;
    }

    public get HasNextPage(): boolean {
        return (this.Page + 1) * PAGE_SIZE < this.TotalCount;
    }

    public get CountLabel(): string {
        if (this.IsLoading && this.Rows.length === 0) return '';
        return `${this.TotalCount.toLocaleString('en-US')} ${this.TotalCount === 1 ? 'entry' : 'entries'}`;
    }

    public get RangeLabel(): string {
        const first = this.Page * PAGE_SIZE + 1;
        const last = this.Page * PAGE_SIZE + this.Rows.length;
        return `${first.toLocaleString('en-US')}–${last.toLocaleString('en-US')} of ${this.TotalCount.toLocaleString('en-US')}`;
    }

    /** The first and last effective date among the entries listed, when the read returned them. */
    public get DateSpanLabel(): string {
        const first = this.Totals?.FirstDate;
        const last = this.Totals?.LastDate;
        if (!first || !last) return '';
        const from = formatJournalDate(first, BATCH_DAY_FORMAT);
        const to = formatJournalDate(last, BATCH_DAY_FORMAT);
        return from === to ? from : `${from} to ${to}`;
    }

    public get EmptyText(): string {
        if (this.Focus) return 'No source entry has a line on this account with these dimension values.';
        if (this.appliedSearch.trim()) return 'No entry matches this search.';
        return 'No journal entries are attached to this batch.';
    }

    /** The box changes at once; the list follows when the typing pauses. */
    public OnSearch(text: string): void {
        this.SearchText = text;
        if (this.searchTimer) clearTimeout(this.searchTimer);
        this.searchTimer = setTimeout(() => this.restart(), 300);
    }

    public ngOnDestroy(): void {
        if (this.searchTimer) clearTimeout(this.searchTimer);
    }

    public ClearFocus(): void {
        this.FocusCleared.emit();
    }

    public GoToPage(page: number): void {
        this.Page = Math.max(0, page);
        void this.loadPage();
    }

    /** Sorts the whole list, not the page: back to the first page in the new order. */
    public SortBy(key: EntrySortKey): void {
        this.Sort = NextSort(this.Sort, key);
        this.Page = 0;
        void this.loadPage();
    }

    public SortState(key: EntrySortKey): 'ascending' | 'descending' | 'none' {
        return AriaSort(this.Sort, key);
    }

    public SortIcon(key: EntrySortKey): string {
        return SortIconClass(AriaSort(this.Sort, key));
    }

    /** One sort for every open entry's lines, so two open entries read the same way. */
    public SortLinesBy(key: JournalLineSortKey): void {
        this.LineSort = NextSort(this.LineSort, key);
    }

    public LineSortState(key: JournalLineSortKey): 'ascending' | 'descending' | 'none' {
        return AriaSort(this.LineSort, key);
    }

    public LineSortIcon(key: JournalLineSortKey): string {
        return SortIconClass(AriaSort(this.LineSort, key));
    }

    public DimensionKey(column: DimensionColumn): JournalLineSortKey {
        return DimensionSortKey(column);
    }

    public ToggleLines(row: BatchEntryRow): void {
        const key = row.ID.toLowerCase();
        if (!this.expanded.delete(key)) this.expanded.add(key);
    }

    public IsExpanded(row: BatchEntryRow): boolean {
        return this.expanded.has(row.ID.toLowerCase());
    }

    public LinesOf(row: BatchEntryRow): JournalLineRow[] {
        return SortJournalLines(this.lines.get(row.ID.toLowerCase()) ?? [], this.LineSort, this.DetailColumns);
    }

    public SourceOf(entryId: string): JournalEntrySource | undefined {
        return this.Sources.get(entryId);
    }

    public SourceText(source: JournalEntrySource): string {
        return SourceLabel(source);
    }

    public FormatDay(value: Date | string | null): string {
        return formatJournalDate(value, BATCH_DAY_FORMAT);
    }

    public FormatAmount(amount: number | null): string {
        return formatJournalMoney(amount);
    }

    /** A line's debit less its credit; a credit shows as a negative number. */
    public FormatNet(line: JournalLineRow): string {
        return LineNet(line).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    public FormatMoney(amount: number | null | undefined): string {
        return FormatBatchMoney(amount);
    }

    public OpenEntry(row: BatchEntryRow): void {
        this.navService?.OpenEntityRecord(JOURNAL_ENTRY_ENTITY, CompositeKey.FromID(row.ID));
    }

    public OpenSource(source: JournalEntrySource): void {
        if (!this.forms) return;
        openBizDetail(this.forms, {
            entityName: source.EntityName,
            primaryKey: CompositeKey.FromID(source.RecordID),
            title: SourceLabel(source),
            mode: 'slide-in',
        });
    }

    /** Every entry listed, in the order on screen, as a CSV file: all pages, not the one shown. */
    public Export(): Promise<void> {
        return this.runExport('entries', this.Focus ? 'line-entries' : 'source-entries', (rows) => this.entriesCsv(rows));
    }

    /** The lines of every entry listed, one row per line with its account and dimension values. */
    public ExportLines(): Promise<void> {
        return this.runExport('lines', this.Focus ? 'line-entry-lines' : 'source-entry-lines', (rows) => this.entryLinesCsv(rows));
    }

    /** Reads every entry listed, builds the file from them and hands it to the browser. */
    private async runExport(
        kind: 'entries' | 'lines',
        fileLabel: string,
        build: (rows: readonly BatchEntryRow[]) => Promise<{ Csv: string; Error: string | null }>,
    ): Promise<void> {
        const base = this.memberFilter();
        if (!base || this.IsExporting) return;
        this.Exporting = kind;
        this.ExportError = null;
        this.cdr.markForCheck();
        try {
            const all = this.focusRows ? { Rows: SortEntries(this.focusRows, this.Sort), Error: null } : await this.loadEveryRow(base);
            const file = all.Error ? { Csv: '', Error: all.Error } : await build(all.Rows);
            if (file.Error) this.ExportError = file.Error;
            else DownloadCsvFile(BatchExportFileName(this.BatchNumber, fileLabel), file.Csv);
        } catch (e) {
            const message = e instanceof Error ? e.message : String(e);
            LogError(`JournalEntryBatchEntriesComponent export failed: ${message}`);
            this.ExportError = message;
        } finally {
            this.Exporting = null;
            this.cdr.markForCheck();
        }
    }

    /** What the Source column says for an entry, on screen and in a file: its source record's label when it is known. */
    private sourceText(row: BatchEntryRow, sources: Map<string, JournalEntrySource>): string {
        const source = sources.get(row.ID);
        return source ? SourceLabel(source) : UnlabelledSourceText(row);
    }

    /** The Source cell of an entry whose source record has no label to link. */
    public PlainSourceText(row: BatchEntryRow): string {
        return UnlabelledSourceText(row);
    }

    /** The grid's own columns, one row per entry. */
    private async entriesCsv(rows: readonly BatchEntryRow[]): Promise<{ Csv: string; Error: string | null }> {
        const sources = await LoadJournalEntrySources(this.provider, rows);
        const csv = ToCsv(
            ['Entry', 'Effective date', 'Amount', 'Type', 'Source', 'Memo'],
            rows.map((row) => [
                row.EntryNumber, formatJournalDate(row.EffectiveDate, BATCH_DAY_FORMAT), row.TotalDebitAmount,
                row.EntryType, this.sourceText(row, sources), row.Description,
            ]),
        );
        return { Csv: csv, Error: null };
    }

    /** One row per line: the entry it belongs to, then the columns an opened row shows. */
    private async entryLinesCsv(rows: readonly BatchEntryRow[]): Promise<{ Csv: string; Error: string | null }> {
        const [sources, loaded] = await Promise.all([LoadJournalEntrySources(this.provider, rows), this.loadRowLines(rows)]);
        if (loaded.Error) return { Csv: '', Error: loaded.Error };
        const headers = [
            'Entry', 'Effective date', 'Type', 'Source', 'Line', 'Account code', 'Account',
            ...loaded.Columns.map((c) => c.Code), 'Debit', 'Credit', 'Net', 'Line memo',
        ];
        const body = rows.flatMap((row) => (loaded.Lines.get(row.ID.toLowerCase()) ?? []).map((line) => [
            row.EntryNumber, formatJournalDate(row.EffectiveDate, BATCH_DAY_FORMAT), row.EntryType, this.sourceText(row, sources),
            line.LineNumber, line.AccountCode, line.AccountName, ...line.Cells.map((cell) => cell?.Code ?? ''),
            line.Debit, line.Credit, LineNet(line), line.Description,
        ]));
        return { Csv: ToCsv(headers, body), Error: null };
    }

    /** Every entry the list's search matches, in the order on screen. */
    private loadEveryRow(base: string): Promise<{ Rows: BatchEntryRow[]; Error: string | null }> {
        const read: RunViewParams = {
            EntityName: JOURNAL_ENTRY_ENTITY, ExtraFilter: base + EntrySearchFilter(this.appliedSearch),
            Fields: ENTRY_FIELDS, OrderBy: EntryOrderBy(this.Sort),
        };
        return ReadEveryRow<BatchEntryRow>(this.provider, [read], 'entries');
    }

    /**
     * Inputs arrive one at a time, so a restart waits for the rest of them: one read per change of
     * batch or focused line, made with every input in place.
     */
    private scheduleRestart(): void {
        if (this.restartScheduled) return;
        this.restartScheduled = true;
        void Promise.resolve().then(() => {
            this.restartScheduled = false;
            this.restart();
        });
    }

    /** A new batch, a new search or a new focused line: back to the first page with fresh totals. */
    private restart(): void {
        this.appliedSearch = this.SearchText;
        this.Page = 0;
        this.Rows = [];
        this.TotalCount = 0;
        this.Totals = null;
        this.focusRows = null;
        this.ExportError = null;
        void this.loadPage();
    }

    /** The filter every read of this batch's members starts from, or null when an ID is not a UUID. */
    private memberFilter(): string | null {
        const batchId = this._batchID;
        if (!batchId || !AllUuids([batchId])) return null;
        const summaryId = this.SummaryJournalEntryID;
        if (summaryId && !AllUuids([summaryId])) return null;
        return `JournalEntryBatchID='${batchId}'` + (summaryId ? ` AND ID<>'${summaryId}'` : '');
    }

    private async loadPage(): Promise<void> {
        const token = ++this.loadToken;
        const base = this.memberFilter();
        if (!base) {
            this.IsLoading = false;
            this.cdr.markForCheck();
            return;
        }
        this.IsLoading = true;
        this.LoadError = null;
        this.cdr.markForCheck();
        try {
            const error = this._focus ? await this.loadFocusedPage(base, token) : await this.loadSearchPage(base, token);
            if (token !== this.loadToken) return;
            this.LoadError = error;
            if (!error) await this.enrichRows(token);
        } catch (e) {
            if (token !== this.loadToken) return;
            const message = e instanceof Error ? e.message : String(e);
            LogError(`JournalEntryBatchEntriesComponent.loadPage failed: ${message}`);
            this.LoadError = message;
        } finally {
            if (token === this.loadToken) {
                this.IsLoading = false;
                this.cdr.markForCheck();
            }
        }
    }

    /** One page of every member the search matches, with the count and totals over all of them. */
    private async loadSearchPage(base: string, token: number): Promise<string | null> {
        const result = await RunView.FromMetadataProvider(this.provider).RunView<BatchEntryRow>({
            EntityName: JOURNAL_ENTRY_ENTITY,
            ExtraFilter: base + EntrySearchFilter(this.appliedSearch),
            Fields: ENTRY_FIELDS,
            OrderBy: EntryOrderBy(this.Sort),
            MaxRows: PAGE_SIZE,
            StartRow: this.Page * PAGE_SIZE,
            Aggregates: [
                { expression: 'COUNT(*)', alias: 'Entries' },
                { expression: 'SUM(TotalDebitAmount)', alias: 'Amount' },
                { expression: 'MIN(EffectiveDate)', alias: 'FirstDate' },
                { expression: 'MAX(EffectiveDate)', alias: 'LastDate' },
            ],
            ResultType: 'simple',
        }, this.provider.CurrentUser);
        if (token !== this.loadToken) return null;
        if (!result.Success) return result.ErrorMessage || 'The entries could not be loaded. Refresh the page to try again.';
        this.Rows = result.Results ?? [];
        const aggregate = (alias: string) => AggregateText(result.AggregateResults?.find((a) => a.alias === alias && !a.error)?.value);
        const counted = aggregate('Entries');
        const amount = aggregate('Amount');
        this.TotalCount = counted !== null && Number.isFinite(Number(counted)) ? Number(counted) : (result.TotalRowCount ?? this.Rows.length);
        this.Totals = {
            Amount: amount !== null && Number.isFinite(Number(amount)) ? Number(amount) : null,
            FirstDate: aggregate('FirstDate'),
            LastDate: aggregate('LastDate'),
        };
        return null;
    }

    /** One page of the entries netted into the focused line, which are read once and then held. */
    private async loadFocusedPage(base: string, token: number): Promise<string | null> {
        if (this.focusRows === null) {
            const resolved = await this.loadFocusRows(base);
            if (token !== this.loadToken) return null;
            if (resolved.Error) return resolved.Error;
            this.focusRows = resolved.Rows;
        }
        this.TotalCount = this.focusRows.length;
        this.Totals = EntryTotalsOf(this.focusRows);
        this.Rows = SortEntries(this.focusRows, this.Sort).slice(this.Page * PAGE_SIZE, (this.Page + 1) * PAGE_SIZE);
        return null;
    }

    /** The entries netted into the focused line: their IDs worked out first, then the rows read by ID list. */
    private async loadFocusRows(base: string): Promise<{ Rows: BatchEntryRow[]; Error: string | null }> {
        const resolved = await this.resolveFocusEntryIDs(base);
        if (resolved.Error || resolved.IDs.length === 0) return { Rows: [], Error: resolved.Error };
        const reads: RunViewParams[] = IdInFilters('ID', resolved.IDs).map((filter) => ({
            EntityName: JOURNAL_ENTRY_ENTITY, ExtraFilter: filter, Fields: ENTRY_FIELDS, OrderBy: 'EntryNumber ASC, ID ASC',
        }));
        return ReadEveryRow<BatchEntryRow>(this.provider, reads, 'entries');
    }

    /**
     * The IDs of the entries netted into the focused line: the batch's member IDs, then their lines
     * on the line's account, then those lines' tags; each step reads by ID list.
     */
    private async resolveFocusEntryIDs(base: string): Promise<{ IDs: string[]; Error: string | null }> {
        const focus = this._focus;
        if (!focus || !AllUuids([focus.GLAccountID, ...focus.DimensionValueIDs])) return { IDs: [], Error: null };
        const members = await this.loadMemberIDs(base);
        if (members.Error) return { IDs: [], Error: members.Error };
        const memberIDs = members.Rows.map((m) => m.ID);
        if (memberIDs.length === 0) return { IDs: [], Error: null };

        const lineReads: RunViewParams[] = IdInFilters('JournalEntryID', memberIDs, BATCH_FORM_ENTRY_CHUNK).map((filter) => ({
            EntityName: JOURNAL_ENTRY_LINE_ENTITY,
            ExtraFilter: `GLAccountID='${focus.GLAccountID}' AND ${filter}`,
            Fields: ['ID', 'JournalEntryID', 'GLAccountID'],
            OrderBy: 'ID ASC',
        }));
        const lines = await ReadEveryRow<JournalLineSource>(this.provider, lineReads, 'entry lines');
        if (lines.Error) return { IDs: [], Error: lines.Error };
        const tags = await LoadLineDimensionTags(this.provider, lines.Rows.map((l) => l.ID));
        if (tags.Error) return { IDs: [], Error: tags.Error };

        const netted = new Set(EntriesNettedIntoLine(lines.Rows, tags.Rows, focus).map((id) => id.toLowerCase()));
        return { IDs: memberIDs.filter((id) => netted.has(id.toLowerCase())), Error: null };
    }

    /** Every member's ID. */
    private loadMemberIDs(base: string): Promise<{ Rows: Array<{ ID: string }>; Error: string | null }> {
        const read: RunViewParams = { EntityName: JOURNAL_ENTRY_ENTITY, ExtraFilter: base, Fields: ['ID'], OrderBy: 'EntryNumber ASC, ID ASC' };
        return ReadEveryRow<{ ID: string }>(this.provider, [read], 'entries');
    }

    /**
     * Source record names and lines for the rows on screen. The rows show first and these fill in,
     * names before lines, so a failure here leaves the rows up and says so under an opened row.
     */
    private async enrichRows(token: number): Promise<void> {
        const rows = this.Rows;
        this.LinesLoaded = false;
        this.SourcesLoaded = false;
        this.LinesError = null;
        this.cdr.markForCheck();
        try {
            const sources = await LoadJournalEntrySources(this.provider, rows);
            if (token !== this.loadToken) return;
            this.Sources = sources;
            this.SourcesLoaded = true;
            this.cdr.markForCheck();
            const loaded = await this.loadRowLines(rows);
            if (token !== this.loadToken) return;
            this.lines = loaded.Lines;
            this.DetailColumns = loaded.Columns;
            this.LinesError = loaded.Error;
        } catch (e) {
            if (token !== this.loadToken) return;
            const message = e instanceof Error ? e.message : String(e);
            LogError(`JournalEntryBatchEntriesComponent.enrichRows failed: ${message}`);
            this.LinesError = message;
        }
        this.SourcesLoaded = true;
        this.LinesLoaded = true;
    }

    /** The lines of a set of entries, with their tags: two batched reads however many entries, none per row. */
    private async loadRowLines(
        rows: readonly BatchEntryRow[],
    ): Promise<{ Lines: Map<string, JournalLineRow[]>; Columns: readonly DimensionColumn[]; Error: string | null }> {
        const byEntry = new Map<string, JournalLineRow[]>();
        const ids = rows.map((r) => r.ID);
        if (ids.length === 0 || !AllUuids(ids)) return { Lines: byEntry, Columns: this.Columns, Error: null };
        const lineReads: RunViewParams[] = IdInFilters('JournalEntryID', ids, BATCH_FORM_ENTRY_CHUNK).map((filter) => ({
            EntityName: JOURNAL_ENTRY_LINE_ENTITY, ExtraFilter: filter, Fields: LINE_FIELDS, OrderBy: 'JournalEntryID ASC, LineNumber ASC, ID ASC',
        }));
        const lines = await ReadEveryRow<JournalLineSource>(this.provider, lineReads, 'entry lines');
        if (lines.Error) return { Lines: byEntry, Columns: this.Columns, Error: lines.Error };
        const tags = await LoadLineDimensionTags(this.provider, lines.Rows.map((l) => l.ID));
        if (tags.Error) return { Lines: byEntry, Columns: this.Columns, Error: tags.Error };

        const lookup = this.Lookup ?? NO_LOOKUP;
        const columns = this.Columns.length > 0 ? this.Columns : BuildDimensionColumns(tags.Rows, lookup);
        // Built once for every line, then grouped: a page has 25 entries, an export has all of them.
        const grouped = GroupLineRowsByEntry(lines.Rows, BuildJournalLineRows(lines.Rows, tags.Rows, columns, lookup));
        return { Lines: grouped, Columns: columns, Error: null };
    }
}
