import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  Output,
  inject,
} from '@angular/core';
import { CompositeKey, IMetadataProvider, RunView } from '@memberjunction/core';
import { RegisterClass } from '@memberjunction/global';
import type { JsonObject } from '@memberjunction/interactive-component-types';
import {
  BaseDashboardPart,
  BuildWidgetDiscoveryFromCompiledClass,
  CompiledWidgetComponentInstance,
  WidgetDiscoveryMetadata,
} from '@memberjunction/ng-dashboard-viewer';
import { NavigationService } from '@memberjunction/ng-shared';
import {
  MJBadgeComponent,
  MJCardBodyDirective,
  MJCardComponent,
  MJCardFooterDirective,
  MJCardHeaderDirective,
  MJIconComponent,
  MJRowComponent,
  MJRowContentDirective,
  MJRowLeadingDirective,
  MJRowTrailingDirective,
  MJStatTileComponent,
  MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import {
  CanCloseMonth,
  CloseMonthThrough,
  DEFAULT_FISCAL_YEAR_START,
  FirstOpenDay,
  FiscalYearOf,
} from '@mj-biz-apps/accounting-engine-base';
import type {
  mjBizAppsAccountingAccountingCompanyProfileEntity,
  mjBizAppsAccountingJournalEntryBatchEntity,
  mjBizAppsAccountingJournalEntryEntity,
} from '@mj-biz-apps/accounting-entities';
import { BusinessTimeZoneEngine } from '@mj-biz-apps/common-entities';

/** Registered ClassFactory key for {@link AccountingPeriodHealthWidgetComponent}. */
export const ACCOUNTING_PERIOD_HEALTH_WIDGET_CLASS = 'AccountingPeriodHealthWidget';

const ENTITY_COMPANY_PROFILES = 'MJ_BizApps_Accounting: Accounting Company Profiles';
const ENTITY_BATCHES = 'MJ_BizApps_Accounting: Journal Entry Batches';
const ENTITY_JOURNAL_ENTRIES = 'MJ_BizApps_Accounting: Journal Entries';

const DEFAULT_MAX_COMPANIES = 5;
const MAX_SAMPLED_BATCHES = 200;
const MAX_SAMPLED_ENTRIES = 500;
const BALANCE_EPSILON = 0.005;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CALENDAR_DAY_PREFIX = /^(\d{4}-\d{2}-\d{2})/;

/** Canonical MJ WidgetHostProps derived from `CompiledWidgetComponentInstance` without cross-package re-exports. */
type DashboardWidgetHostProps = NonNullable<CompiledWidgetComponentInstance['WidgetHostProps']>;
type WidgetSurface = DashboardWidgetHostProps['surface'];
type WidgetSizeClass = DashboardWidgetHostProps['sizeClass'];
type WidgetHostContext = DashboardWidgetHostProps['hostContext'];
type WidgetJsonObject = DashboardWidgetHostProps['userSettings'];
type WidgetOpenRecordRequest = Parameters<DashboardWidgetHostProps['onOpenRecord']>[0];
type WidgetInvokeActionRequest = Parameters<DashboardWidgetHostProps['onInvokeAction']>[0];
type WidgetInvokeActionResult = Awaited<ReturnType<DashboardWidgetHostProps['onInvokeAction']>>;
type WidgetNotifyRequest = Parameters<DashboardWidgetHostProps['onNotify']>[0];
type WidgetSettingsSchema = NonNullable<WidgetDiscoveryMetadata['SettingsSchema']>;

export type BatchStatus = mjBizAppsAccountingJournalEntryBatchEntity['Status'];
export type JournalEntryStatus = mjBizAppsAccountingJournalEntryEntity['Status'];

/** Projected company profile row loaded via `RunView` (`ResultType: 'simple'`). */
export interface PeriodHealthCompanyProfileRow {
  ID: string;
  Name: string;
  CompanyCode: string;
  FunctionalCurrencyCode?: string | null;
  FiscalYearStartMonth?: number | null;
  FiscalYearStartDay?: number | null;
  BooksClosedThroughDate?: Date | string | null;
  PostingStartDate?: Date | string | null;
  IsActive?: boolean | number | null;
}

/** Projected batch row loaded via `RunView` (`ResultType: 'simple'`). */
export interface PeriodHealthBatchRow {
  ID: string;
  CompanyID: string;
  PostingDate?: Date | string | null;
  Status: BatchStatus;
  TotalEntries?: number | null;
  TotalDebits?: number | null;
  TotalCredits?: number | null;
}

/** Projected journal entry row loaded via `RunView` (`ResultType: 'simple'`). */
export interface PeriodHealthJournalEntryRow {
  ID: string;
  CompanyID: string;
  EffectiveDate?: Date | string | null;
  Status: JournalEntryStatus;
  TotalDebitAmount?: number | null;
}

export type PeriodHealthState = 'healthy' | 'closing' | 'warning';
export type PeriodHealthTone = 'success' | 'warning' | 'error';

/** Per-company fiscal period health and balance rollup displayed in the widget. */
export interface CompanyPeriodHealthItem {
  CompanyID: string;
  CompanyName: string;
  CompanyCode: string;
  CurrencyCode: string;
  FiscalYearLabel: string;
  ClosedThroughDay: string | null;
  FirstOpenDay: string | null;
  NextCloseMonthDay: string;
  CanClosePeriod: boolean;
  PendingEntriesCount: number;
  PendingBalance: number;
  PostedBalance: number;
  OpenBatchDebits: number;
  OpenBatchCredits: number;
  FailedBatchesCount: number;
  InFlightBatchesCount: number;
  IsBalanced: boolean;
  Status: PeriodHealthState;
  Tone: PeriodHealthTone;
  StatusLabel: 'Healthy' | 'Closing Ready' | 'In-Flight Close' | 'Failed Batch' | 'Out of Balance';
  PeriodSummaryText: string;
}

/** Aggregate fiscal period health and balance summary rendered by {@link AccountingPeriodHealthWidgetComponent}. */
export interface FiscalPeriodHealthSummary {
  ReferenceDay: string;
  HealthState: PeriodHealthState;
  HealthTone: PeriodHealthTone;
  HealthBadgeLabel: 'Healthy' | 'Closing Due' | 'Attention';
  OpenPeriodCount: number;
  ClosingPeriodCount: number;
  AttentionPeriodCount: number;
  TotalPendingEntries: number;
  TotalPendingBalance: number;
  TotalPostedBalance: number;
  TotalOpenBatchDebits: number;
  TotalOpenBatchCredits: number;
  PrimaryCurrencyCode: string;
  Periods: CompanyPeriodHealthItem[];
}

/** Normalizes a `Date | string | null | undefined` value returned by `RunView` (`ResultType: 'simple'`) to `YYYY-MM-DD`. */
export function NormalizeCalendarDay(value: Date | string | null | undefined): string | null {
  if (value == null) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  const match = CALENDAR_DAY_PREFIX.exec(value.trim());
  return match ? match[1] : null;
}

function toFiniteAmount(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function formatMonthYear(day: string): string {
  const [year, month] = day.split('-').map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(month)) return day;
  const date = new Date(Date.UTC(year, month - 1, 1));
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function isUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value.trim());
}

