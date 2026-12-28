/**
 * AccountingEngineBase — the browser-safe accounting metadata cache (plan §2.1, CH-10;
 * modeled on AIEngineBase). Caches the small reference tables so lookups are instant, with
 * BaseEngine's auto-refresh keeping them current on entity save/delete:
 *
 *   GL Accounts · GL Account Roles · GL Account Links (+ their ordered Link Dimensions) ·
 *   Dimensions · Dimension Values · Accounting Company Profiles · Currencies (reference only — FX deferred) ·
 *   Journal Entry Types · Intercompany Account Matches (+ their ordered Match Dimensions) ·
 *   Accounting Engine Extensions · Finance Exception Types ·
 *   Tax Authorities · Tax Jurisdictions · Tax Rates · Company Tax Nexus
 *
 * Also exposes:
 *   - ResolveLinkedAccount(entityId, recordId, role, asOfDate) — the per-record link primitive
 *     Orders' resolver walks (product → category → company default; the WALK order is Orders'
 *     code, the per-record lookup is ours — plan §2.1). Cardinality=Many roles throw
 *     ROLE_NOT_SINGULAR rather than returning an arbitrary account (BA-D34).
 *   - ResolveLinkedAccounts(...) — every covering Active link for a Many role (BankAccount).
 *   - ResolveFirstLinkedAccount(records, role, ...) — the first record in a caller-ordered walk
 *     with a link, reloading the cache once when none has one (bc-aidp-next-golive#438).
 *   - RefreshAfterLinkMiss() — the throttled reload behind it, for callers that walk themselves.
 *   - ResolveIntercompanyAccounts(sourceCompanyId, targetCompanyId, asOfDate) — the Due To/Due From
 *     pair for an ordered company pair, used when one company collects cash settling another's
 *     line (BA-D26). Separate from the role/link path on purpose: an intercompany account is
 *     per-company-PAIR, which a per-record role lookup cannot express.
 *   - LegalEntityFor(companyId) — the company whose books a company uses: a Division, Department
 *     or Branch walks up its parents to the first company of any other type (bc-aidp-next-golive#313).
 *   - CreatePipelineLookups() — the cache-backed lookups the pure draft pipeline consumes.
 *
 * Browser-safe: deps are @memberjunction/core + global + the app's Entities package ONLY.
 *
 * CONNECTS TO:
 *   SERVER:  AccountingEngine (CoreEntitiesServer) wraps this for the write path
 *   PIPELINE: ./pipeline.ts consumes CreatePipelineLookups()
 *   DOC:     plans/accounting-engine-plan.md §2.1
 */
import { BaseEngine, BaseEnginePropertyConfig, BaseEntity, IMetadataProvider, Metadata, ProviderType, RegisterForStartup, UserInfo } from '@memberjunction/core';
import type {
  mjBizAppsAccountingAccountingCompanyProfileEntity,
  mjBizAppsAccountingAccountingEngineExtensionEntity,
  mjBizAppsAccountingCompanyTaxNexusEntity,
  mjBizAppsAccountingCurrencyEntity,
  mjBizAppsAccountingDimensionEntity,
  mjBizAppsAccountingDimensionValueEntity,
  mjBizAppsAccountingFinanceExceptionTypeEntity,
  mjBizAppsAccountingGLAccountEntity,
  mjBizAppsAccountingGLAccountLinkDimensionEntity,
  mjBizAppsAccountingGLAccountLinkEntity,
  mjBizAppsAccountingGLAccountRoleEntity,
  mjBizAppsAccountingIntercompanyAccountMatchDimensionEntity,
  mjBizAppsAccountingIntercompanyAccountMatchEntity,
  mjBizAppsAccountingJournalEntryTypeEntity,
  mjBizAppsAccountingTaxAuthorityEntity,
  mjBizAppsAccountingTaxJurisdictionEntity,
  mjBizAppsAccountingTaxRateEntity,
} from '@mj-biz-apps/accounting-entities';
import type { PipelineLookups } from './pipeline.js';
import { DEFAULT_FISCAL_YEAR_START, type FiscalYearStart } from './fiscal-year.js';

const uuidKey = (id: string | null | undefined): string => (id ?? '').trim().toLowerCase();

/** Typed resolution failure. Distinct from JE draft `Errors[]` — this is a cache lookup, not a write. */
export type AccountingResolutionErrorCode = 'ROLE_NOT_SINGULAR' | 'LEGAL_ENTITY_UNRESOLVED';

export class AccountingResolutionError extends Error {
  readonly Code: AccountingResolutionErrorCode;
  constructor(Code: AccountingResolutionErrorCode, message: string) {
    super(message);
    this.name = 'AccountingResolutionError';
    this.Code = Code;
  }
}

export function isAccountingResolutionError(e: unknown): e is AccountingResolutionError {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  return e instanceof AccountingResolutionError;
}

/**
 * The entity types that keep no books of their own. A company of one of these types uses the books
 * of its legal entity, found by walking `ParentAccountingCompanyID` up to the first company of any
 * other type. Every other type (LegalEntity, Subsidiary, Partner, JointVenture, CostCenter, Other)
 * is its own legal entity, whatever its parent.
 */
export const PARENT_BOOKS_ENTITY_TYPES: ReadonlyArray<mjBizAppsAccountingAccountingCompanyProfileEntity['EntityType']> = [
  'Division',
  'Department',
  'Branch',
];

/** True when a company of this entity type uses its legal entity's books rather than its own. */
export function UsesParentBooks(entityType: string | null | undefined): boolean {
  return PARENT_BOOKS_ENTITY_TYPES.some(t => t === entityType);
}

/** The two profile fields the legal-entity walk reads. */
export interface LegalEntityProfile {
  ID: string;
  EntityType: string;
  ParentAccountingCompanyID: string | null;
}

/**
 * The legal entity of `companyId`: the company itself unless its profile's type keeps no books
 * (`UsesParentBooks`), in which case its parent's legal entity. Pure and exported for unit tests;
 * `AccountingEngineBase.LegalEntityFor` feeds it the cached profiles.
 *
 * A company with no profile is its own legal entity. That is the state of every company before
 * its profile is filled in, and it books exactly as it did before this rule existed.
 *
 * Throws `LEGAL_ENTITY_UNRESOLVED`, naming the company, when a Division, Department or Branch has
 * no parent, its parent has no profile, or the walk loops. Each means the company setup is
 * incomplete, and guessing a legal entity would post to the wrong books with nothing to show it.
 */
export function ResolveLegalEntity(
  companyId: string,
  profileById: (id: string) => LegalEntityProfile | undefined,
): string {
  const visited = new Set<string>();
  let currentId = companyId;
  let profile = profileById(currentId);
  if (!profile) return companyId;
  while (UsesParentBooks(profile.EntityType)) {
    visited.add(uuidKey(currentId));
    const parentId = profile.ParentAccountingCompanyID;
    if (!parentId) {
      throw legalEntityError(companyId, `${currentId} is a ${profile.EntityType} with no parent company`);
    }
    if (visited.has(uuidKey(parentId))) {
      throw legalEntityError(companyId, `its parent companies loop back to ${parentId}`);
    }
    const parent = profileById(parentId);
    if (!parent) {
      throw legalEntityError(companyId, `its parent company ${parentId} has no Accounting Company Profile`);
    }
    currentId = parent.ID;
    profile = parent;
  }
  return currentId;
}

function legalEntityError(companyId: string, why: string): AccountingResolutionError {
  return new AccountingResolutionError(
    'LEGAL_ENTITY_UNRESOLVED',
    `Cannot find the legal entity of company ${companyId}: ${why}. A Division, Department or Branch ` +
      `uses the books of the first company above it that is not one of those types. Set the ` +
      `company's Parent and Entity Type on its Accounting Company Profile.`,
  );
}

/** A resolved link: the winning GLAccountLink + its ordered dimension requirements. */
export interface ResolvedLinkedAccount {
  Link: mjBizAppsAccountingGLAccountLinkEntity;
  /** The link's GLAccountLinkDimension rows, ordered by Sequence — the dimensions a JE line built from this link must carry (values come from caller context — OQ-I). */
  Dimensions: mjBizAppsAccountingGLAccountLinkDimensionEntity[];
}

/** One record in a link walk: the polymorphic EntityID + RecordID a GLAccountLink points at. */
export interface LinkedRecordRef {
  EntityID: string;
  RecordID: string;
}

/** The first record in a walk that resolved, and what it resolved to. */
export interface FirstLinkedAccount extends ResolvedLinkedAccount {
  Record: LinkedRecordRef;
}

