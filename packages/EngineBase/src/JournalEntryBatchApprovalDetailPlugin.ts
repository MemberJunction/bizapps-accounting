/**
 * Framework-agnostic L0 `BaseTaskApprovalDetailPlugin` implementation for
 * `MJ_BizApps_Accounting: Journal Entry Batches`.
 *
 * Enriches `TaskApprovalNotificationCard` in the Unified Inbox with JE Batch
 * summary data (batch number, target ERP system, posting date / period, debit &
 * credit totals, entry/line count, balanced check, and direct deep-link) without
 * creating a duplicate approval notification type — JE Batch approvals remain
 * delegated strictly to `bizapps-tasks` (`Task Approval Requested`).
 *
 * Uses a `StampClassName` anchor (`'BaseTaskApprovalDetailPlugin'`) so this
 * browser-safe package has zero build-time dependency on `@mj-biz-apps/tasks-core`,
 * while remaining discoverable through `MJGlobal.Instance.ClassFactory`.
 */
import { RunView, type IMetadataProvider, type UserInfo } from '@memberjunction/core';
import { EscapeSQLString, IsValidUUID, RegisterClass, StampClassName } from '@memberjunction/global';

/** Canonical entity name for Journal Entry Batches and primary plugin registration key. */
export const JOURNAL_ENTRY_BATCH_ENTITY_NAME = 'MJ_BizApps_Accounting: Journal Entry Batches';

/** TaskType code seeded in `metadata/task-types/.accounting-task-types.json`. */
export const JOURNAL_ENTRY_BATCH_APPROVAL_TASK_TYPE_CODE = 'ACCOUNTING_JE_BATCH_APPROVAL';

/** TaskType display name seeded in `metadata/task-types/.accounting-task-types.json`. */
export const JOURNAL_ENTRY_BATCH_APPROVAL_TASK_TYPE_NAME = 'Journal Entry Batch Approval';

/** Canonical unminified base class name matched by `@mj-biz-apps/tasks-core`'s registry. */
export const TASK_APPROVAL_DETAIL_PLUGIN_BASE_CLASS = 'BaseTaskApprovalDetailPlugin';

/** Tone values aligned with `@memberjunction/notifications-core` / `@mj-biz-apps/tasks-core`. */
export type JournalEntryBatchApprovalBadgeTone = 'neutral' | 'info' | 'warning' | 'danger' | 'success';

/** Declarative navigation intent aligned with `TaskApprovalNavigationIntent`. */
export interface JournalEntryBatchApprovalNavigationIntent {
  Kind: 'record' | 'conversation' | 'dashboard' | 'view' | 'query' | 'app' | 'tour' | 'external' | 'inbox';
  EntityName?: string;
  RecordID?: string;
  AppName?: string;
  NavItemName?: string;
  Url?: string;
  QueryParams?: Record<string, string>;
}

/** A polymorphic TaskLink reference passed on the approval context. */
export interface JournalEntryBatchApprovalLinkRef {
  EntityID?: string | null;
  EntityName: string;
  RecordID: string;
  Label?: string | null;
}

/** Structural match for `@mj-biz-apps/tasks-core`'s `TaskApprovalDetailContext`. */
export interface JournalEntryBatchApprovalDetailContext {
  NotificationID: string;
  TaskID: string | null;
  TaskName: string | null;
  TaskTypeID: string | null;
  TaskTypeCode: string | null;
  TaskTypeName: string | null;
  LinkedEntityID: string | null;
  LinkedEntityName: string | null;
  LinkedRecordID: string | null;
  LinkedRecordLabel: string | null;
  Links: readonly JournalEntryBatchApprovalLinkRef[];
  Priority: string | null;
  DueAt: string | null;
  RequestedByName: string | null;
  ViaRoleName: string | null;
  SourceAppName: string | null;
  NotificationTitle: string | null;
  NotificationMessage: string | null;
  DomainPayload: Readonly<Record<string, unknown>>;
}

