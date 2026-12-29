import { describe, it, expect } from 'vitest';
import {
  AggregateText,
  AllUuids,
  BATCH_FORM_READ_LIMIT,
  BatchExportFileName,
  EntryOrderBy,
  EntryTotalsOf,
  NextSort,
  SortEntries,
  SortRows,
  ToCsv,
  type BatchEntryRow,
  CollectPages,
  RemainingPages,
  UnlabelledSourceText,
  EntrySearchFilter,
  TagChunkSize,
  BuildBatchTimeline,
  BuildDimensionColumns,
  BuildJournalLineRows,
  EntriesNettedIntoLine,
  IdInFilters,
  SummaryLineLabel,
  TagsByLine,
  TargetSystemLabel,
  type BatchTimelineSource,
  type DimensionTagSource,
  type JournalLineSource,
  type JournalReferenceLookup,
} from '../lib/custom/form-panels/journal-entry-batch-form.model';

/**
 * TIER 1 — what the Journal Entry Batch form shows, decided from rows already read.
 *
 * The form used to print fixed labels beside a batch ("Passed", "Optimal", a pipeline step that was
 * always complete). These specs pin the opposite: every timeline step comes from a timestamp on the
 * batch, and every dimension cell from a tag on the line.
 */

const ACCOUNT_DEFERRED = '10000000-0000-4000-8000-000000000001';
const ACCOUNT_REVENUE = '10000000-0000-4000-8000-000000000002';
const DIM_VENTURE = '20000000-0000-4000-8000-000000000001';
const DIM_ARR = '20000000-0000-4000-8000-000000000002';
const VAL_ALPHA = '30000000-0000-4000-8000-000000000001';
const VAL_NEW = '30000000-0000-4000-8000-000000000002';
const VAL_RENEWAL = '30000000-0000-4000-8000-000000000003';

const lookup: JournalReferenceLookup = {
  Account: (id) => ({ [ACCOUNT_DEFERRED]: { Code: '2100', Name: 'Deferred Revenue' }, [ACCOUNT_REVENUE]: { Code: '4100', Name: 'Revenue' } })[id],
  Dimension: (id) => ({
    [DIM_VENTURE]: { Code: 'VENTURE', Name: 'Venture', DisplayOrder: 1 },
    [DIM_ARR]: { Code: 'ARR-TYPE', Name: 'ARR-Type', DisplayOrder: 3 },
  })[id],
  DimensionValue: (id) => ({
    [VAL_ALPHA]: { Code: 'ALPHA', Name: 'Alpha' },
    [VAL_NEW]: { Code: 'NEW', Name: 'New ARR' },
    [VAL_RENEWAL]: { Code: 'RENEWAL', Name: 'Renewal ARR' },
  })[id],
};

const tag = (line: string, dimension: string, value: string): DimensionTagSource =>
  ({ JournalEntryLineID: line, DimensionID: dimension, DimensionValueID: value });

function batch(overrides: Partial<BatchTimelineSource>): BatchTimelineSource {
  return {
    Status: 'Pending', TargetSystem: 'BusinessCentral',
    BatchedAt: new Date('2026-03-02T15:00:00Z'), BatchedByUser: 'Builder',
    ApprovalTaskID: null, ApprovalTaskRaisedAt: null,
    ApprovedAt: null, ApprovedByUser: null,
    SentAt: null, SentByUser: null, SendAttemptCount: 0,
    PostedAt: null, ExternalJournalEntryBatchRef: null,
    ERPNotPostedConfirmedAt: null, ERPNotPostedConfirmedByUser: null, ERPNotPostedBasis: null,
    SealMismatchDetectedAt: null,
    CancelledAt: null, CancelledByUser: null, CancelReason: null,
    ArchivedAt: null, ArchivedByUser: null, ArchiveReason: null,
    ErrorMessage: null,
    ...overrides,
  };
}

describe('TargetSystemLabel', () => {
  it('spells the target system as a reader says it', () => {
    expect(TargetSystemLabel('BusinessCentral')).toBe('Business Central');
    expect(TargetSystemLabel('QuickBooks')).toBe('QuickBooks');
    expect(TargetSystemLabel(null)).toBe('the ERP');
  });
});

