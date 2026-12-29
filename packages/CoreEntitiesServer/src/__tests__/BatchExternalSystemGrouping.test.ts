import { describe, expect, it, vi } from 'vitest';
import type { IMetadataProvider, RunViewParams, UserInfo } from '@memberjunction/core';
import {
  AutoApproveGate,
  buildJournalEntryBatch,
  MixedExternalSystemError,
  partitionEntriesByExternalSystem,
} from '../JournalEntryBatchEngine.js';

describe('partitionEntriesByExternalSystem (#68)', () => {
  it('groups entries with unmapped accounts (ExternalSystem = null) under the default system', () => {
    const entryIds = ['je-1', 'je-2'];
    const lines = [
      { JournalEntryID: 'je-1', GLAccountID: 'gl-unmapped-1' },
      { JournalEntryID: 'je-1', GLAccountID: 'gl-unmapped-2' },
      { JournalEntryID: 'je-2', GLAccountID: 'gl-bc-1' },
      { JournalEntryID: 'je-2', GLAccountID: 'gl-unmapped-2' },
    ];
    const externalSystemByAccountId = new Map<string, string | null>([
      ['gl-unmapped-1', null],
      ['gl-unmapped-2', null],
      ['gl-bc-1', 'BusinessCentral'],
    ]);

    const grouped = partitionEntriesByExternalSystem(entryIds, lines, externalSystemByAccountId, 'BusinessCentral');
    expect([...grouped.keys()]).toEqual(['BusinessCentral']);
    expect(grouped.get('BusinessCentral')).toEqual(['je-1', 'je-2']);
  });

  it('partitions entries whose accounts declare different external systems into separate groups', () => {
    const entryIds = ['je-bc', 'je-qb', 'je-unmapped'];
    const lines = [
      { JournalEntryID: 'je-bc', GLAccountID: 'gl-bc-1' },
      { JournalEntryID: 'je-bc', GLAccountID: 'gl-bc-2' },
      { JournalEntryID: 'je-qb', GLAccountID: 'gl-qb-1' },
      { JournalEntryID: 'je-qb', GLAccountID: 'gl-qb-2' },
      { JournalEntryID: 'je-unmapped', GLAccountID: 'gl-unmapped' },
    ];
    const externalSystemByAccountId = new Map<string, string | null>([
      ['gl-bc-1', 'BusinessCentral'],
      ['gl-bc-2', 'BusinessCentral'],
      ['gl-qb-1', 'QuickBooks'],
      ['gl-qb-2', 'QuickBooks'],
      ['gl-unmapped', null],
    ]);

    const grouped = partitionEntriesByExternalSystem(entryIds, lines, externalSystemByAccountId, 'BusinessCentral');
    expect(grouped.get('BusinessCentral')).toEqual(['je-bc', 'je-unmapped']);
    expect(grouped.get('QuickBooks')).toEqual(['je-qb']);
  });

  it('refuses a single journal entry whose lines mix different explicit external systems', () => {
    const entryIds = ['je-mixed'];
    const lines = [
      { JournalEntryID: 'je-mixed', GLAccountID: 'gl-bc' },
      { JournalEntryID: 'je-mixed', GLAccountID: 'gl-qb' },
    ];
    const externalSystemByAccountId = new Map<string, string | null>([
      ['gl-bc', 'BusinessCentral'],
      ['gl-qb', 'QuickBooks'],
    ]);

    expect(() =>
      partitionEntriesByExternalSystem(entryIds, lines, externalSystemByAccountId, 'BusinessCentral'),
    ).toThrow(MixedExternalSystemError);
    expect(() =>
      partitionEntriesByExternalSystem(entryIds, lines, externalSystemByAccountId, 'BusinessCentral'),
    ).toThrow(/mixes external accounting systems across its lines \(BusinessCentral, QuickBooks\)/);
  });

  it('refuses a pending-pool buildJournalEntryBatch when a pending entry mixes external systems (#68)', async () => {
    const companyId = 'aaaaaaaa-0000-0000-0000-000000000001';
    const jeId = 'bbbbbbbb-0000-0000-0000-000000000001';
    const glBc = 'cccccccc-0000-0000-0000-000000000001';
    const glQb = 'cccccccc-0000-0000-0000-000000000002';
    const user = { ID: 'dddddddd-0000-0000-0000-000000000001' } as UserInfo;

    const provider = {
      BeginTransaction: vi.fn(async () => undefined),
      CommitTransaction: vi.fn(async () => undefined),
      RollbackTransaction: vi.fn(async () => undefined),
      RunView: vi.fn(async (params: RunViewParams) => {
        if (params.EntityName === 'MJ_BizApps_Accounting: Journal Entry Types') {
          return {
            Success: true,
            Results: [{ ID: 'eeeeeeee-0000-0000-0000-000000000001', Code: 'JournalEntryBatchSummary', IsBatchSummaryType: true }],
          };
        }
        if (params.EntityName === 'MJ_BizApps_Accounting: Journal Entries') {
          if (typeof params.ExtraFilter === 'string' && params.ExtraFilter.includes('EffectiveDate >')) {
            return { Success: true, Results: [] };
          }
          return {
            Success: true,
            Results: [{ ID: jeId, CompanyID: companyId, EffectiveDate: '2026-11-01', Status: 'Pending' }],
          };
        }
        if (params.EntityName === 'MJ_BizApps_Accounting: Journal Entry Lines') {
          return {
            Success: true,
            Results: [
              { ID: 'line-1', JournalEntryID: jeId, GLAccountID: glBc, DebitAmount: 100, CreditAmount: 0 },
              { ID: 'line-2', JournalEntryID: jeId, GLAccountID: glQb, DebitAmount: 0, CreditAmount: 100 },
            ],
          };
        }
        if (params.EntityName === 'MJ_BizApps_Accounting: GL Accounts') {
          return {
            Success: true,
            Results: [
              { ID: glBc, ExternalSystem: 'BusinessCentral' },
              { ID: glQb, ExternalSystem: 'QuickBooks' },
            ],
          };
        }
        return { Success: true, Results: [] };
      }),
    } as unknown as IMetadataProvider;

    await expect(
      buildJournalEntryBatch(companyId, 'BusinessCentral', user.ID, user, provider, AutoApproveGate),
    ).rejects.toThrow(MixedExternalSystemError);
  });
});
