import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { RunView, type RunViewParams, type RunViewResult } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { NavigationService } from '@memberjunction/ng-shared';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { CustomFormsModule, LoadJournalEntryFormPanels } from '../custom-forms.module';
import { JournalEntryBatchJournalComponent, JournalEntryBatchJournalPanel } from './journal-entry-batch-journal.panel';
import type { JournalReferenceLookup } from './journal-entry-batch-form.model';
import { viewResult } from '../../../__tests__/support/business-clock';
import {
    assignPanelRecordFields,
    AuthenticatedPanelTestProvider,
    buildPanelEntityInfo,
    createPanelTestUser,
    installTypedPanelProvider,
} from '../../../__tests__/support/form-panel-test-stubs';

const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';
const JE_ENTITY = 'MJ_BizApps_Accounting: Journal Entries';
const LINE_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Lines';
const TAG_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Line Dimensions';

const BATCH_FIELDS = [
    'ID', 'JournalEntryBatchNumber', 'Status', 'TargetSystem', 'SummaryJournalEntryID', 'TotalEntries', 'TotalDebits', 'TotalCredits',
    'PostingDate', 'BatchedAt', 'ApprovalTaskID', 'ApprovalTaskRaisedAt', 'ApprovedAt', 'ApprovedContentHash', 'SentAt', 'SendAttemptCount',
    'PostedAt', 'ExternalJournalEntryBatchRef', 'ERPNotPostedConfirmedAt', 'ERPNotPostedBasis', 'SealMismatchDetectedAt',
    'CancelledAt', 'CancelReason', 'ArchivedAt', 'ArchiveReason', 'ErrorMessage',
];
const BATCH_ID = '22222222-2222-4222-8222-222222222222';
const SUMMARY_ID = '33333333-3333-4333-8333-333333333333';
const ACCOUNT_DEFERRED = '10000000-0000-4000-8000-000000000001';
const ACCOUNT_REVENUE = '10000000-0000-4000-8000-000000000002';
const DIM_VENTURE = '20000000-0000-4000-8000-000000000001';
const DIM_ARR = '20000000-0000-4000-8000-000000000002';
const VAL_ALPHA = '30000000-0000-4000-8000-000000000001';
const VAL_NEW = '30000000-0000-4000-8000-000000000002';
const VAL_RENEWAL = '30000000-0000-4000-8000-000000000003';
const LINE_1 = '40000000-0000-4000-8000-000000000001';
const LINE_2 = '40000000-0000-4000-8000-000000000002';
const LINE_3 = '40000000-0000-4000-8000-000000000003';
const ENTRY_A = '50000000-0000-4000-8000-00000000000a';
const ENTRY_B = '50000000-0000-4000-8000-00000000000b';
const ENTRY_A_LINE = '60000000-0000-4000-8000-00000000000a';
const ENTRY_B_LINE = '60000000-0000-4000-8000-00000000000b';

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

vi.mock('./journal-entry-batch-form.data', async (importOriginal) => {
    const actual = await importOriginal<typeof import('./journal-entry-batch-form.data')>();
    return { ...actual, LoadJournalReferenceLookup: vi.fn(async () => lookup), DownloadCsvFile: downloadCsv };
});

type Row = Record<string, string | number | null>;

/** Every ORDER BY sent for the entries list, and every file handed to the browser. */
const orderBys: string[] = [];
const downloadCsv = vi.hoisted(() => vi.fn<(fileName: string, csv: string) => void>());

const tag = (line: string, dimension: string, value: string): Row => ({ JournalEntryLineID: line, DimensionID: dimension, DimensionValueID: value });