/** Compact KPI / metric pill returned in `TaskApprovalDetailSummary.Metrics`. */
export interface JournalEntryBatchApprovalSummaryMetric {
  Label: string;
  Value: string;
  Tone?: JournalEntryBatchApprovalBadgeTone;
  IconClass?: string;
}

/** Badge rendered alongside status & priority pills in `TaskApprovalNotificationCard`. */
export interface JournalEntryBatchApprovalSummaryBadge {
  Label: string;
  Tone: JournalEntryBatchApprovalBadgeTone;
  IconClass?: string;
}

/** Key/value detail row rendered inside the approval card body. */
export interface JournalEntryBatchApprovalMetadataRow {
  Label: string;
  Value: string;
}

/** Structural match for `@mj-biz-apps/tasks-core`'s `TaskApprovalDetailSummary`. */
export interface JournalEntryBatchApprovalDetailSummary {
  CategoryLabel?: string | null;
  Subtitle?: string | null;
  Description?: string | null;
  IconClass?: string | null;
  Badges?: JournalEntryBatchApprovalSummaryBadge[];
  Metrics?: JournalEntryBatchApprovalSummaryMetric[];
  MetadataRows?: JournalEntryBatchApprovalMetadataRow[];
  PrimaryActionLabel?: string | null;
  PrimaryNavigateIntent?: JournalEntryBatchApprovalNavigationIntent | null;
  ApproveActionLabel?: string | null;
  RejectActionLabel?: string | null;
}

interface JournalEntryBatchLiveRow {
  ID: string;
  JournalEntryBatchNumber?: string | null;
  Company?: string | null;
  TargetSystem?: string | null;
  PostingDate?: string | Date | null;
  Status?: string | null;
  TotalEntries?: number | null;
  TotalDebits?: number | null;
  TotalCredits?: number | null;
}

/**
 * ClassFactory anchor stamped with `'BaseTaskApprovalDetailPlugin'` so
 * `MJGlobal.Instance.ClassFactory.GetRegistration(BaseTaskApprovalDetailPlugin, ...)`
 * resolves `JournalEntryBatchApprovalDetailPlugin` without a build-time dependency on
 * `@mj-biz-apps/tasks-core`.
 */
class BaseTaskApprovalDetailPluginAnchor {}
StampClassName(BaseTaskApprovalDetailPluginAnchor, TASK_APPROVAL_DETAIL_PLUGIN_BASE_CLASS);

@RegisterClass(BaseTaskApprovalDetailPluginAnchor, JOURNAL_ENTRY_BATCH_ENTITY_NAME)
export class JournalEntryBatchApprovalDetailPlugin extends BaseTaskApprovalDetailPluginAnchor {
  public readonly PluginKey = JOURNAL_ENTRY_BATCH_ENTITY_NAME;
  public readonly AlternateKeys: readonly string[] = [
    JOURNAL_ENTRY_BATCH_APPROVAL_TASK_TYPE_CODE,
    JOURNAL_ENTRY_BATCH_APPROVAL_TASK_TYPE_NAME,
  ];

  public CanHandle(context: JournalEntryBatchApprovalDetailContext): boolean {
    const candidates = [this.PluginKey, ...this.AlternateKeys].map((k) => k.trim().toLowerCase());
    const linked = context.LinkedEntityName?.trim().toLowerCase();
    if (linked && candidates.includes(linked)) {
      return true;
    }
    const typeCode = context.TaskTypeCode?.trim().toLowerCase();
    if (typeCode && candidates.includes(typeCode)) {
      return true;
    }
    const typeName = context.TaskTypeName?.trim().toLowerCase();
    if (typeName && candidates.includes(typeName)) {
      return true;
    }
    return (context.Links ?? []).some((link) => {
      const name = link.EntityName?.trim().toLowerCase();
      return Boolean(name && candidates.includes(name));
    });
  }

