/**
 * Unified Inbox server notifications for BizApps Accounting (Wave 4A).
 *
 * Routes Accounting notifications through `@memberjunction/notifications` (`NotificationEngine`)
 * so user notification preferences, multi-channel delivery (in-app, email), and Unified Inbox
 * metadata (`priority`, `needsAction`, `sourceApplicationId`, `resourceEntityName`,
 * `resourceRecordId`, `resourceConfiguration`) all apply.
 *
 * CRITICAL DEDUP: Journal Entry Batch approvals are strictly delegated to `bizapps-tasks`
 * (`Task Approval Requested` + `TaskApprovalNotificationCard` + `JournalEntryBatchApprovalDetailPlugin`).
 * This module only emits Accounting-owned operational/exception notifications:
 *   - `Accounting: Finance Exception Raised` (excluding `SourceCreatedByUserID` per SoD policy!)
 *   - `Accounting: ERP Sync / Dispatch Failed`
 *
 * Also handles auto-stamping `ActionCompletedAt` on open `MJ: User Notifications` rows when
 * `Accounting.ClearFinanceException` settles an exception so items immediately leave Unified
 * Inbox's `Needs you` section for all reviewers.
 *
 * Best-effort and never thrown: notifications always run post-commit / after primary work, so a
 * failed send or schema mismatch is logged and never breaks or rolls back the caller.
 */
import {
  AuthorizationEvaluator,
  LogError,
  Metadata,
  RunView,
  type IMetadataProvider,
  type UserInfo,
} from '@memberjunction/core';
import type { MJUserNotificationEntity } from '@memberjunction/core-entities';
import { UserCache } from '@memberjunction/generic-database-provider';
import { EscapeSQLString, IsValidUUID, UUIDsEqual } from '@memberjunction/global';
import { NotificationEngine, type SendNotificationParams } from '@memberjunction/notifications';
import { JOURNAL_ENTRY_BATCH_OPERATE_AUTH, type RunERPSyncCompanyResult } from '@mj-biz-apps/accounting-engine-base';
import {
  FINANCE_EXCEPTIONS_CLEAR_AUTH,
  HoldsAnyFinanceExceptionClearRight,
  HoldsFinanceExceptionClearRule,
  ResolveFinanceExceptionClearRule,
  type FinanceExceptionClearContext,
  type FinanceExceptionClearSubject,
} from './FinanceExceptionClearPolicy.js';
import { FINANCE_EXCEPTION_ENTITY } from './FinanceExceptionEntityServer.js';

/** Seeded `MJ: Applications` ID for BizApps Accounting (`metadata/applications/.bizapps-accounting-application.json`). */
export const ACCOUNTING_APPLICATION_ID = '08BC1CF8-7BBE-4798-A933-091BD87547BC';

/** `MJ: User Notification Types` record shipped in `metadata/notification-types/`. */
export const ACCOUNTING_FINANCE_EXCEPTION_RAISED_TYPE = 'Accounting: Finance Exception Raised';

/** `MJ: User Notification Types` record shipped in `metadata/notification-types/`. */
export const ACCOUNTING_ERP_SYNC_DISPATCH_FAILED_TYPE = 'Accounting: ERP Sync / Dispatch Failed';

/** Semantic priority levels aligned with Edge 10 `UserNotification.Priority`. */
export type AccountingNotificationPriority = 'Low' | 'Normal' | 'High';

/** Forward-compatible entity projection for Edge 10's `MJUserNotificationEntity.ActionCompletedAt` accessor. */
type ActionCompletableNotification = MJUserNotificationEntity & {
  ActionCompletedAt?: Date | null;
};

/**
 * Forward-compatible params surface carrying Edge 10 Unified Inbox fields cleanly
 * on both `6.3.0-edge.4` and `6.3.0-edge.10+`.
 */
export interface ExtendedSendNotificationParams extends SendNotificationParams {
  priority?: AccountingNotificationPriority;
  needsAction?: boolean;
  sourceApplicationId?: string;
  resourceEntityName?: string;
}

