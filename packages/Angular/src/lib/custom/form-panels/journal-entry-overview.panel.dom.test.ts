import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  AllMetadata,
  AuthorizationInfo,
  IMetadataProvider,
  InMemoryLocalStorageProvider,
  Metadata,
  ProviderConfigDataBase,
  ProviderType,
  UserInfo,
} from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormComponent, BaseFormPanel } from '@memberjunction/ng-base-forms';
import { NavigationService } from '@memberjunction/ng-shared';
import type { mjBizAppsAccountingJournalEntryEntity } from '@mj-biz-apps/accounting-entities';
import { CustomFormsModule, LoadCustomForms } from '../custom-forms.module';
import { JournalEntryOverviewPanel } from './journal-entry-overview.panel';
import { BatchOperatorCatalog } from '../../../__tests__/support/batch-operator';
import { entityObject, installStubProvider, stubEntityInfo } from '../../../__tests__/support/entity-stubs';

/**
 * The journal entry form's Posting card offers "Build a batch…" on an unbatched entry only to holders
 * of the batch-operator grant (#448), the Finance role's Authorization the server's Build requires.
 * The card's own layout is not under test, so the template is replaced; its gate is read from source.
 */
const USER_ID = '00000000-0000-0000-0000-0000000000a1';

function notImplemented(member: string): never {
  throw new Error(`StubMetadataProvider.${member} is not implemented in this test`);
}

function createAuthProvider(user: UserInfo, authorizations: AuthorizationInfo[]): IMetadataProvider {
  const localStorageProvider = new InMemoryLocalStorageProvider();
  const configData = new ProviderConfigDataBase({});
  const allMetadata = new AllMetadata();
  allMetadata.CurrentUser = user;
  allMetadata.AllAuthorizations = authorizations;

  return {
    ProviderType: ProviderType.Network,
    DatabaseConnection: null,
    InstanceConnectionString: 'test-stub',
    Config: async () => true,
    Entities: [],
    EntityByName: () => undefined,
    EntityByID: () => undefined,
    Applications: [],
    CurrentUser: user,
    Roles: [],
    RowLevelSecurityFilters: [],
    AuditLogTypes: [],
    Authorizations: authorizations,
    AuthorizationRoles: [],
    Queries: [],
    QueryFields: [],
    QueryCategories: [],
    QueryPermissions: [],
    QueryEntities: [],
    QueryParameters: [],
    QueryDependencies: [],
    SQLDialects: [],
    QuerySQLs: [],
    Libraries: [],
    VisibleExplorerNavigationItems: [],
    AllExplorerNavigationItems: [],
    LatestRemoteMetadata: [],
    LatestLocalMetadata: [],
    AllMetadata: allMetadata,
    LocalMetadataObsolete: () => false,
    GetEntityObject: async () => notImplemented('GetEntityObject'),
    GetRecordDependencies: async () => [],
    GetRecordDuplicates: async () => notImplemented('GetRecordDuplicates'),
    GetEntityDependencies: async () => [],
    MergeRecords: async () => notImplemented('MergeRecords'),
    GetEntityRecordName: async () => '',
    GetEntityRecordNames: async () => [],
    GetCachedRecordName: async () => undefined,
    HasCachedRecordName: () => false,
    GetCachedRecordNameOnlyIfCached: () => undefined,
    SetCachedRecordName: () => undefined,
    GetRecordFavoriteStatus: async () => false,
    SetRecordFavoriteStatus: async () => undefined,
    CreateTransactionGroup: async () => notImplemented('CreateTransactionGroup'),
    Refresh: async () => true,
    RefreshIfNeeded: async () => true,
    CheckToSeeIfRefreshNeeded: async () => false,
    LocalStorageProvider: localStorageProvider,
    FileSystemProvider: null,
    RefreshRemoteMetadataTimestamps: async () => true,
    SaveLocalMetadataToStorage: async () => undefined,
    RemoveLocalMetadataFromStorage: async () => undefined,
    GetDatasetByName: async () => notImplemented('GetDatasetByName'),
    GetDatasetStatusByName: async () => notImplemented('GetDatasetStatusByName'),
    GetAndCacheDatasetByName: async () => notImplemented('GetAndCacheDatasetByName'),
    GetLocalDatasetTimestamp: async () => new Date(0),
    IsDatasetCacheUpToDate: async () => true,
    GetCachedDataset: async () => notImplemented('GetCachedDataset'),
    CacheDataset: async () => undefined,
    IsDatasetCached: async () => false,
    GetDatasetCacheKey: () => '',
    ClearDatasetCache: async () => undefined,
    ConfigData: configData,
  };
}

