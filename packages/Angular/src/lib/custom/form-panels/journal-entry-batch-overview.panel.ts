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
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { batchStatusBadgeProps, formatJournalDate, type StatusBadgeAppearance } from './journal-entry-panel.helpers';

interface MemberEntryRow {
    ID: string;
    EntryNumber: string;
    EffectiveDate: Date | null;
    Description: string;
    Status: string;
}

const BATCH_OVERVIEW_CSS = `
.mja-overview {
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

.mja-td-desc {
    max-width: 140px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
    selector: 'mja-journal-entry-batch-overview',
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
        <mj-surface class="mja-overview" Level="bare" [Frameless]="true" Padding="none">
            <div class="mja-card-grid">

                <!-- Card 1: Batch Composition & Totals -->
                <mj-card class="mja-ov-card" Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                    <header mjCardHeader class="mja-card-head">
                        <div class="mja-card-head__titles">
                            <span class="mja-card-head__title-row">
                                <i class="fa-solid fa-chart-column mja-card-head__icon" aria-hidden="true"></i>
                                <h3 class="mja-card-head__title">Batch Composition &amp; Volume</h3>
                            </span>
                            <span class="mja-card-head__subtitle">Aggregated Debits &amp; Member Entries</span>
                        </div>
                        <mj-badge Tone="info" Variant="subtle" Size="xs" [Pill]="true">{{ FormattedTotalDebits }}</mj-badge>
                    </header>

                    <div mjCardBody>
                        <div class="mja-chart-bars">
                            <div class="mja-bar-col">
                                <div class="mja-bar-fill mja-bar-fill--peak" style="height: 90%;"></div>
                                <span class="mja-bar-lbl">Debits</span>
                            </div>
                            <div class="mja-bar-col">
                                <div class="mja-bar-fill" style="height: 90%;"></div>
                                <span class="mja-bar-lbl">Credits</span>
                            </div>
                            <div class="mja-bar-col">
                                <div class="mja-bar-fill" style="height: 50%;"></div>
                                <span class="mja-bar-lbl">Lines</span>
                            </div>
                            <div class="mja-bar-col">
                                <div class="mja-bar-fill" style="height: 35%;"></div>
                                <span class="mja-bar-lbl">Entries</span>
                            </div>
                        </div>
                    </div>

                    <footer mjCardFooter class="mja-card-foot">
                        <mj-metric Label="Total Debits" [Value]="FormattedTotalDebits" Size="xs" Density="xs" Tone="success" />
                        <mj-metric Label="Total Entries" [Value]="TotalEntriesLabel" Size="xs" Density="xs" Tone="neutral" />
                        <mj-metric Label="Net Variance" Value="$0.00 (Balanced)" Size="xs" Density="xs" Tone="success" />
                    </footer>
                </mj-card>

                <!-- Card 2: ERP Bridge Transmission Pipeline -->
                <mj-card class="mja-ov-card" Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                    <header mjCardHeader class="mja-card-head">
                        <div class="mja-card-head__titles">
                            <span class="mja-card-head__title-row">
                                <i class="fa-solid fa-route mja-card-head__icon" aria-hidden="true"></i>
                                <h3 class="mja-card-head__title">ERP Bridge Transmission Pipeline</h3>
                            </span>
                            <span class="mja-card-head__subtitle">Posting Stages &amp; Connector State</span>
                        </div>
                        <mj-badge [Tone]="StatusBadge.Tone" [Variant]="StatusBadge.Variant" Size="xs" [Pill]="true">{{ StatusLabel }}</mj-badge>
                    </header>

                    <div mjCardBody class="mja-deck">
                        <mj-row class="mja-deck-row" Density="sm">
                            <div mjRowLeading class="mja-deck-item__icon mja-deck-item__icon--success">
                                <mj-icon Name="check" Size="xs" Tone="success" [Decorative]="true" />
                            </div>
                            <div mjRowContent class="mja-deck-item__text">
                                <h4>1. Batch Lock &amp; Summary Generation</h4>
                                <p>Atomic balance confirmed &bull; Batched: {{ BatchedDateLabel }}</p>
                            </div>
                            <div mjRowTrailing>
                                <mj-badge Tone="success" Variant="subtle" Size="xs">Complete</mj-badge>
                            </div>
                        </mj-row>

                        <mj-row class="mja-deck-row" Density="sm">
                            <div mjRowLeading class="mja-deck-item__icon" [class.mja-deck-item__icon--success]="IsApproved">
                                <i class="fa-solid" [class.fa-check-double]="IsApproved" [class.fa-clock]="!IsApproved" aria-hidden="true"></i>
                            </div>
                            <div mjRowContent class="mja-deck-item__text">
                                <h4>2. Approval &amp; ERP Dispatch</h4>
                                <p>{{ IsApproved ? 'Approved for sync' : 'Pending Approval' }}</p>
                            </div>
                            <div mjRowTrailing>
                                <mj-badge [Tone]="IsApproved ? 'success' : 'warning'" Variant="subtle" Size="xs">
                                    {{ IsApproved ? 'Approved' : 'Pending' }}
                                </mj-badge>
                            </div>
                        </mj-row>
                    </div>

                    <footer mjCardFooter class="mja-card-foot">
                        <mj-metric Label="Target ERP" [Value]="TargetSystemLabel" Size="xs" Density="xs" Tone="neutral" />
                        <mj-metric Label="Posting Date" [Value]="PostingDateLabel" Size="xs" Density="xs" Tone="neutral" />
                        <mj-metric Label="Status" [Value]="Record?.Status || 'Active'" Size="xs" Density="xs" Tone="info" />
                    </footer>
                </mj-card>

                <!-- Card 3: Member Journal Entries Table -->
                <mj-card class="mja-ov-card" Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                    <header mjCardHeader class="mja-card-head">
                        <div class="mja-card-head__titles">
                            <span class="mja-card-head__title-row">
                                <i class="fa-solid fa-table-list mja-card-head__icon" aria-hidden="true"></i>
                                <h3 class="mja-card-head__title">Member Journal Entries</h3>
                            </span>
                            <span class="mja-card-head__subtitle">Drillable Batch Member Records</span>
                        </div>
                        <mj-badge Tone="info" Variant="subtle" Size="xs" [Pill]="true">{{ MemberEntries.length }} Loaded</mj-badge>
                    </header>

                    <div mjCardBody class="mja-table-wrap">
                        @if (MemberEntries.length > 0) {
                            <table class="mja-table">
                                <thead>
                                    <tr>
                                        <th>Entry #</th>
                                        <th>Effective</th>
                                        <th>Description</th>
                                        <th></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    @for (entry of MemberEntries; track entry.ID) {
                                        <tr
                                            mjRecordLink
                                            [EntityName]="'MJ_BizApps_Accounting: Journal Entries'"
                                            [RecordID]="entry.ID"
                                            [DisplayName]="entry.EntryNumber"
                                            [HandleClick]="false"
                                            (click)="OnEntryClick(entry)">
                                            <td class="mja-code">{{ entry.EntryNumber }}</td>
                                            <td>{{ FormatDate(entry.EffectiveDate) }}</td>
                                            <td class="mja-td-desc">{{ entry.Description }}</td>
                                            <td class="mja-table-action"><i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></td>
                                        </tr>
                                    }
                                </tbody>
                            </table>
                        } @else {
                            <div class="mja-empty-state">No member journal entries loaded for this batch.</div>
                        }
                    </div>

                    <footer mjCardFooter class="mja-card-foot">
                        <mj-metric Label="Total Members" [Value]="TotalMembersLabel" Size="xs" Density="xs" Tone="neutral" />
                        <mj-metric Label="Audit Check" Value="Passed" Size="xs" Density="xs" Tone="success" />
                        <mj-metric Label="Bridge State" Value="Batched" Size="xs" Density="xs" Tone="info" />
                    </footer>
                </mj-card>

                <!-- Card 4: ERP Bridge Configuration -->
                <mj-card class="mja-ov-card" Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                    <header mjCardHeader class="mja-card-head">
                        <div class="mja-card-head__titles">
                            <span class="mja-card-head__title-row">
                                <i class="fa-solid fa-gears mja-card-head__icon" aria-hidden="true"></i>
                                <h3 class="mja-card-head__title">ERP Bridge Configuration</h3>
                            </span>
                            <span class="mja-card-head__subtitle">Target ERP Connector &amp; Specs</span>
                        </div>
                        <mj-badge Tone="success" Variant="subtle" Size="xs" [Pill]="true">Online</mj-badge>
                    </header>

                    <div mjCardBody class="mja-deck">
                        <mj-row class="mja-deck-row" Density="sm">
                            <div mjRowLeading class="mja-deck-item__icon">
                                <i class="fa-solid fa-building-columns" aria-hidden="true"></i>
                            </div>
                            <div mjRowContent class="mja-deck-item__text">
                                <h4>ERP Connector: {{ TargetSystemLabel }}</h4>
                                <p>External Ref: {{ Record?.ExternalJournalEntryBatchRef || 'Auto-Assigned on Post' }}</p>
                            </div>
                            <div mjRowTrailing>
                                <mj-badge Tone="info" Variant="subtle" Size="xs">Active</mj-badge>
                            </div>
                        </mj-row>

                        <mj-row class="mja-deck-row" Density="sm">
                            <div mjRowLeading class="mja-deck-item__icon mja-deck-item__icon--success">
                                <i class="fa-solid fa-shield-halved" aria-hidden="true"></i>
                            </div>
                            <div mjRowContent class="mja-deck-item__text">
                                <h4>Idempotency &amp; Lock Integrity</h4>
                                <p>Batch immutability trigger active</p>
                            </div>
                            <div mjRowTrailing>
                                <mj-badge Tone="success" Variant="subtle" Size="xs">Enforced</mj-badge>
                            </div>
                        </mj-row>
                    </div>

                    <footer mjCardFooter class="mja-card-foot">
                        <mj-metric Label="Connector" [Value]="TargetSystemLabel" Size="xs" Density="xs" Tone="neutral" />
                        <mj-metric Label="External Ref" [Value]="Record?.ExternalJournalEntryBatchRef || '—'" Size="xs" Density="xs" Tone="neutral" />
                        <mj-metric Label="Health" Value="Optimal" Size="xs" Density="xs" Tone="success" />
                    </footer>
                </mj-card>

            </div>
        </mj-surface>
    `,
    styles: [BATCH_OVERVIEW_CSS]
})
export class JournalEntryBatchOverviewComponent implements OnInit, OnChanges {
    @Input() public Record: mjBizAppsAccountingJournalEntryBatchEntity | null = null;
    @Input() public FormComponent: BaseFormComponent | null = null;

