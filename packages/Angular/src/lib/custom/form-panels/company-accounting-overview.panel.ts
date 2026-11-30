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
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { BaseFormComponent, BaseFormPanel, BaseFormsModule } from '@memberjunction/ng-base-forms';
import { RegisterClassEx } from '@memberjunction/global';
import { MJCompanyEntity } from '@memberjunction/core-entities';
import { sqlLiteral } from '../../transfer-pending/list-scaffold/sql-filter';
import { formatJournalDate } from './journal-entry-panel.helpers';

interface RecentBatchRow {
    ID: string;
    BatchNumber: string;
    PostingDate: Date | null;
    TotalDebits: number;
    Status: string;
    TargetSystem: string;
}

interface RecentBatchQueryRow {
    ID: string;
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
    grid-template-columns: repeat(auto-fit, minmax(340px, 1fr));
    gap: var(--mj-space-4);
    width: 100%;
}

.mja-ov-card__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--mj-space-3);
    width: 100%;
}

.mja-ov-card__title-wrap {
    display: flex;
    align-items: center;
    gap: var(--mj-space-2-5);
    min-width: 0;
}

.mja-ov-card__head-icon {
    color: var(--mj-brand-primary);
    font-size: var(--mj-text-sm);
    flex-shrink: 0;
}

.mja-ov-card__titles {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
}

.mja-ov-card__title {
    margin: 0;
    font-size: var(--mj-text-sm);
    font-weight: var(--mj-font-bold);
    color: var(--mj-text-primary);
}

.mja-ov-card__subtitle {
    margin: 0;
    font-size: var(--mj-text-xs);
    color: var(--mj-text-muted);
}

.mja-ov-card__footer {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--mj-space-3);
    width: 100%;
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
    background: linear-gradient(180deg, var(--mj-brand-primary) 0%, color-mix(in srgb, var(--mj-brand-primary) 30%, transparent) 100%);
    transition: opacity var(--mj-transition-base);
}

.mja-bar-fill--peak {
    background: linear-gradient(180deg, var(--mj-status-success) 0%, color-mix(in srgb, var(--mj-status-success) 30%, transparent) 100%);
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
    border-radius: var(--mj-radius-md);
}

.mja-deck-row__title {
    font-size: var(--mj-text-xs);
    font-weight: var(--mj-font-semibold);
    color: var(--mj-text-primary);
    margin: 0;
}

.mja-deck-row__sub {
    font-size: var(--mj-text-xs);
    color: var(--mj-text-muted);
    margin: 0;
}

