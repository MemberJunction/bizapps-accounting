import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { IMetadataProvider, Metadata, RunView, RunViewParams, RunViewResult, UserInfo } from '@memberjunction/core';
import { MJFormPresenterService } from '@memberjunction/ng-base-forms';
import { viewResult } from '../../../__tests__/support/business-clock';
import type { JournalReferenceLookup } from '../form-panels/journal-entry-batch-form.model';
import type { JournalEntrySource, JournalEntrySourceRow } from '../shared/je-source';
import type { PreviewEntryWire } from '../JournalEntryBatchDispatch/journal-entry-batch-dispatch.client';
import { ToggleEntrySelection, ALL_ENTRIES } from '../shared/entry-selection';
import { EntryTypeOptions } from './accounting-batches.model';
import { BuildBatchCandidatesComponent } from './build-batch-candidates.component';

/**
 * The Build Batch dialog's pending entries: a Source column that opens the source record, rows that
 * open to the entry's own lines with their dimension values, sortable columns and a CSV export.
 */
const JE_ENTITY = 'MJ_BizApps_Accounting: Journal Entries';
const LINE_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Lines';
const ORDER_ENTITY = 'Test Orders';

const ENTRY_1 = '50000000-0000-4000-8000-000000000001';
const ENTRY_2 = '50000000-0000-4000-8000-000000000002';
const ORDER_ID = '70000000-0000-4000-8000-000000000001';
const LINE_DEBIT = '60000000-0000-4000-8000-000000000001';
const LINE_CREDIT = '60000000-0000-4000-8000-000000000002';
const ACCOUNT_RECEIVABLE = '10000000-0000-4000-8000-000000000001';
const ACCOUNT_DEFERRED = '10000000-0000-4000-8000-000000000002';
const DIM_VENTURE = '20000000-0000-4000-8000-000000000001';
const VAL_ALPHA = '30000000-0000-4000-8000-000000000001';

type Row = Record<string, string | number | null>;

const lookup: JournalReferenceLookup = {
  Account: (id) => ({ [ACCOUNT_RECEIVABLE]: { Code: '1200', Name: 'Accounts Receivable' }, [ACCOUNT_DEFERRED]: { Code: '2100', Name: 'Deferred Revenue' } })[id],
  Dimension: (id) => ({ [DIM_VENTURE]: { Code: 'VENTURE', Name: 'Venture', DisplayOrder: 1 } })[id],
  DimensionValue: (id) => ({ [VAL_ALPHA]: { Code: 'ALPHA', Name: 'Alpha' } })[id],
};

const downloadCsv = vi.hoisted(() => vi.fn<(fileName: string, csv: string) => void>());
vi.mock('../form-panels/journal-entry-batch-form.data', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../form-panels/journal-entry-batch-form.data')>();
  return { ...actual, LoadJournalReferenceLookup: vi.fn(async () => lookup), DownloadCsvFile: downloadCsv };
});

// The names of source records are read per linked entity; that read has its own spec (je-source.test.ts).
vi.mock('../shared/je-source', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../shared/je-source')>();
  return {
    ...actual,
    LoadJournalEntrySources: vi.fn(async (_provider: IMetadataProvider, rows: readonly JournalEntrySourceRow[]) => {
      const sources = new Map<string, JournalEntrySource>();
      for (const row of rows) {
        if (row.LinkedEntity && row.LinkedRecordID) {
          sources.set(row.ID, { EntityName: row.LinkedEntity, RecordID: row.LinkedRecordID, RecordName: 'Test Order Lines · ORD-TEST-1', RecordNumber: 'ORD-TEST-1', EntityLabel: 'Test Order Lines' });
        }
      }
      return sources;
    }),
  };
});

const ENTRIES: PreviewEntryWire[] = [
  { ID: ENTRY_1, EntryNumber: 'JE-0001', EffectiveDate: '2026-08-03T00:00:00.000Z', EntryTypeCode: 'OrderBooking', CompanyID: 'co', Description: 'Annual plan', Amount: 1200 },
  { ID: ENTRY_2, EntryNumber: 'JE-0002', EffectiveDate: '2026-07-01T00:00:00.000Z', EntryTypeCode: 'Manual', CompanyID: 'co', Description: null, Amount: 50 },
];

