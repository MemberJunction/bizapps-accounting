import { AddDays, IsCalendarDay } from '@mj-biz-apps/common-entities';
import { NetLines, type NetGroup, type NettableLine } from '@mj-biz-apps/accounting-engine-base';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { formatJournalDate } from '../form-panels/journal-entry-panel.helpers';
import {
    BATCH_DAY_FORMAT,
    BuildDimensionColumns,
    BuildJournalLineRows,
    LineNet,
    SortRows,
    TagsByLine,
    TargetSystemLabel,
    ToCsv,
    type DimensionColumn,
    type DimensionTagSource,
    type JournalLineRow,
    type JournalLineSource,
    type JournalReferenceLookup,
    type SortValue,
    type TableSort,
} from '../form-panels/journal-entry-batch-form.model';

/**
 * What the Batches screen and its Build Batch dialog list, decided from rows already read: which
 * batches a date range asks for, how the two tables sort and export, and how entry types read.
 * Pure functions, so the screen holds no rules of its own.
 */

// ─── The batch list ──────────────────────────────────────────────────────────────────────────────

/** The batch fields the list sorts, filters and exports. */
export type BatchListRow = Pick<
    mjBizAppsAccountingJournalEntryBatchEntity,
    | 'JournalEntryBatchNumber' | 'Status' | 'TargetSystem' | 'PostingDate' | 'TotalEntries' | 'TotalDebits'
    | 'Company' | 'CompanyID' | 'ExternalJournalEntryBatchRef' | 'ArchiveReason' | 'CancelReason'
    | 'HoldReason' | 'HeldAt' | 'HeldByUserID' | 'HeldByUser'
>;

/** A posting-date range, each end a calendar day (`YYYY-MM-DD`) or blank for no limit on that side. */
export interface BatchDateRange {
    From: string;
    To: string;
}

/** How far back the list looks by default. */
export const DEFAULT_BATCH_RANGE_DAYS = 90;

/** Batches in these statuses still need someone to act, so they are listed whatever their date. */
export const ALWAYS_LISTED_STATUSES: readonly string[] = ['Pending', 'On Hold', 'Approved', 'Failed'];

/** The range the list opens with: the last 90 days by posting date, with no end. */
export function DefaultBatchRange(today: string): BatchDateRange {
    return { From: IsCalendarDay(today) ? AddDays(today, -DEFAULT_BATCH_RANGE_DAYS) : '', To: '' };
}

/**
 * The view filter for a posting-date range: batches posted inside it, plus every batch that still
 * needs action. A blank or malformed end sets no limit, and a range with neither end lists every
 * batch. Only validated calendar days are written into the filter text.
 */
export function BatchListFilter(range: BatchDateRange): string {
    const dates: string[] = [];
    if (IsCalendarDay(range.From)) dates.push(`PostingDate >= '${range.From}'`);
    if (IsCalendarDay(range.To)) dates.push(`PostingDate <= '${range.To}'`);
    if (dates.length === 0) return '';
    const waiting = ALWAYS_LISTED_STATUSES.map((status) => `'${status}'`).join(',');
    return `(${dates.join(' AND ')}) OR Status IN (${waiting})`;
}

/** What narrows the batches already read. A blank value does not narrow. */
export interface BatchListCriteria {
    Status: string;
    CompanyID: string;
    TargetSystem: string;
    Search: string;
}

const sameId = (a: string | null | undefined, b: string): boolean => (a ?? '').toLowerCase() === b.toLowerCase();

/** The batches a company, ERP and search leave, before the status tab is applied: what the tab counts count. */
export function BatchesMatching<T extends BatchListRow>(rows: readonly T[], criteria: Omit<BatchListCriteria, 'Status'>): T[] {
    const term = criteria.Search.trim().toLowerCase();
    return rows.filter((row) => {
        if (criteria.CompanyID && !sameId(row.CompanyID, criteria.CompanyID)) return false;
        if (criteria.TargetSystem && row.TargetSystem !== criteria.TargetSystem) return false;
        if (!term) return true;
        return [row.JournalEntryBatchNumber, row.ExternalJournalEntryBatchRef, row.Company].some((text) => text?.toLowerCase().includes(term));
    });
}

/** How many of `rows` are in each status. */
export function CountByStatus(rows: readonly BatchListRow[]): Map<string, number> {
    const counts = new Map<string, number>();
    for (const row of rows) counts.set(row.Status, (counts.get(row.Status) ?? 0) + 1);
    return counts;
}

