import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { IMetadataProvider, Metadata, RunView, RunViewParams, RunViewResult, UserInfo } from '@memberjunction/core';
import { AccountingEngineBase } from '@mj-biz-apps/accounting-engine-base';
import type { mjBizAppsAccountingAccountingCompanyProfileEntity, mjBizAppsAccountingJournalEntryTypeEntity } from '@mj-biz-apps/accounting-entities';
import { BatchOperatorCatalog } from '../../../__tests__/support/batch-operator';
import { AUGUST_CLOSE_IN_CHICAGO, useBusinessClock, viewResult } from '../../../__tests__/support/business-clock';
import { AccountingBatchesPageComponent, BatchItem } from './accounting-batches.component';
import { JournalEntryBatchDispatchClient, PreviewJournalEntryBatchOptionsInput } from '../JournalEntryBatchDispatch/journal-entry-batch-dispatch.client';

/**
 * The Batches list reads a posting-date range instead of the newest 500 batches, narrows by company
 * and ERP, sorts and exports; the Build Batch dialog takes a start date and one choice per entry type.
 */
const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';
const COMPANY_A = '00000000-0000-0000-0000-0000000000a1';
const COMPANY_B = '00000000-0000-0000-0000-0000000000b1';
const USER_ID = '00000000-0000-0000-0000-0000000000f1';
/** The business day is 31 August 2026, so the opening range starts 90 days earlier. */
const OPENING_FROM = '2026-06-02';

const downloadCsv = vi.hoisted(() => vi.fn<(fileName: string, csv: string) => void>());
vi.mock('../form-panels/journal-entry-batch-form.data', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../form-panels/journal-entry-batch-form.data')>();
  return { ...actual, DownloadCsvFile: downloadCsv };
});

const batch = (n: number, over: Partial<BatchItem> = {}): BatchItem => ({
  ID: `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`,
  JournalEntryBatchNumber: `JEB-TEST-${String(n).padStart(4, '0')}`,
  Status: 'Posted',
  TargetSystem: 'BusinessCentral',
  PostingDate: new Date('2026-08-30T00:00:00.000Z'),
  BatchedAt: new Date('2026-08-30T06:00:00.000Z'),
  TotalEntries: 1,
  TotalDebits: 100,
  TotalCredits: 100,
  Company: 'Alpha Co',
  ExternalJournalEntryBatchRef: null,
  ArchiveReason: null,
  CancelReason: null,
  HoldReason: null,
  HeldAt: null,
  HeldByUserID: null,
  HeldByUser: null,
  CompanyID: COMPANY_A,
  BatchedByUserID: USER_ID,
  ApprovedByUserID: null,
  ...over,
});

/** Every batch read sent, and what the batch view answers. */
let batchReads: RunViewParams[];
let listed: BatchItem[];
let failBatchRead: boolean;
/** Entry type IDs the chosen company has no pending entries of. */
let typesWithNothingPending: string[];
/** Company IDs with no pending entries at all. */
let companiesWithNothingPending: string[];
const TYPE_ID = (n: number): string => `00000000-0000-0000-0000-00000000e${String(n).padStart(3, '0')}`;

/** One read returns a page: at most 1,000 rows from its offset, with the count of all that match. */
function answer(params: RunViewParams): RunViewResult<BatchItem> {
  // A count of pending entries: 7 of every type and company but the ones a case says have none.
  if (params.EntityName !== BATCH_ENTITY) {
    const filter = String(params.ExtraFilter ?? '');
    const none = [...typesWithNothingPending, ...companiesWithNothingPending].some((id) => filter.includes(id));
    return viewResult<BatchItem>([], none ? 0 : 7);
  }
  batchReads.push(params);
  if (failBatchRead) return { ...viewResult<BatchItem>([]), Success: false, ErrorMessage: 'The view timed out.' };
  const start = params.StartRow ?? 0;
  return viewResult(listed.slice(start, start + Math.min(params.MaxRows ?? 1000, 1000)), listed.length);
}