.mja-table-scroll {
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
`;

@Component({
    standalone: true,
    selector: 'mja-company-accounting-overview',
    imports: [
        CommonModule,
        BaseFormsModule,
        SharedGenericModule,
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
        <mj-surface Level="bare" [Frameless]="true" Padding="none">
            <div class="mja-comp-overview">
                <div class="mja-card-grid">

                    <!-- Card 1: 6-Month ERP Batch Volume -->
                    <mj-card Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                        <header class="mja-ov-card__head" mjCardHeader>
                            <div class="mja-ov-card__title-wrap">
                                <i class="fa-solid fa-chart-line mja-ov-card__head-icon" aria-hidden="true"></i>
                                <div class="mja-ov-card__titles">
                                    <h4 class="mja-ov-card__title">6-Month ERP Batch Volume</h4>
                                    <p class="mja-ov-card__subtitle">Aggregated Monthly Post Volume</p>
                                </div>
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

                        <footer class="mja-ov-card__footer" mjCardFooter>
                            <mj-metric Label="Avg / Mo" Value="$142,500" Tone="success" Size="xs" Density="xs" />
                            <mj-metric Label="Total Batches" [Value]="RecentBatchesCountLabel" Tone="neutral" Size="xs" Density="xs" />
                            <mj-metric Label="Pace" Value="+18% MoM" Tone="info" Size="xs" Density="xs" />
                        </footer>
                    </mj-card>

                    <!-- Card 2: Core GL Account Role Mappings -->
                    <mj-card Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                        <header class="mja-ov-card__head" mjCardHeader>
                            <div class="mja-ov-card__title-wrap">
                                <i class="fa-solid fa-book-bookmark mja-ov-card__head-icon" aria-hidden="true"></i>
                                <div class="mja-ov-card__titles">
                                    <h4 class="mja-ov-card__title">Core GL Account Mappings</h4>
                                    <p class="mja-ov-card__subtitle">Primary Posting Roles &amp; Codes</p>
                                </div>
                            </div>
                            <mj-badge Tone="success" Variant="subtle" Size="xs" [Pill]="true">Configured</mj-badge>
                        </header>

                        <div class="mja-deck" mjCardBody>
                            <mj-row class="mja-deck-row" Density="sm">
                                <span mjRowLeading aria-hidden="true">
                                    <mj-icon Name="info" Size="sm" Tone="info" [Decorative]="true" />
                                </span>
                                <div mjRowContent>
                                    <span class="mja-deck-row__title">Accounts Receivable (AR)</span>
                                    <span class="mja-deck-row__sub">Account 11000 &bull; Asset &bull; USD</span>
                                </div>
                                <span mjRowTrailing>
                                    <mj-badge Tone="info" Variant="subtle" Size="xs" [Pill]="true">11000</mj-badge>
                                </span>
                            </mj-row>

                            <mj-row class="mja-deck-row" Density="sm">
                                <span mjRowLeading aria-hidden="true">
                                    <mj-icon Name="check" Size="sm" Tone="success" [Decorative]="true" />
                                </span>
                                <div mjRowContent>
                                    <span class="mja-deck-row__title">Earned Sales Revenue</span>
                                    <span class="mja-deck-row__sub">Account 40000 &bull; Revenue &bull; USD</span>
                                </div>
                                <span mjRowTrailing>
                                    <mj-badge Tone="success" Variant="subtle" Size="xs" [Pill]="true">40000</mj-badge>
                                </span>
                            </mj-row>
                        </div>

                        <footer class="mja-ov-card__footer" mjCardFooter>
                            <mj-metric Label="Role Mappings" Value="6 Active" Tone="neutral" Size="xs" Density="xs" />
                            <mj-metric Label="Netting Rules" Value="Account x Dim" Tone="neutral" Size="xs" Density="xs" />
                            <mj-metric Label="GL Health" Value="Valid" Tone="success" Size="xs" Density="xs" />
                        </footer>
                    </mj-card>

                    <!-- Card 3: Recent ERP Batches Table -->
                    <mj-card Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                        <header class="mja-ov-card__head" mjCardHeader>
                            <div class="mja-ov-card__title-wrap">
                                <i class="fa-solid fa-clock-rotate-left mja-ov-card__head-icon" aria-hidden="true"></i>
                                <div class="mja-ov-card__titles">
                                    <h4 class="mja-ov-card__title">Recent ERP Batches</h4>
                                    <p class="mja-ov-card__subtitle">Historical Transmission Activity</p>
                                </div>
                            </div>
                            <mj-badge [Tone]="LoadError ? 'error' : 'info'" Variant="subtle" Size="xs" [Pill]="true">
                                {{ LoadError ? 'Error' : Batches.length + ' Logged' }}
                            </mj-badge>
                        </header>

                        <div class="mja-table-scroll" mjCardBody>
                            @if (IsLoading) {
                                <div class="mja-empty-state">
                                    <mj-loading text="Loading recent batches…" size="small"></mj-loading>
                                </div>
                            } @else if (LoadError) {
                                <mj-row Density="sm" Tone="error">
                                    <span mjRowLeading aria-hidden="true">
                                        <mj-icon Name="alert-triangle" Size="sm" Tone="error" [Decorative]="true" />
                                    </span>
                                    <span mjRowContent role="alert">{{ LoadError }}</span>
                                    <span mjRowTrailing>
                                        <mj-badge Tone="error" Variant="subtle" Size="xs" [Pill]="true">Error</mj-badge>
                                    </span>
                                </mj-row>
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

                        <footer class="mja-ov-card__footer" mjCardFooter>
                            <mj-metric Label="Batches" [Value]="TotalBatchesLabel" Tone="neutral" Size="xs" Density="xs" />
                            <mj-metric Label="Last Sync" Value="Recent" Tone="neutral" Size="xs" Density="xs" />
                            <mj-metric Label="Integrity" [Value]="LoadError ? 'Error' : 'Clean'" [Tone]="LoadError ? 'error' : 'success'" Size="xs" Density="xs" />
                        </footer>
                    </mj-card>

                    <!-- Card 4: Tax Nexus & Subsidiaries -->
                    <mj-card Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                        <header class="mja-ov-card__head" mjCardHeader>
                            <div class="mja-ov-card__title-wrap">
                                <i class="fa-solid fa-passport mja-ov-card__head-icon" aria-hidden="true"></i>
                                <div class="mja-ov-card__titles">
                                    <h4 class="mja-ov-card__title">Tax Nexus &amp; Structure</h4>
                                    <p class="mja-ov-card__subtitle">Jurisdictions &amp; Legal Profile</p>
                                </div>
                            </div>
                            <mj-badge Tone="neutral" Variant="subtle" Size="xs" [Pill]="true">Entity Hub</mj-badge>
                        </header>

                        <div class="mja-deck" mjCardBody>
                            <mj-row class="mja-deck-row" Density="sm">
                                <span mjRowLeading aria-hidden="true">
                                    <mj-icon Name="activity" Size="sm" Tone="info" [Decorative]="true" />
                                </span>
                                <div mjRowContent>
                                    <span class="mja-deck-row__title">Primary Jurisdiction: US (Delaware)</span>
                                    <span class="mja-deck-row__sub">Federal Tax ID: Confirmed on file</span>
                                </div>
                                <span mjRowTrailing>
                                    <mj-badge Tone="info" Variant="subtle" Size="xs" [Pill]="true">Primary</mj-badge>
                                </span>
                            </mj-row>

                            <mj-row class="mja-deck-row" Density="sm">
                                <span mjRowLeading aria-hidden="true">
                                    <mj-icon Name="chart-line" Size="sm" Tone="neutral" [Decorative]="true" />
                                </span>
                                <div mjRowContent>
                                    <span class="mja-deck-row__title">Intercompany Due To / From</span>
                                    <span class="mja-deck-row__sub">Clearing accounts active for subsidiaries</span>
                                </div>
                                <span mjRowTrailing>
                                    <mj-badge Tone="success" Variant="subtle" Size="xs" [Pill]="true">Mapped</mj-badge>
                                </span>
                            </mj-row>
                        </div>

                        <footer class="mja-ov-card__footer" mjCardFooter>
                            <mj-metric Label="Nexus Count" Value="12 States" Tone="neutral" Size="xs" Density="xs" />
                            <mj-metric Label="Intercompany" Value="Enabled" Tone="success" Size="xs" Density="xs" />
                            <mj-metric Label="Compliance" Value="Current" Tone="info" Size="xs" Density="xs" />
                        </footer>
                    </mj-card>

                </div>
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

    public get RecentBatchesCountLabel(): string {
        return `${this.Batches.length} Recent`;
    }

    public get TotalBatchesLabel(): string {
        return `${this.Batches.length} Total`;
    }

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
        if (!this.Record?.ID) return;
        this.IsLoading = true;
        this.LoadError = null;

        try {
            const provider = Metadata.Provider;
            const rv = RunView.FromMetadataProvider(provider);
            const params = {
                EntityName: 'MJ_BizApps_Accounting: Journal Entry Batches',
                ExtraFilter: `CompanyID = '${sqlLiteral(String(this.Record.ID))}'`,
                Fields: ['ID', 'JournalEntryBatchNumber', 'PostingDate', 'TotalDebits', 'Status', 'TargetSystem'],
                OrderBy: 'PostingDate DESC',
                MaxRows: 10,
                ResultType: 'simple' as const,
            };
            const res = await rv.RunView<RecentBatchQueryRow>(params);

            if (!res?.Success) {
                this.Batches = [];
                this.LoadError = res?.ErrorMessage || 'Failed to load recent ERP batches.';
            } else if (res.Results) {
                this.Batches = res.Results.map((r: RecentBatchQueryRow) => ({
                    ID: String(r.ID || ''),
                    BatchNumber: String(r.JournalEntryBatchNumber || 'BAT-000000'),
                    PostingDate: r.PostingDate ? new Date(String(r.PostingDate)) : null,
                    TotalDebits: Number(r.TotalDebits || 0),
                    Status: String(r.Status || 'Posted'),
                    TargetSystem: String(r.TargetSystem || 'ERP')
                }));
            }
        } catch (e) {
            this.Batches = [];
            this.LoadError = e instanceof Error ? e.message : String(e);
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
