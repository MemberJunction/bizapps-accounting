import { describe, it, expect } from 'vitest';
import {
    BatchesCsv,
    BatchesMatching,
    BatchListFilter,
    BuildSummaryPreview,
    CandidateLinesCsv,
    CandidatesCsv,
    CountByStatus,
    DefaultBatchRange,
    EntryTypeLabel,
    EntryTypeOptions,
    ExcludedTypeCodes,
    LeftOutTypesText,
    OfferedTypeOptions,
    PendingTypeFilter,
    SortBatches,
    SortCandidates,
    SpacedTypeCode,
    TargetSystemName,
    TypeSummary,
    type BatchListRow,
    type CandidateRow,
    type SummaryPreview,
} from '../lib/custom/overview/accounting-batches.model';
import type { DimensionTagSource, JournalLineRow, JournalLineSource, JournalReferenceLookup } from '../lib/custom/form-panels/journal-entry-batch-form.model';

const COMPANY_A = '00000000-0000-0000-0000-0000000000a1';
const COMPANY_B = '00000000-0000-0000-0000-0000000000b1';

const batch = (number: string, over: Partial<BatchListRow> = {}): BatchListRow => ({
    JournalEntryBatchNumber: number,
    Status: 'Posted',
    TargetSystem: 'BusinessCentral',
    PostingDate: new Date('2026-08-30T00:00:00.000Z'),
    TotalEntries: 1,
    TotalDebits: 100,
    Company: 'Alpha Co',
    CompanyID: COMPANY_A,
    ExternalJournalEntryBatchRef: null,
    ArchiveReason: null,
    CancelReason: null,
    HoldReason: null,
    HeldAt: null,
    HeldByUserID: null,
    HeldByUser: null,
    ...over,
});

describe('the batch list date range', () => {
    it('opens on the last 90 days by posting date, with no end', () => {
        expect(DefaultBatchRange('2026-12-08')).toEqual({ From: '2026-09-09', To: '' });
    });

    it('has no range when the business day is unknown', () => {
        expect(DefaultBatchRange('')).toEqual({ From: '', To: '' });
    });

    it('lists the batches posted in the range, and every batch still needing action whatever its date', () => {
        expect(BatchListFilter({ From: '2026-09-09', To: '' })).toBe("(PostingDate >= '2026-09-09') OR Status IN ('Pending','On Hold','Approved','Failed')");
        expect(BatchListFilter({ From: '2026-09-01', To: '2026-09-30' })).toBe(
            "(PostingDate >= '2026-09-01' AND PostingDate <= '2026-09-30') OR Status IN ('Pending','On Hold','Approved','Failed')",
        );
        expect(BatchListFilter({ From: '', To: '2026-09-30' })).toBe("(PostingDate <= '2026-09-30') OR Status IN ('Pending','On Hold','Approved','Failed')");
    });

    it('lists every batch when neither end is set', () => {
        expect(BatchListFilter({ From: '', To: '' })).toBe('');
    });

    it('never writes text that is not a calendar day into the filter', () => {
        expect(BatchListFilter({ From: "2026-09-09' OR 1=1 --", To: 'tomorrow' })).toBe('');
        expect(BatchListFilter({ From: '2026-13-45', To: '2026-09-30' })).toBe("(PostingDate <= '2026-09-30') OR Status IN ('Pending','On Hold','Approved','Failed')");
    });
});

