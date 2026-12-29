import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
    BaseEntity,
    EntityInfo,
    Metadata,
    UserInfo,
    type AuthorizationInfo,
} from '@memberjunction/core';
import { GraphQLDataProvider } from '@memberjunction/graphql-dataprovider';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormComponent } from '@memberjunction/ng-base-forms';
import '@mj-biz-apps/accounting-entities';

/** Builds an `EntityInfo` with active fields for TestBed entity construction without a live DB. */
export function buildPanelEntityInfo(name: string, fieldNames: readonly string[]): EntityInfo {
    return new EntityInfo({
        ID: `id-${name}`,
        Name: name,
        Status: 'Active',
        AllowDirectSQL: true,
        EntityFields: fieldNames.map((fieldName) => ({
            Name: fieldName,
            CodeName: fieldName,
            Type: fieldName === 'ID' || fieldName.endsWith('ID') ? 'uniqueidentifier' : 'nvarchar',
            TSType: 'string',
            IsPrimaryKey: fieldName === 'ID',
            AutoIncrement: false,
            AllowUpdateAPI: true,
            AllowsNull: true,
            Status: 'Active',
        })),
    });
}

/**
 * Fully typed `IMetadataProvider` + `IEntityDataProvider` stub extending `GraphQLDataProvider`
 * with an authenticated `CurrentUser`, using concrete types without untyped casts.
 */
export class AuthenticatedPanelTestProvider extends GraphQLDataProvider {
    private readonly stubEntities: EntityInfo[];
    private readonly stubUser: UserInfo;
    private readonly stubAuthorizations: AuthorizationInfo[];

    constructor(entities: EntityInfo[], user: UserInfo, authorizations: AuthorizationInfo[] = []) {
        super();
        this.stubEntities = entities;
        this.stubUser = user;
        this.stubAuthorizations = authorizations;
    }

    public override get Entities(): EntityInfo[] {
        return this.stubEntities;
    }

    public override get CurrentUser(): UserInfo {
        return this.stubUser;
    }

    public override get Authorizations(): AuthorizationInfo[] {
        return this.stubAuthorizations;
    }

    public FindEntityByName(entityName: string): EntityInfo | undefined {
        const lower = entityName.toLowerCase();
        return this.stubEntities.find((e) => e.Name.toLowerCase() === lower);
    }

    public override EntityByName(entityName: string): EntityInfo | undefined {
        return this.FindEntityByName(entityName);
    }

    public override async GetEntityObject<T extends BaseEntity>(entityName: string): Promise<T> {
        const info = this.FindEntityByName(entityName);
        if (!info) {
            throw new Error(`EntityInfo not found in AuthenticatedPanelTestProvider for '${entityName}'`);
        }
        const instance = MJGlobal.Instance.ClassFactory.CreateInstance<T>(BaseEntity, entityName, info);
        if (!instance) {
            throw new Error(`ClassFactory returned null for '${entityName}'`);
        }
        return instance;
    }
}

/**
 * Fully typed `IMetadataProvider` + `IEntityDataProvider` stub extending `GraphQLDataProvider`
 * WITHOUT a `CurrentUser` (inherits unconfigured `super.CurrentUser` -> `undefined`) for fail-closed scope testing.
 */
export class UnauthenticatedPanelTestProvider extends GraphQLDataProvider {
    private readonly stubEntities: EntityInfo[];

    constructor(entities: EntityInfo[]) {
        super();
        this.stubEntities = entities;
    }

    public override get Entities(): EntityInfo[] {
        return this.stubEntities;
    }

    public FindEntityByName(entityName: string): EntityInfo | undefined {
        const lower = entityName.toLowerCase();
        return this.stubEntities.find((e) => e.Name.toLowerCase() === lower);
    }

    public override EntityByName(entityName: string): EntityInfo | undefined {
        return this.FindEntityByName(entityName);
    }

    public override async GetEntityObject<T extends BaseEntity>(entityName: string): Promise<T> {
        const info = this.FindEntityByName(entityName);
        if (!info) {
            throw new Error(`EntityInfo not found in UnauthenticatedPanelTestProvider for '${entityName}'`);
        }
        const instance = MJGlobal.Instance.ClassFactory.CreateInstance<T>(BaseEntity, entityName, info);
        if (!instance) {
            throw new Error(`ClassFactory returned null for '${entityName}'`);
        }
        return instance;
    }
}

/** Installs a typed `GraphQLDataProvider` onto both `Metadata.Provider` and `BaseEntity.Provider`. */
export function installTypedPanelProvider(provider: GraphQLDataProvider): void {
    Metadata.Provider = provider;
    BaseEntity.Provider = provider;
}

/** Builds a real `UserInfo` instance for tests. */
export function createPanelTestUser(id = '44444444-4444-4444-8444-444444444444'): UserInfo {
    const user = new UserInfo();
    user.ID = id;
    user.Name = 'Panel Test User';
    return user;
}

/** Minimal concrete `BaseFormComponent` host used by DOM tests for `BaseFormPanel` children. */
@Component({
    standalone: true,
    selector: 'mja-test-host-form',
    template: '',
})
export class TestHostFormComponent extends BaseFormComponent {
    public override record!: BaseEntity;
}

/** Instantiates a real `BaseFormComponent` host inside the active `TestBed`. */
export function createTestHostFormComponent(record?: BaseEntity): BaseFormComponent {
    const fixture = TestBed.createComponent(TestHostFormComponent);
    if (record) {
        fixture.componentInstance.record = record;
    }
    return fixture.componentInstance;
}

/** The accessor a field name resolves to on an entity, searched up its prototype chain. */
function fieldAccessor(record: BaseEntity, name: string): PropertyDescriptor | undefined {
    for (let proto = Object.getPrototypeOf(record); proto; proto = Object.getPrototypeOf(proto)) {
        const descriptor = Object.getOwnPropertyDescriptor(proto, name);
        if (descriptor) return descriptor;
    }
    return undefined;
}

/**
 * Gives a test record its field values, including the view's read-only fields (`Company`,
 * `BatchedByUser`, …), which have a getter and no setter: those are answered on the instance.
 */
export function assignPanelRecordFields<T extends BaseEntity>(record: T, fields: Partial<T>): T {
    for (const [name, value] of Object.entries(fields)) {
        if (fieldAccessor(record, name)?.set) {
            Reflect.set(record, name, value);
        } else {
            Object.defineProperty(record, name, { get: () => value, configurable: true });
        }
    }
    return record;
}