describe('JournalEntryOverviewPanel — "Build a batch…" needs the batch-operator grant (#448)', () => {
  let opened: string[];

  beforeEach(async () => {
    opened = [];
    const nav = { OpenNavItemByName: async (name: string) => { opened.push(name); } };
    await TestBed.configureTestingModule({
      declarations: [JournalEntryOverviewPanel],
      providers: [{ provide: NavigationService, useValue: nav }],
    })
      .overrideComponent(JournalEntryOverviewPanel, { set: { template: '' } })
      .compileComponents();
  });

  function signIn(holdsGrant: boolean): void {
    const user = new UserInfo();
    user.ID = USER_ID;
    const provider = createAuthProvider(user, BatchOperatorCatalog(holdsGrant ? [USER_ID] : []));
    vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue(provider);
  }

  it('lets a holder go to the batch builder', async () => {
    signIn(true);
    const panel = TestBed.createComponent(JournalEntryOverviewPanel).componentInstance;
    expect(panel.MayBuild).toBe(true);
    await panel.OpenBatchBuilder();
    expect(opened).toEqual(['Batches']);
  });

  it('offers anyone else nothing to build', async () => {
    signIn(false);
    const panel = TestBed.createComponent(JournalEntryOverviewPanel).componentInstance;
    expect(panel.MayBuild).toBe(false);
    await panel.OpenBatchBuilder();
    expect(opened).toEqual([]);
  });

  it('renders the link only inside the MayBuild gate, and the "Not yet batched." hint either way', () => {
    const html = readFileSync(join(__dirname, 'journal-entry-overview.panel.html'), 'utf8');
    expect(html).toMatch(/@if \(MayBuild\) \{\s*<button[^>]*\(click\)="OpenBatchBuilder\(\)"/);
    expect(html).toMatch(/\}\s*<span class="mja-je-ov-fact__hint">Not yet batched\.<\/span>/);
  });
});

const JE_ENTITY = 'MJ_BizApps_Accounting: Journal Entries';

describe('JournalEntryOverviewPanel — ui-primitives-core & registration (DOM)', () => {
  beforeEach(() => {
    installStubProvider([
      stubEntityInfo(JE_ENTITY, [
        'ID',
        'Status',
        'EntryType',
        'JournalEntryBatchID',
        'JournalEntryBatch',
        'GLPostedAt',
        'GLReferenceID',
        'LinkedEntity',
        'LinkedRecordID',
        'ReversesJournalEntryID',
        'ReversedByJournalEntryID',
      ]),
    ]);
  });

  it('retains BaseFormPanel ClassFactory registration with unchanged slot, sortKey, and replacesSectionKey', () => {
    LoadCustomForms();
    void JournalEntryOverviewPanel;

    const regs = MJGlobal.Instance.ClassFactory.GetAllRegistrations(BaseFormPanel);
    const reg = regs.find((r) => r.Key === 'form-panel:JournalEntries:overview');

    expect(reg).toBeDefined();
    expect(reg?.SubClass).toBe(JournalEntryOverviewPanel);
    expect(reg?.Metadata).toMatchObject({
      entity: JE_ENTITY,
      slot: 'before-fields',
      sortKey: 90,
      contributionKey: 'overview',
      inclusion: 'Primary',
      replacesSectionKey: 'lifecycleAndPosting',
    });
  });

  it('renders bare frameless mj-surface, 4 mj-cards, mj-rows, mj-icons, mj-badges, and mj-metrics', async () => {
    const je = await entityObject<mjBizAppsAccountingJournalEntryEntity>(JE_ENTITY);
    await je.LoadFromData({
      ID: '55555555-5555-4555-8555-555555555501',
      Status: 'Batched',
      EntryType: 'Auto',
      JournalEntryBatchID: '66666666-6666-4666-8666-666666666601',
      JournalEntryBatch: 'BAT-2026-099',
      GLReferenceID: 'ERP-REF-77',
    });

    await TestBed.configureTestingModule({
      imports: [CustomFormsModule],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    }).compileComponents();

    const fixture = TestBed.createComponent(JournalEntryOverviewPanel);
    const panel = fixture.componentInstance;
    panel.Record = je;
    const navCalls: Array<{ Kind: string; EntityName?: string }> = [];
    const stubForm: Pick<BaseFormComponent, 'OnFormNavigate'> = {
      OnFormNavigate: (ev) => {
        navCalls.push(ev);
      },
    };
    panel.FormComponent = stubForm as BaseFormComponent;
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const surface = el.querySelector('mj-surface');
    expect(surface?.classList.contains('mj-surface-bare')).toBe(true);
    expect(surface?.classList.contains('mj-surface-frameless')).toBe(true);
    expect(el.querySelectorAll('mj-card')).toHaveLength(4);
    expect(el.querySelectorAll('mj-row').length).toBeGreaterThanOrEqual(3);
    expect(el.querySelectorAll('mj-icon').length).toBeGreaterThanOrEqual(3);
    expect(el.querySelector('mj-badge')?.textContent?.trim()).toBe('Batched');
    expect(el.querySelectorAll('mj-metric').length).toBeGreaterThanOrEqual(2);
    expect(el.textContent).toContain('BAT-2026-099');
    expect(el.textContent).toContain('ERP-REF-77');

    panel.OpenBatch();
    expect(navCalls).toHaveLength(1);
    expect(navCalls[0]?.EntityName).toBe('MJ_BizApps_Accounting: Journal Entry Batches');
  });
});
