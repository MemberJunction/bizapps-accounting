/**
 * Wave 4A — Unified Inbox notifications for BizApps Accounting:
 *  1. Accounting: Finance Exception Raised (strictly excluding SourceCreatedByUserID per SoD!)
 *  2. ActionCompletedAt sync on ClearFinanceException (Edge 10+ vs pre-Edge-10 schema guard)
 *  3. Accounting: ERP Sync / Dispatch Failed (SyncMasterData & dispatchApprovedJournalEntryBatches)
 *  4. Metadata verification (2 notification types, NO duplicate JE Batch approval type)
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AuthorizationRoleInfo } from '@memberjunction/core';
import type { AuthorizationInfo, EntityInfo, IMetadataProvider, RunViewParams, UserInfo } from '@memberjunction/core';
import type { AccountingFinanceExceptionToRaise } from '@mj-biz-apps/accounting-entities';
import { JOURNAL_ENTRY_BATCH_OPERATE_AUTH } from '@mj-biz-apps/accounting-engine-base';

const SYSTEM_USER = { ID: '00000000-0000-4000-8000-00000000000a', Name: 'System', IsActive: true } as UserInfo;
const cachedUsers = vi.hoisted(() => ({ list: [] as UserInfo[] }));
const notifSpies = vi.hoisted(() => ({
  config: vi.fn(async () => undefined),
  send: vi.fn(async (_params: unknown, _user: unknown) => ({
    success: true,
    deliveryChannels: { inApp: true, email: true, sms: false },
  })),
}));

vi.mock('@memberjunction/generic-database-provider', () => ({
  UserCache: {
    Instance: {
      GetSystemUser: () => SYSTEM_USER,
      get Users() {
        return cachedUsers.list;
      },
    },
  },
}));

vi.mock('@memberjunction/notifications', () => ({
  NotificationEngine: {
    Instance: {
      Config: notifSpies.config,
      SendNotification: notifSpies.send,
    },
  },
}));

vi.mock('../JournalEntryBatchEngine.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../JournalEntryBatchEngine.js')>();
  return { ...actual, sendJournalEntryBatch: vi.fn() };
});

import {
  ACCOUNTING_APPLICATION_ID,
  ACCOUNTING_ERP_SYNC_DISPATCH_FAILED_TYPE,
  ACCOUNTING_FINANCE_EXCEPTION_RAISED_TYPE,
  StampAccountingActionNotificationsCompleted,
} from '../AccountingNotifications.js';
import { ClearFinanceException, RaiseFinanceExceptions } from '../FinanceExceptions.js';
import {
  FINANCE_EXCEPTIONS_CLEAR_AUTH,
  FinanceExceptionClearTypeAuthName,
} from '../FinanceExceptionClearPolicy.js';
import { AccountingERPEngine } from '../AccountingERPEngine.js';
import { AccountingEngine } from '../AccountingEngine.js';
import { dispatchApprovedJournalEntryBatches } from '../ApprovedBatchDispatch.js';
import { sendJournalEntryBatch } from '../JournalEntryBatchEngine.js';

const sendBatchSpy = vi.mocked(sendJournalEntryBatch);

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const EXCEPTION_ID = '55555555-5555-4555-8555-555555555555';
const BATCH_ID = '66666666-6666-4666-8666-666666666666';
const SOURCE_RECORD_ID = '77777777-7777-4777-8777-777777777777';
const ORDER_LINES_ENTITY = { ID: '88888888-8888-4888-8888-888888888888', Name: 'MJ_BizApps_Orders: Order Lines' };

const ALICE_CREATOR = {
  ID: 'AAAAAAAA-1111-4111-8111-111111111111',
  Name: 'Alice Finance',
  IsActive: true,
  UserRoles: [{ RoleID: 'ROLE-FIN', Role: 'Finance' }],
} as unknown as UserInfo;
const BOB_REVIEWER = {
  ID: 'BBBBBBBB-2222-4222-8222-222222222222',
  Name: 'Bob Finance',
  IsActive: true,
  UserRoles: [{ RoleID: 'ROLE-FIN', Role: 'Finance' }],
} as unknown as UserInfo;
const CAROL_SUPERVISOR = {
  ID: 'CCCCCCCC-3333-4333-8333-333333333333',
  Name: 'Carol CFO',
  IsActive: true,
  UserRoles: [{ RoleID: 'ROLE-CFO', Role: 'Finance' }],
} as unknown as UserInfo;
const DAVE_INACTIVE = {
  ID: 'DDDDDDDD-4444-4444-8444-444444444444',
  Name: 'Dave Former',
  IsActive: false,
  UserRoles: [{ RoleID: 'ROLE-FIN', Role: 'Finance' }],
} as unknown as UserInfo;
const EVE_BATCH_OWNER = {
  ID: 'EEEEEEEE-5555-4555-8555-555555555555',
  Name: 'Eve Accountant',
  IsActive: true,
  UserRoles: [{ RoleID: 'ROLE-USER', Role: 'Standard User' }],
} as unknown as UserInfo;

const TYPES = [
  { ID: 'AAAAAAAA-0000-4000-8000-000000000001', Code: 'PRICE_BELOW_ENGINE_UNAPPROVED', IsActive: true, Configuration: '{}' },
  { ID: 'AAAAAAAA-0000-4000-8000-000000000002', Code: 'PROGRESS_UNATTESTED', IsActive: false, Configuration: '{}' },
];

function sampleRaise(overrides: Partial<AccountingFinanceExceptionToRaise> = {}): AccountingFinanceExceptionToRaise {
  return {
    TypeCode: 'PRICE_BELOW_ENGINE_UNAPPROVED',
    SourceEntityName: ORDER_LINES_ENTITY.Name,
    SourceRecordID: SOURCE_RECORD_ID,
    CompanyID: COMPANY_ID,
    Amount: 1425.5,
    ExceptionDate: '2026-10-15',
    Summary: 'Unit price is below pricing engine floor without discount approval.',
    DedupeKey: SOURCE_RECORD_ID,
    SourceCreatedByUserID: ALICE_CREATOR.ID,
    ...overrides,
  };
}

interface NotificationRowDouble {
  ID: string;
  ActionCompletedAt?: Date | null;
  Set: ReturnType<typeof vi.fn>;
  Save: ReturnType<typeof vi.fn>;
  LatestResult?: { CompleteMessage: string };
}

function makeFinanceProvider(options: {
  existing?: Array<{
    ID: string;
    FinanceExceptionTypeID: string;
    DedupeKey: string;
    Status: string;
    SourceCreatedByUserID: string | null;
    CreatorUnresolved: boolean;
  }>;
  storedException?: Record<string, unknown>;
  clearHolders?: string[];
  grantedRules?: Array<{ Name: string; holders: string[] }>;
  includeActionCompletedAtField?: boolean;
  openNotificationRows?: NotificationRowDouble[];
  notifRunViewFails?: boolean;
} = {}) {
  const clearHolders = options.clearHolders ?? [ALICE_CREATOR.ID, BOB_REVIEWER.ID, CAROL_SUPERVISOR.ID, DAVE_INACTIVE.ID];
  const auth = {
    ID: 'AUTH-CLEAR',
    Name: FINANCE_EXCEPTIONS_CLEAR_AUTH,
    ParentID: null,
    IsActive: true,
    UserCanExecute: (u: UserInfo) => clearHolders.includes(u.ID),
  };
  const rules = (options.grantedRules ?? []).map((r, idx) => ({
    ID: `AUTH-RULE-${idx}`,
    Name: r.Name,
    ParentID: null,
    IsActive: true,
    UserCanExecute: (u: UserInfo) => r.holders.includes(u.ID),
  }));

  const notifEntityFields = options.includeActionCompletedAtField
    ? [{ Name: 'ID' }, { Name: 'ResourceRecordID' }, { Name: 'ActionCompletedAt' }]
    : [{ Name: 'ID' }, { Name: 'ResourceRecordID' }];
  const entities = [
    ORDER_LINES_ENTITY,
    { ID: '99999999-9999-4999-8999-999999999999', Name: 'MJ: User Notifications', Fields: notifEntityFields },
  ];

  const tx = {
    begin: vi.fn(async () => undefined),
    commit: vi.fn(async () => undefined),
    rollback: vi.fn(async () => undefined),
  };
  const runView = vi.fn(async (params: RunViewParams) => {
    if (params.EntityName === 'MJ: User Notifications') {
      if (options.notifRunViewFails) {
        return { Success: false, Results: [], ErrorMessage: 'notification query failed' };
      }
      return { Success: true, Results: options.openNotificationRows ?? [] };
    }
    return { Success: true, Results: TYPES };
  });

  const saved: Record<string, unknown>[] = [];
  const provider = {
    Entities: entities as unknown as EntityInfo[],
    Authorizations: [auth, ...rules] as unknown as AuthorizationInfo[],
    AuthorizationRoles: rules.map((r) => new AuthorizationRoleInfo({ AuthorizationID: r.ID, RoleID: 'ROLE-ANY', Type: 'Allow' })),
    PlatformKey: 'sqlserver',
    TransactionDepth: 0,
    BeginTransaction: tx.begin,
    CommitTransaction: tx.commit,
    RollbackTransaction: tx.rollback,
    RunView: runView,
    ExecuteSQL: vi.fn(async (sql: string) => (/FinanceExceptionTypeID/.test(sql) ? (options.existing ?? []) : [])),
    GetEntityObject: vi.fn(async () => {
      const row: Record<string, unknown> = {
        ID: '',
        NewRecord: () => undefined,
        Load: async () => {
          if (!options.storedException) return false;
          Object.assign(row, options.storedException);
          return true;
        },
        Save: async () => {
          row.ID = row.ID || EXCEPTION_ID;
          saved.push(row);
          return true;
        },
      };
      return row;
    }),
  };

  return { provider: provider as unknown as IMetadataProvider, runView, tx, saved };
}

describe('Accounting Unified Inbox notifications — Finance Exceptions', () => {
  beforeEach(() => {
    notifSpies.config.mockReset().mockResolvedValue(undefined);
    notifSpies.send.mockReset().mockResolvedValue({
      success: true,
      deliveryChannels: { inApp: true, email: true, sms: false },
    });
    cachedUsers.list = [SYSTEM_USER, ALICE_CREATOR, BOB_REVIEWER, CAROL_SUPERVISOR, DAVE_INACTIVE];
  });

  afterEach(() => {
    cachedUsers.list = [];
  });

  it('notifies authorized non-creator Finance reviewers when a new Open exception is raised, strictly excluding SourceCreatedByUserID (case-insensitive)', async () => {
    const { provider } = makeFinanceProvider();
    // Pass lowercase creator UUID while cached user has uppercase UUID to verify case-insensitive SoD exclusion.
    const out = await RaiseFinanceExceptions(
      { Exceptions: [sampleRaise({ SourceCreatedByUserID: ALICE_CREATOR.ID.toLowerCase() })] },
      provider,
    );

    expect(out.Success).toBe(true);
    expect(out.Results).toEqual([{ Index: 0, FinanceExceptionID: EXCEPTION_ID, Created: true }]);

    // Alice (creator), System, and Dave (inactive) must all be excluded; Bob and Carol must be notified.
    expect(notifSpies.config).toHaveBeenCalledTimes(1);
    expect(notifSpies.send).toHaveBeenCalledTimes(2);
    const sentParams = notifSpies.send.mock.calls.map((c) => c[0] as Record<string, unknown>);
    expect(sentParams.map((p) => p.userId)).toEqual([BOB_REVIEWER.ID, CAROL_SUPERVISOR.ID]);
    expect(sentParams[0]).toMatchObject({
      typeNameOrId: ACCOUNTING_FINANCE_EXCEPTION_RAISED_TYPE,
      priority: 'High',
      needsAction: true,
      sourceApplicationId: ACCOUNTING_APPLICATION_ID,
      resourceEntityName: 'MJ_BizApps_Accounting: Finance Exceptions',
      resourceRecordId: EXCEPTION_ID,
      resourceConfiguration: expect.objectContaining({
        type: 'finance-exception',
        financeExceptionId: EXCEPTION_ID,
        typeCode: 'PRICE_BELOW_ENGINE_UNAPPROVED',
        companyId: COMPANY_ID,
      }),
    });
  });

  it('respects per-type FinanceExceptionClearPolicy rules when selecting reviewers and still excludes the creator', async () => {
    const typeRight = FinanceExceptionClearTypeAuthName('PRICE_BELOW_ENGINE_UNAPPROVED');
    const { provider } = makeFinanceProvider({
      grantedRules: [{ Name: typeRight, holders: [ALICE_CREATOR.ID, CAROL_SUPERVISOR.ID] }],
    });

    const out = await RaiseFinanceExceptions({ Exceptions: [sampleRaise()] }, provider);

    expect(out.Success).toBe(true);
    expect(notifSpies.send).toHaveBeenCalledTimes(1);
    expect((notifSpies.send.mock.calls[0][0] as Record<string, unknown>).userId).toBe(CAROL_SUPERVISOR.ID);
  });

  it('does not send notifications for duplicate (existing) raises or skipped inactive types', async () => {
    const { provider } = makeFinanceProvider({
      existing: [
        {
          ID: EXCEPTION_ID,
          FinanceExceptionTypeID: TYPES[0].ID,
          DedupeKey: SOURCE_RECORD_ID,
          Status: 'Open',
          SourceCreatedByUserID: ALICE_CREATOR.ID,
          CreatorUnresolved: false,
        },
      ],
    });

    const out = await RaiseFinanceExceptions(
      {
        Exceptions: [
          sampleRaise(),
          sampleRaise({ TypeCode: 'PROGRESS_UNATTESTED', DedupeKey: 'SKIP-1' }),
        ],
      },
      provider,
    );

    expect(out.Success).toBe(true);
    expect(notifSpies.send).not.toHaveBeenCalled();
  });

  it('is best-effort: NotificationEngine failures never break or roll back RaiseFinanceExceptions', async () => {
    notifSpies.send.mockRejectedValue(new Error('SMTP timeout'));
    const { provider, tx } = makeFinanceProvider();

    const out = await RaiseFinanceExceptions({ Exceptions: [sampleRaise()] }, provider);

    expect(out.Success).toBe(true);
    expect(out.Results).toEqual([{ Index: 0, FinanceExceptionID: EXCEPTION_ID, Created: true }]);
    expect(tx.commit).toHaveBeenCalledTimes(1);
    expect(tx.rollback).not.toHaveBeenCalled();
  });

  it('stamps ActionCompletedAt via typed accessor (never row.Set) on open notifications when ClearFinanceException succeeds on Edge 10+ schema', async () => {
    const openRow1: NotificationRowDouble = {
      ID: 'NOTIF-1',
      ActionCompletedAt: null,
      Set: vi.fn(),
      Save: vi.fn(async () => true),
    };
    const openRow2: NotificationRowDouble = {
      ID: 'NOTIF-2',
      ActionCompletedAt: null,
      Set: vi.fn(),
      Save: vi.fn(async () => true),
    };
    const { provider, runView } = makeFinanceProvider({
      includeActionCompletedAtField: true,
      openNotificationRows: [openRow1, openRow2],
      storedException: {
        ID: EXCEPTION_ID,
        FinanceExceptionTypeID: TYPES[0].ID,
        Status: 'Open',
        SourceCreatedByUserID: ALICE_CREATOR.ID,
        CreatorUnresolved: false,
      },
    });

    const out = await ClearFinanceException(
      { FinanceExceptionID: EXCEPTION_ID, Outcome: 'Reviewed', Note: 'Verified signed approval email.' },
      provider,
      BOB_REVIEWER,
    );

    expect(out).toEqual({ Success: true, Status: 'Reviewed' });
    const notifQuery = runView.mock.calls.find((c) => c[0].EntityName === 'MJ: User Notifications');
    expect(notifQuery?.[0]).toMatchObject({
      EntityName: 'MJ: User Notifications',
      ExtraFilter: `ResourceRecordID='${EXCEPTION_ID}' AND ActionCompletedAt IS NULL`,
      ResultType: 'entity_object',
    });
    expect(openRow1.ActionCompletedAt).toBeInstanceOf(Date);
    expect(openRow2.ActionCompletedAt).toBeInstanceOf(Date);
    expect(openRow1.Set).not.toHaveBeenCalled();
    expect(openRow2.Set).not.toHaveBeenCalled();
    expect(openRow1.Save).toHaveBeenCalledTimes(1);
    expect(openRow2.Save).toHaveBeenCalledTimes(1);
  });

  it('is a clean no-op for ActionCompletedAt sync on pre-Edge-10 schemas lacking the column', async () => {
    const { provider, runView } = makeFinanceProvider({
      includeActionCompletedAtField: false,
      storedException: {
        ID: EXCEPTION_ID,
        FinanceExceptionTypeID: TYPES[0].ID,
        Status: 'Open',
        SourceCreatedByUserID: ALICE_CREATOR.ID,
        CreatorUnresolved: false,
      },
    });

    const out = await ClearFinanceException(
      { FinanceExceptionID: EXCEPTION_ID, Outcome: 'Corrected', Note: 'Adjusted order line.' },
      provider,
      BOB_REVIEWER,
    );

    expect(out).toEqual({ Success: true, Status: 'Corrected' });
    const notifQuery = runView.mock.calls.find((c) => c[0].EntityName === 'MJ: User Notifications');
    expect(notifQuery).toBeUndefined();
  });

  it('never breaks ClearFinanceException when ActionCompletedAt stamping fails', async () => {
    const { provider, tx } = makeFinanceProvider({
      includeActionCompletedAtField: true,
      notifRunViewFails: true,
      storedException: {
        ID: EXCEPTION_ID,
        FinanceExceptionTypeID: TYPES[0].ID,
        Status: 'Open',
        SourceCreatedByUserID: ALICE_CREATOR.ID,
        CreatorUnresolved: false,
      },
    });

    const out = await ClearFinanceException(
      { FinanceExceptionID: EXCEPTION_ID, Outcome: 'Reviewed', Note: 'Checked.' },
      provider,
      BOB_REVIEWER,
    );

    expect(out).toEqual({ Success: true, Status: 'Reviewed' });
    expect(tx.commit).toHaveBeenCalledTimes(1);
    expect(tx.rollback).not.toHaveBeenCalled();
  });

  it('StampAccountingActionNotificationsCompleted rejects non-UUID record IDs safely', async () => {
    const { provider, runView } = makeFinanceProvider({ includeActionCompletedAtField: true });
    const count = await StampAccountingActionNotificationsCompleted('not-a-uuid', SYSTEM_USER, provider);
    expect(count).toBe(0);
    expect(runView).not.toHaveBeenCalled();
  });
});

describe('Accounting Unified Inbox notifications — ERP Sync & Batch Dispatch Failed', () => {
  beforeEach(() => {
    notifSpies.config.mockReset().mockResolvedValue(undefined);
    notifSpies.send.mockReset().mockResolvedValue({
      success: true,
      deliveryChannels: { inApp: true, email: true, sms: false },
    });
    sendBatchSpy.mockReset();
    cachedUsers.list = [SYSTEM_USER, ALICE_CREATOR, BOB_REVIEWER, DAVE_INACTIVE, EVE_BATCH_OWNER];
    vi.spyOn(AccountingEngine.Instance, 'Config').mockResolvedValue(undefined);
  });

  afterEach(() => {
    cachedUsers.list = [];
    AccountingERPEngine.Instance.UseSeams({});
    vi.restoreAllMocks();
  });

  function makeAdminProvider(runViewImpl: (params: RunViewParams) => Promise<{ Success: boolean; Results: unknown[] }>) {
    const operateAuth = {
      ID: 'AUTH-OP',
      Name: JOURNAL_ENTRY_BATCH_OPERATE_AUTH,
      ParentID: null,
      IsActive: true,
      UserCanExecute: (u: UserInfo) => u.ID === ALICE_CREATOR.ID || u.ID === BOB_REVIEWER.ID,
    };
    return {
      Authorizations: [operateAuth] as unknown as AuthorizationInfo[],
      Roles: [{ ID: 'ROLE-FIN', Name: 'Finance' }],
      RunView: vi.fn(runViewImpl),
    } as unknown as IMetadataProvider;
  }

  it('notifies Finance/Accounting admins when SyncMasterData fails for one or more ERP connections', async () => {
    const provider = makeAdminProvider(async (params) => {
      if (params.EntityName === 'MJ: Company Integrations') {
        return {
          Success: true,
          Results: [
            { ID: 'CI-1', CompanyID: COMPANY_ID, IntegrationID: 'INT-1', Integration: 'business-central', Name: 'BC Main', Configuration: null },
          ],
        };
      }
      if (params.EntityName === 'MJ: Company Integration Entity Maps') {
        return {
          Success: true,
          Results: [{ ID: 'MAP-1', Entity: 'MJ_BizApps_Accounting: GL Accounts' }],
        };
      }
      return { Success: true, Results: [] };
    });

    AccountingERPEngine.Instance.UseSeams({
      runSync: async () => ({ Success: false, Message: 'HTTP 401 Unauthorized from Business Central' }),
    });

    const out = await AccountingERPEngine.Instance.SyncMasterData({ Objects: ['accounts'] }, SYSTEM_USER, provider);

    expect(out.Success).toBe(false);
    expect(notifSpies.send).toHaveBeenCalledTimes(2);
    const sentParams = notifSpies.send.mock.calls.map((c) => c[0] as Record<string, unknown>);
    expect(sentParams.map((p) => p.userId)).toEqual([ALICE_CREATOR.ID, BOB_REVIEWER.ID]);
    expect(sentParams[0]).toMatchObject({
      typeNameOrId: ACCOUNTING_ERP_SYNC_DISPATCH_FAILED_TYPE,
      priority: 'High',
      needsAction: true,
      sourceApplicationId: ACCOUNTING_APPLICATION_ID,
      resourceEntityName: 'MJ: Company Integrations',
      resourceRecordId: 'CI-1',
    });
    expect(String(sentParams[0].message)).toContain('HTTP 401 Unauthorized');
  });

  it('does not send failure notifications when SyncMasterData succeeds', async () => {
    const provider = makeAdminProvider(async (params) => {
      if (params.EntityName === 'MJ: Company Integrations') {
        return {
          Success: true,
          Results: [
            { ID: 'CI-1', CompanyID: COMPANY_ID, IntegrationID: 'INT-1', Integration: 'business-central', Name: 'BC Main', Configuration: null },
          ],
        };
      }
      if (params.EntityName === 'MJ: Company Integration Entity Maps') {
        return {
          Success: true,
          Results: [{ ID: 'MAP-1', Entity: 'MJ_BizApps_Accounting: GL Accounts' }],
        };
      }
      return { Success: true, Results: [] };
    });

    AccountingERPEngine.Instance.UseSeams({
      runSync: async () => ({ Success: true, Message: 'Synced' }),
    });

    const out = await AccountingERPEngine.Instance.SyncMasterData({ Objects: ['accounts'] }, SYSTEM_USER, provider);

    expect(out.Success).toBe(true);
    expect(notifSpies.send).not.toHaveBeenCalled();
  });

  it('notifies Finance/Accounting admins AND batch owner/creator when dispatchApprovedJournalEntryBatches has failed postings', async () => {
    const provider = makeAdminProvider(async () => ({
      Success: true,
      Results: [
        {
          ID: BATCH_ID,
          JournalEntryBatchNumber: 'BATCH-000042',
          CompanyID: COMPANY_ID,
          Company: 'Acme Corp',
          BatchedByUserID: EVE_BATCH_OWNER.ID,
          ApprovedByUserID: BOB_REVIEWER.ID,
        },
      ],
    }));

    sendBatchSpy.mockResolvedValue({
      Status: 'Failed',
      ErrorMessage: 'Posting period 2026-09 is closed in Business Central.',
    } as never);

    const outcomes = await dispatchApprovedJournalEntryBatches({ targetSystem: null, companyIds: null }, SYSTEM_USER, provider);

    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]).toMatchObject({ batchNumber: 'BATCH-000042', status: 'Failed', needsAttention: true });

    // Alice & Bob (admins; Bob also approver — deduplicated!) + Eve (batch creator); Dave (inactive) & System excluded.
    expect(notifSpies.send).toHaveBeenCalledTimes(3);
    const sentParams = notifSpies.send.mock.calls.map((c) => c[0] as Record<string, unknown>);
    expect(sentParams.map((p) => p.userId)).toEqual([ALICE_CREATOR.ID, BOB_REVIEWER.ID, EVE_BATCH_OWNER.ID]);
    expect(sentParams[0]).toMatchObject({
      typeNameOrId: ACCOUNTING_ERP_SYNC_DISPATCH_FAILED_TYPE,
      priority: 'High',
      needsAction: true,
      sourceApplicationId: ACCOUNTING_APPLICATION_ID,
      resourceEntityName: 'MJ_BizApps_Accounting: Journal Entry Batches',
      resourceRecordId: BATCH_ID,
      title: 'JE batch dispatch failed: BATCH-000042',
    });
    expect(String(sentParams[0].message)).toContain('BATCH-000042');
    expect(String(sentParams[0].message)).toContain('Posting period 2026-09 is closed');
  });

  it('never breaks dispatchApprovedJournalEntryBatches if NotificationEngine throws', async () => {
    notifSpies.config.mockRejectedValue(new Error('Notification engine unavailable'));
    const provider = makeAdminProvider(async () => ({
      Success: true,
      Results: [
        {
          ID: BATCH_ID,
          JournalEntryBatchNumber: 'BATCH-000099',
          CompanyID: COMPANY_ID,
          Company: 'Acme Corp',
          BatchedByUserID: EVE_BATCH_OWNER.ID,
        },
      ],
    }));

    sendBatchSpy.mockResolvedValue({ Status: 'Failed', ErrorMessage: 'ERP offline' } as never);

    const outcomes = await dispatchApprovedJournalEntryBatches({ targetSystem: null, companyIds: null }, SYSTEM_USER, provider);

    expect(outcomes).toHaveLength(1);
    expect(outcomes[0]).toMatchObject({ status: 'Failed', needsAttention: true, error: 'ERP offline' });
  });
});

describe('Accounting notification-types metadata', () => {
  const types = JSON.parse(
    readFileSync(resolve(__dirname, '../../../../metadata/notification-types/.accounting-notification-types.json'), 'utf8'),
  ) as Array<{ fields: Record<string, unknown>; primaryKey: { ID: string } }>;

  it('ships exactly the 2 Accounting notification types and NO duplicate JE Batch approval type', () => {
    expect(types).toHaveLength(2);
    const names = types.map((t) => String(t.fields.Name));
    expect(names).toEqual([
      'Accounting: Finance Exception Raised',
      'Accounting: ERP Sync / Dispatch Failed',
    ]);
    expect(names.some((n) => /approval/i.test(n))).toBe(false);
  });

  it('configures exact required metadata attributes on both notification types', () => {
    const [finEx, erpFail] = types;
    expect(finEx.fields).toMatchObject({
      Name: 'Accounting: Finance Exception Raised',
      DefaultPriority: 'High',
      DefaultNeedsAction: true,
      Icon: 'fa-scale-unbalanced',
      Color: '#B3261E',
      DefaultInApp: true,
      DefaultEmail: true,
      DefaultSMS: false,
      AllowUserPreference: true,
      WrapInBrandKit: true,
      AutoExpireDays: 30,
      Priority: 10,
    });
    expect(erpFail.fields).toMatchObject({
      Name: 'Accounting: ERP Sync / Dispatch Failed',
      DefaultPriority: 'High',
      DefaultNeedsAction: true,
      Icon: 'fa-arrows-rotate',
      Color: '#D32F2F',
      DefaultInApp: true,
      DefaultEmail: true,
      DefaultSMS: false,
      AllowUserPreference: true,
      WrapInBrandKit: true,
      AutoExpireDays: 30,
      Priority: 15,
    });
  });
});