/** Two debit lines on one account that differ only by ARR-Type, and the credit that balances them. */
const SUMMARY_LINES: Row[] = [
    { ID: LINE_1, JournalEntryID: SUMMARY_ID, LineNumber: 1, GLAccountID: ACCOUNT_DEFERRED, DebitAmount: 100, CreditAmount: null, Description: 'Netted from 1 source line(s)' },
    { ID: LINE_2, JournalEntryID: SUMMARY_ID, LineNumber: 2, GLAccountID: ACCOUNT_DEFERRED, DebitAmount: 40, CreditAmount: null, Description: null },
    { ID: LINE_3, JournalEntryID: SUMMARY_ID, LineNumber: 3, GLAccountID: ACCOUNT_REVENUE, DebitAmount: null, CreditAmount: 140, Description: null },
];
const TAGS: Row[] = [
    tag(LINE_1, DIM_VENTURE, VAL_ALPHA), tag(LINE_1, DIM_ARR, VAL_RENEWAL),
    tag(LINE_2, DIM_VENTURE, VAL_ALPHA), tag(LINE_2, DIM_ARR, VAL_NEW),
    tag(ENTRY_A_LINE, DIM_VENTURE, VAL_ALPHA), tag(ENTRY_A_LINE, DIM_ARR, VAL_RENEWAL),
    tag(ENTRY_B_LINE, DIM_VENTURE, VAL_ALPHA), tag(ENTRY_B_LINE, DIM_ARR, VAL_NEW),
];
const MEMBER_LINES: Row[] = [
    { ID: ENTRY_A_LINE, JournalEntryID: ENTRY_A, LineNumber: 1, GLAccountID: ACCOUNT_DEFERRED, DebitAmount: 100, CreditAmount: null },
    { ID: ENTRY_B_LINE, JournalEntryID: ENTRY_B, LineNumber: 1, GLAccountID: ACCOUNT_DEFERRED, DebitAmount: null, CreditAmount: 40 },
];
const MEMBERS: Row[] = [
    { ID: ENTRY_A, EntryNumber: 'JE-2026-000001', EntryType: 'Revenue Recognition', EffectiveDate: '2026-02-01', Description: 'Renewal recognition', TotalDebitAmount: 100, LinkedEntity: null, LinkedRecordID: null },
    { ID: ENTRY_B, EntryNumber: 'JE-2026-000002', EntryType: 'Revenue Recognition', EffectiveDate: '2026-04-01', Description: 'New recognition', TotalDebitAmount: 40, LinkedEntity: null, LinkedRecordID: null },
];

/**
 * Answers each read the way the views would, from the fixed rows above; every filter sent is kept.
 * Aggregates come back the way the API sends them: numbers as strings, dates as quoted strings.
 */
function answer(params: RunViewParams, filters: string[]): RunViewResult<Row> {
    // One read returns a page: at most 1,000 rows from its offset, with the count of all that match.
    const all = answerAll(params, filters);
    const start = params.StartRow ?? 0;
    const page = (all.Results ?? []).slice(start, start + Math.min(params.MaxRows ?? 1000, 1000));
    return { ...all, Results: page, RowCount: page.length };
}

/** The batch's members for the test in hand. One test swaps in more than a read returns. */
let members: Row[] = [];

function answerAll(params: RunViewParams, filters: string[]): RunViewResult<Row> {
    const filter = typeof params.ExtraFilter === 'string' ? params.ExtraFilter : '';
    filters.push(`${params.EntityName} | ${filter}`);
    if (params.EntityName === JE_ENTITY && typeof params.OrderBy === 'string') orderBys.push(params.OrderBy);
    const named = (rows: Row[], field: string) => rows.filter((r) => filter.includes(String(r[field])));
    if (params.EntityName === TAG_ENTITY) return viewResult(named(TAGS, 'JournalEntryLineID'));
    if (params.EntityName === LINE_ENTITY) {
        return filter.includes(`JournalEntryID='${SUMMARY_ID}'`) ? viewResult(SUMMARY_LINES) : viewResult(named(MEMBER_LINES, 'JournalEntryID'));
    }
    if (filter === `ID='${SUMMARY_ID}'`) {
        return viewResult([{ ID: SUMMARY_ID, EntryNumber: 'JE-2026-000099', Status: 'Batched', EffectiveDate: '2026-03-02', GLReferenceID: null }]);
    }
    if (filter.startsWith('ID IN')) return viewResult(named(members, 'ID'));
    const result = viewResult(members);
    return params.Aggregates
        ? {
            ...result,
            AggregateResults: [
                { expression: 'COUNT(*)', alias: 'Entries', value: '2' },
                { expression: 'SUM(TotalDebitAmount)', alias: 'Amount', value: '140' },
                { expression: 'MIN(EffectiveDate)', alias: 'FirstDate', value: '"2026-02-01T00:00:00.000Z"' },
                { expression: 'MAX(EffectiveDate)', alias: 'LastDate', value: '"2026-04-01T00:00:00.000Z"' },
            ],
        }
        : result;
}

