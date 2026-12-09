import { ChangeDetectorRef, Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { CompositeKey, LogError, Metadata, type IMetadataProvider, type RunViewParams } from '@memberjunction/core';
import { MJFormPresenterService } from '@memberjunction/ng-base-forms';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { openBizDetail } from '../shared/biz-detail-form';
import { ALL_ENTRIES, IsEntryIncluded, type EntrySelection } from '../shared/entry-selection';
import { LoadJournalEntrySources, SourceLabel, SourceNumber, type JournalEntrySource, type JournalEntrySourceRow } from '../shared/je-source';
import type { PreviewEntryWire } from '../JournalEntryBatchDispatch/journal-entry-batch-dispatch.client';
import { formatJournalDate, formatJournalMoney, JOURNAL_ENTRY_ENTITY, JOURNAL_ENTRY_LINE_ENTITY } from '../form-panels/journal-entry-panel.helpers';
import { JournalEntryLinesTableComponent } from '../form-panels/journal-entry-lines-table.component';
import { DownloadCsvFile, LoadJournalReferenceLookup, LoadLineDimensionTags, ReadEveryRow } from '../form-panels/journal-entry-batch-form.data';
import {
    AllUuids,
    AriaSort,
    BATCH_DAY_FORMAT,
    BATCH_FORM_ENTRY_CHUNK,
    BuildDimensionColumns,
    BuildJournalLineRows,
    GroupLineRowsByEntry,
    IdInFilters,
    JournalLinesCsv,
    NextSort,
    SortIconClass,
    SortJournalLines,
    UnlabelledSourceText,
    type DimensionColumn,
    type DimensionTagSource,
    type JournalLineRow,
    type JournalLineSortKey,
    type JournalLineSource,
    type JournalReferenceLookup,
    type TableSort,
} from '../form-panels/journal-entry-batch-form.model';
import {
    BuildSummaryPreview,
    CandidateLinesCsv,
    CandidatesCsv,
    EntryTypeLabel,
    SortCandidates,
    type CandidateRow,
    type CandidateSortKey,
    type EntryTypeOption,
    type SummaryPreview,
} from './accounting-batches.model';

/** One opened entry's lines, or where reading them stands. */
interface EntryLines {
    Loaded: boolean;
    Lines: JournalLineRow[];
    Columns: readonly DimensionColumn[];
    Error: string | null;
}

/** The lines of every entry listed, read once per set of entries for the summary preview and the line export. */
interface ListedLines {
    Key: string;
    Lines: JournalLineSource[];
    Tags: DimensionTagSource[];
    Columns: DimensionColumn[];
    /** Per entry ID (lower case): its lines, in line order. */
    ByEntry: Map<string, JournalLineRow[]>;
    Lookup: JournalReferenceLookup;
}

/** The summary entry the selected entries would post, or where building it stands. */
interface SummaryState extends SummaryPreview {
    Loaded: boolean;
    Error: string | null;
}

interface CandidateColumn {
    Key: CandidateSortKey;
    Label: string;
    Numeric?: boolean;
}

const LINE_FIELDS = ['ID', 'JournalEntryID', 'LineNumber', 'GLAccountID', 'GLAccount', 'DebitAmount', 'CreditAmount', 'Description'];
const CANDIDATE_COLUMNS: readonly CandidateColumn[] = [
    { Key: 'entry', Label: 'Entry' },
    { Key: 'date', Label: 'Effective date' },
    { Key: 'type', Label: 'Type' },
    { Key: 'source', Label: 'Source' },
    { Key: 'description', Label: 'Description' },
    { Key: 'amount', Label: 'Amount', Numeric: true },
];
const NOT_LOADED: EntryLines = { Loaded: false, Lines: [], Columns: [], Error: null };
const NO_SUMMARY: SummaryState = { Loaded: false, Rows: [], Columns: [], Error: null };

/**
 * The pending entries a Build Batch preview found, for the operator to choose from: each with its
 * type, its source record and its amount. Every column sorts, a row opens to show the entry's own
 * lines with their dimension values, and the list exports to a CSV file, by entry or by line.
 * "Preview summary entry" swaps the list for the summary journal entry the selected entries would
 * post: one line per account and dimension values, netted by the function the build runs.
 *
 * The preview sends neither an entry's source nor its lines. The sources are read once per set of
 * entries, by ID list; an entry's lines are read when its row is first opened, and then held. The
 * summary and the line export read every listed entry's lines, once per set of entries.
 */
@Component({
    standalone: true,
    selector: 'mja-build-batch-candidates',
    imports: [SharedGenericModule, JournalEntryLinesTableComponent],
    styleUrls: ['../form-panels/journal-entry-batch-form.css'],
    template: `
        <div class="mja-bf-tools">
            @if (ShowSummary) {
                <span class="mja-bf-h__meta">{{ SummaryLabel }}</span>
                <span class="mja-bf-h__spacer"></span>
                <button type="button" class="mja-bf-btn" (click)="ToggleSummary()">
                    <i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Back to entries
                </button>
                <button type="button" class="mja-bf-btn" [disabled]="Summary.Rows.length === 0" (click)="ExportSummary()"
                    title="Download the summary entry as a CSV file, one row per line">
                    <i class="fa-solid fa-download" aria-hidden="true"></i> Export
                </button>
            } @else {
                <span class="mja-bf-h__meta">{{ CountLabel }}. Expand a row to view its lines.</span>
                <span class="mja-bf-h__spacer"></span>
                <button type="button" class="mja-bf-btn" (click)="ToggleSummary()"
                    title="Show the summary journal entry the selected entries would post">
                    <i class="fa-solid fa-eye" aria-hidden="true"></i> Preview summary entry
                </button>
                <button type="button" class="mja-bf-btn" (click)="Export()" title="Download the listed entries as a CSV file, one row per entry">
                    <i class="fa-solid fa-download" aria-hidden="true"></i> Export
                </button>
                <button type="button" class="mja-bf-btn" [disabled]="IsExportingLines" (click)="ExportLines()"
                    title="Download the lines of all listed entries as a CSV file, one row per line with its account and dimension values">
                    <i class="fa-solid fa-download" aria-hidden="true"></i> {{ IsExportingLines ? 'Exporting…' : 'Export lines' }}
                </button>
            }
        </div>
        @if (ExportError) {
            <div class="mja-bf-note mja-bf-note--error" role="alert">{{ ExportError }}</div>
        }
        @if (ShowSummary) {
            <div class="mja-bf-scroll mja-bf-scroll--tall" data-view="summary">
                @if (Summary.Error) {
                    <div class="mja-bf-note mja-bf-note--error" role="alert">{{ Summary.Error }}</div>
                } @else if (!Summary.Loaded) {
                    <mj-loading text="Building the summary entry…" size="small"></mj-loading>
                } @else if (Summary.Rows.length === 0) {
                    <div class="mja-bf-empty">{{ SummaryEmptyText }}</div>
                } @else {
                    <mja-journal-entry-lines-table [Lines]="Summary.Rows" [Columns]="Summary.Columns" Label="Summary journal entry"
                        [ShowTotals]="true" [Sort]="SummarySort" (SortChange)="SummarySort = $event" />
                }
            </div>
        } @else {
        <div class="mja-bf-scroll mja-bf-scroll--tall">
            <table class="mja-bf-table" aria-label="Pending entries">
                <thead>
                    <tr>
                        <th class="mja-bf-check">
                            <input type="checkbox" [checked]="AllIncluded" [disabled]="Disabled" (change)="ToggleAll.emit(!AllIncluded)" aria-label="Select every entry" />
                        </th>
                        <th class="mja-bf-expand"><span class="mja-bf-sr">Lines</span></th>
                        @for (column of Columns; track column.Key) {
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
                        <tr class="mja-bf-candidate" [class.mja-bf-row--off]="!IsIncluded(row.ID)">
                            <td class="mja-bf-check">
                                <input type="checkbox" [checked]="IsIncluded(row.ID)" [disabled]="Disabled" (change)="Toggle.emit(row.ID)"
                                    [attr.aria-label]="'Select ' + row.EntryNumber" />
                            </td>
                            <td class="mja-bf-expand">
                                <button type="button" class="mja-bf-toggle" (click)="ToggleLines(row)" [attr.aria-expanded]="IsExpanded(row.ID)"
                                    [attr.aria-label]="(IsExpanded(row.ID) ? 'Hide the lines of ' : 'Show the lines of ') + row.EntryNumber">
                                    <i [class]="IsExpanded(row.ID) ? 'fa-solid fa-chevron-down' : 'fa-solid fa-chevron-right'" aria-hidden="true"></i>
                                </button>
                            </td>
                            <td class="mja-bf-code">{{ row.EntryNumber }}</td>
                            <td>{{ FormatDay(row.EffectiveDate) }}</td>
                            <td>{{ row.TypeLabel }}</td>
                            <td>
                                @if (SourceOf(row.ID); as source) {
                                    <button type="button" class="mja-bf-link" (click)="OpenSource(source)"
                                        [title]="'Open the ' + source.EntityLabel + ' record that created this entry'">{{ row.SourceLabel }}</button>
                                } @else if (!SourcesLoaded) {
                                    <span class="mja-bf-none" aria-hidden="true">…</span><span class="mja-bf-sr">Loading the source record</span>
                                } @else {
                                    <span class="mja-bf-none">{{ row.SourceLabel }}</span>
                                }
                            </td>
                            <td><span class="mja-bf-memo" [title]="row.Description || ''">{{ row.Description || '—' }}</span></td>
                            <td class="mja-bf-num">{{ FormatAmount(row.Amount) }}</td>
                        </tr>
                        @if (IsExpanded(row.ID)) {
                            <tr class="mja-bf-detail">
                                <td></td>
                                <td></td>
                                <td [attr.colspan]="Columns.length">
                                    @if (LinesOf(row.ID); as detail) {
                                        @if (detail.Error) {
                                            <div class="mja-bf-note mja-bf-note--error" role="alert">{{ detail.Error }}</div>
                                        } @else if (!detail.Loaded) {
                                            <mj-loading text="Loading lines…" size="small"></mj-loading>
                                        } @else if (detail.Lines.length === 0) {
                                            <div class="mja-bf-empty">This entry has no lines.</div>
                                        } @else {
                                            <mja-journal-entry-lines-table [Lines]="detail.Lines" [Columns]="detail.Columns" [Label]="'Lines of ' + row.EntryNumber"
                                                [Sort]="LineSort" (SortChange)="LineSort = $event" />
                                        }
                                    }
                                </td>
                            </tr>
                        }
                    }
                </tbody>
            </table>
        </div>
        }
    `,
})
export class BuildBatchCandidatesComponent {
    private cdr = inject(ChangeDetectorRef);
    private forms = inject(MJFormPresenterService, { optional: true });

    /** The entries the preview found, in the order it sent them. */
    @Input()
    set Entries(value: readonly PreviewEntryWire[]) {
        const previous = this.entryKey;
        this._entries = value ?? [];
        this.entryKey = this._entries.map((e) => e.ID).join(',');
        this.rebuild();
        if (this.entryKey === previous) return;
        this.listed = null;
        void this.loadSources(this._entries);
        if (this.ShowSummary) void this.refreshSummary();
    }
    get Entries(): readonly PreviewEntryWire[] {
        return this._entries;
    }
    private _entries: readonly PreviewEntryWire[] = [];
    private entryKey = '';

    /** The entry types the dialog offers, for each row's type name. */
    @Input()
    set TypeOptions(value: readonly EntryTypeOption[]) {
        this._typeOptions = value ?? [];
        this.rebuild();
    }
    get TypeOptions(): readonly EntryTypeOption[] {
        return this._typeOptions;
    }
    private _typeOptions: readonly EntryTypeOption[] = [];

    /** Which entries are selected; the dialog owns it. An open summary follows it. */
    @Input()
    set Selection(value: EntrySelection) {
        this._selection = value;
        if (this.ShowSummary) void this.refreshSummary();
    }
    get Selection(): EntrySelection {
        return this._selection;
    }
    private _selection: EntrySelection = ALL_ENTRIES;

    /** True while a build is running: the selection cannot change under it. */
    @Input() Disabled = false;

    @Output() Toggle = new EventEmitter<string>();
    @Output() ToggleAll = new EventEmitter<boolean>();

    public readonly Columns = CANDIDATE_COLUMNS;
    public Rows: CandidateRow[] = [];
    public Sort: TableSort<CandidateSortKey> | null = null;
    public LineSort: TableSort<JournalLineSortKey> | null = null;
    /** True once the entries' source records have been looked up, whatever was found. */
    public SourcesLoaded = false;
    /** True while the summary entry stands in place of the list. */
    public ShowSummary = false;
    public Summary: SummaryState = NO_SUMMARY;
    public SummarySort: TableSort<JournalLineSortKey> | null = null;
    public IsExportingLines = false;
    public ExportError: string | null = null;

    /** Per entry ID (lower case): its source record, the origin pair it carries, and its lines once opened. */
    private sources = new Map<string, JournalEntrySource>();
    private links = new Map<string, JournalEntrySourceRow>();
    private details = new Map<string, EntryLines>();
    private expanded = new Set<string>();
    private lookup: JournalReferenceLookup | null = null;
    private sourceToken = 0;
    private listed: ListedLines | null = null;
    private listedRead: { Key: string; Read: Promise<ListedLines> } | null = null;
    private summaryToken = 0;

    private get provider(): IMetadataProvider {
        return Metadata.Provider;
    }

    public get CountLabel(): string {
        const count = this.Rows.length;
        return `${count.toLocaleString('en-US')} pending ${count === 1 ? 'entry' : 'entries'}`;
    }

    private get includedCount(): number {
        return this._entries.filter((e) => this.IsIncluded(e.ID)).length;
    }

    /** What the toolbar says above the summary: how many entries it nets into how many lines. */
    public get SummaryLabel(): string {
        const entries = this.includedCount;
        const from = `${entries.toLocaleString('en-US')} selected ${entries === 1 ? 'entry' : 'entries'}`;
        if (!this.Summary.Loaded || this.Summary.Error) return `Summary entry for ${from}`;
        const lines = this.Summary.Rows.length;
        return `Summary entry for ${from}: ${lines.toLocaleString('en-US')} ${lines === 1 ? 'line' : 'lines'}`;
    }

    public get SummaryEmptyText(): string {
        return this.includedCount === 0
            ? 'Select at least one entry to preview the summary entry.'
            : 'The selected entries net to zero, so the batch has nothing to post.';
    }

    public get AllIncluded(): boolean {
        return this._entries.length > 0 && this._entries.every((e) => IsEntryIncluded(this.Selection, e.ID));
    }

    public IsIncluded(id: string): boolean {
        return IsEntryIncluded(this.Selection, id);
    }

    public SortBy(key: CandidateSortKey): void {
        this.Sort = NextSort(this.Sort, key);
        this.rebuild();
    }

    public SortState(key: CandidateSortKey): 'ascending' | 'descending' | 'none' {
        return AriaSort(this.Sort, key);
    }

    public SortIcon(key: CandidateSortKey): string {
        return SortIconClass(AriaSort(this.Sort, key));
    }

    public IsExpanded(id: string): boolean {
        return this.expanded.has(id.toLowerCase());
    }

    public LinesOf(id: string): EntryLines {
        return this.details.get(id.toLowerCase()) ?? NOT_LOADED;
    }

    public SourceOf(id: string): JournalEntrySource | undefined {
        return this.sources.get(id.toLowerCase());
    }

    public FormatDay(value: string): string {
        return formatJournalDate(value, BATCH_DAY_FORMAT);
    }

    public FormatAmount(amount: number): string {
        return formatJournalMoney(amount);
    }

    /** Opens or closes a row. Its lines are read the first time it opens, or retried after a failure. */
    public async ToggleLines(row: CandidateRow): Promise<void> {
        const key = row.ID.toLowerCase();
        if (this.expanded.delete(key)) return;
        this.expanded.add(key);
        const existing = this.details.get(key);
        if (!existing || existing.Error) await this.loadLines(row.ID, key);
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

    /** The entries listed, in the order on screen, with whether each is selected. */
    public Export(): void {
        DownloadCsvFile('pending-entries.csv', CandidatesCsv(this.Rows, (id) => this.IsIncluded(id)));
    }

    /** Swaps the list for the summary entry the selected entries would post, and back. */
    public async ToggleSummary(): Promise<void> {
        this.ShowSummary = !this.ShowSummary;
        this.ExportError = null;
        if (this.ShowSummary) await this.refreshSummary();
    }

    /** The summary entry on screen, in the order on screen. */
    public ExportSummary(): void {
        DownloadCsvFile(
            'batch-summary-preview.csv',
            JournalLinesCsv(SortJournalLines(this.Summary.Rows, this.SummarySort, this.Summary.Columns), this.Summary.Columns),
        );
    }

    /** The lines of the entries listed, in the order on screen, with whether each entry is selected. */
    public async ExportLines(): Promise<void> {
        if (this.IsExportingLines) return;
        this.IsExportingLines = true;
        this.ExportError = null;
        this.cdr.markForCheck();
        const rows = this.Rows;
        const selection = this.Selection;
        try {
            const listed = await this.listedLines();
            DownloadCsvFile('pending-entry-lines.csv', CandidateLinesCsv(rows, (id) => IsEntryIncluded(selection, id), listed.ByEntry, listed.Columns));
        } catch (e) {
            this.ExportError = this.failure('ExportLines', e);
        }
        this.IsExportingLines = false;
        this.cdr.markForCheck();
    }

    /** Logs a failed read and returns what to tell the operator. */
    private failure(where: string, e: unknown): string {
        const message = e instanceof Error ? e.message : String(e);
        LogError(`BuildBatchCandidatesComponent.${where} failed: ${message}`);
        return message;
    }

    /** Nets the selected entries' lines into the summary entry. A newer selection or set of entries wins. */
    private async refreshSummary(): Promise<void> {
        const token = ++this.summaryToken;
        if (!this.listed) {
            this.Summary = NO_SUMMARY;
            this.cdr.markForCheck();
        }
        let next: SummaryState;
        try {
            const listed = await this.listedLines();
            const included = new Set(this._entries.filter((e) => this.IsIncluded(e.ID)).map((e) => e.ID.toLowerCase()));
            const lines = listed.Lines.filter((line) => included.has((line.JournalEntryID ?? '').toLowerCase()));
            next = { ...BuildSummaryPreview(lines, listed.Tags, listed.Lookup), Loaded: true, Error: null };
        } catch (e) {
            next = { ...NO_SUMMARY, Loaded: true, Error: this.failure('refreshSummary', e) };
        }
        if (token !== this.summaryToken) return;
        this.Summary = next;
        this.cdr.markForCheck();
    }

    /** Every listed entry's lines: held for the entries on screen, and read once however many callers wait. */
    private async listedLines(): Promise<ListedLines> {
        const key = this.entryKey;
        if (this.listed?.Key === key) return this.listed;
        if (this.listedRead?.Key !== key) this.listedRead = { Key: key, Read: this.readListedLines(key, this._entries.map((e) => e.ID)) };
        const pending = this.listedRead;
        try {
            const listed = await pending.Read;
            if (this.entryKey === key) this.listed = listed;
            return listed;
        } catch (e) {
            // A failed read is not held: the next preview or export tries again.
            if (this.listedRead === pending) this.listedRead = null;
            throw e;
        }
    }

    /** The lines by entry ID list, then their dimension tags by line ID list; a failed read throws. */
    private async readListedLines(key: string, entryIds: readonly string[]): Promise<ListedLines> {
        if (!AllUuids(entryIds)) throw new Error('The lines of these entries could not be read.');
        this.lookup ??= await LoadJournalReferenceLookup(this.provider);
        const reads: RunViewParams[] = IdInFilters('JournalEntryID', entryIds, BATCH_FORM_ENTRY_CHUNK).map((filter) => ({
            EntityName: JOURNAL_ENTRY_LINE_ENTITY, ExtraFilter: filter, Fields: LINE_FIELDS, OrderBy: 'JournalEntryID ASC, LineNumber ASC, ID ASC',
        }));
        const lines = await ReadEveryRow<JournalLineSource>(this.provider, reads, 'entry lines');
        if (lines.Error) throw new Error(lines.Error);
        const tags = await LoadLineDimensionTags(this.provider, lines.Rows.map((line) => line.ID));
        if (tags.Error) throw new Error(tags.Error);
        const columns = BuildDimensionColumns(tags.Rows, this.lookup);
        const rows = BuildJournalLineRows(lines.Rows, tags.Rows, columns, this.lookup);
        return { Key: key, Lines: lines.Rows, Tags: tags.Rows, Columns: columns, ByEntry: GroupLineRowsByEntry(lines.Rows, rows), Lookup: this.lookup };
    }

    /** The rows on screen, from the entries, their type names and whatever sources have loaded. */
    private rebuild(): void {
        const rows = this._entries.map((entry): CandidateRow => ({
            ID: entry.ID,
            EntryNumber: entry.EntryNumber,
            EffectiveDate: entry.EffectiveDate,
            TypeLabel: EntryTypeLabel(entry.EntryTypeCode, this._typeOptions),
            SourceLabel: this.sourceText(entry.ID),
            Description: entry.Description ?? null,
            Amount: entry.Amount,
        }));
        this.Rows = SortCandidates(rows, this.Sort);
    }

    /** What the Source column says for an entry: its source record's label, or what kind of entry it is. */
    private sourceText(id: string): string {
        const key = id.toLowerCase();
        const source = this.sources.get(key);
        // The Type column says what kind of record it is, so the number stands alone.
        if (source) return SourceNumber(source);
        if (!this.SourcesLoaded) return '';
        const link = this.links.get(key);
        return UnlabelledSourceText({ LinkedEntity: link?.LinkedEntity ?? null, LinkedRecordID: link?.LinkedRecordID ?? null });
    }

    /**
     * The entries' source records: each entry's origin pair by ID list, then the records' names. The
     * rows show first and the sources fill in; a failure leaves the column saying what it can.
     */
    private async loadSources(entries: readonly PreviewEntryWire[]): Promise<void> {
        const token = ++this.sourceToken;
        this.SourcesLoaded = false;
        try {
            const found = await this.readSources(entries.map((e) => e.ID));
            if (token !== this.sourceToken) return;
            this.links = found.Links;
            this.sources = found.Sources;
        } catch (e) {
            if (token !== this.sourceToken) return;
            LogError(`BuildBatchCandidatesComponent.loadSources failed: ${e instanceof Error ? e.message : String(e)}`);
        }
        this.SourcesLoaded = true;
        this.rebuild();
        this.cdr.markForCheck();
    }

    private async readSources(ids: readonly string[]): Promise<{ Links: Map<string, JournalEntrySourceRow>; Sources: Map<string, JournalEntrySource> }> {
        const none = { Links: new Map<string, JournalEntrySourceRow>(), Sources: new Map<string, JournalEntrySource>() };
        if (ids.length === 0 || !AllUuids(ids)) return none;
        const reads: RunViewParams[] = IdInFilters('ID', ids).map((filter) => ({
            EntityName: JOURNAL_ENTRY_ENTITY, ExtraFilter: filter, Fields: ['ID', 'LinkedEntity', 'LinkedRecordID'], OrderBy: 'ID ASC',
        }));
        const read = await ReadEveryRow<JournalEntrySourceRow>(this.provider, reads, 'entries');
        if (read.Error) {
            LogError(`BuildBatchCandidatesComponent.readSources failed: ${read.Error}`);
            return none;
        }
        const sources = await LoadJournalEntrySources(this.provider, read.Rows);
        return {
            Links: new Map(read.Rows.map((row) => [row.ID.toLowerCase(), row])),
            Sources: new Map([...sources].map(([id, source]) => [id.toLowerCase(), source])),
        };
    }

    /** One entry's lines with their dimension values: the lines, then their tags by line ID. */
    private async loadLines(entryId: string, key: string): Promise<void> {
        this.details.set(key, NOT_LOADED);
        this.cdr.markForCheck();
        try {
            this.details.set(key, await this.readLines(entryId));
        } catch (e) {
            const message = e instanceof Error ? e.message : String(e);
            LogError(`BuildBatchCandidatesComponent.loadLines failed: ${message}`);
            this.details.set(key, { ...NOT_LOADED, Loaded: true, Error: message });
        }
        this.cdr.markForCheck();
    }

    private async readLines(entryId: string): Promise<EntryLines> {
        const failed = (error: string): EntryLines => ({ ...NOT_LOADED, Loaded: true, Error: error });
        if (!AllUuids([entryId])) return failed('The lines of this entry could not be read.');
        this.lookup ??= await LoadJournalReferenceLookup(this.provider);
        const read: RunViewParams = {
            EntityName: JOURNAL_ENTRY_LINE_ENTITY, ExtraFilter: `JournalEntryID='${entryId}'`, Fields: LINE_FIELDS, OrderBy: 'LineNumber ASC, ID ASC',
        };
        const lines = await ReadEveryRow<JournalLineSource>(this.provider, [read], 'entry lines');
        if (lines.Error) return failed(lines.Error);
        const tags = await LoadLineDimensionTags(this.provider, lines.Rows.map((line) => line.ID));
        if (tags.Error) return failed(tags.Error);
        const columns = BuildDimensionColumns(tags.Rows, this.lookup);
        return { Loaded: true, Lines: BuildJournalLineRows(lines.Rows, tags.Rows, columns, this.lookup), Columns: columns, Error: null };
    }
}