export type BatchSortKey = 'batch' | 'erp' | 'postingDate' | 'company' | 'status' | 'entries' | 'amount';

/** A calendar day or timestamp as a number that sorts in date order; null when there is none. */
function timeOf(value: Date | string | null | undefined): number | null {
    if (!value) return null;
    const time = (value instanceof Date ? value : new Date(value)).getTime();
    return Number.isFinite(time) ? time : null;
}

function batchSortValue(row: BatchListRow, key: BatchSortKey): SortValue {
    switch (key) {
        case 'batch': return row.JournalEntryBatchNumber;
        case 'erp': return TargetSystemName(row.TargetSystem);
        case 'postingDate': return timeOf(row.PostingDate);
        case 'company': return row.Company ?? null;
        case 'status': return row.Status;
        case 'entries': return row.TotalEntries ?? null;
        default: return row.TotalDebits ?? null;
    }
}

/** The list in a column's order. A null sort keeps the order read: newest posting date first. */
export function SortBatches<T extends BatchListRow>(rows: readonly T[], sort: TableSort<BatchSortKey> | null): T[] {
    return sort ? SortRows(rows, (row) => batchSortValue(row, sort.Key), sort.Direction) : [...rows];
}

/** An ERP's display name: "Business Central" for `BusinessCentral`; an unlisted system reads as stored. */
export function TargetSystemName(targetSystem: string | null | undefined): string {
    const label = TargetSystemLabel(targetSystem);
    return label === 'the ERP' ? (targetSystem || 'Other') : label;
}

/** The reason a held or stopped batch carries, if it has one. */
function stopReason(row: BatchListRow): string {
    if (row.Status === 'On Hold') return row.HoldReason ?? '';
    if (row.Status === 'Archived') return row.ArchiveReason ?? '';
    return row.Status === 'Cancelled' ? (row.CancelReason ?? '') : '';
}

/** The batches listed, as a CSV file's text. */
export function BatchesCsv(rows: readonly BatchListRow[]): string {
    return ToCsv(
        ['Batch', 'ERP', 'Posting date', 'Company', 'Status', 'Entries', 'Amount', 'ERP reference', 'Reason'],
        rows.map((row) => [
            row.JournalEntryBatchNumber, TargetSystemName(row.TargetSystem), formatJournalDate(row.PostingDate, BATCH_DAY_FORMAT), row.Company,
            row.Status, row.TotalEntries, row.TotalDebits, row.ExternalJournalEntryBatchRef, stopReason(row),
        ]),
    );
}

// ─── Entry types ─────────────────────────────────────────────────────────────────────────────────

/** Recognition is batched at month-end, so a build leaves it out unless it is asked for. */
export const REVENUE_RECOGNITION_TYPE = 'RevenueRecognition';

/** The types a build leaves out unless they are asked for: recognition, and opening balances, which load once. */
export const DEFAULT_OFF_TYPES: readonly string[] = [REVENUE_RECOGNITION_TYPE, 'OpeningBalance'];

/** One entry type the Build Batch dialog can include. */
export interface EntryTypeOption {
    Code: string;
    Label: string;
    Included: boolean;
    /** The type's record ID, when it came from the types on file. */
    ID?: string;
}

/** A type code as words: `OrderBooking` reads "Order Booking". */
export function SpacedTypeCode(code: string): string {
    return code.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2');
}

/**
 * The dialog's type choices, by label: every type included but the default-off ones. A type's own
 * name is used when it has one, otherwise its code as words.
 */
export function EntryTypeOptions(types: ReadonlyArray<{ Code: string; Name?: string | null; ID?: string }>): EntryTypeOption[] {
    return types
        .map((type): EntryTypeOption => ({
            Code: type.Code,
            Label: type.Name?.trim() || SpacedTypeCode(type.Code),
            Included: !DEFAULT_OFF_TYPES.includes(type.Code),
            ...(type.ID ? { ID: type.ID } : {}),
        }))
        .sort((a, b) => a.Label.localeCompare(b.Label));
}

/**
 * The types worth offering: those with pending entries that could go in this batch. `pendingCodes`
 * is null when the pending entries could not be counted; every type is then offered.
 */
export function OfferedTypeOptions(options: readonly EntryTypeOption[], pendingCodes: ReadonlySet<string> | null): EntryTypeOption[] {
    return pendingCodes ? options.filter((option) => pendingCodes.has(option.Code)) : [...options];
}

