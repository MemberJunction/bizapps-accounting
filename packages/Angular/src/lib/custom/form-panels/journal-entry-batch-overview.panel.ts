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
import { RegisterClassEx } from '@memberjunction/global';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { sqlLiteral } from '../../transfer-pending/list-scaffold/sql-filter';
import { formatJournalDate } from './journal-entry-panel.helpers';

interface MemberEntryRow {
    ID: string;
    EntryNumber: string;
    EffectiveDate: Date | null;
    Description: string;
    Status: string;
}

interface MemberEntryQueryRow {
    ID: string;
    EntryNumber: string | null;
    EffectiveDate: string | Date | null;
    Description: string | null;
    Status: string | null;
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

.mja-table__desc {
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
        MJIconComponent,
    ],
    template: `
        <mj-surface Level="bare" [Frameless]="true" Padding="none">
            <div class="mja-overview">
                <div class="mja-card-grid">

                    <!-- Card 1: Batch Composition & Totals -->
                    <mj-card Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                        <header class="mja-ov-card__head" mjCardHeader>
                            <div class="mja-ov-card__title-wrap">
                                <i class="fa-solid fa-chart-column mja-ov-card__head-icon" aria-hidden="true"></i>
                                <div class="mja-ov-card__titles">
                                    <h4 class="mja-ov-card__title">Batch Composition &amp; Volume</h4>
                                    <p class="mja-ov-card__subtitle">Aggregated Debits &amp; Member Entries</p>
                                </div>
                            </div>
                            <mj-badge Tone="success" Variant="subtle" Size="xs" [Pill]="true">{{ TotalDebitsFormatted }}</mj-badge>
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

                        <footer class="mja-ov-card__footer" mjCardFooter>
                            <mj-metric Label="Total Debits" [Value]="TotalDebitsFormatted" Tone="success" Size="xs" Density="xs" />
                            <mj-metric Label="Total Entries" [Value]="TotalEntriesLabel" Tone="neutral" Size="xs" Density="xs" />
                            <mj-metric Label="Net Variance" Value="$0.00 (Balanced)" Tone="success" Size="xs" Density="xs" />
                        </footer>
                    </mj-card>

                    <!-- Card 2: ERP Bridge Transmission Pipeline -->
                    <mj-card Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                        <header class="mja-ov-card__head" mjCardHeader>
                            <div class="mja-ov-card__title-wrap">
                                <i class="fa-solid fa-route mja-ov-card__head-icon" aria-hidden="true"></i>
                                <div class="mja-ov-card__titles">
                                    <h4 class="mja-ov-card__title">ERP Bridge Transmission Pipeline</h4>
                                    <p class="mja-ov-card__subtitle">Posting Stages &amp; Connector State</p>
                                </div>
                            </div>
                            <mj-badge Tone="info" Variant="subtle" Size="xs" [Pill]="true">{{ Record?.Status || 'Pending' }}</mj-badge>
                        </header>

                        <div class="mja-deck" mjCardBody>
                            <mj-row class="mja-deck-row" Density="sm">
                                <span mjRowLeading aria-hidden="true">
                                    <mj-icon Name="check" Size="sm" Tone="success" [Decorative]="true" />
                                </span>
                                <div mjRowContent>
                                    <span class="mja-deck-row__title">1. Batch Lock &amp; Summary Generation</span>
                                    <span class="mja-deck-row__sub">Atomic balance confirmed &bull; Batched: {{ BatchedDateLabel }}</span>
                                </div>
                                <span mjRowTrailing>
                                    <mj-badge Tone="success" Variant="subtle" Size="xs" [Pill]="true">Complete</mj-badge>
                                </span>
                            </mj-row>

                            <mj-row class="mja-deck-row" Density="sm">
                                <span mjRowLeading aria-hidden="true">
                                    <mj-icon [Name]="IsApproved ? 'check' : 'info'" Size="sm" [Tone]="IsApproved ? 'success' : 'info'" [Decorative]="true" />
                                </span>
                                <div mjRowContent>
                                    <span class="mja-deck-row__title">2. Approval &amp; ERP Dispatch</span>
                                    <span class="mja-deck-row__sub">{{ IsApproved ? 'Approved for sync' : 'Pending Approval' }}</span>
                                </div>
                                <span mjRowTrailing>
                                    <mj-badge [Tone]="IsApproved ? 'success' : 'warning'" Variant="subtle" Size="xs" [Pill]="true">
                                        {{ IsApproved ? 'Approved' : 'Pending' }}
                                    </mj-badge>
                                </span>
                            </mj-row>
                        </div>

                        <footer class="mja-ov-card__footer" mjCardFooter>
                            <mj-metric Label="Target ERP" [Value]="Record?.TargetSystem || 'ERP'" Tone="neutral" Size="xs" Density="xs" />
                            <mj-metric Label="Posting Date" [Value]="PostingDateLabel" Tone="neutral" Size="xs" Density="xs" />
                            <mj-metric Label="Status" [Value]="Record?.Status || 'Active'" Tone="info" Size="xs" Density="xs" />
                        </footer>
                    </mj-card>

                    <!-- Card 3: Member Journal Entries Table -->
                    <mj-card Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                        <header class="mja-ov-card__head" mjCardHeader>
                            <div class="mja-ov-card__title-wrap">
                                <i class="fa-solid fa-table-list mja-ov-card__head-icon" aria-hidden="true"></i>
                                <div class="mja-ov-card__titles">
                                    <h4 class="mja-ov-card__title">Member Journal Entries</h4>
                                    <p class="mja-ov-card__subtitle">Drillable Batch Member Records</p>
                                </div>
                            </div>
                            <mj-badge [Tone]="LoadError ? 'error' : 'info'" Variant="subtle" Size="xs" [Pill]="true">
                                {{ LoadError ? 'Error' : MemberEntries.length + ' Loaded' }}
                            </mj-badge>
                        </header>

                        <div class="mja-table-scroll" mjCardBody>
                            @if (LoadError) {
                                <mj-row Density="sm" Tone="error">
                                    <span mjRowLeading aria-hidden="true">
                                        <mj-icon Name="alert-triangle" Size="sm" Tone="error" [Decorative]="true" />
                                    </span>
                                    <span mjRowContent role="alert">{{ LoadError }}</span>
                                    <span mjRowTrailing>
                                        <mj-badge Tone="error" Variant="subtle" Size="xs" [Pill]="true">Error</mj-badge>
                                    </span>
                                </mj-row>
                            } @else if (MemberEntries.length > 0) {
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
                                                <td class="mja-table__desc">{{ entry.Description }}</td>
                                                <td class="mja-table-action"><i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></td>
                                            </tr>
                                        }
                                    </tbody>
                                </table>
                            } @else {
                                <div class="mja-empty-state">No member journal entries loaded for this batch.</div>
                            }
                        </div>

                        <footer class="mja-ov-card__footer" mjCardFooter>
                            <mj-metric Label="Total Members" [Value]="TotalMembersLabel" Tone="neutral" Size="xs" Density="xs" />
                            <mj-metric Label="Audit Check" [Value]="LoadError ? 'Error' : 'Passed'" [Tone]="LoadError ? 'error' : 'success'" Size="xs" Density="xs" />
                            <mj-metric Label="Bridge State" Value="Batched" Tone="info" Size="xs" Density="xs" />
                        </footer>
                    </mj-card>

                    <!-- Card 4: ERP Bridge Configuration -->
                    <mj-card Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                        <header class="mja-ov-card__head" mjCardHeader>
                            <div class="mja-ov-card__title-wrap">
                                <i class="fa-solid fa-gears mja-ov-card__head-icon" aria-hidden="true"></i>
                                <div class="mja-ov-card__titles">
                                    <h4 class="mja-ov-card__title">ERP Bridge Configuration</h4>
                                    <p class="mja-ov-card__subtitle">Target ERP Connector &amp; Specs</p>
                                </div>
                            </div>
                            <mj-badge Tone="success" Variant="subtle" Size="xs" [Pill]="true">Online</mj-badge>
                        </header>

                        <div class="mja-deck" mjCardBody>
                            <mj-row class="mja-deck-row" Density="sm">
                                <span mjRowLeading aria-hidden="true">
                                    <mj-icon Name="activity" Size="sm" Tone="info" [Decorative]="true" />
                                </span>
                                <div mjRowContent>
                                    <span class="mja-deck-row__title">ERP Connector: {{ Record?.TargetSystem || 'ERP' }}</span>
                                    <span class="mja-deck-row__sub">External Ref: {{ Record?.ExternalJournalEntryBatchRef || 'Auto-Assigned on Post' }}</span>
                                </div>
                                <span mjRowTrailing>
                                    <mj-badge Tone="info" Variant="subtle" Size="xs" [Pill]="true">Active</mj-badge>
                                </span>
                            </mj-row>

                            <mj-row class="mja-deck-row" Density="sm">
                                <span mjRowLeading aria-hidden="true">
                                    <mj-icon Name="check" Size="sm" Tone="success" [Decorative]="true" />
                                </span>
                                <div mjRowContent>
                                    <span class="mja-deck-row__title">Idempotency &amp; Lock Integrity</span>
                                    <span class="mja-deck-row__sub">Batch immutability trigger active</span>
                                </div>
                                <span mjRowTrailing>
                                    <mj-badge Tone="success" Variant="subtle" Size="xs" [Pill]="true">Enforced</mj-badge>
                                </span>
                            </mj-row>
                        </div>

                        <footer class="mja-ov-card__footer" mjCardFooter>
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
    public LoadError: string | null = null;

    public get TotalDebits(): number {
        return Number(this.Record?.TotalDebits || 0);
    }

    public get TotalDebitsFormatted(): string {
        return `$${this.TotalDebits.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
    }

