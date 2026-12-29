/**
 * AccountingERPEngine — domain brain for ERP master-data pull and journal dispatch.
 *
 * Pull of COA/dimensions uses the MJ Integration Engine (object-name narrowing via
 * entity-map destination). Posting a batch uses MJ verb CreateJournalEntry, never
 * an outbound table sync. Other apps hook in via BaseAccountingEngineExtension.
 */
import { IntegrationEngine } from '@memberjunction/integration-engine';
import { DatabaseProviderBase, IMetadataProvider, IRunViewProvider, LogError, LogStatus, UserInfo } from '@memberjunction/core';
import { BaseSingleton, EscapeSQLString, MJGlobal, UUIDsEqual } from '@memberjunction/global';
import { ExternalFieldLimitEngine, ToCalendarDay } from '@mj-biz-apps/common-entities';
import {
  ACCOUNTING_ENGINE_EXTENSION_ENTITY,
  ALL_ERP_SYNC_OBJECTS,
  BaseAccountingEngineExtension,
  ERP_SYNC_OBJECT_ENTITY,
  type AccountingEngineExtensionContext,
  type AccountingERPSyncObject,
  type RunERPSyncCompanyResult,
  type RunERPSyncInput,
  type RunERPSyncOutput,
} from '@mj-biz-apps/accounting-engine-base';
import type {
  AccountingFinanceExceptionToRaise,
  AccountingRaiseFinanceExceptionsInput,
  AccountingRaiseFinanceExceptionsOutput,
  mjBizAppsAccountingAccountingEngineExtensionEntity,
  mjBizAppsAccountingJournalEntryBatchEntity,
  mjBizAppsAccountingJournalEntryLineEntity,
} from '@mj-biz-apps/accounting-entities';
import { AccountingEngine } from './AccountingEngine.js';
import { FINANCE_EXCEPTION_TYPE_ENTITY, FinanceLedgerUser, RaiseFinanceExceptions } from './FinanceExceptions.js';
import { CheckErpJournalInput, HasErpFieldLimits, LimitCheckUser } from './ErpFieldLimits.js';
import {
  defaultAccountingVerbRunner,
  type AccountingVerbRunner,
} from './AccountingVerbRunner.js';
import {
  BaseAccountingERPProvider,
  ERP_PROVIDER_KEYS,
  type CreateERPJournalInput,
  type ERPPostedJournalLine,
  type RenumberedJournalSearch,
} from './BaseAccountingERPProvider.js';
import {
  resolveERPAccount,
  resolveExternalDimensions,
  type ErpJournalLookupResult,
  type ErpPostResult,
  type JournalEntryBatchTargetSystem,
} from './JournalEntryBatchEngine.js';

const CI_ENTITY = 'MJ: Company Integrations';
const CI_MAP_ENTITY = 'MJ: Company Integration Entity Maps';
const CI_FIELD_MAP_ENTITY = 'MJ: Company Integration Field Maps';
const INTEGRATION_ENTITY = 'MJ: Integrations';
const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';
const COMPANY_PROFILE_ENTITY = 'MJ_BizApps_Accounting: Accounting Company Profiles';
const FINANCE_EXCEPTION_ENTITY = 'MJ_BizApps_Accounting: Finance Exceptions';
const FINANCE_EXCEPTION_TYPE_TABLE = '__mj_BizAppsAccounting.FinanceExceptionType';
/** FinanceException.Summary's column width. */
const FINANCE_EXCEPTION_SUMMARY_MAX = 1000;

/**
 * The finance exception raised on a batch the ERP accepted but that could not be read back (#205).
 * Its row ships in metadata/finance-exception-types.
 */
export const ERP_POSTING_NOT_READ_BACK = 'ERP_POSTING_NOT_READ_BACK';

export interface AccountingERPEngineSeams {
  runVerb?: AccountingVerbRunner;
  runSync?: (
    companyIntegrationID: string,
    user: UserInfo,
    entityMapIDs: string[],
    provider: IMetadataProvider,
  ) => Promise<{ Success: boolean; Message?: string }>;
  raiseFinanceExceptions?: (
    input: AccountingRaiseFinanceExceptionsInput,
    provider: IMetadataProvider,
  ) => Promise<AccountingRaiseFinanceExceptionsOutput>;
}

interface CredentialedIntegration {
  CompanyIntegrationID: string;
  CompanyID: string;
  IntegrationID: string;
  IntegrationName: string;
  /** The Company Integration's own name, which error messages name the connection by. */
  Name: string;
  /** The Company Integration's Configuration JSON, as stored. */
  Configuration: string | null;
}

/** An active, sync-enabled entity map for one of the requested objects. */
interface SyncEntityMap {
  ID: string;
  /** The target entity's name, one of `ERP_SYNC_OBJECT_ENTITY`'s values. */
  Entity: string;
}

/** An entity map for one of the requested objects that is inactive or has SyncEnabled = 0 (#425). */
interface DisabledSyncEntityMap extends SyncEntityMap {
  Status: string;
  SyncEnabled: boolean;
}

/**
 * The key fields a map onto shared master data must match on, exactly (#268). Code is the identity
 * of a Dimension, and of a Dimension Value within its Dimension; Dimensions are shared by every
 * company, so a second company's sync must land on the row the first created. The Integration
 * Engine matches an incoming record on the field maps marked `IsKeyField`; a map without these
 * keys matches only through its own connection's record maps, and a second connection's insert
 * then collides on `UQ_Dimension_Code`. GL Accounts are per company and are not checked here.
 */
const SHARED_MASTER_DATA_MATCH_KEYS: Readonly<Record<string, readonly string[]>> = {
  [ERP_SYNC_OBJECT_ENTITY.dimensions]: ['Code'],
  [ERP_SYNC_OBJECT_ENTITY.dimensionValues]: ['DimensionID', 'Code'],
};

/**
 * The connection a batch posts through (#256), or why there is none:
 *   · `Chosen`    — exactly one connection qualifies.
 *   · `Missing`   — the company has no active connection for the batch's target.
 *   · `Ambiguous` — several do, and not exactly one is marked `"postJournalEntries": true`.
 */
type PostingConnectionChoice =
  | { Kind: 'Chosen'; Connection: CredentialedIntegration }
  | { Kind: 'Missing'; Error: string }
  | { Kind: 'Ambiguous'; Error: string };

export class AccountingERPEngine extends BaseSingleton<AccountingERPEngine> {
  public static get Instance(): AccountingERPEngine {
    return super.getInstance<AccountingERPEngine>();
  }

  private seams: AccountingERPEngineSeams = {};

  /**
   * ERP_POSTING_NOT_READ_BACK raises that failed, by batch ID (#414). Held so the signal is not lost
   * with the raise: while one is held for a company, its lookups do not trust nothing found, and each
   * such lookup tries the raise again. Held in this process only, so a restart drops it; the log line
   * the failed raise wrote stays.
   */
  private unraisedUnreadPostings = new Map<string, AccountingFinanceExceptionToRaise>();

  /** Test injection. Production leaves this empty and uses ActionEngine + IntegrationEngine. Starts with no held raises. */
  public UseSeams(seams: AccountingERPEngineSeams): void {
    this.seams = seams;
    this.unraisedUnreadPostings.clear();
  }

  public async Config(forceRefresh: boolean, contextUser: UserInfo, provider?: IMetadataProvider): Promise<void> {
    await AccountingEngine.Instance.Config(forceRefresh, contextUser, provider);
  }

