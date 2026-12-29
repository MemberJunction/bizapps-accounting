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
import type { mjBizAppsAccountingFinanceExceptionEntity } from '@mj-biz-apps/accounting-entities';
import {
  BuildCurrencyMap,
  CanReadEntity,
  ENTITY_COMPANY_PROFILES,
  ENTITY_FINANCE_EXCEPTIONS,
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

/** Registered ClassFactory key for {@link FinanceExceptionsQueueWidgetComponent}. */
export const FINANCE_EXCEPTIONS_QUEUE_WIDGET_CLASS = 'FinanceExceptionsQueueWidget';

const DEFAULT_MAX_ITEMS = 5;
const MAX_SAMPLED_EXCEPTIONS = 200;

export type FinanceExceptionStatus = mjBizAppsAccountingFinanceExceptionEntity['Status'];

/** Projected finance exception row loaded via `RunView` (`ResultType: 'simple'`). */
export interface FinanceExceptionWidgetRow {
  ID: string;
  CompanyID?: string | null;
  Company?: string | null;
  FinanceExceptionType?: string | null;
  Amount?: number | null;
  ExceptionDate?: Date | string | null;
  DetectedAt?: Date | string | null;
  Summary?: string | null;
  Status: FinanceExceptionStatus;
}

/** Display row for one finance exception. */
export interface FinanceExceptionItem {
  ExceptionID: string;
  ExceptionType: string;
  CompanyName: string;
  Summary: string;
  Status: FinanceExceptionStatus;
  Tone: WidgetTone;
  ExceptionDay: string | null;
  Amount: number;
  CurrencyCode: string;
  MetaText: string;
}

/** Summary model rendered by {@link FinanceExceptionsQueueWidgetComponent}. */
export interface FinanceExceptionsSummary {
  HealthTone: 'success' | 'warning' | 'error';
  BadgeLabel: 'Clear' | 'Under Review' | 'Open';
  OpenCount: number;
  ReviewedCount: number;
  CorrectedCount: number;
  OpenExposureAmount: number;
  PrimaryCurrencyCode: string;
  Items: FinanceExceptionItem[];
}

function exceptionRank(status: FinanceExceptionStatus): number {
  switch (status) {
    case 'Open':
      return 0;
    case 'Reviewed':
      return 1;
    case 'Corrected':
      return 2;
  }
}

function exceptionTone(status: FinanceExceptionStatus): WidgetTone {
  switch (status) {
    case 'Open':
      return 'error';
    case 'Reviewed':
      return 'warning';
    case 'Corrected':
      return 'success';
  }
}

/**
 * Pure domain rollup computing open/reviewed/corrected finance exception counts and exposure
 * from `MJ_BizApps_Accounting: Finance Exceptions`.
 */
export function SummarizeFinanceExceptions(
  exceptions: readonly FinanceExceptionWidgetRow[],
  profiles: readonly WidgetCompanyCurrencyRow[],
  maxItems: number = DEFAULT_MAX_ITEMS,
): FinanceExceptionsSummary {
  const cappedMax = Math.max(1, Math.floor(maxItems));
  const currencyMap = BuildCurrencyMap(profiles);

  let openCount = 0;
  let reviewedCount = 0;
  let correctedCount = 0;
  let openExposureAmount = 0;

  const ranked: Array<{ item: FinanceExceptionItem; detectedMs: number }> = [];

  for (const row of exceptions) {
    const amount = ToFiniteAmount(row.Amount);
    switch (row.Status) {
      case 'Open':
        openCount += 1;
        openExposureAmount += amount;
        break;
      case 'Reviewed':
        reviewedCount += 1;
        break;
      case 'Corrected':
        correctedCount += 1;
        break;
    }

    const exceptionType = row.FinanceExceptionType?.trim() || 'Finance Exception';
    const companyName = row.Company?.trim() || 'Accounting Entity';
    const exceptionDay = NormalizeWidgetCalendarDay(row.ExceptionDate);
    const metaParts = [companyName, exceptionType];
    if (exceptionDay) metaParts.push(exceptionDay);

    ranked.push({
      item: {
        ExceptionID: row.ID,
        ExceptionType: exceptionType,
        CompanyName: companyName,
        Summary: row.Summary?.trim() || exceptionType,
        Status: row.Status,
        Tone: exceptionTone(row.Status),
        ExceptionDay: exceptionDay,
        Amount: amount,
        CurrencyCode: ResolveCurrencyCode(currencyMap, row.CompanyID),
        MetaText: metaParts.join(' · '),
      },
      detectedMs: ToTimestampMs(row.DetectedAt ?? row.ExceptionDate),
    });
  }

  ranked.sort((a, b) => {
    const rankDiff = exceptionRank(a.item.Status) - exceptionRank(b.item.Status);
    if (rankDiff !== 0) return rankDiff;
    const dayA = a.item.ExceptionDay ?? '9999-99-99';
    const dayB = b.item.ExceptionDay ?? '9999-99-99';
    if (dayA !== dayB) return dayA.localeCompare(dayB);
    return b.detectedMs - a.detectedMs;
  });

  const ordered = ranked.map((r) => r.item);

  let healthTone: FinanceExceptionsSummary['HealthTone'] = 'success';
  let badgeLabel: FinanceExceptionsSummary['BadgeLabel'] = 'Clear';
  if (openCount > 0) {
    healthTone = 'error';
    badgeLabel = 'Open';
  } else if (reviewedCount > 0) {
    healthTone = 'warning';
    badgeLabel = 'Under Review';
  }

  return {
    HealthTone: healthTone,
    BadgeLabel: badgeLabel,
    OpenCount: openCount,
    ReviewedCount: reviewedCount,
    CorrectedCount: correctedCount,
    OpenExposureAmount: openExposureAmount,
    PrimaryCurrencyCode: ordered[0]?.CurrencyCode || 'USD',
    Items: ordered.slice(0, cappedMax),
  };
}

function createEmptySummary(): FinanceExceptionsSummary {
  return {
    HealthTone: 'success',
    BadgeLabel: 'Clear',
    OpenCount: 0,
    ReviewedCount: 0,
    CorrectedCount: 0,
    OpenExposureAmount: 0,
    PrimaryCurrencyCode: 'USD',
    Items: [],
  };
}

/**
 * Standalone compiled Angular dashboard widget surfacing open finance exceptions,
 * exposure totals, and review progress across Home, Dashboard, and Desktop Widget surfaces.
 */
@RegisterClass(BaseDashboardPart, 'FinanceExceptionsQueueWidget')
@Component({
  standalone: true,
  selector: 'mj-finance-exceptions-queue-widget',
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
  templateUrl: './finance-exceptions-queue-widget.component.html',
  styleUrls: ['./finance-exceptions-queue-widget.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FinanceExceptionsQueueWidgetComponent
  extends BaseDashboardPart
  implements CompiledWidgetComponentInstance, DashboardWidgetHostProps
{
  public static readonly WidgetDiscoveryMetadata: WidgetDiscoveryMetadata = BuildWidgetDiscoveryFromCompiledClass(
    FINANCE_EXCEPTIONS_QUEUE_WIDGET_CLASS,
    {
      Name: FINANCE_EXCEPTIONS_QUEUE_WIDGET_CLASS,
      Title: 'Finance Exceptions',
      Description:
        'Open and reviewed finance exceptions with monetary exposure and click-through to resolve.',
      Icon: 'fa-solid fa-triangle-exclamation',
      SupportedSurfaces: ['home', 'dashboard', 'desktop-widget'],
      DefaultSizeClass: 'md',
      DefaultColSpan: 6,
      DefaultRowSpan: 2,
      Properties: [
        {
          name: 'companyId',
          type: 'string',
          required: false,
          description: 'Optional Accounting Company Profile UUID to filter exceptions.',
        },
        {
          name: 'maxItems',
          type: 'number',
          required: false,
          defaultValue: DEFAULT_MAX_ITEMS,
          description: 'Maximum number of exceptions shown.',
        },
      ],
      SettingsSchema: {
        type: 'object',
        title: 'Finance Exceptions Settings',
        properties: {
          companyId: {
            type: 'string',
            title: 'Company Filter',
            description: 'Optional Accounting Company Profile UUID override.',
          },
          maxItems: {
            type: 'integer',
            title: 'Maximum Exceptions Shown',
            minimum: 1,
            maximum: 20,
            default: DEFAULT_MAX_ITEMS,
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
  @Input() public MaxItems: number = DEFAULT_MAX_ITEMS;
  @Output() public UserSettingsChanged: EventEmitter<JsonObject> = new EventEmitter<JsonObject>();

  // ── WidgetHostProps contract implementation ──
  public readonly componentRole = 'widget' as const;

  public get surface(): WidgetSurface {
    return this._widgetHostProps?.surface ?? 'dashboard';
  }

  public get placementId(): string {
    return this._widgetHostProps?.placementId ?? this.Panel?.id ?? FINANCE_EXCEPTIONS_QUEUE_WIDGET_CLASS;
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
      FinanceExceptionsQueueWidgetComponent.WidgetDiscoveryMetadata.SettingsSchema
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
  public Summary: FinanceExceptionsSummary = createEmptySummary();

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

  public get EffectiveMaxItems(): number {
    const settingVal = ReadIntegerSetting(this.userSettings['maxItems']);
    if (settingVal !== null) return settingVal;
    const panelProps = this.Panel?.config?.['props'];
    if (panelProps && typeof panelProps === 'object' && !Array.isArray(panelProps)) {
      const configured = ReadIntegerSetting((panelProps as WidgetJsonObject)['maxItems']);
      if (configured !== null) return configured;
    }
    return Math.max(1, Math.floor(this.MaxItems));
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

  public get FormattedOpenExposure(): string {
    return FormatWidgetCurrency(this.Summary.OpenExposureAmount, this.Summary.PrimaryCurrencyCode);
  }

  public FormatExceptionAmount(item: FinanceExceptionItem): string {
    return FormatWidgetCurrency(item.Amount, item.CurrencyCode);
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
    if (!provider || !CanReadEntity(provider, ENTITY_FINANCE_EXCEPTIONS)) {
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
      const exceptionFilter = companyIdFilter ? `CompanyID = '${companyIdFilter}'` : '';
      const canReadProfiles = CanReadEntity(provider, ENTITY_COMPANY_PROFILES);

      const queries = [
        {
          EntityName: ENTITY_FINANCE_EXCEPTIONS,
          ExtraFilter: exceptionFilter,
          Fields: [
            'ID',
            'CompanyID',
            'Company',
            'FinanceExceptionType',
            'Amount',
            'ExceptionDate',
            'DetectedAt',
            'Summary',
            'Status',
          ],
          OrderBy: 'ExceptionDate ASC, DetectedAt DESC',
          MaxRows: MAX_SAMPLED_EXCEPTIONS,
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

      const exceptionResult = results[0];
      if (!exceptionResult?.Success) {
        this.ErrorMessage = exceptionResult?.ErrorMessage || 'Unable to load finance exceptions.';
        this.Summary = createEmptySummary();
        return;
      }

      const exceptions = (exceptionResult.Results ?? []) as FinanceExceptionWidgetRow[];
      const profileResult = canReadProfiles ? results[1] : undefined;
      const profiles = profileResult?.Success
        ? ((profileResult.Results ?? []) as WidgetCompanyCurrencyRow[])
        : [];

      this.Summary = SummarizeFinanceExceptions(exceptions, profiles, this.EffectiveMaxItems);
    } catch (err) {
      if (requestId !== this.activeRequestId) return;
      this.ErrorMessage = err instanceof Error ? err.message : 'Unable to load finance exceptions.';
      this.Summary = createEmptySummary();
    } finally {
      if (requestId === this.activeRequestId) {
        this.IsLoading = false;
        this.cdr.markForCheck();
      }
    }
  }

  public OnOpenException(item: FinanceExceptionItem): void {
    void this.onOpenRecord({
      entityName: ENTITY_FINANCE_EXCEPTIONS,
      primaryKey: [{ fieldName: 'ID', value: item.ExceptionID }],
      openMode: 'default',
    });
  }

  public OnOpenOverviewWorkspace(): void {
    if (this.Panel && this.NavigationRequested.observers.length > 0) {
      this.RequestOpenNavItem('Overview');
      return;
    }
    if (this.navigationService) {
      void this.navigationService.OpenNavItemByName('Overview');
    }
  }
}

/**
 * Tree-shaking retention helper so `@RegisterClass(BaseDashboardPart, 'FinanceExceptionsQueueWidget')`
 * remains active in production esbuild bundles.
 */
export function LoadFinanceExceptionsQueueWidget(): void {
  void FinanceExceptionsQueueWidgetComponent;
}