describe('narrowing and counting the batches read', () => {
    const rows = [
        batch('B-1', { Status: 'Pending' }),
        batch('B-2', { CompanyID: COMPANY_B.toUpperCase(), Company: 'Beta Co', TargetSystem: 'QuickBooks' }),
        batch('B-3', { ExternalJournalEntryBatchRef: 'GJ-0042', Status: 'Failed' }),
    ];
    const all = { CompanyID: '', TargetSystem: '', Search: '' };

    it('leaves every batch when nothing is chosen', () => {
        expect(BatchesMatching(rows, all)).toHaveLength(3);
    });

    it('narrows by company whatever the case of the ID', () => {
        expect(BatchesMatching(rows, { ...all, CompanyID: COMPANY_B }).map((r) => r.JournalEntryBatchNumber)).toEqual(['B-2']);
    });

    it('narrows by ERP', () => {
        expect(BatchesMatching(rows, { ...all, TargetSystem: 'QuickBooks' }).map((r) => r.JournalEntryBatchNumber)).toEqual(['B-2']);
    });

    it('searches the batch number, the ERP reference and the company', () => {
        expect(BatchesMatching(rows, { ...all, Search: ' gj-00 ' }).map((r) => r.JournalEntryBatchNumber)).toEqual(['B-3']);
        expect(BatchesMatching(rows, { ...all, Search: 'b-1' }).map((r) => r.JournalEntryBatchNumber)).toEqual(['B-1']);
        expect(BatchesMatching(rows, { ...all, Search: 'beta' }).map((r) => r.JournalEntryBatchNumber)).toEqual(['B-2']);
    });

    it('counts by status', () => {
        const counts = CountByStatus(rows);
        expect([counts.get('Pending'), counts.get('Posted'), counts.get('Failed'), counts.get('Sent')]).toEqual([1, 1, 1, undefined]);
    });
});

describe('sorting and exporting the batch list', () => {
    const rows = [
        batch('B-2', { PostingDate: new Date('2026-08-30T00:00:00.000Z'), TotalDebits: 50, TotalEntries: 9 }),
        batch('B-1', { PostingDate: new Date('2026-09-02T00:00:00.000Z'), TotalDebits: 300, TotalEntries: 2, TargetSystem: 'QuickBooks' }),
        batch('B-3', { PostingDate: new Date('2026-07-01T00:00:00.000Z'), TotalDebits: 120, TotalEntries: 4, Company: undefined }),
    ];
    const numbers = (sorted: BatchListRow[]) => sorted.map((r) => r.JournalEntryBatchNumber);

    it('keeps the order read when no column is chosen', () => {
        expect(numbers(SortBatches(rows, null))).toEqual(['B-2', 'B-1', 'B-3']);
    });

    it('sorts dates by day and amounts by value, either way', () => {
        expect(numbers(SortBatches(rows, { Key: 'postingDate', Direction: 'asc' }))).toEqual(['B-3', 'B-2', 'B-1']);
        expect(numbers(SortBatches(rows, { Key: 'amount', Direction: 'desc' }))).toEqual(['B-1', 'B-3', 'B-2']);
        expect(numbers(SortBatches(rows, { Key: 'entries', Direction: 'asc' }))).toEqual(['B-1', 'B-3', 'B-2']);
        expect(numbers(SortBatches(rows, { Key: 'batch', Direction: 'asc' }))).toEqual(['B-1', 'B-2', 'B-3']);
    });

    it('sorts the ERP column by the name shown', () => {
        expect(numbers(SortBatches(rows, { Key: 'erp', Direction: 'desc' }))[0]).toBe('B-1');
    });

    it('names an ERP as the screen shows it', () => {
        expect(TargetSystemName('BusinessCentral')).toBe('Business Central');
        expect(TargetSystemName('Other')).toBe('Other');
        expect(TargetSystemName(null)).toBe('Other');
    });

    it('exports the columns on screen, dates as mm/dd/yyyy and amounts as plain numbers', () => {
        const csv = BatchesCsv([
            batch('B-1', { ExternalJournalEntryBatchRef: 'GJ-0042' }),
            batch('B-2', { Status: 'Cancelled', CancelReason: 'Wrong posting date', ArchiveReason: 'not this one' }),
        ]);
        expect(csv.split('\r\n')).toEqual([
            'Batch,ERP,Posting date,Company,Status,Entries,Amount,ERP reference,Reason',
            'B-1,Business Central,08/30/2026,Alpha Co,Posted,1,100,GJ-0042,',
            'B-2,Business Central,08/30/2026,Alpha Co,Cancelled,1,100,,Wrong posting date',
            '',
        ]);
    });
});