  /**
   * Pull chart of accounts, dimensions and dimension values from every active ERP connection (or
   * those of `input.CompanyIDs`). Connections to other systems (HubSpot, IRS, Asana, …) are not
   * ERPs and are left out. An ERP connection with no entity maps for the requested objects, such as
   * a posting-only connection (#256), is reported as skipped with `Success` true; only a real sync
   * error fails the run.
   *
   * The mapping contract (#268, docs/ARCHITECTURE.md §2.1): Code is the identity of a Dimension and
   * of a Dimension Value within its Dimension, and Dimensions are shared by every company, so their
   * maps must match on exactly those keys; a connection whose maps do not is failed before anything
   * is pulled. AccountType is translated by a lookup transform on the AccountType field map.
   */
  public async SyncMasterData(input: RunERPSyncInput, user: UserInfo, provider: IMetadataProvider): Promise<RunERPSyncOutput> {
    await this.Config(false, user, provider);
    const objects = normalizeObjects(input.Objects);
    const integrations = await this.loadERPIntegrations(user, provider, input.CompanyIDs);
    if (integrations.length === 0) {
      return {
        Success: false,
        Results: [],
      };
    }
    const results: RunERPSyncCompanyResult[] = [];
    for (const ci of integrations) {
      results.push(await this.syncConnection(ci, objects, user, provider));
    }
    // A skipped connection's row carries Success true, so it cannot fail the run.
    return { Success: results.every((r) => r.Success), Results: results };
  }

  /** One connection's master-data pull, with its sync extension hooks. */
  private async syncConnection(
    ci: CredentialedIntegration,
    objects: AccountingERPSyncObject[],
    user: UserInfo,
    provider: IMetadataProvider,
  ): Promise<RunERPSyncCompanyResult> {
    const ctx = await this.extensionContext(ci, objects, user, provider);
    const extensions = await this.loadExtensions(provider, user, ci.CompanyID);
    await this.invokeExtensions(extensions, ctx, 'beforeSync');
    try {
      const { activeMaps, disabledMaps } = await this.entityMapsForObjects(ci.CompanyIntegrationID, objects, user, provider);
      if (activeMaps.length === 0 && disabledMaps.length === 0) {
        return syncResult(ci, objects, { Success: true, Skipped: true, Message: noEntityMapsReason(objects) });
      }
      if (activeMaps.length === 0) {
        return syncResult(ci, objects, { Success: false, Message: allEntityMapsDisabledReason(disabledMaps, objects) });
      }
      const { validMaps, problems } = await this.partitionMapsByKeyProblems(activeMaps, user, provider);
      if (validMaps.length === 0) {
        return syncResult(ci, objects, { Success: false, Message: problems.join(' ') });
      }
      const sync = await this.runSync(ci.CompanyIntegrationID, user, validMaps.map((m) => m.ID), provider);
      if (sync.Success) {
        const syncedEntities = new Set(validMaps.map((m) => m.Entity));
        const syncedObjects = objects.filter((obj) => syncedEntities.has(ERP_SYNC_OBJECT_ENTITY[obj]));
        const hookCtx = syncedObjects.length === objects.length ? ctx : { ...ctx, Objects: syncedObjects };
        for (const obj of syncedObjects) {
          await this.invokeExtensions(extensions, hookCtx, afterHookFor(obj));
        }
        await this.invokeExtensions(extensions, hookCtx, 'afterSync');
      }
      if (problems.length > 0) {
        const msg = sync.Success
          ? problems.join(' ')
          : `${problems.join(' ')} ${sync.Message ?? 'The ERP sync failed and gave no reason.'}`.trim();
        return syncResult(ci, objects, { Success: false, Message: msg });
      }
      return syncResult(ci, objects, { Success: sync.Success, Message: sync.Message ?? (sync.Success ? 'Synced' : 'The ERP sync failed and gave no reason.') });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      LogError(`AccountingERPEngine.SyncMasterData company ${ci.CompanyID}, connection ${ci.CompanyIntegrationID}: ${msg}`);
      return syncResult(ci, objects, { Success: false, Message: msg });
    }
  }

  public async PostJournalBatch(
    batch: mjBizAppsAccountingJournalEntryBatchEntity,
    summaryLines: mjBizAppsAccountingJournalEntryLineEntity[],
    user: UserInfo,
    provider: IMetadataProvider,
  ): Promise<ErpPostResult> {
    await this.Config(false, user, provider);
    const companyId = batch.CompanyID;
    const target = batch.TargetSystem as JournalEntryBatchTargetSystem;
    const choice = await this.choosePostingConnection(batch, user, provider);
    const extensions = await this.loadExtensions(provider, user, companyId);

    if (choice.Kind !== 'Chosen') {
      return this.failWithoutConnection(batch, target, choice.Error, extensions, user, provider);
    }

    const ci = choice.Connection;
    const plugin = this.providerFor(ci.IntegrationName);
    const ctx = await this.extensionContext(ci, [], user, provider);
    ctx.JournalEntryBatchID = batch.ID;

    await this.invokeExtensions(extensions, ctx, 'beforePost');
    if (!plugin) {
      const error = `Cannot post to ${ci.IntegrationName}: no connector for that ERP is installed on this server.`;
      ctx.ErrorMessage = error;
      await this.invokeExtensions(extensions, ctx, 'afterPostFailure');
      return { success: false, error };
    }

    const posted = await this.sendThroughConnection(plugin, ci, batch, summaryLines, user, provider);
    if (!posted.success) {
      ctx.ErrorMessage = posted.error ?? 'The ERP did not accept the batch and gave no reason.';
      await this.invokeExtensions(extensions, ctx, 'afterPostFailure');
      return posted;
    }
    // The ERP has accepted the journal. Nothing after this point may turn that into a failure: a
    // batch recorded Failed invites a retry, and a retry of a journal the ERP holds duplicates it.
    if (posted.readbackError) await this.raiseUnreadPosting(batch, ci.IntegrationName, posted, provider);
    ctx.ExternalJournalEntryBatchRef = posted.externalJournalEntryBatchRef ?? null;
    try {
      await this.invokeExtensions(extensions, ctx, 'afterPost');
    } catch (e) {
      LogError(`AccountingERPEngine.PostJournalBatch: afterPost failed for batch ${batch.JournalEntryBatchNumber ?? batch.ID}, which the ERP has accepted; the post stands.`, null, e);
    }
    return posted;
  }

  /**
   * Send the batch through the chosen connection: the connection's ID travels to the verb, so the
   * ERP posts through exactly that connection. A value too long for the ERP's fields fails the post
   * before the ERP is called. A throw is a failed post.
   */
  private async sendThroughConnection(
    plugin: BaseAccountingERPProvider,
    ci: CredentialedIntegration,
    batch: mjBizAppsAccountingJournalEntryBatchEntity,
    summaryLines: mjBizAppsAccountingJournalEntryLineEntity[],
    user: UserInfo,
    provider: IMetadataProvider,
  ): Promise<ErpPostResult> {
    const target = batch.TargetSystem as JournalEntryBatchTargetSystem;
    try {
      const lines = await erpLinesFor(batch, summaryLines, target, plugin.RequiresExternalAccountID, user, provider);
      const journalCode = await loadCompanyJournalCode(batch.CompanyID, user, provider);
      const input: CreateERPJournalInput = {
        CompanyID: batch.CompanyID,
        CompanyIntegrationID: ci.CompanyIntegrationID,
        EntryDate: entryDateOf(batch),
        DocNumber: batch.JournalEntryBatchNumber,
        PrivateNote: `Accounting batch ${batch.JournalEntryBatchNumber}`,
        ...(journalCode ? { JournalCode: journalCode } : {}),
        Lines: lines,
        RenumberedSearch: renumberedSearchFor(batch, lines),
      };
      const tooLong = await this.checkFieldLengths(ci.IntegrationName, input, user, provider);
      return tooLong ?? await plugin.CreateJournalEntry(input, user);
    } catch (e) {
      return { success: false, error: e instanceof Error ? e.message : String(e) };
    }
  }