/** The dates a build takes entries between: calendar days (`YYYY-MM-DD`), each blank for no limit. */
export interface BuildDateLimits {
    StartDate: string;
    Cutoff: string;
    PostingDate: string;
}

/**
 * The filter that counts one type's pending entries a build could take: the company's, dated from
 * the start date through the earlier of the cutoff and the posting date. Only validated calendar
 * days are written in; the caller validates the two IDs.
 */
export function PendingTypeFilter(companyId: string, typeId: string, limits: BuildDateLimits): string {
    const parts = [`Status='Pending'`, `CompanyID='${companyId}'`, `EntryTypeID='${typeId}'`];
    if (IsCalendarDay(limits.StartDate)) parts.push(`EffectiveDate >= '${limits.StartDate}'`);
    const ends = [limits.Cutoff, limits.PostingDate].filter((day) => IsCalendarDay(day)).sort();
    if (ends.length > 0) parts.push(`EffectiveDate <= '${ends[0]}'`);
    return parts.join(' AND ');
}

/** What the type dropdown says closed: how many of the offered types are ticked. */
export function TypeSummary(options: readonly EntryTypeOption[]): string {
    const ticked = options.filter((option) => option.Included).length;
    if (options.length === 0 || ticked === options.length) return 'All types';
    if (ticked === 0) return 'No types';
    return `${ticked} of ${options.length} types`;
}

/** The offered types a build will leave out, by name, for the line under the dropdown. Blank when none. */
export function LeftOutTypesText(options: readonly EntryTypeOption[]): string {
    const names = options.filter((option) => !option.Included).map((option) => option.Label);
    return names.length > 0 ? `Not included: ${names.join(', ')}` : '';
}

/** The codes to leave out of a build: the types not ticked. Null when every type is ticked. */
export function ExcludedTypeCodes(options: readonly EntryTypeOption[]): string[] | null {
    const excluded = options.filter((option) => !option.Included).map((option) => option.Code);
    return excluded.length > 0 ? excluded : null;
}

/** A candidate's type as the grid shows it. */
export function EntryTypeLabel(code: string, options: readonly EntryTypeOption[]): string {
    return options.find((option) => option.Code === code)?.Label ?? SpacedTypeCode(code);
}

// ─── Build Batch candidates ──────────────────────────────────────────────────────────────────────

/** A candidate entry as the dialog's table shows it. */
export interface CandidateRow {
    ID: string;
    EntryNumber: string;
    EffectiveDate: string;
    TypeLabel: string;
    SourceLabel: string;
    Description: string | null;
    Amount: number;
}

export type CandidateSortKey = 'entry' | 'date' | 'type' | 'source' | 'description' | 'amount';

function candidateSortValue(row: CandidateRow, key: CandidateSortKey): SortValue {
    switch (key) {
        case 'entry': return row.EntryNumber;
        case 'date': return timeOf(row.EffectiveDate);
        case 'type': return row.TypeLabel;
        case 'source': return row.SourceLabel;
        case 'description': return row.Description;
        default: return row.Amount;
    }
}

/** The candidates in a column's order. A null sort keeps the order the preview sent. */
export function SortCandidates<T extends CandidateRow>(rows: readonly T[], sort: TableSort<CandidateSortKey> | null): T[] {
    return sort ? SortRows(rows, (row) => candidateSortValue(row, sort.Key), sort.Direction) : [...rows];
}

/** The candidates as a CSV file's text, with whether each is selected. */
export function CandidatesCsv(rows: readonly CandidateRow[], isSelected: (id: string) => boolean): string {
    return ToCsv(
        ['Selected', 'Entry', 'Effective date', 'Type', 'Source', 'Description', 'Amount'],
        rows.map((row) => [
            isSelected(row.ID) ? 'Yes' : 'No', row.EntryNumber, formatJournalDate(row.EffectiveDate, BATCH_DAY_FORMAT),
            row.TypeLabel, row.SourceLabel, row.Description, row.Amount,
        ]),
    );
}

/**
 * The candidates' lines as a CSV file's text: one row per line, each carrying its entry's columns
 * and whether the entry is selected. `linesByEntry` is keyed by lower-case entry ID; an entry with
 * no lines read adds no rows.
 */