function normalizeCompanyKey(id: string): string {
  return id.trim().toLowerCase();
}

function resolveFiscalYearLabel(day: string, startMonth: number | null | undefined, startDay: number | null | undefined): string {
  const month = typeof startMonth === 'number' && startMonth >= 1 && startMonth <= 12
    ? startMonth
    : DEFAULT_FISCAL_YEAR_START.Month;
  const dayOfMonth = typeof startDay === 'number' && startDay >= 1 && startDay <= 31
    ? startDay
    : DEFAULT_FISCAL_YEAR_START.Day;
  return `FY ${FiscalYearOf(day, { Month: month, Day: dayOfMonth })}`;
}

function statusSortRank(status: PeriodHealthState): number {
  switch (status) {
    case 'warning':
      return 0;
    case 'closing':
      return 1;
    case 'healthy':
      return 2;
  }
}

/**
 * Pure domain rollup computing per-company and aggregate open/closing fiscal period health and balances
 * from `Accounting Company Profiles`, `Journal Entry Batches`, and `Journal Entries`.
 */
export function SummarizeFiscalPeriodHealth(
  profiles: readonly PeriodHealthCompanyProfileRow[],
  batches: readonly PeriodHealthBatchRow[],
  entries: readonly PeriodHealthJournalEntryRow[],
  referenceDay: string,
  maxCompanies: number = DEFAULT_MAX_COMPANIES,
): FiscalPeriodHealthSummary {
  const activeProfiles = profiles.filter((p) => p.IsActive !== false && p.IsActive !== 0);
  const batchesByCompany = new Map<string, PeriodHealthBatchRow[]>();
  for (const batch of batches) {
    if (batch.Status === 'Cancelled' || batch.Status === 'Archived') continue;
    const key = normalizeCompanyKey(batch.CompanyID);
    const bucket = batchesByCompany.get(key) ?? [];
    bucket.push(batch);
    batchesByCompany.set(key, bucket);
  }

  const entriesByCompany = new Map<string, PeriodHealthJournalEntryRow[]>();
  for (const entry of entries) {
    const key = normalizeCompanyKey(entry.CompanyID);
    const bucket = entriesByCompany.get(key) ?? [];
    bucket.push(entry);
    entriesByCompany.set(key, bucket);
  }

  const items: CompanyPeriodHealthItem[] = activeProfiles.map((profile) => {
    const key = normalizeCompanyKey(profile.ID);
    const closedThroughDay = NormalizeCalendarDay(profile.BooksClosedThroughDate);
    const firstOpenDay = closedThroughDay ? FirstOpenDay(closedThroughDay) : NormalizeCalendarDay(profile.PostingStartDate);
    const canClose = CanCloseMonth(closedThroughDay, referenceDay);
    const nextCloseDay = CloseMonthThrough(closedThroughDay, referenceDay);
    const fiscalYearLabel = resolveFiscalYearLabel(
      referenceDay,
      profile.FiscalYearStartMonth,
      profile.FiscalYearStartDay,
    );

    const companyBatches = (batchesByCompany.get(key) ?? []).filter((b) => {
      if (!closedThroughDay) return true;
      const postingDay = NormalizeCalendarDay(b.PostingDate);
      return postingDay === null || postingDay > closedThroughDay;
    });

    const companyEntries = (entriesByCompany.get(key) ?? []).filter((e) => {
      if (!closedThroughDay) return true;
      const effectiveDay = NormalizeCalendarDay(e.EffectiveDate);
      return effectiveDay === null || effectiveDay > closedThroughDay;
    });

    let failedBatchesCount = 0;
    let inFlightBatchesCount = 0;
    let openBatchDebits = 0;
    let openBatchCredits = 0;
    for (const batch of companyBatches) {
      if (batch.Status === 'Failed') {
        failedBatchesCount += 1;
      } else if (batch.Status === 'Pending' || batch.Status === 'Approved' || batch.Status === 'Sent') {
        inFlightBatchesCount += 1;
      }
      openBatchDebits += toFiniteAmount(batch.TotalDebits);
      openBatchCredits += toFiniteAmount(batch.TotalCredits);
    }

    let pendingEntriesCount = 0;
    let pendingBalance = 0;
    let postedBalance = 0;
    for (const entry of companyEntries) {
      const amount = toFiniteAmount(entry.TotalDebitAmount);
      if (entry.Status === 'Pending') {
        pendingEntriesCount += 1;
        pendingBalance += amount;
      } else if (entry.Status === 'GLPosted' || entry.Status === 'Batched') {
        postedBalance += amount;
      }
    }

    const isBalanced = Math.abs(openBatchDebits - openBatchCredits) < BALANCE_EPSILON;
    let status: PeriodHealthState = 'healthy';
    let tone: PeriodHealthTone = 'success';
    let statusLabel: CompanyPeriodHealthItem['StatusLabel'] = 'Healthy';

    if (failedBatchesCount > 0) {
      status = 'warning';
      tone = 'error';
      statusLabel = 'Failed Batch';
    } else if (!isBalanced) {
      status = 'warning';
      tone = 'error';
      statusLabel = 'Out of Balance';
    } else if (canClose) {
      status = 'closing';
      tone = 'warning';
      statusLabel = 'Closing Ready';
    } else if (inFlightBatchesCount > 0) {
      status = 'closing';
      tone = 'warning';
      statusLabel = 'In-Flight Close';
    }

    const closeLabel = formatMonthYear(nextCloseDay);
    const periodSummaryText = closedThroughDay
      ? canClose
        ? `Closed thru ${closedThroughDay} · ${closeLabel} ready`
        : `Closed thru ${closedThroughDay} · ${fiscalYearLabel}`
      : firstOpenDay
        ? `Open since ${firstOpenDay} · ${fiscalYearLabel}`
        : `Open period · ${fiscalYearLabel}`;

    return {
      CompanyID: profile.ID,
      CompanyName: profile.Name,
      CompanyCode: profile.CompanyCode,
      CurrencyCode: profile.FunctionalCurrencyCode?.trim() || 'USD',
      FiscalYearLabel: fiscalYearLabel,
      ClosedThroughDay: closedThroughDay,
      FirstOpenDay: firstOpenDay,
      NextCloseMonthDay: nextCloseDay,
      CanClosePeriod: canClose,
      PendingEntriesCount: pendingEntriesCount,
      PendingBalance: pendingBalance,
      PostedBalance: postedBalance,
      OpenBatchDebits: openBatchDebits,
      OpenBatchCredits: openBatchCredits,
      FailedBatchesCount: failedBatchesCount,
      InFlightBatchesCount: inFlightBatchesCount,
      IsBalanced: isBalanced,
      Status: status,
      Tone: tone,
      StatusLabel: statusLabel,
      PeriodSummaryText: periodSummaryText,
    };
  });

  items.sort((a, b) => statusSortRank(a.Status) - statusSortRank(b.Status) || a.CompanyName.localeCompare(b.CompanyName));

  const closingPeriodCount = items.filter((i) => i.Status === 'closing').length;
  const attentionPeriodCount = items.filter((i) => i.Status === 'warning').length;
  const totalPendingEntries = items.reduce((sum, i) => sum + i.PendingEntriesCount, 0);
  const totalPendingBalance = items.reduce((sum, i) => sum + i.PendingBalance, 0);
  const totalPostedBalance = items.reduce((sum, i) => sum + i.PostedBalance, 0);
  const totalOpenBatchDebits = items.reduce((sum, i) => sum + i.OpenBatchDebits, 0);
  const totalOpenBatchCredits = items.reduce((sum, i) => sum + i.OpenBatchCredits, 0);

  let healthState: PeriodHealthState = 'healthy';
  let healthTone: PeriodHealthTone = 'success';
  let healthBadgeLabel: FiscalPeriodHealthSummary['HealthBadgeLabel'] = 'Healthy';
  if (attentionPeriodCount > 0) {
    healthState = 'warning';
    healthTone = 'error';
    healthBadgeLabel = 'Attention';
  } else if (closingPeriodCount > 0) {
    healthState = 'closing';
    healthTone = 'warning';
    healthBadgeLabel = 'Closing Due';
  }

  const cappedMax = Math.max(1, Math.floor(maxCompanies));
  return {
    ReferenceDay: referenceDay,
    HealthState: healthState,
    HealthTone: healthTone,
    HealthBadgeLabel: healthBadgeLabel,
    OpenPeriodCount: items.length,
    ClosingPeriodCount: closingPeriodCount,
    AttentionPeriodCount: attentionPeriodCount,
    TotalPendingEntries: totalPendingEntries,
    TotalPendingBalance: totalPendingBalance,
    TotalPostedBalance: totalPostedBalance,
    TotalOpenBatchDebits: totalOpenBatchDebits,
    TotalOpenBatchCredits: totalOpenBatchCredits,
    PrimaryCurrencyCode: items[0]?.CurrencyCode || 'USD',
    Periods: items.slice(0, cappedMax),
  };
}

