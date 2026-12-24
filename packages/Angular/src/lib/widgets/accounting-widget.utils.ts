import type { IMetadataProvider } from '@memberjunction/core';
import type {
  CompiledWidgetComponentInstance,
  WidgetDiscoveryMetadata,
} from '@memberjunction/ng-dashboard-viewer';

/** Canonical MJ WidgetHostProps derived from `CompiledWidgetComponentInstance` without cross-package re-exports. */
export type DashboardWidgetHostProps = NonNullable<CompiledWidgetComponentInstance['WidgetHostProps']>;
export type WidgetSurface = DashboardWidgetHostProps['surface'];
export type WidgetSizeClass = DashboardWidgetHostProps['sizeClass'];
export type WidgetHostContext = DashboardWidgetHostProps['hostContext'];
export type WidgetJsonObject = DashboardWidgetHostProps['userSettings'];
export type WidgetOpenRecordRequest = Parameters<DashboardWidgetHostProps['onOpenRecord']>[0];
export type WidgetInvokeActionRequest = Parameters<DashboardWidgetHostProps['onInvokeAction']>[0];
export type WidgetInvokeActionResult = Awaited<ReturnType<DashboardWidgetHostProps['onInvokeAction']>>;
export type WidgetNotifyRequest = Parameters<DashboardWidgetHostProps['onNotify']>[0];
export type WidgetSettingsSchema = NonNullable<WidgetDiscoveryMetadata['SettingsSchema']>;

export type WidgetTone = 'success' | 'warning' | 'error' | 'info' | 'neutral';

export const ENTITY_COMPANY_PROFILES = 'MJ_BizApps_Accounting: Accounting Company Profiles';
export const ENTITY_BATCHES = 'MJ_BizApps_Accounting: Journal Entry Batches';
export const ENTITY_JOURNAL_ENTRIES = 'MJ_BizApps_Accounting: Journal Entries';
export const ENTITY_GL_ACCOUNTS = 'MJ_BizApps_Accounting: GL Accounts';
export const ENTITY_FINANCE_EXCEPTIONS = 'MJ_BizApps_Accounting: Finance Exceptions';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CALENDAR_DAY_PREFIX = /^(\d{4}-\d{2}-\d{2})/;

/** Projected currency lookup row loaded via `RunView` (`ResultType: 'simple'`). */
export interface WidgetCompanyCurrencyRow {
  ID: string;
  FunctionalCurrencyCode?: string | null;
}

/** Normalizes a `Date | string | null | undefined` value returned by `RunView` (`ResultType: 'simple'`) to `YYYY-MM-DD`. */
export function NormalizeWidgetCalendarDay(value: Date | string | null | undefined): string | null {
  if (value == null) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  const match = CALENDAR_DAY_PREFIX.exec(value.trim());
  return match ? match[1] : null;
}

/** Normalizes a nullable number to a finite number, defaulting to `0`. */
export function ToFiniteAmount(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/** Returns true if the value is a valid RFC-4122-shaped UUID string. */
export function IsUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value.trim());
}

/** Normalizes a company/record identifier for case-insensitive Map lookups. */
export function NormalizeKey(id: string | null | undefined): string {
  return (id ?? '').trim().toLowerCase();
}

/** Checks entity read permission safely via `IMetadataProvider`. */
export function CanReadEntity(provider: IMetadataProvider, entityName: string): boolean {
  if (typeof provider.EntityByName !== 'function') return false;
  const info = provider.EntityByName(entityName);
  if (!info) return false;
  if (provider.CurrentUser && typeof info.GetUserPermisions === 'function') {
    return info.GetUserPermisions(provider.CurrentUser)?.CanRead === true;
  }
  return true;
}

/** Reads a non-empty trimmed string value from widget JSON settings. */
export function ReadStringSetting(value: WidgetJsonObject[string] | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Reads a positive integer value from widget JSON settings. */
export function ReadIntegerSetting(value: WidgetJsonObject[string] | undefined): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1) {
    return value;
  }
  return null;
}

/** Reads a boolean value from widget JSON settings. */
export function ReadBooleanSetting(value: WidgetJsonObject[string] | undefined): boolean | null {
  if (typeof value === 'boolean') return value;
  return null;
}

/** Builds a case-insensitive company ID -> functional currency code map. */
export function BuildCurrencyMap(profiles: readonly WidgetCompanyCurrencyRow[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const profile of profiles) {
    const code = profile.FunctionalCurrencyCode?.trim();
    if (profile.ID && code) {
      map.set(NormalizeKey(profile.ID), code);
    }
  }
  return map;
}

/** Resolves a company currency code with a safe `USD` fallback. */
export function ResolveCurrencyCode(
  currencyMap: ReadonlyMap<string, string>,
  companyId: string | null | undefined,
): string {
  return currencyMap.get(NormalizeKey(companyId)) ?? 'USD';
}

/** Formats a monetary value using `Intl.NumberFormat` with a safe fallback. */
export function FormatWidgetCurrency(amount: number, currencyCode: string): string {
  const code = currencyCode || 'USD';
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${code} ${Math.round(amount).toLocaleString('en-US')}`;
  }
}

/** Extracts a single primary key ID from a `WidgetOpenRecordRequest`. */
export function ExtractPrimaryKeyId(request: WidgetOpenRecordRequest): string | null {
  const rawPk = Array.isArray(request.primaryKey)
    ? request.primaryKey[0]?.value
    : (request.primaryKey as Readonly<Record<string, string | number>>)['ID'];
  return rawPk != null ? String(rawPk) : null;
}

/** Converts a Date | string timestamp to epoch milliseconds for descending sort comparisons. */
export function ToTimestampMs(value: Date | string | null | undefined): number {
  if (value == null) return 0;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 0 : value.getTime();
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}