/** Options for `ResolveFirstLinkedAccount`. */
export interface ResolveFirstLinkedAccountOptions {
  /** Scope to links whose GL account belongs to this company (see `ResolveLinkedAccount`). */
  ForCompanyID?: string;
  /** Passed to the reload on a miss; required on the server. */
  ContextUser?: UserInfo;
  Provider?: IMetadataProvider;
}

/**
 * The shortest gap between two reloads triggered by a miss. A link that is really missing makes
 * every booking that needs it miss; without a floor, a nightly run over many such lines would
 * reload the whole cache once per line.
 */
export const LINK_MISS_REFRESH_INTERVAL_MS = 30_000;

/** One dimension to stamp on an intercompany leg. `DimensionValueID` null = take it from context. */
export interface IntercompanyDimensionRequirement {
  DimensionID: string;
  DimensionValueID: string | null;
  Sequence: number;
}

/** One side of a resolved intercompany pair — the account plus what to tag it with. */
export interface IntercompanyLeg {
  GLAccountID: string;
  /** The company whose books this leg lands on. Guaranteed to own `GLAccountID` (DB trigger 50024/50025). */
  CompanyID: string;
  Dimensions: IntercompanyDimensionRequirement[];
}

/**
 * A resolved intercompany pair, already oriented: `DueTo` is the payable on the collecting
 * company's books, `DueFrom` the receivable on the owed company's books.
 *
 * Callers should not re-derive which leg belongs to whom — reading the pair backwards still
 * produces a BALANCED entry, so the mistake is invisible downstream. That is why this returns
 * two named, company-stamped legs rather than the raw row.
 */
export interface ResolvedIntercompanyAccounts {
  Match: mjBizAppsAccountingIntercompanyAccountMatchEntity;
  /** Liability on the SOURCE company — the collector owes. */
  DueTo: IntercompanyLeg;
  /** Asset on the TARGET company — the owner of the line is owed. */
  DueFrom: IntercompanyLeg;
}

/** The window/status subset of a GLAccountLink that the pure picker needs (unit-testable shape). */
export interface LinkCandidate {
  Status: mjBizAppsAccountingGLAccountLinkEntity['Status'];
  StartedAt: Date | null;
  EndedAt: Date | null;
}

/** Active + window covers `asOf` (null bounds are open; StartedAt/EndedAt inclusive). */
export function linkCovers(c: LinkCandidate, asOf: Date): boolean {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  if (c.Status !== 'Active') return false;
  const started = c.StartedAt ? new Date(c.StartedAt).getTime() : null;
  const ended = c.EndedAt ? new Date(c.EndedAt).getTime() : null;
  const t = asOf.getTime();
  if (started !== null && t < started) return false;
  if (ended !== null && t > ended) return false;
  return true;
}

/**
 * Pure link picker: of the candidates, return the index of the Active link whose
 * StartedAt/EndedAt window covers `asOf` (null bounds are open). When several qualify,
 * the LATEST StartedAt wins (most specific window; null StartedAt loses to any dated one).
 * Returns -1 when none qualify. Exported for unit tests. One-cardinality roles only —
 * Many roles use `coveringActiveLinkIndexes` so they cannot silently pick a bank.
 */
export function pickActiveLinkIndex(candidates: LinkCandidate[], asOf: Date): number {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  let winner = -1;
  let winnerStarted: number | null = null;
  candidates.forEach((c, i) => {
    if (!linkCovers(c, asOf)) return;
    const started = c.StartedAt ? new Date(c.StartedAt).getTime() : null;
    if (winner === -1 || (started ?? -Infinity) > (winnerStarted ?? -Infinity)) {
      winner = i;
      winnerStarted = started;
    }
  });
  return winner;
}

/**
 * Every Active candidate whose window covers `asOf`, in input order.
 * The Many-role primitive — no latest-StartedAt winner.
 */
export function coveringActiveLinkIndexes(candidates: LinkCandidate[], asOf: Date): number[] {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
  const out: number[] = [];
  candidates.forEach((c, i) => {
    if (linkCovers(c, asOf)) out.push(i);
  });
  return out;
}

@RegisterForStartup({ deferred: typeof window !== 'undefined' })
export class AccountingEngineBase extends BaseEngine<AccountingEngineBase> {
  private _glAccounts: mjBizAppsAccountingGLAccountEntity[] = [];
  private _glAccountRoles: mjBizAppsAccountingGLAccountRoleEntity[] = [];
  private _glAccountLinks: mjBizAppsAccountingGLAccountLinkEntity[] = [];
  private _glAccountLinkDimensions: mjBizAppsAccountingGLAccountLinkDimensionEntity[] = [];
  private _dimensions: mjBizAppsAccountingDimensionEntity[] = [];
  private _dimensionValues: mjBizAppsAccountingDimensionValueEntity[] = [];
  private _companyProfiles: mjBizAppsAccountingAccountingCompanyProfileEntity[] = [];
  private _currencies: mjBizAppsAccountingCurrencyEntity[] = [];
  private _journalEntryTypes: mjBizAppsAccountingJournalEntryTypeEntity[] = [];
  private _intercompanyMatches: mjBizAppsAccountingIntercompanyAccountMatchEntity[] = [];
  private _intercompanyMatchDimensions: mjBizAppsAccountingIntercompanyAccountMatchDimensionEntity[] = [];
  private _accountingEngineExtensions: mjBizAppsAccountingAccountingEngineExtensionEntity[] = [];
  private _financeExceptionTypes: mjBizAppsAccountingFinanceExceptionTypeEntity[] = [];
  private _taxAuthorities: mjBizAppsAccountingTaxAuthorityEntity[] = [];
  private _taxJurisdictions: mjBizAppsAccountingTaxJurisdictionEntity[] = [];
  private _taxRates: mjBizAppsAccountingTaxRateEntity[] = [];
  private _companyTaxNexus: mjBizAppsAccountingCompanyTaxNexusEntity[] = [];
  private _linkMissRefresh: Promise<void> | null = null;
  private _lastLinkMissRefreshAt = 0;

  private _activeProvider: IMetadataProvider | null = null;
  private _loadedForUserId: string | null = null;
  private _cacheInvalidated = false;

  public override get ProviderToUse(): IMetadataProvider {
    return this._activeProvider ?? Metadata.Provider;
  }

  private _indexGeneration = 0;

  protected override NotifyDataChange(
    config: BaseEnginePropertyConfig,
    data: unknown[],
    changeType: 'refresh' | 'add' | 'update' | 'delete' = 'refresh',
    affectedEntity?: BaseEntity,
  ): void {
    super.NotifyDataChange(config, data, changeType, affectedEntity);
    this._indexGeneration++;
  }

  // ─── index caches ──────────────────────────────────────────────────────────
  private _glAccountsGen = -1;
  private _glAccountsArray: mjBizAppsAccountingGLAccountEntity[] | null = null;
  private _glAccountsLength = -1;
  private _glAccountById: Map<string, mjBizAppsAccountingGLAccountEntity> | null = null;
  private _glAccountByCompanyAndCode: Map<string, mjBizAppsAccountingGLAccountEntity> | null = null;

  private _glAccountRolesGen = -1;
  private _glAccountRolesArray: mjBizAppsAccountingGLAccountRoleEntity[] | null = null;
  private _glAccountRolesLength = -1;
  private _glAccountRoleByName: Map<string, mjBizAppsAccountingGLAccountRoleEntity> | null = null;
  private _glAccountRoleById: Map<string, mjBizAppsAccountingGLAccountRoleEntity> | null = null;

  private _companyProfilesGen = -1;
  private _companyProfilesArray: mjBizAppsAccountingAccountingCompanyProfileEntity[] | null = null;
  private _companyProfilesLength = -1;
  private _companyProfileById: Map<string, mjBizAppsAccountingAccountingCompanyProfileEntity> | null = null;

  private _glAccountLinksGen = -1;
  private _glAccountLinksArray: mjBizAppsAccountingGLAccountLinkEntity[] | null = null;
  private _glAccountLinksLength = -1;
  private _glAccountLinksByEntityRecordRole: Map<string, mjBizAppsAccountingGLAccountLinkEntity[]> | null = null;

  private _glAccountLinkDimensionsGen = -1;
  private _glAccountLinkDimensionsArray: mjBizAppsAccountingGLAccountLinkDimensionEntity[] | null = null;
  private _glAccountLinkDimensionsLength = -1;
  private _glAccountLinkDimensionsByLinkId: Map<string, mjBizAppsAccountingGLAccountLinkDimensionEntity[]> | null = null;

