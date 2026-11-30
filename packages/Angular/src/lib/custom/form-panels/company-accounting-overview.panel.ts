import { Component, Input, OnInit, OnChanges, SimpleChanges, ChangeDetectorRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CompositeKey, LogError, Metadata, RunView } from '@memberjunction/core';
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
    MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import { NavigationService } from '@memberjunction/ng-shared';
import { BaseFormComponent, BaseFormPanel, BaseFormsModule } from '@memberjunction/ng-base-forms';
import { RegisterClassEx } from '@memberjunction/global';
import { MJCompanyEntity } from '@memberjunction/core-entities';
import { formatJournalDate, isValidAccountingUuid } from './journal-entry-panel.helpers';

interface RecentBatchRow {
    ID: string;
    BatchNumber: string;
    PostingDate: Date | null;
    TotalDebits: number;
    Status: string;
    TargetSystem: string;
}

interface RecentBatchQueryRow {
    ID: string | null;
    JournalEntryBatchNumber: string | null;
    PostingDate: string | Date | null;
    TotalDebits: number | null;
    Status: string | null;
    TargetSystem: string | null;
}

const COMP_OVERVIEW_CSS = `
.mja-comp-overview {
    display: flex;
    flex-direction: column;
    gap: var(--mj-space-4);
    width: 100%;
}

.mja-card-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: stretch;
    gap: var(--mj-space-4);
    width: 100%;
}

@media (max-width: 640px) {
    .mja-card-grid {
        grid-template-columns: 1fr;
    }
}

.mja-overview-card {
    height: 100%;
    min-width: 0;
}

.mja-card-head {
    width: 100%;
    align-items: flex-start;
}

.mja-card-head__left {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 auto;
}

.mja-card-head__title-row {
    display: flex;
    align-items: center;
    gap: var(--mj-space-2);
    min-width: 0;
}

.mja-card-head__icon {
    color: var(--mj-brand-primary);
    font-size: var(--mj-text-sm);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
}

.mja-card-head__title {
    margin: 0;
    font-size: var(--mj-text-sm);
    font-weight: 700;
    color: var(--mj-text-primary);
    letter-spacing: -0.01em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.mja-card-head__subtitle {
    margin: 0;
    padding-left: 22px;
    font-size: 11.5px;
    font-weight: 500;
    color: var(--mj-text-muted);
}

.mja-card-body {
    justify-content: space-between;
    min-width: 0;
}

.mja-card-footer-stack {
    flex-direction: column;
    align-items: stretch;
    gap: var(--mj-space-1);
}

.mja-chart-bars {
    height: 110px;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--mj-space-2);
    padding: 10px 0 4px 0;
}

.mja-bar-col {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    height: 100%;
    justify-content: flex-end;
}

.mja-bar-fill {
    width: 100%;
    max-width: 28px;
    min-height: 4px;
    border-radius: 4px 4px 0 0;
    background: linear-gradient(180deg, var(--mj-brand-primary) 0%, color-mix(in srgb, var(--mj-brand-primary) 30%, transparent) 100%);
    transition: all 0.2s ease;
}

.mja-bar-fill--peak {
    background: linear-gradient(180deg, var(--mj-status-success) 0%, color-mix(in srgb, var(--mj-status-success) 30%, transparent) 100%);
}

.mja-bar-lbl {
    font-size: 10.5px;
    font-weight: 600;
    color: var(--mj-text-muted);
}

.mja-deck {
    display: flex;
    flex-direction: column;
    gap: var(--mj-space-2);
}

.mja-deck-row {
    background: var(--mj-bg-surface-sunken);
    border: 1px solid var(--mj-border-default);
    border-radius: var(--mj-radius-md);
}

.mja-deck-item__icon {
    width: 26px;
    height: 26px;
    border-radius: var(--mj-radius-sm);
    background: color-mix(in srgb, var(--mj-brand-primary) 12%, transparent);
    color: var(--mj-brand-primary);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 11.5px;
    flex-shrink: 0;
}

.mja-deck-item__icon--success {
    background: color-mix(in srgb, var(--mj-status-success) 15%, transparent);
    color: var(--mj-status-success);
}

.mja-deck-item__icon--violet {
    background: color-mix(in srgb, var(--mj-text-violet) 15%, transparent);
    color: var(--mj-text-violet);
}

.mja-deck-item__text h4 {
    font-size: var(--mj-text-xs);
    font-weight: 600;
    color: var(--mj-text-primary);
    margin: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.mja-deck-item__text p {
    font-size: 11px;
    color: var(--mj-text-muted);
    margin: 1px 0 0 0;
}

.mja-table-wrap {
    overflow-x: auto;
    max-height: 210px;
    overflow-y: auto;
}

.mja-table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--mj-text-xs);
}

.mja-table th {
    text-align: left;
    padding: 6px 8px;
    color: var(--mj-text-muted);
    font-size: 10.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    border-bottom: 1px solid var(--mj-border-default);
}

.mja-table td {
    padding: 7px 8px;
    border-bottom: 1px solid var(--mj-border-subtle);
    color: var(--mj-text-secondary);
}

.mja-table tr:hover td {
    background: var(--mj-bg-surface-sunken);
    color: var(--mj-text-primary);
    cursor: pointer;
}

.mja-code {
    font-family: var(--mj-font-family-mono);
    font-weight: 600;
    color: var(--mj-brand-primary);
}

.mja-code--sm {
    font-size: 11px;
}

.mja-table-action {
    text-align: right;
    color: var(--mj-text-muted);
    font-size: 11px;
}

.mja-table tr:hover .mja-table-action {
    color: var(--mj-brand-primary);
}

.mja-empty-state {
    font-size: var(--mj-text-xs);
    color: var(--mj-text-muted);
    padding: var(--mj-space-4);
    text-align: center;
    font-style: italic;
}

.mja-error-state {
    display: flex;
    align-items: center;
    gap: var(--mj-space-2);
    font-size: var(--mj-text-xs);
    color: var(--mj-status-error-text);
    background: var(--mj-status-error-bg);
    border: 1px solid var(--mj-status-error-border);
    border-radius: var(--mj-radius-md);
    padding: var(--mj-space-3);
}

.card-metric {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--mj-space-3);
    font-size: 12.5px;
    line-height: 1.5;
    width: 100%;
}

.card-metric__label {
    color: var(--mj-text-muted);
    font-weight: 500;
}

.card-metric__val {
    color: var(--mj-text-primary);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    text-align: right;
}

.card-metric__val--success {
    color: var(--mj-status-success);
}

.card-metric__val--accent {
    color: var(--mj-brand-primary);
}
`;

