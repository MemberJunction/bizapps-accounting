import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed, ComponentFixture } from '@angular/core/testing';
import { IMetadataProvider, Metadata, RunView, RunViewParams, UserInfo } from '@memberjunction/core';
import { MJFormPresenterService } from '@memberjunction/ng-base-forms';
import { AccountingEngineBase } from '@mj-biz-apps/accounting-engine-base';
import type { mjBizAppsAccountingAccountingCompanyProfileEntity } from '@mj-biz-apps/accounting-entities';
import { BatchOperatorCatalog } from '../../../__tests__/support/batch-operator';
import { ComponentCss, RuleBody } from '../../../__tests__/support/component-styles';
import { AccountingBatchesPageComponent, BatchItem } from './accounting-batches.component';
import {
  BuildJournalEntryBatchOptionsInput,
  CancelJournalEntryBatchResult,
  JournalEntryBatchDispatchClient,
  PreviewEntryWire,
  PreviewJournalEntryBatchOptionsInput,
  PreviewJournalEntryBatchResult,
} from '../JournalEntryBatchDispatch/journal-entry-batch-dispatch.client';
import { AUGUST_CLOSE_IN_CHICAGO, useBusinessClock, viewResult } from '../../../__tests__/support/business-clock';

/**
 * The Build Batch modal's default cutoff is the BUSINESS day, not the UTC or browser day.
 * See AUGUST_CLOSE_IN_CHICAGO: the business day is 31 August, while the old default,
 * `new Date().toISOString().slice(0, 10)`, answered 1 September and swept entries dated the
 * next business day into tonight's batch.
 */
const BUSINESS_DAY = '2026-08-31';
const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';
const COMPANY_ID = '00000000-0000-0000-0000-0000000000c1';
const BUILDER_USER_ID = '00000000-0000-0000-0000-0000000000b1';
const APPROVER_USER_ID = '00000000-0000-0000-0000-0000000000a1';
const OTHER_USER_ID = '00000000-0000-0000-0000-0000000000f1';
/** The user recorded as having approved a batch, who may cancel it past approval. */
const APPROVED_BY_USER_ID = '00000000-0000-0000-0000-0000000000d1';
/** The MJ system user, which the nightly job builds as. */
const SYSTEM_USER_ID = '00000000-0000-0000-0000-0000000000e1';

/** Stub AccountingEngineBase company profiles for LoadBatches(). */
function stubCompanyProfiles(
  profiles: Array<{ ID: string; Name?: string; ApprovalCFOUserID?: string | null }> | null,
): void {
  if (profiles === null) {
    vi.spyOn(AccountingEngineBase.Instance, 'Config').mockRejectedValue(new Error('read refused'));
    return;
  }
  vi.spyOn(AccountingEngineBase.Instance, 'Config').mockResolvedValue(undefined);
  vi.spyOn(AccountingEngineBase.Instance, 'CompanyProfiles', 'get').mockReturnValue(
    profiles as unknown as mjBizAppsAccountingAccountingCompanyProfileEntity[],
  );
}

/** Stub batched RunViews for LoadBatches(), dispatching each query through `answer`. */
function stubBatchedViews(answer: (p: RunViewParams) => ReturnType<typeof viewResult>): void {
  vi.spyOn(RunView.prototype, 'RunViews').mockImplementation(async (ps: RunViewParams[]) => ps.map(answer));
}

/** Sign in as `userId`: the page reads the current user from the global provider. */
function signInAs(userId: string): void {
  const user = new UserInfo();
  user.ID = userId;
  // Every user holds the batch-operator grant here (#448); who sees Cancel and Archive is decided by the approver rules.
  const provider: Pick<IMetadataProvider, 'CurrentUser' | 'Authorizations'> = { CurrentUser: user, Authorizations: BatchOperatorCatalog() };
  vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue(provider as IMetadataProvider);
}

const LISTED_BATCH: BatchItem = {
  ID: '00000000-0000-0000-0000-000000000001',
  JournalEntryBatchNumber: 'JEB-TEST-0001',
  Status: 'Pending',
  TargetSystem: 'BusinessCentral',
  PostingDate: new Date('2026-08-30T00:00:00.000Z'),
  BatchedAt: new Date('2026-08-30T06:00:00.000Z'),
  TotalEntries: 1,
  TotalDebits: 100,
  TotalCredits: 100,
  Company: 'Test Company',
  ExternalJournalEntryBatchRef: null,
  ArchiveReason: null,
  CancelReason: null,
  CompanyID: COMPANY_ID,
  BatchedByUserID: BUILDER_USER_ID,
  ApprovedByUserID: null,
};

describe('AccountingBatchesPageComponent — Build Batch modal cutoff (DOM)', () => {
  useBusinessClock(AUGUST_CLOSE_IN_CHICAGO);
  let previewCalls: PreviewJournalEntryBatchOptionsInput[];

  beforeEach(() => {
    // Building needs the batch-operator grant (#448); the signed-in user holds it.
    signInAs(APPROVER_USER_ID);
    // The page's batch list (ngOnInit) reads through the global RunView. One batch comes back so
    // the spec can see the list render: LoadBatches swallows its own errors, so an empty page is
    // not evidence that it loaded.
    stubCompanyProfiles([{ ID: COMPANY_ID, Name: 'Test Company', ApprovalCFOUserID: APPROVER_USER_ID }]);
    stubBatchedViews((p: RunViewParams) => {
      if (p.EntityName === BATCH_ENTITY) return viewResult([LISTED_BATCH]);
      return viewResult([], 0);
    });
    previewCalls = [];
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'PreviewJournalEntryBatch').mockImplementation(async (options) => {
      previewCalls.push(options ?? {});
      return { Success: true, Candidates: [], TotalDebits: 0, TotalCredits: 0, GrossDebits: 0, GrossCredits: 0, OutOfOrderSkipCount: 0, BeforePostingStartCount: 0, AfterPostingDateCount: 0, AfterPostingDateEntries: [] };
    });
  });

  async function render(): Promise<ComponentFixture<AccountingBatchesPageComponent>> {
    const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.mja-batch-num')?.textContent?.trim(), 'the batch list rendered').toBe(
      LISTED_BATCH.JournalEntryBatchNumber,
    );
    return fixture;
  }

  async function openModal(fixture: ComponentFixture<AccountingBatchesPageComponent>): Promise<HTMLInputElement> {
    await fixture.componentInstance.OpenBuildBatchModal();
    fixture.detectChanges();
    await fixture.whenStable();
    const input = fixture.nativeElement.querySelector('input[aria-label="Effective Date Cutoff"]') as HTMLInputElement | null;
    expect(input, 'the modal renders its cutoff date input').not.toBeNull();
    return input!;
  }

  async function closeModal(fixture: ComponentFixture<AccountingBatchesPageComponent>): Promise<void> {
    fixture.componentInstance.CloseBuildBatchModal();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('defaults an empty cutoff to the business day, sends it to the preview, and shows it in the date input', async () => {
    const fixture = await render();
    const input = await openModal(fixture);

    expect(fixture.componentInstance.BuildCutoffDate).toBe(BUSINESS_DAY);
    expect(previewCalls.map(c => c.Cutoff)).toEqual([BUSINESS_DAY]);
    expect(input.value).toBe(BUSINESS_DAY);
  });

  it('defaults the posting date to the business day and sends it to the preview (golive #315)', async () => {
    const fixture = await render();
    await openModal(fixture);
    const input = fixture.nativeElement.querySelector('input[aria-label="Posting Date"]') as HTMLInputElement | null;

    expect(fixture.componentInstance.BuildPostingDate).toBe(BUSINESS_DAY);
    expect(previewCalls.map(c => c.PostingDate)).toEqual([BUSINESS_DAY]);
    await vi.waitFor(() => expect(input?.value).toBe(BUSINESS_DAY));
  });

  it.each([
    ['future', '2026-09-01', 'September 2026'],
    ['prior', '2026-07-31', 'July 2026'],
  ])('asks before building on a %s-month posting date, and asks again when the date changes (golive #315)', async (which, day, month) => {
    const fixture = await render();
    await openModal(fixture);
    const page = fixture.componentInstance;
    const warning = () => fixture.nativeElement.querySelector('.mja-modal-posting-warning') as HTMLElement | null;
    expect(warning(), 'no warning on today').toBeNull();

    page.BuildPostingDate = day;
    fixture.detectChanges();
    expect(warning()?.textContent).toContain(`The posting date ${day} is in a ${which} month, so the ERP books this batch in ${month}. Are you sure?`);
    expect(page.BuildBlockedReason).toBe(`Confirm posting this batch in ${month}.`);

    const box = warning()!.querySelector('input[type="checkbox"]') as HTMLInputElement;
    box.click();
    fixture.detectChanges();
    expect(page.PostingDateConfirmed).toBe(true);
    expect(page.BuildBlockedReason).not.toBe(`Confirm posting this batch in ${month}.`);

    page.BuildPostingDate = which === 'future' ? '2026-09-02' : '2026-07-30';
    expect(page.PostingDateConfirmed).toBe(false);
    expect(page.BuildBlockedReason).toMatch(/^Confirm posting this batch in /);
  });

  it('says so when the cutoff is cleared — the preview then runs through the posting date', async () => {
    const fixture = await render();
    const input = await openModal(fixture);
    const hint = () => fixture.nativeElement.querySelector('.mja-modal-hint') as HTMLElement | null;
    expect(hint(), 'no warning while a cutoff is set').toBeNull();

    input.value = '';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(previewCalls.at(-1)?.Cutoff).toBeNull();
    expect(hint()?.textContent?.trim()).toBe('No cutoff — includes everything through the posting date.');
  });

  it('keeps a cutoff the user chose when the modal is closed and reopened', async () => {
    const fixture = await render();
    const first = await openModal(fixture);
    // Choose a day through the input itself, as an operator would.
    first.value = '2026-07-15';
    first.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    await fixture.whenStable();
    await closeModal(fixture);

    const reopened = await openModal(fixture);

    expect(fixture.componentInstance.BuildCutoffDate).toBe('2026-07-15');
    expect(previewCalls.at(-1)?.Cutoff).toBe('2026-07-15');
    expect(reopened.value).toBe('2026-07-15');
  });

  it('shows entry totals beside the netted totals, and counts the excluded entries in the ordering warning (golive #284)', async () => {
    vi.mocked(JournalEntryBatchDispatchClient.prototype.PreviewJournalEntryBatch).mockResolvedValue({
      Success: true,
      Candidates: [],
      TotalDebits: 8000,
      TotalCredits: 8000,
      GrossDebits: 8666.63,
      GrossCredits: 8666.63,
      OutOfOrderSkipCount: 225,
      BeforePostingStartCount: 0, AfterPostingDateCount: 0, AfterPostingDateEntries: [],
    });
    const fixture = await render();
    await openModal(fixture);

    const facts = [...fixture.nativeElement.querySelectorAll('.mja-fact-item')].map((el: Element) =>
      Array.from(el.querySelectorAll('.mja-fact-lbl, .mja-fact-val'), p => p.textContent?.trim()).join(' '),
    );
    expect(facts).toContain('Entry Totals Dr $8,666.63 Cr $8,666.63');
    expect(facts).toContain('Net to Post Dr $8,000.00 Cr $8,000.00');
    expect(fixture.nativeElement.querySelector('.mja-fact-note')?.textContent).toContain('Net to Post is what the batch carries');

    const warning = fixture.nativeElement.querySelector('.mja-banner[role="status"]')?.textContent?.replace(/\s+/g, ' ');
    expect(warning).toContain('225 excluded entries are older than an entry you included');
    expect(warning).not.toContain('included entries will batch');
  });
});

