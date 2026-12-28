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

/** Registered ClassFactory key for {@link BatchDispatchStatusWidgetComponent}. */
export const BATCH_DISPATCH_STATUS_WIDGET_CLASS = 'BatchDispatchStatusWidget';

const DEFAULT_MAX_BATCHES = 5;
const MAX_SAMPLED_BATCHES = 200;

export type DispatchBatchStatus = mjBizAppsAccountingJournalEntryBatchEntity['Status'];
export type DispatchTargetSystem = mjBizAppsAccountingJournalEntryBatchEntity['TargetSystem'];

/** Projected batch row loaded via `RunView` (`ResultType: 'simple'`). */
export interface DispatchStatusBatchRow {
  ID: string;
  JournalEntryBatchNumber: string;
  CompanyID: string;
  Company?: string | null;
  PostingDate?: Date | string | null;
  BatchedAt?: Date | string | null;
  TargetSystem: DispatchTargetSystem;
  Status: DispatchBatchStatus;
  TotalEntries?: number | null;
  TotalDebits?: number | null;
  TotalCredits?: number | null;
  ErrorMessage?: string | null;
  SendAttemptCount?: number | null;
  ExternalJournalEntryBatchRef?: string | null;
}

/** Display row for one batch in the dispatch status widget. */
export interface BatchDispatchItem {
  BatchID: string;
  BatchNumber: string;
  CompanyName: string;
  TargetSystem: DispatchTargetSystem;
  Status: DispatchBatchStatus;
  Tone: WidgetTone;
  PostingDay: string | null;
  TotalEntries: number;
  TotalDebits: number;
  CurrencyCode: string;
  SendAttemptCount: number;
  ErrorMessage: string | null;
  SummaryText: string;
}

/** Aggregate batch dispatch pipeline summary rendered by {@link BatchDispatchStatusWidgetComponent}. */
export interface BatchDispatchStatusSummary {
  HealthTone: 'success' | 'warning' | 'error';
  BadgeLabel: 'Healthy' | 'Ready to Send' | 'Attention';
  PendingCount: number;
  ApprovedCount: number;
  SentCount: number;
  PostedCount: number;
  FailedCount: number;
  ActiveCount: number;
  TotalActiveDebits: number;
  PrimaryCurrencyCode: string;
  Batches: BatchDispatchItem[];
}

function batchUrgencyRank(status: DispatchBatchStatus): number {
  switch (status) {
    case 'Failed':
      return 0;
    case 'Approved':
      return 1;
    case 'Pending':
      return 2;
    case 'On Hold':
      return 3;
    case 'Sent':
      return 4;
    case 'Posted':
      return 5;
    case 'Cancelled':
      return 6;
    case 'Archived':
      return 7;
  }
}

function batchStatusTone(status: DispatchBatchStatus): WidgetTone {
  switch (status) {
    case 'Failed':
      return 'error';
    case 'Approved':
    case 'On Hold':
      return 'warning';
    case 'Pending':
    case 'Sent':
      return 'info';
    case 'Posted':
      return 'success';
    case 'Cancelled':
    case 'Archived':
      return 'neutral';
  }
}

/**
 * Pure domain rollup computing ERP batch dispatch pipeline counts and urgent batches
 * from `MJ_BizApps_Accounting: Journal Entry Batches`.
 */
