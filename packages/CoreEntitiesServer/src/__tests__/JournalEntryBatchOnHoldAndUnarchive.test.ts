/**
 * golive #567 — On Hold batch status, Unarchive, Approve from On Hold with PostingDate,
 * pending recognition entries warning, and unified Cancel recording Rejection on approval Task.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EntityFieldInfo, UserInfo, type IEntityDataProvider, type IMetadataProvider } from '@memberjunction/core';
import { FromCalendarDay, ToCalendarDay } from '@mj-biz-apps/common-entities';
import {
  JournalEntryBatchEntityServer,
  JournalEntryBatchDispatchServices,
  TasksAppApprovalGate,
  findPendingRecognitionEntriesForBatch,
  approvedBatchFilter,
  type JournalEntryBatchCancelGate,
} from '../index.js';

const CFO_USER = { ID: '11111111-1111-4111-8111-111111111111', Name: 'CFO' } as UserInfo;
const BUILDER_USER = { ID: '22222222-2222-4222-8222-222222222222', Name: 'Builder' } as UserInfo;
const OUTSIDER_USER = { ID: '33333333-3333-4333-8333-333333333333', Name: 'Outsider' } as UserInfo;
const COMPANY_ID = '44444444-4444-4444-8444-444444444444';
const BATCH_ID = '55555555-5555-4555-8555-555555555555';
const SUMMARY_ID = '66666666-6666-4666-8666-666666666666';
const MEMBER_ID = '77777777-7777-4777-8777-777777777777';
const REVREC_TYPE_ID = '88888888-8888-4888-8888-888888888888';

function makeBatch(initial: Record<string, unknown>, provider: IMetadataProvider, user: UserInfo): JournalEntryBatchEntityServer {
  const fieldNames = [
    'ID', 'JournalEntryBatchNumber', 'CompanyID', 'PostingDate', 'SummaryJournalEntryID', 'TargetSystem',
    'BatchedAt', 'BatchedByUserID', 'Status', 'TotalEntries', 'TotalDebits', 'TotalCredits',
    'ExternalJournalEntryBatchRef', 'ApprovedAt', 'ApprovedByUserID', 'ApprovedContentHash',
    'SentAt', 'SentByUserID', 'SendAttemptCount', 'PostedAt', 'ErrorMessage',
    'ApprovalTaskID', 'ApprovalTaskRaisedAt',
    'ArchiveReason', 'ArchivedAt', 'ArchivedByUserID',
    'CancelReason', 'CancelledAt', 'CancelledByUserID',
    'ERPNotPostedConfirmedAt', 'ERPNotPostedConfirmedByUserID', 'ERPNotPostedBasis',
    'SealMismatchDetectedAt',
    'HoldReason', 'HeldAt', 'HeldByUserID',
  ];
  const entityInfo = {
    Name: 'MJ_BizApps_Accounting: Journal Entry Batches',
    Fields: fieldNames.map((Name, idx) => new EntityFieldInfo({
      ID: `00000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
      Name,
      Type: Name.endsWith('At') ? 'datetimeoffset' : Name === 'PostingDate' ? 'date' : Name.startsWith('Total') || Name === 'SendAttemptCount' ? 'int' : 'nvarchar',
      AllowsNull: true,
      AllowUpdateAPI: true,
      IsPrimaryKey: Name === 'ID',
    })),
    PrimaryKeys: [{ Name: 'ID' }],
  };
  const batch = new JournalEntryBatchEntityServer(entityInfo as never, provider as unknown as IEntityDataProvider);
  batch.ContextCurrentUser = user;
  batch.SetMany({
    ID: BATCH_ID,
    JournalEntryBatchNumber: 'BATCH-000813',
    CompanyID: COMPANY_ID,
    PostingDate: FromCalendarDay('2026-12-01'),
    SummaryJournalEntryID: SUMMARY_ID,
    TargetSystem: 'BusinessCentral',
    BatchedAt: new Date('2026-12-01T12:00:00Z'),
    BatchedByUserID: BUILDER_USER.ID,
    Status: 'Pending',
    TotalEntries: 1,
    TotalDebits: 4702.5,
    TotalCredits: 4702.5,
    ...initial,
  }, true);
  // Simulate saved row
  Object.defineProperty(batch, 'IsSaved', { get: () => true, configurable: true });
  return batch;
}

function makeStubProvider(opts: {
  booksClosedThrough?: string | null;
  memberEffectiveDate?: string;
  revRecEntries?: Array<{ EntryNumber: string }>;
} = {}) {
  const tx = { begin: vi.fn(async () => undefined), commit: vi.fn(async () => undefined), rollback: vi.fn(async () => undefined) };
  let summaryEffectiveDate = FromCalendarDay('2026-12-01');
  const summarySaveDates: string[] = [];

  const summary = {
    ID: SUMMARY_ID,
    CompanyID: COMPANY_ID,
    get EffectiveDate() { return summaryEffectiveDate; },
    set EffectiveDate(v: Date) { summaryEffectiveDate = v; },
    Load: vi.fn(async () => true),
    Save: vi.fn(async () => true),
    SaveSummaryPostingDate: vi.fn(async (day: string) => {
      summaryEffectiveDate = FromCalendarDay(day);
      summarySaveDates.push(day);
      return true;
    }),
  };

  const member = {
    ID: MEMBER_ID,
    CompanyID: COMPANY_ID,
    EffectiveDate: FromCalendarDay(opts.memberEffectiveDate ?? '2026-12-01'),
    LinkedRecordID: 'ORD-004964',
    Status: 'Batched',
  };

  const profile = {
    ID: COMPANY_ID,
    BooksClosedThroughDate: opts.booksClosedThrough ? FromCalendarDay(opts.booksClosedThrough) : null,
    Load: vi.fn(async () => true),
  };

  const provider = {
    BeginTransaction: tx.begin,
    CommitTransaction: tx.commit,
    RollbackTransaction: tx.rollback,
    GetEntityObject: vi.fn(async (entityName: string) => {
      if (entityName === 'MJ_BizApps_Accounting: Accounting Company Profiles') return profile;
      if (entityName === 'MJ_BizApps_Accounting: Journal Entries') return summary;
      return { Load: vi.fn(async () => false) };
    }),
    RunView: vi.fn(async (params: { EntityName: string; ExtraFilter?: string }) => {
      if (params.EntityName === 'MJ_BizApps_Accounting: Journal Entry Lines') {
        return {
          Success: true,
          Results: [
            { ID: '10000000-0000-4000-8000-000000000001', GLAccountID: '20000000-0000-4000-8000-000000000001', DebitAmount: 4702.5, CreditAmount: 0 },
            { ID: '10000000-0000-4000-8000-000000000002', GLAccountID: '20000000-0000-4000-8000-000000000002', DebitAmount: 0, CreditAmount: 4702.5 },
          ],
        };
      }
      if (params.EntityName === 'MJ_BizApps_Accounting: Journal Entry Line Dimensions') {
        return { Success: true, Results: [] };
      }
      if (params.EntityName === 'MJ_BizApps_Accounting: Journal Entry Types') {
        return { Success: true, Results: [{ ID: REVREC_TYPE_ID, Code: 'RevenueRecognition', Name: 'Revenue Recognition' }] };
      }
      if (params.EntityName === 'MJ_BizApps_Accounting: Journal Entries') {
        if (params.ExtraFilter?.includes(`Status='Pending'`)) {
          return { Success: true, Results: opts.revRecEntries ?? [] };
        }
        return { Success: true, Results: [member, summary] };
      }
      return { Success: true, Results: [] };
    }),
  } as unknown as IMetadataProvider;

  return { provider, tx, summary, summarySaveDates };
}

describe('JournalEntryBatch On Hold, Unarchive, and PostingDate approval (golive #567)', () => {
  let gate: JournalEntryBatchCancelGate;

  beforeEach(() => {
    gate = {
      isRejected: vi.fn(async () => false),
      assertMayCancelPending: vi.fn(async () => undefined),
      assertMayCancelApproved: vi.fn(async () => undefined),
      assertMayArchive: vi.fn(async () => undefined),
      assertMayHold: vi.fn(async () => undefined),
      assertMayUnarchive: vi.fn(async () => undefined),
      recordCancellation: vi.fn(async () => undefined),
      recordArchive: vi.fn(async () => undefined),
      recordHold: vi.fn(async () => undefined),
      recordReleaseHold: vi.fn(async () => undefined),
      recordUnarchive: vi.fn(async () => undefined),
    };
    vi.spyOn(JournalEntryBatchDispatchServices, 'Resolve').mockReturnValue({
      CreateCancelGate: () => gate,
    } as never);
  });

  it('places a Pending batch On Hold with reason, who, and when', async () => {
    const { provider, tx } = makeStubProvider();
    const batch = makeBatch({ Status: 'Pending' }, provider, BUILDER_USER);
    const saveSpy = vi.spyOn(batch, 'Save').mockResolvedValue(true);

    await batch.Hold('Doubtful collection on ANA invoice', BUILDER_USER);

    expect(batch.Status).toBe('On Hold');
    expect(batch.HoldReason).toBe('Doubtful collection on ANA invoice');
    expect(batch.HeldByUserID).toBe(BUILDER_USER.ID);
    expect(batch.HeldAt).toBeInstanceOf(Date);
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(gate.recordHold).toHaveBeenCalledWith(BATCH_ID, { reason: 'Doubtful collection on ANA invoice', fromStatus: 'Pending' }, BUILDER_USER);
    expect(tx.commit).toHaveBeenCalledTimes(1);
  });

  it('places an Approved batch On Hold and clears its approval stamp (decision #4)', async () => {
    const { provider } = makeStubProvider();
    const batch = makeBatch({
      Status: 'Approved',
      ApprovedAt: new Date('2026-12-02T10:00:00Z'),
      ApprovedByUserID: CFO_USER.ID,
      ApprovedContentHash: 'abc123',
    }, provider, CFO_USER);
    vi.spyOn(batch, 'Save').mockResolvedValue(true);

    await batch.Hold('Hold before dispatch', CFO_USER);

    expect(batch.Status).toBe('On Hold');
    expect(batch.ApprovedAt).toBeNull();
    expect(batch.ApprovedByUserID).toBeNull();
    expect(batch.ApprovedContentHash).toBeNull();
    expect(gate.recordHold).toHaveBeenCalledWith(BATCH_ID, { reason: 'Hold before dispatch', fromStatus: 'Approved' }, CFO_USER);
  });

  it('releases an On Hold batch back to Pending and clears hold audit', async () => {
    const { provider } = makeStubProvider();
    const batch = makeBatch({
      Status: 'On Hold',
      HoldReason: 'Waiting on customer',
      HeldAt: new Date('2026-12-05T10:00:00Z'),
      HeldByUserID: BUILDER_USER.ID,
    }, provider, BUILDER_USER);
    vi.spyOn(batch, 'Save').mockResolvedValue(true);

    await batch.ReleaseHold('Customer paid', BUILDER_USER);

    expect(batch.Status).toBe('Pending');
    expect(batch.HoldReason).toBeNull();
    expect(batch.HeldAt).toBeNull();
    expect(batch.HeldByUserID).toBeNull();
    expect(gate.recordReleaseHold).toHaveBeenCalledWith(BATCH_ID, { reason: 'Customer paid' }, BUILDER_USER);
  });

  it('approves an On Hold batch with a new PostingDate, updating summary JE EffectiveDate first (decision #1)', async () => {
    const { provider, summarySaveDates } = makeStubProvider({ booksClosedThrough: '2026-12-31', memberEffectiveDate: '2026-12-01' });
    const batch = makeBatch({
      Status: 'On Hold',
      PostingDate: FromCalendarDay('2026-12-01'),
      HoldReason: 'Held over year-end',
      HeldAt: new Date('2026-12-15T10:00:00Z'),
      HeldByUserID: CFO_USER.ID,
    }, provider, CFO_USER);
    vi.spyOn(batch, 'Save').mockResolvedValue(true);

    await batch.Approve(CFO_USER, { postingDate: '2027-01-05' });

    expect(summarySaveDates).toEqual(['2027-01-05']);
    expect(ToCalendarDay(batch.PostingDate)).toBe('2027-01-05');
    expect(batch.Status).toBe('Approved');
    expect(batch.HoldReason).toBeNull();
    expect(batch.HeldAt).toBeNull();
    expect(batch.HeldByUserID).toBeNull();
    expect(batch.ApprovedByUserID).toBe(CFO_USER.ID);
  });

  it('refuses approving an On Hold batch with a PostingDate on or before BooksClosedThroughDate', async () => {
    const { provider } = makeStubProvider({ booksClosedThrough: '2026-12-31', memberEffectiveDate: '2026-12-01' });
    const batch = makeBatch({ Status: 'On Hold', PostingDate: FromCalendarDay('2026-12-01') }, provider, CFO_USER);

    await expect(batch.Approve(CFO_USER, { postingDate: '2026-12-31' })).rejects.toThrow(/Books Closed Through Date/);
  });

  it('refuses approving an On Hold batch with a PostingDate earlier than a member entry', async () => {
    const { provider } = makeStubProvider({ memberEffectiveDate: '2026-12-10' });
    const batch = makeBatch({ Status: 'On Hold', PostingDate: FromCalendarDay('2026-12-15') }, provider, CFO_USER);

    await expect(batch.Approve(CFO_USER, { postingDate: '2026-12-05' })).rejects.toThrow(/earlier than the newest entry/);
  });

  it('unarchives an Archived batch back to Pending with a required reason (decision #5)', async () => {
    const { provider } = makeStubProvider();
    const batch = makeBatch({
      Status: 'Archived',
      ArchiveReason: 'Archived by mistake',
      ArchivedAt: new Date('2026-12-10T10:00:00Z'),
      ArchivedByUserID: CFO_USER.ID,
    }, provider, CFO_USER);
    vi.spyOn(batch, 'Save').mockResolvedValue(true);

    await expect(batch.Unarchive('   ', CFO_USER)).rejects.toThrow(/reason is required/);
    await batch.Unarchive('Reopening for January dispatch', CFO_USER);

    expect(batch.Status).toBe('Pending');
    expect(batch.ArchiveReason).toBeNull();
    expect(batch.ArchivedAt).toBeNull();
    expect(batch.ArchivedByUserID).toBeNull();
    expect(gate.recordUnarchive).toHaveBeenCalledWith(BATCH_ID, { reason: 'Reopening for January dispatch' }, CFO_USER);
  });

  it('warns when a held batch has orders with pending RevenueRecognition entries (decision #2)', async () => {
    const { provider } = makeStubProvider({
      revRecEntries: [{ EntryNumber: 'JE-ELASTIKTEAMS-2026-000295' }],
    });
    const batch = makeBatch({ Status: 'On Hold' }, provider, CFO_USER);
    const origGet = provider.GetEntityObject as ReturnType<typeof vi.fn>;
    origGet.mockImplementation(async (entityName: string) => {
      if (entityName === 'MJ_BizApps_Accounting: Journal Entry Batches') {
        vi.spyOn(batch, 'Load').mockResolvedValue(true);
        return batch;
      }
      return { Load: vi.fn(async () => true) };
    });

    const info = await findPendingRecognitionEntriesForBatch(BATCH_ID, CFO_USER, provider);
    expect(info.count).toBe(1);
    expect(info.entryNumbers).toEqual(['JE-ELASTIKTEAMS-2026-000295']);
    expect(info.warning).toContain('JE-ELASTIKTEAMS-2026-000295');
    expect(info.warning).toContain('does not hold them');
  });

  it('hourly dispatch filter selects only Approved batches (never On Hold)', () => {
    expect(approvedBatchFilter({ targetSystem: null, companyIds: null })).toBe(`Status='Approved'`);
  });

  it('TasksAppApprovalGate.assertMayHold allows CFO and builder, refuses outsider (decision #3)', async () => {
    const stubGateProvider = {
      GetEntityObject: vi.fn(async (entityName: string) => {
        if (entityName === 'MJ_BizApps_Accounting: Journal Entry Batches') {
          return { ID: BATCH_ID, CompanyID: COMPANY_ID, BatchedByUserID: BUILDER_USER.ID, JournalEntryBatchNumber: 'BATCH-000813', Load: async () => true };
        }
        if (entityName === 'MJ_BizApps_Accounting: Accounting Company Profiles') {
          return { ID: COMPANY_ID, ApprovalCFOUserID: CFO_USER.ID, Load: async () => true };
        }
        return { Load: async () => false };
      }),
      RunView: vi.fn(async () => ({ Success: true, Results: [] })),
    } as unknown as IMetadataProvider;

    const realGate = new TasksAppApprovalGate(stubGateProvider);
    await expect(realGate.assertMayHold(BATCH_ID, CFO_USER)).resolves.toBeUndefined();
    await expect(realGate.assertMayHold(BATCH_ID, BUILDER_USER)).resolves.toBeUndefined();
    await expect(realGate.assertMayHold(BATCH_ID, OUTSIDER_USER)).rejects.toThrow(/configured approver/);
  });

  it('refuses Unarchive when the Archived batch was previously sent to the ERP', async () => {
    const { provider, tx } = makeStubProvider();
    const batch = makeBatch({
      Status: 'Archived',
      ArchiveReason: 'Archived after ERP failure',
      ArchivedAt: new Date('2026-12-10T10:00:00Z'),
      ArchivedByUserID: CFO_USER.ID,
      SentAt: new Date('2026-12-09T10:00:00Z'),
      SendAttemptCount: 1,
    }, provider, CFO_USER);
    const saveSpy = vi.spyOn(batch, 'Save').mockResolvedValue(true);

    await expect(batch.Unarchive('Trying to reopen sent batch', CFO_USER)).rejects.toThrow(/previously sent to the ERP/);
    expect(saveSpy).not.toHaveBeenCalled();
    expect(tx.begin).not.toHaveBeenCalled();
  });

  it('enforces authorization gates on Hold, ReleaseHold, and Unarchive before opening a transaction or saving', async () => {
    gate.assertMayHold = vi.fn(async () => { throw new Error('Not authorized to hold'); });
    gate.assertMayUnarchive = vi.fn(async () => { throw new Error('Not authorized to unarchive'); });

    const { provider, tx } = makeStubProvider();

    const pendingBatch = makeBatch({ Status: 'Pending' }, provider, OUTSIDER_USER);
    const holdSave = vi.spyOn(pendingBatch, 'Save').mockResolvedValue(true);
    await expect(pendingBatch.Hold('Wait', OUTSIDER_USER)).rejects.toThrow(/Not authorized to hold/);
    expect(holdSave).not.toHaveBeenCalled();
    expect(tx.begin).not.toHaveBeenCalled();

    const heldBatch = makeBatch({ Status: 'On Hold', HoldReason: 'Wait', HeldAt: new Date(), HeldByUserID: CFO_USER.ID }, provider, OUTSIDER_USER);
    const releaseSave = vi.spyOn(heldBatch, 'Save').mockResolvedValue(true);
    await expect(heldBatch.ReleaseHold('Go', OUTSIDER_USER)).rejects.toThrow(/Not authorized to hold/);
    expect(releaseSave).not.toHaveBeenCalled();
    expect(tx.begin).not.toHaveBeenCalled();

    const archivedBatch = makeBatch({ Status: 'Archived', ArchiveReason: 'Oops', ArchivedAt: new Date(), ArchivedByUserID: CFO_USER.ID }, provider, OUTSIDER_USER);
    const unarchiveSave = vi.spyOn(archivedBatch, 'Save').mockResolvedValue(true);
    await expect(archivedBatch.Unarchive('Reopen', OUTSIDER_USER)).rejects.toThrow(/Not authorized to unarchive/);
    expect(unarchiveSave).not.toHaveBeenCalled();
    expect(tx.begin).not.toHaveBeenCalled();
  });

  it('rolls back the transaction if approving from On Hold with a new PostingDate fails on batch save', async () => {
    const { provider, tx, summarySaveDates } = makeStubProvider({ booksClosedThrough: '2026-12-31', memberEffectiveDate: '2026-12-01' });
    const batch = makeBatch({
      Status: 'On Hold',
      PostingDate: FromCalendarDay('2026-12-01'),
      HoldReason: 'Defer to January',
      HeldAt: new Date('2026-12-15T10:00:00Z'),
      HeldByUserID: CFO_USER.ID,
    }, provider, CFO_USER);
    vi.spyOn(batch, 'Save').mockResolvedValue(false);
    vi.spyOn(batch, 'Load').mockResolvedValue(true);

    const saved = await batch.Approve(CFO_USER, { postingDate: '2027-01-05' });

    expect(saved).toBe(false);
    expect(summarySaveDates).toEqual(['2027-01-05']);
    expect(tx.begin).toHaveBeenCalledTimes(1);
    expect(tx.rollback).toHaveBeenCalledTimes(1);
    expect(tx.commit).not.toHaveBeenCalled();
  });
});