/** Every read sent, by entity, and the views' answers. */
let reads: RunViewParams[];

function answer(params: RunViewParams): RunViewResult<Row> {
  reads.push(params);
  if (params.EntityName === JE_ENTITY) {
    return viewResult<Row>([
      // The view returns IDs in the database's case, not the preview's.
      { ID: ENTRY_1.toUpperCase(), LinkedEntity: ORDER_ENTITY, LinkedRecordID: ORDER_ID },
      { ID: ENTRY_2.toUpperCase(), LinkedEntity: null, LinkedRecordID: null },
    ]);
  }
  if (params.EntityName === LINE_ENTITY) {
    return viewResult<Row>([
      { ID: LINE_DEBIT, JournalEntryID: ENTRY_1, LineNumber: 1, GLAccountID: ACCOUNT_RECEIVABLE, DebitAmount: 1200, CreditAmount: null, Description: null },
      { ID: LINE_CREDIT, JournalEntryID: ENTRY_1, LineNumber: 2, GLAccountID: ACCOUNT_DEFERRED, DebitAmount: null, CreditAmount: 1200, Description: null },
    ]);
  }
  return viewResult<Row>([{ JournalEntryLineID: LINE_CREDIT, DimensionID: DIM_VENTURE, DimensionValueID: VAL_ALPHA, Dimension: 'Venture', DimensionValue: 'Alpha' }]);
}

const opened: Array<{ EntityName: string; Title?: string }> = [];

async function render(): Promise<ComponentFixture<BuildBatchCandidatesComponent>> {
  TestBed.configureTestingModule({
    providers: [{ provide: MJFormPresenterService, useValue: { Open: (options: { EntityName: string; Title?: string }) => opened.push(options) } }],
  });
  const fixture = TestBed.createComponent(BuildBatchCandidatesComponent);
  fixture.componentRef.setInput('TypeOptions', EntryTypeOptions([{ Code: 'OrderBooking', Name: 'Order Booking' }, { Code: 'Manual', Name: 'Manual' }]));
  fixture.componentRef.setInput('Entries', ENTRIES);
  fixture.detectChanges();
  await vi.waitFor(() => expect(fixture.componentInstance.SourcesLoaded).toBe(true));
  fixture.detectChanges();
  return fixture;
}

const rows = (fixture: ComponentFixture<BuildBatchCandidatesComponent>): string[][] =>
  Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLTableRowElement>('tr.mja-bf-candidate'), (tr) =>
    Array.from(tr.cells).slice(2).map((cell) => cell.textContent?.replace(/\s+/g, ' ').trim() ?? ''));

beforeEach(() => {
  reads = [];
  opened.length = 0;
  downloadCsv.mockClear();
  const user = new UserInfo();
  user.ID = '00000000-0000-0000-0000-0000000000f1';
  vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue({ CurrentUser: user } as IMetadataProvider);
  vi.spyOn(RunView.prototype, 'RunViews').mockImplementation(async (ps: RunViewParams[]) => ps.map(answer));
});

