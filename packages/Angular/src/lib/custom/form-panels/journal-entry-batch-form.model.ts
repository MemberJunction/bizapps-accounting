import type { RunViewResult } from '@memberjunction/core';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';

/**
 * What the Journal Entry Batch record form shows, worked out from the batch and its summary entry.
 *
 * Everything here is a pure function of rows already read, so the form's panels hold no rules of
 * their own: the timeline, the dimension columns and the drill-down filter are decided here and
 * unit-tested without a component.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Display names for the target systems a batch can be built for. */
const TARGET_SYSTEM_LABELS: Record<string, string> = {
    BusinessCentral: 'Business Central',
    NetSuite: 'NetSuite',
    QuickBooks: 'QuickBooks',
    Sage: 'Sage',
    Xero: 'Xero',
    Other: 'the ERP',
};

/** The target system as a reader says it ("Business Central", not "BusinessCentral"). */
export function TargetSystemLabel(targetSystem: string | null | undefined): string {
    if (!targetSystem) return 'the ERP';
    return TARGET_SYSTEM_LABELS[targetSystem] ?? targetSystem;
}

// ─── Timeline ────────────────────────────────────────────────────────────────────────────────────

/** The batch fields the timeline reads. */
export type BatchTimelineSource = Pick<
    mjBizAppsAccountingJournalEntryBatchEntity,
    | 'Status' | 'TargetSystem'
    | 'BatchedAt' | 'BatchedByUser'
    | 'ApprovalTaskID' | 'ApprovalTaskRaisedAt'
    | 'ApprovedAt' | 'ApprovedByUser'
    | 'SentAt' | 'SentByUser' | 'SendAttemptCount'
    | 'PostedAt' | 'ExternalJournalEntryBatchRef'
    | 'ERPNotPostedConfirmedAt' | 'ERPNotPostedConfirmedByUser' | 'ERPNotPostedBasis'
    | 'SealMismatchDetectedAt'
    | 'CancelledAt' | 'CancelledByUser' | 'CancelReason'
    | 'ArchivedAt' | 'ArchivedByUser' | 'ArchiveReason'
    | 'ErrorMessage'
>;

export type BatchTimelineTone = 'done' | 'warning' | 'error' | 'stopped' | 'next';

/** One thing that happened to a batch, or the one thing it is waiting for. */
export interface BatchTimelineEvent {
    Key: string;
    Label: string;
    /** When it happened. Null for a step that has not happened and for a failure, which carries no time of its own. */
    At: Date | null;
    /** Who did it, when the batch records that. */
    By: string | null;
    /** The reason, reference or message that goes with it. */
    Detail: string | null;
    Tone: BatchTimelineTone;
}