describe('AccountingBatchesPageComponent — DATE columns read as the stored day west of UTC (golive #168, DOM)', () => {
  // The driver delivers a DATE as UTC midnight; in Chicago that is the evening BEFORE. A zone-less
  // `date` pipe, or a covered range built from instants, shows every stored day one day early.
  // The machine zone is pinned west of UTC so that regression fails here, not just in production.
  useBusinessClock({ ...AUGUST_CLOSE_IN_CHICAGO, MachineZone: 'America/Chicago' });

  const CANDIDATES: PreviewEntryWire[] = [
    { ID: 'aaaaaaaa-0000-0000-0000-000000000001', EntryNumber: 'JE-0001', EffectiveDate: '2026-09-01T00:00:00.000Z', EntryTypeCode: 'Manual', CompanyID: '11111111-0000-0000-0000-000000000001', Description: null, Amount: 10 },
    { ID: 'aaaaaaaa-0000-0000-0000-000000000002', EntryNumber: 'JE-0002', EffectiveDate: '2026-08-03T00:00:00.000Z', EntryTypeCode: 'Manual', CompanyID: '11111111-0000-0000-0000-000000000001', Description: null, Amount: 20 },
  ];

  beforeEach(() => {
    // Building needs the batch-operator grant (#448); the signed-in user holds it.
    signInAs(APPROVER_USER_ID);
    stubCompanyProfiles([{ ID: COMPANY_ID, Name: 'Test Company', ApprovalCFOUserID: APPROVER_USER_ID }]);
    stubBatchedViews((p: RunViewParams) => {
      if (p.EntityName === BATCH_ENTITY) return viewResult([LISTED_BATCH]);
      return viewResult([], 0);
    });
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'PreviewJournalEntryBatch').mockResolvedValue({
      Success: true,
      Candidates: CANDIDATES,
      TotalDebits: 30,
      TotalCredits: 30,
      GrossDebits: 30,
      GrossCredits: 30,
      OutOfOrderSkipCount: 0,
      BeforePostingStartCount: 0, AfterPostingDateCount: 0, AfterPostingDateEntries: [],
    });
  });

  async function render(): Promise<ComponentFixture<AccountingBatchesPageComponent>> {
    const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    fixture.detectChanges();
    return fixture;
  }

  it('shows a listed batch PostingDate as the stored day', async () => {
    const fixture = await render();
    const row = fixture.nativeElement.querySelector('.mja-batch-num')?.closest('tr') as HTMLTableRowElement | null;
    expect(row, 'the batch list rendered').not.toBeNull();
    const cells = Array.from(row!.cells, c => c.textContent?.trim());
    expect(cells).toContain('Aug 30, 2026'); // LISTED_BATCH.PostingDate
    expect(cells).not.toContain('Aug 29, 2026');
  });

  it('shows the preview covered range and each entry date as the stored days', async () => {
    const fixture = await render();
    await fixture.componentInstance.OpenBuildBatchModal();
    fixture.detectChanges();
    await fixture.whenStable();

    const range = [...fixture.nativeElement.querySelectorAll('.mja-fact-item')]
      .find((el: Element) => el.querySelector('.mja-fact-lbl')?.textContent?.trim() === 'Date Range')
      ?.querySelector('.mja-fact-val')?.textContent?.replace(/\s+/g, ' ').trim();
    expect(range).toBe('Aug 3, 2026 → Sep 1, 2026');

    const entryDates = [...fixture.nativeElement.querySelectorAll('.mja-modal-table tbody tr')].map(
      (tr: Element) => (tr as HTMLTableRowElement).cells[2].textContent?.trim(),
    );
    expect(entryDates).toEqual(['Sep 1, 2026', 'Aug 3, 2026']);
  });
});

describe('AccountingBatchesPageComponent — entries held back by a posting start date', () => {
  useBusinessClock(AUGUST_CLOSE_IN_CHICAGO);

  beforeEach(() => {
    // Building needs the batch-operator grant (#448); the signed-in user holds it.
    signInAs(APPROVER_USER_ID);
    stubCompanyProfiles([]);
    stubBatchedViews(() => viewResult([], 0));
  });

  async function openWith(heldBack: number): Promise<ComponentFixture<AccountingBatchesPageComponent>> {
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'PreviewJournalEntryBatch').mockResolvedValue({
      Success: true, Candidates: [], TotalDebits: 0, TotalCredits: 0, GrossDebits: 0, GrossCredits: 0, OutOfOrderSkipCount: 0, BeforePostingStartCount: heldBack, AfterPostingDateCount: 0, AfterPostingDateEntries: [],
    });
    const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await fixture.componentInstance.OpenBuildBatchModal();
    fixture.detectChanges();
    return fixture;
  }

  const banners = (fixture: ComponentFixture<AccountingBatchesPageComponent>): string[] =>
    [...fixture.nativeElement.querySelectorAll('.mja-banner[role="status"]')].map((el: Element) => el.textContent?.replace(/\s+/g, ' ').trim() ?? '');

  it('says how many entries the posting start date holds back', async () => {
    const fixture = await openWith(3);
    expect(banners(fixture).some(b => b.includes("3 entries are dated before their company's posting start date and held back"))).toBe(true);
  });

  it('says nothing when none are held back', async () => {
    const fixture = await openWith(0);
    expect(banners(fixture).some(b => b.includes('posting start date'))).toBe(false);
  });
});

describe('AccountingBatchesPageComponent — entries held back by the posting date (golive #448)', () => {
  useBusinessClock(AUGUST_CLOSE_IN_CHICAGO);

  beforeEach(() => {
    signInAs(APPROVER_USER_ID);
    stubCompanyProfiles([]);
    stubBatchedViews(() => viewResult([], 0));
  });

  const PAYMENT = {
    ID: 'aaaaaaaa-0000-4000-8000-000000000448', EntryNumber: 'JE-2026-0448', EffectiveDate: '2026-11-01T00:00:00.000Z', EntryTypeCode: 'PaymentCapture',
    CompanyID: 'cccccccc-0000-4000-8000-000000000001', Description: 'Wire received',
    Reason: 'Dated 2026-11-01, after the posting date 2026-10-30: it waits for a batch posted on or after 2026-11-01.',
  };

  async function openWith(count: number, entries: typeof PAYMENT[]): Promise<ComponentFixture<AccountingBatchesPageComponent>> {
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'PreviewJournalEntryBatch').mockResolvedValue({
      Success: true, Candidates: [], TotalDebits: 0, TotalCredits: 0, GrossDebits: 0, GrossCredits: 0, OutOfOrderSkipCount: 0, BeforePostingStartCount: 0,
      AfterPostingDateCount: count, AfterPostingDateEntries: entries,
    });
    const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await fixture.componentInstance.OpenBuildBatchModal();
    fixture.detectChanges();
    return fixture;
  }

  const banner = (fixture: ComponentFixture<AccountingBatchesPageComponent>): string =>
    (fixture.nativeElement.querySelector('.mja-banner-held-back') as Element | null)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  it('counts them and lists each with its reason', async () => {
    const fixture = await openWith(1, [PAYMENT]);
    expect(banner(fixture)).toContain('1 entry is dated after the posting date and held back');
    expect(banner(fixture)).toContain('JE-2026-0448 · Wire received — Dated 2026-11-01, after the posting date 2026-10-30');
  });

  it('says the list is the oldest few when the count is larger', async () => {
    const fixture = await openWith(75, [PAYMENT]);
    expect(banner(fixture)).toContain('Show the oldest 1');
  });

  it('says nothing when none are held back', async () => {
    const fixture = await openWith(0, []);
    expect(banner(fixture)).toBe('');
  });
});