  private _intercompanyMatchesGen = -1;
  private _intercompanyMatchesArray: mjBizAppsAccountingIntercompanyAccountMatchEntity[] | null = null;
  private _intercompanyMatchesLength = -1;
  private _intercompanyMatchesBySourceTarget: Map<string, mjBizAppsAccountingIntercompanyAccountMatchEntity[]> | null = null;

  private _intercompanyMatchDimensionsGen = -1;
  private _intercompanyMatchDimensionsArray: mjBizAppsAccountingIntercompanyAccountMatchDimensionEntity[] | null = null;
  private _intercompanyMatchDimensionsLength = -1;
  private _intercompanyMatchDimensionsByMatchAndSide: Map<string, IntercompanyDimensionRequirement[]> | null = null;

  private _journalEntryTypesGen = -1;
  private _journalEntryTypesArray: mjBizAppsAccountingJournalEntryTypeEntity[] | null = null;
  private _journalEntryTypesLength = -1;
  private _journalEntryTypeByCode: Map<string, mjBizAppsAccountingJournalEntryTypeEntity> | null = null;
  private _journalEntryBatchSummaryEntryType: mjBizAppsAccountingJournalEntryTypeEntity | undefined = undefined;

  private _currenciesGen = -1;
  private _currenciesArray: mjBizAppsAccountingCurrencyEntity[] | null = null;
  private _currenciesLength = -1;
  private _currencyByCode: Map<string, mjBizAppsAccountingCurrencyEntity> | null = null;

  private _dimensionsGen = -1;
  private _dimensionsArray: mjBizAppsAccountingDimensionEntity[] | null = null;
  private _dimensionsLength = -1;
  private _dimensionById: Map<string, mjBizAppsAccountingDimensionEntity> | null = null;
  private _dimensionByCode: Map<string, mjBizAppsAccountingDimensionEntity> | null = null;

  private _accountingEngineExtensionsGen = -1;
  private _accountingEngineExtensionsArray: mjBizAppsAccountingAccountingEngineExtensionEntity[] | null = null;
  private _accountingEngineExtensionsLength = -1;
  private _accountingEngineExtensionByCode: Map<string, mjBizAppsAccountingAccountingEngineExtensionEntity> | null = null;

  private _financeExceptionTypesGen = -1;
  private _financeExceptionTypesArray: mjBizAppsAccountingFinanceExceptionTypeEntity[] | null = null;
  private _financeExceptionTypesLength = -1;
  private _financeExceptionTypeByCode: Map<string, mjBizAppsAccountingFinanceExceptionTypeEntity> | null = null;

  private _taxAuthoritiesGen = -1;
  private _taxAuthoritiesArray: mjBizAppsAccountingTaxAuthorityEntity[] | null = null;
  private _taxAuthoritiesLength = -1;
  private _taxAuthorityById: Map<string, mjBizAppsAccountingTaxAuthorityEntity> | null = null;
  private _taxAuthorityByCode: Map<string, mjBizAppsAccountingTaxAuthorityEntity> | null = null;

  private _taxJurisdictionsGen = -1;
  private _taxJurisdictionsArray: mjBizAppsAccountingTaxJurisdictionEntity[] | null = null;
  private _taxJurisdictionsLength = -1;
  private _taxJurisdictionById: Map<string, mjBizAppsAccountingTaxJurisdictionEntity> | null = null;
  private _taxJurisdictionByCode: Map<string, mjBizAppsAccountingTaxJurisdictionEntity> | null = null;

  private _taxRatesGen = -1;
  private _taxRatesArray: mjBizAppsAccountingTaxRateEntity[] | null = null;
  private _taxRatesLength = -1;
  private _taxRatesByJurisdictionId: Map<string, mjBizAppsAccountingTaxRateEntity[]> | null = null;

  private _companyTaxNexusGen = -1;
  private _companyTaxNexusArray: mjBizAppsAccountingCompanyTaxNexusEntity[] | null = null;
  private _companyTaxNexusLength = -1;
  private _companyTaxNexusByCompanyId: Map<string, mjBizAppsAccountingCompanyTaxNexusEntity[]> | null = null;

  private ensureGLAccountsIndexes(): {
    byId: Map<string, mjBizAppsAccountingGLAccountEntity>;
    byCompanyAndCode: Map<string, mjBizAppsAccountingGLAccountEntity>;
  } {
    const current = this.GLAccounts;
    if (
      this._glAccountsGen !== this._indexGeneration ||
      this._glAccountsArray !== current ||
      this._glAccountsLength !== current.length ||
      !this._glAccountById ||
      !this._glAccountByCompanyAndCode
    ) {
      const byId = new Map<string, mjBizAppsAccountingGLAccountEntity>();
      const byCompanyAndCode = new Map<string, mjBizAppsAccountingGLAccountEntity>();
      for (const a of current) {
        const idKey = uuidKey(a.ID);
        if (!byId.has(idKey)) {
          byId.set(idKey, a);
        }
        const compCodeKey = `${uuidKey(a.CompanyID)}|${a.Code ?? ''}`;
        if (!byCompanyAndCode.has(compCodeKey)) {
          byCompanyAndCode.set(compCodeKey, a);
        }
      }
      this._glAccountById = byId;
      this._glAccountByCompanyAndCode = byCompanyAndCode;
      this._glAccountsGen = this._indexGeneration;
      this._glAccountsArray = current;
      this._glAccountsLength = current.length;
    }
    return {
      byId: this._glAccountById,
      byCompanyAndCode: this._glAccountByCompanyAndCode,
    };
  }

  private ensureGLAccountRolesIndexes(): {
    byName: Map<string, mjBizAppsAccountingGLAccountRoleEntity>;
    byId: Map<string, mjBizAppsAccountingGLAccountRoleEntity>;
  } {
    const current = this.GLAccountRoles;
    if (
      this._glAccountRolesGen !== this._indexGeneration ||
      this._glAccountRolesArray !== current ||
      this._glAccountRolesLength !== current.length ||
      !this._glAccountRoleByName ||
      !this._glAccountRoleById
    ) {
      const byName = new Map<string, mjBizAppsAccountingGLAccountRoleEntity>();
      const byId = new Map<string, mjBizAppsAccountingGLAccountRoleEntity>();
      for (const r of current) {
        byName.set((r.Name ?? '').trim().toLowerCase(), r);
        byId.set(uuidKey(r.ID), r);
      }
      this._glAccountRoleByName = byName;
      this._glAccountRoleById = byId;
      this._glAccountRolesGen = this._indexGeneration;
      this._glAccountRolesArray = current;
      this._glAccountRolesLength = current.length;
    }
    return {
      byName: this._glAccountRoleByName,
      byId: this._glAccountRoleById,
    };
  }

  private ensureCompanyProfilesIndex(): {
    byId: Map<string, mjBizAppsAccountingAccountingCompanyProfileEntity>;
  } {
    const current = this.CompanyProfiles;
    if (
      this._companyProfilesGen !== this._indexGeneration ||
      this._companyProfilesArray !== current ||
      this._companyProfilesLength !== current.length ||
      !this._companyProfileById
    ) {
      const byId = new Map<string, mjBizAppsAccountingAccountingCompanyProfileEntity>();
      for (const p of current) {
        byId.set(uuidKey(p.ID), p);
      }
      this._companyProfileById = byId;
      this._companyProfilesGen = this._indexGeneration;
      this._companyProfilesArray = current;
      this._companyProfilesLength = current.length;
    }
    return {
      byId: this._companyProfileById,
    };
  }

  private ensureGLAccountLinksIndex(): {
    byEntityRecordRole: Map<string, mjBizAppsAccountingGLAccountLinkEntity[]>;
  } {
    const current = this.GLAccountLinks;
    if (
      this._glAccountLinksGen !== this._indexGeneration ||
      this._glAccountLinksArray !== current ||
      this._glAccountLinksLength !== current.length ||
      !this._glAccountLinksByEntityRecordRole
    ) {
      const byEntityRecordRole = new Map<string, mjBizAppsAccountingGLAccountLinkEntity[]>();
      for (const l of current) {
        const key = `${uuidKey(l.EntityID)}|${(l.RecordID ?? '').trim().toLowerCase()}|${uuidKey(l.GLAccountRoleID)}`;
        const bucket = byEntityRecordRole.get(key);
        if (bucket) {
          bucket.push(l);
        } else {
          byEntityRecordRole.set(key, [l]);
        }
      }
      this._glAccountLinksByEntityRecordRole = byEntityRecordRole;
      this._glAccountLinksGen = this._indexGeneration;
      this._glAccountLinksArray = current;
      this._glAccountLinksLength = current.length;
    }
    return {
      byEntityRecordRole: this._glAccountLinksByEntityRecordRole,
    };
  }