export interface AccountingNotificationPayload {
  /** Name of the `MJ: User Notification Types` record. */
  typeName: string;
  /** Short notification title (truncated to 255 chars for in-app storage). */
  title: string;
  /** Notification body text. */
  message: string;
  /** Semantic priority level (`Low` | `Normal` | `High`). */
  priority?: AccountingNotificationPriority;
  /** Whether the notification requires explicit user action in Unified Inbox. */
  needsAction?: boolean;
  /** Originating `MJ: Applications` ID (defaults to `ACCOUNTING_APPLICATION_ID`). */
  sourceApplicationId?: string;
  /** Source entity name for deep linking (e.g. `'MJ_BizApps_Accounting: Finance Exceptions'`). */
  resourceEntityName?: string;
  /** Optional resource type ID for deep linking. */
  resourceTypeId?: string;
  /** Source record ID for deep linking & `ActionCompletedAt` sync. */
  resourceRecordId?: string;
  /** Structured navigation/context payload (serialized to JSON by `NotificationEngine`). */
  resourceConfiguration?: Record<string, unknown>;
  /** Optional template data for email/SMS templates. */
  templateData?: Record<string, unknown>;
}

/** Input describing one newly created Open FinanceException for notification delivery. */
export interface FinanceExceptionRaisedNotificationInput {
  financeExceptionId: string;
  typeCode: string;
  sourceEntityName: string;
  sourceRecordId: string;
  companyId: string;
  amount: number | null;
  exceptionDate: string;
  summary: string;
  sourceCreatedByUserId: string | null;
  creatorUnresolved: boolean;
}

/** Minimal shape of a failed or problematic batch dispatch outcome. */
export interface FailedBatchDispatchSummary {
  batchId: string;
  batchNumber: string;
  companyId: string;
  company: string | null;
  status: string;
  error: string | null;
  batchedByUserId?: string | null;
  approvedByUserId?: string | null;
}

const ACCOUNTING_ADMIN_ROLE_NAMES = new Set([
  'finance',
  'finance admin',
  'finance administrator',
  'accounting admin',
  'accounting administrator',
  'administrator',
]);

/**
 * Sends an Accounting notification to each unique recipient via `NotificationEngine`.
 * Returns the number of deliveries accepted by the engine. Never throws.
 */
export async function SendAccountingNotifications(
  recipientUserIds: readonly string[],
  payload: AccountingNotificationPayload,
  contextUser: UserInfo,
): Promise<number> {
  const uniqueRecipients = deduplicateUserIds(recipientUserIds);
  if (uniqueRecipients.length === 0) {
    return 0;
  }

  try {
    await NotificationEngine.Instance.Config(false, contextUser);
  } catch (err) {
    LogError(
      `[BizAppsAccounting] Could not configure NotificationEngine; no "${payload.typeName}" notifications sent: ${errorMessage(err)}`,
    );
    return 0;
  }

  const truncatedTitle = payload.title.substring(0, 255);
  let sentCount = 0;

  for (const userId of uniqueRecipients) {
    try {
      const params: ExtendedSendNotificationParams = {
        userId,
        typeNameOrId: payload.typeName,
        title: truncatedTitle,
        message: payload.message,
        priority: payload.priority,
        needsAction: payload.needsAction,
        sourceApplicationId: payload.sourceApplicationId ?? ACCOUNTING_APPLICATION_ID,
        ...(payload.resourceEntityName !== undefined ? { resourceEntityName: payload.resourceEntityName } : {}),
        ...(payload.resourceTypeId !== undefined ? { resourceTypeId: payload.resourceTypeId } : {}),
        ...(payload.resourceRecordId !== undefined ? { resourceRecordId: payload.resourceRecordId } : {}),
        ...(payload.resourceConfiguration !== undefined ? { resourceConfiguration: payload.resourceConfiguration } : {}),
        ...(payload.templateData !== undefined ? { templateData: payload.templateData } : {}),
      };
      const result = await NotificationEngine.Instance.SendNotification(params, contextUser);
      if (result?.success) {
        sentCount++;
      } else {
        const reason = (result?.errors ?? []).join('; ') || 'unknown error';
        LogError(
          `[BizAppsAccounting] "${payload.typeName}" notification for user ${userId} was not sent: ${reason}`,
        );
      }
    } catch (err) {
      LogError(
        `[BizAppsAccounting] "${payload.typeName}" notification for user ${userId} failed: ${errorMessage(err)}`,
      );
    }
  }

  return sentCount;
}