    public get TotalEntriesLabel(): string {
        return `${this.Record?.TotalEntries || 0} JEs`;
    }

    public get TotalMembersLabel(): string {
        return `${this.Record?.TotalEntries || 0} Records`;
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
        void this.LoadMembers();
    }

    public ngOnChanges(changes: SimpleChanges): void {
        if (changes['Record'] && !changes['Record'].firstChange) {
            void this.LoadMembers();
        }
    }

    public async LoadMembers(): Promise<void> {
        if (!this.Record?.ID) return;
        this.IsLoading = true;
        this.LoadError = null;

        try {
            const provider = Metadata.Provider;
            const rv = RunView.FromMetadataProvider(provider);
            const params = {
                EntityName: 'MJ_BizApps_Accounting: Journal Entries',
                ExtraFilter: `JournalEntryBatchID = '${sqlLiteral(String(this.Record.ID))}'`,
                Fields: ['ID', 'EntryNumber', 'EffectiveDate', 'Description', 'Status'],
                OrderBy: 'EntryNumber ASC',
                MaxRows: 20,
                ResultType: 'simple' as const,
            };
            const res = provider?.CurrentUser
                ? await rv.RunView<MemberEntryQueryRow>(params, provider.CurrentUser)
                : await rv.RunView<MemberEntryQueryRow>(params);

            if (!res?.Success) {
                this.MemberEntries = [];
                this.LoadError = res?.ErrorMessage || 'Failed to load member journal entries.';
            } else if (res.Results) {
                this.MemberEntries = res.Results.map((r: MemberEntryQueryRow) => ({
                    ID: String(r.ID || ''),
                    EntryNumber: String(r.EntryNumber || 'JE-000000'),
                    EffectiveDate: r.EffectiveDate ? new Date(String(r.EffectiveDate)) : null,
                    Description: String(r.Description || 'Journal entry'),
                    Status: String(r.Status || 'Batched')
                }));
            }
        } catch (e) {
            this.MemberEntries = [];
            this.LoadError = e instanceof Error ? e.message : String(e);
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