describe('BuildBatchTimeline', () => {
  it('lists only the steps the batch has a timestamp for, then what it is waiting for', () => {
    const timeline = BuildBatchTimeline(batch({ ApprovalTaskID: 'task', ApprovalTaskRaisedAt: new Date('2026-03-02T15:00:05Z') }));
    expect(timeline.map((e) => e.Key)).toEqual(['built', 'approvalRequested', 'awaitingApproval']);
    expect(timeline[0]).toMatchObject({ Label: 'Built', By: 'Builder', Tone: 'done' });
    expect(timeline[2]).toMatchObject({ At: null, Tone: 'next' });
  });

  it('flags a Pending batch nobody was asked to approve', () => {
    const last = BuildBatchTimeline(batch({})).at(-1);
    expect(last).toMatchObject({ Key: 'noApprovalRequest', Tone: 'warning' });
  });

  it('carries a posted batch through to its ERP reference, with nothing left waiting', () => {
    const timeline = BuildBatchTimeline(batch({
      Status: 'Posted', ApprovalTaskID: 'task', ApprovalTaskRaisedAt: new Date('2026-03-02T15:00:05Z'),
      ApprovedAt: new Date('2026-03-03T09:00:00Z'), ApprovedByUser: 'Approver',
      SentAt: new Date('2026-03-03T09:05:00Z'), SentByUser: 'Sender', SendAttemptCount: 2,
      PostedAt: new Date('2026-03-03T09:05:30Z'), ExternalJournalEntryBatchRef: 'GJ-0042',
    }));
    expect(timeline.map((e) => e.Key)).toEqual(['built', 'approvalRequested', 'approved', 'sent', 'posted']);
    expect(timeline[3]).toMatchObject({ Label: 'Sent to Business Central', By: 'Sender', Detail: '2 send attempts' });
    expect(timeline[4]).toMatchObject({ Label: 'Posted in Business Central', Detail: 'Reference GJ-0042' });
  });

  it('does not claim an approval for a batch archived before anyone approved it', () => {
    const timeline = BuildBatchTimeline(batch({
      Status: 'Archived', ArchivedAt: new Date('2026-03-02T15:00:12Z'), ArchivedByUser: 'Finance', ArchiveReason: 'Booked another way',
    }));
    expect(timeline.map((e) => e.Key)).toEqual(['built', 'archived']);
    expect(timeline[1]).toMatchObject({ By: 'Finance', Detail: 'Booked another way', Tone: 'stopped' });
  });

  it('puts a failure last with the ERP message, since a failure has no time of its own', () => {
    const timeline = BuildBatchTimeline(batch({
      Status: 'Failed', ApprovedAt: new Date('2026-03-03T09:00:00Z'), SentAt: new Date('2026-03-03T09:05:00Z'), SendAttemptCount: 1,
      ErrorMessage: 'Posting date is in a closed period',
    }));
    expect(timeline.at(-1)).toMatchObject({ Key: 'failed', At: null, Detail: 'Posting date is in a closed period', Tone: 'error' });
    expect(timeline.find((e) => e.Key === 'sent')?.Detail).toBeNull();
  });

  it('orders steps by when they happened, whatever order the fields come in', () => {
    const timeline = BuildBatchTimeline(batch({
      Status: 'Cancelled',
      ApprovedAt: new Date('2026-03-04T09:00:00Z'),
      CancelledAt: new Date('2026-03-05T09:00:00Z'), CancelReason: 'Wrong posting date',
      ERPNotPostedConfirmedAt: new Date('2026-03-04T12:00:00Z'), ERPNotPostedBasis: 'ERPLookup',
    }));
    expect(timeline.map((e) => e.Key)).toEqual(['built', 'approved', 'notPosted', 'cancelled']);
    expect(timeline[2].Detail).toBe('Checked against the ERP');
  });
});