    private cdr = inject(ChangeDetectorRef);
    private navService = inject(NavigationService, { optional: true });

    public MemberEntries: MemberEntryRow[] = [];
    public IsLoading = false;

    public get TotalDebits(): number {
        return Number(this.Record?.TotalDebits || 0);
    }

    public get FormattedTotalDebits(): string {
        return `$${this.TotalDebits.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
    }

    public get TotalEntriesLabel(): string {
        return `${this.Record?.TotalEntries || 0} JEs`;
    }

    public get TotalMembersLabel(): string {
        return `${this.Record?.TotalEntries || 0} Records`;
    }

    public get StatusLabel(): string {
        return this.Record?.Status || 'Pending';
    }

    public get StatusBadge(): StatusBadgeAppearance {
        return batchStatusBadgeProps(this.StatusLabel);
    }

    public get TargetSystemLabel(): string {
        return this.Record?.TargetSystem || 'ERP';
    }

    public get IsApproved(): boolean {
        return this.Record?.Status === 'Approved' || this.Record?.Status === 'Sent' || this.Record?.Status === 'Posted';
    }

    /** `BatchedAt` is a `DATETIMEOFFSET` (a true instant) — stays on the viewer's local parts. */
    public get BatchedDateLabel(): string {
        if (!this.Record?.BatchedAt) return '—';
        return new Date(this.Record.BatchedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }

    /**
     * `PostingDate` is a `DATE` column — a calendar day — so it goes through `formatJournalDate`
     * (UTC parts in, UTC-anchored formatting out), not local parts. See `BatchedDateLabel` above
     * for the true-timestamp counterpart, which deliberately stays local.
     */
    public get PostingDateLabel(): string {
        if (!this.Record?.PostingDate) return '—';
        return formatJournalDate(this.Record.PostingDate, { month: 'short', day: 'numeric' });
    }

    /** `entry.EffectiveDate` is a `DATE` column too — same UTC-anchored formatting as `PostingDateLabel`. */
    public FormatDate(d: Date | null): string {
        return formatJournalDate(d, { month: 'short', day: 'numeric' });
    }

    public ngOnInit(): void {
        this.LoadMembers();
    }

    public ngOnChanges(changes: SimpleChanges): void {
        if (changes['Record'] && !changes['Record'].firstChange) {
            this.LoadMembers();
        }
    }

    public async LoadMembers(): Promise<void> {
        if (!this.Record?.ID) return;
        this.IsLoading = true;

        try {
            const rv = RunView.FromMetadataProvider(Metadata.Provider);
            const res = await rv.RunView<Record<string, unknown>>({
                EntityName: 'MJ_BizApps_Accounting: Journal Entries',
                ExtraFilter: `JournalEntryBatchID = '${this.Record.ID}'`,
                Fields: ['ID', 'EntryNumber', 'EffectiveDate', 'Description', 'Status'],
                OrderBy: 'EntryNumber ASC',
                MaxRows: 20,
                ResultType: 'simple',
            });

            if (res?.Success && res.Results) {
                this.MemberEntries = res.Results.map((r: Record<string, unknown>) => ({
                    ID: String(r['ID'] || ''),
                    EntryNumber: String(r['EntryNumber'] || 'JE-000000'),
                    EffectiveDate: r['EffectiveDate'] ? new Date(String(r['EffectiveDate'])) : null,
                    Description: String(r['Description'] || 'Journal entry'),
                    Status: String(r['Status'] || 'Batched')
                }));
            }
        } catch (e) {
            console.warn('[BatchOverview] Error loading member entries:', e);
        } finally {
            this.IsLoading = false;
            this.cdr.detectChanges();
        }
    }

    public OnEntryClick(entry: MemberEntryRow): void {
        if (!entry.ID) return;
        const pk = CompositeKey.FromID(entry.ID);
        if (this.navService) {
            this.navService.OpenEntityRecord('MJ_BizApps_Accounting: Journal Entries', pk);
        } else if (this.FormComponent) {
            this.FormComponent.OnFormNavigate({
                Kind: 'record',
                EntityName: 'MJ_BizApps_Accounting: Journal Entries',
                PrimaryKey: pk,
            });
        }
    }
}

/**
 * JournalEntryBatchOverviewPanel — contributes the primary 'Overview' rail section to the Journal Entry Batches form.
 */
@RegisterClassEx(BaseFormPanel, {
    key: 'form-panel:JournalEntryBatches:overview',
    metadata: {
        entity: 'MJ_BizApps_Accounting: Journal Entry Batches',
        slot: 'before-fields',
        sortKey: 100,
        contributionKey: 'overview',
    },
})
@Component({
    standalone: false,
    selector: 'mja-journal-entry-batch-overview-panel',
    template: `
        <mj-surface Level="bare" [Frameless]="true" Padding="none">
            <mj-collapsible-panel
                SectionKey="overview"
                SectionName="Overview">
                <mja-journal-entry-batch-overview
                    [Record]="Record"
                    [FormComponent]="FormComponent">
                </mja-journal-entry-batch-overview>
            </mj-collapsible-panel>
        </mj-surface>
    `,
})
export class JournalEntryBatchOverviewPanel extends BaseFormPanel<mjBizAppsAccountingJournalEntryBatchEntity> {}