function signIn(): void {
  const user = new UserInfo();
  user.ID = USER_ID;
  const provider: Pick<IMetadataProvider, 'CurrentUser' | 'Authorizations'> = { CurrentUser: user, Authorizations: BatchOperatorCatalog() };
  vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue(provider as IMetadataProvider);
}

function stubEngine(types: Array<Partial<mjBizAppsAccountingJournalEntryTypeEntity>> = []): void {
  vi.spyOn(AccountingEngineBase.Instance, 'Config').mockResolvedValue(undefined);
  vi.spyOn(AccountingEngineBase.Instance, 'CompanyProfiles', 'get').mockReturnValue([
    { ID: COMPANY_A, Name: 'Alpha Co' }, { ID: COMPANY_B, Name: 'Beta Co' },
  ] as unknown as mjBizAppsAccountingAccountingCompanyProfileEntity[]);
  vi.spyOn(AccountingEngineBase.Instance, 'JournalEntryTypes', 'get').mockReturnValue(types as mjBizAppsAccountingJournalEntryTypeEntity[]);
}

async function render(): Promise<ComponentFixture<AccountingBatchesPageComponent>> {
  const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
  fixture.detectChanges();
  await fixture.whenStable();
  await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
  fixture.detectChanges();
  return fixture;
}

async function settle(fixture: ComponentFixture<AccountingBatchesPageComponent>): Promise<void> {
  fixture.detectChanges();
  await fixture.whenStable();
  await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
  fixture.detectChanges();
}

const numbers = (fixture: ComponentFixture<AccountingBatchesPageComponent>): string[] =>
  Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.mja-batch-num'), (el) => el.textContent?.trim() ?? '');

function setInput(fixture: ComponentFixture<AccountingBatchesPageComponent>, selector: string, value: string): void {
  const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement | HTMLSelectElement>(selector);
  expect(input, `${selector} is on screen`).not.toBeNull();
  input!.value = value;
  input!.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input'));
}

beforeEach(() => {
  batchReads = [];
  listed = [batch(1)];
  failBatchRead = false;
  typesWithNothingPending = [];
  companiesWithNothingPending = [];
  downloadCsv.mockClear();
  signIn();
  stubEngine();
  vi.spyOn(RunView.prototype, 'RunViews').mockImplementation(async (ps: RunViewParams[]) => ps.map(answer));
});

