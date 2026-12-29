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
import { CompositeKey, RunView } from '@memberjunction/core';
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
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import {
  BuildCurrencyMap,
  CanReadEntity,
  ENTITY_BATCHES,
  ENTITY_COMPANY_PROFILES,
  ExtractPrimaryKeyId,
  FormatWidgetCurrency,
  IsUuid,
  NormalizeWidgetCalendarDay,
  ReadIntegerSetting,
  ReadStringSetting,
  ResolveCurrencyCode,
  ToFiniteAmount,
  ToTimestampMs,
  type DashboardWidgetHostProps,
  type WidgetCompanyCurrencyRow,
  type WidgetHostContext,
  type WidgetInvokeActionRequest,
  type WidgetInvokeActionResult,
  type WidgetJsonObject,
  type WidgetNotifyRequest,
  type WidgetOpenRecordRequest,
  type WidgetSettingsSchema,
  type WidgetSizeClass,
  type WidgetSurface,
  type WidgetTone,
} from './accounting-widget.utils';

/** Registered ClassFactory key for {@link RecentJournalEntryBatchesWidgetComponent}. */
export const RECENT_JOURNAL_ENTRY_BATCHES_WIDGET_CLASS = 'RecentJournalEntryBatchesWidget';

const DEFAULT_MAX_BATCHES = 6;
const MAX_SAMPLED_BATCHES = 100;
const BALANCE_EPSILON = 0.005;

export type RecentBatchStatus = mjBizAppsAccountingJournalEntryBatchEntity['Status'];
export type RecentBatchTargetSystem = mjBizAppsAccountingJournalEntryBatchEntity['TargetSystem'];
export type RecentBatchScopeFilter = 'All' | 'Active' | 'Posted' | 'Failed';

/** Projected batch row loaded via `RunView` (`ResultType: 'simple'`). */
export interface RecentJournalEntryBatchRow {
  ID: string;
  JournalEntryBatchNumber: string;
  CompanyID: string;
  Company?: string | null;
  PostingDate?: Date | string | null;
  BatchedAt?: Date | string | null;
  TargetSystem: RecentBatchTargetSystem;
  Status: RecentBatchStatus;
  TotalEntries?: number | null;
  TotalDebits?: number | null;
  TotalCredits?: number | null;
}

/** Display row for one recent journal entry batch. */
export interface RecentBatchItem {
  BatchID: string;
  BatchNumber: string;
  CompanyName: string;
  TargetSystem: RecentBatchTargetSystem;
  Status: RecentBatchStatus;
  Tone: WidgetTone;
  PostingDay: string | null;
  TotalEntries: number;
  TotalDebits: number;
  TotalCredits: number;
  IsBalanced: boolean;
  CurrencyCode: string;
  SummaryText: string;
}

/** Summary model rendered by {@link RecentJournalEntryBatchesWidgetComponent}. */
export interface RecentJournalEntryBatchesSummary {
  HealthTone: 'success' | 'warning' | 'error';
  BadgeLabel: 'Balanced' | 'Needs Review';
  BatchCount: number;
  TotalEntries: number;
  TotalDebits: number;
  TotalCredits: number;
  BalancedCount: number;
  OutOfBalanceCount: number;
  PrimaryCurrencyCode: string;
  Batches: RecentBatchItem[];
}

export interface SummarizeRecentBatchesOptions {
  maxBatches?: number;
  statusFilter?: RecentBatchScopeFilter;
}

function recentBatchTone(status: RecentBatchStatus, isBalanced: boolean): WidgetTone {
  if (!isBalanced || status === 'Failed') return 'error';
  switch (status) {
    case 'Posted':
      return 'success';
    case 'Approved':
    case 'On Hold':
      return 'warning';
    case 'Pending':
    case 'Sent':
      return 'info';
    case 'Cancelled':
    case 'Archived':
      return 'neutral';
  }
}