  public BuildSummary(context: JournalEntryBatchApprovalDetailContext): JournalEntryBatchApprovalDetailSummary {
    const payload = context.DomainPayload ?? {};
    const batchRecordId = resolveBatchRecordId(context);

    const batchNumber =
      readString(payload, 'batchNumber', 'BatchNumber', 'journalEntryBatchNumber', 'JournalEntryBatchNumber') ??
      extractBatchLabel(context.LinkedRecordLabel) ??
      extractBatchLabel(context.TaskName);
    const targetSystem = readString(payload, 'targetSystem', 'TargetSystem', 'erpSystem', 'ERPSystem');
    const companyName = readString(payload, 'companyName', 'CompanyName', 'company', 'Company');
    const periodOrPostingDate = formatPostingDate(
      readDateOrString(payload, 'postingDate', 'PostingDate', 'period', 'Period', 'accountingPeriod', 'AccountingPeriod'),
    );
    const status = readString(payload, 'status', 'Status', 'batchStatus', 'BatchStatus');
    const currencyCode = readString(payload, 'currencyCode', 'CurrencyCode', 'currency', 'Currency') ?? 'USD';
    const totalDebits = readNumber(payload, 'totalDebits', 'TotalDebits', 'debits', 'Debits');
    const totalCredits = readNumber(payload, 'totalCredits', 'TotalCredits', 'credits', 'Credits');
    const lineCount = readNumber(
      payload,
      'lineCount',
      'LineCount',
      'totalEntries',
      'TotalEntries',
      'entryCount',
      'EntryCount',
    );
    const countLabel = hasKey(payload, 'lineCount', 'LineCount') ? 'Lines' : 'Entries';

    const badges: JournalEntryBatchApprovalSummaryBadge[] = [];
    if (targetSystem) {
      badges.push({
        Label: formatTargetSystemLabel(targetSystem),
        Tone: 'info',
        IconClass: 'fa-solid fa-building-columns',
      });
    }
    if (status) {
      badges.push({
        Label: status,
        Tone: mapStatusTone(status),
      });
    }
    if (totalDebits !== null && totalCredits !== null) {
      const balanced = Math.abs(totalDebits - totalCredits) < 0.005;
      badges.push({
        Label: balanced ? 'Balanced' : 'Out of Balance',
        Tone: balanced ? 'success' : 'danger',
        IconClass: balanced ? 'fa-solid fa-scale-balanced' : 'fa-solid fa-scale-unbalanced',
      });
    }

    const metrics: JournalEntryBatchApprovalSummaryMetric[] = [];
    if (totalDebits !== null) {
      metrics.push({
        Label: 'Total Debits',
        Value: formatCurrency(totalDebits, currencyCode),
        Tone: 'neutral',
        IconClass: 'fa-solid fa-arrow-up-right-dots',
      });
    }
    if (totalCredits !== null) {
      metrics.push({
        Label: 'Total Credits',
        Value: formatCurrency(totalCredits, currencyCode),
        Tone: 'neutral',
        IconClass: 'fa-solid fa-arrow-down-right',
      });
    }
    if (lineCount !== null) {
      metrics.push({
        Label: countLabel,
        Value: String(lineCount),
        Tone: 'info',
        IconClass: 'fa-solid fa-list-ol',
      });
    }
    if (periodOrPostingDate) {
      metrics.push({
        Label: 'Posting Date',
        Value: periodOrPostingDate,
        Tone: 'neutral',
        IconClass: 'fa-solid fa-calendar-day',
      });
    }

    const metadataRows: JournalEntryBatchApprovalMetadataRow[] = [];
    if (batchNumber) {
      metadataRows.push({ Label: 'Batch', Value: batchNumber });
    }
    if (companyName) {
      metadataRows.push({ Label: 'Company', Value: companyName });
    }
    if (targetSystem) {
      metadataRows.push({ Label: 'Target ERP', Value: formatTargetSystemLabel(targetSystem) });
    }
    if (periodOrPostingDate) {
      metadataRows.push({ Label: 'Posting Date', Value: periodOrPostingDate });
    }
    if (lineCount !== null) {
      metadataRows.push({ Label: countLabel === 'Lines' ? 'Line Count' : 'Entry Count', Value: String(lineCount) });
    }
    if (totalDebits !== null) {
      metadataRows.push({ Label: 'Total Debits', Value: formatCurrency(totalDebits, currencyCode) });
    }
    if (totalCredits !== null) {
      metadataRows.push({ Label: 'Total Credits', Value: formatCurrency(totalCredits, currencyCode) });
    }
    if (context.RequestedByName) {
      metadataRows.push({ Label: 'Requested By', Value: context.RequestedByName });
    }
    if (context.ViaRoleName) {
      metadataRows.push({ Label: 'Assigned Role', Value: context.ViaRoleName });
    }

    const subtitleParts = [batchNumber, targetSystem ? formatTargetSystemLabel(targetSystem) : null].filter(
      (part): part is string => Boolean(part),
    );
    const subtitle = subtitleParts.length > 0 ? subtitleParts.join(' · ') : 'Journal Entry Batch Approval';

    const primaryNavigateIntent: JournalEntryBatchApprovalNavigationIntent | null = batchRecordId
      ? {
          Kind: 'record',
          EntityName: JOURNAL_ENTRY_BATCH_ENTITY_NAME,
          RecordID: batchRecordId,
        }
      : context.TaskID
        ? {
            Kind: 'record',
            EntityName: 'MJ_BizApps_Tasks: Tasks',
            RecordID: context.TaskID,
          }
        : null;

    return {
      CategoryLabel: 'Journal Entry Batch',
      Subtitle: subtitle,
      Description: context.NotificationMessage ?? null,
      IconClass: 'fa-solid fa-book',
      Badges: badges,
      Metrics: metrics,
      MetadataRows: metadataRows,
      PrimaryActionLabel: 'Open JE Batch',
      PrimaryNavigateIntent: primaryNavigateIntent,
      ApproveActionLabel: 'Approve Batch',
      RejectActionLabel: 'Return Batch',
    };
  }