describe('JournalEntryBatchJournalPanel (DOM + ClassFactory + ui-primitives-core)', () => {
    const filters: string[] = [];
    const openRecord = vi.fn();

    beforeEach(async () => {
        members = MEMBERS;
        LoadJournalEntryFormPanels();
        void JournalEntryBatchJournalPanel;
        filters.length = 0;
        openRecord.mockClear();
        installTypedPanelProvider(new AuthenticatedPanelTestProvider([buildPanelEntityInfo(BATCH_ENTITY, BATCH_FIELDS)], createPanelTestUser()));
        vi.spyOn(RunView.prototype, 'RunView').mockImplementation(async (params: RunViewParams) => answer(params, filters));
        vi.spyOn(RunView.prototype, 'RunViews').mockImplementation(async (params: RunViewParams[]) => params.map((p) => answer(p, filters)));
        await TestBed.configureTestingModule({
            imports: [CustomFormsModule],
            providers: [{ provide: NavigationService, useValue: { OpenEntityRecord: openRecord, OpenNavItemByName: vi.fn(async () => undefined) } }],
        }).compileComponents();
    });

    async function batchWith(fields: Partial<mjBizAppsAccountingJournalEntryBatchEntity>): Promise<mjBizAppsAccountingJournalEntryBatchEntity> {
        const provider = new AuthenticatedPanelTestProvider([buildPanelEntityInfo(BATCH_ENTITY, BATCH_FIELDS)], createPanelTestUser());
        const batch = await provider.GetEntityObject<mjBizAppsAccountingJournalEntryBatchEntity>(BATCH_ENTITY);
        batch.NewRecord();
        assignPanelRecordFields(batch, {
            ID: BATCH_ID, JournalEntryBatchNumber: 'BATCH-000014', TargetSystem: 'BusinessCentral', Status: 'Pending',
            SummaryJournalEntryID: SUMMARY_ID, TotalEntries: 2, TotalDebits: 140, TotalCredits: 140, SendAttemptCount: 0,
            PostingDate: new Date('2026-03-02T00:00:00Z'), BatchedAt: new Date('2026-03-02T15:00:00Z'), BatchedByUser: 'Builder',
            ApprovalTaskID: null, ApprovalTaskRaisedAt: null, ApprovalTask: null, ApprovedAt: null, ApprovedByUser: null, ApprovedContentHash: null,
            SentAt: null, SentByUser: null, PostedAt: null, ExternalJournalEntryBatchRef: null,
            ERPNotPostedConfirmedAt: null, ERPNotPostedConfirmedByUser: null, ERPNotPostedBasis: null, SealMismatchDetectedAt: null,
            CancelledAt: null, CancelledByUser: null, CancelReason: null, ArchivedAt: null, ArchivedByUser: null, ArchiveReason: null, ErrorMessage: null,
            ...fields,
        });
        vi.spyOn(batch, 'IsSaved', 'get').mockReturnValue(true);
        return batch;
    }

    async function settle(fixture: ComponentFixture<JournalEntryBatchJournalComponent>): Promise<void> {
        for (let i = 0; i < 6; i++) {
            fixture.detectChanges();
            await fixture.whenStable();
            await new Promise((resolve) => setTimeout(resolve, 0));
        }
        fixture.detectChanges();
    }

    async function render(batch: mjBizAppsAccountingJournalEntryBatchEntity): Promise<ComponentFixture<JournalEntryBatchJournalComponent>> {
        const fixture = TestBed.createComponent(JournalEntryBatchJournalComponent);
        fixture.componentRef.setInput('Record', batch);
        await settle(fixture);
        return fixture;
    }

    const cellText = (row: Element): string[] => Array.from(row.querySelectorAll('td')).map((td) => (td.textContent ?? '').replace(/\s+/g, ' ').trim());
    const journalRows = (el: HTMLElement): string[][] => Array.from(el.querySelectorAll('table[aria-label="Journal entry lines"] tbody tr')).map(cellText);
    const entryNumbers = (el: HTMLElement): string[] =>
        Array.from(el.querySelectorAll('table[aria-label="Source entries"] tbody tr:not(.mja-bf-detail) > td:nth-child(2)')).map((td) => td.textContent?.trim() ?? '');

    it('stands in for the four generated field sections and the generated entries grid', () => {
        const reg = MJGlobal.Instance.ClassFactory.GetRegistration(BaseFormPanel, 'form-panel:JournalEntryBatches:journal');
        expect(reg?.SubClass).toBe(JournalEntryBatchJournalPanel);
        expect(reg?.Metadata).toMatchObject({
            entity: BATCH_ENTITY, slot: 'before-fields', contributionKey: 'journal', presentation: 'bare',
            replacesSectionKeys: ['batchDetails', 'statusAndLifecycle', 'financialSummary', 'approvalAndDispatch', 'mJBizAppsAccountingJournalEntries'],
        });
        expect(MJGlobal.Instance.ClassFactory.GetRegistration(BaseFormPanel, 'form-panel:JournalEntryBatches:overview')).toBeFalsy();
    });

    it('shows the journal entry being posted, with a column per dimension and computed totals', async () => {
        const el = (await render(await batchWith({}))).nativeElement as HTMLElement;
        expect(el.querySelector('mj-surface.mja-bf')).not.toBeNull();
        const headings = Array.from(el.querySelectorAll('table[aria-label="Journal entry lines"] thead th')).map((th) => th.textContent?.trim());
        expect(headings).toEqual(['#', 'Account', 'VENTURE', 'ARR-TYPE', 'Debit', 'Credit']);
        expect(journalRows(el)).toEqual([
            ['1', '2100 Deferred Revenue Netted from 1 source line(s)', 'ALPHA', 'RENEWAL', '100.00', ''],
            ['2', '2100 Deferred Revenue', 'ALPHA', 'NEW', '40.00', ''],
            ['3', '4100 Revenue', '', '', '', '140.00'],
        ]);
        expect(cellText(el.querySelector('table[aria-label="Journal entry lines"] tfoot tr') as Element)).toEqual(['Total', '140.00', '140.00']);
        expect(el.querySelector('.mja-bf__journal mj-badge')?.textContent?.trim()).toBe('Balanced');
        expect(el.textContent).toContain('JE-2026-000099');
        expect(el.textContent).toContain('Dated 03/02/2026');
    });

    it('reads tags by line ID, never with a subquery', async () => {
        await render(await batchWith({}));
        expect(filters.some((f) => f.startsWith(TAG_ENTITY) && f.includes(`JournalEntryLineID IN ('${LINE_1}'`))).toBe(true);
        expect(filters.filter((f) => /SELECT/i.test(f))).toEqual([]);
    });

    it('says the lines are out of balance, and that they disagree with the totals the batch stores', async () => {
        const el = (await render(await batchWith({ TotalDebits: 175, TotalCredits: 175 }))).nativeElement as HTMLElement;
        expect(el.querySelector('.mja-bf-note--warning')?.textContent).toContain('The batch records 175.00 and 175.00');
    });

    it('lists only the timeline steps the batch has a time for', async () => {
        const el = (await render(await batchWith({
            Status: 'Archived', ArchivedAt: new Date('2026-03-02T15:00:12Z'), ArchivedByUser: 'Finance', ArchiveReason: 'Booked another way',
        }))).nativeElement as HTMLElement;
        const labels = Array.from(el.querySelectorAll('.mja-bf-tl__label')).map((n) => n.textContent?.trim());
        expect(labels).toEqual(['Built', 'Archived']);
        expect(el.querySelector('.mja-bf-tl')?.textContent).toContain('by Finance');
        expect(el.querySelector('.mja-bf-tl')?.textContent).toContain('Booked another way');
    });

    it('lists the source entries without the summary entry, with their total and date range', async () => {
        const el = (await render(await batchWith({}))).nativeElement as HTMLElement;
        expect(filters).toContain(`${JE_ENTITY} | JournalEntryBatchID='${BATCH_ID}' AND ID<>'${SUMMARY_ID}'`);
        expect(entryNumbers(el)).toEqual(['JE-2026-000001', 'JE-2026-000002']);
        const first = cellText(el.querySelector('table[aria-label="Source entries"] tbody tr') as Element);
        expect(first).toEqual(['', 'JE-2026-000001', '02/01/2026', '100.00', 'Revenue Recognition', 'Manual', 'Renewal recognition']);
        expect(el.textContent).toContain('2 entries');
        expect(el.textContent).toContain('Effective 02/01/2026 to 04/01/2026');
        expect(cellText(el.querySelector('table[aria-label="Source entries"] tfoot tr') as Element)).toEqual(['Total of 2 entries', '$140.00', '']);
    });

    it('narrows the entries to the ones netted into a picked line, and back again', async () => {
        const fixture = await render(await batchWith({}));
        const el = fixture.nativeElement as HTMLElement;
        const lineRows = el.querySelectorAll<HTMLElement>('table[aria-label="Journal entry lines"] tbody tr');
        lineRows[1].click();
        await settle(fixture);
        expect(entryNumbers(el)).toEqual(['JE-2026-000002']);
        expect(el.textContent).toContain('Netted into 2100 · ALPHA · NEW');
        expect(filters.some((f) => f.startsWith(LINE_ENTITY) && f.includes(`GLAccountID='${ACCOUNT_DEFERRED}' AND JournalEntryID IN (`))).toBe(true);

        const showAll = Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes('Show all entries'));
        showAll?.click();
        await settle(fixture);
        expect(entryNumbers(el)).toEqual(['JE-2026-000001', 'JE-2026-000002']);
    });

    it('sorts the whole entries list on the server, and flips on a second click', async () => {
        const fixture = await render(await batchWith({}));
        const el = fixture.nativeElement as HTMLElement;
        const header = (label: string) => Array.from(el.querySelectorAll<HTMLElement>('table[aria-label="Source entries"] thead button')).find((b) => b.textContent?.trim() === label) as HTMLElement;
        orderBys.length = 0;
        header('Amount').click();
        await settle(fixture);
        header('Amount').click();
        await settle(fixture);
        expect(orderBys).toEqual(['TotalDebitAmount ASC, EntryNumber ASC', 'TotalDebitAmount DESC, EntryNumber ASC']);
        expect(header('Amount').closest('th')?.getAttribute('aria-sort')).toBe('descending');
    });

    it('sorts the summary lines in place', async () => {
        const fixture = await render(await batchWith({}));
        const el = fixture.nativeElement as HTMLElement;
        const debit = Array.from(el.querySelectorAll<HTMLElement>('table[aria-label="Journal entry lines"] thead button')).find((b) => b.textContent?.trim() === 'Debit') as HTMLElement;
        debit.click();
        await settle(fixture);
        expect(journalRows(el).map((row) => row[0])).toEqual(['2', '1', '3']);
    });

    it('opens a source entry to show its lines: account, dimension values, debit, credit and net', async () => {
        const fixture = await render(await batchWith({}));
        const el = fixture.nativeElement as HTMLElement;
        expect(el.querySelector('table[aria-label="Lines of JE-2026-000002"]')).toBeNull();
        el.querySelectorAll<HTMLElement>('button.mja-bf-toggle')[1].click();
        await settle(fixture);
        const inner = el.querySelector('table[aria-label="Lines of JE-2026-000002"]') as HTMLElement;
        expect(Array.from(inner.querySelectorAll('thead th')).map((th) => th.textContent?.trim())).toEqual(['Account', 'VENTURE', 'ARR-TYPE', 'Debit', 'Credit', 'Net']);
        // `:scope`, because the inner table sits inside the outer table's tbody.
        expect(cellText(inner.querySelector(':scope > tbody > tr') as Element)).toEqual(['2100 Deferred Revenue', 'ALPHA', 'NEW', '', '40.00', '-40.00']);
    });

    it('exports the summary lines, every entry and every entry line as CSV files named for the batch', async () => {
        const fixture = await render(await batchWith({}));
        const el = fixture.nativeElement as HTMLElement;
        downloadCsv.mockClear();
        const button = (label: string) => Array.from(el.querySelectorAll<HTMLElement>('button')).find((b) => b.textContent?.trim() === label) as HTMLElement;
        for (const label of ['Export', 'Export entries', 'Export lines']) {
            button(label).click();
            await settle(fixture);
        }
        const files = new Map(downloadCsv.mock.calls.map(([name, csv]) => [name, csv.trim().split('\r\n')]));
        expect(files.get('BATCH-000014-summary-entry.csv')?.[0]).toBe('Line,Account code,Account,VENTURE,ARR-TYPE,Debit,Credit,Net,Description');
        expect(files.get('BATCH-000014-summary-entry.csv')).toHaveLength(4);
        expect(files.get('BATCH-000014-source-entries.csv')).toEqual([
            'Entry,Effective date,Amount,Type,Source,Memo',
            'JE-2026-000001,02/01/2026,100,Revenue Recognition,Manual,Renewal recognition',
            'JE-2026-000002,04/01/2026,40,Revenue Recognition,Manual,New recognition',
        ]);
        expect(files.get('BATCH-000014-source-entry-lines.csv')).toEqual([
            'Entry,Effective date,Type,Source,Line,Account code,Account,VENTURE,ARR-TYPE,Debit,Credit,Net,Line memo',
            'JE-2026-000001,02/01/2026,Revenue Recognition,Manual,1,2100,Deferred Revenue,ALPHA,RENEWAL,100,,100,',
            'JE-2026-000002,04/01/2026,Revenue Recognition,Manual,1,2100,Deferred Revenue,ALPHA,NEW,,40,-40,',
        ]);
    });

    it('exports every entry of a batch with more entries than one read returns', async () => {
        members = Array.from({ length: 1200 }, (_, i) => ({
            ...MEMBERS[0], ID: `30000000-0000-4000-8000-${String(i).padStart(12, '0')}`, EntryNumber: `JE-2026-${String(i + 1).padStart(6, '0')}`,
        }));
        const fixture = await render(await batchWith({}));
        const el = fixture.nativeElement as HTMLElement;
        downloadCsv.mockClear();
        (Array.from(el.querySelectorAll<HTMLElement>('button')).find((b) => b.textContent?.trim() === 'Export entries') as HTMLElement).click();
        await settle(fixture);
        const rows = String(downloadCsv.mock.calls[0][1]).trim().split('\r\n');
        expect(rows).toHaveLength(1201);
        expect(rows[1200]).toContain('JE-2026-001200');
    });

    it('opens the summary entry and a source entry', async () => {
        const el = (await render(await batchWith({}))).nativeElement as HTMLElement;
        const link = (text: string) => Array.from(el.querySelectorAll('button.mja-bf-link')).find((b) => b.textContent?.trim() === text) as HTMLElement;
        link('JE-2026-000099').click();
        link('JE-2026-000001').click();
        expect(openRecord.mock.calls.map((call) => String(call[1].KeyValuePairs[0].Value))).toEqual([SUMMARY_ID, ENTRY_A]);
    });

    it('explains a cancelled batch, which keeps no summary entry, and reads no summary lines for it', async () => {
        const el = (await render(await batchWith({ Status: 'Cancelled', SummaryJournalEntryID: null }))).nativeElement as HTMLElement;
        expect(el.querySelector('.mja-bf-empty')?.textContent).toContain('This batch was cancelled');
        expect(filters.filter((f) => f.startsWith(LINE_ENTITY) && f.includes("JournalEntryID='"))).toEqual([]);
    });

    it('reads the source entries again when a cancel or reject clears the batch summary entry', async () => {
        const batch = await batchWith({});
        const fixture = await render(batch);
        const el = fixture.nativeElement as HTMLElement;
        expect(entryNumbers(el)).toEqual(['JE-2026-000001', 'JE-2026-000002']);

        // The server cancelled the batch: no summary entry, and its entries are detached.
        members = [];
        assignPanelRecordFields(batch, { Status: 'Cancelled', SummaryJournalEntryID: null });
        await fixture.componentInstance.Load();
        await settle(fixture);

        expect(entryNumbers(el)).toEqual([]);
    });

    it('shows a read that failed instead of an empty journal', async () => {
        vi.spyOn(RunView.prototype, 'RunViews').mockResolvedValue([
            { ...viewResult<Row>([]), Success: false, ErrorMessage: 'Permission denied loading the entry' },
            viewResult<Row>([]),
        ]);
        const el = (await render(await batchWith({}))).nativeElement as HTMLElement;
        expect(el.querySelector('[role="alert"]')?.textContent).toContain('Permission denied loading the entry');
    });
});