  private ensureGLAccountLinkDimensionsIndex(): {
    byLinkId: Map<string, mjBizAppsAccountingGLAccountLinkDimensionEntity[]>;
  } {
    const current = this.GLAccountLinkDimensions;
    if (
      this._glAccountLinkDimensionsGen !== this._indexGeneration ||
      this._glAccountLinkDimensionsArray !== current ||
      this._glAccountLinkDimensionsLength !== current.length ||
      !this._glAccountLinkDimensionsByLinkId
    ) {
      const byLinkId = new Map<string, mjBizAppsAccountingGLAccountLinkDimensionEntity[]>();
      for (const d of current) {
        const key = uuidKey(d.GLAccountLinkID);
        const bucket = byLinkId.get(key);
        if (bucket) {
          bucket.push(d);
        } else {
          byLinkId.set(key, [d]);
        }
      }
      for (const bucket of byLinkId.values()) {
        bucket.sort((a, b) => a.Sequence - b.Sequence);
      }
      this._glAccountLinkDimensionsByLinkId = byLinkId;
      this._glAccountLinkDimensionsGen = this._indexGeneration;
      this._glAccountLinkDimensionsArray = current;
      this._glAccountLinkDimensionsLength = current.length;
    }
    return {
      byLinkId: this._glAccountLinkDimensionsByLinkId,
    };
  }

  private ensureIntercompanyMatchesIndex(): {
    bySourceTarget: Map<string, mjBizAppsAccountingIntercompanyAccountMatchEntity[]>;
  } {
    const current = this.IntercompanyAccountMatches;
    if (
      this._intercompanyMatchesGen !== this._indexGeneration ||
      this._intercompanyMatchesArray !== current ||
      this._intercompanyMatchesLength !== current.length ||
      !this._intercompanyMatchesBySourceTarget
    ) {
      const bySourceTarget = new Map<string, mjBizAppsAccountingIntercompanyAccountMatchEntity[]>();
      for (const m of current) {
        const key = `${uuidKey(m.SourceCompanyID)}|${uuidKey(m.TargetCompanyID)}`;
        const bucket = bySourceTarget.get(key);
        if (bucket) {
          bucket.push(m);
        } else {
          bySourceTarget.set(key, [m]);
        }
      }
      this._intercompanyMatchesBySourceTarget = bySourceTarget;
      this._intercompanyMatchesGen = this._indexGeneration;
      this._intercompanyMatchesArray = current;
      this._intercompanyMatchesLength = current.length;
    }
    return {
      bySourceTarget: this._intercompanyMatchesBySourceTarget,
    };
  }

  private ensureIntercompanyMatchDimensionsIndex(): {
    byMatchAndSide: Map<string, IntercompanyDimensionRequirement[]>;
  } {
    const current = this.IntercompanyAccountMatchDimensions;
    if (
      this._intercompanyMatchDimensionsGen !== this._indexGeneration ||
      this._intercompanyMatchDimensionsArray !== current ||
      this._intercompanyMatchDimensionsLength !== current.length ||
      !this._intercompanyMatchDimensionsByMatchAndSide
    ) {
      const byMatchAndSide = new Map<string, IntercompanyDimensionRequirement[]>();
      for (const d of current) {
        const key = `${uuidKey(d.IntercompanyAccountMatchID)}|${d.Side}`;
        const req: IntercompanyDimensionRequirement = {
          DimensionID: d.DimensionID,
          DimensionValueID: d.DimensionValueID,
          Sequence: d.Sequence,
        };
        const bucket = byMatchAndSide.get(key);
        if (bucket) {
          bucket.push(req);
        } else {
          byMatchAndSide.set(key, [req]);
        }
      }
      for (const bucket of byMatchAndSide.values()) {
        bucket.sort((a, b) => a.Sequence - b.Sequence);
      }
      this._intercompanyMatchDimensionsByMatchAndSide = byMatchAndSide;
      this._intercompanyMatchDimensionsGen = this._indexGeneration;
      this._intercompanyMatchDimensionsArray = current;
      this._intercompanyMatchDimensionsLength = current.length;
    }
    return {
      byMatchAndSide: this._intercompanyMatchDimensionsByMatchAndSide,
    };
  }

  private ensureJournalEntryTypesIndex(): {
    byCode: Map<string, mjBizAppsAccountingJournalEntryTypeEntity>;
    summaryEntryType: mjBizAppsAccountingJournalEntryTypeEntity | undefined;
  } {
    const current = this.JournalEntryTypes;
    if (
      this._journalEntryTypesGen !== this._indexGeneration ||
      this._journalEntryTypesArray !== current ||
      this._journalEntryTypesLength !== current.length ||
      !this._journalEntryTypeByCode
    ) {
      const byCode = new Map<string, mjBizAppsAccountingJournalEntryTypeEntity>();
      let summaryEntryType: mjBizAppsAccountingJournalEntryTypeEntity | undefined = undefined;
      for (const t of current) {
        byCode.set((t.Code ?? '').trim().toLowerCase(), t);
        if (t.IsJournalEntryBatchSummary && !summaryEntryType) {
          summaryEntryType = t;
        }
      }
      this._journalEntryTypeByCode = byCode;
      this._journalEntryBatchSummaryEntryType = summaryEntryType;
      this._journalEntryTypesGen = this._indexGeneration;
      this._journalEntryTypesArray = current;
      this._journalEntryTypesLength = current.length;
    }
    return {
      byCode: this._journalEntryTypeByCode,
      summaryEntryType: this._journalEntryBatchSummaryEntryType,
    };
  }

  private ensureCurrenciesIndex(): {
    byCode: Map<string, mjBizAppsAccountingCurrencyEntity>;
  } {
    const current = this.Currencies;
    if (
      this._currenciesGen !== this._indexGeneration ||
      this._currenciesArray !== current ||
      this._currenciesLength !== current.length ||
      !this._currencyByCode
    ) {
      const byCode = new Map<string, mjBizAppsAccountingCurrencyEntity>();
      for (const c of current) {
        const key = (c.Code ?? '').trim().toUpperCase();
        if (key && !byCode.has(key)) byCode.set(key, c);
      }
      this._currencyByCode = byCode;
      this._currenciesGen = this._indexGeneration;
      this._currenciesArray = current;
      this._currenciesLength = current.length;
    }
    return { byCode: this._currencyByCode };
  }

  private ensureDimensionsIndex(): {
    byId: Map<string, mjBizAppsAccountingDimensionEntity>;
    byCode: Map<string, mjBizAppsAccountingDimensionEntity>;
  } {
    const current = this.Dimensions;
    if (
      this._dimensionsGen !== this._indexGeneration ||
      this._dimensionsArray !== current ||
      this._dimensionsLength !== current.length ||
      !this._dimensionById ||
      !this._dimensionByCode
    ) {
      const byId = new Map<string, mjBizAppsAccountingDimensionEntity>();
      const byCode = new Map<string, mjBizAppsAccountingDimensionEntity>();
      for (const d of current) {
        const idKey = uuidKey(d.ID);
        if (idKey && !byId.has(idKey)) byId.set(idKey, d);
        const codeKey = (d.Code ?? '').trim().toLowerCase();
        if (codeKey && !byCode.has(codeKey)) byCode.set(codeKey, d);
      }
      this._dimensionById = byId;
      this._dimensionByCode = byCode;
      this._dimensionsGen = this._indexGeneration;
      this._dimensionsArray = current;
      this._dimensionsLength = current.length;
    }
    return { byId: this._dimensionById, byCode: this._dimensionByCode };
  }

  private ensureAccountingEngineExtensionsIndex(): {
    byCode: Map<string, mjBizAppsAccountingAccountingEngineExtensionEntity>;
  } {
    const current = this.AccountingEngineExtensions;
    if (
      this._accountingEngineExtensionsGen !== this._indexGeneration ||
      this._accountingEngineExtensionsArray !== current ||
      this._accountingEngineExtensionsLength !== current.length ||
      !this._accountingEngineExtensionByCode
    ) {
      const byCode = new Map<string, mjBizAppsAccountingAccountingEngineExtensionEntity>();
      for (const ext of current) {
        const codeKey = (ext.Code ?? '').trim().toLowerCase();
        if (codeKey && !byCode.has(codeKey)) byCode.set(codeKey, ext);
      }
      this._accountingEngineExtensionByCode = byCode;
      this._accountingEngineExtensionsGen = this._indexGeneration;
      this._accountingEngineExtensionsArray = current;
      this._accountingEngineExtensionsLength = current.length;
    }
    return { byCode: this._accountingEngineExtensionByCode };
  }