export function SummarizeBatchDispatchStatus(
  batches: readonly DispatchStatusBatchRow[],
  profiles: readonly WidgetCompanyCurrencyRow[],
  maxBatches: number = DEFAULT_MAX_BATCHES,
): BatchDispatchStatusSummary {
  const cappedMax = Math.max(1, Math.floor(maxBatches));
  const currencyMap = BuildCurrencyMap(profiles);

  let pendingCount = 0;
  let approvedCount = 0;
  let sentCount = 0;
  let postedCount = 0;
  let failedCount = 0;
  let totalActiveDebits = 0;

  const visibleBatches: Array<{ item: BatchDispatchItem; sortTime: number }> = [];

  for (const batch of batches) {
    if (batch.Status === 'Cancelled' || batch.Status === 'Archived') continue;

    const debits = ToFiniteAmount(batch.TotalDebits);
    switch (batch.Status) {
      case 'Pending':
        pendingCount += 1;
        totalActiveDebits += debits;
        break;
      case 'Approved':
        approvedCount += 1;
        totalActiveDebits += debits;
        break;
      case 'Sent':
        sentCount += 1;
        totalActiveDebits += debits;
        break;
      case 'Failed':
        failedCount += 1;
        totalActiveDebits += debits;
        break;
      case 'Posted':
        postedCount += 1;
        break;
    }

    const postingDay = NormalizeWidgetCalendarDay(batch.PostingDate);
    const companyName = batch.Company?.trim() || 'Accounting Entity';
    const attempts = ToFiniteAmount(batch.SendAttemptCount);
    const errorMessage = batch.ErrorMessage?.trim() || null;

    const metaParts = [companyName, batch.TargetSystem];
    if (postingDay) metaParts.push(postingDay);
    if (batch.Status === 'Failed' && errorMessage) {
      metaParts.push(errorMessage);
    } else if (attempts > 1) {
      metaParts.push(`${attempts} attempts`);
    }

    visibleBatches.push({
      item: {
        BatchID: batch.ID,
        BatchNumber: batch.JournalEntryBatchNumber,
        CompanyName: companyName,
        TargetSystem: batch.TargetSystem,
        Status: batch.Status,
        Tone: batchStatusTone(batch.Status),
        PostingDay: postingDay,
        TotalEntries: ToFiniteAmount(batch.TotalEntries),
        TotalDebits: debits,
        CurrencyCode: ResolveCurrencyCode(currencyMap, batch.CompanyID),
        SendAttemptCount: attempts,
        ErrorMessage: errorMessage,
        SummaryText: metaParts.join(' · '),
      },
      sortTime: ToTimestampMs(batch.BatchedAt ?? batch.PostingDate),
    });
  }

  visibleBatches.sort((a, b) => {
    const rankDiff = batchUrgencyRank(a.item.Status) - batchUrgencyRank(b.item.Status);
    if (rankDiff !== 0) return rankDiff;
    if (b.sortTime !== a.sortTime) return b.sortTime - a.sortTime;
    return a.item.BatchNumber.localeCompare(b.item.BatchNumber);
  });

  const orderedItems = visibleBatches.map((v) => v.item);
  const activeCount = pendingCount + approvedCount + sentCount + failedCount;

  let healthTone: BatchDispatchStatusSummary['HealthTone'] = 'success';
  let badgeLabel: BatchDispatchStatusSummary['BadgeLabel'] = 'Healthy';
  if (failedCount > 0) {
    healthTone = 'error';
    badgeLabel = 'Attention';
  } else if (approvedCount > 0) {
    healthTone = 'warning';
    badgeLabel = 'Ready to Send';
  }

  return {
    HealthTone: healthTone,
    BadgeLabel: badgeLabel,
    PendingCount: pendingCount,
    ApprovedCount: approvedCount,
    SentCount: sentCount,
    PostedCount: postedCount,
    FailedCount: failedCount,
    ActiveCount: activeCount,
    TotalActiveDebits: totalActiveDebits,
    PrimaryCurrencyCode: orderedItems[0]?.CurrencyCode || 'USD',
    Batches: orderedItems.slice(0, cappedMax),
  };
}

function createEmptySummary(): BatchDispatchStatusSummary {
  return {
    HealthTone: 'success',
    BadgeLabel: 'Healthy',
    PendingCount: 0,
    ApprovedCount: 0,
    SentCount: 0,
    PostedCount: 0,
    FailedCount: 0,
    ActiveCount: 0,
    TotalActiveDebits: 0,
    PrimaryCurrencyCode: 'USD',
    Batches: [],
  };
}

/**
 * Standalone compiled Angular dashboard widget surfacing ERP batch dispatch pipeline status,
 * ready-to-send approved batches, and failed dispatch alerts across Home, Dashboard, and Desktop Widget surfaces.
 */