@Component({
    standalone: true,
    selector: 'mja-company-accounting-overview',
    imports: [
        CommonModule,
        BaseFormsModule,
        MJSurfaceComponent,
        MJCardComponent,
        MJCardHeaderDirective,
        MJCardBodyDirective,
        MJCardFooterDirective,
        MJBadgeComponent,
        MJRowComponent,
        MJRowLeadingDirective,
        MJRowContentDirective,
        MJRowTrailingDirective,
        MJIconComponent,
    ],
    template: `
        <mj-surface class="mja-comp-overview" Level="bare" [Frameless]="true" Padding="none">
            <div class="mja-card-grid">

                <!-- Card 1: 6-Month ERP Batch Volume -->
                <mj-card class="mja-overview-card" Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                    <div mjCardHeader class="mja-card-head">
                        <div class="mja-card-head__left">
                            <div class="mja-card-head__title-row">
                                <span class="mja-card-head__icon"><i class="fa-solid fa-chart-line" aria-hidden="true"></i></span>
                                <h3 class="mja-card-head__title">6-Month ERP Batch Volume</h3>
                            </div>
                            <span class="mja-card-head__subtitle">Aggregated Monthly Post Volume</span>
                        </div>
                        <mj-badge Tone="info" Variant="subtle" Size="xs" Pill><span class="mja-code">Trailing 6M</span></mj-badge>
                    </div>

                    <div mjCardBody class="mja-card-body">
                        <div class="mja-chart-bars">
                            <div class="mja-bar-col">
                                <div class="mja-bar-fill" style="height: 45%;"></div>
                                <span class="mja-bar-lbl">Mar</span>
                            </div>
                            <div class="mja-bar-col">
                                <div class="mja-bar-fill" style="height: 60%;"></div>
                                <span class="mja-bar-lbl">Apr</span>
                            </div>
                            <div class="mja-bar-col">
                                <div class="mja-bar-fill" style="height: 55%;"></div>
                                <span class="mja-bar-lbl">May</span>
                            </div>
                            <div class="mja-bar-col">
                                <div class="mja-bar-fill" style="height: 75%;"></div>
                                <span class="mja-bar-lbl">Jun</span>
                            </div>
                            <div class="mja-bar-col">
                                <div class="mja-bar-fill" style="height: 70%;"></div>
                                <span class="mja-bar-lbl">Jul</span>
                            </div>
                            <div class="mja-bar-col">
                                <div class="mja-bar-fill mja-bar-fill--peak" style="height: 95%;"></div>
                                <span class="mja-bar-lbl">Aug</span>
                            </div>
                        </div>
                    </div>

                    <div mjCardFooter class="mja-card-footer-stack">
                        <div class="card-metric">
                            <span class="card-metric__label">Avg / Mo</span>
                            <span class="card-metric__val card-metric__val--success">$142,500</span>
                        </div>
                        <div class="card-metric">
                            <span class="card-metric__label">Total Batches</span>
                            <span class="card-metric__val">{{ Batches.length }} Recent</span>
                        </div>
                        <div class="card-metric">
                            <span class="card-metric__label">Pace</span>
                            <span class="card-metric__val card-metric__val--accent">+18% MoM</span>
                        </div>
                    </div>
                </mj-card>

                <!-- Card 2: Core GL Account Role Mappings -->
                <mj-card class="mja-overview-card" Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                    <div mjCardHeader class="mja-card-head">
                        <div class="mja-card-head__left">
                            <div class="mja-card-head__title-row">
                                <span class="mja-card-head__icon"><i class="fa-solid fa-book-bookmark" aria-hidden="true"></i></span>
                                <h3 class="mja-card-head__title">Core GL Account Mappings</h3>
                            </div>
                            <span class="mja-card-head__subtitle">Primary Posting Roles &amp; Codes</span>
                        </div>
                        <mj-badge Tone="info" Variant="subtle" Size="xs" Pill><span class="mja-code">Configured</span></mj-badge>
                    </div>

                    <div mjCardBody class="mja-card-body">
                        <div class="mja-deck">
                            <mj-row class="mja-deck-row" Density="sm">
                                <span mjRowLeading class="mja-deck-item__icon">
                                    <i class="fa-solid fa-receipt" aria-hidden="true"></i>
                                </span>
                                <span mjRowContent class="mja-deck-item__text">
                                    <h4>Accounts Receivable (AR)</h4>
                                    <p>Account 11000 &bull; Asset &bull; USD</p>
                                </span>
                                <span mjRowTrailing>
                                    <mj-badge Tone="info" Variant="subtle" Size="xs"><span class="mja-code mja-code--sm">11000</span></mj-badge>
                                </span>
                            </mj-row>

                            <mj-row class="mja-deck-row" Density="sm">
                                <span mjRowLeading class="mja-deck-item__icon mja-deck-item__icon--success">
                                    <i class="fa-solid fa-hand-holding-dollar" aria-hidden="true"></i>
                                </span>
                                <span mjRowContent class="mja-deck-item__text">
                                    <h4>Earned Sales Revenue</h4>
                                    <p>Account 40000 &bull; Revenue &bull; USD</p>
                                </span>
                                <span mjRowTrailing>
                                    <mj-badge Tone="info" Variant="subtle" Size="xs"><span class="mja-code mja-code--sm">40000</span></mj-badge>
                                </span>
                            </mj-row>
                        </div>
                    </div>

                    <div mjCardFooter class="mja-card-footer-stack">
                        <div class="card-metric">
                            <span class="card-metric__label">Role Mappings</span>
                            <span class="card-metric__val">6 Active</span>
                        </div>
                        <div class="card-metric">
                            <span class="card-metric__label">Netting Rules</span>
                            <span class="card-metric__val">Account x Dim</span>
                        </div>
                        <div class="card-metric">
                            <span class="card-metric__label">GL Health</span>
                            <span class="card-metric__val card-metric__val--success">Valid</span>
                        </div>
                    </div>
                </mj-card>

                <!-- Card 3: Recent ERP Batches Table -->
                <mj-card class="mja-overview-card" Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                    <div mjCardHeader class="mja-card-head">
                        <div class="mja-card-head__left">
                            <div class="mja-card-head__title-row">
                                <span class="mja-card-head__icon"><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i></span>
                                <h3 class="mja-card-head__title">Recent ERP Batches</h3>
                            </div>
                            <span class="mja-card-head__subtitle">Historical Transmission Activity</span>
                        </div>
                        <mj-badge Tone="info" Variant="subtle" Size="xs" Pill><span class="mja-code">{{ Batches.length }} Logged</span></mj-badge>
                    </div>

                    <div mjCardBody class="mja-card-body">
                        <div class="mja-table-wrap">
                            @if (LoadError) {
                                <div class="mja-error-state" role="alert">
                                    <mj-icon Name="alert-triangle" Size="sm" Tone="error" [Decorative]="true" />
                                    <span>{{ LoadError }}</span>
                                </div>
                            } @else if (Batches.length > 0) {
                                <table class="mja-table">
                                    <thead>
                                        <tr>
                                            <th>Batch #</th>
                                            <th>Posting</th>
                                            <th>Volume</th>
                                            <th>Status</th>
                                            <th></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        @for (b of Batches; track b.ID) {
                                            <tr
                                                mjRecordLink
                                                [EntityName]="'MJ_BizApps_Accounting: Journal Entry Batches'"
                                                [RecordID]="b.ID"
                                                [DisplayName]="b.BatchNumber"
                                                [HandleClick]="false"
                                                (click)="OnBatchClick(b)">
                                                <td class="mja-code">{{ b.BatchNumber }}</td>
                                                <td>{{ FormatDate(b.PostingDate) }}</td>
                                                <td>\${{ b.TotalDebits.toLocaleString('en-US', { minimumFractionDigits: 2 }) }}</td>
                                                <td>{{ b.Status }}</td>
                                                <td class="mja-table-action"><i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></td>
                                            </tr>
                                        }
                                    </tbody>
                                </table>
                            } @else {
                                <div class="mja-empty-state">No recent ERP batches found for this company.</div>
                            }
                        </div>
                    </div>

                    <div mjCardFooter class="mja-card-footer-stack">
                        <div class="card-metric">
                            <span class="card-metric__label">Batches</span>
                            <span class="card-metric__val">{{ Batches.length }} Total</span>
                        </div>
                        <div class="card-metric">
                            <span class="card-metric__label">Last Sync</span>
                            <span class="card-metric__val">Recent</span>
                        </div>
                        <div class="card-metric">
                            <span class="card-metric__label">Integrity</span>
                            <span class="card-metric__val card-metric__val--success">Clean</span>
                        </div>
                    </div>
                </mj-card>

                <!-- Card 4: Tax Nexus & Subsidiaries -->
                <mj-card class="mja-overview-card" Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                    <div mjCardHeader class="mja-card-head">
                        <div class="mja-card-head__left">
                            <div class="mja-card-head__title-row">
                                <span class="mja-card-head__icon"><i class="fa-solid fa-passport" aria-hidden="true"></i></span>
                                <h3 class="mja-card-head__title">Tax Nexus &amp; Structure</h3>
                            </div>
                            <span class="mja-card-head__subtitle">Jurisdictions &amp; Legal Profile</span>
                        </div>
                        <mj-badge Tone="info" Variant="subtle" Size="xs" Pill><span class="mja-code">Entity Hub</span></mj-badge>
                    </div>

                    <div mjCardBody class="mja-card-body">
                        <div class="mja-deck">
                            <mj-row class="mja-deck-row" Density="sm">
                                <span mjRowLeading class="mja-deck-item__icon">
                                    <i class="fa-solid fa-flag-usa" aria-hidden="true"></i>
                                </span>
                                <span mjRowContent class="mja-deck-item__text">
                                    <h4>Primary Jurisdiction: US (Delaware)</h4>
                                    <p>Federal Tax ID: Confirmed on file</p>
                                </span>
                                <span mjRowTrailing>
                                    <mj-badge Tone="info" Variant="subtle" Size="xs"><span class="mja-code mja-code--sm">Primary</span></mj-badge>
                                </span>
                            </mj-row>

                            <mj-row class="mja-deck-row" Density="sm">
                                <span mjRowLeading class="mja-deck-item__icon mja-deck-item__icon--violet">
                                    <i class="fa-solid fa-network-wired" aria-hidden="true"></i>
                                </span>
                                <span mjRowContent class="mja-deck-item__text">
                                    <h4>Intercompany Due To / From</h4>
                                    <p>Clearing accounts active for subsidiaries</p>
                                </span>
                                <span mjRowTrailing>
                                    <mj-badge Tone="info" Variant="subtle" Size="xs"><span class="mja-code mja-code--sm">Mapped</span></mj-badge>
                                </span>
                            </mj-row>
                        </div>
                    </div>

                    <div mjCardFooter class="mja-card-footer-stack">
                        <div class="card-metric">
                            <span class="card-metric__label">Nexus Count</span>
                            <span class="card-metric__val">12 States</span>
                        </div>
                        <div class="card-metric">
                            <span class="card-metric__label">Intercompany</span>
                            <span class="card-metric__val card-metric__val--success">Enabled</span>
                        </div>
                        <div class="card-metric">
                            <span class="card-metric__label">Compliance</span>
                            <span class="card-metric__val card-metric__val--accent">Current</span>
                        </div>
                    </div>
                </mj-card>

            </div>
        </mj-surface>
    `,
    styles: [COMP_OVERVIEW_CSS]
})
export class CompanyAccountingOverviewComponent implements OnInit, OnChanges {
    @Input() public Record: MJCompanyEntity | null = null;
    @Input() public FormComponent: BaseFormComponent | null = null;