  private ensureFinanceExceptionTypesIndex(): {
    byCode: Map<string, mjBizAppsAccountingFinanceExceptionTypeEntity>;
  } {
    const current = this.FinanceExceptionTypes;
    if (
      this._financeExceptionTypesGen !== this._indexGeneration ||
      this._financeExceptionTypesArray !== current ||
      this._financeExceptionTypesLength !== current.length ||
      !this._financeExceptionTypeByCode
    ) {
      const byCode = new Map<string, mjBizAppsAccountingFinanceExceptionTypeEntity>();
      for (const t of current) {
        const codeKey = (t.Code ?? '').trim().toLowerCase();
        if (codeKey && !byCode.has(codeKey)) byCode.set(codeKey, t);
      }
      this._financeExceptionTypeByCode = byCode;
      this._financeExceptionTypesGen = this._indexGeneration;
      this._financeExceptionTypesArray = current;
      this._financeExceptionTypesLength = current.length;
    }
    return { byCode: this._financeExceptionTypeByCode };
  }

  private ensureTaxAuthoritiesIndex(): {
    byId: Map<string, mjBizAppsAccountingTaxAuthorityEntity>;
    byCode: Map<string, mjBizAppsAccountingTaxAuthorityEntity>;
  } {
    const current = this.TaxAuthorities;
    if (
      this._taxAuthoritiesGen !== this._indexGeneration ||
      this._taxAuthoritiesArray !== current ||
      this._taxAuthoritiesLength !== current.length ||
      !this._taxAuthorityById ||
      !this._taxAuthorityByCode
    ) {
      const byId = new Map<string, mjBizAppsAccountingTaxAuthorityEntity>();
      const byCode = new Map<string, mjBizAppsAccountingTaxAuthorityEntity>();
      for (const a of current) {
        const idKey = uuidKey(a.ID);
        if (idKey && !byId.has(idKey)) byId.set(idKey, a);
        const codeKey = (a.Code ?? '').trim().toLowerCase();
        if (codeKey && !byCode.has(codeKey)) byCode.set(codeKey, a);
      }
      this._taxAuthorityById = byId;
      this._taxAuthorityByCode = byCode;
      this._taxAuthoritiesGen = this._indexGeneration;
      this._taxAuthoritiesArray = current;
      this._taxAuthoritiesLength = current.length;
    }
    return { byId: this._taxAuthorityById, byCode: this._taxAuthorityByCode };
  }

  private ensureTaxJurisdictionsIndex(): {
    byId: Map<string, mjBizAppsAccountingTaxJurisdictionEntity>;
    byCode: Map<string, mjBizAppsAccountingTaxJurisdictionEntity>;
  } {
    const current = this.TaxJurisdictions;
    if (
      this._taxJurisdictionsGen !== this._indexGeneration ||
      this._taxJurisdictionsArray !== current ||
      this._taxJurisdictionsLength !== current.length ||
      !this._taxJurisdictionById ||
      !this._taxJurisdictionByCode
    ) {
      const byId = new Map<string, mjBizAppsAccountingTaxJurisdictionEntity>();
      const byCode = new Map<string, mjBizAppsAccountingTaxJurisdictionEntity>();
      for (const j of current) {
        const idKey = uuidKey(j.ID);
        if (idKey && !byId.has(idKey)) byId.set(idKey, j);
        const codeKey = (j.Code ?? '').trim().toLowerCase();
        if (codeKey && !byCode.has(codeKey)) byCode.set(codeKey, j);
      }
      this._taxJurisdictionById = byId;
      this._taxJurisdictionByCode = byCode;
      this._taxJurisdictionsGen = this._indexGeneration;
      this._taxJurisdictionsArray = current;
      this._taxJurisdictionsLength = current.length;
    }
    return { byId: this._taxJurisdictionById, byCode: this._taxJurisdictionByCode };
  }

  private ensureTaxRatesIndex(): {
    byJurisdictionId: Map<string, mjBizAppsAccountingTaxRateEntity[]>;
  } {
    const current = this.TaxRates;
    if (
      this._taxRatesGen !== this._indexGeneration ||
      this._taxRatesArray !== current ||
      this._taxRatesLength !== current.length ||
      !this._taxRatesByJurisdictionId
    ) {
      const byJurisdictionId = new Map<string, mjBizAppsAccountingTaxRateEntity[]>();
      for (const r of current) {
        const key = uuidKey(r.TaxJurisdictionID);
        if (!key) continue;
        const bucket = byJurisdictionId.get(key);
        if (bucket) bucket.push(r);
        else byJurisdictionId.set(key, [r]);
      }
      this._taxRatesByJurisdictionId = byJurisdictionId;
      this._taxRatesGen = this._indexGeneration;
      this._taxRatesArray = current;
      this._taxRatesLength = current.length;
    }
    return { byJurisdictionId: this._taxRatesByJurisdictionId };
  }

  private ensureCompanyTaxNexusIndex(): {
    byCompanyId: Map<string, mjBizAppsAccountingCompanyTaxNexusEntity[]>;
  } {
    const current = this.CompanyTaxNexus;
    if (
      this._companyTaxNexusGen !== this._indexGeneration ||
      this._companyTaxNexusArray !== current ||
      this._companyTaxNexusLength !== current.length ||
      !this._companyTaxNexusByCompanyId
    ) {
      const byCompanyId = new Map<string, mjBizAppsAccountingCompanyTaxNexusEntity[]>();
      for (const n of current) {
        const key = uuidKey(n.CompanyID);
        if (!key) continue;
        const bucket = byCompanyId.get(key);
        if (bucket) bucket.push(n);
        else byCompanyId.set(key, [n]);
      }
      this._companyTaxNexusByCompanyId = byCompanyId;
      this._companyTaxNexusGen = this._indexGeneration;
      this._companyTaxNexusArray = current;
      this._companyTaxNexusLength = current.length;
    }
    return { byCompanyId: this._companyTaxNexusByCompanyId };
  }

  public static get Instance(): AccountingEngineBase {
    return super.getInstance<AccountingEngineBase>();
  }

  /**
   * Marks the cached reference metadata stale so the next `Config()` call performs a full reload,
   * and clears the tracked client user so the next caller re-validates its session.
   */
  public InvalidateCache(): void {
    this._cacheInvalidated = true;
    this._loadedForUserId = null;
    this._indexGeneration++;
  }

  /**
   * True when this engine holds a valid, non-invalidated load for `userId`.
   * On client (`ProviderType.Network`) providers, verifies that the cached data belongs to `userId`
   * (impersonation / user-switch safety). On server (`ProviderType.Database`) providers, returns
   * `this.Loaded && !this._cacheInvalidated` because the server holds shared non-RLS reference data.
   */
  public IsConfiguredForUser(userId: string | null | undefined): boolean {
    if (!this.Loaded || this._cacheInvalidated) return false;
    const md = this.ProviderToUse;
    if (md?.ProviderType !== ProviderType.Network) return true;
    const normalized = userId ? uuidKey(userId) : null;
    return normalized !== null && this._loadedForUserId === normalized;
  }