/**
 * Resolves active, non-system users authorized to review/clear a given FinanceException
 * according to `FinanceExceptionClearPolicy`, STRICTLY excluding `SourceCreatedByUserID`
 * (separation of duties).
 */
export function ResolveFinanceExceptionReviewerUserIDs(
  subject: FinanceExceptionClearSubject,
  clearContext: FinanceExceptionClearContext,
  candidateUsers?: readonly UserInfo[],
): string[] {
  const users = candidateUsers ?? UserCache.Instance?.Users ?? [];
  if (users.length === 0) {
    return [];
  }

  const systemUserId = clearContext.SystemUserID ?? UserCache.Instance?.GetSystemUser()?.ID ?? null;
  const activeCandidates = users.filter((user) => {
    if (!user?.ID) return false;
    if (user.IsActive === false) return false;
    if (systemUserId && UUIDsEqual(user.ID, systemUserId)) return false;
    // STRICT SoD exclusion: the source record's creator can NEVER clear or be notified to clear their own exception.
    if (subject.SourceCreatedByUserID && UUIDsEqual(user.ID, subject.SourceCreatedByUserID)) return false;
    return true;
  });

  if (activeCandidates.length === 0) {
    return [];
  }

  const hasClearAuthCatalog = clearContext.Authorizations.length > 0;
  if (hasClearAuthCatalog) {
    const resolution = ResolveFinanceExceptionClearRule(subject, clearContext);
    const eligible =
      'Rule' in resolution
        ? activeCandidates.filter((u) => HoldsFinanceExceptionClearRule(clearContext, resolution.Rule, u))
        : // Unattributed refusal (CreatorUnresolved with no ClearUnattributed grant): alert any Finance clear-right holder so a login can be linked.
          activeCandidates.filter((u) => HoldsAnyFinanceExceptionClearRight(clearContext, u));
    return deduplicateUserIds(eligible.map((u) => u.ID));
  }

  // Fallback when authorization catalog is not populated: users holding the Finance role.
  return deduplicateUserIds(
    activeCandidates.filter((u) => userHasRole(u, clearContext.Roles, ACCOUNTING_ADMIN_ROLE_NAMES)).map((u) => u.ID),
  );
}

/**
 * Resolves active, non-system Finance / Accounting administrators & operators from `UserCache`
 * (holders of `JournalEntryBatches.Operate`, `FinanceExceptions.Clear`, or Finance/Accounting/Admin roles),
 * optionally merged with additional user IDs (e.g. batch creator/owner).
 */
