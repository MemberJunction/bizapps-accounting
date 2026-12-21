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
import type { mjBizAppsAccountingGLAccountEntity } from '@mj-biz-apps/accounting-entities';
import {
  CanReadEntity,
  ENTITY_GL_ACCOUNTS,
  ExtractPrimaryKeyId,
  IsUuid,
  ReadBooleanSetting,
  ReadStringSetting,
  type DashboardWidgetHostProps,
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

/** Registered ClassFactory key for {@link ChartOfAccountsSummaryWidgetComponent}. */
export const CHART_OF_ACCOUNTS_SUMMARY_WIDGET_CLASS = 'ChartOfAccountsSummaryWidget';

const MAX_SAMPLED_ACCOUNTS = 1000;

export type GLAccountTypeValue = mjBizAppsAccountingGLAccountEntity['AccountType'];

const ACCOUNT_TYPE_ORDER: readonly GLAccountTypeValue[] = [
  'Asset',
  'Liability',
  'Equity',
  'Revenue',
  'Expense',
];

/** Projected GL account row loaded via `RunView` (`ResultType: 'simple'`). */
export interface ChartOfAccountsRow {
  ID: string;
  CompanyID: string;
  Company?: string | null;
  Code: string;
  Name: string;
  AccountType: GLAccountTypeValue;
  ParentGLAccountID?: string | null;
  IsActive?: boolean | number | null;
  IsControlAccount?: boolean | number | null;
}

/** Breakdown row for one GL account type. */
export interface AccountTypeSummaryItem {
  AccountType: GLAccountTypeValue;
  ActiveCount: number;
  InactiveCount: number;
  ControlCount: number;
  TotalCount: number;
  SharePercent: number;
  SampleAccountID: string | null;
  Tone: WidgetTone;
  SummaryText: string;
}

/** Aggregate Chart of Accounts summary rendered by {@link ChartOfAccountsSummaryWidgetComponent}. */
export interface ChartOfAccountsSummary {
  HealthTone: 'success' | 'warning';
  BadgeLabel: 'Configured' | 'Empty';
  TotalAccounts: number;
  ActiveAccounts: number;
  InactiveAccounts: number;
  ControlAccounts: number;
  RootAccounts: number;
  ByType: AccountTypeSummaryItem[];
}

function isTruthyFlag(value: boolean | number | null | undefined, defaultValue: boolean): boolean {
  if (value === true || value === 1) return true;
  if (value === false || value === 0) return false;
  return defaultValue;
}

function accountTypeTone(accountType: GLAccountTypeValue): WidgetTone {
  switch (accountType) {
    case 'Asset':
      return 'success';
    case 'Liability':
      return 'warning';
    case 'Equity':
      return 'info';
    case 'Revenue':
      return 'success';
    case 'Expense':
      return 'neutral';
  }
}

/**
 * Pure domain rollup computing Chart of Accounts totals and breakdown across all generated
 * `AccountType` values from `MJ_BizApps_Accounting: GL Accounts`.
 */
export function SummarizeChartOfAccounts(
  accounts: readonly ChartOfAccountsRow[],
  includeInactive: boolean = false,
): ChartOfAccountsSummary {
  let activeAccounts = 0;
  let inactiveAccounts = 0;
  let controlAccounts = 0;
  let rootAccounts = 0;

  const buckets = new Map<
    GLAccountTypeValue,
    { active: number; inactive: number; control: number; sampleId: string | null }
  >();
  for (const type of ACCOUNT_TYPE_ORDER) {
    buckets.set(type, { active: 0, inactive: 0, control: 0, sampleId: null });
  }

  for (const account of accounts) {
    const active = isTruthyFlag(account.IsActive, true);
    const control = isTruthyFlag(account.IsControlAccount, false);
    const isRoot = account.ParentGLAccountID == null || account.ParentGLAccountID.trim().length === 0;

    if (active) {
      activeAccounts += 1;
    } else {
      inactiveAccounts += 1;
    }

    const counted = includeInactive || active;
    if (counted) {
      if (control) controlAccounts += 1;
      if (isRoot) rootAccounts += 1;
    }

    const bucket = buckets.get(account.AccountType);
    if (bucket) {
      if (active) {
        bucket.active += 1;
      } else {
        bucket.inactive += 1;
      }
      if (counted) {
        if (control) bucket.control += 1;
        if (!bucket.sampleId) bucket.sampleId = account.ID;
      }
    }
  }

  const denominator = includeInactive ? activeAccounts + inactiveAccounts : activeAccounts;
  const byType: AccountTypeSummaryItem[] = ACCOUNT_TYPE_ORDER.map((accountType) => {
    const bucket = buckets.get(accountType) ?? { active: 0, inactive: 0, control: 0, sampleId: null };
    const totalCount = includeInactive ? bucket.active + bucket.inactive : bucket.active;
    const sharePercent = denominator > 0 ? Math.round((totalCount / denominator) * 100) : 0;

    const parts = [`${bucket.active} active`];
    if (bucket.control > 0) parts.push(`${bucket.control} control`);
    if (includeInactive && bucket.inactive > 0) parts.push(`${bucket.inactive} inactive`);

    return {
      AccountType: accountType,
      ActiveCount: bucket.active,
      InactiveCount: bucket.inactive,
      ControlCount: bucket.control,
      TotalCount: totalCount,
      SharePercent: sharePercent,
      SampleAccountID: bucket.sampleId,
      Tone: totalCount > 0 ? accountTypeTone(accountType) : 'neutral',
      SummaryText: parts.join(' · '),
    };
  });

  const totalDisplayed = includeInactive ? activeAccounts + inactiveAccounts : activeAccounts;

  return {
    HealthTone: activeAccounts > 0 ? 'success' : 'warning',
    BadgeLabel: activeAccounts > 0 ? 'Configured' : 'Empty',
    TotalAccounts: totalDisplayed,
    ActiveAccounts: activeAccounts,
    InactiveAccounts: inactiveAccounts,
    ControlAccounts: controlAccounts,
    RootAccounts: rootAccounts,
    ByType: byType,
  };
}

function createEmptySummary(): ChartOfAccountsSummary {
  return SummarizeChartOfAccounts([], false);
}

/**
 * Standalone compiled Angular dashboard widget surfacing Chart of Accounts totals,
 * control accounts, and breakdown by account type across Home, Dashboard, and Desktop Widget surfaces.
 */
@RegisterClass(BaseDashboardPart, 'ChartOfAccountsSummaryWidget')
@Component({
  standalone: true,
  selector: 'mj-chart-of-accounts-summary-widget',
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
  templateUrl: './chart-of-accounts-summary-widget.component.html',
  styleUrls: ['./chart-of-accounts-summary-widget.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChartOfAccountsSummaryWidgetComponent
  extends BaseDashboardPart
  implements CompiledWidgetComponentInstance, DashboardWidgetHostProps
{
  public static readonly WidgetDiscoveryMetadata: WidgetDiscoveryMetadata = BuildWidgetDiscoveryFromCompiledClass(
    CHART_OF_ACCOUNTS_SUMMARY_WIDGET_CLASS,
    {
      Name: CHART_OF_ACCOUNTS_SUMMARY_WIDGET_CLASS,
      Title: 'Chart of Accounts Summary',
      Description:
        'Active GL account counts, control accounts, and distribution across Asset, Liability, Equity, Revenue, and Expense.',
      Icon: 'fa-solid fa-sitemap',
      SupportedSurfaces: ['home', 'dashboard', 'desktop-widget'],
      DefaultSizeClass: 'md',
      DefaultColSpan: 6,
      DefaultRowSpan: 2,
      Properties: [
        {
          name: 'companyId',
          type: 'string',
          required: false,
          description: 'Optional Accounting Company Profile UUID to filter GL accounts.',
        },
        {
          name: 'includeInactive',
          type: 'boolean',
          required: false,
          defaultValue: false,
          description: 'Include inactive GL accounts in type counts and totals.',
        },
      ],
      SettingsSchema: {
        type: 'object',
        title: 'Chart of Accounts Summary Settings',
        properties: {
          companyId: {
            type: 'string',
            title: 'Company Filter',
            description: 'Optional Accounting Company Profile UUID override.',
          },
          includeInactive: {
            type: 'boolean',
            title: 'Include Inactive Accounts',
            default: false,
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
  @Input() public IncludeInactive: boolean = false;
  @Output() public UserSettingsChanged: EventEmitter<JsonObject> = new EventEmitter<JsonObject>();

  // ── WidgetHostProps contract implementation ──
  public readonly componentRole = 'widget' as const;

  public get surface(): WidgetSurface {
    return this._widgetHostProps?.surface ?? 'dashboard';
  }

  public get placementId(): string {
    return this._widgetHostProps?.placementId ?? this.Panel?.id ?? CHART_OF_ACCOUNTS_SUMMARY_WIDGET_CLASS;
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
      ChartOfAccountsSummaryWidgetComponent.WidgetDiscoveryMetadata.SettingsSchema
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
  public Summary: ChartOfAccountsSummary = createEmptySummary();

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

  public get EffectiveIncludeInactive(): boolean {
    const settingVal = ReadBooleanSetting(this.userSettings['includeInactive']);
    if (settingVal !== null) return settingVal;
    const panelProps = this.Panel?.config?.['props'];
    if (panelProps && typeof panelProps === 'object' && !Array.isArray(panelProps)) {
      const configured = ReadBooleanSetting((panelProps as WidgetJsonObject)['includeInactive']);
      if (configured !== null) return configured;
    }
    return this.IncludeInactive;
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
    if (!provider || !CanReadEntity(provider, ENTITY_GL_ACCOUNTS)) {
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
      const filter = companyIdFilter ? `CompanyID = '${companyIdFilter}'` : '';

      const results = await rv.RunViews(
        [
          {
            EntityName: ENTITY_GL_ACCOUNTS,
            ExtraFilter: filter,
            Fields: [
              'ID',
              'CompanyID',
              'Company',
              'Code',
              'Name',
              'AccountType',
              'ParentGLAccountID',
              'IsActive',
              'IsControlAccount',
            ],
            OrderBy: 'Code ASC',
            MaxRows: MAX_SAMPLED_ACCOUNTS,
            ResultType: 'simple' as const,
          },
        ],
        provider.CurrentUser,
      );
      if (requestId !== this.activeRequestId) return;

      const accountResult = results[0];
      if (!accountResult?.Success) {
        this.ErrorMessage = accountResult?.ErrorMessage || 'Unable to load chart of accounts summary.';
        this.Summary = createEmptySummary();
        return;
      }

      const accounts = (accountResult.Results ?? []) as ChartOfAccountsRow[];
      this.Summary = SummarizeChartOfAccounts(accounts, this.EffectiveIncludeInactive);
    } catch (err) {
      if (requestId !== this.activeRequestId) return;
      this.ErrorMessage = err instanceof Error ? err.message : 'Unable to load chart of accounts summary.';
      this.Summary = createEmptySummary();
    } finally {
      if (requestId === this.activeRequestId) {
        this.IsLoading = false;
        this.cdr.markForCheck();
      }
    }
  }

  public OnSelectAccountType(item: AccountTypeSummaryItem): void {
    if (item.SampleAccountID) {
      void this.onOpenRecord({
        entityName: ENTITY_GL_ACCOUNTS,
        primaryKey: [{ fieldName: 'ID', value: item.SampleAccountID }],
        openMode: 'default',
      });
      return;
    }
    this.OnOpenOverviewWorkspace();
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
 * Tree-shaking retention helper so `@RegisterClass(BaseDashboardPart, 'ChartOfAccountsSummaryWidget')`
 * remains active in production esbuild bundles.
 */
export function LoadChartOfAccountsSummaryWidget(): void {
  void ChartOfAccountsSummaryWidgetComponent;
}