describe('AccountingBatchesPageComponent — the list reads a posting-date range (DOM)', () => {
  useBusinessClock(AUGUST_CLOSE_IN_CHICAGO);

  it('opens on the last 90 days, plus every batch still needing action, with no row cap of its own', async () => {
    const fixture = await render();

    expect(batchReads).toHaveLength(1);
    expect(batchReads[0].ExtraFilter).toBe(`(PostingDate >= '${OPENING_FROM}') OR Status IN ('Pending','On Hold','Approved','Failed')`);
    expect(batchReads[0].MaxRows).toBe(1000);
    const from = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[aria-label="Posting date from"]');
    expect(from?.value).toBe(OPENING_FROM);
    expect((fixture.nativeElement as HTMLElement).querySelector('.mja-filter-note')?.textContent?.trim())
      .toBe('Pending, approved and failed batches are always listed, regardless of posting date.');
  });

  it('lists every batch in the range when there are more than one read returns', async () => {
    listed = Array.from({ length: 1200 }, (_, i) => batch(i + 1));
    const fixture = await render();

    expect(batchReads.map((read) => read.StartRow ?? 0)).toEqual([0, 1000]);
    expect(fixture.componentInstance.Batches).toHaveLength(1200);
    expect(fixture.componentInstance.MatchingCount).toBe(1200);
  });

  it('reads again when the range changes, and lists every batch when both ends are blank', async () => {
    const fixture = await render();

    setInput(fixture, 'input[aria-label="Posting date to"]', '2026-07-31');
    await settle(fixture);
    expect(batchReads.at(-1)?.ExtraFilter).toBe(`(PostingDate >= '${OPENING_FROM}' AND PostingDate <= '2026-07-31') OR Status IN ('Pending','On Hold','Approved','Failed')`);

    setInput(fixture, 'input[aria-label="Posting date from"]', '');
    setInput(fixture, 'input[aria-label="Posting date to"]', '');
    await settle(fixture);
    expect(batchReads.at(-1)?.ExtraFilter).toBe('');
    expect((fixture.nativeElement as HTMLElement).querySelector('.mja-filter-note')).toBeNull();
  });

  it('Reset filters returns to the opening range and reads it again', async () => {
    const fixture = await render();
    setInput(fixture, 'input[aria-label="Posting date from"]', '2026-01-01');
    await settle(fixture);
    const before = batchReads.length;

    fixture.componentInstance.ResetFilters();
    await settle(fixture);
    expect(batchReads).toHaveLength(before + 1);
    expect(fixture.componentInstance.Range).toEqual({ From: OPENING_FROM, To: '' });
  });

  it('says the read failed, above the batches already listed', async () => {
    const fixture = await render();
    failBatchRead = true;
    await fixture.componentInstance.LoadBatches();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.mja-banner--inset')?.textContent?.replace(/\s+/g, ' ').trim())
      .toBe('The batches could not be loaded. The view timed out.');
    expect(numbers(fixture)).toEqual(['JEB-TEST-0001']);
  });

  it('says when the range holds no batches, with the pending entries ready to batch', async () => {
    listed = [];
    const fixture = await render();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('.mja-empty-title')?.textContent?.trim()).toBe('No batches in this date range');
    expect(root.querySelector('.mja-empty-desc')?.textContent?.trim()).toBe('Change the posting dates to see older batches. 7 pending journal entries are ready to batch.');
  });
});

describe('AccountingBatchesPageComponent — company filter, sorting and export (DOM)', () => {
  useBusinessClock(AUGUST_CLOSE_IN_CHICAGO);

  beforeEach(() => {
    listed = [
      batch(1, { TotalDebits: 300, Status: 'Pending' }),
      batch(2, { TotalDebits: 50, CompanyID: COMPANY_B, Company: 'Beta Co' }),
      batch(3, { TotalDebits: 120, CompanyID: COMPANY_B, Company: 'Beta Co', Status: 'Failed', TargetSystem: 'QuickBooks' }),
    ];
  });

  const tabCounts = (fixture: ComponentFixture<AccountingBatchesPageComponent>): Record<string, string> =>
    Object.fromEntries(Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.mja-stage-tab'), (tab) => {
      const [label, count] = Array.from(tab.querySelectorAll('span'), (span) => span.textContent?.trim() ?? '');
      return [label, count];
    }));

  it('names each ERP and shows dates as mm/dd/yyyy', async () => {
    const fixture = await render();
    const cells = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLTableRowElement>('tbody tr')[2].cells, (c) => c.textContent?.trim());
    expect(cells.slice(0, 4)).toEqual(['JEB-TEST-0003', 'QuickBooks', '08/30/2026', 'Beta Co']);
    const headers = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('thead th'), (th) => th.textContent?.trim());
    expect(headers).toEqual(['Batch', 'ERP', 'Posting date', 'Company', 'Status', 'Entries', 'Amount', 'Actions']);
  });

  it('narrows the list to a company without another read, and the tab counts follow', async () => {
    const fixture = await render();
    expect(tabCounts(fixture)).toMatchObject({ All: '3', Pending: '1', Posted: '1', Failed: '1' });

    setInput(fixture, 'select[aria-label="Company"]', COMPANY_B);
    fixture.detectChanges();

    expect(batchReads).toHaveLength(1);
    expect(numbers(fixture)).toEqual(['JEB-TEST-0002', 'JEB-TEST-0003']);
    expect(tabCounts(fixture)).toMatchObject({ All: '2', Pending: '0', Posted: '1', Failed: '1' });
  });

  it('sorts by a column header, one way and then the other', async () => {
    const fixture = await render();
    const header = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('thead .mja-sort'))
      .find((button) => button.textContent?.trim() === 'Amount')!;

    header.click();
    fixture.detectChanges();
    expect(numbers(fixture)).toEqual(['JEB-TEST-0002', 'JEB-TEST-0003', 'JEB-TEST-0001']);
    expect(header.closest('th')?.getAttribute('aria-sort')).toBe('ascending');

    header.click();
    fixture.detectChanges();
    expect(numbers(fixture)).toEqual(['JEB-TEST-0001', 'JEB-TEST-0003', 'JEB-TEST-0002']);
    expect(header.closest('th')?.getAttribute('aria-sort')).toBe('descending');
  });

  it('exports the batches listed, in the order on screen', async () => {
    const fixture = await render();
    setInput(fixture, 'select[aria-label="Company"]', COMPANY_B);
    fixture.componentInstance.SortBy('amount');
    fixture.detectChanges();

    const exportButton = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.mja-filter-group button'))
      .find((button) => button.textContent?.trim() === 'Export')!;
    exportButton.click();

    expect(downloadCsv).toHaveBeenCalledTimes(1);
    const [fileName, csv] = downloadCsv.mock.calls[0];
    expect(fileName).toBe('journal-entry-batches.csv');
    expect(csv.split('\r\n').slice(0, 3)).toEqual([
      'Batch,ERP,Posting date,Company,Status,Entries,Amount,ERP reference,Reason',
      'JEB-TEST-0002,Business Central,08/30/2026,Beta Co,Posted,1,50,,',
      'JEB-TEST-0003,QuickBooks,08/30/2026,Beta Co,Failed,1,120,,',
    ]);
  });
});