  /** The post's failure when no connection could be chosen: `afterPostFailure` runs, as it always has. */
  private async failWithoutConnection(
    batch: mjBizAppsAccountingJournalEntryBatchEntity,
    target: JournalEntryBatchTargetSystem,
    error: string,
    extensions: BaseAccountingEngineExtension[],
    user: UserInfo,
    provider: IMetadataProvider,
  ): Promise<ErpPostResult> {
    const ctx = await this.extensionContext(
      { CompanyID: batch.CompanyID, CompanyIntegrationID: '', IntegrationID: '', IntegrationName: target ?? '' },
      [],
      user,
      provider,
    );
    ctx.JournalEntryBatchID = batch.ID;
    ctx.ErrorMessage = error;
    await this.invokeExtensions(extensions, ctx, 'afterPostFailure');
    return { success: false, error };
  }

  /**
   * The connection a batch posts through (#256). The pre-flight lookup and the post both choose
   * here, so they always reach the same connection, and the chosen `CompanyIntegrationID` travels
   * to the ERP verb. Candidates are the company's active Company Integrations whose Integration
   * matches the batch's `TargetSystem`. One candidate is used as it is. Of several, the one whose
   * Configuration has `"postJournalEntries": true` is used when it is the only one so marked;
   * otherwise nothing is chosen, and the error names the connections.
   */
  private async choosePostingConnection(
    batch: mjBizAppsAccountingJournalEntryBatchEntity,
    user: UserInfo,
    provider: IMetadataProvider,
  ): Promise<PostingConnectionChoice> {
    const target = batch.TargetSystem as JournalEntryBatchTargetSystem;
    const integrations = await this.loadCredentialedIntegrations(user, provider, [batch.CompanyID]);
    const candidates = integrations.filter((row) => namesMatch(row.IntegrationName, target));
    return pickPostingConnection(candidates, batch.CompanyID, target);
  }

  /**
   * A failed post naming every value too long for the ERP's fields, or null when all fit
   * (bc-aidp-next-golive#280). Runs before the ERP is called, so an over-long value fails here
   * with the field and limit named instead of at the ERP; nothing is truncated.
   */
  private async checkFieldLengths(
    integrationName: string,
    input: CreateERPJournalInput,
    user: UserInfo,
    provider: IMetadataProvider,
  ): Promise<ErpPostResult | null> {
    if (!HasErpFieldLimits(integrationName)) return null;
    await ExternalFieldLimitEngine.Instance.Config(false, LimitCheckUser(user), provider);
    const problems = CheckErpJournalInput(integrationName, input);
    return problems.length === 0 ? null : { success: false, error: `Not sent to ${integrationName}: ${problems.join(' ')}` };
  }

  /**
   * What the batch's target ERP holds under the batch's number, compared with what the batch would
   * send (#182). A posting counts as this batch only when every line carries the batch's token
   * (#206), matches on account, debit and credit, and carries the batch's posting date. Lines whose
   * tokens name only other batches are another journal under the same number. Runs no extension
   * hooks: it posts nothing.
   *
   * Nothing found is only trusted while the company has no Open ERP_POSTING_NOT_READ_BACK exception
   * (#205): a post there that the lookup could not read back shows the lookup may not see the
   * company's postings, so it answers `Unavailable` and a Failed retry needs the operator's word. It
   * answers the same when that exception type is missing or inactive, since no raise could land.
   */
  public async FindPostedJournalBatch(
    batch: mjBizAppsAccountingJournalEntryBatchEntity,
    summaryLines: mjBizAppsAccountingJournalEntryLineEntity[],
    user: UserInfo,
    provider: IMetadataProvider,
  ): Promise<ErpJournalLookupResult> {
    await this.Config(false, user, provider);
    const target = batch.TargetSystem as JournalEntryBatchTargetSystem;
    const choice = await this.choosePostingConnection(batch, user, provider);
    // Several connections and none chosen: the lookup cannot say which ERP company to read, and the
    // post refuses for the same reason.
    if (choice.Kind === 'Ambiguous') return { status: 'Error', error: choice.Error };
    // No integration or no provider: the post cannot run either, and says why when it is attempted.
    const ci = choice.Kind === 'Chosen' ? choice.Connection : null;
    const plugin = ci ? this.providerFor(ci.IntegrationName) : null;
    if (!ci || !plugin) return { status: 'Unavailable' };
    if (!batch.JournalEntryBatchNumber) {
      return { status: 'Error', error: `batch ${batch.ID} has no batch number, so the ERP cannot be searched for it.` };
    }

    // The day the post sends: the verb writes EntryDate from the same Date's UTC parts.
    const postingDate = ToCalendarDay(entryDateOf(batch));
    if (!postingDate) return { status: 'Error', error: `batch ${batch.JournalEntryBatchNumber} has a posting date that cannot be read.` };

    try {
      const expected = await erpLinesFor(batch, summaryLines, target, plugin.RequiresExternalAccountID, user, provider);
      const found = await plugin.FindJournalEntry({
        CompanyID: batch.CompanyID,
        CompanyIntegrationID: ci.CompanyIntegrationID,
        DocNumber: batch.JournalEntryBatchNumber,
        PostingDate: postingDate,
        RenumberedSearch: renumberedSearchFor(batch, expected),
      }, user);
      if (found.status !== 'Ok') return found;
      if (found.lines.length === 0) return await this.nothingFound(batch.CompanyID, provider, batch);
      const tokens = postedBatchTokens(found.lines, batch.ID);
      if (tokens.own === 0 && tokens.others.length > 0) {
        return { status: 'Foreign', detail: `its lines carry the token of batch ${tokens.others.join(', ')}, not this batch's ${batch.ID}.` };
      }
      const detail = tokenMismatch(tokens, found.lines.length, batch.ID, postedJournalMismatch(expected, postingDate, found.lines));
      return detail
        ? { status: 'Mismatch', detail }
        : { status: 'Found', externalJournalEntryBatchRef: found.externalJournalEntryBatchRef };
    } catch (e) {
      return { status: 'Error', error: e instanceof Error ? e.message : String(e) };
    }
  }

  /**
   * Raises ERP_POSTING_NOT_READ_BACK on a batch the ERP accepted but that could not be read back
   * (#205). Never throws: the post stands whatever happens here. Sets `batch.ERPPostUnconfirmedAt`
   * before raising (#414) and holds a raise that fails so the company's lookups stop trusting
   * nothing found until it lands or an operator clears the flag.
   */
  private async raiseUnreadPosting(
    batch: mjBizAppsAccountingJournalEntryBatchEntity, integrationName: string, posted: ErpPostResult, provider: IMetadataProvider,
  ): Promise<void> {
    // Stamped once: the Sent→Posted save carries it (50040 allows the first write there), and a
    // later change to a stamp already stored is refused.
    const stamped = batch as { ERPPostUnconfirmedAt?: Date | null };
    stamped.ERPPostUnconfirmedAt ??= new Date();
    const exception = unreadPostingException(batch, integrationName, posted);
    const why = await this.tryRaiseUnreadPosting(exception, provider);
    if (why === null) return;
    this.unraisedUnreadPostings.set(batch.ID, exception);
    LogError(`AccountingERPEngine.PostJournalBatch: batch ${batch.JournalEntryBatchNumber ?? batch.ID} posted but could not be read back, and raising ${ERP_POSTING_NOT_READ_BACK} failed: ${why}`);
  }

  /** Raise one ERP_POSTING_NOT_READ_BACK exception. Never throws: null when it landed, otherwise why not. */
  private async tryRaiseUnreadPosting(exception: AccountingFinanceExceptionToRaise, provider: IMetadataProvider): Promise<string | null> {
    try {
      const raise = this.seams.raiseFinanceExceptions ?? RaiseFinanceExceptions;
      const result = await raise({ Exceptions: [exception] }, provider);
      if (result.Results?.[0]?.Skipped === true) return `the ${ERP_POSTING_NOT_READ_BACK} type is inactive`;
      if (!result.Success) return (result.Errors ?? []).map((e) => e.Message).join(' ') || 'no reason given';
      return null;
    } catch (e) {
      return `it threw: ${e instanceof Error ? e.message : String(e)}`;
    }
  }