  public async Config(forceRefresh?: boolean, contextUser?: UserInfo, provider?: IMetadataProvider): Promise<unknown> {
    this._activeProvider = provider ?? null;
    const md = this.ProviderToUse;
    const effectiveUser = contextUser ?? md?.CurrentUser;
    const nextUserId = effectiveUser?.ID ? uuidKey(effectiveUser.ID) : null;
    const isClientProvider = md?.ProviderType === ProviderType.Network;
    const userChanged =
      isClientProvider &&
      this._loadedForUserId !== null &&
      nextUserId !== this._loadedForUserId;
    const shouldForceRefresh = Boolean(forceRefresh || this._cacheInvalidated || userChanged);

    // Every entity below is bounded, global, non-RLS reference/configuration metadata (verified
    // against metadata/ and migrations/: none carries RowLevelSecurity filters), so CacheLocal: true
    // is safe. Any future RLS-filtered entity MUST set CacheLocal: false.
    const params: Array<Partial<BaseEnginePropertyConfig>> = [
      { PropertyName: '_glAccounts', EntityName: 'MJ_BizApps_Accounting: GL Accounts', CacheLocal: true },
      { PropertyName: '_glAccountRoles', EntityName: 'MJ_BizApps_Accounting: GL Account Roles', OrderBy: 'Sequence ASC', CacheLocal: true },
      { PropertyName: '_glAccountLinks', EntityName: 'MJ_BizApps_Accounting: GL Account Links', CacheLocal: true },
      { PropertyName: '_glAccountLinkDimensions', EntityName: 'MJ_BizApps_Accounting: GL Account Link Dimensions', OrderBy: 'Sequence ASC', CacheLocal: true },
      { PropertyName: '_dimensions', EntityName: 'MJ_BizApps_Accounting: Dimensions', CacheLocal: true },
      { PropertyName: '_dimensionValues', EntityName: 'MJ_BizApps_Accounting: Dimension Values', CacheLocal: true },
      { PropertyName: '_companyProfiles', EntityName: 'MJ_BizApps_Accounting: Accounting Company Profiles', CacheLocal: true },
      { PropertyName: '_currencies', EntityName: 'MJ_BizApps_Accounting: Currencies', CacheLocal: true },
      { PropertyName: '_journalEntryTypes', EntityName: 'MJ_BizApps_Accounting: Journal Entry Types', CacheLocal: true },
      { PropertyName: '_intercompanyMatches', EntityName: 'MJ_BizApps_Accounting: Intercompany Account Matches', CacheLocal: true },
      {
        PropertyName: '_intercompanyMatchDimensions',
        EntityName: 'MJ_BizApps_Accounting: Intercompany Account Match Dimensions',
        OrderBy: 'Sequence ASC',
        CacheLocal: true,
      },
      {
        PropertyName: '_accountingEngineExtensions',
        EntityName: 'MJ_BizApps_Accounting: Accounting Engine Extensions',
        OrderBy: 'Sequence ASC, Code ASC',
        CacheLocal: true,
      },
      {
        PropertyName: '_financeExceptionTypes',
        EntityName: 'MJ_BizApps_Accounting: Finance Exception Types',
        OrderBy: 'Code ASC',
        CacheLocal: true,
      },
      { PropertyName: '_taxAuthorities', EntityName: 'MJ_BizApps_Accounting: Tax Authorities', OrderBy: 'Code ASC', CacheLocal: true },
      { PropertyName: '_taxJurisdictions', EntityName: 'MJ_BizApps_Accounting: Tax Jurisdictions', OrderBy: 'Code ASC', CacheLocal: true },
      { PropertyName: '_taxRates', EntityName: 'MJ_BizApps_Accounting: Tax Rates', CacheLocal: true },
      { PropertyName: '_companyTaxNexus', EntityName: 'MJ_BizApps_Accounting: Company Tax Nexus', CacheLocal: true },
    ];
    const result = await this.Load(params, md, shouldForceRefresh, contextUser);
    this._cacheInvalidated = false;
    if (isClientProvider) {
      this._loadedForUserId = nextUserId;
    }
    if (shouldForceRefresh) {
      this._indexGeneration++;
    }
    return result;
  }

  // ─── cached collections ────────────────────────────────────────────────────
  // Getters go through BaseEngine.GetConfigData (MJ doctrine): it throws
  // PermissionConstrainedError when the property was skipped for lack of read
  // access, instead of silently serving an empty array.

  public get GLAccounts(): mjBizAppsAccountingGLAccountEntity[] {
    return this.GetConfigData<mjBizAppsAccountingGLAccountEntity>('_glAccounts');
  }
  public get GLAccountRoles(): mjBizAppsAccountingGLAccountRoleEntity[] {
    return this.GetConfigData<mjBizAppsAccountingGLAccountRoleEntity>('_glAccountRoles');
  }
  public get GLAccountLinks(): mjBizAppsAccountingGLAccountLinkEntity[] {
    return this.GetConfigData<mjBizAppsAccountingGLAccountLinkEntity>('_glAccountLinks');
  }
  public get GLAccountLinkDimensions(): mjBizAppsAccountingGLAccountLinkDimensionEntity[] {
    return this.GetConfigData<mjBizAppsAccountingGLAccountLinkDimensionEntity>('_glAccountLinkDimensions');
  }
  public get Dimensions(): mjBizAppsAccountingDimensionEntity[] {
    return this.GetConfigData<mjBizAppsAccountingDimensionEntity>('_dimensions');
  }
  public get DimensionValues(): mjBizAppsAccountingDimensionValueEntity[] {
    return this.GetConfigData<mjBizAppsAccountingDimensionValueEntity>('_dimensionValues');
  }
  public get CompanyProfiles(): mjBizAppsAccountingAccountingCompanyProfileEntity[] {
    return this.GetConfigData<mjBizAppsAccountingAccountingCompanyProfileEntity>('_companyProfiles');
  }
  public get Currencies(): mjBizAppsAccountingCurrencyEntity[] {
    return this.GetConfigData<mjBizAppsAccountingCurrencyEntity>('_currencies');
  }
  public get JournalEntryTypes(): mjBizAppsAccountingJournalEntryTypeEntity[] {
    return this.GetConfigData<mjBizAppsAccountingJournalEntryTypeEntity>('_journalEntryTypes');
  }
  public get IntercompanyAccountMatches(): mjBizAppsAccountingIntercompanyAccountMatchEntity[] {
    return this.GetConfigData<mjBizAppsAccountingIntercompanyAccountMatchEntity>('_intercompanyMatches');
  }
  public get IntercompanyAccountMatchDimensions(): mjBizAppsAccountingIntercompanyAccountMatchDimensionEntity[] {
    return this.GetConfigData<mjBizAppsAccountingIntercompanyAccountMatchDimensionEntity>('_intercompanyMatchDimensions');
  }
  public get AccountingEngineExtensions(): mjBizAppsAccountingAccountingEngineExtensionEntity[] {
    return this.GetConfigData<mjBizAppsAccountingAccountingEngineExtensionEntity>('_accountingEngineExtensions');
  }
  public get FinanceExceptionTypes(): mjBizAppsAccountingFinanceExceptionTypeEntity[] {
    return this.GetConfigData<mjBizAppsAccountingFinanceExceptionTypeEntity>('_financeExceptionTypes');
  }
  public get TaxAuthorities(): mjBizAppsAccountingTaxAuthorityEntity[] {
    return this.GetConfigData<mjBizAppsAccountingTaxAuthorityEntity>('_taxAuthorities');
  }
  public get TaxJurisdictions(): mjBizAppsAccountingTaxJurisdictionEntity[] {
    return this.GetConfigData<mjBizAppsAccountingTaxJurisdictionEntity>('_taxJurisdictions');
  }
  public get TaxRates(): mjBizAppsAccountingTaxRateEntity[] {
    return this.GetConfigData<mjBizAppsAccountingTaxRateEntity>('_taxRates');
  }
  public get CompanyTaxNexus(): mjBizAppsAccountingCompanyTaxNexusEntity[] {
    return this.GetConfigData<mjBizAppsAccountingCompanyTaxNexusEntity>('_companyTaxNexus');
  }

  // ─── point lookups ─────────────────────────────────────────────────────────

  public CompanyProfileByID(companyId: string | null | undefined): mjBizAppsAccountingAccountingCompanyProfileEntity | undefined {
    const key = uuidKey(companyId);
    return key ? this.ensureCompanyProfilesIndex().byId.get(key) : undefined;
  }

  public CurrencyByCode(code: string | null | undefined): mjBizAppsAccountingCurrencyEntity | undefined {
    const key = (code ?? '').trim().toUpperCase();
    return key ? this.ensureCurrenciesIndex().byCode.get(key) : undefined;
  }

  public DimensionByID(dimensionId: string | null | undefined): mjBizAppsAccountingDimensionEntity | undefined {
    const key = uuidKey(dimensionId);
    return key ? this.ensureDimensionsIndex().byId.get(key) : undefined;
  }

  public DimensionByCode(code: string | null | undefined): mjBizAppsAccountingDimensionEntity | undefined {
    const key = (code ?? '').trim().toLowerCase();
    return key ? this.ensureDimensionsIndex().byCode.get(key) : undefined;
  }

  public AccountingEngineExtensionByCode(code: string | null | undefined): mjBizAppsAccountingAccountingEngineExtensionEntity | undefined {
    const key = (code ?? '').trim().toLowerCase();
    return key ? this.ensureAccountingEngineExtensionsIndex().byCode.get(key) : undefined;
  }

  public FinanceExceptionTypeByCode(code: string | null | undefined): mjBizAppsAccountingFinanceExceptionTypeEntity | undefined {
    const key = (code ?? '').trim().toLowerCase();
    return key ? this.ensureFinanceExceptionTypesIndex().byCode.get(key) : undefined;
  }

  public TaxAuthorityByID(taxAuthorityId: string | null | undefined): mjBizAppsAccountingTaxAuthorityEntity | undefined {
    const key = uuidKey(taxAuthorityId);
    return key ? this.ensureTaxAuthoritiesIndex().byId.get(key) : undefined;
  }