@RegisterClass(BaseDashboardPart, 'BatchDispatchStatusWidget')
@Component({
  standalone: true,
  selector: 'mj-batch-dispatch-status-widget',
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
  templateUrl: './batch-dispatch-status-widget.component.html',
  styleUrls: ['./batch-dispatch-status-widget.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BatchDispatchStatusWidgetComponent
  extends BaseDashboardPart
  implements CompiledWidgetComponentInstance, DashboardWidgetHostProps
{
  public static readonly WidgetDiscoveryMetadata: WidgetDiscoveryMetadata = BuildWidgetDiscoveryFromCompiledClass(
    BATCH_DISPATCH_STATUS_WIDGET_CLASS,
    {
      Name: BATCH_DISPATCH_STATUS_WIDGET_CLASS,
      Title: 'Batch Dispatch Status',
      Description:
        'ERP batch dispatch pipeline counts, approved batches ready to send, and failed dispatch alerts.',
      Icon: 'fa-solid fa-paper-plane',
      SupportedSurfaces: ['home', 'dashboard', 'desktop-widget'],
      DefaultSizeClass: 'md',
      DefaultColSpan: 6,
      DefaultRowSpan: 2,
      Properties: [
        {
          name: 'companyId',
          type: 'string',
          required: false,
          description: 'Optional Accounting Company Profile UUID to filter batch dispatch status.',
        },
        {
          name: 'maxBatches',
          type: 'number',
          required: false,
          defaultValue: DEFAULT_MAX_BATCHES,
          description: 'Maximum number of batches shown in the dispatch queue.',
        },
      ],
      SettingsSchema: {
        type: 'object',
        title: 'Batch Dispatch Status Settings',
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
  @Output() public UserSettingsChanged: EventEmitter<JsonObject> = new EventEmitter<JsonObject>();

  // ── WidgetHostProps contract implementation ──
  public readonly componentRole = 'widget' as const;

  public get surface(): WidgetSurface {
    return this._widgetHostProps?.surface ?? 'dashboard';
  }

  public get placementId(): string {
    return this._widgetHostProps?.placementId ?? this.Panel?.id ?? BATCH_DISPATCH_STATUS_WIDGET_CLASS;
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
      BatchDispatchStatusWidgetComponent.WidgetDiscoveryMetadata.SettingsSchema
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
  public Summary: BatchDispatchStatusSummary = createEmptySummary();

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

  public get FormattedActiveDebits(): string {
    return FormatWidgetCurrency(this.Summary.TotalActiveDebits, this.Summary.PrimaryCurrencyCode);
  }

  public FormatBatchAmount(item: BatchDispatchItem): string {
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
      const batchFilter = companyIdFilter
        ? `Status NOT IN ('Cancelled', 'Archived') AND CompanyID = '${companyIdFilter}'`
        : `Status NOT IN ('Cancelled', 'Archived')`;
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
            'ErrorMessage',
            'SendAttemptCount',
            'ExternalJournalEntryBatchRef',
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
        this.ErrorMessage = batchResult?.ErrorMessage || 'Unable to load batch dispatch status.';
        this.Summary = createEmptySummary();
        return;
      }

      const batches = (batchResult.Results ?? []) as DispatchStatusBatchRow[];
      const profileResult = canReadProfiles ? results[1] : undefined;
      const profiles = profileResult?.Success
        ? ((profileResult.Results ?? []) as WidgetCompanyCurrencyRow[])
        : [];

      this.Summary = SummarizeBatchDispatchStatus(batches, profiles, this.EffectiveMaxBatches);
    } catch (err) {
      if (requestId !== this.activeRequestId) return;
      this.ErrorMessage = err instanceof Error ? err.message : 'Unable to load batch dispatch status.';
      this.Summary = createEmptySummary();
    } finally {
      if (requestId === this.activeRequestId) {
        this.IsLoading = false;
        this.cdr.markForCheck();
      }
    }
  }

  public OnOpenBatch(item: BatchDispatchItem): void {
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
 * Tree-shaking retention helper so `@RegisterClass(BaseDashboardPart, 'BatchDispatchStatusWidget')`
 * remains active in production esbuild bundles.
 */
export function LoadBatchDispatchStatusWidget(): void {
  void BatchDispatchStatusWidgetComponent;
}