export function ResolveAccountingAdminUserIDs(
  provider: IMetadataProvider,
  extraUserIds: readonly (string | null | undefined)[] = [],
  candidateUsers?: readonly UserInfo[],
): string[] {
  const users = candidateUsers ?? UserCache.Instance?.Users ?? [];
  const systemUserId = UserCache.Instance?.GetSystemUser()?.ID ?? null;
  const auths = provider?.Authorizations ?? [];
  const roles = provider?.Roles ?? [];
  const evaluator = new AuthorizationEvaluator();
  const operateAuth = auths.find((a) => a.Name === JOURNAL_ENTRY_BATCH_OPERATE_AUTH);
  const clearAuth = auths.find((a) => a.Name === FINANCE_EXCEPTIONS_CLEAR_AUTH);

  const recipients: string[] = [];

  for (const user of users) {
    if (!user?.ID || user.IsActive === false) continue;
    if (systemUserId && UUIDsEqual(user.ID, systemUserId)) continue;

    const hasOperate = operateAuth ? evaluator.UserCanExecuteWithAncestors(operateAuth, user, [...auths]) : false;
    const hasClear = clearAuth ? evaluator.UserCanExecuteWithAncestors(clearAuth, user, [...auths]) : false;
    const hasAdminRole = userHasRole(user, roles, ACCOUNTING_ADMIN_ROLE_NAMES);

    if (hasOperate || hasClear || hasAdminRole) {
      recipients.push(user.ID);
    }
  }

  for (const rawId of extraUserIds) {
    if (!rawId || !rawId.trim()) continue;
    const trimmed = rawId.trim();
    if (systemUserId && UUIDsEqual(trimmed, systemUserId)) continue;
    // If cached, respect inactive status; if not cached, still include so owner isn't dropped.
    const cached = users.find((u) => UUIDsEqual(u.ID, trimmed));
    if (cached && cached.IsActive === false) continue;
    recipients.push(trimmed);
  }

  return deduplicateUserIds(recipients);
}

/**
 * Notifies authorized non-creator Finance reviewers when a new Open `FinanceException` is raised.
 * Best-effort: never throws.
 */
export async function NotifyFinanceExceptionRaised(
  input: FinanceExceptionRaisedNotificationInput,
  clearContext: FinanceExceptionClearContext,
  contextUser: UserInfo,
): Promise<number> {
  try {
    const recipients = ResolveFinanceExceptionReviewerUserIDs(
      {
        TypeCode: input.typeCode,
        SourceCreatedByUserID: input.sourceCreatedByUserId,
        CreatorUnresolved: input.creatorUnresolved,
        Summary: input.summary,
      },
      clearContext,
    );
    if (recipients.length === 0) {
      return 0;
    }

    const amountPart = input.amount != null ? ` (${formatMoney(input.amount)})` : '';
    const title = `Finance exception raised: ${input.typeCode}${amountPart}`;
    const message = input.summary;

    return await SendAccountingNotifications(
      recipients,
      {
        typeName: ACCOUNTING_FINANCE_EXCEPTION_RAISED_TYPE,
        title,
        message,
        priority: 'High',
        needsAction: true,
        sourceApplicationId: ACCOUNTING_APPLICATION_ID,
        resourceEntityName: FINANCE_EXCEPTION_ENTITY,
        resourceRecordId: input.financeExceptionId,
        resourceConfiguration: {
          type: 'finance-exception',
          financeExceptionId: input.financeExceptionId,
          typeCode: input.typeCode,
          companyId: input.companyId,
          sourceEntityName: input.sourceEntityName,
          sourceRecordId: input.sourceRecordId,
          exceptionDate: input.exceptionDate,
          amount: input.amount,
          creatorUnresolved: input.creatorUnresolved,
        },
        templateData: {
          TypeCode: input.typeCode,
          Summary: input.summary,
          ExceptionDate: input.exceptionDate,
          Amount: input.amount != null ? formatMoney(input.amount) : null,
          SourceEntityName: input.sourceEntityName,
          SourceRecordID: input.sourceRecordId,
        },
      },
      contextUser,
    );
  } catch (err) {
    LogError(
      `[BizAppsAccounting] Failed to send "${ACCOUNTING_FINANCE_EXCEPTION_RAISED_TYPE}" notification for exception ${input.financeExceptionId}: ${errorMessage(err)}`,
    );
    return 0;
  }
}

/**
 * Stamps `ActionCompletedAt = now` on all open `MJ: User Notifications` rows referencing
 * `recordID` (`ResourceRecordID = '<recordID>' AND ActionCompletedAt IS NULL`) so cleared
 * finance exceptions immediately leave Unified Inbox's `Needs you` section for all reviewers.
 *
 * Safely guards on `EntityInfo.Fields` containing `ActionCompletedAt` so it is a clean no-op
 * on pre-Edge-10 schemas and lights up automatically on Edge 10+. Never throws.
 */