  /**
   * Try again every held raise for the company (#414). Returns the batch IDs still held: their raise
   * failed again, so nothing in the database yet says the company's lookup may be blind.
   *
   * Inside an open transaction (the cancel's recheck runs after its writes and before its commit) no
   * raise is tried and every held raise stays held. RaiseFinanceExceptions joins that transaction, so
   * a failed raise would abort the caller's transaction on PostgreSQL and lose the cancel, and a raise
   * that lands would be rolled back with it after its hold was already dropped. The next lookup outside
   * a transaction tries again.
   */
  private async retryUnraisedUnreadPostings(companyId: string, provider: IMetadataProvider): Promise<string[]> {
    const stillHeld: string[] = [];
    const inCallersTransaction = (provider as unknown as DatabaseProviderBase).TransactionDepth > 0;
    for (const [batchId, exception] of this.unraisedUnreadPostings) {
      if (!UUIDsEqual(exception.CompanyID, companyId)) continue;
      if (inCallersTransaction) {
        stillHeld.push(batchId);
        continue;
      }
      const why = await this.tryRaiseUnreadPosting(exception, provider);
      if (why === null) {
        this.unraisedUnreadPostings.delete(batchId);
      } else {
        stillHeld.push(batchId);
        LogError(`AccountingERPEngine: raising ${ERP_POSTING_NOT_READ_BACK} for batch ${batchId} failed again: ${why}`);
      }
    }
    return stillHeld;
  }

  /**
   * `NotFound`, unless an Open ERP_POSTING_NOT_READ_BACK exception or an unconfirmed batch flag says
   * the company's lookup may be blind (#205, #414). Fails closed: with that exception type missing or
   * inactive, a raise would have been skipped and only logged, so nothing found is not trusted either;
   * nor while a raise for the company failed and is held in this process or stamped on the batch (#414).
   */
  private async nothingFound(
    companyId: string,
    provider: IMetadataProvider,
    batch?: mjBizAppsAccountingJournalEntryBatchEntity,
  ): Promise<ErpJournalLookupResult> {
    const held = await this.retryUnraisedUnreadPostings(companyId, provider);
    if (held.length > 0) {
      return {
        status: 'Unavailable',
        reason: `the ERP accepted ${held.length} batch(es) in this company that could not then be read back (${held.join(', ')}), and raising ` +
          `${ERP_POSTING_NOT_READ_BACK} for them failed, so a lookup that finds nothing does not show the batch did not post. Check those postings in the ERP.`,
      };
    }
    if ((batch as { ERPPostUnconfirmedAt?: Date | null } | undefined)?.ERPPostUnconfirmedAt != null) {
      return {
        status: 'Unavailable',
        reason: `batch ${batch?.JournalEntryBatchNumber ?? batch?.ID} has ERPPostUnconfirmedAt set (#414): the ERP post could not be read back, ` +
          'so a lookup that finds nothing does not show the batch did not post. Check the posting in the ERP before retrying or cancelling.',
      };
    }
    const rv = provider as unknown as IRunViewProvider;
    const [typeRes, openRes] = await rv.RunViews<{ IsActive?: boolean; SourceRecordID?: string }>([
      { EntityName: FINANCE_EXCEPTION_TYPE_ENTITY, ExtraFilter: `Code='${ERP_POSTING_NOT_READ_BACK}'`, Fields: ['IsActive'], ResultType: 'simple', BypassCache: true },
      {
        EntityName: FINANCE_EXCEPTION_ENTITY,
        ExtraFilter: `CompanyID='${EscapeSQLString(companyId)}' AND Status='Open' AND FinanceExceptionTypeID IN ` +
          `(SELECT ID FROM ${FINANCE_EXCEPTION_TYPE_TABLE} WHERE Code='${ERP_POSTING_NOT_READ_BACK}')`,
        Fields: ['SourceRecordID'],
        ResultType: 'simple',
        BypassCache: true,
      },
    ], FinanceLedgerUser());
    if (!typeRes?.Success || !openRes?.Success) {
      const error = (!typeRes?.Success ? typeRes?.ErrorMessage : openRes?.ErrorMessage) ?? 'unknown';
      return { status: 'Error', error: `could not check for Open ${ERP_POSTING_NOT_READ_BACK} finance exceptions: ${error}` };
    }
    if (typeRes.Results?.[0]?.IsActive !== true) {
      return {
        status: 'Unavailable',
        reason: `the ${ERP_POSTING_NOT_READ_BACK} finance exception type is missing or inactive, so a batch the ERP accepted but could not read back ` +
          'would have raised nothing, and a lookup that finds nothing does not show the batch did not post. Install or activate that type.',
      };
    }
    const open = openRes.Results ?? [];
    if (open.length === 0) return { status: 'NotFound' };
    return {
      status: 'Unavailable',
      reason: `the ERP accepted ${open.length} batch(es) in this company that could not then be read back (${open.map((r) => r.SourceRecordID).join(', ')}), ` +
        `so a lookup that finds nothing does not show the batch did not post. Clear the ${ERP_POSTING_NOT_READ_BACK} finance exceptions once the lookup is shown to work.`,
    };
  }

  private providerFor(integrationName: string | undefined): BaseAccountingERPProvider | null {
    if (!integrationName) return null;
    // Providers register under their full product name ('Microsoft Dynamics 365 Business Central'), while an
    // Integration row may be named differently (the MJ connector's is 'business-central'). Try the name as given,
    // then the registered provider key it matches under the same rule PostJournalBatch uses to pick the connection.
    const key = ERP_PROVIDER_KEYS.includes(integrationName)
      ? integrationName
      : ERP_PROVIDER_KEYS.find((k) => namesMatch(integrationName, k)) ?? integrationName;
    const res = MJGlobal.Instance.ClassFactory.TryCreateInstance<BaseAccountingERPProvider>(
      BaseAccountingERPProvider,
      key,
      this.seams.runVerb ?? defaultAccountingVerbRunner,
    );
    if (!res.Resolved || !res.Instance) {
      LogStatus(`AccountingERPEngine: no provider for '${integrationName}'${key !== integrationName ? ` (tried '${key}')` : ''}: ${res.Reason}`);
      return null;
    }
    return res.Instance;
  }

  private async runSync(
    companyIntegrationID: string,
    user: UserInfo,
    entityMapIDs: string[],
    provider: IMetadataProvider,
  ): Promise<{ Success: boolean; Message?: string }> {
    if (this.seams.runSync) {
      return this.seams.runSync(companyIntegrationID, user, entityMapIDs, provider);
    }
    try {
      const result = await IntegrationEngine.Instance.RunSync(
        companyIntegrationID,
        user,
        'Manual',
        undefined,
        undefined,
        { EntityMapIDs: entityMapIDs, SyncDirection: 'Pull' },
        provider,
      );
      return { Success: !!result?.Success, Message: result?.ErrorMessage };
    } catch (e) {
      return { Success: false, Message: e instanceof Error ? e.message : String(e) };
    }
  }