function createEmptySummary(referenceDay: string): FiscalPeriodHealthSummary {
  return {
    ReferenceDay: referenceDay,
    HealthState: 'healthy',
    HealthTone: 'success',
    HealthBadgeLabel: 'Healthy',
    OpenPeriodCount: 0,
    ClosingPeriodCount: 0,
    AttentionPeriodCount: 0,
    TotalPendingEntries: 0,
    TotalPendingBalance: 0,
    TotalPostedBalance: 0,
    TotalOpenBatchDebits: 0,
    TotalOpenBatchCredits: 0,
    PrimaryCurrencyCode: 'USD',
    Periods: [],
  };
}

function canReadEntity(provider: IMetadataProvider, entityName: string): boolean {
  if (typeof provider.EntityByName !== 'function') return false;
  const info = provider.EntityByName(entityName);
  if (!info) return false;
  if (provider.CurrentUser && typeof info.GetUserPermisions === 'function') {
    return info.GetUserPermisions(provider.CurrentUser)?.CanRead === true;
  }
  return true;
}

function readStringSetting(value: WidgetJsonObject[string] | undefined): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readIntegerSetting(value: WidgetJsonObject[string] | undefined): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1) {
    return value;
  }
  return null;
}

function formatCurrencyValue(amount: number, currencyCode: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currencyCode || 'USD',
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currencyCode || 'USD'} ${Math.round(amount).toLocaleString('en-US')}`;
  }
}

/**
 * Standalone compiled Angular dashboard widget surfacing open and closing fiscal period health,
 * month-close readiness, and posted/pending ledger balances across Home, Dashboard, and Desktop Widget surfaces.
 */
@RegisterClass(BaseDashboardPart, 'AccountingPeriodHealthWidget')
@Component({
  standalone: true,
  selector: 'mj-accounting-period-health-widget',
  imports: [
    CommonModule,
    MJSurfaceComponent,
    MJCardComponent,
    MJCardHeaderDirective,
    MJCardBodyDirective,
    MJCardFooterDirective,
    MJStatTileComponent,
    MJBadgeComponent,
    MJRowComponent,
    MJRowLeadingDirective,
    MJRowContentDirective,
    MJRowTrailingDirective,
    MJIconComponent,
  ],
  templateUrl: './accounting-period-health-widget.component.html',
  styleUrls: ['./accounting-period-health-widget.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountingPeriodHealthWidgetComponent
  extends BaseDashboardPart
  implements CompiledWidgetComponentInstance, DashboardWidgetHostProps
{
  public static readonly WidgetDiscoveryMetadata: WidgetDiscoveryMetadata = BuildWidgetDiscoveryFromCompiledClass(
    ACCOUNTING_PERIOD_HEALTH_WIDGET_CLASS,
    {
      Name: ACCOUNTING_PERIOD_HEALTH_WIDGET_CLASS,
      Title: 'Accounting Period Health',
      Description:
        'Open and closing fiscal period health, books-closed cutoff status, and pending/posted ledger balances.',
      Icon: 'fa-solid fa-calendar-check',
      SupportedSurfaces: ['home', 'dashboard', 'desktop-widget'],
      DefaultSizeClass: 'md',
      DefaultColSpan: 6,
      DefaultRowSpan: 2,
      Properties: [
        {
          name: 'companyId',
          type: 'string',
          required: false,
          description: 'Optional Accounting Company Profile UUID to filter fiscal period health.',
        },
        {
          name: 'maxCompanies',
          type: 'number',
          required: false,
          defaultValue: DEFAULT_MAX_COMPANIES,
          description: 'Maximum number of company fiscal period rows displayed.',
        },
      ],
      SettingsSchema: {
        type: 'object',
        title: 'Accounting Period Health Settings',
        properties: {
          companyId: {
            type: 'string',
            title: 'Company Filter',
            description: 'Optional Accounting Company Profile UUID override.',
          },
          maxCompanies: {
            type: 'integer',
            title: 'Maximum Companies Shown',
            minimum: 1,
            maximum: 20,
            default: DEFAULT_MAX_COMPANIES,
          },
        },
        additionalProperties: false,
      },
    },
  );

  @Input()
  public set WidgetHostProps(value: DashboardWidgetHostProps | null) {
    this._widgetHostProps = value;
    if (this.initialized) {
      void this.loadContent();
    }
  }
  public get WidgetHostProps(): DashboardWidgetHostProps | null {
    return this._widgetHostProps;
  }
  private _widgetHostProps: DashboardWidgetHostProps | null = null;

  @Input() public UserStateScope: string | null = null;
  @Input() public CompanyId: string | null = null;
  @Input() public MaxCompanies: number = DEFAULT_MAX_COMPANIES;
  @Output() public UserSettingsChanged: EventEmitter<JsonObject> = new EventEmitter<JsonObject>();

  // ── WidgetHostProps contract implementation ──
  public readonly componentRole = 'widget' as const;  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility

  public get surface(): WidgetSurface {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
    return this._widgetHostProps?.surface ?? 'dashboard';
  }

  public get placementId(): string {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
    return this._widgetHostProps?.placementId ?? this.Panel?.id ?? ACCOUNTING_PERIOD_HEALTH_WIDGET_CLASS;
  }

  public get sizeClass(): WidgetSizeClass {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
    return this._widgetHostProps?.sizeClass ?? 'md';
  }

  public get hostContext(): WidgetHostContext {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
    return this._widgetHostProps?.hostContext ?? {};
  }

  public get userSettings(): Readonly<WidgetJsonObject> {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
    return this._widgetHostProps?.userSettings ?? {};
  }

  public get settingsSchema(): WidgetSettingsSchema | undefined {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
    return (
      this._widgetHostProps?.settingsSchema ??
      AccountingPeriodHealthWidgetComponent.WidgetDiscoveryMetadata.SettingsSchema
    );
  }

  public readonly onOpenRecord: DashboardWidgetHostProps['onOpenRecord'] = (request: WidgetOpenRecordRequest) => {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
    if (this._widgetHostProps?.onOpenRecord) {
      return this._widgetHostProps.onOpenRecord(request);
    }
    const rawPk = Array.isArray(request.primaryKey)
      ? request.primaryKey[0]?.value
      : (request.primaryKey as Readonly<Record<string, string | number>>)['ID'];
    if (rawPk != null) {
      const recordId = String(rawPk);
      if (this.Panel && this.NavigationRequested.observers.length > 0) {
        this.RequestOpenEntityRecord(request.entityName, recordId, 'view');
        return;
      }
      if (this.navigationService) {
        this.navigationService.OpenEntityRecord(request.entityName, CompositeKey.FromID(recordId));
      }
    }
  };

  public readonly onInvokeAction: DashboardWidgetHostProps['onInvokeAction'] = async (  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
    request: WidgetInvokeActionRequest,
  ): Promise<WidgetInvokeActionResult> => {
    if (this._widgetHostProps?.onInvokeAction) {
      return this._widgetHostProps.onInvokeAction(request);
    }
    return {
      success: false,
      resultCode: 'NO_HOST',
      message: 'No widget host action handler available.',
    };
  };

  public readonly onNotify: DashboardWidgetHostProps['onNotify'] = (request: WidgetNotifyRequest) => {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
    this._widgetHostProps?.onNotify?.(request);
  };

  public readonly onSaveUserSettings: DashboardWidgetHostProps['onSaveUserSettings'] = async (  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
    settings: WidgetJsonObject,
  ) => {
    this.UserSettingsChanged.emit(settings);
    if (this._widgetHostProps?.onSaveUserSettings) {
      await this._widgetHostProps.onSaveUserSettings(settings);
    }
  };

  // ── Widget view state ──
  public Summary: FiscalPeriodHealthSummary = createEmptySummary(this.resolveReferenceDay());

  private initialized = false;
  private activeRequestId = 0;
  private readonly navigationService = inject(NavigationService, { optional: true });

  constructor(cdr: ChangeDetectorRef) {
    super(cdr);
  }

  public get IsCompactSurface(): boolean {
    return (
      this.surface === 'desktop-widget' ||
      this.sizeClass === 'sm' ||
      this.hostContext.isCompact === true
    );
  }

  public get EffectiveMaxCompanies(): number {
    const settingVal = readIntegerSetting(this.userSettings['maxCompanies']);
    if (settingVal !== null) return settingVal;
    const panelProps = this.Panel?.config?.['props'];
    if (panelProps && typeof panelProps === 'object' && !Array.isArray(panelProps)) {
      const configured = readIntegerSetting(
        (panelProps as WidgetJsonObject)['maxCompanies'],
      );
      if (configured !== null) return configured;
    }
    return Math.max(1, Math.floor(this.MaxCompanies));
  }

  public get EffectiveCompanyId(): string | null {
    const settingVal = readStringSetting(this.userSettings['companyId']);
    if (isUuid(settingVal)) return settingVal;
    const panelProps = this.Panel?.config?.['props'];
    if (panelProps && typeof panelProps === 'object' && !Array.isArray(panelProps)) {
      const configured = readStringSetting(
        (panelProps as WidgetJsonObject)['companyId'],
      );
      if (isUuid(configured)) return configured;
    }
    return isUuid(this.CompanyId) ? this.CompanyId.trim() : null;
  }

  public get FormattedPendingBalance(): string {
    return formatCurrencyValue(this.Summary.TotalPendingBalance, this.Summary.PrimaryCurrencyCode);
  }

  public get FormattedPostedBalance(): string {
    return formatCurrencyValue(this.Summary.TotalPostedBalance, this.Summary.PrimaryCurrencyCode);
  }

  public FormatCompanyBalance(item: CompanyPeriodHealthItem): string {
    return formatCurrencyValue(item.PendingBalance + item.PostedBalance, item.CurrencyCode);
  }

  protected override initialize(): void {
    this.initialized = true;
    this.IsLoading = true;
    queueMicrotask(() => {
      void this.loadContent();
    });
  }

  public async loadContent(): Promise<void> {  // case-violation-ok-legacy-back-compat: Legacy public API (>14d) — preserved for backwards compatibility
    const requestId = ++this.activeRequestId;
    const referenceDay = this.resolveReferenceDay();
    this.ErrorMessage = null;

    const provider = this.ProviderToUse;
    if (!provider || !canReadEntity(provider, ENTITY_COMPANY_PROFILES)) {
      this.Summary = createEmptySummary(referenceDay);
      this.IsLoading = false;
      this.cdr.markForCheck();
      return;
    }

    this.IsLoading = true;
    this.cdr.markForCheck();

    try {
      const rv = RunView.FromMetadataProvider(provider);
      const companyIdFilter = this.EffectiveCompanyId;
      const profileFilter = companyIdFilter
        ? `IsActive = 1 AND ID = '${companyIdFilter}'`
        : 'IsActive = 1';
      const batchFilter = companyIdFilter
        ? `Status NOT IN ('Cancelled', 'Archived') AND CompanyID = '${companyIdFilter}'`
        : "Status NOT IN ('Cancelled', 'Archived')";
      const entryFilter = companyIdFilter ? `CompanyID = '${companyIdFilter}'` : '';

      const canReadBatches = canReadEntity(provider, ENTITY_BATCHES);
      const canReadEntries = canReadEntity(provider, ENTITY_JOURNAL_ENTRIES);

      const queries = [
        {
          EntityName: ENTITY_COMPANY_PROFILES,
          ExtraFilter: profileFilter,
          Fields: [
            'ID',
            'Name',
            'CompanyCode',
            'FunctionalCurrencyCode',
            'FiscalYearStartMonth',
            'FiscalYearStartDay',
            'BooksClosedThroughDate',
            'PostingStartDate',
            'IsActive',
          ],
          OrderBy: 'Name ASC',
          ResultType: 'simple' as const,
        },
        ...(canReadBatches
          ? [
              {
                EntityName: ENTITY_BATCHES,
                ExtraFilter: batchFilter,
                Fields: ['ID', 'CompanyID', 'PostingDate', 'Status', 'TotalEntries', 'TotalDebits', 'TotalCredits'],
                OrderBy: 'PostingDate DESC',
                MaxRows: MAX_SAMPLED_BATCHES,
                ResultType: 'simple' as const,
              },
            ]
          : []),
        ...(canReadEntries
          ? [
              {
                EntityName: ENTITY_JOURNAL_ENTRIES,
                ExtraFilter: entryFilter,
                Fields: ['ID', 'CompanyID', 'EffectiveDate', 'Status', 'TotalDebitAmount'],
                OrderBy: 'EffectiveDate DESC',
                MaxRows: MAX_SAMPLED_ENTRIES,
                ResultType: 'simple' as const,
              },
            ]
          : []),
      ];

      const results = await rv.RunViews(queries, provider.CurrentUser);
      if (requestId !== this.activeRequestId) return;

      const profileResult = results[0];
      if (!profileResult?.Success) {
        this.ErrorMessage = profileResult?.ErrorMessage || 'Unable to load fiscal period health.';
        this.Summary = createEmptySummary(referenceDay);
        return;
      }

      const profiles = (profileResult.Results ?? []) as PeriodHealthCompanyProfileRow[];
      let nextIdx = 1;
      const batchResult = canReadBatches ? results[nextIdx++] : undefined;
      const entryResult = canReadEntries ? results[nextIdx++] : undefined;

      const batches = batchResult?.Success ? ((batchResult.Results ?? []) as PeriodHealthBatchRow[]) : [];
      const entries = entryResult?.Success ? ((entryResult.Results ?? []) as PeriodHealthJournalEntryRow[]) : [];

      this.Summary = SummarizeFiscalPeriodHealth(
        profiles,
        batches,
        entries,
        referenceDay,
        this.EffectiveMaxCompanies,
      );
    } catch (err) {
      if (requestId !== this.activeRequestId) return;
      this.ErrorMessage = err instanceof Error ? err.message : 'Unable to load fiscal period health.';
      this.Summary = createEmptySummary(referenceDay);
    } finally {
      if (requestId === this.activeRequestId) {
        this.IsLoading = false;
        this.cdr.markForCheck();
      }
    }
  }

  public OnOpenCompanyProfile(item: CompanyPeriodHealthItem): void {
    void this.onOpenRecord({
      entityName: ENTITY_COMPANY_PROFILES,
      primaryKey: [{ fieldName: 'ID', value: item.CompanyID }],
      openMode: 'default',
    });
  }

  public OnOpenPeriodsWorkspace(): void {
    if (this.Panel && this.NavigationRequested.observers.length > 0) {
      this.RequestOpenNavItem('Periods');
      return;
    }
    if (this.navigationService) {
      void this.navigationService.OpenNavItemByName('Periods');
    }
  }

  private resolveReferenceDay(): string {
    return BusinessTimeZoneEngine.Instance.Today();
  }
}

/**
 * Tree-shaking retention helper so `@RegisterClass(BaseDashboardPart, 'AccountingPeriodHealthWidget')`
 * remains active in production esbuild bundles.
 */
export function LoadAccountingPeriodHealthWidget(): void {
  void AccountingPeriodHealthWidgetComponent;
}