describe('AccountingBatchesPageComponent — Build Batch entry types and effective dates (DOM)', () => {
  useBusinessClock(AUGUST_CLOSE_IN_CHICAGO);
  let previewCalls: PreviewJournalEntryBatchOptionsInput[];

  beforeEach(() => {
    stubEngine([
      { ID: TYPE_ID(1), Code: 'RevenueRecognition', Name: 'Revenue Recognition', IsActive: true, IsJournalEntryBatchSummary: false },
      { ID: TYPE_ID(2), Code: 'OrderBooking', Name: 'Order Booking', IsActive: true, IsJournalEntryBatchSummary: false },
      { ID: TYPE_ID(3), Code: 'JournalEntryBatchSummary', Name: 'Batch Summary', IsActive: true, IsJournalEntryBatchSummary: true },
      { ID: TYPE_ID(4), Code: 'Retired', Name: 'Retired', IsActive: false, IsJournalEntryBatchSummary: false },
      { ID: TYPE_ID(5), Code: 'Writeoff', Name: 'Write-off', IsActive: true, IsJournalEntryBatchSummary: false },
      { ID: TYPE_ID(6), Code: 'OpeningBalance', Name: 'Opening Balance', IsActive: true, IsJournalEntryBatchSummary: false },
    ]);
    previewCalls = [];
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'PreviewJournalEntryBatch').mockImplementation(async (options) => {
      previewCalls.push(options ?? {});
      return { Success: true, Candidates: [], TotalDebits: 0, TotalCredits: 0, GrossDebits: 0, GrossCredits: 0, OutOfOrderSkipCount: 0, BeforePostingStartCount: 0, AfterPostingDateCount: 0, AfterPostingDateEntries: [] };
    });
  });

  async function openFor(companyId: string): Promise<ComponentFixture<AccountingBatchesPageComponent>> {
    const fixture = await render();
    const page = fixture.componentInstance;
    await page.OpenBuildBatchModal();
    page.BuildCompanyID = companyId;
    await page.OnBuildCompanyChange();
    fixture.detectChanges();
    await fixture.whenStable();
    // Open the entry types dropdown, so its boxes are on screen.
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button[aria-label="Entry types"]')!.click();
    fixture.detectChanges();
    return fixture;
  }

  const typeBoxes = (fixture: ComponentFixture<AccountingBatchesPageComponent>): Array<[string, boolean]> =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('label.mja-etp__opt'), (label) => [
      label.textContent?.trim() ?? '', (label.querySelector('input') as HTMLInputElement).checked,
    ]);
  const picker = (fixture: ComponentFixture<AccountingBatchesPageComponent>): string =>
    (fixture.nativeElement as HTMLElement).querySelector('button[aria-label="Entry types"]')?.textContent?.trim() ?? '';
  const leftOut = (fixture: ComponentFixture<AccountingBatchesPageComponent>): string =>
    (fixture.nativeElement as HTMLElement).querySelector('.mja-modal-hint[data-hint="types"]')?.textContent?.trim() ?? '';

  it('offers the active types by name in one dropdown, revenue recognition and opening balance unticked, and never the batch summary type', async () => {
    const fixture = await openFor(COMPANY_A);

    expect(typeBoxes(fixture)).toEqual([['Opening Balance', false], ['Order Booking', true], ['Revenue Recognition', false], ['Write-off', true]]);
    expect(picker(fixture)).toBe('2 of 4 types');
    expect(leftOut(fixture)).toBe('Not included: Opening Balance, Revenue Recognition');
    expect(previewCalls.at(-1)).toMatchObject({ CompanyIDs: [COMPANY_A], ExcludeEntryTypeCodes: ['OpeningBalance', 'RevenueRecognition'] });
  });

  it('offers only the types with pending entries in reach, and names only those in the line under the field', async () => {
    typesWithNothingPending = [TYPE_ID(5), TYPE_ID(6)];
    const fixture = await openFor(COMPANY_A);

    expect(typeBoxes(fixture)).toEqual([['Order Booking', true], ['Revenue Recognition', false]]);
    expect(picker(fixture)).toBe('1 of 2 types');
    expect(leftOut(fixture)).toBe('Not included: Revenue Recognition');
  });

  it('says nothing under the field when no unticked type has entries, and counts the types again when a date changes', async () => {
    typesWithNothingPending = [TYPE_ID(1), TYPE_ID(6)];
    const fixture = await openFor(COMPANY_A);
    expect(typeBoxes(fixture)).toEqual([['Order Booking', true], ['Write-off', true]]);
    expect(leftOut(fixture)).toBe('');

    typesWithNothingPending = [TYPE_ID(6)];
    setInput(fixture, 'input[aria-label="Effective date from"]', '2026-08-01');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(leftOut(fixture)).toBe('Not included: Revenue Recognition');
    });
  });

  it('closes the list on a press outside it, though the dialog keeps clicks from the document', async () => {
    const fixture = await openFor(COMPANY_A);
    expect(typeBoxes(fixture).length).toBeGreaterThan(0);

    (fixture.nativeElement as HTMLElement).querySelector('input[aria-label="Posting date"]')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    fixture.detectChanges();
    expect(typeBoxes(fixture)).toEqual([]);
  });

  it('closes the list on Escape without the press reaching the dialog, which would close too', async () => {
    const fixture = await openFor(COMPANY_A);
    const reachedDocument = vi.fn();
    document.addEventListener('keydown', reachedDocument);

    (fixture.nativeElement as HTMLElement).querySelector('button[aria-label="Entry types"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    document.removeEventListener('keydown', reachedDocument);

    expect(typeBoxes(fixture)).toEqual([]);
    expect(reachedDocument).not.toHaveBeenCalled();
    expect(fixture.componentInstance.BuildModalVisible).toBe(true);
  });

  it('Select all ticks every type offered, and Clear unticks them', async () => {
    const fixture = await openFor(COMPANY_A);
    const link = (text: string) => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.mja-etp__link')).find((b) => b.textContent?.trim() === text)!;

    link('Select all').click();
    await vi.waitFor(() => expect(previewCalls.at(-1)?.ExcludeEntryTypeCodes).toBeNull());
    fixture.detectChanges();
    expect(picker(fixture)).toBe('All types');
    expect(leftOut(fixture)).toBe('');

    link('Clear').click();
    await vi.waitFor(() => expect(previewCalls.at(-1)?.ExcludeEntryTypeCodes).toHaveLength(4));
    fixture.detectChanges();
    expect(picker(fixture)).toBe('No types');
  });

  it('leaves an unticked type out of the preview and the build', async () => {
    const fixture = await openFor(COMPANY_A);
    const box = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[aria-label="Include Order Booking entries"]')!;
    box.click();
    await vi.waitFor(() => expect(previewCalls.at(-1)?.ExcludeEntryTypeCodes).toEqual(['OpeningBalance', 'OrderBooking', 'RevenueRecognition']));

    const revRec = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[aria-label="Include Revenue Recognition entries"]')!;
    revRec.click();
    await vi.waitFor(() => expect(previewCalls.at(-1)?.ExcludeEntryTypeCodes).toEqual(['OpeningBalance', 'OrderBooking']));
  });

  it('keeps the ticked types when the list reloads', async () => {
    const fixture = await openFor(COMPANY_A);
    (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[aria-label="Include Revenue Recognition entries"]')!.click();
    await fixture.componentInstance.LoadBatches();
    fixture.detectChanges();

    expect(typeBoxes(fixture)).toEqual([['Opening Balance', false], ['Order Booking', true], ['Revenue Recognition', true], ['Write-off', true]]);
  });

  it('starts with no effective date from, sends one when set, and clears it with its button', async () => {
    const fixture = await openFor(COMPANY_A);
    const root = fixture.nativeElement as HTMLElement;
    expect(previewCalls.at(-1)?.StartDate).toBeNull();
    expect(root.querySelector('.mja-modal-hint[data-hint="from"]')?.textContent?.trim()).toBe('Leave blank to include every earlier pending entry.');
    expect(root.querySelector('button[aria-label="Clear the effective date from"]')).toBeNull();

    setInput(fixture, 'input[aria-label="Effective date from"]', '2026-08-01');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(previewCalls.at(-1)).toMatchObject({ StartDate: '2026-08-01', Cutoff: '2026-08-31' });

    fixture.detectChanges();
    root.querySelector<HTMLButtonElement>('button[aria-label="Clear the effective date from"]')!.click();
    await vi.waitFor(() => expect(previewCalls.at(-1)?.StartDate).toBeNull());
    expect(fixture.componentInstance.BuildStartDate).toBe('');
  });

  it('does not build on a range that ends before it starts', async () => {
    const fixture = await openFor(COMPANY_A);
    const page = fixture.componentInstance;
    page.BuildStartDate = '2026-09-01';
    page.BuildCutoffDate = '2026-08-01';

    expect(page.BuildBlockedReason).toBe('The effective date range ends before it starts.');
    expect(page.CanBuild).toBe(false);
  });

  it('clears the entries of the company just left while the next company loads', async () => {
    const fixture = await openFor(COMPANY_A);
    const page = fixture.componentInstance;
    page.PreviewEntries = [{ ID: 'je-1', EntryNumber: 'JE-1', EffectiveDate: '2026-08-15T00:00:00.000Z', EntryTypeCode: 'Manual', CompanyID: COMPANY_A, Description: null, Amount: 100 }];
    page.PreviewCandidateCount = 1;

    page.BuildCompanyID = COMPANY_B;
    const changed = page.OnBuildCompanyChange();
    expect(page.PreviewEntries).toEqual([]);
    await changed;
    expect(previewCalls.at(-1)?.CompanyIDs).toEqual([COMPANY_B]);
  });
});