  private async loadCredentialedIntegrations(
    user: UserInfo,
    provider: IMetadataProvider,
    companyIds?: string[],
  ): Promise<CredentialedIntegration[]> {
    const rv = provider as unknown as IRunViewProvider;
    const filter = [`IsActive = 1`];
    if (companyIds && companyIds.length > 0) {
      filter.push(`CompanyID IN (${companyIds.map((id) => `'${EscapeSQLString(id)}'`).join(',')})`);
    }
    const res = await rv.RunView<Record<string, unknown>>({
      EntityName: CI_ENTITY,
      ExtraFilter: filter.join(' AND '),
      ResultType: 'simple',
    }, user);
    if (!res.Success) throw new Error(res.ErrorMessage ?? 'Could not load the companies\' ERP connections.');
    const rows = res.Results ?? [];
    const namesById = await this.integrationNamesById(rows, user, provider);
    const out: CredentialedIntegration[] = [];
    for (const row of rows) {
      const denorm = row.Integration;
      const integrationName = (typeof denorm === 'string' && denorm.trim())
        ? denorm.trim()
        : namesById.get(String(row.IntegrationID ?? '')) ?? null;
      if (!integrationName) continue;
      out.push({
        CompanyIntegrationID: String(row.ID),
        CompanyID: String(row.CompanyID),
        IntegrationID: String(row.IntegrationID),
        IntegrationName: integrationName,
        Name: typeof row.Name === 'string' ? row.Name : '',
        Configuration: typeof row.Configuration === 'string' ? row.Configuration : null,
      });
    }
    return out;
  }

  /**
   * The active connections master-data sync reads: those whose Integration is an ERP this engine
   * has a provider for. A company's HubSpot, IRS or Asana connection has no chart of accounts to
   * pull, and trying it only reported a false failure every night.
   */
  private async loadERPIntegrations(
    user: UserInfo,
    provider: IMetadataProvider,
    companyIds?: string[],
  ): Promise<CredentialedIntegration[]> {
    const integrations = await this.loadCredentialedIntegrations(user, provider, companyIds);
    return integrations.filter((ci) => isERPIntegration(ci.IntegrationName));
  }

  private async integrationNamesById(
    rows: Record<string, unknown>[],
    user: UserInfo,
    provider: IMetadataProvider,
  ): Promise<Map<string, string>> {
    const missing = [...new Set(
      rows
        .filter((row) => !(typeof row.Integration === 'string' && row.Integration.trim()))
        .map((row) => String(row.IntegrationID ?? ''))
        .filter(Boolean),
    )];
    const names = new Map<string, string>();
    if (missing.length === 0) return names;
    const rv = provider as unknown as IRunViewProvider;
    const res = await rv.RunView<{ ID: string; Name: string }>({
      EntityName: INTEGRATION_ENTITY,
      ExtraFilter: `ID IN (${missing.map((id) => `'${EscapeSQLString(id)}'`).join(',')})`,
      ResultType: 'simple',
    }, user);
    for (const row of res.Results ?? []) {
      if (row.Name) names.set(String(row.ID), row.Name);
    }
    return names;
  }

  private async entityMapsForObjects(
    companyIntegrationID: string,
    objects: AccountingERPSyncObject[],
    user: UserInfo,
    provider: IMetadataProvider,
  ): Promise<{ activeMaps: SyncEntityMap[]; disabledMaps: DisabledSyncEntityMap[] }> {
    const rv = provider as unknown as IRunViewProvider;
    const res = await rv.RunView<Record<string, unknown>>({
      EntityName: CI_MAP_ENTITY,
      // Load all maps for the connection so we can distinguish "no maps configured" (skip) from
      // "maps exist for the requested objects, but all are inactive or sync-disabled" (fail, #425).
      ExtraFilter: `CompanyIntegrationID = '${EscapeSQLString(companyIntegrationID)}'`,
      ResultType: 'simple',
    }, user);
    // A failed query is an error, not "no maps": no maps is reported as skipped, and a broken map
    // query must fail the run instead of passing as a posting-only connection.
    if (!res.Success) {
      throw new Error(`Could not load the sync maps of ERP connection ${companyIntegrationID}: ${res.ErrorMessage ?? 'unknown error'}`);
    }
    const wanted = new Set(objects.map((o) => ERP_SYNC_OBJECT_ENTITY[o]));
    const activeMaps: SyncEntityMap[] = [];
    const disabledMaps: DisabledSyncEntityMap[] = [];
    for (const row of res.Results ?? []) {
      const entityName = String(row.Entity ?? row.EntityName ?? '');
      if (!wanted.has(entityName)) continue;
      const status = row.Status !== undefined ? String(row.Status) : 'Active';
      const syncEnabled = row.SyncEnabled !== undefined ? isTrue(row.SyncEnabled) : true;
      if (status === 'Active' && syncEnabled) {
        activeMaps.push({ ID: String(row.ID), Entity: entityName });
      } else {
        disabledMaps.push({ ID: String(row.ID), Entity: entityName, Status: status, SyncEnabled: syncEnabled });
      }
    }
    return { activeMaps, disabledMaps };
  }

  /**
   * Partitions `maps` into those that satisfy the shared master-data key contract (#268) and the
   * failure messages for those that do not (#424). Maps without key problems (such as GL Accounts)
   * still sync while the connection reports `Success: false` with the dimension key problem(s).
   */
  private async partitionMapsByKeyProblems(
    maps: SyncEntityMap[],
    user: UserInfo,
    provider: IMetadataProvider,
  ): Promise<{ validMaps: SyncEntityMap[]; problems: string[] }> {
    const checked = maps.filter((m) => SHARED_MASTER_DATA_MATCH_KEYS[m.Entity]);
    if (checked.length === 0) return { validMaps: maps, problems: [] };
    const keysByMap = await this.activeKeyFieldsByMap(checked, user, provider);
    const invalidIds = new Set<string>();
    const problems: string[] = [];
    for (const map of checked) {
      const required = SHARED_MASTER_DATA_MATCH_KEYS[map.Entity];
      const actual = keysByMap.get(map.ID.toLowerCase()) ?? [];
      if (!sameFieldSet(required, actual)) {
        invalidIds.add(map.ID);
        problems.push(matchKeyProblem(map, required, actual));
      }
    }
    const validMaps = maps.filter((m) => !invalidIds.has(m.ID));
    return { validMaps, problems };
  }

  /** Each map's active key-field destination names, keyed by lower-cased entity map ID. */
  private async activeKeyFieldsByMap(
    maps: SyncEntityMap[],
    user: UserInfo,
    provider: IMetadataProvider,
  ): Promise<Map<string, string[]>> {
    const rv = provider as unknown as IRunViewProvider;
    const res = await rv.RunView<Record<string, unknown>>({
      EntityName: CI_FIELD_MAP_ENTITY,
      ExtraFilter: `EntityMapID IN (${maps.map((m) => `'${EscapeSQLString(m.ID)}'`).join(',')}) AND Status = 'Active' AND IsKeyField = 1`,
      ResultType: 'simple',
    }, user);
    if (!res.Success) {
      throw new Error(`Could not load the key fields of sync maps ${maps.map((m) => m.ID).join(', ')}: ${res.ErrorMessage ?? 'unknown error'}`);
    }
    const keysByMap = new Map<string, string[]>();
    for (const row of res.Results ?? []) {
      if (row.Status !== 'Active' || !isTrue(row.IsKeyField)) continue;
      const mapId = String(row.EntityMapID ?? '').toLowerCase();
      keysByMap.set(mapId, [...(keysByMap.get(mapId) ?? []), String(row.DestinationFieldName ?? '')]);
    }
    return keysByMap;
  }

  private async extensionContext(
    ci: CredentialedIntegration | { CompanyID: string; CompanyIntegrationID: string; IntegrationID: string; IntegrationName: string },
    objects: AccountingERPSyncObject[],
    user: UserInfo,
    provider: IMetadataProvider,
  ): Promise<AccountingEngineExtensionContext> {
    return {
      CompanyID: ci.CompanyID,
      AsOf: new Date(),
      Objects: objects,
      CompanyIntegrationID: ci.CompanyIntegrationID || null,
      ProviderName: ci.IntegrationName || null,
      User: user,
      Provider: provider,
    };
  }

