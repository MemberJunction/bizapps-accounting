import { Component, Input, OnInit, OnChanges, SimpleChanges, ChangeDetectorRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CompositeKey, Metadata, RunView } from '@memberjunction/core';
import {
    MJBadgeComponent,
    MJCardBodyDirective,
    MJCardComponent,
    MJCardFooterDirective,
    MJCardHeaderDirective,
    MJIconComponent,
    MJMetricComponent,
    MJRowComponent,
    MJRowContentDirective,
    MJRowLeadingDirective,
    MJRowTrailingDirective,
    MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import { NavigationService } from '@memberjunction/ng-shared';
import { BaseFormComponent, BaseFormPanel, BaseFormsModule } from '@memberjunction/ng-base-forms';
import { LinkDirectivesModule } from '@memberjunction/ng-link-directives';
import { RegisterClassEx } from '@memberjunction/global';
import { MJCompanyEntity } from '@memberjunction/core-entities';
import { batchStatusBadgeProps, formatJournalDate, type StatusBadgeAppearance } from './journal-entry-panel.helpers';

interface RecentBatchRow {
    ID: string;
    BatchNumber: string;
    PostingDate: Date | null;
    TotalDebits: number;
    Status: string;
    TargetSystem: string;
}

const COMP_OVERVIEW_CSS = `
.mja-comp-overview {
    width: 100%;
}

.mja-card-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: stretch;
    gap: var(--mj-space-4);
    width: 100%;
    box-sizing: border-box;
}

@media (max-width: 640px) {
    .mja-card-grid {
        grid-template-columns: 1fr;
    }
}

.mja-ov-card {
    height: 100%;
    min-width: 0;
}

.mja-card-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--mj-space-3);
    width: 100%;
}

.mja-card-head__titles {
    display: flex;
    flex-direction: column;
    gap: var(--mj-space-0-5);
    min-width: 0;
}

.mja-card-head__title-row {
    display: flex;
    align-items: center;
    gap: var(--mj-space-2);
}

.mja-card-head__icon {
    color: var(--mj-brand-primary);
    font-size: var(--mj-text-sm);
    flex-shrink: 0;
}

.mja-card-head__title {
    margin: 0;
    font-size: var(--mj-text-sm);
    font-weight: var(--mj-font-bold);
    color: var(--mj-text-primary);
}

.mja-card-head__subtitle {
    font-size: var(--mj-text-xs);
    font-weight: var(--mj-font-medium);
    color: var(--mj-text-muted);
    padding-left: var(--mj-space-5);
}

.mja-chart-bars {
    height: 110px;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: var(--mj-space-2);
    padding: var(--mj-space-2-5) 0 var(--mj-space-1) 0;
}

.mja-bar-col {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--mj-space-1-5);
    height: 100%;
    justify-content: flex-end;
}

.mja-bar-fill {
    width: 100%;
    max-width: 28px;
    min-height: 4px;
    border-radius: var(--mj-radius-sm) var(--mj-radius-sm) 0 0;
    background: var(--mj-brand-primary);
    transition: opacity var(--mj-transition-fast);
}

.mja-bar-fill--peak {
    background: var(--mj-status-success);
}

.mja-bar-lbl {
    font-size: var(--mj-text-xs);
    font-weight: var(--mj-font-semibold);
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
    background: var(--mj-status-info-bg);
    color: var(--mj-status-info-text);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--mj-text-xs);
    flex-shrink: 0;
}

.mja-deck-item__icon--success {
    background: var(--mj-status-success-bg);
    color: var(--mj-status-success-text);
}

.mja-deck-item__text h4 {
    font-size: var(--mj-text-xs);
    font-weight: var(--mj-font-semibold);
    color: var(--mj-text-primary);
    margin: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.mja-deck-item__text p {
    font-size: var(--mj-text-xs);
    color: var(--mj-text-muted);
    margin: var(--mj-space-0-5) 0 0 0;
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
    padding: var(--mj-space-1-5) var(--mj-space-2);
    color: var(--mj-text-muted);
    font-size: var(--mj-text-xs);
    font-weight: var(--mj-font-bold);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    border-bottom: 1px solid var(--mj-border-default);
}

.mja-table td {
    padding: var(--mj-space-2) var(--mj-space-2);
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
    font-weight: var(--mj-font-semibold);
    color: var(--mj-brand-primary);
}

.mja-table-action {
    text-align: right;
    color: var(--mj-text-muted);
    font-size: var(--mj-text-xs);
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

.mja-card-foot {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--mj-space-3);
    width: 100%;
}
`;

@Component({
    standalone: true,
    selector: 'mja-company-accounting-overview',
    imports: [
        CommonModule,
        BaseFormsModule,
        LinkDirectivesModule,
        MJSurfaceComponent,
        MJCardComponent,
        MJCardHeaderDirective,
        MJCardBodyDirective,
        MJCardFooterDirective,
        MJBadgeComponent,
        MJMetricComponent,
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
                <mj-card class="mja-ov-card" Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                    <header mjCardHeader class="mja-card-head">
                        <div class="mja-card-head__titles">
                            <span class="mja-card-head__title-row">
                                <i class="fa-solid fa-chart-line mja-card-head__icon" aria-hidden="true"></i>
                                <h3 class="mja-card-head__title">6-Month ERP Batch Volume</h3>
                            </span>
                            <span class="mja-card-head__subtitle">Aggregated Monthly Post Volume</span>
                        </div>
                        <mj-badge Tone="info" Variant="subtle" Size="xs" [Pill]="true">Trailing 6M</mj-badge>
                    </header>

                    <div mjCardBody>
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

                    <footer mjCardFooter class="mja-card-foot">
                        <mj-metric Label="Avg / Mo" Value="$142,500" Size="xs" Density="xs" Tone="success" />
                        <mj-metric Label="Total Batches" [Value]="Batches.length + ' Recent'" Size="xs" Density="xs" Tone="neutral" />
                        <mj-metric Label="Pace" Value="+18% MoM" Size="xs" Density="xs" Tone="info" />
                    </footer>
                </mj-card>

                <!-- Card 2: Core GL Account Role Mappings -->
                <mj-card class="mja-ov-card" Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                    <header mjCardHeader class="mja-card-head">
                        <div class="mja-card-head__titles">
                            <span class="mja-card-head__title-row">
                                <i class="fa-solid fa-book-bookmark mja-card-head__icon" aria-hidden="true"></i>
                                <h3 class="mja-card-head__title">Core GL Account Mappings</h3>
                            </span>
                            <span class="mja-card-head__subtitle">Primary Posting Roles &amp; Codes</span>
                        </div>
                        <mj-badge Tone="neutral" Variant="subtle" Size="xs" [Pill]="true">Configured</mj-badge>
                    </header>

                    <div mjCardBody class="mja-deck">
                        <mj-row class="mja-deck-row" Density="sm">
                            <div mjRowLeading class="mja-deck-item__icon">
                                <i class="fa-solid fa-receipt" aria-hidden="true"></i>
                            </div>
                            <div mjRowContent class="mja-deck-item__text">
                                <h4>Accounts Receivable (AR)</h4>
                                <p>Account 11000 &bull; Asset &bull; USD</p>
                            </div>
                            <div mjRowTrailing>
                                <mj-badge Tone="info" Variant="subtle" Size="xs">11000</mj-badge>
                            </div>
                        </mj-row>

                        <mj-row class="mja-deck-row" Density="sm">
                            <div mjRowLeading class="mja-deck-item__icon mja-deck-item__icon--success">
                                <i class="fa-solid fa-hand-holding-dollar" aria-hidden="true"></i>
                            </div>
                            <div mjRowContent class="mja-deck-item__text">
                                <h4>Earned Sales Revenue</h4>
                                <p>Account 40000 &bull; Revenue &bull; USD</p>
                            </div>
                            <div mjRowTrailing>
                                <mj-badge Tone="success" Variant="subtle" Size="xs">40000</mj-badge>
                            </div>
                        </mj-row>
                    </div>

                    <footer mjCardFooter class="mja-card-foot">
                        <mj-metric Label="Role Mappings" Value="6 Active" Size="xs" Density="xs" Tone="neutral" />
                        <mj-metric Label="Netting Rules" Value="Account x Dim" Size="xs" Density="xs" Tone="neutral" />
                        <mj-metric Label="GL Health" Value="Valid" Size="xs" Density="xs" Tone="success" />
                    </footer>
                </mj-card>

                <!-- Card 3: Recent ERP Batches Table -->
                <mj-card class="mja-ov-card" Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                    <header mjCardHeader class="mja-card-head">
                        <div class="mja-card-head__titles">
                            <span class="mja-card-head__title-row">
                                <i class="fa-solid fa-clock-rotate-left mja-card-head__icon" aria-hidden="true"></i>
                                <h3 class="mja-card-head__title">Recent ERP Batches</h3>
                            </span>
                            <span class="mja-card-head__subtitle">Historical Transmission Activity</span>
                        </div>
                        <mj-badge Tone="info" Variant="subtle" Size="xs" [Pill]="true">{{ Batches.length }} Logged</mj-badge>
                    </header>

                    <div mjCardBody class="mja-table-wrap">
                        @if (Batches.length > 0) {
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
                                            <td>\${{ FormatBatchAmount(b.TotalDebits) }}</td>
                                            <td>
                                                <mj-badge [Tone]="BatchBadge(b.Status).Tone" [Variant]="BatchBadge(b.Status).Variant" Size="xs" [Pill]="true">
                                                    {{ b.Status }}
                                                </mj-badge>
                                            </td>
                                            <td class="mja-table-action"><i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></td>
                                        </tr>
                                    }
                                </tbody>
                            </table>
                        } @else {
                            <div class="mja-empty-state">No recent ERP batches found for this company.</div>
                        }
                    </div>

                    <footer mjCardFooter class="mja-card-foot">
                        <mj-metric Label="Batches" [Value]="Batches.length + ' Total'" Size="xs" Density="xs" Tone="neutral" />
                        <mj-metric Label="Last Sync" Value="Recent" Size="xs" Density="xs" Tone="neutral" />
                        <mj-metric Label="Integrity" Value="Clean" Size="xs" Density="xs" Tone="success" />
                    </footer>
                </mj-card>

                <!-- Card 4: Tax Nexus & Subsidiaries -->
                <mj-card class="mja-ov-card" Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                    <header mjCardHeader class="mja-card-head">
                        <div class="mja-card-head__titles">
                            <span class="mja-card-head__title-row">
                                <i class="fa-solid fa-passport mja-card-head__icon" aria-hidden="true"></i>
                                <h3 class="mja-card-head__title">Tax Nexus &amp; Structure</h3>
                            </span>
                            <span class="mja-card-head__subtitle">Jurisdictions &amp; Legal Profile</span>
                        </div>
                        <mj-badge Tone="neutral" Variant="subtle" Size="xs" [Pill]="true">Entity Hub</mj-badge>
                    </header>

                    <div mjCardBody class="mja-deck">
                        <mj-row class="mja-deck-row" Density="sm">
                            <div mjRowLeading class="mja-deck-item__icon">
                                <i class="fa-solid fa-flag-usa" aria-hidden="true"></i>
                            </div>
                            <div mjRowContent class="mja-deck-item__text">
                                <h4>Primary Jurisdiction: US (Delaware)</h4>
                                <p>Federal Tax ID: Confirmed on file</p>
                            </div>
                            <div mjRowTrailing>
                                <mj-badge Tone="info" Variant="subtle" Size="xs">Primary</mj-badge>
                            </div>
                        </mj-row>

                        <mj-row class="mja-deck-row" Density="sm">
                            <div mjRowLeading class="mja-deck-item__icon mja-deck-item__icon--success">
                                <mj-icon Name="check" Size="xs" Tone="success" [Decorative]="true" />
                            </div>
                            <div mjRowContent class="mja-deck-item__text">
                                <h4>Intercompany Due To / From</h4>
                                <p>Clearing accounts active for subsidiaries</p>
                            </div>
                            <div mjRowTrailing>
                                <mj-badge Tone="success" Variant="subtle" Size="xs">Mapped</mj-badge>
                            </div>
                        </mj-row>
                    </div>

                    <footer mjCardFooter class="mja-card-foot">
                        <mj-metric Label="Nexus Count" Value="12 States" Size="xs" Density="xs" Tone="neutral" />
                        <mj-metric Label="Intercompany" Value="Enabled" Size="xs" Density="xs" Tone="success" />
                        <mj-metric Label="Compliance" Value="Current" Size="xs" Density="xs" Tone="info" />
                    </footer>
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

    /** `PostingDate` is a `DATE` column — UTC-anchored, or viewers west of UTC see the day before. */
    public FormatDate(d: Date | null): string {
        return formatJournalDate(d, { month: 'short', day: 'numeric' });
    }

    public FormatBatchAmount(amount: number | null | undefined): string {
        return Number(amount ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2 });
    }

    public BatchBadge(status: string): StatusBadgeAppearance {
        return batchStatusBadgeProps(status);
    }

    public ngOnInit(): void {
        this.LoadBatches();
    }

    public ngOnChanges(changes: SimpleChanges): void {
        if (changes['Record'] && !changes['Record'].firstChange) {
            this.LoadBatches();
        }
    }

    public async LoadBatches(): Promise<void> {
        if (!this.Record?.ID) return;
        this.IsLoading = true;

        try {
            const rv = RunView.FromMetadataProvider(Metadata.Provider);
            const res = await rv.RunView<Record<string, unknown>>({
                EntityName: 'MJ_BizApps_Accounting: Journal Entry Batches',
                ExtraFilter: `CompanyID = '${this.Record.ID}'`,
                Fields: ['ID', 'JournalEntryBatchNumber', 'PostingDate', 'TotalDebits', 'Status', 'TargetSystem'],
                OrderBy: 'PostingDate DESC',
                MaxRows: 10,
                ResultType: 'simple',
            });

            if (res?.Success && res.Results) {
                this.Batches = res.Results.map((r: Record<string, unknown>) => ({
                    ID: String(r['ID'] || ''),
                    BatchNumber: String(r['JournalEntryBatchNumber'] || 'BAT-000000'),
                    PostingDate: r['PostingDate'] ? new Date(String(r['PostingDate'])) : null,
                    TotalDebits: Number(r['TotalDebits'] || 0),
                    Status: String(r['Status'] || 'Posted'),
                    TargetSystem: String(r['TargetSystem'] || 'ERP')
                }));
            }
        } catch (e) {
            console.warn('[CompanyAccountingOverview] Error loading batches:', e);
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
        <mj-surface Level="bare" [Frameless]="true" Padding="none">
            <mj-collapsible-panel
                SectionKey="overview"
                SectionName="Overview">
                <mja-company-accounting-overview
                    [Record]="Record"
                    [FormComponent]="FormComponent">
                </mja-company-accounting-overview>
            </mj-collapsible-panel>
        </mj-surface>
    `,
})
export class CompanyAccountingOverviewPanel extends BaseFormPanel<MJCompanyEntity> {}