describe('AccountingBatchesPageComponent — overlapping Build Batch previews (#254)', () => {
  useBusinessClock(AUGUST_CLOSE_IN_CHICAGO);
  /** One deferred per preview call, settled by the spec in whatever order it chooses. */
  let pending: Array<{ resolve: (r: PreviewJournalEntryBatchResult) => void; reject: (e: Error) => void }>;

  const ENTRY_A = { ID: 'je-a', EntryNumber: 'JE-A', EffectiveDate: '2026-08-01', EntryTypeCode: 'Manual', CompanyID: 'co-1', Description: null, Amount: 100 };
  const ENTRY_B = { ID: 'je-b', EntryNumber: 'JE-B', EffectiveDate: '2026-08-02', EntryTypeCode: 'Manual', CompanyID: 'co-1', Description: null, Amount: 200 };
  const totals = (debits: number, skips: number): PreviewJournalEntryBatchResult => ({
    Success: true,
    Candidates: [ENTRY_A, ENTRY_B],
    TotalDebits: debits,
    TotalCredits: debits,
    GrossDebits: debits,
    GrossCredits: debits,
    OutOfOrderSkipCount: skips,
    BeforePostingStartCount: 0, AfterPostingDateCount: 0, AfterPostingDateEntries: [],
  });

  beforeEach(() => {
    // Building needs the batch-operator grant (#448); the signed-in user holds it.
    signInAs(APPROVER_USER_ID);
    stubCompanyProfiles([]);
    stubBatchedViews(() => viewResult([], 0));
    pending = [];
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'PreviewJournalEntryBatch').mockImplementation(
      () => new Promise<PreviewJournalEntryBatchResult>((resolve, reject) => pending.push({ resolve, reject })),
    );
  });

  /** Renders the page and opens the modal with its first preview settled: both entries ticked. */
  async function openModal(): Promise<AccountingBatchesPageComponent> {
    const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const page = fixture.componentInstance;
    const opened = page.OpenBuildBatchModal();
    pending[0].resolve(totals(300, 0));
    await opened;
    expect(page.PreviewTotalDebits).toBe(300);
    return page;
  }

  it('applies only the latest response when an earlier one settles last', async () => {
    const page = await openModal();
    const untickA = page.ToggleEntry(ENTRY_A.ID); // previews B only
    const untickB = page.ToggleEntry(ENTRY_B.ID); // previews nothing ticked
    expect(pending).toHaveLength(3);

    pending[2].resolve(totals(0, 0));
    await untickB;
    expect(page.PreviewTotalDebits).toBe(0);
    expect(page.IsPreviewLoading).toBe(false);

    pending[1].resolve(totals(200, 1)); // the stale answer arrives last
    await untickA;
    expect(page.PreviewTotalDebits).toBe(0);
    expect(page.PreviewOutOfOrderSkipCount).toBe(0);
    expect(page.IsPreviewLoading).toBe(false);
  });

  it('stays loading until the latest request settles, even when an earlier one settles first', async () => {
    const page = await openModal();
    const first = page.ToggleEntry(ENTRY_A.ID);
    const second = page.ToggleEntry(ENTRY_B.ID);

    pending[1].resolve(totals(200, 1));
    await first;
    expect(page.IsPreviewLoading, 'an older response does not end the loading state').toBe(true);
    expect(page.PreviewTotalDebits, 'nor is it applied').toBe(300);

    pending[2].resolve(totals(0, 0));
    await second;
    expect(page.IsPreviewLoading).toBe(false);
    expect(page.PreviewTotalDebits).toBe(0);
  });

  it('ignores a failure from a superseded request', async () => {
    const page = await openModal();
    const first = page.ToggleEntry(ENTRY_A.ID);
    const second = page.ToggleEntry(ENTRY_B.ID);

    pending[2].resolve(totals(0, 0));
    await second;
    pending[1].reject(new Error('timeout'));
    await first;
    expect(page.ModalErrorMessage).toBeNull();
    expect(page.PreviewTotalDebits).toBe(0);
  });

  it('drops a response that arrives after the modal is closed', async () => {
    const page = await openModal();
    const toggled = page.ToggleEntry(ENTRY_A.ID);
    page.CloseBuildBatchModal();
    expect(page.IsPreviewLoading).toBe(false);

    pending[1].resolve(totals(200, 1));
    await toggled;
    expect(page.PreviewTotalDebits).toBe(300);
    expect(page.IsPreviewLoading).toBe(false);
  });
});

/**
 * The Build Batch modal's selection (golive #284): every candidate, or an explicit include set sent
 * to the preview as it is. The fake server below answers the way previewBatch does: it filters the
 * pool by the criteria, totals only the included ids that are in that pool, and counts the
 * out-of-order skips with the engine's own function. A request built from the previous response's
 * candidates, the defect, makes the totals and the ticks on screen disagree after a filter change.
 */