  private async loadExtensions(
    provider: IMetadataProvider,
    user: UserInfo,
    companyId: string,
  ): Promise<BaseAccountingEngineExtension[]> {
    const rows = await this.loadExtensionRows(provider, user, companyId);
    const out: BaseAccountingEngineExtension[] = [];
    for (const row of rows) {
      const ext = this.instantiateExtension(row);
      if (ext) out.push(ext);
    }
    return out;
  }

  private async invokeExtensions(
    extensions: BaseAccountingEngineExtension[],
    ctx: AccountingEngineExtensionContext,
    hook: 'beforeSync' | 'afterSync' | 'afterAccounts' | 'afterDimensions' | 'afterDimensionValues' | 'beforePost' | 'afterPost' | 'afterPostFailure',
  ): Promise<void> {
    for (const ext of extensions) {
      if (!extensionParticipates(ext, ctx, hook)) continue;
      const continueOnError = ext.Configuration?.ContinueOnError === true;
      try {
        switch (hook) {
          case 'beforeSync': await ext.BeforeSyncMasterData(ctx); break;
          case 'afterSync': await ext.AfterSyncMasterData(ctx); break;
          case 'afterAccounts': await ext.AfterSyncAccounts(ctx); break;
          case 'afterDimensions': await ext.AfterSyncDimensions(ctx); break;
          case 'afterDimensionValues': await ext.AfterSyncDimensionValues(ctx); break;
          case 'beforePost': await ext.BeforePostJournalBatch(ctx); break;
          case 'afterPost': await ext.AfterPostJournalBatch(ctx); break;
          case 'afterPostFailure': await ext.AfterPostJournalBatchFailure(ctx); break;
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        LogError(`AccountingEngineExtension ${ext.Code} ${hook}: ${msg}`);
        if (!continueOnError) throw e;
      }
    }
  }

  private async loadExtensionRows(
    provider: IMetadataProvider,
    user: UserInfo,
    companyId: string,
  ): Promise<mjBizAppsAccountingAccountingEngineExtensionEntity[]> {
    const rv = provider as unknown as IRunViewProvider;
    const res = await rv.RunView<mjBizAppsAccountingAccountingEngineExtensionEntity>({
      EntityName: ACCOUNTING_ENGINE_EXTENSION_ENTITY,
      ExtraFilter: `Status = 'Active' AND (CompanyID IS NULL OR CompanyID = '${EscapeSQLString(companyId)}')`,
      OrderBy: 'Sequence, Code',
      ResultType: 'entity_object',
    }, user);
    if (!res.Success) {
      LogError(`AccountingEngineExtension load failed: ${res.ErrorMessage}`);
      return [];
    }
    return res.Results ?? [];
  }

  private instantiateExtension(row: mjBizAppsAccountingAccountingEngineExtensionEntity): BaseAccountingEngineExtension | null {
    const key = row.DriverClass;
    const res = MJGlobal.Instance.ClassFactory.TryCreateInstance<BaseAccountingEngineExtension>(
      BaseAccountingEngineExtension,
      key,
    );
    if (!res.Resolved || !res.Instance) {
      LogStatus(`AccountingERPEngine: extension '${row.Code}' DriverClass '${key}' did not resolve — skipped.`);
      return null;
    }
    res.Instance.Configuration = row.ConfigurationObject ?? null;
    return res.Instance;
  }
}

/** The failure message for a shared master-data map that does not key on exactly `required`. */
function matchKeyProblem(map: SyncEntityMap, required: readonly string[], actual: string[]): string {
  return `Entity map ${map.ID} for ${map.Entity} must match on key fields ${required.join(' + ')} so a re-sync merges ` +
    `into the shared row instead of inserting (#268); its active key fields are ${actual.length > 0 ? actual.join(' + ') : 'none'}. ` +
    `Mark exactly ${required.join(' and ')} as IsKeyField on its field maps.`;
}

/** A bit column as a simple-result RunView returns it: true, 1, or the string form of either. */
function isTrue(value: unknown): boolean {
  return value === true || value === 1 || value === '1' || value === 'true';
}

/** True when both lists name the same fields, ignoring order and case. */
function sameFieldSet(required: readonly string[], actual: string[]): boolean {
  const want = new Set(required.map((f) => f.toLowerCase()));
  const have = new Set(actual.map((f) => f.trim().toLowerCase()));
  return want.size === have.size && [...want].every((f) => have.has(f));
}

function normalizeObjects(objects?: AccountingERPSyncObject[]): AccountingERPSyncObject[] {
  if (!objects || objects.length === 0) return [...ALL_ERP_SYNC_OBJECTS];
  return objects.filter((o) => ALL_ERP_SYNC_OBJECTS.includes(o));
}

function afterHookFor(obj: AccountingERPSyncObject): 'afterAccounts' | 'afterDimensions' | 'afterDimensionValues' {
  if (obj === 'accounts') return 'afterAccounts';
  if (obj === 'dimensions') return 'afterDimensions';
  return 'afterDimensionValues';
}

/** One connection's row in the sync output. */
function syncResult(
  ci: CredentialedIntegration,
  objects: AccountingERPSyncObject[],
  outcome: Pick<RunERPSyncCompanyResult, 'Success' | 'Message' | 'Skipped'>,
): RunERPSyncCompanyResult {
  return {
    CompanyID: ci.CompanyID,
    CompanyIntegrationID: ci.CompanyIntegrationID,
    ProviderName: ci.IntegrationName,
    ...outcome,
    Objects: objects,
  };
}

/** Why an ERP connection with no entity maps for the requested objects is skipped rather than failed. */
function noEntityMapsReason(objects: AccountingERPSyncObject[]): string {
  return `Skipped: no active, sync-enabled entity maps for ${objects.join(', ')} on this Company Integration, so there is nothing to pull. ` +
    'A posting-only connection has none.';
}

/** Why an ERP connection whose maps for the requested objects are all disabled or inactive fails (#425). */
function allEntityMapsDisabledReason(disabledMaps: DisabledSyncEntityMap[], objects: AccountingERPSyncObject[]): string {
  const details = disabledMaps
    .map((m) => `${m.ID} (${m.Entity}: Status=${m.Status}, SyncEnabled=${m.SyncEnabled ? 'true' : 'false'})`)
    .join(', ');
  return `Entity maps for ${objects.join(', ')} exist on this Company Integration, but none is Active with SyncEnabled = 1 (${details}). ` +
    'Activate and enable sync on at least one map, or remove the maps if this is a posting-only connection (#425).';
}

/** The company's optional ERP journal batch code from its Accounting Company Profile (#399). */
async function loadCompanyJournalCode(
  companyId: string,
  user: UserInfo,
  provider: IMetadataProvider,
): Promise<string | undefined> {
  const rv = provider as unknown as IRunViewProvider;
  const res = await rv.RunView<{ ID?: string; ERPJournalCode?: string | null }>({
    EntityName: COMPANY_PROFILE_ENTITY,
    ExtraFilter: `ID = '${EscapeSQLString(companyId)}'`,
    Fields: ['ID', 'ERPJournalCode'],
    ResultType: 'simple',
  }, user);
  if (!res?.Success) {
    throw new Error(
      `Could not load the Accounting Company Profile for company ${companyId} to determine ERPJournalCode: ${res?.ErrorMessage ?? 'unknown error'}`,
    );
  }
  const rows = res.Results ?? [];
  const match = rows.find((r) => !r.ID || UUIDsEqual(r.ID, companyId)) ?? rows[0];
  const code = typeof match?.ERPJournalCode === 'string' ? match.ERPJournalCode.trim() : '';
  return code || undefined;
}

function objectsAllowed(ext: BaseAccountingEngineExtension, ran: AccountingERPSyncObject[]): boolean {
  const wanted = ext.Configuration?.Objects;
  if (!wanted || wanted.length === 0) return true;
  return wanted.some((o) => ran.includes(o));
}

function objectConfigured(ext: BaseAccountingEngineExtension, obj: AccountingERPSyncObject): boolean {
  const wanted = ext.Configuration?.Objects;
  if (!wanted || wanted.length === 0) return true;
  return wanted.includes(obj);
}

type ExtensionHook =
  | 'beforeSync' | 'afterSync' | 'afterAccounts' | 'afterDimensions' | 'afterDimensionValues'
  | 'beforePost' | 'afterPost' | 'afterPostFailure';

function extensionParticipates(
  ext: BaseAccountingEngineExtension,
  ctx: AccountingEngineExtensionContext,
  hook: ExtensionHook,
): boolean {
  switch (hook) {
    case 'beforeSync':
      return ext.ParticipatesInSyncMasterData && objectsAllowed(ext, ctx.Objects);
    case 'afterSync':
      return ext.ParticipatesInSyncMasterData && ext.RunAfterSyncMasterData && objectsAllowed(ext, ctx.Objects);
    case 'afterAccounts':
      return ext.ParticipatesInSyncMasterData && ext.RunAfterSyncMasterData
        && ctx.Objects.includes('accounts') && objectConfigured(ext, 'accounts');
    case 'afterDimensions':
      return ext.ParticipatesInSyncMasterData && ext.RunAfterSyncMasterData
        && ctx.Objects.includes('dimensions') && objectConfigured(ext, 'dimensions');
    case 'afterDimensionValues':
      return ext.ParticipatesInSyncMasterData && ext.RunAfterSyncMasterData
        && ctx.Objects.includes('dimensionValues') && objectConfigured(ext, 'dimensionValues');
    case 'beforePost':
      return ext.ParticipatesInPostJournalBatch;
    case 'afterPost':
      return ext.ParticipatesInPostJournalBatch && ext.RunAfterPostJournalBatch;
    case 'afterPostFailure':
      return ext.ParticipatesInPostJournalBatchFailure && ext.RunAfterPostJournalBatchFailure;
  }
}

/**
 * Whether an Integration name and an ERP name (a batch's TargetSystem, or a provider key) mean the same system.
 * Compares letters and digits only, so 'business-central', 'Business Central' and 'BusinessCentral' all match.
 * Both sides go through {@link canonicalERPName}, so an alias means the same system on either side (#418).
 */
export function namesMatch(integrationName: string, targetSystem: string | null | undefined): boolean {
  if (!targetSystem) return false;
  return canonicalERPName(integrationName) === canonicalERPName(targetSystem);
}

/**
 * One name per ERP a provider serves. Any name containing 'businesscentral', and 'bc', are Business
 * Central. QuickBooks Online is matched by its own name, plus bare 'QuickBooks', the only QuickBooks
 * value a batch's TargetSystem allows (#419). Any other QuickBooks name, such as QuickBooks Desktop,
 * stays itself: no provider serves it, so it is refused, not posted through the Online provider.
 */
function canonicalERPName(name: string): string {
  const n = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (n.includes('businesscentral') || n === 'bc') return 'businesscentral';
  if (n.includes('quickbooksonline') || n === 'quickbooks') return 'quickbooksonline';
  return n;
}

/** Whether an Integration is one of the ERPs a built-in provider serves, by the rule {@link namesMatch} applies. */
function isERPIntegration(integrationName: string): boolean {
  return ERP_PROVIDER_KEYS.some((key) => namesMatch(integrationName, key));
}

/** The Configuration key that marks the posting connection among several for one target (#256). */
const POST_JOURNAL_ENTRIES_FLAG = 'postJournalEntries';

/** See {@link AccountingERPEngine.choosePostingConnection}: the rule, over the matching connections. */
function pickPostingConnection(
  candidates: CredentialedIntegration[],
  companyId: string,
  target: JournalEntryBatchTargetSystem,
): PostingConnectionChoice {
  if (candidates.length === 0) {
    const error = target
      ? `Company ${companyId} has no active '${target}' connection, so the batch cannot be sent. Please ask your administrator to set one up.`
      : `Company ${companyId} has no active ERP connection, so the batch cannot be sent. Please ask your administrator to set one up.`;
    return { Kind: 'Missing', Error: error };
  }
  if (candidates.length === 1) return { Kind: 'Chosen', Connection: candidates[0] };
  const marked = candidates.filter(isMarkedForPosting);
  if (marked.length === 1) return { Kind: 'Chosen', Connection: marked[0] };
  return { Kind: 'Ambiguous', Error: ambiguousPostingConnection(candidates, marked, companyId, target) };
}

/**
 * Whether a connection's Configuration marks it as the posting connection. Configuration that is not
 * JSON cannot mark it, and is logged so the operator can see why the mark was not honoured.
 */
function isMarkedForPosting(ci: CredentialedIntegration): boolean {
  if (!ci.Configuration?.trim()) return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(ci.Configuration);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    LogError(`AccountingERPEngine: the Configuration of Company Integration ${connectionLabel(ci)} is not valid JSON (${msg}), so it cannot mark the connection with "${POST_JOURNAL_ENTRIES_FLAG}": true.`);
    return false;
  }
  return hasPostJournalEntriesFlag(parsed);
}