export async function StampAccountingActionNotificationsCompleted(
  recordID: string,
  contextUser: UserInfo,
  provider?: IMetadataProvider,
): Promise<number> {
  if (!recordID || !IsValidUUID(recordID)) {
    return 0;
  }
  try {
    const mdProvider = provider ?? Metadata.Provider;
    const notifEntity =
      typeof mdProvider?.EntityByName === 'function'
        ? mdProvider.EntityByName('MJ: User Notifications')
        : mdProvider?.Entities?.find((e) => e.Name === 'MJ: User Notifications');
    const hasActionCompletedField = Boolean(
      notifEntity?.Fields?.some((f) => f.Name.toLowerCase() === 'actioncompletedat'),
    );
    if (!hasActionCompletedField) {
      return 0;
    }

    const rv = provider ? RunView.FromMetadataProvider(provider) : new RunView();
    const res = await rv.RunView<MJUserNotificationEntity>(
      {
        EntityName: 'MJ: User Notifications',
        ExtraFilter: `ResourceRecordID='${EscapeSQLString(recordID)}' AND ActionCompletedAt IS NULL`,
        ResultType: 'entity_object',
      },
      contextUser,
    );
    if (!res?.Success) {
      LogError(
        `[BizAppsAccounting] Failed to load open notifications for record ${recordID}: ${res?.ErrorMessage ?? 'unknown error'}`,
      );
      return 0;
    }

    const now = new Date();
    let stamped = 0;
    for (const row of res.Results ?? []) {
      const target = row as ActionCompletableNotification;
      target.ActionCompletedAt = now;
      const saved = await row.Save();
      if (saved) {
        stamped++;
      } else {
        LogError(
          `[BizAppsAccounting] Failed to stamp ActionCompletedAt on notification ${row.ID}: ${row.LatestResult?.CompleteMessage ?? 'unknown error'}`,
        );
      }
    }
    return stamped;
  } catch (err) {
    LogError(`[BizAppsAccounting] Failed to stamp ActionCompletedAt for record ${recordID}: ${errorMessage(err)}`);
    return 0;
  }
}

/**
 * Notifies Finance/Accounting administrators when ERP master-data sync (`SyncMasterData` / `RunERPSyncAction`)
 * fails for one or more connections. Best-effort: never throws.
 */
export async function NotifyERPSyncFailed(
  results: readonly RunERPSyncCompanyResult[],
  contextUser: UserInfo,
  provider: IMetadataProvider,
): Promise<number> {
  try {
    const failed = results.filter((r) => !r.Success);
    if (failed.length === 0) {
      return 0;
    }

    const recipients = ResolveAccountingAdminUserIDs(provider);
    if (recipients.length === 0) {
      return 0;
    }

    const first = failed[0];
    const title =
      failed.length === 1
        ? `ERP sync failed (${first.ProviderName || 'ERP'})`
        : `ERP sync failed for ${failed.length} connections`;
    const details = failed
      .map((r) => `${r.ProviderName || 'ERP'} (${r.CompanyID}): ${r.Message || 'unknown error'}`)
      .join('; ');

    return await SendAccountingNotifications(
      recipients,
      {
        typeName: ACCOUNTING_ERP_SYNC_DISPATCH_FAILED_TYPE,
        title,
        message: details,
        priority: 'High',
        needsAction: true,
        sourceApplicationId: ACCOUNTING_APPLICATION_ID,
        resourceEntityName: 'MJ: Company Integrations',
        ...(failed.length === 1 && first.CompanyIntegrationID ? { resourceRecordId: first.CompanyIntegrationID } : {}),
        resourceConfiguration: {
          type: 'erp-sync-failed',
          failedCount: failed.length,
          totalCount: results.length,
          failures: failed.map((r) => ({
            companyId: r.CompanyID,
            companyIntegrationId: r.CompanyIntegrationID,
            providerName: r.ProviderName,
            objects: r.Objects,
            message: r.Message,
          })),
        },
        templateData: {
          Operation: 'ERP Sync',
          FailedCount: failed.length,
          Summary: details,
        },
      },
      contextUser,
    );
  } catch (err) {
    LogError(
      `[BizAppsAccounting] Failed to send "${ACCOUNTING_ERP_SYNC_DISPATCH_FAILED_TYPE}" notification for ERP sync: ${errorMessage(err)}`,
    );
    return 0;
  }
}