describe('AccountingBatchesPageComponent — Build Batch selection after Clear All and filter changes (golive #284, DOM)', () => {
  useBusinessClock(AUGUST_CLOSE_IN_CHICAGO);

  const entry = (n: number, type: string, day: string, amount: number): PreviewEntryWire => ({
    ID: `je-${n}`, EntryNumber: `JE-${n}`, EffectiveDate: `${day}T00:00:00.000Z`, EntryTypeCode: type, CompanyID: 'co-1', Description: null, Amount: amount,
  });
  // Oldest first, the order the engine returns candidates in.
  const POOL: PreviewEntryWire[] = [
    entry(1, 'Invoice', '2026-08-01', 100),
    entry(2, 'RevenueRecognition', '2026-08-02', 30),
    entry(3, 'Invoice', '2026-08-03', 200),
    entry(4, 'RevenueRecognition', '2026-08-04', 40),
    entry(5, 'Invoice', '2026-08-05', 300),
  ];
  let previewCalls: PreviewJournalEntryBatchOptionsInput[];
  let buildCalls: BuildJournalEntryBatchOptionsInput[];

  /** The engine's outOfOrderSkipCount (JournalEntryBatchEngine.ts), copied: this package does not depend on the server one. */
  function outOfOrderSkipCount(rows: PreviewEntryWire[], included: ReadonlySet<string>): number {
    const newest = rows.reduce((last, r, i) => (included.has(r.ID) ? i : last), -1);
    return rows.slice(0, Math.max(newest, 0)).filter(r => !included.has(r.ID)).length;
  }

  /** Mirrors previewBatch: criteria filter, totals over included ∩ pool, outOfOrderSkipCount. */
  function fakePreview(options: PreviewJournalEntryBatchOptionsInput): PreviewJournalEntryBatchResult {
    const excludedTypes = new Set(options.ExcludeEntryTypeCodes ?? []);
    const rows = POOL.filter(e => !excludedTypes.has(e.EntryTypeCode));
    const included = new Set(options.IncludedJournalEntryIDs ?? rows.map(r => r.ID));
    const total = rows.filter(r => included.has(r.ID)).reduce((sum, r) => sum + r.Amount, 0);
    return {
      Success: true,
      Candidates: rows,
      TotalDebits: total,
      TotalCredits: total,
      GrossDebits: total,
      GrossCredits: total,
      OutOfOrderSkipCount: outOfOrderSkipCount(rows, included),
      BeforePostingStartCount: 0, AfterPostingDateCount: 0, AfterPostingDateEntries: [],
    };
  }

  beforeEach(() => {
    // Building needs the batch-operator grant (#448); the signed-in user holds it.
    signInAs(APPROVER_USER_ID);
    stubCompanyProfiles([{ ID: 'co-1', Name: 'Company One', ApprovalCFOUserID: APPROVER_USER_ID }]);
    stubBatchedViews(() => viewResult([], 0));
    previewCalls = [];
    buildCalls = [];
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'PreviewJournalEntryBatch').mockImplementation(async (options) => {
      previewCalls.push(options ?? {});
      return fakePreview(options ?? {});
    });
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'BuildJournalEntryBatch').mockImplementation(async (options) => {
      buildCalls.push(options as BuildJournalEntryBatchOptionsInput);
      return { Success: true, SummaryLineCount: 1, TotalDebits: 0, TotalCredits: 0, JECount: 1, CompanyCount: 1, NothingToBatch: false };
    });
  });

  async function openModal(): Promise<ComponentFixture<AccountingBatchesPageComponent>> {
    const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await fixture.componentInstance.OpenBuildBatchModal();
    fixture.detectChanges();
    return fixture;
  }

  /** Clicks a checkbox the way an operator does and waits for the preview it fires to land. */
  async function click(fixture: ComponentFixture<AccountingBatchesPageComponent>, selector: string): Promise<void> {
    const box = fixture.nativeElement.querySelector(selector) as HTMLInputElement | null;
    expect(box, `${selector} is on screen`).not.toBeNull();
    box!.click();
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.IsPreviewLoading).toBe(false));
    fixture.detectChanges();
  }

  const revRecFilter = 'label.mja-modal-checkbox-label input[type="checkbox"]';
  const clearAll = 'input[aria-label="Include every candidate"]';
  const row = (n: number) => `input[aria-label="Include JE-${n}"]`;

  /** What the operator reads: the header count, Entry Totals, the warning, the ticks and the Build button. */
  function screen(fixture: ComponentFixture<AccountingBatchesPageComponent>) {
    const el = fixture.nativeElement as HTMLElement;
    const fact = (label: string) =>
      Array.from(el.querySelectorAll('.mja-fact-item'))
        .find(f => f.querySelector('.mja-fact-lbl')?.textContent?.trim() === label)
        ?.querySelectorAll('.mja-fact-val');
    const build = Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes('Build Batch (')) as HTMLButtonElement | undefined;
    return {
      Including: fact('Including')?.[0]?.textContent?.trim(),
      EntryTotals: Array.from(fact('Entry Totals') ?? [], (v: Element) => v.textContent?.trim()).join(' '),
      Warning: el.querySelector('.mja-banner[role="status"]')?.textContent?.replace(/\s+/g, ' ').trim() ?? null,
      Ticked: Array.from(el.querySelectorAll<HTMLInputElement>('.mja-modal-table tbody input[type="checkbox"]'))
        .filter(b => b.checked)
        .map(b => b.getAttribute('aria-label')?.replace('Include ', '')),
      Build: build?.textContent?.trim(),
      BuildEnabled: build ? !build.disabled : false,
    };
  }

  it('after Clear All, unticking Exclude Rev Rec brings the recognition entries in unticked, and the totals stay at zero', async () => {
    const fixture = await openModal();
    expect(screen(fixture)).toMatchObject({ Including: '3 of 3 JEs', EntryTotals: 'Dr $600.00 Cr $600.00', Build: 'Build Batch (3)', BuildEnabled: true });

    await click(fixture, clearAll);
    expect(previewCalls.at(-1)?.IncludedJournalEntryIDs).toEqual([]);
    expect(screen(fixture)).toMatchObject({ Including: '0 of 3 JEs', EntryTotals: 'Dr $0.00 Cr $0.00', Ticked: [], Build: 'Build Batch (0)', BuildEnabled: false });

    await click(fixture, revRecFilter);
    expect(previewCalls.at(-1)).toMatchObject({ ExcludeEntryTypeCodes: null, IncludedJournalEntryIDs: [] });
    expect(screen(fixture)).toEqual({
      Including: '0 of 5 JEs',
      EntryTotals: 'Dr $0.00 Cr $0.00',
      Warning: null,
      Ticked: [],
      Build: 'Build Batch (0)',
      BuildEnabled: false,
    });
  });

  it('ticking one entry then totals that entry alone, counts the older unticked ones in the warning, and builds only it', async () => {
    const fixture = await openModal();
    await click(fixture, clearAll);
    await click(fixture, revRecFilter);

    await click(fixture, row(3));
    expect(previewCalls.at(-1)?.IncludedJournalEntryIDs).toEqual(['je-3']);
    expect(screen(fixture)).toEqual({
      Including: '1 of 5 JEs',
      EntryTotals: 'Dr $200.00 Cr $200.00',
      Warning: expect.stringContaining('2 excluded entries are older than an entry you included'),
      Ticked: ['JE-3'],
      Build: 'Build Batch (1)',
      BuildEnabled: true,
    });

    await fixture.componentInstance.ExecuteBuildBatch();
    expect(buildCalls.map(c => c.JournalEntryIDs)).toEqual([['je-3']]);
  });

  it('a filter change after unticking one keeps the request and the ticks the same selection', async () => {
    const fixture = await openModal();
    await click(fixture, row(1));
    expect(previewCalls.at(-1)?.IncludedJournalEntryIDs).toEqual(['je-3', 'je-5']);

    await click(fixture, revRecFilter);
    expect(previewCalls.at(-1)?.IncludedJournalEntryIDs).toEqual(['je-3', 'je-5']);
    expect(screen(fixture)).toEqual({
      Including: '2 of 5 JEs',
      EntryTotals: 'Dr $500.00 Cr $500.00',
      Warning: expect.stringContaining('3 excluded entries are older than an entry you included'),
      Ticked: ['JE-3', 'JE-5'],
      Build: 'Build Batch (2)',
      BuildEnabled: true,
    });
  });

  it('ticking every candidate again sends no selection, so later entries come in ticked', async () => {
    const fixture = await openModal();
    await click(fixture, clearAll);
    await click(fixture, clearAll);
    expect(previewCalls.at(-1)?.IncludedJournalEntryIDs).toBeNull();

    await click(fixture, revRecFilter);
    expect(screen(fixture)).toMatchObject({ Including: '5 of 5 JEs', EntryTotals: 'Dr $670.00 Cr $670.00', Build: 'Build Batch (5)' });
  });

  it('bounds the preview pool by the posting date and sends only the ticked entries on Build (#402)', async () => {
    const futureEntry: PreviewEntryWire = entry(6, 'Invoice', '2026-09-05', 999);
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'PreviewJournalEntryBatch').mockImplementation(async (options) => {
      previewCalls.push(options ?? {});
      const end = options?.PostingDate ?? BUSINESS_DAY;
      const excludedTypes = new Set(options?.ExcludeEntryTypeCodes ?? []);
      const rows = [...POOL, futureEntry].filter(
        e => !excludedTypes.has(e.EntryTypeCode) && e.EffectiveDate.slice(0, 10) <= end,
      );
      const included = new Set(options?.IncludedJournalEntryIDs ?? rows.map(r => r.ID));
      const total = rows.filter(r => included.has(r.ID)).reduce((sum, r) => sum + r.Amount, 0);
      return {
        Success: true,
        Candidates: rows,
        TotalDebits: total,
        TotalCredits: total,
        GrossDebits: total,
        GrossCredits: total,
        OutOfOrderSkipCount: outOfOrderSkipCount(rows, included),
        BeforePostingStartCount: 0,
        AfterPostingDateCount: 0,
        AfterPostingDateEntries: [],
      };
    });

    const fixture = await openModal();
    expect(previewCalls.at(-1)?.PostingDate).toBe(BUSINESS_DAY);
    // JE-6 (2026-09-05) is dated after the posting date (2026-08-31) and is not offered in the pool.
    expect(fixture.componentInstance.PreviewEntries.map(c => c.ID)).toEqual(['je-1', 'je-3', 'je-5']);

    // Untick JE-3 so only JE-1 and JE-5 remain ticked, then build.
    await click(fixture, row(3));
    await fixture.componentInstance.ExecuteBuildBatch();
    expect(buildCalls).toHaveLength(1);
    expect(buildCalls[0]).toMatchObject({
      PostingDate: BUSINESS_DAY,
      JournalEntryIDs: ['je-1', 'je-5'],
    });
  });
});