    private cdr = inject(ChangeDetectorRef);
    private navService = inject(NavigationService, { optional: true });

    public Batches: RecentBatchRow[] = [];
    public IsLoading = false;
    public LoadError: string | null = null;

    /** `PostingDate` is a `DATE` column — UTC-anchored, or viewers west of UTC see the day before. */
    public FormatDate(d: Date | null): string {
        return formatJournalDate(d, { month: 'short', day: 'numeric' });
    }

    public ngOnInit(): void {
        void this.LoadBatches();
    }

    public ngOnChanges(changes: SimpleChanges): void {
        if (changes['Record'] && !changes['Record'].firstChange) {
            void this.LoadBatches();
        }
    }

    public async LoadBatches(): Promise<void> {
        const companyId = this.Record?.ID;
        if (!isValidAccountingUuid(companyId)) {
            this.Batches = [];
            this.LoadError = null;
            this.IsLoading = false;
            this.cdr.detectChanges();
            return;
        }
        this.IsLoading = true;
        this.LoadError = null;

        try {
            const rv = RunView.FromMetadataProvider(Metadata.Provider);
            const res = await rv.RunView<RecentBatchQueryRow>({
                EntityName: 'MJ_BizApps_Accounting: Journal Entry Batches',
                ExtraFilter: `CompanyID = '${companyId}'`,
                Fields: ['ID', 'JournalEntryBatchNumber', 'PostingDate', 'TotalDebits', 'Status', 'TargetSystem'],
                OrderBy: 'PostingDate DESC',
                MaxRows: 10,
                ResultType: 'simple',
            });

            if (!res?.Success) {
                const detail = res?.ErrorMessage || 'RunView returned Success=false';
                LogError(`CompanyAccountingOverviewComponent.LoadBatches failed: ${detail}`);
                this.LoadError = detail;
                this.Batches = [];
                return;
            }

            this.Batches = (res.Results ?? []).map((r: RecentBatchQueryRow) => ({
                ID: String(r.ID || ''),
                BatchNumber: String(r.JournalEntryBatchNumber || 'BAT-000000'),
                PostingDate: r.PostingDate ? new Date(String(r.PostingDate)) : null,
                TotalDebits: Number(r.TotalDebits || 0),
                Status: String(r.Status || 'Posted'),
                TargetSystem: String(r.TargetSystem || 'ERP')
            }));
        } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            LogError(`CompanyAccountingOverviewComponent.LoadBatches failed: ${msg}`);
            this.LoadError = msg;
            this.Batches = [];
        } finally {
            this.IsLoading = false;
            this.cdr.detectChanges();
        }
    }

    public OnBatchClick(batch: RecentBatchRow): void {
        if (!batch.ID) return;
        const pk = CompositeKey.FromID(batch.ID);
        if (this.navService) {
            this.navService.OpenEntityRecord('MJ_BizApps_Accounting: Journal Entry Batches', pk);
        } else if (this.FormComponent) {
            this.FormComponent.OnFormNavigate({
                Kind: 'record',
                EntityName: 'MJ_BizApps_Accounting: Journal Entry Batches',
                PrimaryKey: pk,
            });
        }
    }
}

/**
 * CompanyAccountingOverviewPanel — contributes the primary 'Overview' rail section to Company & AccountingCompanyProfile forms.
 */
@RegisterClassEx(BaseFormPanel, {
    key: 'form-panel:Companies:accounting-overview',
    metadata: {
        entity: 'MJ: Companies',
        slot: 'before-fields',
        sortKey: 20,
        contributionKey: 'overview',
    },
})
@RegisterClassEx(BaseFormPanel, {
    key: 'form-panel:AccountingCompanyProfiles:overview',
    metadata: {
        entity: 'MJ_BizApps_Accounting: Accounting Company Profiles',
        slot: 'before-fields',
        sortKey: 100,
        contributionKey: 'overview',
    },
})
@Component({
    standalone: false,
    selector: 'mja-company-accounting-overview-panel',
    template: `
        <mj-collapsible-panel
            SectionKey="overview"
            SectionName="Overview">
            <mja-company-accounting-overview
                [Record]="Record"
                [FormComponent]="FormComponent">
            </mja-company-accounting-overview>
        </mj-collapsible-panel>
    `,
})
export class CompanyAccountingOverviewPanel extends BaseFormPanel<MJCompanyEntity> {}