describe('entry types in the Build Batch dialog', () => {
    it('spaces a type code into words', () => {
        expect(SpacedTypeCode('OrderBooking')).toBe('Order Booking');
        expect(SpacedTypeCode('RevenueRecognition')).toBe('Revenue Recognition');
        expect(SpacedTypeCode('FXRevaluation')).toBe('FX Revaluation');
        expect(SpacedTypeCode('Manual')).toBe('Manual');
    });

    it('offers every type by its name, all ticked but revenue recognition and opening balance', () => {
        const options = EntryTypeOptions([
            { Code: 'RevenueRecognition', Name: 'Revenue Recognition' },
            { Code: 'OrderBooking', Name: 'Order Booking' },
            { Code: 'Writeoff', Name: 'Write-off' },
            { Code: 'PaymentReceipt', Name: '  ' },
            { Code: 'OpeningBalance', Name: 'Opening Balance', ID: 'type-1' },
        ]);
        expect(options).toEqual([
            { Code: 'OpeningBalance', Label: 'Opening Balance', Included: false, ID: 'type-1' },
            { Code: 'OrderBooking', Label: 'Order Booking', Included: true },
            { Code: 'PaymentReceipt', Label: 'Payment Receipt', Included: true },
            { Code: 'RevenueRecognition', Label: 'Revenue Recognition', Included: false },
            { Code: 'Writeoff', Label: 'Write-off', Included: true },
        ]);
    });

    it('leaves the unticked types out of a build, and sends nothing when all are ticked', () => {
        const options = EntryTypeOptions([{ Code: 'RevenueRecognition' }, { Code: 'OrderBooking' }]);
        expect(ExcludedTypeCodes(options)).toEqual(['RevenueRecognition']);
        expect(ExcludedTypeCodes(options.map((option) => ({ ...option, Included: true })))).toBeNull();
    });

    it('offers only the types with pending entries in reach, or every type when the count is unknown', () => {
        const options = EntryTypeOptions([{ Code: 'RevenueRecognition' }, { Code: 'OrderBooking' }, { Code: 'Refund' }, { Code: 'OpeningBalance' }]);
        expect(OfferedTypeOptions(options, new Set(['OrderBooking'])).map((option) => option.Code)).toEqual(['OrderBooking']);
        expect(OfferedTypeOptions(options, new Set(['OrderBooking', 'RevenueRecognition'])).map((option) => option.Code)).toEqual(['OrderBooking', 'RevenueRecognition']);
        expect(OfferedTypeOptions(options, null)).toHaveLength(4);
    });

    it('counts a type by the entries the dates leave in reach: from the start date through the earlier of cutoff and posting date', () => {
        const base = "Status='Pending' AND CompanyID='co' AND EntryTypeID='ty'";
        expect(PendingTypeFilter('co', 'ty', { StartDate: '', Cutoff: '', PostingDate: '' })).toBe(base);
        expect(PendingTypeFilter('co', 'ty', { StartDate: '2026-08-01', Cutoff: '2026-08-31', PostingDate: '2026-08-15' }))
            .toBe(`${base} AND EffectiveDate >= '2026-08-01' AND EffectiveDate <= '2026-08-15'`);
        expect(PendingTypeFilter('co', 'ty', { StartDate: 'x', Cutoff: '2026-08-31', PostingDate: '' })).toBe(`${base} AND EffectiveDate <= '2026-08-31'`);
    });

    it('summarises the ticked types and names the ones left out', () => {
        const options = EntryTypeOptions([{ Code: 'RevenueRecognition' }, { Code: 'OrderBooking' }, { Code: 'Refund' }]);
        expect(TypeSummary(options)).toBe('2 of 3 types');
        expect(LeftOutTypesText(options)).toBe('Not included: Revenue Recognition');
        const all = options.map((option) => ({ ...option, Included: true }));
        expect(TypeSummary(all)).toBe('All types');
        expect(LeftOutTypesText(all)).toBe('');
        expect(TypeSummary(options.map((option) => ({ ...option, Included: false })))).toBe('No types');
    });

    it('labels a candidate by its type name, or by its code as words when the type is not on file', () => {
        const options = EntryTypeOptions([{ Code: 'Writeoff', Name: 'Write-off' }]);
        expect(EntryTypeLabel('Writeoff', options)).toBe('Write-off');
        expect(EntryTypeLabel('InstalmentInvoice', options)).toBe('Instalment Invoice');
    });
});

