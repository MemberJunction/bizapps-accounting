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
import type { mjBizAppsAccountingJournalEntryEntity } from '@mj-biz-apps/accounting-entities';
import {
  BuildCurrencyMap,
  CanReadEntity,
  ENTITY_COMPANY_PROFILES,
  ENTITY_JOURNAL_ENTRIES,
  ExtractPrimaryKeyId,
  FormatWidgetCurrency,
  IsUuid,
  NormalizeWidgetCalendarDay,
  ReadBooleanSetting,
  ReadIntegerSetting,
  ReadStringSetting,
  ResolveCurrencyCode,
  ToFiniteAmount,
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

/** Registered ClassFactory key for {@link JournalEntryApprovalsQueueWidgetComponent}. */
export const JOURNAL_ENTRY_APPROVALS_QUEUE_WIDGET_CLASS = 'JournalEntryApprovalsQueueWidget';

const DEFAULT_MAX_ITEMS = 5;
const MAX_SAMPLED_ENTRIES = 200;

export type ApprovalEntryStatus = mjBizAppsAccountingJournalEntryEntity['Status'];
export type ApprovalRiskBand = NonNullable<mjBizAppsAccountingJournalEntryEntity['PredictedAnomalyRiskBand']>;

/** Projected journal entry row loaded via `RunView` (`ResultType: 'simple'`). */
export interface ApprovalQueueEntryRow {
  ID: string;
  EntryNumber: string;
  CompanyID: string;
  Company?: string | null;
  EffectiveDate?: Date | string | null;
  EntryType?: string | null;
  Status: ApprovalEntryStatus;
  Description?: string | null;
  TotalDebitAmount?: number | null;
  LineCount?: number | null;
  PredictedAnomalyRiskBand?: ApprovalRiskBand | null;
}

/** Display row for one journal entry awaiting review. */
export interface ApprovalQueueItem {
  EntryID: string;
  EntryNumber: string;
  CompanyName: string;
  EntryType: string;
  EffectiveDay: string | null;
  Description: string;
  Amount: number;
  CurrencyCode: string;
  LineCount: number;
  RiskBand: ApprovalRiskBand | null;
  Tone: WidgetTone;
  StatusLabel: 'Critical Risk' | 'High Risk' | 'Manual Review' | 'Pending';
  SummaryText: string;
}

/** Summary model rendered by {@link JournalEntryApprovalsQueueWidgetComponent}. */
export interface JournalEntryApprovalsSummary {
  HealthTone: 'success' | 'warning' | 'error';
  BadgeLabel: 'Clear' | 'Review Queue' | 'High Risk';
  TotalPendingCount: number;
  ManualPendingCount: number;
  HighRiskCount: number;
  TotalAmount: number;
  PrimaryCurrencyCode: string;
  Items: ApprovalQueueItem[];
}

export interface SummarizeApprovalsOptions {
  manualOnly?: boolean;
  maxItems?: number;
}

function isHighRisk(band: ApprovalRiskBand | null | undefined): boolean {
  return band === 'Critical' || band === 'High';
}

function riskRank(band: ApprovalRiskBand | null | undefined): number {
  switch (band) {
    case 'Critical':
      return 0;
    case 'High':
      return 1;
    case 'Medium':
      return 2;
    case 'Low':
      return 3;
    default:
      return 4;
  }
}

/**
 * Pure domain rollup computing the pending journal entry review/approval queue
 * from `MJ_BizApps_Accounting: Journal Entries`.
 */
export function SummarizeApprovalsQueue(
  entries: readonly ApprovalQueueEntryRow[],
  profiles: readonly WidgetCompanyCurrencyRow[],
  options: SummarizeApprovalsOptions = {},
): JournalEntryApprovalsSummary {
  const manualOnly = options.manualOnly ?? true;
  const maxItems = Math.max(1, Math.floor(options.maxItems ?? DEFAULT_MAX_ITEMS));
  const currencyMap = BuildCurrencyMap(profiles);

  const pendingEntries = entries.filter((e) => e.Status === 'Pending');
  const manualEntries = pendingEntries.filter((e) => (e.EntryType ?? '').trim() === 'Manual');
  const scoped = manualOnly ? manualEntries : pendingEntries;

  const items: ApprovalQueueItem[] = scoped.map((entry) => {
    const entryType = entry.EntryType?.trim() || 'Standard';
    const effectiveDay = NormalizeWidgetCalendarDay(entry.EffectiveDate);
    const riskBand = entry.PredictedAnomalyRiskBand ?? null;
    const isManual = entryType === 'Manual';
    const currencyCode = ResolveCurrencyCode(currencyMap, entry.CompanyID);
    const companyName = entry.Company?.trim() || 'Accounting Entity';

    let tone: WidgetTone = 'info';
    let statusLabel: ApprovalQueueItem['StatusLabel'] = 'Pending';
    if (riskBand === 'Critical') {
      tone = 'error';
      statusLabel = 'Critical Risk';
    } else if (riskBand === 'High') {
      tone = 'error';
      statusLabel = 'High Risk';
    } else if (isManual) {
      tone = 'warning';
      statusLabel = 'Manual Review';
    }

    const parts = [companyName, entryType];
    if (effectiveDay) {
      parts.push(`Eff. ${effectiveDay}`);
    }

    return {
      EntryID: entry.ID,
      EntryNumber: entry.EntryNumber,
      CompanyName: companyName,
      EntryType: entryType,
      EffectiveDay: effectiveDay,
      Description: entry.Description?.trim() || entry.EntryNumber,
      Amount: ToFiniteAmount(entry.TotalDebitAmount),
      CurrencyCode: currencyCode,
      LineCount: ToFiniteAmount(entry.LineCount),
      RiskBand: riskBand,
      Tone: tone,
      StatusLabel: statusLabel,
      SummaryText: parts.join(' · '),
    };
  });

  items.sort((a, b) => {
    const riskDiff = riskRank(a.RiskBand) - riskRank(b.RiskBand);
    if (riskDiff !== 0) return riskDiff;
    const dayA = a.EffectiveDay ?? '9999-99-99';
    const dayB = b.EffectiveDay ?? '9999-99-99';
    if (dayA !== dayB) return dayA.localeCompare(dayB);
    return a.EntryNumber.localeCompare(b.EntryNumber);
  });

  const highRiskCount = items.filter((item) => isHighRisk(item.RiskBand)).length;
  const totalAmount = items.reduce((sum, item) => sum + item.Amount, 0);

  let healthTone: JournalEntryApprovalsSummary['HealthTone'] = 'success';
  let badgeLabel: JournalEntryApprovalsSummary['BadgeLabel'] = 'Clear';
  if (highRiskCount > 0) {
    healthTone = 'error';
    badgeLabel = 'High Risk';
  } else if (items.length > 0) {
    healthTone = 'warning';
    badgeLabel = 'Review Queue';
  }

  return {
    HealthTone: healthTone,
    BadgeLabel: badgeLabel,
    TotalPendingCount: pendingEntries.length,
    ManualPendingCount: manualEntries.length,
    HighRiskCount: highRiskCount,
    TotalAmount: totalAmount,
    PrimaryCurrencyCode: items[0]?.CurrencyCode || 'USD',
    Items: items.slice(0, maxItems),
  };
}

function createEmptySummary(): JournalEntryApprovalsSummary {
  return {
    HealthTone: 'success',
    BadgeLabel: 'Clear',
    TotalPendingCount: 0,
    ManualPendingCount: 0,
    HighRiskCount: 0,
    TotalAmount: 0,
    PrimaryCurrencyCode: 'USD',
    Items: [],
  };
}

/**
 * Standalone compiled Angular dashboard widget surfacing the pending journal entry review queue,
 * highlighting manual entries and anomaly-risk bands across Home, Dashboard, and Desktop Widget surfaces.
 */
@RegisterClass(BaseDashboardPart, 'JournalEntryApprovalsQueueWidget')
@Component({
  standalone: true,
  selector: 'mj-journal-entry-approvals-queue-widget',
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
  templateUrl: './journal-entry-approvals-queue-widget.component.html',
  styleUrls: ['./journal-entry-approvals-queue-widget.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class JournalEntryApprovalsQueueWidgetComponent
  extends BaseDashboardPart
  implements CompiledWidgetComponentInstance, DashboardWidgetHostProps
{
  public static readonly WidgetDiscoveryMetadata: WidgetDiscoveryMetadata = BuildWidgetDiscoveryFromCompiledClass(
    JOURNAL_ENTRY_APPROVALS_QUEUE_WIDGET_CLASS,
    {
      Name: JOURNAL_ENTRY_APPROVALS_QUEUE_WIDGET_CLASS,
      Title: 'Journal Entry Approvals',
      Description:
        'Pending manual and flagged journal entries awaiting review, ranked by anomaly risk and effective date.',
      Icon: 'fa-solid fa-user-check',
      SupportedSurfaces: ['home', 'dashboard', 'desktop-widget'],
      DefaultSizeClass: 'md',
      DefaultColSpan: 6,
      DefaultRowSpan: 2,
      Properties: [
        {
          name: 'companyId',
          type: 'string',
          required: false,
          description: 'Optional Accounting Company Profile UUID to filter the review queue.',
        },
        {
          name: 'maxItems',
          type: 'number',
          required: false,
          defaultValue: DEFAULT_MAX_ITEMS,
          description: 'Maximum number of journal entries shown in the queue.',
        },
        {
          name: 'manualOnly',
          type: 'boolean',
          required: false,
          defaultValue: true,
          description: 'When true, shows only manual pending entries matching the Approvals inbox.',
        },
      ],
      SettingsSchema: {
        type: 'object',
        title: 'Journal Entry Approvals Settings',
        properties: {
          companyId: {
            type: 'string',
            title: 'Company Filter',
            description: 'Optional Accounting Company Profile UUID override.',
          },
          maxItems: {
            type: 'integer',
            title: 'Maximum Entries Shown',
            minimum: 1,
            maximum: 20,
            default: DEFAULT_MAX_ITEMS,
          },
          manualOnly: {
            type: 'boolean',
            title: 'Manual Entries Only',
            default: true,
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
  @Input() public ManualOnly: boolean = true;
  @Output() public UserSettingsChanged: EventEmitter<JsonObject> = new EventEmitter<JsonObject>();

  // ── WidgetHostProps contract implementation ──
  public readonly componentRole = 'widget' as const;

  public get surface(): WidgetSurface {
    return this._widgetHostProps?.surface ?? 'dashboard';
  }

  public get placementId(): string {
    return this._widgetHostProps?.placementId ?? this.Panel?.id ?? JOURNAL_ENTRY_APPROVALS_QUEUE_WIDGET_CLASS;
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
      JournalEntryApprovalsQueueWidgetComponent.WidgetDiscoveryMetadata.SettingsSchema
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
  public Summary: JournalEntryApprovalsSummary = createEmptySummary();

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

  public get EffectiveManualOnly(): boolean {
    const settingVal = ReadBooleanSetting(this.userSettings['manualOnly']);
    if (settingVal !== null) return settingVal;
    const panelProps = this.Panel?.config?.['props'];
    if (panelProps && typeof panelProps === 'object' && !Array.isArray(panelProps)) {
      const configured = ReadBooleanSetting((panelProps as WidgetJsonObject)['manualOnly']);
      if (configured !== null) return configured;
    }
    return this.ManualOnly;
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

  public get FormattedQueueAmount(): string {
    return FormatWidgetCurrency(this.Summary.TotalAmount, this.Summary.PrimaryCurrencyCode);
  }

  public FormatItemAmount(item: ApprovalQueueItem): string {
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
    if (!provider || !CanReadEntity(provider, ENTITY_JOURNAL_ENTRIES)) {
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
      const entryFilter = companyIdFilter
        ? `Status = 'Pending' AND CompanyID = '${companyIdFilter}'`
        : `Status = 'Pending'`;
      const canReadProfiles = CanReadEntity(provider, ENTITY_COMPANY_PROFILES);

      const queries = [
        {
          EntityName: ENTITY_JOURNAL_ENTRIES,
          ExtraFilter: entryFilter,
          Fields: [
            'ID',
            'EntryNumber',
            'CompanyID',
            'Company',
            'EffectiveDate',
            'EntryType',
            'Status',
            'Description',
            'TotalDebitAmount',
            'LineCount',
            'PredictedAnomalyRiskBand',
          ],
          OrderBy: 'EffectiveDate ASC, EntryNumber ASC',
          MaxRows: MAX_SAMPLED_ENTRIES,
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

      const entryResult = results[0];
      if (!entryResult?.Success) {
        this.ErrorMessage = entryResult?.ErrorMessage || 'Unable to load journal entry approvals queue.';
        this.Summary = createEmptySummary();
        return;
      }

      const entries = (entryResult.Results ?? []) as ApprovalQueueEntryRow[];
      const profileResult = canReadProfiles ? results[1] : undefined;
      const profiles = profileResult?.Success
        ? ((profileResult.Results ?? []) as WidgetCompanyCurrencyRow[])
        : [];

      this.Summary = SummarizeApprovalsQueue(entries, profiles, {
        manualOnly: this.EffectiveManualOnly,
        maxItems: this.EffectiveMaxItems,
      });
    } catch (err) {
      if (requestId !== this.activeRequestId) return;
      this.ErrorMessage = err instanceof Error ? err.message : 'Unable to load journal entry approvals queue.';
      this.Summary = createEmptySummary();
    } finally {
      if (requestId === this.activeRequestId) {
        this.IsLoading = false;
        this.cdr.markForCheck();
      }
    }
  }

  public OnOpenEntry(item: ApprovalQueueItem): void {
    void this.onOpenRecord({
      entityName: ENTITY_JOURNAL_ENTRIES,
      primaryKey: [{ fieldName: 'ID', value: item.EntryID }],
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
 * Tree-shaking retention helper so `@RegisterClass(BaseDashboardPart, 'JournalEntryApprovalsQueueWidget')`
 * remains active in production esbuild bundles.
 */
export function LoadJournalEntryApprovalsQueueWidget(): void {
  void JournalEntryApprovalsQueueWidgetComponent;
}