describe('BuildBatchCandidatesComponent (DOM)', () => {
  it('lists each entry with its effective date, type name, source and amount', async () => {
    const fixture = await render();

    const headers = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('thead .mja-bf-sort'), (b) => b.textContent?.trim());
    expect(headers).toEqual(['Entry', 'Effective date', 'Type', 'Source', 'Description', 'Amount']);
    expect(rows(fixture)).toEqual([
      ['JE-0001', '08/03/2026', 'Order Booking', 'ORD-TEST-1', 'Annual plan', '1,200.00'],
      ['JE-0002', '07/01/2026', 'Manual', 'Manual', '—', '50.00'],
    ]);
  });

  it('reads the sources once per set of entries, by ID list, not again when a tick re-sends the same entries', async () => {
    const fixture = await render();
    const sourceReads = () => reads.filter((read) => read.EntityName === JE_ENTITY);
    expect(sourceReads()).toHaveLength(1);
    expect(sourceReads()[0].ExtraFilter).toContain(`'${ENTRY_1}'`);

    fixture.componentRef.setInput('Entries', [...ENTRIES]);
    fixture.detectChanges();
    expect(sourceReads()).toHaveLength(1);
  });

  it('opens the source record from its link', async () => {
    const fixture = await render();
    const link = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('tr.mja-bf-candidate .mja-bf-link');
    expect(link?.textContent?.trim()).toBe('ORD-TEST-1');

    link!.click();
    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatchObject({ EntityName: ORDER_ENTITY, Title: 'Test Order Lines · ORD-TEST-1' });
  });

  it('opens a row to its lines: account, dimension values, debit, credit and net', async () => {
    const fixture = await render();
    const root = fixture.nativeElement as HTMLElement;
    expect(reads.some((read) => read.EntityName === LINE_ENTITY), 'no lines are read until a row opens').toBe(false);

    root.querySelector<HTMLButtonElement>('button[aria-label="Show the lines of JE-0001"]')!.click();
    await vi.waitFor(() => expect(fixture.componentInstance.LinesOf(ENTRY_1).Loaded).toBe(true));
    fixture.detectChanges();

    const table = root.querySelector('table[aria-label="Lines of JE-0001"]');
    expect(Array.from(table!.querySelectorAll('thead th'), (th) => th.textContent?.trim())).toEqual(['Account', 'VENTURE', 'Debit', 'Credit', 'Net']);
    // The inner table sits inside the outer one's body, so its rows are picked by child, not by descent.
    const lines = Array.from(table!.querySelectorAll<HTMLTableRowElement>(':scope > tbody > tr'), (tr) => Array.from(tr.cells, (c) => c.textContent?.replace(/\s+/g, ' ').trim()));
    expect(lines[0].slice(0, 2)).toEqual(['1200 Accounts Receivable', '']);
    expect(lines[1].slice(0, 2)).toEqual(['2100 Deferred Revenue', 'ALPHA']);

    // Closing and opening again reads nothing more.
    const lineReads = reads.filter((read) => read.EntityName === LINE_ENTITY).length;
    root.querySelector<HTMLButtonElement>('button[aria-label="Hide the lines of JE-0001"]')!.click();
    fixture.detectChanges();
    expect(root.querySelector('table[aria-label="Lines of JE-0001"]')).toBeNull();
    root.querySelector<HTMLButtonElement>('button[aria-label="Show the lines of JE-0001"]')!.click();
    fixture.detectChanges();
    expect(reads.filter((read) => read.EntityName === LINE_ENTITY)).toHaveLength(lineReads);
  });

  it('sorts by a column header', async () => {
    const fixture = await render();
    const amount = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('thead .mja-bf-sort')).find((b) => b.textContent?.trim() === 'Amount')!;

    amount.click();
    fixture.detectChanges();
    expect(rows(fixture).map((cells) => cells[0])).toEqual(['JE-0002', 'JE-0001']);
    expect(amount.closest('th')?.getAttribute('aria-sort')).toBe('ascending');
  });

  it('ticks follow the selection it is given, and a tick is reported, not applied', async () => {
    const fixture = await render();
    const toggled: string[] = [];
    fixture.componentInstance.Toggle.subscribe((id) => toggled.push(id));
    fixture.componentRef.setInput('Selection', ToggleEntrySelection(ALL_ENTRIES, ENTRY_2, ENTRIES.map((e) => e.ID)));
    fixture.detectChanges();

    const boxes = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>('tr.mja-bf-candidate td.mja-bf-check input'));
    expect(boxes.map((box) => box.checked)).toEqual([true, false]);
    expect((fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[aria-label="Select every entry"]')?.checked).toBe(false);

    boxes[0].click();
    expect(toggled).toEqual([ENTRY_1]);
  });

  it('exports the entries listed with whether each is selected', async () => {
    const fixture = await render();
    fixture.componentRef.setInput('Selection', ToggleEntrySelection(ALL_ENTRIES, ENTRY_2, ENTRIES.map((e) => e.ID)));
    fixture.detectChanges();

    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.mja-bf-tools button')).find((b) => b.textContent?.trim() === 'Export')!.click();

    expect(downloadCsv).toHaveBeenCalledTimes(1);
    const [fileName, csv] = downloadCsv.mock.calls[0];
    expect(fileName).toBe('pending-entries.csv');
    expect(csv.split('\r\n')).toEqual([
      'Selected,Entry,Effective date,Type,Source,Description,Amount',
      'Yes,JE-0001,08/03/2026,Order Booking,ORD-TEST-1,Annual plan,1200',
      'No,JE-0002,07/01/2026,Manual,Manual,,50',
      '',
    ]);
  });
  const toolButton = (fixture: ComponentFixture<BuildBatchCandidatesComponent>, text: string): HTMLButtonElement =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.mja-bf-tools button')).find((b) => b.textContent?.trim() === text)!;

  const summaryCells = (fixture: ComponentFixture<BuildBatchCandidatesComponent>, part: 'tbody' | 'tfoot'): string[][] =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLTableRowElement>(`table[aria-label="Summary journal entry"] > ${part} > tr`), (tr) =>
      Array.from(tr.cells, (cell) => cell.textContent?.replace(/\s+/g, ' ').trim() ?? ''));

  it('previews the summary entry of the selected entries: account, dimension values, debit, credit, net and totals', async () => {
    const fixture = await render();
    const root = fixture.nativeElement as HTMLElement;

    toolButton(fixture, 'Preview summary entry').click();
    await vi.waitFor(() => expect(fixture.componentInstance.Summary.Loaded).toBe(true));
    fixture.detectChanges();

    expect(root.querySelector('tr.mja-bf-candidate'), 'the summary stands in place of the list').toBeNull();
    expect(root.querySelector('.mja-bf-h__meta')?.textContent?.trim()).toBe('Summary entry for 2 selected entries: 2 lines');
    expect(summaryCells(fixture, 'tbody')).toEqual([
      ['1200 Accounts Receivable', '', '1,200.00', '', '1,200.00'],
      ['2100 Deferred Revenue', 'ALPHA', '', '1,200.00', '-1,200.00'],
    ]);
    expect(summaryCells(fixture, 'tfoot')).toEqual([['Total', '1,200.00', '1,200.00', '0.00']]);

    toolButton(fixture, 'Export').click();
    expect(downloadCsv.mock.calls[0][0]).toBe('batch-summary-preview.csv');
    expect(downloadCsv.mock.calls[0][1].split('\r\n').slice(0, 2)).toEqual([
      'Line,Account code,Account,VENTURE,Debit,Credit,Net,Description',
      '1,1200,Accounts Receivable,,1200,,1200,',
    ]);

    toolButton(fixture, 'Back to entries').click();
    fixture.detectChanges();
    expect(root.querySelectorAll('tr.mja-bf-candidate')).toHaveLength(2);
  });

  it('an open summary follows the selection without reading the lines again', async () => {
    const fixture = await render();
    toolButton(fixture, 'Preview summary entry').click();
    await vi.waitFor(() => expect(fixture.componentInstance.Summary.Loaded).toBe(true));
    const lineReads = reads.filter((read) => read.EntityName === LINE_ENTITY).length;

    // The lines all belong to the first entry: without it nothing is left to post.
    fixture.componentRef.setInput('Selection', [ENTRY_2]);
    await vi.waitFor(() => expect(fixture.componentInstance.Summary.Rows).toHaveLength(0));
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.mja-bf-empty')?.textContent?.trim()).toBe('The selected entries net to zero, so the batch has nothing to post.');
    expect(reads.filter((read) => read.EntityName === LINE_ENTITY)).toHaveLength(lineReads);
  });

  it('exports the lines of the entries listed, each with its entry and whether it is selected', async () => {
    const fixture = await render();

    toolButton(fixture, 'Export lines').click();
    await vi.waitFor(() => expect(downloadCsv).toHaveBeenCalledTimes(1));

    const [fileName, csv] = downloadCsv.mock.calls[0];
    expect(fileName).toBe('pending-entry-lines.csv');
    expect(csv.split('\r\n')).toEqual([
      'Selected,Entry,Effective date,Type,Source,Description,Line,Account code,Account,VENTURE,Debit,Credit,Net,Line memo',
      'Yes,JE-0001,08/03/2026,Order Booking,ORD-TEST-1,Annual plan,1,1200,Accounts Receivable,,1200,,1200,',
      'Yes,JE-0001,08/03/2026,Order Booking,ORD-TEST-1,Annual plan,2,2100,Deferred Revenue,ALPHA,,1200,-1200,',
      '',
    ]);
  });
});