function matchesStatusFilter(status: RecentBatchStatus, filter: RecentBatchScopeFilter): boolean {
  switch (filter) {
    case 'All':
      return true;
    case 'Active':
      return status === 'Pending' || status === 'On Hold' || status === 'Approved' || status === 'Sent' || status === 'Failed';
    case 'Posted':
      return status === 'Posted';
    case 'Failed':
      return status === 'Failed';
  }
}

function normalizeScopeFilter(value: string | null): RecentBatchScopeFilter {
  switch (value) {
    case 'Active':
    case 'Posted':
    case 'Failed':
    case 'All':
      return value;
    default:
      return 'All';
  }
}

/**
 * Pure domain rollup summarizing the most recent journal entry batches and control-total balance
 * from `MJ_BizApps_Accounting: Journal Entry Batches`.
 */
export function SummarizeRecentBatches(
  batches: readonly RecentJournalEntryBatchRow[],
  profiles: readonly WidgetCompanyCurrencyRow[],
  options: SummarizeRecentBatchesOptions = {},
): RecentJournalEntryBatchesSummary {
  const maxBatches = Math.max(1, Math.floor(options.maxBatches ?? DEFAULT_MAX_BATCHES));
  const statusFilter = options.statusFilter ?? 'All';
  const currencyMap = BuildCurrencyMap(profiles);

  const filtered = batches
    .filter((batch) => matchesStatusFilter(batch.Status, statusFilter))
    .map((batch) => ({
      batch,
      sortTime: ToTimestampMs(batch.BatchedAt ?? batch.PostingDate),
    }))
    .sort((a, b) => {
      if (b.sortTime !== a.sortTime) return b.sortTime - a.sortTime;
      return b.batch.JournalEntryBatchNumber.localeCompare(a.batch.JournalEntryBatchNumber);
    });

  let totalEntries = 0;
  let totalDebits = 0;
  let totalCredits = 0;
  let balancedCount = 0;
  let outOfBalanceCount = 0;

  const items: RecentBatchItem[] = filtered.map(({ batch }) => {
    const entries = ToFiniteAmount(batch.TotalEntries);
    const debits = ToFiniteAmount(batch.TotalDebits);
    const credits = ToFiniteAmount(batch.TotalCredits);
    const isBalanced = Math.abs(debits - credits) < BALANCE_EPSILON;
    const postingDay = NormalizeWidgetCalendarDay(batch.PostingDate);
    const companyName = batch.Company?.trim() || 'Accounting Entity';

    totalEntries += entries;
    totalDebits += debits;
    totalCredits += credits;
    if (isBalanced) {
      balancedCount += 1;
    } else {
      outOfBalanceCount += 1;
    }

    const parts = [companyName, `${entries} ${entries === 1 ? 'entry' : 'entries'}`, batch.TargetSystem];
    if (postingDay) parts.push(postingDay);
    if (!isBalanced) parts.push('Out of balance');

    return {
      BatchID: batch.ID,
      BatchNumber: batch.JournalEntryBatchNumber,
      CompanyName: companyName,
      TargetSystem: batch.TargetSystem,
      Status: batch.Status,
      Tone: recentBatchTone(batch.Status, isBalanced),
      PostingDay: postingDay,
      TotalEntries: entries,
      TotalDebits: debits,
      TotalCredits: credits,
      IsBalanced: isBalanced,
      CurrencyCode: ResolveCurrencyCode(currencyMap, batch.CompanyID),
      SummaryText: parts.join(' · '),
    };
  });

  const hasFailed = items.some((i) => i.Status === 'Failed');
  const needsReview = outOfBalanceCount > 0 || hasFailed;

  return {
    HealthTone: outOfBalanceCount > 0 ? 'error' : hasFailed ? 'warning' : 'success',
    BadgeLabel: needsReview ? 'Needs Review' : 'Balanced',
    BatchCount: items.length,
    TotalEntries: totalEntries,
    TotalDebits: totalDebits,
    TotalCredits: totalCredits,
    BalancedCount: balancedCount,
    OutOfBalanceCount: outOfBalanceCount,
    PrimaryCurrencyCode: items[0]?.CurrencyCode || 'USD',
    Batches: items.slice(0, maxBatches),
  };
}