describe('AccountingBatchesPageComponent — Cancel a batch (#183, golive #302)', () => {
  const APPROVED: BatchItem = {
    ...LISTED_BATCH, ID: '00000000-0000-0000-0000-000000000002', JournalEntryBatchNumber: 'JEB-TEST-0002', Status: 'Approved', ApprovedByUserID: APPROVED_BY_USER_ID,
  };
  const FAILED: BatchItem = {
    ...LISTED_BATCH, ID: '00000000-0000-0000-0000-000000000003', JournalEntryBatchNumber: 'JEB-TEST-0003', Status: 'Failed', ApprovedByUserID: APPROVED_BY_USER_ID,
  };
  let cancelCalls: { ID: string; Reason: string; Confirm: boolean }[];
  /**
   * What the server answers an unconfirmed Failed cancel, standing in for its ERP lookup (#207):
   * null = nothing posted, so it cancels; otherwise the refusal the operator must answer.
   */
  let unconfirmedFailedAnswer: CancelJournalEntryBatchResult | null;

  beforeEach(() => {
    // The company's approver may cancel at every status these cases cover.
    signInAs(APPROVER_USER_ID);
    stubCompanyProfiles([{ ID: COMPANY_ID, ApprovalCFOUserID: APPROVER_USER_ID }]);
    stubBatchedViews((p: RunViewParams) => {
      if (p.EntityName === BATCH_ENTITY) return viewResult([LISTED_BATCH, APPROVED, FAILED]);
      return viewResult([], 0);
    });
    // The dialog reads the cancel reason's limit from the batch entity's metadata when it opens (#307).
    const signedInUser = Metadata.Provider.CurrentUser;
    vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue({
      CurrentUser: signedInUser,
      Authorizations: BatchOperatorCatalog(),
      EntityByName: (name: string) => (name === BATCH_ENTITY ? { Fields: [{ Name: 'CancelReason', MaxLength: 1000 }, { Name: 'ArchiveReason', MaxLength: 500 }] } : undefined),
    } as unknown as IMetadataProvider);
    cancelCalls = [];
    unconfirmedFailedAnswer = null;
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'CancelBatch').mockImplementation(async (id, reason, confirm = false) => {
      cancelCalls.push({ ID: id, Reason: reason, Confirm: confirm });
      if (id === FAILED.ID && !confirm && unconfirmedFailedAnswer) return unconfirmedFailedAnswer;
      return { Success: true, Status: 'Cancelled' };
    });
  });

  async function render(): Promise<AccountingBatchesPageComponent> {
    const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    return fixture.componentInstance;
  }

  it('offers Cancel on Pending (golive #302), Approved and Failed batches but not on a closed one', async () => {
    const page = await render();
    expect(page.CanCancel(LISTED_BATCH)).toBe(true);
    expect(page.CanCancel(APPROVED)).toBe(true);
    expect(page.CanCancel(FAILED)).toBe(true);
    expect(page.CanCancel({ ...LISTED_BATCH, Status: 'Cancelled' })).toBe(false);
    expect(page.CanCancel({ ...LISTED_BATCH, Status: 'Posted' })).toBe(false);
  });

  it('offers neither Cancel nor Archive on a Failed batch carrying the ERP reference: the ERP accepted it (#412, #413)', async () => {
    const page = await render();
    const accepted = { ...FAILED, ExternalJournalEntryBatchRef: 'G00042' };
    expect(page.CanArchive(FAILED)).toBe(true);
    expect(page.CanCancel(accepted)).toBe(false);
    expect(page.CanArchive(accepted)).toBe(false);
  });

  it('cancels a Pending batch with the reason, unconfirmed (golive #302)', async () => {
    const page = await render();
    page.OnCancel(LISTED_BATCH, new Event('click'));
    page.ActionDialog.Reason = '  Built with the wrong entries  ';
    await page.ConfirmActionDialog();
    expect(cancelCalls).toEqual([{ ID: LISTED_BATCH.ID, Reason: 'Built with the wrong entries', Confirm: false }]);
    expect(page.ActionMessageIsError).toBe(false);
    expect(page.ActionDialog.IsOpen).toBe(false);
  });

  it('does not cancel with a blank reason', async () => {
    const page = await render();
    page.OnCancel(APPROVED, new Event('click'));
    page.ActionDialog.Reason = '   ';
    await page.ConfirmActionDialog();
    expect(cancelCalls).toEqual([]);
  });

  it('cancels an Approved batch without the ERP confirmation', async () => {
    const page = await render();
    page.OnCancel(APPROVED, new Event('click'));
    page.ActionDialog.Reason = '  wrong period  ';
    await page.ConfirmActionDialog();
    expect(cancelCalls).toEqual([{ ID: APPROVED.ID, Reason: 'wrong period', Confirm: false }]);
    expect(page.ActionMessageIsError).toBe(false);
    expect(page.ActionDialog.IsOpen).toBe(false);
  });

  it('cancels a Failed batch on the first attempt, unconfirmed, when the server finds nothing in the ERP', async () => {
    const page = await render();
    page.OnCancel(FAILED, new Event('click'));
    page.ActionDialog.Reason = 'ERP rejected the journal';
    await page.ConfirmActionDialog();
    expect(cancelCalls).toEqual([{ ID: FAILED.ID, Reason: 'ERP rejected the journal', Confirm: false }]);
    expect(page.ActionDialog.IsOpen).toBe(false);
    expect(page.ActionMessageIsError).toBe(false);
  });

  it('asks for the ERP check only when the server cannot settle it, then sends the confirmation', async () => {
    unconfirmedFailedAnswer = { Success: true, Status: 'Failed', ConfirmationRequired: 'could not check the ERP for document JEB-TEST-0003: timeout', ConfirmationKind: 'Error' };
    const page = await render();
    page.OnCancel(FAILED, new Event('click'));
    page.ActionDialog.Reason = 'ERP rejected the journal';
    await page.ConfirmActionDialog();

    expect(page.ActionDialog.IsOpen).toBe(true);
    expect(page.ActionDialog.ERPCheckReason).toMatch(/could not check the ERP/);
    expect(page.ActionDialog.CanConfirm).toBe(true); // "It has not posted — cancel batch" is the operator's word

    await page.ConfirmActionDialog();
    expect(cancelCalls.map((c) => c.Confirm)).toEqual([false, true]);
    expect(page.ActionDialog.IsOpen).toBe(false);
  });

  it('needs the batch number retyped to cancel past a Mismatch', async () => {
    unconfirmedFailedAnswer = { Success: true, Status: 'Failed', ConfirmationRequired: 'the ERP already holds document JEB-TEST-0003, and it does not match', ConfirmationKind: 'Mismatch' };
    const page = await render();
    page.OnCancel(FAILED, new Event('click'));
    page.ActionDialog.Reason = 'ERP rejected the journal';
    await page.ConfirmActionDialog();

    expect(page.ActionDialog.CanConfirm).toBe(false);
    page.ActionDialog.MismatchText = 'JEB-TEST-000';
    expect(page.ActionDialog.CanConfirm).toBe(false);
    page.ActionDialog.MismatchText = 'JEB-TEST-0003';
    expect(page.ActionDialog.CanConfirm).toBe(true);
    await page.ConfirmActionDialog();
    expect(cancelCalls.map((c) => c.Confirm)).toEqual([false, true]);
  });

  it('shows the refusal when the ERP holds the batch, and does not ask to override it', async () => {
    unconfirmedFailedAnswer = { Success: false, ErrorMessage: 'the ERP already holds document JEB-TEST-0003 and it matches this batch, so the batch posted. Retry it from Dispatch status instead' };
    const page = await render();
    page.OnCancel(FAILED, new Event('click'));
    page.ActionDialog.Reason = 'ERP rejected the journal';
    await page.ConfirmActionDialog();

    expect(cancelCalls).toHaveLength(1);
    expect(page.ActionMessageIsError).toBe(true);
    expect(page.ActionMessage).toMatch(/so the batch posted/);
    expect(page.ActionDialog.ERPCheckReason).toBeNull();
    expect(page.ActionDialog.IsOpen).toBe(false); // the refusal is on the page, not behind the modal
  });

  it('holds back a cancel reason longer than the batch\'s CancelReason metadata reports (#307)', async () => {
    const page = await render();
    page.OnCancel(LISTED_BATCH, new Event('click'));
    expect(page.ActionDialog.ReasonMaxLength).toBe(1000);
    page.ActionDialog.Reason = 'x'.repeat(1001);
    expect(page.ActionDialog.ReasonProblem).toBe('This reason is 1001 characters; the limit is 1000.');
    expect(page.ActionDialog.CanConfirm).toBe(false);
  });
});

/**
 * golive #325: a Cancel or Archive whose response is lost (a gateway timeout) may still have gone
 * through on the server. The list reloads after every answer, so it shows the batch's real status
 * instead of inviting a second attempt.
 */
describe('AccountingBatchesPageComponent — a failed Cancel or Archive reloads the list (golive #325)', () => {
  const TIMEOUT = 'GraphQL Error (Code: 504)';
  let listedStatus: string;
  let batchReads: number;

  beforeEach(() => {
    listedStatus = 'Pending';
    batchReads = 0;
    stubCompanyProfiles([]);
    stubBatchedViews((p: RunViewParams) => {
      if (p.EntityName !== BATCH_ENTITY) return viewResult([], 0);
      batchReads++;
      return viewResult([{ ...LISTED_BATCH, Status: listedStatus }]);
    });
    signInAs(BUILDER_USER_ID);
    const signedInUser = Metadata.Provider.CurrentUser;
    vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue({
      CurrentUser: signedInUser,
      Authorizations: BatchOperatorCatalog(),
      EntityByName: (name: string) => (name === BATCH_ENTITY ? { Fields: [{ Name: 'CancelReason', MaxLength: 1000 }, { Name: 'ArchiveReason', MaxLength: 500 }] } : undefined),
    } as unknown as IMetadataProvider);
  });

  async function render(): Promise<AccountingBatchesPageComponent> {
    const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    return fixture.componentInstance;
  }

  it('shows the batch Cancelled, and the error, when the cancel went through but its response timed out', async () => {
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'CancelBatch').mockImplementation(async () => {
      listedStatus = 'Cancelled';
      return { Success: false, ErrorMessage: TIMEOUT };
    });
    const page = await render();
    page.OnCancel(LISTED_BATCH, new Event('click'));
    page.ActionDialog.Reason = 'Built with the wrong entries';
    await page.ConfirmActionDialog();

    expect(batchReads).toBe(2);
    expect(page.Batches.map((b) => b.Status)).toEqual(['Cancelled']);
    expect(page.ActionMessageIsError).toBe(true);
    expect(page.ActionMessage).toBe(TIMEOUT);
  });

  it('shows the batch Archived, and the error, when the archive went through but its response timed out', async () => {
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'ArchiveBatch').mockImplementation(async () => {
      listedStatus = 'Archived';
      return { Success: false, ErrorMessage: TIMEOUT };
    });
    const page = await render();
    page.OnArchive(LISTED_BATCH, new Event('click'));
    page.ActionDialog.Reason = 'Posted in the legacy system';
    await page.ConfirmActionDialog();

    expect(batchReads).toBe(2);
    expect(page.Batches.map((b) => b.Status)).toEqual(['Archived']);
    expect(page.ActionMessageIsError).toBe(true);
    expect(page.ActionMessage).toBe(TIMEOUT);
  });
});