describe('journal lines and dimension columns', () => {
  const lines: JournalLineSource[] = [
    { ID: 'line-2', LineNumber: 2, GLAccountID: ACCOUNT_DEFERRED, DebitAmount: 40, CreditAmount: null },
    { ID: 'line-1', LineNumber: 1, GLAccountID: ACCOUNT_DEFERRED, DebitAmount: 100, CreditAmount: null, Description: 'Netted from 3 source line(s)' },
    { ID: 'line-3', LineNumber: 3, GLAccountID: 'not-in-lookup', GLAccount: 'Suspense', DebitAmount: null, CreditAmount: 140 },
  ];
  const tags = [
    tag('line-1', DIM_ARR, VAL_RENEWAL), tag('line-1', DIM_VENTURE, VAL_ALPHA),
    tag('line-2', DIM_ARR, VAL_NEW), tag('line-2', DIM_VENTURE, VAL_ALPHA),
  ];

  it('makes one column per dimension in use, in the dimensions\' display order', () => {
    expect(BuildDimensionColumns(tags, lookup).map((c) => c.Code)).toEqual(['VENTURE', 'ARR-TYPE']);
  });

  it('falls back on the name the tag view carries when the dimension is not in the lookup', () => {
    const columns = BuildDimensionColumns([{ ...tag('line-1', 'other-dimension', 'other-value'), Dimension: 'Region', DimensionValue: 'East' }], lookup);
    expect(columns).toEqual([{ DimensionID: 'other-dimension', Code: 'Region', Name: 'Region' }]);
  });

  it('tells two lines on one account apart by their dimension values', () => {
    const columns = BuildDimensionColumns(tags, lookup);
    const rows = BuildJournalLineRows(lines, tags, columns, lookup);
    expect(rows.map((r) => r.LineNumber)).toEqual([1, 2, 3]);
    expect(rows[0]).toMatchObject({ AccountCode: '2100', AccountName: 'Deferred Revenue', Debit: 100, Description: 'Netted from 3 source line(s)' });
    expect(rows[0].Cells.map((c) => c?.Code)).toEqual(['ALPHA', 'RENEWAL']);
    expect(rows[1].Cells.map((c) => c?.Code)).toEqual(['ALPHA', 'NEW']);
    expect(SummaryLineLabel(rows[1])).toBe('2100 · ALPHA · NEW');
  });

  it('leaves an untagged line\'s cells empty and names its account from the line view', () => {
    const columns = BuildDimensionColumns(tags, lookup);
    const untagged = BuildJournalLineRows(lines, tags, columns, lookup)[2];
    expect(untagged.Cells).toEqual([null, null]);
    expect(untagged).toMatchObject({ AccountCode: null, AccountName: 'Suspense', Credit: 140, DimensionValueIDs: [] });
  });
});

describe('EntriesNettedIntoLine', () => {
  const lines = [
    { ID: 'a1', JournalEntryID: 'entry-a', GLAccountID: ACCOUNT_DEFERRED },
    { ID: 'b1', JournalEntryID: 'entry-b', GLAccountID: ACCOUNT_DEFERRED },
    { ID: 'c1', JournalEntryID: 'entry-c', GLAccountID: ACCOUNT_DEFERRED },
    { ID: 'd1', JournalEntryID: 'entry-d', GLAccountID: ACCOUNT_REVENUE },
    { ID: 'e1', JournalEntryID: 'entry-e', GLAccountID: ACCOUNT_DEFERRED },
    { ID: 'a2', JournalEntryID: 'entry-a', GLAccountID: ACCOUNT_DEFERRED },
  ];
  const tags = [
    tag('a1', DIM_VENTURE, VAL_ALPHA), tag('a1', DIM_ARR, VAL_NEW),
    tag('a2', DIM_VENTURE, VAL_ALPHA), tag('a2', DIM_ARR, VAL_NEW),
    tag('b1', DIM_VENTURE, VAL_ALPHA), tag('b1', DIM_ARR, VAL_RENEWAL),
    tag('c1', DIM_VENTURE, VAL_ALPHA),
    tag('d1', DIM_VENTURE, VAL_ALPHA), tag('d1', DIM_ARR, VAL_NEW),
  ];

  it('keeps entries with a line on the account carrying exactly the line\'s values', () => {
    const focus = { GLAccountID: ACCOUNT_DEFERRED, DimensionValueIDs: [VAL_NEW, VAL_ALPHA] };
    // b: another value. c: one tag short. d: another account. e: untagged. a: listed once for two lines.
    expect(EntriesNettedIntoLine(lines, tags, focus)).toEqual(['entry-a']);
  });

  it('matches an untagged summary line to untagged lines only', () => {
    expect(EntriesNettedIntoLine(lines, tags, { GLAccountID: ACCOUNT_DEFERRED, DimensionValueIDs: [] })).toEqual(['entry-e']);
  });
});

describe('ID list filters', () => {
  it('accepts plain UUIDs only, since IDs are written into filter text', () => {
    expect(AllUuids([ACCOUNT_DEFERRED, VAL_NEW])).toBe(true);
    expect(AllUuids([ACCOUNT_DEFERRED, "x' OR 1=1 --"])).toBe(false);
  });

  it('splits a long ID list into several IN filters', () => {
    expect(IdInFilters('JournalEntryID', [VAL_ALPHA, VAL_NEW, VAL_RENEWAL], 2)).toEqual([
      `JournalEntryID IN ('${VAL_ALPHA}','${VAL_NEW}')`, `JournalEntryID IN ('${VAL_RENEWAL}')`,
    ]);
    expect(IdInFilters('JournalEntryID', [])).toEqual([]);
  });

  it('refuses to write anything but a UUID into a filter, whoever the caller is', () => {
    expect(() => IdInFilters('JournalEntryID', [VAL_ALPHA, "x' OR 1=1 --"])).toThrow('is not a UUID');
  });
});