/** True only for a JSON object carrying `"postJournalEntries": true` (the boolean, not the string). */
function hasPostJournalEntriesFlag(value: unknown): boolean {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return POST_JOURNAL_ENTRIES_FLAG in value && value[POST_JOURNAL_ENTRIES_FLAG] === true;
}

/** A connection as an operator finds it: its name and its ID. */
function connectionLabel(ci: CredentialedIntegration): string {
  return ci.Name ? `'${ci.Name}' (${ci.CompanyIntegrationID})` : ci.CompanyIntegrationID;
}

/** Connections named in a stable order: the query that loads them has none. */
function connectionLabels(connections: CredentialedIntegration[]): string {
  return connections.map(connectionLabel).sort((a, b) => a.localeCompare(b)).join(', ');
}

/** Why no connection was chosen among several, naming them and saying how to fix it. */
function ambiguousPostingConnection(
  candidates: CredentialedIntegration[],
  marked: CredentialedIntegration[],
  companyId: string,
  target: JournalEntryBatchTargetSystem,
): string {
  const flag = `"${POST_JOURNAL_ENTRIES_FLAG}": true`;
  const found = `Company ${companyId} has ${candidates.length} active '${target}' connections: ${connectionLabels(candidates)}.`;
  const why = marked.length === 0
    ? `None has ${flag} in its Configuration`
    : `${marked.length} of them (${connectionLabels(marked)}) have ${flag} in their Configuration`;
  return `${found} ${why}, so it is not known which one to post through, and the batch was not sent. ` +
    `Mark exactly one with ${flag} in its Configuration, or deactivate the others.`;
}

export function createAccountingERPPoster(provider: IMetadataProvider) {
  return async (
    batch: mjBizAppsAccountingJournalEntryBatchEntity,
    summaryLines: mjBizAppsAccountingJournalEntryLineEntity[],
    user: UserInfo,
  ): Promise<ErpPostResult> => AccountingERPEngine.Instance.PostJournalBatch(batch, summaryLines, user, provider);
}

/** The pre-flight partner of {@link createAccountingERPPoster}: wire the two together. */
export function createAccountingERPLookup(provider: IMetadataProvider) {
  return async (
    batch: mjBizAppsAccountingJournalEntryBatchEntity,
    summaryLines: mjBizAppsAccountingJournalEntryLineEntity[],
    user: UserInfo,
  ): Promise<ErpJournalLookupResult> => AccountingERPEngine.Instance.FindPostedJournalBatch(batch, summaryLines, user, provider);
}