  public TaxAuthorityByCode(code: string | null | undefined): mjBizAppsAccountingTaxAuthorityEntity | undefined {
    const key = (code ?? '').trim().toLowerCase();
    return key ? this.ensureTaxAuthoritiesIndex().byCode.get(key) : undefined;
  }

  public TaxJurisdictionByID(taxJurisdictionId: string | null | undefined): mjBizAppsAccountingTaxJurisdictionEntity | undefined {
    const key = uuidKey(taxJurisdictionId);
    return key ? this.ensureTaxJurisdictionsIndex().byId.get(key) : undefined;
  }

  public TaxJurisdictionByCode(code: string | null | undefined): mjBizAppsAccountingTaxJurisdictionEntity | undefined {
    const key = (code ?? '').trim().toLowerCase();
    return key ? this.ensureTaxJurisdictionsIndex().byCode.get(key) : undefined;
  }

  public TaxRatesForJurisdiction(taxJurisdictionId: string | null | undefined): mjBizAppsAccountingTaxRateEntity[] {
    const key = uuidKey(taxJurisdictionId);
    const bucket = key ? this.ensureTaxRatesIndex().byJurisdictionId.get(key) : undefined;
    return bucket ? [...bucket] : [];
  }

  public CompanyTaxNexusForCompany(companyId: string | null | undefined): mjBizAppsAccountingCompanyTaxNexusEntity[] {
    const key = uuidKey(companyId);
    const bucket = key ? this.ensureCompanyTaxNexusIndex().byCompanyId.get(key) : undefined;
    return bucket ? [...bucket] : [];
  }

  public GLAccountByID(glAccountId: string): mjBizAppsAccountingGLAccountEntity | undefined {
    const key = uuidKey(glAccountId);
    return this.ensureGLAccountsIndexes().byId.get(key);
  }

  public GLAccountByCompanyAndCode(companyId: string, code: string): mjBizAppsAccountingGLAccountEntity | undefined {
    const companyKey = uuidKey(companyId);
    const codeKey = (code ?? '').trim();
    return this.ensureGLAccountsIndexes().byCompanyAndCode.get(`${companyKey}|${codeKey}`);
  }

  public GLAccountRoleByName(name: string): mjBizAppsAccountingGLAccountRoleEntity | undefined {
    const key = (name ?? '').trim().toLowerCase();
    return this.ensureGLAccountRolesIndexes().byName.get(key);
  }

  /**
   * The company's fiscal-year start from its Accounting Company Profile, or 1 January when it has
   * none. Feed it to `FiscalYearOf` / `IsInFiscalYearToDate` (./fiscal-year.ts).
   */
  public FiscalYearStartFor(companyId: string | null | undefined): FiscalYearStart {
    const key = uuidKey(companyId);
    const profile = key ? this.ensureCompanyProfilesIndex().byId.get(key) : undefined;
    return {
      Month: profile?.FiscalYearStartMonth ?? DEFAULT_FISCAL_YEAR_START.Month,
      Day: profile?.FiscalYearStartDay ?? DEFAULT_FISCAL_YEAR_START.Day,
    };
  }

  /**
   * The company's books-closed-through date from its Accounting Company Profile, or null when it has
   * none or nothing is closed (bc-aidp-next-golive#316). A DATE value: read its day with
   * `ToCalendarDay`, then test it with `IsInClosedBooks` (./books-closed.ts).
   */
  public BooksClosedThroughFor(companyId: string | null | undefined): Date | null {
    const key = uuidKey(companyId);
    const profile = key ? this.ensureCompanyProfilesIndex().byId.get(key) : undefined;
    return profile?.BooksClosedThroughDate ?? null;
  }

  // ─── the legal-entity walk (bc-aidp-next-golive#313) ─────────────────────────

  /**
   * The company whose books `companyId` uses — see `ResolveLegalEntity` for the rule and the
   * failures it throws. Callers compare legal entities, not companies, wherever the question is
   * "are these the same books?": whether a payment needs Due To / Due From, and which company a
   * GL account must belong to.
   */
  public LegalEntityFor(companyId: string): string {
    const index = this.ensureCompanyProfilesIndex();
    return ResolveLegalEntity(companyId, id => {
      const key = uuidKey(id);
      return key ? index.byId.get(key) : undefined;
    });
  }

  // ─── the link primitive (plan §2.1) ────────────────────────────────────────

  /**
   * The Active GLAccountLink for a polymorphic record (EntityID + RecordID) in a given role,
   * whose StartedAt/EndedAt window covers `asOfDate` — plus its ordered dimension requirements.
   * `role` accepts a GLAccountRole ID or Name. Returns null when no link qualifies (the caller
   * walks its own fallback chain — product → category → company default is Orders' code).
   *
   * Cardinality=Many roles (BankAccount) THROW `ROLE_NOT_SINGULAR` rather than returning an
   * arbitrary account. A guessed bank still balances — the same invisibility BA-D27/D28 exist
   * to prevent. Callers that need the set use `ResolveLinkedAccounts`.
   *
   * `forCompanyID` (optional): scope resolution to links whose GL account
   * belongs to that company. A record (e.g. a shared product) can carry one link per company for
   * the same role; a multi-company caller passes the booking company to get ITS account. The
   * company is derived through the link's GLAccount FK (both tables live in this engine's cache,
   * so the join is free) — GLAccountLink deliberately carries no denormalized CompanyID, and the
   * derivation is stable because GLAccount identity fields are immutable from creation.
   */
  public ResolveLinkedAccount(entityId: string, recordId: string, role: string, asOfDate: Date, forCompanyID?: string): ResolvedLinkedAccount | null {
    const roleRow = this.resolveRole(role);
    if (!roleRow) return null;
    if (roleRow.Cardinality === 'Many') {
      throw new AccountingResolutionError(
        'ROLE_NOT_SINGULAR',
        `The account role '${roleRow.Name}' can link to several accounts, so no single account can be picked for it. The calling code must use ResolveLinkedAccounts.`,
      );
    }
    const candidates = this.linkCandidates(entityId, recordId, roleRow.ID, forCompanyID);
    const winner = pickActiveLinkIndex(
      candidates.map(l => ({ Status: l.Status, StartedAt: l.StartedAt, EndedAt: l.EndedAt })),
      asOfDate,
    );
    if (winner === -1) return null;
    return this.decorateLink(candidates[winner]);
  }

  /**
   * Every Active GLAccountLink for a polymorphic record in a given role whose window covers
   * `asOfDate`, each with its ordered dimension requirements. `role` accepts ID or Name.
   *
   * Cardinality=Many (BankAccount): all covering links, input order. Empty array if none —
   * the caller decides whether that is a hard failure (FPNA opening cash does).
   * Cardinality=One: the same latest-StartedAt winner `ResolveLinkedAccount` would return,
   * as a 0-or-1 array, so a generic "accounts for this role" caller does not leak superseded
   * One-links from overlapping windows.
   */
  public ResolveLinkedAccounts(entityId: string, recordId: string, role: string, asOfDate: Date, forCompanyID?: string): ResolvedLinkedAccount[] {
    const roleRow = this.resolveRole(role);
    if (!roleRow) return [];
    const candidates = this.linkCandidates(entityId, recordId, roleRow.ID, forCompanyID);
    const windows = candidates.map(l => ({ Status: l.Status, StartedAt: l.StartedAt, EndedAt: l.EndedAt }));
    const indexes = roleRow.Cardinality === 'Many'
      ? coveringActiveLinkIndexes(windows, asOfDate)
      : (() => {
          const i = pickActiveLinkIndex(windows, asOfDate);
          return i === -1 ? [] : [i];
        })();
    return indexes.map(i => this.decorateLink(candidates[i]));
  }

  /**
   * The first record in `records` with a link for `role`, in the caller's order (the walk order is
   * the caller's code, as for `ResolveLinkedAccount`). When no record resolves, the cache is
   * reloaded once and the walk retried before returning null (bc-aidp-next-golive#438).
   *
   * Why: the cache is loaded once per process and updated only by saves made through the
   * application. A link written straight to the database stays invisible until the server restarts,
   * so a booking refuses with "not linked" although the link exists. A miss of the whole walk is
   * rare and already fatal to the booking, so the reload costs nothing on the normal path. A miss on
   * one record is not a miss of the walk (product → category → company falls through by design),
   * which is why the retry lives here and not in the per-record `ResolveLinkedAccount`.
   *
   * The reload is throttled (`RefreshAfterLinkMiss`), so a retry within the interval of the last
   * reload returns null without reading again: that reload already saw the database.
   */
  public async ResolveFirstLinkedAccount(
    records: LinkedRecordRef[],
    role: string,
    asOfDate: Date,
    options: ResolveFirstLinkedAccountOptions = {},
  ): Promise<FirstLinkedAccount | null> {
    const first = this.firstLinkedAccount(records, role, asOfDate, options.ForCompanyID);
    if (first || records.length === 0) return first;
    const reloaded = await this.RefreshAfterLinkMiss(options.ContextUser, options.Provider);
    return reloaded ? this.firstLinkedAccount(records, role, asOfDate, options.ForCompanyID) : null;
  }