describe('reads that must come back whole', () => {
  const read = (rows: number, total: number) => ({ Success: true, Results: Array.from({ length: rows }, (_, i) => ({ ID: String(i) })), TotalRowCount: total, ErrorMessage: '' });

  it('owes nothing when every read returned all it matched', () => {
    expect(RemainingPages([read(2, 2), read(1, 1)])).toEqual([]);
    expect(CollectPages([read(2, 2), read(1, 1)], [], 'entries')).toMatchObject({ Error: null, Rows: { length: 3 } });
  });

  it('owes a page per limit of rows a read matched and did not return, and none for an empty read', () => {
    const first = [read(2, 2), read(BATCH_FORM_READ_LIMIT, BATCH_FORM_READ_LIMIT * 2 + 5), read(0, 0)];
    expect(RemainingPages(first)).toEqual([
      { Index: 1, StartRow: BATCH_FORM_READ_LIMIT },
      { Index: 1, StartRow: BATCH_FORM_READ_LIMIT * 2 },
    ]);
  });

  it('steps by what the first read returned, so a server that caps a page lower leaves no gap', () => {
    expect(RemainingPages([read(500, 1600)])).toEqual([
      { Index: 0, StartRow: 500 }, { Index: 0, StartRow: 1000 }, { Index: 0, StartRow: 1500 },
    ]);
  });

  it('joins the pages once they add up to the rows matched', () => {
    const first = [read(BATCH_FORM_READ_LIMIT, BATCH_FORM_READ_LIMIT + 3)];
    const collected = CollectPages(first, [read(3, BATCH_FORM_READ_LIMIT + 3)], 'entry lines');
    expect(collected.Error).toBeNull();
    expect(collected.Rows).toHaveLength(BATCH_FORM_READ_LIMIT + 3);
  });

  it('refuses rows that do not add up to the rows matched, instead of totalling or exporting part of them', () => {
    const collected = CollectPages([read(BATCH_FORM_READ_LIMIT, BATCH_FORM_READ_LIMIT + 3)], [read(2, BATCH_FORM_READ_LIMIT + 3)], 'entry lines');
    expect(collected.Rows).toEqual([]);
    expect(collected.Error).toBe('Not every one of the entry lines could be read (1,002 of 1,003). Try again.');
  });

  it('passes on the message of a read that failed', () => {
    const failed = { ...read(0, 0), Success: false, ErrorMessage: 'No read permission' };
    expect(CollectPages([read(1, 1), failed], [], 'entries')).toEqual({ Rows: [], Error: 'No read permission' });
  });

  it('sizes a tag read so one tag per dimension usually fits, and never names a long ID list', () => {
    expect(TagChunkSize(8) * 8).toBeLessThanOrEqual(BATCH_FORM_READ_LIMIT);
    expect(TagChunkSize(3) * 3).toBeLessThanOrEqual(BATCH_FORM_READ_LIMIT);
    expect(TagChunkSize(1)).toBe(400);
    expect(TagChunkSize(0)).toBe(400);
  });
});

describe('AggregateText', () => {
  it('reads the count and sum the API sends as strings', () => {
    expect(Number(AggregateText('3413'))).toBe(3413);
    expect(Number(AggregateText('116082.5'))).toBe(116082.5);
    expect(AggregateText(140)).toBe('140');
  });

  it('takes the JSON quotes off a date', () => {
    expect(AggregateText('"2026-02-01T00:00:00.000Z"')).toBe('2026-02-01T00:00:00.000Z');
    expect(AggregateText(new Date('2026-02-01T00:00:00.000Z'))).toBe('2026-02-01T00:00:00.000Z');
  });

  it('has nothing for an aggregate over no rows', () => {
    expect(AggregateText(null)).toBeNull();
    expect(AggregateText(undefined)).toBeNull();
    expect(AggregateText('null')).toBeNull();
    expect(AggregateText('')).toBeNull();
  });
});

describe('EntrySearchFilter', () => {
  it('adds nothing for an empty box', () => {
    expect(EntrySearchFilter('   ')).toBe('');
  });

  it('searches the entry number and the description', () => {
    expect(EntrySearchFilter(' renewal ')).toBe(" AND (EntryNumber LIKE '%renewal%' OR Description LIKE '%renewal%')");
  });

  it('keeps a quote inside the literal', () => {
    expect(EntrySearchFilter("o'brien")).toContain("'%o''brien%'");
  });

  it('never sends a backslash, which the API refuses in a client filter', () => {
    const filter = EntrySearchFilter('50\\% off');
    expect(filter).not.toContain('\\');
    expect(filter).not.toContain('ESCAPE');
    expect(filter).toContain("'%50% off%'");
  });
});