/**
 * Notifies Finance/Accounting administrators and batch creators/owners when one or more approved
 * journal entry batches fail or cannot be dispatched to the ERP. Best-effort: never throws.
 */
export async function NotifyBatchDispatchFailed(
  problems: readonly FailedBatchDispatchSummary[],
  contextUser: UserInfo,
  provider: IMetadataProvider,
): Promise<number> {
  try {
    if (problems.length === 0) {
      return 0;
    }

    const ownerIds: (string | null | undefined)[] = [];
    for (const item of problems) {
      if (item.batchedByUserId) ownerIds.push(item.batchedByUserId);
      if (item.approvedByUserId) ownerIds.push(item.approvedByUserId);
    }

    const recipients = ResolveAccountingAdminUserIDs(provider, ownerIds);
    if (recipients.length === 0) {
      return 0;
    }

    const first = problems[0];
    const title =
      problems.length === 1
        ? `JE batch dispatch failed: ${first.batchNumber}`
        : `JE batch dispatch failed for ${problems.length} batches`;
    const details = problems
      .map((p) => `${p.batchNumber}${p.company ? ` (${p.company})` : ''} [${p.status}]: ${p.error ?? 'dispatch did not post'}`)
      .join('; ');

    return await SendAccountingNotifications(
      recipients,
      {
        typeName: ACCOUNTING_ERP_SYNC_DISPATCH_FAILED_TYPE,
        title,
        message: details,
        priority: 'High',
        needsAction: true,
        sourceApplicationId: ACCOUNTING_APPLICATION_ID,
        resourceEntityName: 'MJ_BizApps_Accounting: Journal Entry Batches',
        ...(problems.length === 1 && first.batchId ? { resourceRecordId: first.batchId } : {}),
        resourceConfiguration: {
          type: 'batch-dispatch-failed',
          failedCount: problems.length,
          batches: problems.map((p) => ({
            batchId: p.batchId,
            batchNumber: p.batchNumber,
            companyId: p.companyId,
            company: p.company,
            status: p.status,
            error: p.error,
          })),
        },
        templateData: {
          Operation: 'Journal Entry Batch Dispatch',
          FailedCount: problems.length,
          Summary: details,
        },
      },
      contextUser,
    );
  } catch (err) {
    LogError(
      `[BizAppsAccounting] Failed to send "${ACCOUNTING_ERP_SYNC_DISPATCH_FAILED_TYPE}" notification for batch dispatch: ${errorMessage(err)}`,
    );
    return 0;
  }
}

function deduplicateUserIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

function userHasRole(
  user: UserInfo,
  roles: ReadonlyArray<{ ID: string; Name: string }> | undefined,
  allowedLowerNames: ReadonlySet<string>,
): boolean {
  const userRoles = user.UserRoles ?? [];
  for (const ur of userRoles) {
    const directName = typeof ur.Role === 'string' ? ur.Role.trim().toLowerCase() : '';
    if (directName && allowedLowerNames.has(directName)) {
      return true;
    }
    if (ur.RoleID && roles) {
      const matched = roles.find((r) => UUIDsEqual(r.ID, ur.RoleID));
      const resolvedName = matched?.Name?.trim().toLowerCase();
      if (resolvedName && allowedLowerNames.has(resolvedName)) {
        return true;
      }
    }
  }
  return false;
}

function formatMoney(amount: number): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