  /**
   * Reload the cache after a caller's walk found no link, so links written outside the application
   * are picked up. Returns true when a reload ran (or one already running finished), false when the
   * last reload finished less than `LINK_MISS_REFRESH_INTERVAL_MS` ago and there is nothing new to
   * read. Concurrent callers share one reload. For callers that walk with `ResolveLinkedAccount`
   * themselves: on a miss, call this and walk again only when it returns true.
   */
  public async RefreshAfterLinkMiss(contextUser?: UserInfo, provider?: IMetadataProvider): Promise<boolean> {
    if (this._linkMissRefresh) {
      await this._linkMissRefresh;
      return true;
    }
    if (Date.now() - this._lastLinkMissRefreshAt < LINK_MISS_REFRESH_INTERVAL_MS) return false;
    this._linkMissRefresh = this.Config(true, contextUser, provider).then(() => undefined);
    try {
      await this._linkMissRefresh;
      this._lastLinkMissRefreshAt = Date.now();
      return true;
    } finally {
      this._linkMissRefresh = null;
    }
  }

  private firstLinkedAccount(
    records: LinkedRecordRef[],
    role: string,
    asOfDate: Date,
    forCompanyID?: string,
  ): FirstLinkedAccount | null {
    for (const record of records) {
      const hit = this.ResolveLinkedAccount(record.EntityID, record.RecordID, role, asOfDate, forCompanyID);
      if (hit) return { ...hit, Record: record };
    }
    return null;
  }

  private resolveRole(role: string): mjBizAppsAccountingGLAccountRoleEntity | undefined {
    const key = uuidKey(role);
    const indexes = this.ensureGLAccountRolesIndexes();
    return indexes.byId.get(key) ?? indexes.byName.get((role ?? '').trim().toLowerCase());
  }

  private linkCandidates(
    entityId: string,
    recordId: string,
    roleId: string,
    forCompanyID?: string,
  ): mjBizAppsAccountingGLAccountLinkEntity[] {
    const entityKey = uuidKey(entityId);
    const recordKey = (recordId ?? '').trim().toLowerCase();
    const roleKey = uuidKey(roleId);
    const companyKey = uuidKey(forCompanyID ?? '');
    const bucket = this.ensureGLAccountLinksIndex().byEntityRecordRole.get(`${entityKey}|${recordKey}|${roleKey}`) ?? [];
    if (!companyKey) return [...bucket];
    return bucket.filter(l => uuidKey(this.GLAccountByID(l.GLAccountID)?.CompanyID ?? '') === companyKey);
  }

  private decorateLink(link: mjBizAppsAccountingGLAccountLinkEntity): ResolvedLinkedAccount {
    const linkKey = uuidKey(link.ID);
    const bucket = this.ensureGLAccountLinkDimensionsIndex().byLinkId.get(linkKey);
    const dimensions = bucket ? [...bucket] : [];
    return { Link: link, Dimensions: dimensions };
  }

  // ─── the intercompany primitive (BA-D26) ───────────────────────────────────

  /**
   * The Due To / Due From account pair for an ORDERED company pair, as of a date.
   *
   * Read the arguments as the sentence the row encodes: `sourceCompanyId` COLLECTED cash that
   * settles a line owned by `targetCompanyId`, so source owes target. Swapping them is a different
   * lookup that may resolve to entirely different accounts, or to nothing.
   *
   * Returns null when no Active pair covers `asOfDate`. Callers MUST treat that as a hard failure
   * and refuse the entry — never fall back to a default account. A guessed intercompany account
   * still balances, so the misposting would be invisible until two entities' books disagree.
   *
   * Resolution matches `ResolveLinkedAccount` exactly (Active, window covers the date, latest
   * StartedAt wins) because both answer the same question — "which mapping is in force today?" —
   * and having them differ would be a trap.
   */
  public ResolveIntercompanyAccounts(
    sourceCompanyId: string,
    targetCompanyId: string,
    asOfDate: Date,
  ): ResolvedIntercompanyAccounts | null {
    const sourceKey = uuidKey(sourceCompanyId);
    const targetKey = uuidKey(targetCompanyId);
    // A company never owes itself. Returning null rather than throwing keeps this a pure lookup:
    // the caller that skips same-company legs entirely (the common case — a single-company order)
    // does not need a special case, and the DB CHECK already makes such a row unstorable.
    if (!sourceKey || !targetKey || sourceKey === targetKey) return null;

    const candidates = this.ensureIntercompanyMatchesIndex().bySourceTarget.get(`${sourceKey}|${targetKey}`) ?? [];
    if (candidates.length === 0) return null;

    const winner = pickActiveLinkIndex(
      candidates.map((m) => ({ Status: m.Status, StartedAt: m.StartedAt, EndedAt: m.EndedAt })),
      asOfDate,
    );
    if (winner === -1) return null;

    const match = candidates[winner];
    return {
      Match: match,
      DueTo: {
        GLAccountID: match.DueToGLAccountID,
        CompanyID: match.SourceCompanyID,
        Dimensions: this.intercompanyDimensions(match.ID, 'DueTo'),
      },
      DueFrom: {
        GLAccountID: match.DueFromGLAccountID,
        CompanyID: match.TargetCompanyID,
        Dimensions: this.intercompanyDimensions(match.ID, 'DueFrom'),
      },
    };
  }

  /** The ordered dimension requirements for one side of a match. */
  private intercompanyDimensions(matchId: string, side: 'DueTo' | 'DueFrom'): IntercompanyDimensionRequirement[] {
    const matchKey = uuidKey(matchId);
    const bucket = this.ensureIntercompanyMatchDimensionsIndex().byMatchAndSide.get(`${matchKey}|${side}`);
    return bucket ? [...bucket] : [];
  }

  // ─── pipeline adapter ──────────────────────────────────────────────────────

  /** Point lookup: the JournalEntryType with this Code (case-insensitive), or undefined. */
  public JournalEntryTypeByCode(code: string): mjBizAppsAccountingJournalEntryTypeEntity | undefined {
    const key = (code ?? '').trim().toLowerCase();
    return this.ensureJournalEntryTypesIndex().byCode.get(key);
  }

  /** The single IsJournalEntryBatchSummary=1 type row (filtered unique index guarantees at most one). */
  public get JournalEntryBatchSummaryEntryType(): mjBizAppsAccountingJournalEntryTypeEntity | undefined {
    return this.ensureJournalEntryTypesIndex().summaryEntryType;
  }

  /** Cache-backed lookups for the pure draft pipeline (./pipeline.ts). */
  public CreatePipelineLookups(): PipelineLookups {
    const accounts = this.ensureGLAccountsIndexes().byId;
    const entryTypes = this.ensureJournalEntryTypesIndex().byCode;
    const dimensions = new Set(this.Dimensions.map(d => uuidKey(d.ID)));
    const valuesByDimension = new Map<string, Set<string>>();
    for (const v of this.DimensionValues) {
      const dimKey = uuidKey(v.DimensionID);
      const set = valuesByDimension.get(dimKey) ?? new Set<string>();
      set.add(uuidKey(v.ID));
      valuesByDimension.set(dimKey, set);
    }
    return {
      accountByID: (id) => {
        const a = accounts.get(uuidKey(id));
        return a ? { ID: a.ID, CompanyID: a.CompanyID, IsActive: a.IsActive } : undefined;
      },
      entryTypeByCode: (code) => {
        const t = entryTypes.get((code ?? '').trim().toLowerCase());
        return t ? { ID: t.ID, Code: t.Code, IsActive: t.IsActive, IsJournalEntryBatchSummary: t.IsJournalEntryBatchSummary } : undefined;
      },
      dimensionExists: (id) => dimensions.has(uuidKey(id)),
      dimensionValueBelongs: (dimensionId, valueId) => valuesByDimension.get(uuidKey(dimensionId))?.has(uuidKey(valueId)) ?? false,
    };
  }
}