/**
 * The Cancel button shows only to the users the server lets cancel the batch. On a Pending batch
 * (#308): the company's approver or the batch's builder; a batch the nightly job built has the system
 * user as its builder, so only the approver sees it. Past approval (#339): the company's approver or
 * the user who approved the batch.
 */
describe('AccountingBatchesPageComponent — who sees Cancel (#308, #339, DOM)', () => {
  const NIGHTLY: BatchItem = {
    ...LISTED_BATCH,
    ID: '00000000-0000-0000-0000-000000000004',
    JournalEntryBatchNumber: 'JEB-TEST-0004',
    BatchedByUserID: SYSTEM_USER_ID,
  };
  const APPROVED: BatchItem = {
    ...LISTED_BATCH, ID: '00000000-0000-0000-0000-000000000002', JournalEntryBatchNumber: 'JEB-TEST-0002', Status: 'Approved', ApprovedByUserID: APPROVED_BY_USER_ID,
  };
  /** The profile read the page answers with; a case can make it fail. */
  let profilesRead: boolean;

  beforeEach(() => {
    profilesRead = true;
    vi.spyOn(AccountingEngineBase.Instance, 'Config').mockImplementation(async () => {
      if (!profilesRead) throw new Error('read refused');
    });
    vi.spyOn(AccountingEngineBase.Instance, 'CompanyProfiles', 'get').mockReturnValue([
      { ID: COMPANY_ID, ApprovalCFOUserID: APPROVER_USER_ID } as unknown as mjBizAppsAccountingAccountingCompanyProfileEntity,
    ]);
    stubBatchedViews((p: RunViewParams) => {
      if (p.EntityName === BATCH_ENTITY) return viewResult([LISTED_BATCH, NIGHTLY, APPROVED]);
      return viewResult([], 0);
    });
  });

  /** The batch numbers whose row shows a Cancel button. */
  async function rowsOfferingCancel(): Promise<string[]> {
    const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    fixture.detectChanges();
    const rows: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('tr'));
    return rows
      .filter(row => Array.from(row.querySelectorAll('button')).some(b => b.textContent?.trim() === 'Cancel'))
      .map(row => row.querySelector('.mja-batch-num')?.textContent?.trim() ?? '');
  }

  it("shows the builder Cancel on their own Pending batch, not on the nightly job's, and not past approval", async () => {
    signInAs(BUILDER_USER_ID);
    expect(await rowsOfferingCancel()).toEqual(['JEB-TEST-0001']);
  });

  it("shows the company's approver Cancel on every Pending batch, the nightly job's included", async () => {
    signInAs(APPROVER_USER_ID);
    expect(await rowsOfferingCancel()).toEqual(['JEB-TEST-0001', 'JEB-TEST-0004', 'JEB-TEST-0002']);
  });

  it('shows the user who approved a batch Cancel on it, and not on the Pending batches', async () => {
    signInAs(APPROVED_BY_USER_ID);
    expect(await rowsOfferingCancel()).toEqual(['JEB-TEST-0002']);
  });

  it('shows anyone else no Cancel', async () => {
    signInAs(OTHER_USER_ID);
    expect(await rowsOfferingCancel()).toEqual([]);
  });

  it('shows Cancel only to the builder and the user who approved the batch when the approvers cannot be read', async () => {
    profilesRead = false;
    signInAs(APPROVER_USER_ID);
    expect(await rowsOfferingCancel()).toEqual([]);
    signInAs(BUILDER_USER_ID);
    expect(await rowsOfferingCancel()).toEqual(['JEB-TEST-0001']);
    signInAs(APPROVED_BY_USER_ID);
    expect(await rowsOfferingCancel()).toEqual(['JEB-TEST-0002']);
  });
});

describe('AccountingBatchesPageComponent — Build Batch needs the batch-operator grant (#448, DOM)', () => {
  beforeEach(() => {
    stubCompanyProfiles([{ ID: COMPANY_ID, Name: 'Test Company', ApprovalCFOUserID: APPROVER_USER_ID }]);
    stubBatchedViews((p: RunViewParams) => {
      if (p.EntityName === BATCH_ENTITY) return viewResult([LISTED_BATCH]);
      return viewResult([], 0);
    });
  });

  /** The page rendered for a user who holds the grant, or not. */
  async function render(holdsGrant: boolean): Promise<ComponentFixture<AccountingBatchesPageComponent>> {
    const user = new UserInfo();
    user.ID = APPROVER_USER_ID;
    const provider = { CurrentUser: user, Authorizations: BatchOperatorCatalog(holdsGrant ? [APPROVER_USER_ID] : []) };
    vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue(provider as unknown as IMetadataProvider);
    const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    fixture.detectChanges();
    return fixture;
  }

  const headerBuild = (fixture: ComponentFixture<AccountingBatchesPageComponent>): HTMLButtonElement | undefined =>
    [...fixture.nativeElement.querySelectorAll('.mja-actions button')].find((b: HTMLButtonElement) => b.textContent?.trim() === 'Build Batch');

  it('shows a holder Build Batch', async () => {
    expect(headerBuild(await render(true))).toBeDefined();
  });

  it('hides Build Batch from anyone else, and the dialog does not open', async () => {
    const fixture = await render(false);
    expect(headerBuild(fixture)).toBeUndefined();
    await fixture.componentInstance.OpenBuildBatchModal();
    expect(fixture.componentInstance.BuildModalVisible).toBe(false);
  });
});

/**
 * #466: the Batches page is the app's one batch list, so the batch built here is approved and sent
 * from here too. Approve and Reject show on a Pending batch to the company's approver who did not
 * build it (#339); Dispatch on an Approved batch and Retry on a Failed one to holders of the
 * batch-operator grant (#448). The server stays the authority for each.
 */
describe('AccountingBatchesPageComponent — Approve, Reject, Dispatch and Retry (#466, DOM)', () => {
  const PENDING = LISTED_BATCH;
  const APPROVED: BatchItem = {
    ...LISTED_BATCH, ID: '00000000-0000-0000-0000-000000000002', JournalEntryBatchNumber: 'JEB-TEST-0002', Status: 'Approved', ApprovedByUserID: APPROVER_USER_ID,
  };
  const FAILED: BatchItem = {
    ...LISTED_BATCH, ID: '00000000-0000-0000-0000-000000000003', JournalEntryBatchNumber: 'JEB-TEST-0003', Status: 'Failed', ApprovedByUserID: APPROVER_USER_ID,
  };
  let batchReads: number;

  beforeEach(() => {
    batchReads = 0;
    stubCompanyProfiles([{ ID: COMPANY_ID, ApprovalCFOUserID: APPROVER_USER_ID }]);
    stubBatchedViews((p: RunViewParams) => {
      if (p.EntityName === BATCH_ENTITY) {
        batchReads++;
        return viewResult([PENDING, APPROVED, FAILED]);
      }
      return viewResult([], 0);
    });
  });

  /** Sign in as `userId`, holding the batch-operator grant or not. */
  function signInHolding(userId: string, holdsGrant: boolean): void {
    const user = new UserInfo();
    user.ID = userId;
    const provider = {
      CurrentUser: user,
      Authorizations: BatchOperatorCatalog(holdsGrant ? [userId] : []),
      // The Reject dialog reads the cancel reason's limit from the batch entity's metadata when it opens (#307).
      EntityByName: (name: string) => (name === BATCH_ENTITY ? { Fields: [{ Name: 'CancelReason', MaxLength: 1000 }, { Name: 'ArchiveReason', MaxLength: 500 }] } : undefined),
    };
    vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue(provider as unknown as IMetadataProvider);
  }

  async function render(): Promise<ComponentFixture<AccountingBatchesPageComponent>> {
    const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    fixture.detectChanges();
    return fixture;
  }

  /** Each row's batch number and its action buttons' labels. */
  function rowActions(fixture: ComponentFixture<AccountingBatchesPageComponent>): Record<string, string[]> {
    const rows: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('tbody tr'));
    return Object.fromEntries(rows.map(row => [
      row.querySelector('.mja-batch-num')?.textContent?.trim() ?? '',
      Array.from(row.querySelectorAll('button')).map(b => b.textContent?.trim() ?? ''),
    ]));
  }

  it("shows the company's approver Approve and Reject on a Pending batch, Dispatch on an Approved one and Retry on a Failed one", async () => {
    signInHolding(APPROVER_USER_ID, true);
    const actions = rowActions(await render());
    expect(actions['JEB-TEST-0001'].slice(0, 2)).toEqual(['Approve', 'Reject']);
    expect(actions['JEB-TEST-0002'][0]).toBe('Dispatch');
    expect(actions['JEB-TEST-0003'][0]).toBe('Retry');
  });

  it('shows the builder no Approve or Reject on their own batch (separation of duties)', async () => {
    signInHolding(BUILDER_USER_ID, true);
    const actions = rowActions(await render());
    expect(actions['JEB-TEST-0001']).not.toContain('Approve');
    expect(actions['JEB-TEST-0001']).not.toContain('Reject');
  });

  it('shows Dispatch and Retry only to holders of the batch-operator grant', async () => {
    signInHolding(OTHER_USER_ID, false);
    const actions = rowActions(await render());
    expect(actions['JEB-TEST-0002']).not.toContain('Dispatch');
    expect(actions['JEB-TEST-0003']).not.toContain('Retry');
  });

  it('Approve records the decision, reloads the list and does not open the record', async () => {
    signInHolding(APPROVER_USER_ID, true);
    const decide = vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'RecordDecision').mockResolvedValue({ Success: true });
    const fixture = await render();
    const page = fixture.componentInstance;
    const opened = vi.spyOn(page, 'OpenBatchRecord').mockImplementation(() => undefined);
    const before = batchReads;

    const approve = Array.from<HTMLButtonElement>(fixture.nativeElement.querySelectorAll('tbody tr button')).find(b => b.textContent?.trim() === 'Approve');
    approve?.click();
    await vi.waitFor(() => expect(page.DecidingBatchID).toBeNull());

    expect(decide).toHaveBeenCalledWith(PENDING.ID, 'Approved');
    expect(opened).not.toHaveBeenCalled();
    expect(batchReads).toBeGreaterThan(before);
    expect(page.ActionMessageIsError).toBe(false);
    expect(page.ActionMessage).toBe('Approved batch JEB-TEST-0001. It can now be dispatched to BusinessCentral.');
  });

  it('Reject asks for a reason and records it as the decision notes', async () => {
    signInHolding(APPROVER_USER_ID, true);
    const decide = vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'RecordDecision').mockResolvedValue({ Success: true });
    const page = (await render()).componentInstance;

    page.OnReject(PENDING, new Event('click'));
    expect(page.ActionDialog.Action).toBe('Reject');
    expect(decide).not.toHaveBeenCalled();

    page.ActionDialog.Reason = '  wrong posting date  ';
    await page.ConfirmActionDialog();
    expect(decide).toHaveBeenCalledWith(PENDING.ID, 'Rejected', 'wrong posting date');
    expect(page.ActionDialog.IsOpen).toBe(false);
    expect(page.DecidingBatchID).toBeNull();
  });

  it('Dispatch reports a batch that did not post as an error', async () => {
    signInHolding(APPROVER_USER_ID, true);
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'DispatchJournalEntryBatch').mockResolvedValue({ Success: true, Status: 'Failed' });
    const page = (await render()).componentInstance;

    await page.OnDispatch(APPROVED, new Event('click'));
    expect(page.ActionMessageIsError).toBe(true);
    expect(page.ActionMessage).toContain('JEB-TEST-0002 did not post; it is Failed.');
  });

  it("Retry opens the retry dialog when the ERP lookup cannot settle it, and retries with the operator's word", async () => {
    signInHolding(APPROVER_USER_ID, true);
    const confirms: boolean[] = [];
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'DispatchJournalEntryBatch').mockImplementation(async (_id, confirm = false) => {
      confirms.push(confirm);
      return confirm
        ? { Success: true, Status: 'Posted', ExternalJournalEntryBatchRef: 'BC-1' }
        : { Success: true, Status: 'Failed', ConfirmationRequired: 'the ERP lookup failed', ConfirmationKind: 'Unavailable' };
    });
    const page = (await render()).componentInstance;

    await page.OnDispatch(FAILED, new Event('click'));
    expect(page.RetryConfirm.Batch).toBe(FAILED);
    expect(page.DispatchingBatchID).toBeNull();

    await page.ConfirmRetry();
    expect(confirms).toEqual([false, true]);
    expect(page.RetryConfirm.IsOpen).toBe(false);
    expect(page.ActionMessage).toBe('Dispatched batch JEB-TEST-0003 to BusinessCentral: Posted (ref BC-1).');
  });
});