describe('the Build Batch candidates', () => {
    const row = (number: string, over: Partial<CandidateRow> = {}): CandidateRow => ({
        ID: `id-${number}`, EntryNumber: number, EffectiveDate: '2026-08-01T00:00:00.000Z', TypeLabel: 'Order Booking',
        SourceLabel: 'Order 1', Description: null, Amount: 10, ...over,
    });
    const rows = [
        row('JE-2', { EffectiveDate: '2026-08-03T00:00:00.000Z', Amount: 500, SourceLabel: 'Manual' }),
        row('JE-1', { EffectiveDate: '2026-09-01T00:00:00.000Z', Amount: 20, TypeLabel: 'Revenue Recognition' }),
        row('JE-3', { EffectiveDate: '2026-07-15T00:00:00.000Z', Amount: 75, Description: 'Annual plan, "gold"' }),
    ];
    const numbers = (sorted: CandidateRow[]) => sorted.map((r) => r.EntryNumber);

    it('keeps the order the preview sent when no column is chosen', () => {
        expect(numbers(SortCandidates(rows, null))).toEqual(['JE-2', 'JE-1', 'JE-3']);
    });

    it('sorts by effective date, amount, type and source', () => {
        expect(numbers(SortCandidates(rows, { Key: 'date', Direction: 'asc' }))).toEqual(['JE-3', 'JE-2', 'JE-1']);
        expect(numbers(SortCandidates(rows, { Key: 'amount', Direction: 'desc' }))).toEqual(['JE-2', 'JE-3', 'JE-1']);
        expect(numbers(SortCandidates(rows, { Key: 'type', Direction: 'desc' }))[0]).toBe('JE-1');
        expect(numbers(SortCandidates(rows, { Key: 'source', Direction: 'asc' }))[0]).toBe('JE-2');
    });

    it('exports each entry with whether it is selected', () => {
        const csv = CandidatesCsv(rows, (id) => id !== 'id-JE-1');
        expect(csv.split('\r\n')).toEqual([
            'Selected,Entry,Effective date,Type,Source,Description,Amount',
            'Yes,JE-2,08/03/2026,Order Booking,Manual,,500',
            'No,JE-1,09/01/2026,Revenue Recognition,Order 1,,20',
            'Yes,JE-3,07/15/2026,Order Booking,Order 1,"Annual plan, ""gold""",75',
            '',
        ]);
    });
});