  public async LoadEnrichedSummary(
    context: JournalEntryBatchApprovalDetailContext,
    provider?: IMetadataProvider,
    contextUser?: UserInfo,
  ): Promise<JournalEntryBatchApprovalDetailSummary | null> {
    const batchRecordId = resolveBatchRecordId(context);
    if (!batchRecordId || !IsValidUUID(batchRecordId)) {
      return null;
    }

    try {
      const rv = provider ? RunView.FromMetadataProvider(provider) : new RunView();
      const result = await rv.RunView<JournalEntryBatchLiveRow>(
        {
          EntityName: JOURNAL_ENTRY_BATCH_ENTITY_NAME,
          ExtraFilter: `ID='${EscapeSQLString(batchRecordId)}'`,
          Fields: [
            'ID',
            'JournalEntryBatchNumber',
            'Company',
            'TargetSystem',
            'PostingDate',
            'Status',
            'TotalEntries',
            'TotalDebits',
            'TotalCredits',
          ],
          MaxRows: 1,
          ResultType: 'simple',
        },
        contextUser,
      );

      if (!result?.Success || !result.Results || result.Results.length === 0) {
        return null;
      }

      const row = result.Results[0];
      const mergedPayload: Record<string, unknown> = {
        ...(context.DomainPayload ?? {}),
        ...(row.JournalEntryBatchNumber ? { JournalEntryBatchNumber: row.JournalEntryBatchNumber } : {}),
        ...(row.Company ? { Company: row.Company } : {}),
        ...(row.TargetSystem ? { TargetSystem: row.TargetSystem } : {}),
        ...(row.PostingDate != null ? { PostingDate: row.PostingDate } : {}),
        ...(row.Status ? { Status: row.Status } : {}),
        ...(typeof row.TotalEntries === 'number' ? { TotalEntries: row.TotalEntries } : {}),
        ...(typeof row.TotalDebits === 'number' ? { TotalDebits: row.TotalDebits } : {}),
        ...(typeof row.TotalCredits === 'number' ? { TotalCredits: row.TotalCredits } : {}),
      };

      return this.BuildSummary({
        ...context,
        LinkedEntityName: JOURNAL_ENTRY_BATCH_ENTITY_NAME,
        LinkedRecordID: row.ID || batchRecordId,
        LinkedRecordLabel: row.JournalEntryBatchNumber ?? context.LinkedRecordLabel,
        DomainPayload: mergedPayload,
      });
    } catch {
      // RLS or transient network failures must never break Unified Inbox card rendering.
      return null;
    }
  }
}
StampClassName(JournalEntryBatchApprovalDetailPlugin, 'JournalEntryBatchApprovalDetailPlugin');