/**
 * THE PAGE CARRIES ITS OWN SCROLLBAR (bc-aidp-next-golive#367).
 *
 * Reported together with the dashboard, and the same defect: the shell sizes this host to its
 * content pane and clips what overflows, with no window scrollbar behind it, so looking for Sent
 * batches below the first screen found nothing to scroll. The host was height:100% with overflow
 * left at its initial `visible`, and the layout inside it min-height:100% with no scroller either.
 *
 * Measured in a browser against the shipped rules, ten cards in a 300px pane: clientHeight 300
 * against scrollHeight 704, and scrollTop stayed 0 on the host, the layout and the document alike.
 */
describe('AccountingBatchesPageComponent — the batches page scrolls (DOM)', () => {
  const css = ComponentCss(AccountingBatchesPageComponent);

  it('hides overflow on the host, so the scrollbar belongs to the page and not the shell', () => {
    const host = RuleBody(css, '[_nghost');
    expect(host).toContain('overflow: hidden');
    expect(host).toContain('height: 100%');
  });

  it('scrolls the layout, and does not let it grow past the host instead', () => {
    const layout = RuleBody(css, '.mja-batches-layout[');
    expect(layout).toContain('overflow-y: auto');
    expect(layout).toContain('min-height: 0');
    // min-height:100% is what made this box taller than the thing meant to scroll it.
    expect(layout).not.toContain('min-height: 100%');
  });
});

describe('AccountingBatchesPageComponent — Single-company Build Batch dialog (#366, DOM)', () => {
  useBusinessClock(AUGUST_CLOSE_IN_CHICAGO);
  const COMPANY_TWO_ID = '00000000-0000-0000-0000-0000000000c2';
  let previewCalls: PreviewJournalEntryBatchOptionsInput[];
  let buildCalls: BuildJournalEntryBatchOptionsInput[];

  beforeEach(() => {
    signInAs(BUILDER_USER_ID);
    stubCompanyProfiles([
      { ID: COMPANY_ID, Name: 'Alpha Co', ApprovalCFOUserID: APPROVER_USER_ID },
      { ID: COMPANY_TWO_ID, Name: 'Beta Co', ApprovalCFOUserID: APPROVER_USER_ID },
    ]);
    stubBatchedViews((p: RunViewParams) => {
      if (p.EntityName === BATCH_ENTITY) return viewResult([LISTED_BATCH]);
      return viewResult([], 0);
    });
    previewCalls = [];
    buildCalls = [];
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'PreviewJournalEntryBatch').mockImplementation(async (options) => {
      previewCalls.push(options ?? {});
      return {
        Success: true,
        Candidates: [{ ID: 'je-1', EntryNumber: 'JE-1', EffectiveDate: '2026-08-15T00:00:00.000Z', EntryTypeCode: 'Manual', CompanyID: COMPANY_TWO_ID, Description: null, Amount: 100 }],
        TotalDebits: 100,
        TotalCredits: 100,
        GrossDebits: 100,
        GrossCredits: 100,
        OutOfOrderSkipCount: 0,
        BeforePostingStartCount: 0, AfterPostingDateCount: 0, AfterPostingDateEntries: [],
      };
    });
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'BuildJournalEntryBatch').mockImplementation(async (options) => {
      buildCalls.push(options as BuildJournalEntryBatchOptionsInput);
      return { Success: true, SummaryLineCount: 1, TotalDebits: 100, TotalCredits: 100, JECount: 1, CompanyCount: 1, NothingToBatch: false };
    });
  });

  it('requires selecting a company when multiple companies exist and previews only that company (#366)', async () => {
    const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));

    const page = fixture.componentInstance;
    expect(page.CompanyOptions).toEqual([
      { Label: 'Alpha Co', Value: COMPANY_ID },
      { Label: 'Beta Co', Value: COMPANY_TWO_ID },
    ]);

    await page.OpenBuildBatchModal();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('mj-dropdown[aria-label="Company"]')).not.toBeNull();
    expect(page.BuildCompanyID).toBe('');
    expect(page.BuildBlockedReason).toBe('Choose a company.');
    expect(page.CanBuild).toBe(false);

    page.BuildCompanyID = COMPANY_TWO_ID;
    await page.OnBuildPreviewFilterChange();
    fixture.detectChanges();

    expect(previewCalls.at(-1)?.CompanyIDs).toEqual([COMPANY_TWO_ID]);
    expect(page.BuildBlockedReason).toBeNull();
    expect(page.CanBuild).toBe(true);

    await page.ExecuteBuildBatch();
    expect(buildCalls).toHaveLength(1);
    expect(buildCalls[0].Source).toBe('Explicit');
    expect(buildCalls[0].JournalEntryIDs).toEqual(['je-1']);
    expect(buildCalls[0].CompanyID).toBeUndefined();
  });

  it('starts from every entry again when the company changes, so a hand-ticked set does not strand the build', async () => {
    const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));

    const page = fixture.componentInstance;
    await page.OpenBuildBatchModal();
    page.BuildCompanyID = COMPANY_ID;
    await page.OnBuildCompanyChange();
    await page.ToggleEntry('je-1');
    expect(page.IncludedCount).toBe(0);

    page.BuildCompanyID = COMPANY_TWO_ID;
    await page.OnBuildCompanyChange();
    expect(page.IncludedCount).toBe(1);
    expect(page.IncludedEntryIDs).toEqual(['je-1']);
    expect(page.BuildBlockedReason).toBeNull();
  });
});

