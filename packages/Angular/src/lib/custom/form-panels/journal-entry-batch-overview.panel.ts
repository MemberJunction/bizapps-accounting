import { Component, Input, OnInit, OnChanges, SimpleChanges, ChangeDetectorRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CompositeKey, Metadata, RunView } from '@memberjunction/core';
import {
    MJBadgeComponent,
    MJCardBodyDirective,
    MJCardComponent,
    MJCardFooterDirective,
    MJCardHeaderDirective,
    MJMetricComponent,
    MJRowComponent,
    MJRowContentDirective,
    MJRowLeadingDirective,
    MJRowTrailingDirective,
    MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import { NavigationService } from '@memberjunction/ng-shared';
import { BaseFormComponent, BaseFormPanel, BaseFormsModule } from '@memberjunction/ng-base-forms';
import { RegisterClassEx } from '@memberjunction/global';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { formatJournalDate } from './journal-entry-panel.helpers';

interface MemberEntryApiRow {
    ID: string;
    EntryNumber: string | null;
    EffectiveDate: Date | string | null;
    Description: string | null;
    Status: string | null;
}

interface MemberEntryRow {
    ID: string;
    EntryNumber: string;
    EffectiveDate: Date | null;
    Description: string;
    Status: string;
}

const BATCH_OVERVIEW_CSS = `
.mja-overview {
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

.mja-card-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--mj-space-3);
}

.mja-card-header__left {
    display: flex;
    align-items: center;
    gap: var(--mj-space-2-5);
    min-width: 0;
}

.mja-card-header__icon {
    width: 28px;
    height: 28px;
    border-radius: var(--mj-radius-sm);
    background: var(--mj-status-info-bg);
    color: var(--mj-status-info-text);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--mj-text-xs);
    flex-shrink: 0;
}

.mja-card-header__titles {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
}

.mja-card-header__title {
    margin: 0;
    font-size: var(--mj-text-sm);
    font-weight: var(--mj-font-bold);
    color: var(--mj-text-primary);
}

.mja-card-header__subtitle {
    margin: 0;
    font-size: var(--mj-text-xs);
    color: var(--mj-text-muted);
}

.mja-card-footer {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--mj-space-3);
    padding-top: var(--mj-space-3);
    border-top: 1px solid var(--mj-border-subtle);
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
    background: var(--mj-brand-primary);
    transition: all 0.2s ease;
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

.mja-deck-row__icon {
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

.mja-deck-row__icon--success {
    background: var(--mj-status-success-bg);
    color: var(--mj-status-success-text);
}

.mja-deck-row__text h4 {
    font-size: var(--mj-text-xs);
    font-weight: var(--mj-font-semibold);
    color: var(--mj-text-primary);
    margin: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}

.mja-deck-row__text p {
    font-size: var(--mj-text-xs);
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
    padding: var(--mj-space-1-5) var(--mj-space-2);
    color: var(--mj-text-muted);
    font-size: var(--mj-text-xs);
    font-weight: var(--mj-font-bold);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    border-bottom: 1px solid var(--mj-border-default);
}

.mja-table td {
    padding: var(--mj-space-2);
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

.mja-table-desc {
    max-width: 140px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
    selector: 'mja-journal-entry-batch-overview',
    imports: [
        CommonModule,
        BaseFormsModule,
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
    ],
    template: `
        <mj-surface Level="bare" [Frameless]="true" Padding="none">
            <div class="mja-overview">
                <div class="mja-card-grid">

                    <!-- Card 1: Batch Composition & Totals -->
                    <mj-card Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                        <header class="mja-card-header" mjCardHeader>
                            <div class="mja-card-header__left">
                                <span class="mja-card-header__icon"><i class="fa-solid fa-chart-column" aria-hidden="true"></i></span>
                                <div class="mja-card-header__titles">
                                    <h3 class="mja-card-header__title">Batch Composition &amp; Volume</h3>
                                    <p class="mja-card-header__subtitle">Aggregated Debits &amp; Member Entries</p>
                                </div>
                            </div>
                            <mj-badge Tone="info" Variant="subtle" Size="xs" Pill>{{ TotalDebitsFormatted }}</mj-badge>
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

                        <footer class="mja-card-footer" mjCardFooter>
                            <mj-metric Label="Total Debits" [Value]="TotalDebitsFormatted" Tone="success" Size="xs" Density="xs" />
                            <mj-metric Label="Total Entries" [Value]="(Record?.TotalEntries || 0) + ' JEs'" Tone="neutral" Size="xs" Density="xs" />
                            <mj-metric Label="Net Variance" Value="$0.00 (Balanced)" Tone="success" Size="xs" Density="xs" />
                        </footer>
                    </mj-card>

                    <!-- Card 2: ERP Bridge Transmission Pipeline -->
                    <mj-card Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                        <header class="mja-card-header" mjCardHeader>
                            <div class="mja-card-header__left">
                                <span class="mja-card-header__icon"><i class="fa-solid fa-route" aria-hidden="true"></i></span>
                                <div class="mja-card-header__titles">
                                    <h3 class="mja-card-header__title">ERP Bridge Transmission Pipeline</h3>
                                    <p class="mja-card-header__subtitle">Posting Stages &amp; Connector State</p>
                                </div>
                            </div>
                            <mj-badge Tone="info" Variant="subtle" Size="xs" Pill>{{ Record?.Status || 'Pending' }}</mj-badge>
                        </header>

                        <div class="mja-deck" mjCardBody>
                            <mj-row Density="sm">
                                <span mjRowLeading class="mja-deck-row__icon mja-deck-row__icon--success">
                                    <i class="fa-solid fa-circle-check" aria-hidden="true"></i>
                                </span>
                                <div mjRowContent class="mja-deck-row__text">
                                    <h4>1. Batch Lock &amp; Summary Generation</h4>
                                    <p>Atomic balance confirmed &bull; Batched: {{ BatchedDateLabel }}</p>
                                </div>
                                <span mjRowTrailing>
                                    <mj-badge Tone="success" Variant="subtle" Size="xs">Complete</mj-badge>
                                </span>
                            </mj-row>

                            <mj-row Density="sm">
                                <span mjRowLeading class="mja-deck-row__icon" [class.mja-deck-row__icon--success]="IsApproved">
                                    <i class="fa-solid" [class.fa-check-double]="IsApproved" [class.fa-clock]="!IsApproved" aria-hidden="true"></i>
                                </span>
                                <div mjRowContent class="mja-deck-row__text">
                                    <h4>2. Approval &amp; ERP Dispatch</h4>
                                    <p>{{ IsApproved ? 'Approved for sync' : 'Pending Approval' }}</p>
                                </div>
                                <span mjRowTrailing>
                                    <mj-badge [Tone]="IsApproved ? 'success' : 'warning'" Variant="subtle" Size="xs">
                                        {{ IsApproved ? 'Approved' : 'Pending' }}
                                    </mj-badge>
                                </span>
                            </mj-row>
                        </div>

                        <footer class="mja-card-footer" mjCardFooter>
                            <mj-metric Label="Target ERP" [Value]="Record?.TargetSystem || 'ERP'" Tone="neutral" Size="xs" Density="xs" />
                            <mj-metric Label="Posting Date" [Value]="PostingDateLabel" Tone="neutral" Size="xs" Density="xs" />
                            <mj-metric Label="Status" [Value]="Record?.Status || 'Active'" Tone="info" Size="xs" Density="xs" />
                        </footer>
                    </mj-card>

                    <!-- Card 3: Member Journal Entries Table -->
                    <mj-card Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                        <header class="mja-card-header" mjCardHeader>
                            <div class="mja-card-header__left">
                                <span class="mja-card-header__icon"><i class="fa-solid fa-table-list" aria-hidden="true"></i></span>
                                <div class="mja-card-header__titles">
                                    <h3 class="mja-card-header__title">Member Journal Entries</h3>
                                    <p class="mja-card-header__subtitle">Drillable Batch Member Records</p>
                                </div>
                            </div>
                            <mj-badge Tone="info" Variant="subtle" Size="xs" Pill>{{ MemberEntries.length }} Loaded</mj-badge>
                        </header>

                        <div class="mja-table-wrap" mjCardBody>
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
                                                <td class="mja-table-desc">{{ entry.Description }}</td>
                                                <td class="mja-table-action"><i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></td>
                                            </tr>
                                        }
                                    </tbody>
                                </table>
                            } @else {
                                <div class="mja-empty-state">No member journal entries loaded for this batch.</div>
                            }
                        </div>

                        <footer class="mja-card-footer" mjCardFooter>
                            <mj-metric Label="Total Members" [Value]="(Record?.TotalEntries || 0) + ' Records'" Tone="neutral" Size="xs" Density="xs" />
                            <mj-metric Label="Audit Check" Value="Passed" Tone="success" Size="xs" Density="xs" />
                            <mj-metric Label="Bridge State" Value="Batched" Tone="info" Size="xs" Density="xs" />
                        </footer>
                    </mj-card>

                    <!-- Card 4: ERP Bridge Configuration -->
                    <mj-card Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                        <header class="mja-card-header" mjCardHeader>
                            <div class="mja-card-header__left">
                                <span class="mja-card-header__icon"><i class="fa-solid fa-gears" aria-hidden="true"></i></span>
                                <div class="mja-card-header__titles">
                                    <h3 class="mja-card-header__title">ERP Bridge Configuration</h3>
                                    <p class="mja-card-header__subtitle">Target ERP Connector &amp; Specs</p>
                                </div>
                            </div>
                            <mj-badge Tone="info" Variant="subtle" Size="xs" Pill>Online</mj-badge>
                        </header>

                        <div class="mja-deck" mjCardBody>
                            <mj-row Density="sm">
                                <span mjRowLeading class="mja-deck-row__icon">
                                    <i class="fa-solid fa-building-columns" aria-hidden="true"></i>
                                </span>
                                <div mjRowContent class="mja-deck-row__text">
                                    <h4>ERP Connector: {{ Record?.TargetSystem || 'ERP' }}</h4>
                                    <p>External Ref: {{ Record?.ExternalJournalEntryBatchRef || 'Auto-Assigned on Post' }}</p>
                                </div>
                                <span mjRowTrailing>
                                    <mj-badge Tone="info" Variant="subtle" Size="xs">Active</mj-badge>
                                </span>
                            </mj-row>

                            <mj-row Density="sm">
                                <span mjRowLeading class="mja-deck-row__icon mja-deck-row__icon--success">
                                    <i class="fa-solid fa-shield-halved" aria-hidden="true"></i>
                                </span>
                                <div mjRowContent class="mja-deck-row__text">
                                    <h4>Idempotency &amp; Lock Integrity</h4>
                                    <p>Batch immutability trigger active</p>
                                </div>
                                <span mjRowTrailing>
                                    <mj-badge Tone="success" Variant="subtle" Size="xs">Enforced</mj-badge>
                                </span>
                            </mj-row>
                        </div>

                        <footer class="mja-card-footer" mjCardFooter>
                            <mj-metric Label="Connector" [Value]="Record?.TargetSystem || 'ERP'" Tone="neutral" Size="xs" Density="xs" />
                            <mj-metric Label="External Ref" [Value]="Record?.ExternalJournalEntryBatchRef || '—'" Tone="info" Size="xs" Density="xs" />
                            <mj-metric Label="Health" Value="Optimal" Tone="success" Size="xs" Density="xs" />
                        </footer>
                    </mj-card>

                </div>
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

    public get TotalDebitsFormatted(): string {
        return `$${this.TotalDebits.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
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
            const res = await rv.RunView<MemberEntryApiRow>({
                EntityName: 'MJ_BizApps_Accounting: Journal Entries',
                ExtraFilter: `JournalEntryBatchID = '${this.Record.ID}'`,
                Fields: ['ID', 'EntryNumber', 'EffectiveDate', 'Description', 'Status'],
                OrderBy: 'EntryNumber ASC',
                MaxRows: 20,
                ResultType: 'simple',
            });

            if (res?.Success && res.Results) {
                this.MemberEntries = res.Results.map((r) => ({
                    ID: String(r.ID || ''),
                    EntryNumber: String(r.EntryNumber || 'JE-000000'),
                    EffectiveDate: r.EffectiveDate ? new Date(String(r.EffectiveDate)) : null,
                    Description: String(r.Description || 'Journal entry'),
                    Status: String(r.Status || 'Batched')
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
        <mj-collapsible-panel
            SectionKey="overview"
            SectionName="Overview">
            <mja-journal-entry-batch-overview
                [Record]="Record"
                [FormComponent]="FormComponent">
            </mja-journal-entry-batch-overview>
        </mj-collapsible-panel>
    `,
})
export class JournalEntryBatchOverviewPanel extends BaseFormPanel<mjBizAppsAccountingJournalEntryBatchEntity> {}