function asDate(value: Date | string | null | undefined): Date | null {
    if (value == null || value === '') return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

function happened(
    key: string, label: string, at: Date | string | null | undefined, by: string | null | undefined,
    detail: string | null = null, tone: BatchTimelineTone = 'done',
): BatchTimelineEvent | null {
    const when = asDate(at);
    return when ? { Key: key, Label: label, At: when, By: by || null, Detail: detail, Tone: tone } : null;
}

function notPostedBasisText(basis: BatchTimelineSource['ERPNotPostedBasis']): string | null {
    if (basis === 'ERPLookup') return 'Checked against the ERP';
    if (basis === 'UserAttested') return 'Attested by the user';
    return null;
}

/** The step a batch is waiting for, from its status alone. Null once nothing more is due. */
function nextStep(batch: BatchTimelineSource, target: string): BatchTimelineEvent | null {
    const waiting = (key: string, label: string, detail: string | null = null, tone: BatchTimelineTone = 'next'): BatchTimelineEvent =>
        ({ Key: key, Label: label, At: null, By: null, Detail: detail, Tone: tone });
    switch (batch.Status) {
        case 'Pending':
            return batch.ApprovalTaskID
                ? waiting('awaitingApproval', 'Awaiting approval')
                : waiting('noApprovalRequest', 'No approval request', 'No one has been asked to approve this batch. Retry the request from Batch approvals.', 'warning');
        case 'Approved':
            return waiting('awaitingSend', `Ready to send to ${target}`);
        case 'Sent':
            return waiting('awaitingPosting', `Awaiting confirmation from ${target}`);
        case 'Failed':
            return waiting('failed', 'Failed', batch.ErrorMessage || null, 'error');
        default:
            return null;
    }
}

/**
 * The batch's history in the order it happened, then the step it is waiting for.
 *
 * Only a step with a timestamp on the batch is listed as done; nothing is inferred from the status.
 * A failure has no timestamp field, so it is listed last, without a time.
 */
export function BuildBatchTimeline(batch: BatchTimelineSource): BatchTimelineEvent[] {
    const target = TargetSystemLabel(batch.TargetSystem);
    const attempts = batch.SendAttemptCount > 1 ? `${batch.SendAttemptCount} send attempts` : null;
    const reference = batch.ExternalJournalEntryBatchRef ? `Reference ${batch.ExternalJournalEntryBatchRef}` : null;
    const events = [
        happened('built', 'Built', batch.BatchedAt, batch.BatchedByUser),
        happened('approvalRequested', 'Approval requested', batch.ApprovalTaskRaisedAt, null),
        happened('approved', 'Approved', batch.ApprovedAt, batch.ApprovedByUser),
        happened('sent', `Sent to ${target}`, batch.SentAt, batch.SentByUser, attempts),
        happened('posted', `Posted in ${target}`, batch.PostedAt, null, reference),
        happened('sealMismatch', 'Dimension tags changed after approval', batch.SealMismatchDetectedAt, null,
            'The summary lines no longer match what was approved and sent. Review them against the ERP.', 'warning'),
        happened('notPosted', `Confirmed not posted in ${target}`, batch.ERPNotPostedConfirmedAt, batch.ERPNotPostedConfirmedByUser,
            notPostedBasisText(batch.ERPNotPostedBasis)),
        happened('cancelled', 'Cancelled', batch.CancelledAt, batch.CancelledByUser, batch.CancelReason || null, 'stopped'),
        happened('archived', 'Archived', batch.ArchivedAt, batch.ArchivedByUser, batch.ArchiveReason || null, 'stopped'),
    ].filter((e): e is BatchTimelineEvent => e !== null);

    // Stable sort: steps stamped at the same instant keep the order above.
    const ordered = events
        .map((event, index) => ({ event, index }))
        .sort((a, b) => (a.event.At?.getTime() ?? 0) - (b.event.At?.getTime() ?? 0) || a.index - b.index)
        .map((x) => x.event);

    const next = nextStep(batch, target);
    return next ? [...ordered, next] : ordered;
}

// ─── Journal lines and their dimensions ──────────────────────────────────────────────────────────

/** One summary (or member) line, as read from the Journal Entry Lines view. */
export interface JournalLineSource {
    ID: string;
    JournalEntryID?: string;
    LineNumber?: number | null;
    GLAccountID: string;
    /** The account's display name from the line view, used when the account is not in the lookup. */
    GLAccount?: string | null;
    DebitAmount?: number | null;
    CreditAmount?: number | null;
    Description?: string | null;
}

/** One dimension tag on a line, as read from the Journal Entry Line Dimensions view. */
export interface DimensionTagSource {
    JournalEntryLineID: string;
    DimensionID: string;
    DimensionValueID: string;
    /** Names from the tag view, used when the lookup has no code for them. */
    Dimension?: string | null;
    DimensionValue?: string | null;
}

/** Codes and names for the IDs on lines and tags. The form fills this from the accounting engine's cache. */
export interface JournalReferenceLookup {
    Account(id: string): { Code: string; Name: string } | undefined;
    Dimension(id: string): { Code: string; Name: string; DisplayOrder: number | null } | undefined;
    DimensionValue(id: string): { Code: string; Name: string } | undefined;
}

export interface DimensionColumn {
    DimensionID: string;
    Code: string;
    Name: string;
}

export interface DimensionCell {
    DimensionValueID: string;
    /** The value's code: what the ERP receives. */
    Code: string;
    Name: string;
}

export interface JournalLineRow {
    ID: string;
    LineNumber: number | null;
    GLAccountID: string;
    AccountCode: string | null;
    AccountName: string;
    Description: string | null;
    Debit: number | null;
    Credit: number | null;
    /** One cell per dimension column, in column order. Null where the line has no value for that dimension. */
    Cells: Array<DimensionCell | null>;
    /** Every dimension value on the line: the line's identity within its account. */
    DimensionValueIDs: string[];
}

const key = (id: string | null | undefined): string => (id ?? '').toLowerCase();

/** Dimension columns for a set of tags: every dimension in use, in the dimensions' own display order. */
export function BuildDimensionColumns(tags: readonly DimensionTagSource[], lookup: JournalReferenceLookup): DimensionColumn[] {
    const columns = new Map<string, DimensionColumn & { Order: number }>();
    for (const tag of tags) {
        const id = key(tag.DimensionID);
        if (!id || columns.has(id)) continue;
        const known = lookup.Dimension(tag.DimensionID);
        const name = known?.Name || tag.Dimension || 'Dimension';
        columns.set(id, {
            DimensionID: tag.DimensionID,
            Code: known?.Code || name,
            Name: name,
            Order: known?.DisplayOrder ?? Number.MAX_SAFE_INTEGER,
        });
    }
    return [...columns.values()]
        .sort((a, b) => a.Order - b.Order || a.Code.localeCompare(b.Code))
        .map(({ DimensionID, Code, Name }) => ({ DimensionID, Code, Name }));
}

function cellFor(tag: DimensionTagSource, lookup: JournalReferenceLookup): DimensionCell {
    const known = lookup.DimensionValue(tag.DimensionValueID);
    const name = known?.Name || tag.DimensionValue || '';
    return { DimensionValueID: tag.DimensionValueID, Code: known?.Code || name || '?', Name: name };
}

/** Tags grouped by the line that carries them (lower-cased line ID). */
export function TagsByLine(tags: readonly DimensionTagSource[]): Map<string, DimensionTagSource[]> {
    const byLine = new Map<string, DimensionTagSource[]>();
    for (const tag of tags) {
        const id = key(tag.JournalEntryLineID);
        byLine.set(id, [...(byLine.get(id) ?? []), tag]);
    }
    return byLine;
}

/** The lines as the journal table draws them: account code and name, amounts, and a cell per dimension column. */
export function BuildJournalLineRows(
    lines: readonly JournalLineSource[],
    tags: readonly DimensionTagSource[],
    columns: readonly DimensionColumn[],
    lookup: JournalReferenceLookup,
): JournalLineRow[] {
    const byLine = TagsByLine(tags);
    return [...lines]
        .sort((a, b) => (a.LineNumber ?? 0) - (b.LineNumber ?? 0))
        .map((line) => {
            const lineTags = byLine.get(key(line.ID)) ?? [];
            const account = lookup.Account(line.GLAccountID);
            return {
                ID: line.ID,
                LineNumber: line.LineNumber ?? null,
                GLAccountID: line.GLAccountID,
                AccountCode: account?.Code ?? null,
                AccountName: account?.Name || line.GLAccount || '—',
                Description: line.Description || null,
                Debit: line.DebitAmount ?? null,
                Credit: line.CreditAmount ?? null,
                Cells: columns.map((column) => {
                    const tag = lineTags.find((t) => key(t.DimensionID) === key(column.DimensionID));
                    return tag ? cellFor(tag, lookup) : null;
                }),
                DimensionValueIDs: lineTags.map((t) => t.DimensionValueID),
            };
        });
}

// ─── Drill-down from a summary line to the entries behind it ─────────────────────────────────────

/** The summary line a reader picked, to list the member entries netted into it. */
export interface SummaryLineFocus {
    LineID: string;
    GLAccountID: string;
    DimensionValueIDs: string[];
    /** What the entries list says it is filtered to, e.g. "2100 · ALPHA · NEW". */
    Label: string;
}

/** What a row says it is: the account code, then each dimension value code. */
export function SummaryLineLabel(row: JournalLineRow): string {
    return [row.AccountCode || row.AccountName, ...row.Cells.filter((c): c is DimensionCell => c !== null).map((c) => c.Code)].join(' · ');
}

/**
 * The member entries with a line netted into this summary line: a line on the same account carrying
 * exactly the same dimension values. Batching nets per account and dimension combination, so
 * "exactly" matters: a line with one more tag belongs to another summary line.
 *
 * `lines` are the members' lines on the focused account and `tags` their dimension tags, both read
 * by ID list (performance rule 5: no subquery in a client filter). Entry IDs come back in the order
 * first met, without repeats.
 */
export function EntriesNettedIntoLine(
    lines: ReadonlyArray<Pick<JournalLineSource, 'ID' | 'JournalEntryID' | 'GLAccountID'>>,
    tags: readonly DimensionTagSource[],
    focus: Pick<SummaryLineFocus, 'GLAccountID' | 'DimensionValueIDs'>,
): string[] {
    const wanted = focus.DimensionValueIDs.map(key).sort().join('|');
    const byLine = TagsByLine(tags);
    const entries = new Map<string, string>();
    for (const line of lines) {
        if (!line.JournalEntryID || key(line.GLAccountID) !== key(focus.GLAccountID)) continue;
        const carried = (byLine.get(key(line.ID)) ?? []).map((t) => key(t.DimensionValueID)).sort().join('|');
        if (carried === wanted && !entries.has(key(line.JournalEntryID))) entries.set(key(line.JournalEntryID), line.JournalEntryID);
    }
    return [...entries.values()];
}

/** Whether every ID is a plain UUID. IDs are written into filter text, so anything else is refused, not escaped. */
export function AllUuids(ids: readonly string[]): boolean {
    return ids.every((id) => UUID_RE.test(id));
}

/**
 * `field IN ('a','b',…)` filters over the IDs, at most `size` IDs each (performance rule 3: chunk large ID sets).
 * Throws when an ID is not a plain UUID, so no caller can write anything else into filter text.
 */
export function IdInFilters(field: string, ids: readonly string[], size = 400): string[] {
    if (!AllUuids(ids)) throw new Error(`A ${field} value is not a UUID, so it was not written into a filter.`);
    const filters: string[] = [];
    for (let i = 0; i < ids.length; i += size) {
        filters.push(`${field} IN (${ids.slice(i, i + size).map((id) => `'${id}'`).join(',')})`);
    }
    return filters;
}

// ─── Formatting ──────────────────────────────────────────────────────────────────────────────────

/** A true timestamp in the viewer's local time: mm/dd/yyyy and the time of day. */
export function FormatBatchTimestamp(value: Date | string | null | undefined): string {
    const date = asDate(value);
    if (!date) return '—';
    return date.toLocaleString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** An amount in US dollars with its symbol, the way the Batches screen shows a batch's amounts. */
export function FormatBatchMoney(amount: number | null | undefined): string {
    return Number(amount ?? 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

/**
 * The most rows one read asks for. The API returns no more than this for a single view however
 * many match, so every chunked read here is sized to stay under it and says so when it did not.
 */
export const BATCH_FORM_READ_LIMIT = 1000;

/** Entry IDs per chunk when reading lines. A chunk with more lines than one read returns is read in pages. */
export const BATCH_FORM_ENTRY_CHUNK = 200;

/** Line IDs per chunk when reading tags: a line carries at most one tag per dimension. */
const TAG_CHUNK_FLOOR = 25;
const TAG_CHUNK_CEILING = 400;

/** What a read answered, as far as paging it needs. */
export type PagedReadResult<T> = Pick<RunViewResult<T>, 'Success' | 'ErrorMessage' | 'Results' | 'TotalRowCount'>;

/** How many rows a read matched: the count it reports, or the rows it returned when it reports none. */
function matchedRows<T>(result: PagedReadResult<T>): number {
    return Math.max(result.TotalRowCount ?? 0, (result.Results ?? []).length);
}

/**
 * The reads still owed after a first pass: for each read that matched more rows than it returned,
 * one more read per page of the remainder, by offset. `Index` says which first-pass read a page
 * continues. A read that returned nothing is not continued.
 */
export function RemainingPages<T>(first: ReadonlyArray<PagedReadResult<T>>): Array<{ Index: number; StartRow: number }> {
    const pages: Array<{ Index: number; StartRow: number }> = [];
    first.forEach((result, index) => {
        const returned = (result.Results ?? []).length;
        if (returned === 0) return;
        // Step by what the first read returned, not by what was asked for: a server that caps a page
        // lower than the limit would otherwise leave a gap between pages.
        for (let start = returned; start < matchedRows(result); start += returned) pages.push({ Index: index, StartRow: start });
    });
    return pages;
}

/**
 * Every row of a paged read, or why the rows cannot be trusted: a read failed, or the rows returned
 * do not add up to the rows matched. A short answer is an error here, never a smaller result,
 * because the caller is about to total, match on or export these rows. `what` names the rows.
 */
export function CollectPages<T>(
    first: ReadonlyArray<PagedReadResult<T>>,
    rest: ReadonlyArray<PagedReadResult<T>>,
    what: string,
): { Rows: T[]; Error: string | null } {
    const failed = [...first, ...rest].find((r) => !r.Success);
    if (failed) return { Rows: [], Error: failed.ErrorMessage || `The ${what} could not be read.` };
    const rows = [...first, ...rest].flatMap((r) => r.Results ?? []);
    const matched = first.reduce((sum, r) => sum + matchedRows(r), 0);
    return rows.length === matched
        ? { Rows: rows, Error: null }
        : { Rows: [], Error: `Not every one of the ${what} could be read (${rows.length.toLocaleString('en-US')} of ${matched.toLocaleString('en-US')}). Try again.` };
}

/**
 * How many line IDs one tag read may name: few enough that the tags usually fit in one page, and
 * never so many that the ID list itself is long.
 */
export function TagChunkSize(dimensionCount: number): number {
    return Math.min(TAG_CHUNK_CEILING, Math.max(TAG_CHUNK_FLOOR, Math.floor(BATCH_FORM_READ_LIMIT / Math.max(1, dimensionCount))));
}

/**
 * An aggregate as text, or null when there is none. Over the API an aggregate arrives as a string,
 * and a date arrives as a JSON string inside that string, so the quotes come off here.
 */
export function AggregateText(value: string | number | boolean | Date | null | undefined): string | null {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) return value.toISOString();
    const text = String(value).trim();
    const unquoted = text.length >= 2 && text.startsWith('"') && text.endsWith('"') ? text.slice(1, -1) : text;
    return unquoted === '' || unquoted === 'null' ? null : unquoted;
}

/**
 * The entries search box as a predicate to add to a filter, or '' when the box is empty. Quotes are
 * doubled so the text stays inside its literal. LIKE wildcards are left as typed: the API refuses a
 * backslash in a client filter, so an `ESCAPE` clause cannot be sent, and a backslash typed into
 * the box is dropped for the same reason.
 */
export function EntrySearchFilter(searchText: string): string {
    const text = searchText.replace(/\\/g, '').trim();
    if (!text) return '';
    const like = `'%${text.replace(/'/g, "''")}%'`;
    return ` AND (EntryNumber LIKE ${like} OR Description LIKE ${like})`;
}

/** Calendar days on the batch form read mm/dd/yyyy. Pass to `formatJournalDate`. */
export const BATCH_DAY_FORMAT: Intl.DateTimeFormatOptions = { month: '2-digit', day: '2-digit', year: 'numeric' };

/** A count with thousands separators, or a dash when the batch has none recorded. */
export function FormatBatchCount(count: number | null | undefined): string {
    return count === null || count === undefined || !Number.isFinite(count) ? '—' : count.toLocaleString('en-US');
}

// ─── Sorting ─────────────────────────────────────────────────────────────────────────────────────

export type SortDirection = 'asc' | 'desc';

/** The column a table is sorted on, and which way. */
export interface TableSort<K extends string> {
    Key: K;
    Direction: SortDirection;
}

/** A sortable cell's value. Null sorts last whichever way the column runs. */
export type SortValue = string | number | null;

/** The sort after a header is clicked: a new column starts ascending, the same column flips. */
export function NextSort<K extends string>(current: TableSort<K> | null, key: K): TableSort<K> {
    return current?.Key === key
        ? { Key: key, Direction: current.Direction === 'asc' ? 'desc' : 'asc' }
        : { Key: key, Direction: 'asc' };
}

/** `aria-sort` for a header cell. */
export function AriaSort<K extends string>(sort: TableSort<K> | null, key: K): 'ascending' | 'descending' | 'none' {
    if (sort?.Key !== key) return 'none';
    return sort.Direction === 'asc' ? 'ascending' : 'descending';
}

/** The Font Awesome icon for a header's sort state. */
export function SortIconClass(state: 'ascending' | 'descending' | 'none'): string {
    if (state === 'ascending') return 'fa-solid fa-sort-up';
    return state === 'descending' ? 'fa-solid fa-sort-down' : 'fa-solid fa-sort mja-bf-sort__idle';
}

function compareSortValues(a: SortValue, b: SortValue, direction: SortDirection): number {
    if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1;
    const order = typeof a === 'number' && typeof b === 'number'
        ? a - b
        : String(a).localeCompare(String(b), 'en-US', { numeric: true, sensitivity: 'base' });
    return direction === 'asc' ? order : -order;
}

/** A sorted copy. Rows that tie keep the order they came in. */
export function SortRows<T>(rows: readonly T[], valueOf: (row: T) => SortValue, direction: SortDirection): T[] {
    return rows
        .map((row, index) => ({ row, index, value: valueOf(row) }))
        .sort((a, b) => compareSortValues(a.value, b.value, direction) || a.index - b.index)
        .map((item) => item.row);
}

/** Debit less credit: what the line adds to its account. */
export function LineNet(row: Pick<JournalLineRow, 'Debit' | 'Credit'>): number {
    return Number(row.Debit ?? 0) - Number(row.Credit ?? 0);
}

/** A journal line column: a fixed one, or `dim:<DimensionID>` for a dimension column. */
export type JournalLineSortKey = 'line' | 'account' | 'debit' | 'credit' | 'net' | `dim:${string}`;

export function DimensionSortKey(column: DimensionColumn): JournalLineSortKey {
    return `dim:${column.DimensionID}`;
}

function journalLineSortValue(row: JournalLineRow, key: JournalLineSortKey, columns: readonly DimensionColumn[]): SortValue {
    switch (key) {
        case 'line': return row.LineNumber;
        case 'account': return `${row.AccountCode ?? ''} ${row.AccountName}`.trim();
        case 'debit': return row.Debit;
        case 'credit': return row.Credit;
        case 'net': return LineNet(row);
        default: {
            const index = columns.findIndex((column) => DimensionSortKey(column) === key);
            return index < 0 ? null : row.Cells[index]?.Code ?? null;
        }
    }
}

/** Journal lines in the order a clicked header asks for; unsorted, they stay in line order. */
export function SortJournalLines(
    rows: readonly JournalLineRow[],
    sort: TableSort<JournalLineSortKey> | null,
    columns: readonly DimensionColumn[],
): JournalLineRow[] {
    return sort ? SortRows(rows, (row) => journalLineSortValue(row, sort.Key, columns), sort.Direction) : [...rows];
}

/** One source entry, as read from the Journal Entries view. */
export interface BatchEntryRow {
    ID: string;
    EntryNumber: string;
    EntryType: string | null;
    EffectiveDate: Date | string | null;
    Description: string | null;
    TotalDebitAmount: number | null;
    LinkedEntity: string | null;
    LinkedRecordID: string | null;
}

/**
 * What the Source column says for an entry whose source record's label is not known: "Manual" for
 * an entry with no source record, otherwise the kind of record it came from.
 */
export function UnlabelledSourceText(row: Pick<BatchEntryRow, 'LinkedEntity' | 'LinkedRecordID'>): string {
    if (!row.LinkedRecordID) return 'Manual';
    return row.LinkedEntity?.split(':').pop()?.trim() || 'Source record';
}

export type EntrySortKey = 'entry' | 'date' | 'amount' | 'type' | 'source' | 'description';

const ENTRY_SORT_FIELDS: Record<EntrySortKey, keyof BatchEntryRow> = {
    entry: 'EntryNumber',
    date: 'EffectiveDate',
    amount: 'TotalDebitAmount',
    type: 'EntryType',
    source: 'LinkedEntity',
    description: 'Description',
};

/** The view's ORDER BY for a sort. The entry number breaks ties, so paging is stable. */
export function EntryOrderBy(sort: TableSort<EntrySortKey>): string {
    const direction = sort.Direction === 'asc' ? 'ASC' : 'DESC';
    const field = ENTRY_SORT_FIELDS[sort.Key];
    return field === 'EntryNumber' ? `EntryNumber ${direction}` : `${field} ${direction}, EntryNumber ASC`;
}

function dayTime(value: Date | string | null): number | null {
    const date = asDate(value);
    return date ? date.getTime() : null;
}

/** The same sort done in memory, for entries already read in full. */
export function SortEntries(rows: readonly BatchEntryRow[], sort: TableSort<EntrySortKey>): BatchEntryRow[] {
    const field = ENTRY_SORT_FIELDS[sort.Key];
    const valueOf = (row: BatchEntryRow): SortValue => {
        if (field === 'EffectiveDate') return dayTime(row.EffectiveDate);
        if (field === 'TotalDebitAmount') return row.TotalDebitAmount;
        return row[field] as string | null;
    };
    const byNumber = SortRows(rows, (row) => row.EntryNumber, 'asc');
    return field === 'EntryNumber' && sort.Direction === 'asc' ? byNumber : SortRows(byNumber, valueOf, sort.Direction);
}

/** The total and the first and last effective date of entries held in memory. */
export function EntryTotalsOf(rows: readonly BatchEntryRow[]): { Amount: number; FirstDate: string | null; LastDate: string | null } {
    const times = rows.map((row) => dayTime(row.EffectiveDate)).filter((time): time is number => time !== null);
    const iso = (time: number) => new Date(time).toISOString();
    return {
        Amount: rows.reduce((sum, row) => sum + Number(row.TotalDebitAmount ?? 0), 0),
        FirstDate: times.length ? iso(Math.min(...times)) : null,
        LastDate: times.length ? iso(Math.max(...times)) : null,
    };
}

// ─── Export ──────────────────────────────────────────────────────────────────────────────────────

type CsvCell = string | number | null | undefined;

/**
 * One cell. Text that a spreadsheet would run as a formula (it starts with `=`, `+`, `-`, `@`, a tab
 * or a return) gets a leading apostrophe, so a memo is always read as text. Numbers go in as numbers,
 * so a negative amount stays an amount.
 */
function csvCell(value: CsvCell): string {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number') return String(value);
    const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** A CSV file's text: a header row, then one row per record. Amounts go in as plain numbers. */
export function ToCsv(headers: readonly string[], rows: ReadonlyArray<readonly CsvCell[]>): string {
    return [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** A file name from a batch number and what the file holds, safe on every file system. */
export function BatchExportFileName(batchNumber: string | null | undefined, what: string): string {
    const safe = `${batchNumber || 'batch'}-${what}`.replace(/[^A-Za-z0-9._-]+/g, '-');
    return `${safe}.csv`;
}

/** The columns both journal line exports share: one per dimension between the account and the amounts. */
export function JournalLinesCsv(rows: readonly JournalLineRow[], columns: readonly DimensionColumn[]): string {
    const headers = ['Line', 'Account code', 'Account', ...columns.map((c) => c.Code), 'Debit', 'Credit', 'Net', 'Description'];
    return ToCsv(headers, rows.map((row) => [
        row.LineNumber, row.AccountCode, row.AccountName, ...row.Cells.map((cell) => cell?.Code ?? ''),
        row.Debit, row.Credit, LineNet(row), row.Description,
    ]));
}

/**
 * Line rows grouped by the entry they belong to (lower-case entry ID), each group in line order.
 * `lines` are the rows as read, which carry the entry; `rows` are the same lines built for display.
 */
export function GroupLineRowsByEntry(lines: readonly JournalLineSource[], rows: readonly JournalLineRow[]): Map<string, JournalLineRow[]> {
    const entryOf = new Map(lines.map((line) => [line.ID.toLowerCase(), (line.JournalEntryID ?? '').toLowerCase()]));
    const byEntry = new Map<string, JournalLineRow[]>();
    for (const row of rows) {
        const entry = entryOf.get(row.ID.toLowerCase()) ?? '';
        const group = byEntry.get(entry);
        if (group) group.push(row);
        else byEntry.set(entry, [row]);
    }
    return byEntry;
}
