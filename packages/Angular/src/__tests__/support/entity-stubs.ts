import {
  AllMetadata,
  BaseEntity,
  EntityInfo,
  IEntityDataProvider,
  IMetadataProvider,
  InMemoryLocalStorageProvider,
  Metadata,
  ProviderConfigDataBase,
  ProviderType,
  UserInfo,
  UserRoleInfo,
} from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import '@mj-biz-apps/accounting-entities';

/**
 * Entity stubs shared by this package's tier-1 specs, so a spec can build REAL entities through the
 * class factory with no database.
 *
 * `EntityInfo` is built through its own constructor, which turns plain field data into
 * `EntityFieldInfo`s the same way provider metadata does, so no field shape is hand-asserted.
 */

/** A string-typed field, the only kind these specs need. ID and *ID are uniqueidentifiers. */
function fieldData(name: string): Record<string, unknown> {
  return {
    Name: name,
    CodeName: name,
    Type: name === 'ID' || name.endsWith('ID') ? 'uniqueidentifier' : 'nvarchar',
    TSType: 'string',
    IsPrimaryKey: name === 'ID',
    AutoIncrement: false,
    // `ReadOnly` is derived from this (and IsPrimaryKey); without it a field locks after one write.
    AllowUpdateAPI: true,
    AllowsNull: true,
    Status: 'Active',
  };
}

const STUB_ROLE_ID = 'role-stub-test';

export function stubEntityInfo(name: string, fieldNames: string[]): EntityInfo {
  const id = `id-${name}`;
  return new EntityInfo({
    ID: id,
    Name: name,
    Status: 'Active',
    AllowDirectSQL: true,
    AllowCreateAPI: true,
    AllowUpdateAPI: true,
    AllowDeleteAPI: true,
    EntityFields: fieldNames.map(fieldData),
    EntityPermissions: [
      {
        EntityID: id,
        RoleID: STUB_ROLE_ID,
        Type: 'Allow',
        CanCreate: true,
        CanRead: true,
        CanUpdate: true,
        CanDelete: true,
      },
    ],
  });
}

let registered: EntityInfo[] = [];

/**
 * An entity through the CLASS FACTORY, exactly as a real provider's `GetEntityObject` does — the
 * mechanism `RelatedRecordCollection.Create()` reaches for, so a registered subclass wins over the
 * generated base here just as it does in production.
 */
export async function entityObject<T extends BaseEntity>(entityName: string): Promise<T> {
  const info = registered.find((e) => e.Name.toLowerCase() === entityName.toLowerCase());
  if (!info) throw new Error(`No EntityInfo registered in this test for '${entityName}'.`);
  const entity = MJGlobal.Instance.ClassFactory.CreateInstance<T>(BaseEntity, entityName, info);
  if (!entity) throw new Error(`The class factory returned nothing for '${entityName}'.`);
  return entity;
}

function notImplemented(member: string): never {
  throw new Error(`StubMetadataProvider.${member} is not implemented in this test`);
}

/**
 * Installs a provider that knows only `entities`, on both globals: `Metadata.Provider`, and
 * `BaseEntity.Provider`, which is the one `BaseEntity.ProviderToUse` (and so a collection) reads.
 */
export function installStubProvider(entities: EntityInfo[]): void {
  registered = entities;
  const userRole = new UserRoleInfo({ UserID: 'user-stub-test', RoleID: STUB_ROLE_ID });
  const user = new UserInfo(undefined, { ID: 'user-stub-test', UserRoles: [userRole] });
  const localStorageProvider = new InMemoryLocalStorageProvider();
  const configData = new ProviderConfigDataBase({});
  const allMetadata = new AllMetadata();
  allMetadata.CurrentUser = user;
  allMetadata.AllEntities = entities;

  const provider: IMetadataProvider & IEntityDataProvider = {
    ProviderType: ProviderType.Network,
    DatabaseConnection: null,
    InstanceConnectionString: 'test-stub',
    Config: async () => true,
    Entities: entities,
    EntityByName: (name: string) =>
      entities.find((e) => e.Name.toLowerCase() === name.trim().toLowerCase()),
    EntityByID: (id: string) =>
      entities.find((e) => e.ID.toLowerCase() === id.trim().toLowerCase()),
    Applications: [],
    CurrentUser: user,
    Roles: [],
    RowLevelSecurityFilters: [],
    AuditLogTypes: [],
    Authorizations: [],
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
    // What `Lines.Create()` and `Dimensions.Create()` call. Without it a collection cannot issue a
    // child at all, which is the point: production has no other way to make one either.
    GetEntityObject: <T extends BaseEntity>(name: string) => entityObject<T>(name),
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
    Load: async () => ({}),
    Save: async () => ({}),
    Delete: async () => true,
    GetRecordChanges: async () => [],
  };
  Metadata.Provider = provider;
  BaseEntity.Provider = provider;
}
