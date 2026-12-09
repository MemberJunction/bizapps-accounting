import { LogError, type IMetadataProvider, type RunViewParams, RunView } from '@memberjunction/core';
import { AccountingEngineBase } from '@mj-biz-apps/accounting-engine-base';
import {
    BATCH_FORM_READ_LIMIT,
    CollectPages,
    IdInFilters,
    RemainingPages,
    TagChunkSize,
    type DimensionTagSource,
    type JournalReferenceLookup,
} from './journal-entry-batch-form.model';

/**
 * Reads the Journal Entry Batch form's panels share. Both go through MJ's own primitives: the
 * accounting engine's cached reference data, and RunViews for the transactional rows.
 */

const LINE_DIMENSION_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Line Dimensions';

/** Dimensions assumed when the engine's own count cannot be read. */
const ASSUMED_DIMENSION_COUNT = 10;

const lower = (id: string | null | undefined): string => (id ?? '').toLowerCase();

/** A lookup that knows nothing: rows then fall back on the names their own views carry. */
const EMPTY_LOOKUP: JournalReferenceLookup = {
    Account: () => undefined,
    Dimension: () => undefined,
    DimensionValue: () => undefined,
};

/**
 * Account, dimension and dimension value codes from the accounting engine's cache (performance
 * rule 1: no per-page read of reference data). The three lists are read here, inside the guard: a
 * user who may not read one of the reference entities gets the empty lookup, and the form shows
 * the names from the line and tag views instead of codes.
 */
export async function LoadJournalReferenceLookup(provider: IMetadataProvider): Promise<JournalReferenceLookup> {
    try {
        const engine = AccountingEngineBase.Instance;
        await engine.Config(false, provider.CurrentUser, provider);
        const accounts = new Map(engine.GLAccounts.map((a) => [lower(a.ID), { Code: a.Code, Name: a.Name }]));
        const dimensions = new Map(engine.Dimensions.map((d) => [lower(d.ID), { Code: d.Code, Name: d.Name, DisplayOrder: d.DisplayOrder ?? null }]));
        const values = new Map(engine.DimensionValues.map((v) => [lower(v.ID), { Code: v.Code, Name: v.Name }]));
        return {
            Account: (id) => accounts.get(lower(id)),
            Dimension: (id) => dimensions.get(lower(id)),
            DimensionValue: (id) => values.get(lower(id)),
        };
    } catch (e) {
        LogError(`LoadJournalReferenceLookup failed: ${e instanceof Error ? e.message : String(e)}`);
        return EMPTY_LOOKUP;
    }
}

/** How many dimensions there are, or an assumed count for a user who may not read them. */
function dimensionCount(): number {
    try {
        return AccountingEngineBase.Instance.Dimensions.length || ASSUMED_DIMENSION_COUNT;
    } catch {
        return ASSUMED_DIMENSION_COUNT;
    }
}

/**
 * Every row a set of reads matches, sent as one batched call. A read that matched more rows than
 * one call returns is continued by offset in a second batched call, so each read needs an `OrderBy`
 * that puts its rows in one fixed order. Rows come back read by read, each read's pages in order.
 * A failed read, or rows that do not add up to the rows matched, is an error and no rows.
 */
export async function ReadEveryRow<T>(
    provider: IMetadataProvider,
    reads: readonly RunViewParams[],
    what: string,
): Promise<{ Rows: T[]; Error: string | null }> {
    if (reads.length === 0) return { Rows: [], Error: null };
    const rv = RunView.FromMetadataProvider(provider);
    const sized = reads.map((read) => ({ ...read, MaxRows: BATCH_FORM_READ_LIMIT, ResultType: 'simple' as const }));
    const first = await rv.RunViews<T>(sized, provider.CurrentUser);
    const pages = first.every((r) => r.Success) ? RemainingPages(first) : [];
    const owed = pages.map((page) => ({ ...sized[page.Index], StartRow: page.StartRow }));
    const rest = owed.length > 0 ? await rv.RunViews<T>(owed, provider.CurrentUser) : [];
    const collected = CollectPages(first, rest, what);
    if (collected.Error || pages.length === 0) return collected;
    // The pages were read after the first pass: put each read's rows back together, in read order.
    const pagesOf = (index: number) => rest.filter((_, at) => pages[at].Index === index);
    return { Rows: first.flatMap((result, index) => [result, ...pagesOf(index)].flatMap((r) => r.Results ?? [])), Error: null };
}

/**
 * The dimension tags on a set of lines, read by line ID in one batched call (chunked ID lists, no
 * subquery). No line IDs means no read.
 */
export function LoadLineDimensionTags(
    provider: IMetadataProvider,
    lineIDs: readonly string[],
): Promise<{ Rows: DimensionTagSource[]; Error: string | null }> {
    // A line has one tag per dimension at most, so the dimension count bounds the rows per line.
    const reads: RunViewParams[] = IdInFilters('JournalEntryLineID', lineIDs, TagChunkSize(dimensionCount())).map((filter) => ({
        EntityName: LINE_DIMENSION_ENTITY,
        ExtraFilter: filter,
        Fields: ['JournalEntryLineID', 'DimensionID', 'DimensionValueID', 'Dimension', 'DimensionValue'],
        OrderBy: 'JournalEntryLineID ASC, DimensionID ASC',
    }));
    return ReadEveryRow<DimensionTagSource>(provider, reads, 'dimension tags');
}

/** Hands the browser a CSV file to save. The byte-order mark makes Excel read it as UTF-8. */
export function DownloadCsvFile(fileName: string, csv: string): void {
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
}