describe('AccountingBatchesPageComponent — Archive permissions (#325) and 1024px action cell (#457, DOM)', () => {
  const PENDING = LISTED_BATCH;
  const APPROVED: BatchItem = {
    ...LISTED_BATCH, ID: '00000000-0000-0000-0000-000000000002', JournalEntryBatchNumber: 'JEB-TEST-0002', Status: 'Approved', ApprovedByUserID: APPROVED_BY_USER_ID,
  };
  const FAILED: BatchItem = {
    ...LISTED_BATCH, ID: '00000000-0000-0000-0000-000000000003', JournalEntryBatchNumber: 'JEB-TEST-0003', Status: 'Failed', ApprovedByUserID: APPROVED_BY_USER_ID,
  };

  beforeEach(() => {
    stubCompanyProfiles([{ ID: COMPANY_ID, Name: 'Test Company', ApprovalCFOUserID: APPROVER_USER_ID }]);
    stubBatchedViews((p: RunViewParams) => {
      if (p.EntityName === BATCH_ENTITY) return viewResult([PENDING, APPROVED, FAILED]);
      return viewResult([], 0);
    });
  });

  function signInHolding(userId: string, holdsGrant: boolean): void {
    const user = new UserInfo();
    user.ID = userId;
    const provider = {
      CurrentUser: user,
      Authorizations: BatchOperatorCatalog(holdsGrant ? [userId] : []),
    };
    vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue(provider as unknown as IMetadataProvider);
  }

  async function render(): Promise<ComponentFixture<AccountingBatchesPageComponent>> {
    const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    fixture.detectChanges();
    return fixture;
  }

  it('offers Archive on Pending to Finance or the company approver, and past approval to the company approver or recorded approver even without Finance (#325)', async () => {
    // Company approver (CFO) without the Finance role can archive Pending, Approved, and Failed.
    signInHolding(APPROVER_USER_ID, false);
    let page = (await render()).componentInstance;
    expect(page.CanArchive(PENDING)).toBe(true);
    expect(page.CanArchive(APPROVED)).toBe(true);
    expect(page.CanArchive(FAILED)).toBe(true);

    // Finance operator (not CFO, not recorded approver) can archive Pending, but not Approved or Failed.
    signInHolding(BUILDER_USER_ID, true);
    page = (await render()).componentInstance;
    expect(page.CanArchive(PENDING)).toBe(true);
    expect(page.CanArchive(APPROVED)).toBe(false);
    expect(page.CanArchive(FAILED)).toBe(false);

    // Builder without Finance role cannot archive Pending (may only cancel it).
    signInHolding(BUILDER_USER_ID, false);
    page = (await render()).componentInstance;
    expect(page.CanArchive(PENDING)).toBe(false);
    expect(page.CanCancel(PENDING)).toBe(true);
  });

  it('removes the redundant external-link icon and provides aria-label and .mja-btn-label on every row action button (#457)', async () => {
    signInHolding(APPROVER_USER_ID, true);
    const fixture = await render();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelector('.mja-td-action .fa-arrow-up-right-from-square')).toBeNull();
    const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('.mja-row-actions button'));
    expect(buttons.length).toBeGreaterThan(0);
    for (const btn of buttons) {
      const labelSpan = btn.querySelector('.mja-btn-label');
      expect(labelSpan, 'every row action button wraps its label in .mja-btn-label').not.toBeNull();
      expect(btn.getAttribute('aria-label')).toBe(labelSpan?.textContent?.trim());
    }
  });
});

describe('AccountingBatchesPageComponent — Send approved batches (golive #451, DOM)', () => {
  const APPROVED_ONE: BatchItem = { ...LISTED_BATCH, ID: '00000000-0000-0000-0000-000000000011', JournalEntryBatchNumber: 'JEB-TEST-0011', Status: 'Approved' };
  const APPROVED_TWO: BatchItem = { ...LISTED_BATCH, ID: '00000000-0000-0000-0000-000000000012', JournalEntryBatchNumber: 'JEB-TEST-0012', Status: 'Approved' };
  let batchReads: number;

  beforeEach(() => {
    batchReads = 0;
    stubCompanyProfiles([{ ID: COMPANY_ID, Name: 'Test Company', ApprovalCFOUserID: APPROVER_USER_ID }]);
    stubBatchedViews((p: RunViewParams) => {
      if (p.EntityName === BATCH_ENTITY) {
        batchReads++;
        return viewResult([LISTED_BATCH, APPROVED_ONE, APPROVED_TWO]);
      }
      return viewResult([], 0);
    });
  });

  function signInHolding(holdsGrant: boolean): void {
    const user = new UserInfo();
    user.ID = BUILDER_USER_ID;
    const provider = { CurrentUser: user, Authorizations: BatchOperatorCatalog(holdsGrant ? [BUILDER_USER_ID] : []) };
    vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue(provider as unknown as IMetadataProvider);
  }

  async function render(): Promise<ComponentFixture<AccountingBatchesPageComponent>> {
    const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.componentInstance.IsLoading).toBe(false));
    fixture.detectChanges();
    return fixture;
  }

  function sendButton(fixture: ComponentFixture<AccountingBatchesPageComponent>): HTMLButtonElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.mja-actions button.sab-open');
  }

  it('shows to a holder of the batch-operator grant, counting the Approved batches', async () => {
    signInHolding(true);
    const fixture = await render();

    expect(sendButton(fixture)?.textContent).toContain('Send approved batches (2)');
    expect(sendButton(fixture)?.disabled).toBe(false);
  });

  it('is hidden from a user without the grant', async () => {
    signInHolding(false);
    const fixture = await render();

    expect(sendButton(fixture)).toBeNull();
  });

  it('reloads the batch list after the send', async () => {
    signInHolding(true);
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'DispatchApprovedJournalEntryBatches')
      .mockResolvedValue({ Success: true, Batches: [], PostedCount: 0 });
    const fixture = await render();
    const readsBefore = batchReads;

    sendButton(fixture)!.click();
    fixture.detectChanges();
    const confirm = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('mja-send-approved-batches mj-dialog-actions button'))[0];
    confirm.click();

    await vi.waitFor(() => expect(batchReads).toBe(readsBefore + 1));
  });
});

/**
 * The Source column (bc-aidp-next-golive#452): each Build Batch candidate names the record that
 * created it and opens it. The preview carries the origin pair; names come from the linked
 * entity's name field.
 */
describe('AccountingBatchesPageComponent — Build Batch candidate source links (DOM)', () => {
  useBusinessClock(AUGUST_CLOSE_IN_CHICAGO);
  const NAMED = 'Test: Invoices';
  const ENTITIES: Record<string, { Name: string; DisplayNameOrName: string; NameField: { Name: string } | null; PrimaryKeys: Array<{ Name: string }> }> = {
    [NAMED]: { Name: NAMED, DisplayNameOrName: 'Invoices', NameField: { Name: 'InvoiceNumber' }, PrimaryKeys: [{ Name: 'ID' }] },
  };
  const LINKED: PreviewEntryWire = {
    ID: 'aaaaaaaa-0000-4000-8000-000000000452', EntryNumber: 'JE-2026-0452', EffectiveDate: '2026-08-30T00:00:00.000Z', EntryTypeCode: 'PaymentCapture',
    CompanyID: COMPANY_ID, Description: 'Payment PAY-074', Amount: 100, LinkedEntity: NAMED, LinkedRecordID: 'inv-1',
  };
  const MANUAL: PreviewEntryWire = { ...LINKED, ID: 'aaaaaaaa-0000-4000-8000-000000000453', EntryNumber: 'JE-2026-0453', LinkedEntity: null, LinkedRecordID: null };
  const open = vi.fn();

  beforeEach(async () => {
    open.mockReset();
    const user = new UserInfo();
    user.ID = APPROVER_USER_ID;
    const provider = { CurrentUser: user, Authorizations: BatchOperatorCatalog(), EntityByName: (name: string) => ENTITIES[name] };
    vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue(provider as unknown as IMetadataProvider);
    vi.spyOn(RunView.prototype, 'RunView').mockImplementation(async () => viewResult([], 0));
    vi.spyOn(RunView.prototype, 'RunViews').mockImplementation(async (ps: RunViewParams[]) =>
      ps.map((p) => (p.EntityName === NAMED ? viewResult([{ ID: 'inv-1', InvoiceNumber: 'INV-0001' }]) : viewResult([], 0))));
    vi.spyOn(JournalEntryBatchDispatchClient.prototype, 'PreviewJournalEntryBatch').mockResolvedValue({
      Success: true, Candidates: [LINKED, MANUAL], TotalDebits: 200, TotalCredits: 200, GrossDebits: 200, GrossCredits: 200, OutOfOrderSkipCount: 0, BeforePostingStartCount: 0,
      AfterPostingDateCount: 0, AfterPostingDateEntries: [],
    });
    await TestBed.configureTestingModule({
      imports: [AccountingBatchesPageComponent],
      providers: [{ provide: MJFormPresenterService, useValue: { Open: open } }],
    }).compileComponents();
  });

  it('shows each candidate source and opens the record', async () => {
    const fixture = TestBed.createComponent(AccountingBatchesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const page = fixture.componentInstance;
    await page.OpenBuildBatchModal();
    await vi.waitFor(() => expect(page.SourceOf(LINKED.ID)?.RecordName).toBe('INV-0001'));
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    expect(Array.from(el.querySelectorAll('.mja-modal-table th')).map((th) => th.textContent?.trim())).toContain('Source');
    expect(Array.from(el.querySelectorAll('.mja-source-cell')).map((c) => c.textContent?.trim())).toEqual(['INV-0001', 'Manual']);

    el.querySelector<HTMLButtonElement>('.mja-source-link')!.click();
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0][0].EntityName).toBe(NAMED);
  });
});
