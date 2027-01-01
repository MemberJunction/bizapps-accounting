import { describe, it, expect, vi } from 'vitest';
import type { IMetadataProvider, RunViewParams, UserInfo } from '@memberjunction/core';
import { MJGlobal, StampClassName } from '@memberjunction/global';
import {
  JOURNAL_ENTRY_BATCH_APPROVAL_TASK_TYPE_CODE,
  JOURNAL_ENTRY_BATCH_APPROVAL_TASK_TYPE_NAME,
  JOURNAL_ENTRY_BATCH_ENTITY_NAME,
  JournalEntryBatchApprovalDetailPlugin,
  LoadJournalEntryBatchApprovalDetailPlugin,
  TASK_APPROVAL_DETAIL_PLUGIN_BASE_CLASS,
  type JournalEntryBatchApprovalDetailContext,
} from '../JournalEntryBatchApprovalDetailPlugin.js';

const BATCH_ID = '11111111-2222-4333-8444-555555555555';
const TASK_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

function makeContext(
  overrides: Partial<JournalEntryBatchApprovalDetailContext> = {},
): JournalEntryBatchApprovalDetailContext {
  return {
    NotificationID: 'notif-1',
    TaskID: TASK_ID,
    TaskName: 'Approve JE Batch #BATCH-000105',
    TaskTypeID: 'E9F862A2-5154-49E1-BEC2-2120A3562768',
    TaskTypeCode: JOURNAL_ENTRY_BATCH_APPROVAL_TASK_TYPE_CODE,
    TaskTypeName: JOURNAL_ENTRY_BATCH_APPROVAL_TASK_TYPE_NAME,
    LinkedEntityID: null,
    LinkedEntityName: JOURNAL_ENTRY_BATCH_ENTITY_NAME,
    LinkedRecordID: BATCH_ID,
    LinkedRecordLabel: 'BATCH-000105',
    Links: [
      {
        EntityName: JOURNAL_ENTRY_BATCH_ENTITY_NAME,
        RecordID: BATCH_ID,
        Label: 'BATCH-000105',
      },
    ],
    Priority: 'High',
    DueAt: '2026-10-31T23:59:59Z',
    RequestedByName: 'Jane Controller',
    ViaRoleName: 'Approval CFO',
    SourceAppName: 'Accounting',
    NotificationTitle: 'Approve JE Batch #BATCH-000105',
    NotificationMessage: 'Review and approve October close revenue batch before Business Central dispatch.',
    DomainPayload: {},
    ...overrides,
  };
}