export function CandidateLinesCsv(
    rows: readonly CandidateRow[],
    isSelected: (id: string) => boolean,
    linesByEntry: ReadonlyMap<string, readonly JournalLineRow[]>,
    columns: readonly DimensionColumn[],
): string {
    const headers = [
        'Selected', 'Entry', 'Effective date', 'Type', 'Source', 'Description', 'Line', 'Account code', 'Account',
        ...columns.map((column) => column.Code), 'Debit', 'Credit', 'Net', 'Line memo',
    ];
    const body = rows.flatMap((row) => (linesByEntry.get(row.ID.toLowerCase()) ?? []).map((line) => [
        isSelected(row.ID) ? 'Yes' : 'No', row.EntryNumber, formatJournalDate(row.EffectiveDate, BATCH_DAY_FORMAT),
        row.TypeLabel, row.SourceLabel, row.Description,
        line.LineNumber, line.AccountCode, line.AccountName, ...line.Cells.map((cell) => cell?.Code ?? ''),
        line.Debit, line.Credit, LineNet(line), line.Description,
    ]));
    return ToCsv(headers, body);
}

// ─── The summary entry a build would post ────────────────────────────────────────────────────────

/** The summary journal entry the selected entries would post, as the journal table draws it. */
export interface SummaryPreview {
    Columns: DimensionColumn[];
    Rows: JournalLineRow[];
}

const lowerId = (id: string | null | undefined): string => (id ?? '').toLowerCase();

/** A net group's line ID: its account and dimension values, which no other group shares. */
const groupLineId = (group: NetGroup): string => `${group.glAccountId}#${group.dimKey}`;

/** Each line as the shared netting takes it. The dialog builds for one company, so the company key is constant. */
function nettableLines(lines: readonly JournalLineSource[], tags: readonly DimensionTagSource[]): NettableLine[] {
    const byLine = TagsByLine(tags);
    return lines.map((line) => ({
        companyId: '',
        glAccountId: lowerId(line.GLAccountID),
        debit: Number(line.DebitAmount ?? 0),
        credit: Number(line.CreditAmount ?? 0),
        dims: (byLine.get(lowerId(line.ID)) ?? []).map((tag) => ({ DimensionID: lowerId(tag.DimensionID), DimensionValueID: lowerId(tag.DimensionValueID) })),
    }));
}

/** One tag per dimension value of each group, with the names the entries' own tags carried. */
function groupTags(groups: readonly NetGroup[], tags: readonly DimensionTagSource[]): DimensionTagSource[] {
    const named = new Map(tags.map((tag) => [`${lowerId(tag.DimensionID)}:${lowerId(tag.DimensionValueID)}`, tag]));
    return groups.flatMap((group) => group.dims.map((dim): DimensionTagSource => {
        const source = named.get(`${dim.DimensionID}:${dim.DimensionValueID}`);
        return {
            JournalEntryLineID: groupLineId(group), DimensionID: dim.DimensionID, DimensionValueID: dim.DimensionValueID,
            Dimension: source?.Dimension ?? null, DimensionValue: source?.DimensionValue ?? null,
        };
    }));
}

/**
 * The summary entry a build of these entries posts: their lines netted per account and dimension
 * values by `NetLines`, the function the build itself runs, so the preview and the batch agree.
 * Debits come first, then credits; a combination that nets to zero has no line.
 *
 * `lines` are the selected entries' lines and `tags` those lines' dimension tags.
 */
export function BuildSummaryPreview(
    lines: readonly JournalLineSource[],
    tags: readonly DimensionTagSource[],
    lookup: JournalReferenceLookup,
): SummaryPreview {
    const groups = NetLines(nettableLines(lines, tags));
    const accountNames = new Map(lines.map((line) => [lowerId(line.GLAccountID), line.GLAccount ?? null]));
    const summaryLines = groups.map((group, index): JournalLineSource => ({
        ID: groupLineId(group),
        LineNumber: index + 1,
        GLAccountID: group.glAccountId,
        GLAccount: accountNames.get(group.glAccountId) ?? null,
        DebitAmount: group.side === 'Debit' ? group.net : null,
        CreditAmount: group.side === 'Credit' ? -group.net : null,
    }));
    const summaryTags = groupTags(groups, tags);
    const columns = BuildDimensionColumns(summaryTags, lookup);
    return { Columns: columns, Rows: BuildJournalLineRows(summaryLines, summaryTags, columns, lookup) };
}