function createEmptySummary(): RecentJournalEntryBatchesSummary {
  return {
    HealthTone: 'success',
    BadgeLabel: 'Balanced',
    BatchCount: 0,
    TotalEntries: 0,
    TotalDebits: 0,
    TotalCredits: 0,
    BalancedCount: 0,
    OutOfBalanceCount: 0,
    PrimaryCurrencyCode: 'USD',
    Batches: [],
  };
}

/**
 * Standalone compiled Angular dashboard widget surfacing recent journal entry batches,
 * entry counts, control totals, and balance health across Home, Dashboard, and Desktop Widget surfaces.
 */
@RegisterClass(BaseDashboardPart, 'RecentJournalEntryBatchesWidget')
@Component({
  standalone: true,
  selector: 'mj-recent-journal-entry-batches-widget',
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
  templateUrl: './recent-journal-entry-batches-widget.component.html',
  styleUrls: ['./recent-journal-entry-batches-widget.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecentJournalEntryBatchesWidgetComponent
  extends BaseDashboardPart
  implements CompiledWidgetComponentInstance, DashboardWidgetHostProps
{
  public static readonly WidgetDiscoveryMetadata: WidgetDiscoveryMetadata = BuildWidgetDiscoveryFromCompiledClass(
    RECENT_JOURNAL_ENTRY_BATCHES_WIDGET_CLASS,
    {
      Name: RECENT_JOURNAL_ENTRY_BATCHES_WIDGET_CLASS,
      Title: 'Recent Journal Entry Batches',
      Description:
        'Latest journal entry batches with posting dates, entry counts, ERP targets, and debit/credit balance checks.',
      Icon: 'fa-solid fa-layer-group',
      SupportedSurfaces: ['home', 'dashboard', 'desktop-widget'],
      DefaultSizeClass: 'md',
      DefaultColSpan: 6,
      DefaultRowSpan: 2,
      Properties: [
        {
          name: 'companyId',
          type: 'string',
          required: false,
          description: 'Optional Accounting Company Profile UUID to filter recent batches.',
        },
        {
          name: 'maxBatches',
          type: 'number',
          required: false,
          defaultValue: DEFAULT_MAX_BATCHES,
          description: 'Maximum number of recent batches displayed.',
        },
        {
          name: 'statusFilter',
          type: 'string',
          required: false,
          defaultValue: 'All',
          description: 'Filter scope: All, Active, Posted, or Failed.',
        },
      ],
      SettingsSchema: {
        type: 'object',
        title: 'Recent Journal Entry Batches Settings',
        properties: {
          companyId: {
            type: 'string',
            title: 'Company Filter',
            description: 'Optional Accounting Company Profile UUID override.',
          },
          maxBatches: {
            type: 'integer',
            title: 'Maximum Batches Shown',
            minimum: 1,
            maximum: 20,
            default: DEFAULT_MAX_BATCHES,
          },
          statusFilter: {
            type: 'string',
            title: 'Status Scope',
            enum: ['All', 'Active', 'Posted', 'Failed'],
            default: 'All',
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
  @Input() public MaxBatches: number = DEFAULT_MAX_BATCHES;
  @Input() public StatusFilter: RecentBatchScopeFilter = 'All';
  @Output() public UserSettingsChanged: EventEmitter<JsonObject> = new EventEmitter<JsonObject>();

  // ── WidgetHostProps contract implementation ──
  public readonly componentRole = 'widget' as const;

  public get surface(): WidgetSurface {
    return this._widgetHostProps?.surface ?? 'dashboard';
  }

  public get placementId(): string {
    return this._widgetHostProps?.placementId ?? this.Panel?.id ?? RECENT_JOURNAL_ENTRY_BATCHES_WIDGET_CLASS;
  }

  public get sizeClass(): WidgetSizeClass {
    return this._widgetHostProps?.sizeClass ?? 'md';
  }

  public get hostContext(): WidgetHostContext {
    return this._widgetHostProps?.hostContext ?? {};
  }

  public get userSettings(): Readonly<WidgetJsonObject> {
    return this._widgetHostProps?.userSettings ?? {};
  }

  public get settingsSchema(): WidgetSettingsSchema | undefined {
    return (
      this._widgetHostProps?.settingsSchema ??
      RecentJournalEntryBatchesWidgetComponent.WidgetDiscoveryMetadata.SettingsSchema
    );
  }

  public readonly onOpenRecord: DashboardWidgetHostProps['onOpenRecord'] = (request: WidgetOpenRecordRequest) => {
    if (this._widgetHostProps?.onOpenRecord) {
      return this._widgetHostProps.onOpenRecord(request);
    }
    const recordId = ExtractPrimaryKeyId(request);
    if (recordId) {
      if (this.Panel && this.NavigationRequested.observers.length > 0) {
        this.RequestOpenEntityRecord(request.entityName, recordId, 'view');
        return;
      }
      if (this.navigationService) {
        this.navigationService.OpenEntityRecord(request.entityName, CompositeKey.FromID(recordId));
      }
    }
  };

  public readonly onInvokeAction: DashboardWidgetHostProps['onInvokeAction'] = async (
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

  public readonly onNotify: DashboardWidgetHostProps['onNotify'] = (request: WidgetNotifyRequest) => {
    this._widgetHostProps?.onNotify?.(request);
  };

  public readonly onSaveUserSettings: DashboardWidgetHostProps['onSaveUserSettings'] = async (
    settings: WidgetJsonObject,
  ) => {
    this.UserSettingsChanged.emit(settings);
    if (this._widgetHostProps?.onSaveUserSettings) {
      await this._widgetHostProps.onSaveUserSettings(settings);
    }
  };

  // ── Widget view state ──
  public Summary: RecentJournalEntryBatchesSummary = createEmptySummary();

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

  public get EffectiveMaxBatches(): number {
    const settingVal = ReadIntegerSetting(this.userSettings['maxBatches']);
    if (settingVal !== null) return settingVal;
    const panelProps = this.Panel?.config?.['props'];
    if (panelProps && typeof panelProps === 'object' && !Array.isArray(panelProps)) {
      const configured = ReadIntegerSetting((panelProps as WidgetJsonObject)['maxBatches']);
      if (configured !== null) return configured;
    }
    return Math.max(1, Math.floor(this.MaxBatches));
  }

  public get EffectiveStatusFilter(): RecentBatchScopeFilter {
    const settingVal = ReadStringSetting(this.userSettings['statusFilter']);
    if (settingVal !== null) return normalizeScopeFilter(settingVal);
    const panelProps = this.Panel?.config?.['props'];
    if (panelProps && typeof panelProps === 'object' && !Array.isArray(panelProps)) {
      const configured = ReadStringSetting((panelProps as WidgetJsonObject)['statusFilter']);
      if (configured !== null) return normalizeScopeFilter(configured);
    }
    return this.StatusFilter;
  }

  public get EffectiveCompanyId(): string | null {
    const settingVal = ReadStringSetting(this.userSettings['companyId']);
    if (IsUuid(settingVal)) return settingVal;
    const panelProps = this.Panel?.config?.['props'];
    if (panelProps && typeof panelProps === 'object' && !Array.isArray(panelProps)) {
      const configured = ReadStringSetting((panelProps as WidgetJsonObject)['companyId']);
      if (IsUuid(configured)) return configured;
    }
    return IsUuid(this.CompanyId) ? this.CompanyId.trim() : null;
  }

  public get FormattedTotalDebits(): string {
    return FormatWidgetCurrency(this.Summary.TotalDebits, this.Summary.PrimaryCurrencyCode);
  }

  public FormatBatchDebits(item: RecentBatchItem): string {
    return FormatWidgetCurrency(item.TotalDebits, item.CurrencyCode);
  }

  protected override initialize(): void {
    this.initialized = true;
    this.IsLoading = true;
    queueMicrotask(() => {
      void this.loadContent();
    });
  }

  public async loadContent(): Promise<void> {
    const requestId = ++this.activeRequestId;
    this.ErrorMessage = null;

    const provider = this.ProviderToUse;
    if (!provider || !CanReadEntity(provider, ENTITY_BATCHES)) {
      this.Summary = createEmptySummary();
      this.IsLoading = false;
      this.cdr.markForCheck();
      return;
    }

    this.IsLoading = true;
    this.cdr.markForCheck();

    try {
      const rv = RunView.FromMetadataProvider(provider);
      const companyIdFilter = this.EffectiveCompanyId;
      const scopeFilter = this.EffectiveStatusFilter;
      const filterClauses: string[] = [];
      if (companyIdFilter) filterClauses.push(`CompanyID = '${companyIdFilter}'`);
      if (scopeFilter === 'Active') {
        filterClauses.push(`Status IN ('Pending', 'Approved', 'Sent', 'Failed')`);
      } else if (scopeFilter === 'Posted') {
        filterClauses.push(`Status = 'Posted'`);
      } else if (scopeFilter === 'Failed') {
        filterClauses.push(`Status = 'Failed'`);
      }
      const batchFilter = filterClauses.join(' AND ');
      const canReadProfiles = CanReadEntity(provider, ENTITY_COMPANY_PROFILES);

      const queries = [
        {
          EntityName: ENTITY_BATCHES,
          ExtraFilter: batchFilter,
          Fields: [
            'ID',
            'JournalEntryBatchNumber',
            'CompanyID',
            'Company',
            'PostingDate',
            'BatchedAt',
            'TargetSystem',
            'Status',
            'TotalEntries',
            'TotalDebits',
            'TotalCredits',
          ],
          OrderBy: 'BatchedAt DESC',
          MaxRows: MAX_SAMPLED_BATCHES,
          ResultType: 'simple' as const,
        },
        ...(canReadProfiles
          ? [
              {
                EntityName: ENTITY_COMPANY_PROFILES,
                ExtraFilter: companyIdFilter ? `ID = '${companyIdFilter}'` : '',
                Fields: ['ID', 'FunctionalCurrencyCode'],
                ResultType: 'simple' as const,
              },
            ]
          : []),
      ];

      const results = await rv.RunViews(queries, provider.CurrentUser);
      if (requestId !== this.activeRequestId) return;

      const batchResult = results[0];
      if (!batchResult?.Success) {
        this.ErrorMessage = batchResult?.ErrorMessage || 'Unable to load recent journal entry batches.';
        this.Summary = createEmptySummary();
        return;
      }

      const batches = (batchResult.Results ?? []) as RecentJournalEntryBatchRow[];
      const profileResult = canReadProfiles ? results[1] : undefined;
      const profiles = profileResult?.Success
        ? ((profileResult.Results ?? []) as WidgetCompanyCurrencyRow[])
        : [];

      this.Summary = SummarizeRecentBatches(batches, profiles, {
        maxBatches: this.EffectiveMaxBatches,
        statusFilter: scopeFilter,
      });
    } catch (err) {
      if (requestId !== this.activeRequestId) return;
      this.ErrorMessage = err instanceof Error ? err.message : 'Unable to load recent journal entry batches.';
      this.Summary = createEmptySummary();
    } finally {
      if (requestId === this.activeRequestId) {
        this.IsLoading = false;
        this.cdr.markForCheck();
      }
    }
  }

  public OnOpenBatch(item: RecentBatchItem): void {
    void this.onOpenRecord({
      entityName: ENTITY_BATCHES,
      primaryKey: [{ fieldName: 'ID', value: item.BatchID }],
      openMode: 'default',
    });
  }

  public OnOpenBatchesWorkspace(): void {
    if (this.Panel && this.NavigationRequested.observers.length > 0) {
      this.RequestOpenNavItem('Batches');
      return;
    }
    if (this.navigationService) {
      void this.navigationService.OpenNavItemByName('Batches');
    }
  }
}

/**
 * Tree-shaking retention helper so `@RegisterClass(BaseDashboardPart, 'RecentJournalEntryBatchesWidget')`
 * remains active in production esbuild bundles.
 */
export function LoadRecentJournalEntryBatchesWidget(): void {
  void RecentJournalEntryBatchesWidgetComponent;
}