describe('the summary entry a build would post', () => {
    const AR = '10000000-0000-4000-8000-0000000000A1';
    const DEFERRED = '10000000-0000-4000-8000-0000000000A2';
    const REVENUE = '10000000-0000-4000-8000-0000000000A3';
    const VENTURE = '20000000-0000-4000-8000-000000000001';
    const ALPHA = '30000000-0000-4000-8000-000000000001';
    const BETA = '30000000-0000-4000-8000-000000000002';
    const lookup: JournalReferenceLookup = {
        Account: (id) => ({ [AR.toLowerCase()]: { Code: '1200', Name: 'Accounts Receivable' }, [DEFERRED.toLowerCase()]: { Code: '2100', Name: 'Deferred Revenue' } })[id.toLowerCase()],
        Dimension: (id) => (id.toLowerCase() === VENTURE ? { Code: 'VENTURE', Name: 'Venture', DisplayOrder: 1 } : undefined),
        DimensionValue: (id) => ({ [ALPHA]: { Code: 'ALPHA', Name: 'Alpha' }, [BETA]: { Code: 'BETA', Name: 'Beta' } })[id.toLowerCase()],
    };
    const tag = (line: string, value: string): DimensionTagSource => ({ JournalEntryLineID: line, DimensionID: VENTURE, DimensionValueID: value, Dimension: 'Venture', DimensionValue: 'named by the tag' });
    // A booking (Dr AR, Cr Deferred ALPHA), part of it recognised (Dr Deferred ALPHA, Cr Revenue ALPHA), and a second booking under BETA.
    const lines: JournalLineSource[] = [
        { ID: 'l1', JournalEntryID: 'e1', GLAccountID: AR, DebitAmount: 1200, CreditAmount: null },
        { ID: 'l2', JournalEntryID: 'e1', GLAccountID: DEFERRED, DebitAmount: null, CreditAmount: 1200 },
        { ID: 'l3', JournalEntryID: 'e2', GLAccountID: DEFERRED, DebitAmount: 100, CreditAmount: null },
        { ID: 'l4', JournalEntryID: 'e2', GLAccountID: REVENUE, GLAccount: 'Subscription Revenue', DebitAmount: null, CreditAmount: 100 },
        { ID: 'l5', JournalEntryID: 'e3', GLAccountID: AR, DebitAmount: 50, CreditAmount: null },
        { ID: 'l6', JournalEntryID: 'e3', GLAccountID: DEFERRED, DebitAmount: null, CreditAmount: 50 },
    ];
    const tags = [tag('l2', ALPHA), tag('l3', ALPHA), tag('l4', ALPHA), tag('l6', BETA)];
    const shape = (preview: SummaryPreview) => preview.Rows.map((row) => [row.AccountCode ?? row.AccountName, row.Cells[0]?.Code ?? '', row.Debit, row.Credit]);

    it('nets per account and dimension values, debits first, and numbers the lines', () => {
        const preview = BuildSummaryPreview(lines, tags, lookup);

        expect(preview.Columns.map((column) => column.Code)).toEqual(['VENTURE']);
        expect(shape(preview)).toEqual([
            ['1200', '', 1250, null],
            ['2100', 'ALPHA', null, 1100],
            ['2100', 'BETA', null, 50],
            ['Subscription Revenue', 'ALPHA', null, 100],
        ]);
        expect(preview.Rows.map((row) => row.LineNumber)).toEqual([1, 2, 3, 4]);
    });

    it('leaves out a combination that nets to zero, and is empty for no lines', () => {
        const washed = BuildSummaryPreview([
            { ID: 'a', GLAccountID: AR, DebitAmount: 75, CreditAmount: null },
            { ID: 'b', GLAccountID: AR, DebitAmount: null, CreditAmount: 75 },
        ], [], lookup);
        expect(washed.Rows).toEqual([]);
        expect(BuildSummaryPreview([], [], lookup)).toEqual({ Columns: [], Rows: [] });
    });

    it('exports one row per line with its entry and whether the entry is selected', () => {
        const columns = [{ DimensionID: VENTURE, Code: 'VENTURE', Name: 'Venture' }];
        const line = (number: number, code: string, debit: number | null, credit: number | null, value: string | null): JournalLineRow => ({
            ID: `l${number}`, LineNumber: number, GLAccountID: AR, AccountCode: code, AccountName: 'Account', Description: null, Debit: debit, Credit: credit,
            Cells: [value ? { DimensionValueID: ALPHA, Code: value, Name: value } : null], DimensionValueIDs: [],
        });
        const entry: CandidateRow = { ID: 'ID-1', EntryNumber: 'JE-1', EffectiveDate: '2026-08-03T00:00:00.000Z', TypeLabel: 'Order Booking', SourceLabel: 'ORD-1', Description: 'Plan', Amount: 1200 };
        const csv = CandidateLinesCsv([entry, { ...entry, ID: 'ID-2', EntryNumber: 'JE-2' }], (id) => id === 'ID-1',
            new Map([['id-1', [line(1, '1200', 1200, null, null), line(2, '2100', null, 1200, 'ALPHA')]]]), columns);

        expect(csv.split('\r\n')).toEqual([
            'Selected,Entry,Effective date,Type,Source,Description,Line,Account code,Account,VENTURE,Debit,Credit,Net,Line memo',
            'Yes,JE-1,08/03/2026,Order Booking,ORD-1,Plan,1,1200,Account,,1200,,1200,',
            'Yes,JE-1,08/03/2026,Order Booking,ORD-1,Plan,2,2100,Account,ALPHA,,1200,-1200,',
            '',
        ]);
    });
});