/** The ERP_POSTING_NOT_READ_BACK raise for a batch the ERP accepted but could not be read back (#205). */
function unreadPostingException(
  batch: mjBizAppsAccountingJournalEntryBatchEntity, integrationName: string, posted: ErpPostResult,
): AccountingFinanceExceptionToRaise {
  const doc = batch.JournalEntryBatchNumber ?? batch.ID;
  const ref = posted.externalJournalEntryBatchRef ?? doc;
  const summary = `Batch ${doc} posted to ${integrationName} but could not be read back: ${posted.readbackError ?? 'no reason given.'} ` +
    `It is recorded under ${ref}, which may not be the ERP's own number for it. Check the posting in the ERP. ` +
    'Until this is cleared, a Failed batch in this company whose ERP lookup finds nothing needs the operator\'s confirmation before it is sent again or cancelled.';
  return {
    TypeCode: ERP_POSTING_NOT_READ_BACK,
    SourceEntityName: BATCH_ENTITY,
    SourceRecordID: batch.ID,
    CompanyID: batch.CompanyID,
    Amount: batch.TotalDebits ?? null,
    // Its month is the close it blocks. An unreadable posting date falls back to today's.
    ExceptionDate: ToCalendarDay(entryDateOf(batch)) ?? new Date().toISOString().slice(0, 10),
    Summary: summary.length > FINANCE_EXCEPTION_SUMMARY_MAX ? `${summary.slice(0, FINANCE_EXCEPTION_SUMMARY_MAX - 1)}…` : summary,
    DedupeKey: batch.ID.toLowerCase(),
  };
}

/** The journal date the ERP receives. */
function entryDateOf(batch: mjBizAppsAccountingJournalEntryBatchEntity): Date {
  return batch.PostingDate ? new Date(batch.PostingDate) : new Date();
}

/**
 * The summary lines in the terms the ERP receives them: external account numbers and dimension codes,
 * and each description stamped with the batch token.
 */
async function erpLinesFor(
  batch: mjBizAppsAccountingJournalEntryBatchEntity,
  summaryLines: mjBizAppsAccountingJournalEntryLineEntity[],
  target: JournalEntryBatchTargetSystem,
  requireExternalAccountID: boolean,
  user: UserInfo,
  provider: IMetadataProvider,
): Promise<CreateERPJournalInput['Lines']> {
  // One batched resolution for the whole summary — the tags live in a separate entity, and
  // re-querying per line would issue two RunViews per line for data that does not vary.
  const dimensionsByLine = await resolveExternalDimensions(summaryLines.map((l) => l.ID), user, provider);
  const lines: CreateERPJournalInput['Lines'] = [];
  for (const line of summaryLines) {
    const account = await resolveERPAccount(line.GLAccountID, target, user, provider, requireExternalAccountID);
    lines.push({
      ...account,
      debit: line.DebitAmount ?? undefined,
      credit: line.CreditAmount ?? undefined,
      description: withBatchToken(line.Description, batch.ID),
      dimensions: dimensionsByLine.get(line.ID),
    });
  }
  return lines;
}

/**
 * The batch's ID, stamped on every line it sends (#206). The batch number restarts at BATCH-000001 in
 * every database, so another environment's journal can sit under the same number in the same ERP
 * company; the ID is a GUID no other database issues. Business Central carries a journal line's
 * description onto its G/L entries, and has no other free-text field the connector writes; QuickBooks
 * Online keeps each journal line's description as sent.
 */
function batchToken(batchId: string): string {
  return `JEB ${batchId.toLowerCase()}`;
}

/**
 * What finds the batch's posting if the ERP gave it a document number of its own (#205): its token,
 * on the account of its first line. Undefined when there is no line to search on.
 */
function renumberedSearchFor(batch: mjBizAppsAccountingJournalEntryBatchEntity, lines: CreateERPJournalInput['Lines']): RenumberedJournalSearch | undefined {
  const accountNumber = lines[0]?.accountNumber;
  return accountNumber ? { Token: batchToken(batch.ID), AccountNumber: accountNumber } : undefined;
}

const BATCH_TOKEN_PATTERN = /\bJEB ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/i;

function withBatchToken(description: string | null, batchId: string): string {
  return description ? `${description} [${batchToken(batchId)}]` : `[${batchToken(batchId)}]`;
}

interface PostedBatchTokens {
  /** Lines carrying this batch's token. */
  own: number;
  /** Lines carrying no token: posted before batches were tagged, or by the ERP itself. */
  untagged: number;
  /** The other batch IDs whose tokens the lines carry. */
  others: string[];
}

function postedBatchTokens(posted: ERPPostedJournalLine[], batchId: string): PostedBatchTokens {
  const own = batchId.toLowerCase();
  const tally: PostedBatchTokens = { own: 0, untagged: 0, others: [] };
  for (const line of posted) {
    const token = BATCH_TOKEN_PATTERN.exec(line.description)?.[1]?.toLowerCase();
    if (!token) tally.untagged++;
    else if (token === own) tally.own++;
    else if (!tally.others.includes(token)) tally.others.push(token);
  }
  return tally;
}

/**
 * Why a posting that is not another batch's still cannot count as this one, or `lineDetail` when
 * only the lines decide. A posting with no token at all may be this batch sent before batches were
 * tagged, so it is a mismatch the operator settles, never a match.
 */
function tokenMismatch(tokens: PostedBatchTokens, lineCount: number, batchId: string, lineDetail: string | null): string | null {
  const lines = lineDetail ?? 'its lines otherwise match this batch.';
  if (tokens.own === 0) {
    return `none of its ${lineCount} line(s) carries this batch's token (${batchToken(batchId)}): it was posted before batches were tagged, or from somewhere that does not tag them; ${lines}`;
  }
  if (tokens.others.length > 0) return `it also holds lines of batch ${tokens.others.join(', ')}; ${lines}`;
  if (tokens.untagged > 0) return `${tokens.untagged} of its ${lineCount} line(s) carry no batch token; ${lines}`;
  return lineDetail;
}

/**
 * Why the posted lines are not the batch's lines, or null when they are: the same posting date on
 * every line, and the same lines by account, debit and credit, each as many times as the batch has it.
 */
function postedJournalMismatch(expected: CreateERPJournalInput['Lines'], postingDate: string, posted: ERPPostedJournalLine[]): string | null {
  const otherDates = [...new Set(posted.map((l) => l.postingDate).filter((d) => d !== postingDate))];
  if (otherDates.length > 0) {
    return `it posted on ${otherDates.join(', ')}; the batch's posting date is ${postingDate}.`;
  }
  const want = lineCounts(expected.map((l) => lineKey(l.accountNumber, l.debit ?? 0, l.credit ?? 0)));
  const have = lineCounts(posted.map((l) => lineKey(l.accountNumber, l.debit, l.credit)));
  const differing = [...new Set([...want.keys(), ...have.keys()])].filter((k) => want.get(k) !== have.get(k));
  if (differing.length === 0) return null;
  const shown = differing.slice(0, 5).map((k) => `${k} (batch ${want.get(k) ?? 0}, ERP ${have.get(k) ?? 0})`);
  return `${posted.length} ERP line(s) against ${expected.length} in the batch; lines that differ, as account debit/credit: ` +
    `${shown.join('; ')}${differing.length > shown.length ? `; and ${differing.length - shown.length} more` : ''}.`;
}

/** Account and amounts, rounded to the cent so float noise from either side cannot split a match. */
function lineKey(accountNumber: string, debit: number, credit: number): string {
  return `${accountNumber} ${debit.toFixed(2)}/${credit.toFixed(2)}`;
}

function lineCounts(keys: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
  return counts;
}

export function LoadAccountingERPEngine(): void {}