describe('sorting', () => {
  it('starts a new column ascending and flips the same column', () => {
    expect(NextSort(null, 'amount')).toEqual({ Key: 'amount', Direction: 'asc' });
    expect(NextSort({ Key: 'amount', Direction: 'asc' }, 'amount')).toEqual({ Key: 'amount', Direction: 'desc' });
    expect(NextSort({ Key: 'amount', Direction: 'desc' }, 'date')).toEqual({ Key: 'date', Direction: 'asc' });
  });

  it('keeps empty values last in both directions, and numbers in number order', () => {
    const rows = [{ v: 10 }, { v: null }, { v: 9 }];
    expect(SortRows(rows, (r) => r.v, 'asc').map((r) => r.v)).toEqual([9, 10, null]);
    expect(SortRows(rows, (r) => r.v, 'desc').map((r) => r.v)).toEqual([10, 9, null]);
  });

  it('orders the view by the clicked column, with the entry number to break ties', () => {
    expect(EntryOrderBy({ Key: 'entry', Direction: 'desc' })).toBe('EntryNumber DESC');
    expect(EntryOrderBy({ Key: 'date', Direction: 'asc' })).toBe('EffectiveDate ASC, EntryNumber ASC');
    expect(EntryOrderBy({ Key: 'source', Direction: 'desc' })).toBe('LinkedEntity DESC, EntryNumber ASC');
  });

  it('sorts entries held in memory the way the view would, and totals them', () => {
    const entry = (n: string, date: string, amount: number): BatchEntryRow => ({
      ID: n, EntryNumber: n, EntryType: null, EffectiveDate: date, Description: null, TotalDebitAmount: amount, LinkedEntity: null, LinkedRecordID: null,
    });
    const rows = [entry('JE-3', '2026-02-01', 5), entry('JE-1', '2026-04-01', 5), entry('JE-2', '2026-03-01', 20)];
    expect(SortEntries(rows, { Key: 'entry', Direction: 'asc' }).map((r) => r.EntryNumber)).toEqual(['JE-1', 'JE-2', 'JE-3']);
    expect(SortEntries(rows, { Key: 'amount', Direction: 'desc' }).map((r) => r.EntryNumber)).toEqual(['JE-2', 'JE-1', 'JE-3']);
    expect(SortEntries(rows, { Key: 'date', Direction: 'asc' }).map((r) => r.EntryNumber)).toEqual(['JE-3', 'JE-2', 'JE-1']);
    expect(EntryTotalsOf(rows)).toEqual({ Amount: 30, FirstDate: '2026-02-01T00:00:00.000Z', LastDate: '2026-04-01T00:00:00.000Z' });
  });
});

describe('ToCsv', () => {
  it('quotes commas, quotes and line breaks, and leaves numbers plain', () => {
    expect(ToCsv(['Entry', 'Amount', 'Memo'], [['JE-1', 1234.5, 'Renewal, "gold"\nyear 2'], ['JE-2', null, undefined]]))
      .toBe('Entry,Amount,Memo\r\nJE-1,1234.5,"Renewal, ""gold""\nyear 2"\r\nJE-2,,\r\n');
  });

  it('writes text a spreadsheet would run as a formula as text, and leaves a negative amount an amount', () => {
    expect(ToCsv(['Memo', 'Net'], [['=HYPERLINK("http://example.test","x")', -12.5], ['+1', 0], ['-2', 1], ['@sum', 2], ['Plain = text', 3]]))
      .toBe('Memo,Net\r\n"\'=HYPERLINK(""http://example.test"",""x"")",-12.5\r\n\'+1,0\r\n\'-2,1\r\n\'@sum,2\r\nPlain = text,3\r\n');
  });

  it('says where an entry came from when its source record has no label', () => {
    expect(UnlabelledSourceText({ LinkedEntity: null, LinkedRecordID: null })).toBe('Manual');
    expect(UnlabelledSourceText({ LinkedEntity: 'MJ_BizApps_Orders: Payment Lines', LinkedRecordID: 'x' })).toBe('Payment Lines');
    expect(UnlabelledSourceText({ LinkedEntity: null, LinkedRecordID: 'x' })).toBe('Source record');
  });

  it('names the file for the batch', () => {
    expect(BatchExportFileName('BATCH-000014', 'source-entries')).toBe('BATCH-000014-source-entries.csv');
    expect(BatchExportFileName(null, 'summary entry')).toBe('batch-summary-entry.csv');
  });
});