describe('JournalEntryBatchApprovalDetailPlugin', () => {
  it('is discoverable via MJGlobal.Instance.ClassFactory using a StampClassName BaseTaskApprovalDetailPlugin base', () => {
    LoadJournalEntryBatchApprovalDetailPlugin();

    // Simulate @mj-biz-apps/tasks-core looking up plugins using its own BaseTaskApprovalDetailPlugin class.
    class ConsumerBaseTaskApprovalDetailPlugin {}
    StampClassName(ConsumerBaseTaskApprovalDetailPlugin, TASK_APPROVAL_DETAIL_PLUGIN_BASE_CLASS);

    const reg = MJGlobal.Instance.ClassFactory.GetRegistration(
      ConsumerBaseTaskApprovalDetailPlugin,
      JOURNAL_ENTRY_BATCH_ENTITY_NAME,
    );
    expect(reg).not.toBeNull();
    expect(reg?.SubClass).toBe(JournalEntryBatchApprovalDetailPlugin);

    const allRegs = MJGlobal.Instance.ClassFactory.GetAllRegistrations(ConsumerBaseTaskApprovalDetailPlugin);
    expect(allRegs.some((r) => r.SubClass === JournalEntryBatchApprovalDetailPlugin)).toBe(true);

    const instance = new JournalEntryBatchApprovalDetailPlugin();
    expect(instance.PluginKey).toBe('MJ_BizApps_Accounting: Journal Entry Batches');
  });

  it('CanHandle matches LinkedEntityName, Links[].EntityName, TaskTypeCode, and TaskTypeName case-insensitively', () => {
    const plugin = new JournalEntryBatchApprovalDetailPlugin();

    expect(plugin.CanHandle(makeContext())).toBe(true);
    expect(
      plugin.CanHandle(
        makeContext({
          LinkedEntityName: 'mj_bizapps_accounting: journal entry batches',
          TaskTypeCode: null,
          TaskTypeName: null,
          Links: [],
        }),
      ),
    ).toBe(true);
    expect(
      plugin.CanHandle(
        makeContext({
          LinkedEntityName: null,
          TaskTypeCode: 'accounting_je_batch_approval',
          TaskTypeName: null,
          Links: [],
        }),
      ),
    ).toBe(true);
    expect(
      plugin.CanHandle(
        makeContext({
          LinkedEntityName: 'MJ_BizApps_Orders: Orders',
          TaskTypeCode: 'OTHER',
          TaskTypeName: 'Other Approval',
          Links: [{ EntityName: JOURNAL_ENTRY_BATCH_ENTITY_NAME, RecordID: BATCH_ID }],
        }),
      ),
    ).toBe(true);
    expect(
      plugin.CanHandle(
        makeContext({
          LinkedEntityName: 'MJ_BizApps_Orders: Orders',
          TaskTypeCode: 'ORDER_CONCESSION',
          TaskTypeName: 'Order Concession Approval',
          Links: [{ EntityName: 'MJ_BizApps_Orders: Orders', RecordID: 'other-id' }],
        }),
      ),
    ).toBe(false);
  });

  it('BuildSummary extracts batch number, target ERP, posting date, totals, and line count into badges, metrics, metadata, and actions', () => {
    const plugin = new JournalEntryBatchApprovalDetailPlugin();
    const summary = plugin.BuildSummary(
      makeContext({
        DomainPayload: {
          batchNumber: 'BATCH-000105',
          companyName: 'Acme Holdings',
          targetSystem: 'BusinessCentral',
          postingDate: '2026-10-31',
          status: 'Pending',
          totalDebits: 15250.75,
          totalCredits: 15250.75,
          lineCount: 18,
        },
      }),
    );

    expect(summary.CategoryLabel).toBe('Journal Entry Batch');
    expect(summary.IconClass).toBe('fa-solid fa-book');
    expect(summary.Subtitle).toBe('BATCH-000105 · Business Central');
    expect(summary.PrimaryActionLabel).toBe('Open JE Batch');
    expect(summary.ApproveActionLabel).toBe('Approve Batch');
    expect(summary.RejectActionLabel).toBe('Return Batch');
    expect(summary.PrimaryNavigateIntent).toEqual({
      Kind: 'record',
      EntityName: JOURNAL_ENTRY_BATCH_ENTITY_NAME,
      RecordID: BATCH_ID,
    });

    expect(summary.Badges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Label: 'Business Central', Tone: 'info' }),
        expect.objectContaining({ Label: 'Pending', Tone: 'warning' }),
        expect.objectContaining({ Label: 'Balanced', Tone: 'success' }),
      ]),
    );

    expect(summary.Metrics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Label: 'Total Debits', Value: '$15,250.75' }),
        expect.objectContaining({ Label: 'Total Credits', Value: '$15,250.75' }),
        expect.objectContaining({ Label: 'Lines', Value: '18' }),
        expect.objectContaining({ Label: 'Posting Date', Value: '2026-10-31' }),
      ]),
    );

    expect(summary.MetadataRows).toEqual(
      expect.arrayContaining([
        { Label: 'Batch', Value: 'BATCH-000105' },
        { Label: 'Company', Value: 'Acme Holdings' },
        { Label: 'Target ERP', Value: 'Business Central' },
        { Label: 'Posting Date', Value: '2026-10-31' },
        { Label: 'Line Count', Value: '18' },
        { Label: 'Requested By', Value: 'Jane Controller' },
        { Label: 'Assigned Role', Value: 'Approval CFO' },
      ]),
    );
  });

  it('BuildSummary flags out-of-balance totals with a danger badge and falls back to LinkedRecordLabel when DomainPayload is sparse', () => {
    const plugin = new JournalEntryBatchApprovalDetailPlugin();
    const summary = plugin.BuildSummary(
      makeContext({
        LinkedRecordLabel: 'BATCH-000201',
        DomainPayload: {
          TotalDebits: 1000,
          TotalCredits: 950,
          TotalEntries: 4,
          TargetSystem: 'QuickBooks',
        },
      }),
    );

    expect(summary.Subtitle).toBe('BATCH-000201 · QuickBooks');
    expect(summary.Badges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Label: 'QuickBooks', Tone: 'info' }),
        expect.objectContaining({ Label: 'Out of Balance', Tone: 'danger' }),
      ]),
    );
    expect(summary.Metrics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Label: 'Entries', Value: '4' }),
      ]),
    );
  });

  it('LoadEnrichedSummary loads live JE Batch metadata via RunView and returns an enriched summary', async () => {
    const plugin = new JournalEntryBatchApprovalDetailPlugin();
    const runView = vi.fn(async (_params: RunViewParams, _user?: UserInfo) => ({
      Success: true,
      Results: [
        {
          ID: BATCH_ID,
          JournalEntryBatchNumber: 'BATCH-000310',
          Company: 'Blue Cypress',
          TargetSystem: 'NetSuite',
          PostingDate: new Date('2026-11-30T00:00:00.000Z'),
          Status: 'Pending',
          TotalEntries: 24,
          TotalDebits: 48200.0,
          TotalCredits: 48200.0,
        },
      ],
    }));
    const provider = { RunView: runView } as unknown as IMetadataProvider;

    const enriched = await plugin.LoadEnrichedSummary(makeContext({ DomainPayload: {} }), provider);

    expect(runView).toHaveBeenCalledTimes(1);
    expect(runView.mock.calls[0][0]).toMatchObject({
      EntityName: JOURNAL_ENTRY_BATCH_ENTITY_NAME,
      ExtraFilter: `ID='${BATCH_ID}'`,
      MaxRows: 1,
      ResultType: 'simple',
    });
    expect(enriched).not.toBeNull();
    expect(enriched?.Subtitle).toBe('BATCH-000310 · NetSuite');
    expect(enriched?.Metrics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ Label: 'Total Debits', Value: '$48,200.00' }),
        expect.objectContaining({ Label: 'Total Credits', Value: '$48,200.00' }),
        expect.objectContaining({ Label: 'Entries', Value: '24' }),
        expect.objectContaining({ Label: 'Posting Date', Value: '2026-11-30' }),
      ]),
    );
    expect(enriched?.MetadataRows).toEqual(
      expect.arrayContaining([{ Label: 'Company', Value: 'Blue Cypress' }]),
    );
  });

  it('LoadEnrichedSummary returns null gracefully on invalid UUID, empty result, or RLS/RunView errors', async () => {
    const plugin = new JournalEntryBatchApprovalDetailPlugin();
    const throwingProvider = {
      RunView: vi.fn(async () => {
        throw new Error('RLS denied');
      }),
    } as unknown as IMetadataProvider;
    const emptyProvider = {
      RunView: vi.fn(async () => ({ Success: true, Results: [] })),
    } as unknown as IMetadataProvider;

    expect(
      await plugin.LoadEnrichedSummary(makeContext({ LinkedRecordID: 'not-a-uuid', Links: [] }), emptyProvider),
    ).toBeNull();
    expect(await plugin.LoadEnrichedSummary(makeContext(), emptyProvider)).toBeNull();
    expect(await plugin.LoadEnrichedSummary(makeContext(), throwingProvider)).toBeNull();
  });
});