/**
 * Tree-shaking anchor — called from `@mj-biz-apps/accounting-ng`'s `LoadBizAppsAccountingClient()`
 * so the `@RegisterClass` decorator runs during Explorer startup.
 */
export function LoadJournalEntryBatchApprovalDetailPlugin(): void {
  // intentionally empty — importing this module runs @RegisterClass
}

function resolveBatchRecordId(context: JournalEntryBatchApprovalDetailContext): string | null {
  const targetEntity = JOURNAL_ENTRY_BATCH_ENTITY_NAME.toLowerCase();
  if (
    context.LinkedRecordID &&
    (!context.LinkedEntityName || context.LinkedEntityName.trim().toLowerCase() === targetEntity)
  ) {
    return context.LinkedRecordID.trim();
  }
  const matchingLink = (context.Links ?? []).find(
    (link) => link.EntityName?.trim().toLowerCase() === targetEntity && Boolean(link.RecordID?.trim()),
  );
  return matchingLink ? matchingLink.RecordID.trim() : null;
}

function readString(payload: Readonly<Record<string, unknown>>, ...keys: string[]): string | null {
  for (const key of keys) {
    const val = payload[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return null;
}

function readDateOrString(payload: Readonly<Record<string, unknown>>, ...keys: string[]): string | Date | null {
  for (const key of keys) {
    const val = payload[key];
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
      return val;
    }
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return null;
}

function readNumber(payload: Readonly<Record<string, unknown>>, ...keys: string[]): number | null {
  for (const key of keys) {
    const val = payload[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val;
    }
    if (typeof val === 'string' && val.trim().length > 0) {
      const parsed = Number(val);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return null;
}

function hasKey(payload: Readonly<Record<string, unknown>>, ...keys: string[]): boolean {
  return keys.some((k) => payload[k] !== undefined && payload[k] !== null);
}

function extractBatchLabel(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/BATCH-\d+/i);
  return match ? match[0].toUpperCase() : trimmed;
}

function formatTargetSystemLabel(raw: string): string {
  switch (raw.trim().toLowerCase()) {
    case 'businesscentral':
    case 'business-central':
      return 'Business Central';
    case 'quickbooks':
      return 'QuickBooks';
    case 'netsuite':
      return 'NetSuite';
    case 'sage':
      return 'Sage';
    case 'xero':
      return 'Xero';
    default:
      return raw.trim();
  }
}

function mapStatusTone(status: string): JournalEntryBatchApprovalBadgeTone {
  switch (status.trim().toLowerCase()) {
    case 'approved':
    case 'posted':
      return 'success';
    case 'failed':
    case 'cancelled':
      return 'danger';
    case 'pending':
    case 'sent':
      return 'warning';
    default:
      return 'neutral';
  }
}

function formatPostingDate(value: string | Date | null): string | null {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return typeof value === 'string' ? value : null;
  }
  return date.toISOString().slice(0, 10);
}

function formatCurrency(amount: number, currencyCode: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currencyCode,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currencyCode} ${amount.toFixed(2)}`;
  }
}
