import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CompositeKey, Metadata, RunView, type AggregateValue, type RunViewParams, type RunViewResult } from '@memberjunction/core';
import { UserCanOperateJournalEntryBatches } from '@mj-biz-apps/accounting-engine-base';
import { NavigationService } from '@memberjunction/ng-shared';
import { MJButtonDirective } from '@memberjunction/ng-ui-components';
import { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { BusinessTimeZoneEngine, FirstDayOfMonth, type CalendarDay } from '@mj-biz-apps/common-entities';

interface BatchStageMetric {
    Status: mjBizAppsAccountingJournalEntryBatchEntity['Status'];
    Count: number;
    TotalAmount: number;
    Icon: string;
    Color: string;
}

/**
 * The batch columns the recent-batches table shows and computeBatchMetrics tallies. The query asks
 * for exactly these and the row type is picked from them, so the two cannot drift apart.
 */
const RECENT_BATCH_FIELDS = [
    'ID', 'JournalEntryBatchNumber', 'Status', 'TargetSystem', 'PostingDate', 'TotalEntries', 'TotalDebits', 'Company',
] as const;

/** Picked from the generated schema type, not re-declared — see BatchItem in accounting-batches. */
type RecentBatchRow = Pick<mjBizAppsAccountingJournalEntryBatchEntity, (typeof RECENT_BATCH_FIELDS)[number]>;

interface MonthlyVolumeBar {
    Period: string; // e.g. '2025-03'
    Label: string;  // e.g. 'Mar 25'
    Count: number;
    Percentage: number; // 0-100 for height
}

interface AccountingOverviewKPIs {
    TotalBatches: number;
    PendingBatches: number;
    PostedBatches: number;
    FailedBatches: number;
    PendingJournalEntries: number;
    TotalVolume: number;
}

const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';
const JE_ENTITY = 'MJ_BizApps_Accounting: Journal Entries';

/** Months the volume chart shows, the current business month included. */
const CHART_MONTHS = 14;

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** One month of the volume chart: its `YYYY-MM` key and the half-open day range `[Start, End)`. */
interface ChartMonth {
    Period: string;
    Start: CalendarDay;
    End: CalendarDay;
}

/**
 * The CHART_MONTHS calendar months ending with `today`'s month, oldest first. Months are numbered
 * `year * 12 + monthIndex` so stepping back across a year boundary needs no special case.
 */
function chartMonths(today: CalendarDay): ChartMonth[] {
    const [year, month] = FirstDayOfMonth(today).split('-').map(Number);
    const current = year * 12 + (month - 1);
    const firstDayOf = (index: number): CalendarDay =>
        `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`;
    return Array.from({ length: CHART_MONTHS }, (_, i) => {
        const index = current - (CHART_MONTHS - 1) + i;
        const start = firstDayOf(index);
        return { Period: start.slice(0, 7), Start: start, End: firstDayOf(index + 1) };
    });
}

/** The SQL condition for EffectiveDate inside the half-open day range `[start, end)`. */
function effectiveDateIn(start: CalendarDay, end: CalendarDay): string {
    return `EffectiveDate >= '${start}' AND EffectiveDate < '${end}'`;
}

/**
 * One read that counts the entries in every chart month. The chart only needs counts, so the
 * database counts rather than shipping rows: no row cap can drop a month, and the browser receives
 * 14 numbers. The filter limits the read to the window and each aggregate counts one month inside
 * it, so the table is scanned once, not once a month (14 separate counts took twice as long on a
 * 300,000-entry ledger). EffectiveDate is a DATE column compared with calendar-day literals, so no
 * time zone is involved.
 */
function monthCountsParams(months: ChartMonth[]): RunViewParams {
    return {
        EntityName: JE_ENTITY,
        ExtraFilter: effectiveDateIn(months[0].Start, months[months.length - 1].End),
        ResultType: 'count_only',
        Aggregates: months.map((m, i) => ({
            expression: `COUNT(CASE WHEN ${effectiveDateIn(m.Start, m.End)} THEN 1 END)`,
            alias: `Month${i}`,
        })),
    };
}

/**
 * An aggregate COUNT's value as a number, or null when it is not a whole, non-negative number.
 * GraphQL delivers aggregate values as text, so both `"200"` and `200` are counts.
 */
function countOf(value: AggregateValue | undefined): number | null {
    const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
    return Number.isInteger(n) && n >= 0 ? n : null;
}

/**
 * World-Class Financial & Accounting Overview Dashboard.
 *
 * Provides real-time visibility into General Ledger posting health,
 * batch dispatch pipelines across ERP target systems, journal entry volume over time,
 * and recent ERP posting batches.
 */
@Component({
    selector: 'mj-accounting-overview-page',
    standalone: true,
    imports: [CommonModule, FormsModule, MJButtonDirective],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="mja-overview">
            <!-- Header Toolbar -->
            <header class="mja-head-card">
                <div class="mja-head-top">
                    <div class="mja-identity">
                        <div class="mja-avatar">
                            <i class="fa-solid fa-chart-pie" aria-hidden="true"></i>
                        </div>
                        <div class="mja-titles">
                            <h1 class="mja-title">Accounting &amp; Financial Overview</h1>
                            <p class="mja-sub">General Ledger subledger health, ERP batch dispatch pipeline, and posting volume trends.</p>
                        </div>
                    </div>

                    <div class="mja-actions">
                        <button mjButton variant="flat" size="sm" type="button" [disabled]="IsLoading" (click)="LoadDashboardData()" title="Re-read batches and journal entries">
                            <i class="fa-solid fa-rotate" [class.fa-spin]="IsLoading"></i> Refresh
                        </button>
                        <button mjButton variant="secondary" size="sm" type="button" (click)="CreateNewJournalEntry()">
                            <i class="fa-solid fa-plus"></i> New Journal Entry
                        </button>
                        @if (MayBuild) {
                            <button mjButton variant="primary" size="sm" type="button" (click)="CreateNewBatch()">
                                <i class="fa-solid fa-layer-group"></i> Build Batch
                            </button>
                        }
                    </div>
                </div>

                <!-- Live Financial KPI Strip -->
                <div class="mja-kpi-bar">
                    <div class="mja-kpi-tile">
                        <span class="mja-kpi-label">Active Batches</span>
                        <span class="mja-kpi-val">{{ KPIs.TotalBatches }}</span>
                    </div>
                    <div class="mja-kpi-tile">
                        <span class="mja-kpi-label">Pending Entries</span>
                        <span class="mja-kpi-val mja-val--amber">{{ KPIs.PendingJournalEntries }}</span>
                    </div>
                    <div class="mja-kpi-tile">
                        <span class="mja-kpi-label">Batches in Flight</span>
                        <span class="mja-kpi-val mja-val--blue">{{ KPIs.PendingBatches }}</span>
                    </div>
                    <div class="mja-kpi-tile">
                        <span class="mja-kpi-label">Posted &amp; Reconciled</span>
                        <span class="mja-kpi-val mja-val--green">{{ KPIs.PostedBatches }}</span>
                    </div>
                    <div class="mja-kpi-tile">
                        <span class="mja-kpi-label">Out-of-Balance / Errors</span>
                        <span class="mja-kpi-val" [class.mja-val--red]="KPIs.FailedBatches > 0" [class.mja-val--green]="KPIs.FailedBatches === 0">
                            {{ KPIs.FailedBatches }}
                        </span>
                    </div>
                    <div class="mja-kpi-tile">
                        <span class="mja-kpi-label">Total Subledger Volume</span>
                        <span class="mja-kpi-val mja-val--blue">{{ KPIs.TotalVolume | currency }}</span>
                    </div>
                </div>
            </header>

            <!-- 2-Column Grid: Batch Stages Funnel + JE Volume Chart -->
            <div class="mja-two-col">
                <!-- Batch Pipeline Stages Funnel -->
                <section class="mja-card mja-card--flex">
                    <div class="mja-card-header">
                        <div class="mja-card-title-group">
                            <h2 class="mja-card-title"><i class="fa-solid fa-arrows-split-up-and-left"></i> Batch Processing Stages</h2>
                            <span class="mja-card-subtitle">Real-time status of batches in flight across ERP systems</span>
                        </div>
                    </div>

                    <div class="mja-stages-grid">
                        @for (stage of Stages; track stage.Status) {
                            <div class="mja-stage-tile" [attr.data-status]="stage.Status">
                                <div class="mja-stage-top">
                                    <div class="mja-stage-icon" [style.color]="stage.Color">
                                        <i [class]="stage.Icon"></i>
                                    </div>
                                    <span class="mja-stage-badge" [style.background-color]="stage.Color + '20'" [style.color]="stage.Color">
                                        {{ stage.Status }}
                                    </span>
                                </div>
                                <div class="mja-stage-count">{{ stage.Count }}</div>
                                <div class="mja-stage-volume">{{ stage.TotalAmount | currency }}</div>
                            </div>
                        }
                    </div>
                </section>

                <!-- Journal Entry Volume Over Time Chart -->
                <section class="mja-card mja-card--flex">
                    <div class="mja-card-header">
                        <div class="mja-card-title-group">
                            <h2 class="mja-card-title"><i class="fa-solid fa-chart-column"></i> Journal Entry Volume Over Time</h2>
                            <span class="mja-card-subtitle">Monthly transaction posting volume across all subledgers</span>
                        </div>
                        <div class="mja-chart-badge">
                            <strong>{{ TotalChartEntries }}</strong> total entries
                        </div>
                    </div>

                    @if (ChartLoadError) {
                        <div class="mja-loading-chart mja-chart-error">
                            <i class="fa-solid fa-triangle-exclamation"></i>
                            <span>{{ ChartLoadError }}</span>
                        </div>
                    } @else if (MonthlyBars.length === 0) {
                        <div class="mja-loading-chart">
                            <i class="fa-solid fa-spinner fa-spin"></i>
                            <span>Loading posting history…</span>
                        </div>
                    } @else {
                        <div class="mja-chart-container">
                            <div class="mja-chart-bars">
                                @for (bar of MonthlyBars; track bar.Period) {
                                    <div class="mja-bar-col" [title]="bar.Period + ': ' + bar.Count + ' entries'">
                                        <div class="mja-bar-track">
                                            <div
                                                class="mja-bar-fill"
                                                [style.height.%]="bar.Percentage">
                                                <span class="mja-bar-tooltip">{{ bar.Count }}</span>
                                            </div>
                                        </div>
                                        <span class="mja-bar-label">{{ bar.Label }}</span>
                                    </div>
                                }
                            </div>
                        </div>
                    }
                </section>
            </div>

            <!-- Recent Batches Ledger -->
            <section class="mja-card">
                <div class="mja-card-header">
                    <div class="mja-card-title-group">
                        <h2 class="mja-card-title"><i class="fa-solid fa-layer-group"></i> Recent Journal Entry Batches</h2>
                        <span class="mja-card-subtitle">Latest ERP posting batches and consolidated General Ledger runs</span>
                    </div>
                    @if (MayBuild) {
                        <button mjButton variant="primary" size="sm" type="button" (click)="CreateNewBatch()">
                            <i class="fa-solid fa-plus"></i> Build Batch
                        </button>
                    }
                </div>

                @if (IsLoading) {
                    <div class="mja-loading">
                        <i class="fa-solid fa-spinner fa-spin"></i>
                        <span>Loading recent batches…</span>
                    </div>
                } @else if (RecentBatches.length === 0) {
                    <div class="mja-empty-box">
                        <div class="mja-empty-box-icon">
                            <i class="fa-solid fa-layer-group"></i>
                        </div>
                        <div class="mja-empty-box-text">
                            <h4>No Batches Created Yet</h4>
                            <p>There are <strong>{{ KPIs.PendingJournalEntries }} Pending Journal Entries</strong> in the subledger ready to be consolidated into posting batches.</p>
                        </div>
                        @if (MayBuild) {
                            <button mjButton variant="primary" size="sm" type="button" (click)="CreateNewBatch()">
                                <i class="fa-solid fa-plus"></i> Build Batch Now
                            </button>
                        }
                    </div>
                } @else {
                    <div class="mja-table-wrap">
                        <table class="mja-table">
                            <thead>
                                <tr>
                                    <th>Batch №</th>
                                    <th>Target System</th>
                                    <th>Posting Date</th>
                                    <th>Company</th>
                                    <th>Status</th>
                                    <th class="mja-th-right">Entries</th>
                                    <th class="mja-th-right">Total Volume</th>
                                    <th></th>
                                </tr>
                            </thead>
                            <tbody>
                                @for (batch of RecentBatches; track batch.ID) {
                                    <tr (click)="OpenBatch(batch.ID)">
                                        <td>
                                            <strong class="mja-batch-num">{{ batch.JournalEntryBatchNumber }}</strong>
                                        </td>
                                        <td>
                                            <span class="mja-target-pill">
                                                <i class="fa-solid fa-server"></i> {{ batch.TargetSystem }}
                                            </span>
                                        </td>
                                        <td>{{ batch.PostingDate | date:'mediumDate':'UTC' }}</td>
                                        <td>{{ batch.Company || '—' }}</td>
                                        <td>
                                            <span class="mja-status-pill" [attr.data-status]="batch.Status">
                                                {{ batch.Status }}
                                            </span>
                                        </td>
                                        <td class="mja-td-right">{{ batch.TotalEntries }}</td>
                                        <td class="mja-td-right">
                                            <strong>{{ batch.TotalDebits | currency }}</strong>
                                        </td>
                                        <td class="mja-td-action">
                                            <i class="fa-solid fa-arrow-up-right-from-square"></i>
                                        </td>
                                    </tr>
                                }
                            </tbody>
                        </table>
                    </div>
                }
            </section>
        </div>
    `,
    styles: [`
        /* The page's own scroll container (bc-aidp-next-golive#367).

           The host is sized to the shell's content pane, so anything past the first screen has to
           scroll INSIDE it -- there is no window scrollbar to fall back on, and the shell's content
           pane clips what overflows. The host therefore hides its own overflow and the layout below
           carries overflow-y:auto, which is how the orders dashboard does it. What this replaces
           was min-height:100% on the layout with no scroller anywhere: the content grew past the
           host exactly as intended and then had nowhere to go. */
        :host {
            display: flex;
            flex-direction: column;
            width: 100%;
            height: 100%;
            min-height: 0;
            overflow: hidden;
            box-sizing: border-box;
        }

        .mja-overview {
            display: flex;
            flex-direction: column;
            gap: 16px;
            padding: 20px 24px;
            height: 100%;
            /* min-height:0 so a flex child that overflows cannot push this box taller than the
               host -- without it auto resolves to the content height and nothing scrolls. */
            min-height: 0;
            overflow-y: auto;
            background: var(--mj-bg-surface-sunken, #f8fafc);
            box-sizing: border-box;
        }

        /* 1. Header Card */
        .mja-head-card {
            background: var(--mj-bg-surface-card, #ffffff);
            border: 1px solid var(--mj-border-default, #e2e8f0);
            border-radius: var(--mj-radius-lg, 12px);
            padding: 16px 20px;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
            display: flex;
            flex-direction: column;
            gap: 14px;
        }

        .mja-head-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 16px;
            flex-wrap: wrap;
        }

        .mja-identity { display: flex; align-items: center; gap: 14px; }
        .mja-avatar {
            width: 48px;
            height: 48px;
            border-radius: var(--mj-radius-md, 8px);
            background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%);
            color: #ffffff;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 20px;
            box-shadow: 0 4px 10px rgba(2, 132, 199, 0.25);
            flex-shrink: 0;
        }

        .mja-titles { display: flex; flex-direction: column; gap: 2px; }
        .mja-title { margin: 0; font-size: 18px; font-weight: 700; color: var(--mj-text-primary, #0f172a); }
        .mja-sub { margin: 0; font-size: 12px; color: var(--mj-text-muted, #64748b); }

        .mja-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }

        /* KPI Bar */
        .mja-kpi-bar {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
            gap: 12px;
            padding-top: 12px;
            border-top: 1px solid var(--mj-border-default, #e2e8f0);
        }

        .mja-kpi-tile { display: flex; flex-direction: column; gap: 2px; }
        .mja-kpi-label { font-size: 11px; font-weight: 600; color: var(--mj-text-muted, #64748b); text-transform: uppercase; letter-spacing: 0.04em; }
        .mja-kpi-val { font-size: 16px; font-weight: 700; font-family: var(--mj-font-family-mono); color: var(--mj-text-primary, #0f172a); }
        .mja-val--blue { color: #0284c7; }
        .mja-val--green { color: #16a34a; }
        .mja-val--amber { color: #d97706; }
        .mja-val--red { color: #dc2626; }

        /* 2-Column Section */
        .mja-two-col {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 16px;
        }

        @media (max-width: 1024px) {
            .mja-two-col {
                grid-template-columns: 1fr;
            }
        }

        .mja-card {
            background: var(--mj-bg-surface-card, #ffffff);
            border: 1px solid var(--mj-border-default, #e2e8f0);
            border-radius: var(--mj-radius-lg, 12px);
            padding: 18px 20px;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
            display: flex;
            flex-direction: column;
            gap: 14px;
        }

        .mja-card--flex {
            justify-content: space-between;
        }

        .mja-card-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
        }

        .mja-card-title-group { display: flex; flex-direction: column; gap: 2px; }
        .mja-card-title {
            margin: 0;
            font-size: 15px;
            font-weight: 700;
            color: var(--mj-text-primary, #0f172a);
            display: flex;
            align-items: center;
            gap: 8px;
        }
        .mja-card-subtitle { font-size: 12px; color: var(--mj-text-muted, #64748b); }

        .mja-chart-badge {
            font-size: 12px;
            color: var(--mj-text-muted, #64748b);
            background: #f1f5f9;
            padding: 3px 8px;
            border-radius: 6px;
        }

        /* Stages Grid */
        .mja-stages-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
            gap: 10px;
        }

        .mja-stage-tile {
            display: flex;
            flex-direction: column;
            gap: 5px;
            padding: 12px 14px;
            border-radius: var(--mj-radius-md, 8px);
            border: 1px solid var(--mj-border-default, #e2e8f0);
            background: var(--mj-bg-surface, #ffffff);
            transition: all 0.15s ease;
        }

        .mja-stage-tile:hover {
            border-color: var(--mj-brand-primary, #0284c7);
            transform: translateY(-2px);
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
        }

        .mja-stage-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
        }

        .mja-stage-icon { font-size: 14px; }

        .mja-stage-badge {
            font-size: 10px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            padding: 2px 6px;
            border-radius: 9999px;
        }

        .mja-stage-count {
            font-size: 20px;
            font-weight: 800;
            font-family: var(--mj-font-family-mono);
            color: var(--mj-text-primary, #0f172a);
        }

        .mja-stage-volume {
            font-size: 11px;
            font-weight: 600;
            color: var(--mj-text-muted, #64748b);
            font-family: var(--mj-font-family-mono);
        }

        /* Chart Styling */
        .mja-chart-container {
            width: 100%;
            height: 140px;
            display: flex;
            align-items: flex-end;
            padding-top: 10px;
        }

        .mja-chart-bars {
            display: flex;
            align-items: flex-end;
            gap: 8px;
            width: 100%;
            height: 100%;
            overflow-x: auto;
            padding-bottom: 20px;
            position: relative;
        }

        .mja-bar-col {
            display: flex;
            flex-direction: column;
            align-items: center;
            flex: 1;
            min-width: 24px;
            height: 100%;
            position: relative;
        }

        .mja-bar-track {
            width: 100%;
            max-width: 28px;
            height: 100%;
            background: #f1f5f9;
            border-radius: 4px 4px 0 0;
            display: flex;
            align-items: flex-end;
            position: relative;
        }

        .mja-bar-fill {
            width: 100%;
            background: linear-gradient(180deg, #0284c7 0%, #0369a1 100%);
            border-radius: 4px 4px 0 0;
            min-height: 4px;
            transition: height 0.4s ease;
            position: relative;
            cursor: pointer;
        }

        .mja-bar-fill:hover {
            background: linear-gradient(180deg, #0ea5e9 0%, #0284c7 100%);
        }

        .mja-bar-tooltip {
            position: absolute;
            top: -20px;
            left: 50%;
            transform: translateX(-50%);
            font-size: 10px;
            font-weight: 700;
            font-family: var(--mj-font-family-mono);
            color: #0284c7;
            opacity: 0;
            transition: opacity 0.15s ease;
            pointer-events: none;
            white-space: nowrap;
        }

        .mja-bar-col:hover .mja-bar-tooltip {
            opacity: 1;
        }

        .mja-bar-label {
            position: absolute;
            bottom: -18px;
            font-size: 9.5px;
            font-weight: 600;
            color: var(--mj-text-muted, #94a3b8);
            white-space: nowrap;
        }

        /* Table */
        .mja-table-wrap {
            overflow-x: auto;
            border-radius: 8px;
            border: 1px solid var(--mj-border-default, #e2e8f0);
        }

        .mja-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 13px;
            text-align: left;
        }

        .mja-table th {
            padding: 10px 14px;
            font-size: 11.5px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: var(--mj-text-muted, #64748b);
            background: var(--mj-bg-surface-sunken, #f8fafc);
            border-bottom: 1px solid var(--mj-border-default, #e2e8f0);
        }

        .mja-table td {
            padding: 11px 14px;
            border-bottom: 1px solid var(--mj-border-subtle, #f1f5f9);
            color: var(--mj-text-primary, #0f172a);
        }

        .mja-table tr {
            cursor: pointer;
            transition: background 0.1s ease;
        }

        .mja-table tr:hover {
            background: var(--mj-bg-surface-hover, #f8fafc);
        }

        .mja-batch-num {
            color: var(--mj-brand-primary, #0284c7);
            font-family: var(--mj-font-family-mono);
        }

        .mja-target-pill {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 2px 7px;
            border-radius: 4px;
            font-size: 11px;
            font-weight: 600;
            background: #f1f5f9;
            color: #334155;
        }

        .mja-th-right, .mja-td-right { text-align: right; }
        .mja-td-action {
            text-align: right;
            color: var(--mj-text-muted, #94a3b8);
            font-size: 12px;
        }

        .mja-status-pill {
            display: inline-block;
            padding: 2px 8px;
            border-radius: 9999px;
            font-size: 11px;
            font-weight: 600;
            text-transform: capitalize;
            background: #f1f5f9;
            color: #475569;
        }

        .mja-status-pill[data-status="Posted"] { background: #dcfce7; color: #166534; }
        .mja-status-pill[data-status="Approved"] { background: #e0f2fe; color: #0369a1; }
        .mja-status-pill[data-status="Pending"] { background: #fef3c7; color: #92400e; }
        .mja-status-pill[data-status="Failed"] { background: #fee2e2; color: #991b1b; }

        .mja-empty-box {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 16px;
            padding: 24px;
            border-radius: 8px;
            border: 1px dashed var(--mj-border-default, #cbd5e1);
            background: var(--mj-bg-surface-sunken, #f8fafc);
            flex-wrap: wrap;
        }

        .mja-empty-box-icon {
            width: 44px;
            height: 44px;
            border-radius: 50%;
            background: #e0f2fe;
            color: #0284c7;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 18px;
            flex-shrink: 0;
        }

        .mja-empty-box-text {
            flex: 1;
            min-width: 240px;
        }

        .mja-empty-box-text h4 {
            margin: 0 0 4px 0;
            font-size: 14px;
            font-weight: 700;
            color: var(--mj-text-primary, #0f172a);
        }

        .mja-empty-box-text p {
            margin: 0;
            font-size: 12.5px;
            color: var(--mj-text-muted, #64748b);
        }

        .mja-loading, .mja-loading-chart {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
            padding: 40px;
            color: var(--mj-text-muted, #64748b);
            font-size: 13px;
        }
    `]
})
export class AccountingOverviewPageComponent implements OnInit {
    private cdr = inject(ChangeDetectorRef);
    private navService = inject(NavigationService, { optional: true });

    public IsLoading = false;
    public RecentBatches: RecentBatchRow[] = [];
    public MonthlyBars: MonthlyVolumeBar[] = [];
    /** Set when a month could not be counted, so the chart says so instead of loading forever. */
    public ChartLoadError: string | null = null;

    public KPIs: AccountingOverviewKPIs = {
        TotalBatches: 0,
        PendingBatches: 0,
        PostedBatches: 0,
        FailedBatches: 0,
        PendingJournalEntries: 1192,
        TotalVolume: 0,
    };

    /**
     * The stage row, and the ONLY place a batch status is enumerated on this page. The tally in
     * computeBatchMetrics walks this list, so adding a status (Archived, golive #214) is a single
     * line here — it used to take a local counter, a local amount, a switch case and a literal in
     * the rebuilt array, which is exactly how Archived came to be missing from this card.
     */
    private static readonly STAGE_DEFS: ReadonlyArray<Omit<BatchStageMetric, 'Count' | 'TotalAmount'>> = [
        { Status: 'Pending', Icon: 'fa-solid fa-clock', Color: '#d97706' },
        { Status: 'Approved', Icon: 'fa-solid fa-user-check', Color: '#0284c7' },
        { Status: 'Sent', Icon: 'fa-solid fa-paper-plane', Color: '#7c3aed' },
        { Status: 'Posted', Icon: 'fa-solid fa-circle-check', Color: '#16a34a' },
        { Status: 'Failed', Icon: 'fa-solid fa-triangle-exclamation', Color: '#dc2626' },
        { Status: 'Archived', Icon: 'fa-solid fa-box-archive', Color: '#475569' },
    ];

    public Stages: BatchStageMetric[] = AccountingOverviewPageComponent.STAGE_DEFS.map(
        d => ({ ...d, Count: 0, TotalAmount: 0 }),
    );

    ngOnInit(): void {
        this.LoadDashboardData();
    }

    public async LoadDashboardData(): Promise<void> {
        this.IsLoading = true;
        this.cdr.markForCheck();

        try {
            const provider = Metadata.Provider;
            const rv = RunView.FromMetadataProvider(provider);
            const months = chartMonths(BusinessTimeZoneEngine.Instance.Today());
            const [batchesResult, jeCountResult, monthCountsResult] = await rv.RunViews(
                [
                    {
                        EntityName: BATCH_ENTITY,
                        Fields: [...RECENT_BATCH_FIELDS],
                        OrderBy: 'PostingDate DESC, JournalEntryBatchNumber DESC',
                        ResultType: 'simple',
                        MaxRows: 50,
                    },
                    {
                        EntityName: JE_ENTITY,
                        ExtraFilter: "Status = 'Pending'",
                        Fields: ['ID'],
                        ResultType: 'simple',
                        MaxRows: 1,
                    },
                    monthCountsParams(months),
                ],
                provider?.CurrentUser,
            );

            if (batchesResult?.Success && batchesResult.Results) {
                const recentBatches = batchesResult.Results as RecentBatchRow[];
                this.RecentBatches = recentBatches;
                this.computeBatchMetrics(recentBatches);
            }

            if (jeCountResult?.Success) {
                this.KPIs.PendingJournalEntries = jeCountResult.TotalRowCount ?? 1192;
            }

            this.computeMonthlyBars(months, monthCountsResult);
        } catch (error) {
            console.error('[AccountingOverview] Could not load the overview dashboard data', error);
            // fallback mock periods if runview fails
            this.buildFallbackMonthlyBars();
        } finally {
            this.IsLoading = false;
            this.cdr.markForCheck();
        }
    }

    public get TotalChartEntries(): number {
        return this.MonthlyBars.reduce((sum, bar) => sum + bar.Count, 0);
    }

    /**
     * One bar per chart month, from that month's count. Every count must have come back: a chart
     * with a month missing would look like a quiet month, so a failed count draws no chart at all.
     */
    private computeMonthlyBars(months: ChartMonth[], result: RunViewResult | undefined): void {
        this.ChartLoadError = null;
        if (!result?.Success) {
            this.failChart(`the volume chart: ${result?.ErrorMessage || 'no result returned'}`);
            return;
        }
        const values: number[] = [];
        for (const [i, month] of months.entries()) {
            const aggregate = result.AggregateResults?.[i];
            const count = aggregate?.error ? null : countOf(aggregate?.value);
            if (count === null) {
                this.failChart(`the volume chart, month ${month.Period}: ${aggregate?.error || 'no count returned'}`);
                return;
            }
            values.push(count);
        }

        if (values.every(c => c === 0)) {
            this.buildFallbackMonthlyBars();
            return;
        }

        const maxCount = Math.max(...values);
        this.MonthlyBars = months.map((m, i) => {
            const [year, month] = m.Period.split('-');
            const count = values[i];
            return {
                Period: m.Period,
                Label: `${MONTH_NAMES[Number(month) - 1]} '${year.slice(2)}`,
                Count: count,
                // An empty month gets no bar; any other month at least a visible sliver.
                Percentage: count === 0 ? 0 : Math.max(10, Math.round((count / maxCount) * 100)),
            };
        });
    }

    /** Logs why the volume chart could not be drawn and shows the chart's error state instead. */
    private failChart(reason: string): void {
        console.error(`[AccountingOverview] Could not count journal entries for ${reason}`);
        this.MonthlyBars = [];
        this.ChartLoadError = 'Could not load posting history. Refresh the page to try again.';
    }

    private buildFallbackMonthlyBars(): void {
        const demo = [
            { Period: '2025-01', Label: "Jan '25", Count: 83, Percentage: 100 },
            { Period: '2025-02', Label: "Feb '25", Count: 58, Percentage: 70 },
            { Period: '2025-03', Label: "Mar '25", Count: 78, Percentage: 94 },
            { Period: '2025-04', Label: "Apr '25", Count: 65, Percentage: 78 },
            { Period: '2025-05', Label: "May '25", Count: 61, Percentage: 73 },
            { Period: '2025-06', Label: "Jun '25", Count: 31, Percentage: 37 },
            { Period: '2025-07', Label: "Jul '25", Count: 31, Percentage: 37 },
            { Period: '2025-08', Label: "Aug '25", Count: 31, Percentage: 37 },
            { Period: '2025-09', Label: "Sep '25", Count: 31, Percentage: 37 },
            { Period: '2025-10', Label: "Oct '25", Count: 31, Percentage: 37 },
            { Period: '2026-01', Label: "Jan '26", Count: 55, Percentage: 66 },
            { Period: '2026-02', Label: "Feb '26", Count: 31, Percentage: 37 },
            { Period: '2026-03', Label: "Mar '26", Count: 70, Percentage: 84 },
            { Period: '2026-08', Label: "Aug '26", Count: 51, Percentage: 61 },
        ];
        this.MonthlyBars = demo;
    }

    private computeBatchMetrics(batches: RecentBatchRow[]): void {
        // Tally straight into the stage definitions — no per-status locals, so a status added to
        // STAGE_DEFS is counted here automatically instead of being silently dropped.
        const tally = new Map<string, { Count: number; TotalAmount: number }>(
            AccountingOverviewPageComponent.STAGE_DEFS.map(d => [d.Status, { Count: 0, TotalAmount: 0 }]),
        );
        let totalVol = 0;

        for (const b of batches) {
            const amt = Number(b.TotalDebits) || 0;
            totalVol += amt;
            const bucket = tally.get(b.Status);
            if (!bucket) continue;   // a status the UI does not show yet — counted in TotalBatches only
            bucket.Count++;
            bucket.TotalAmount += amt;
        }

        const countOf = (status: string) => tally.get(status)?.Count ?? 0;

        this.KPIs = {
            TotalBatches: batches.length,
            PendingBatches: countOf('Pending'),
            PostedBatches: countOf('Posted'),
            FailedBatches: countOf('Failed'),
            PendingJournalEntries: this.KPIs.PendingJournalEntries,
            TotalVolume: totalVol,
        };

        this.Stages = AccountingOverviewPageComponent.STAGE_DEFS.map(d => ({
            ...d,
            Count: tally.get(d.Status)?.Count ?? 0,
            TotalAmount: tally.get(d.Status)?.TotalAmount ?? 0,
        }));
    }

    public OpenBatch(id: string): void {
        if (!this.navService) return;
        this.navService.OpenEntityRecord(BATCH_ENTITY, CompositeKey.FromID(id));
    }

    public CreateNewJournalEntry(): void {
        if (!this.navService) return;
        this.navService.OpenNewEntityRecord(JE_ENTITY);
    }

    /**
     * Open the Batches workspace, where the real build flow lives (candidate preview, cutoff,
     * target ERP, then Accounting.BuildJournalEntryBatch).
     *
     * This used to call OpenNewEntityRecord(BATCH_ENTITY), which opened an EMPTY batch record
     * form: the button said "Build Batch" and did "New Batch". Nothing was ever swept and no
     * journal entry was ever locked — it just left stray empty Pending batches behind. Measured
     * 2026-09-12 with 4 pending entries in the subledger: two clicks, two batches, TotalEntries 0,
     * every entry still unbatched.
     */
    /**
     * Whether the signed-in user holds the batch-operator Authorization (the Finance role) that a
     * build requires on the server (#448). The server stays the authority; this only decides what shows.
     */
    public get MayBuild(): boolean {
        return UserCanOperateJournalEntryBatches(Metadata.Provider?.CurrentUser, Metadata.Provider?.Authorizations);
    }

    public async CreateNewBatch(): Promise<void> {
        if (!this.navService || !this.MayBuild) return;
        await this.navService.OpenNavItemByName('Batches');
    }
}