describe('AccountingBatchesPageComponent — Build Batch offers the companies with pending entries (DOM)', () => {
  useBusinessClock(AUGUST_CLOSE_IN_CHICAGO);

  beforeEach(() => {
    stubEngine([
      { ID: TYPE_ID(1), Code: 'RevenueRecognition', Name: 'Revenue Recognition', IsActive: true, IsJournalEntryBatchSummary: false },
      { ID: TYPE_ID(2), Code: 'OrderBooking', Name: 'Order Booking', IsActive: true, IsJournalEntryBatchSummary: false },
    ]);
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'PreviewJournalEntryBatch').mockResolvedValue(
      { Success: true, Candidates: [], TotalDebits: 0, TotalCredits: 0, GrossDebits: 0, GrossCredits: 0, OutOfOrderSkipCount: 0, BeforePostingStartCount: 0, AfterPostingDateCount: 0, AfterPostingDateEntries: [] },
    );
  });

  async function open(): Promise<ComponentFixture<AccountingBatchesPageComponent>> {
    const fixture = await render();
    await fixture.componentInstance.OpenBuildBatchModal();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }
  const typesButton = (fixture: ComponentFixture<AccountingBatchesPageComponent>): HTMLButtonElement =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button[aria-label="Entry types"]')!;
  const emptyText = (fixture: ComponentFixture<AccountingBatchesPageComponent>): string =>
    (fixture.nativeElement as HTMLElement).querySelector('.mja-modal-empty p')?.textContent?.trim() ?? '';

  it('offers every company with pending entries and chooses none, with Entry types reading All types and holding no options', async () => {
    const fixture = await open();
    const page = fixture.componentInstance;

    expect(page.BuildCompanyOptions.map((company) => company.Label)).toEqual(['Alpha Co', 'Beta Co']);
    expect(page.BuildCompanyID).toBe('');
    expect(emptyText(fixture)).toBe('Choose a company to list its pending entries.');
    expect(typesButton(fixture).textContent?.trim()).toBe('All types');
    expect(typesButton(fixture).disabled).toBe(true);
    typesButton(fixture).click();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('label.mja-etp__opt')).toHaveLength(0);
    expect((fixture.nativeElement as HTMLElement).querySelector('.mja-modal-hint[data-hint="types"]')).toBeNull();
  });

  it('leaves out a company with nothing pending, and chooses the one company left', async () => {
    companiesWithNothingPending = [COMPANY_A];
    const fixture = await open();
    const page = fixture.componentInstance;

    expect(page.BuildCompanyOptions.map((company) => company.Label)).toEqual(['Beta Co']);
    expect(page.BuildCompanyID).toBe(COMPANY_B);
    expect(typesButton(fixture).disabled).toBe(false);
    expect(typesButton(fixture).textContent?.trim()).toBe('1 of 2 types');
  });

  it('says so when no company has pending entries, and does not build', async () => {
    companiesWithNothingPending = [COMPANY_A, COMPANY_B];
    const fixture = await open();
    const page = fixture.componentInstance;

    expect(page.BuildCompanyOptions).toEqual([]);
    expect(emptyText(fixture)).toBe('No company has pending entries.');
    expect(page.BuildBlockedReason).toBe('No company has pending entries.');
    expect(page.CanBuild).toBe(false);
  });

  it('offers the companies when the dialog opens before the list has loaded', async () => {
    const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
    const page = fixture.componentInstance;
    expect(page.CompanyOptions).toEqual([]);

    await page.OpenBuildBatchModal();
    expect(page.BuildCompanyOptions.map((company) => company.Label)).toEqual(['Alpha Co', 'Beta Co']);
  });

  it('offers every company when the count cannot be read', async () => {
    const fixture = await render();
    vi.spyOn(RunView.prototype, 'RunViews').mockRejectedValueOnce(new Error('The view timed out.'));
    await fixture.componentInstance.OpenBuildBatchModal();

    expect(fixture.componentInstance.BuildCompanyOptions.map((company) => company.Label)).toEqual(['Alpha Co', 'Beta Co']);
    expect(fixture.componentInstance.NoBuildCompanies).toBe(false);
  });
});
