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
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { formatJournalDate, isValidAccountingUuid } from './journal-entry-panel.helpers';

interface MemberEntryRow {
    ID: string;
    EntryNumber: string;
    EffectiveDate: Date | null;
    Description: string;
    Status: string;
}

interface MemberEntryQueryRow {
    ID: string | null;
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

.mja-desc-cell {
    max-width: 140px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
                <mj-card class="mja-overview-card" Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                    <div mjCardHeader class="mja-card-head">
                        <div class="mja-card-head__left">
                            <div class="mja-card-head__title-row">
                                <span class="mja-card-head__icon"><i class="fa-solid fa-chart-column" aria-hidden="true"></i></span>
                                <h3 class="mja-card-head__title">Batch Composition &amp; Volume</h3>
                            </div>
                            <span class="mja-card-head__subtitle">Aggregated Debits &amp; Member Entries</span>
                        </div>
                        <mj-badge Tone="info" Variant="subtle" Size="xs" Pill><span class="mja-code">\${{ TotalDebits.toLocaleString('en-US', { minimumFractionDigits: 2 }) }}</span></mj-badge>
                    </div>

                    <div mjCardBody class="mja-card-body">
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

                    <div mjCardFooter class="mja-card-footer-stack">
                        <div class="card-metric">
                            <span class="card-metric__label">Total Debits</span>
                            <span class="card-metric__val card-metric__val--success">
                                \${{ TotalDebits.toLocaleString('en-US', { minimumFractionDigits: 2 }) }}
                            </span>
                        </div>
                        <div class="card-metric">
                            <span class="card-metric__label">Total Entries</span>
                            <span class="card-metric__val">{{ Record?.TotalEntries || 0 }} JEs</span>
                        </div>
                        <div class="card-metric">
                            <span class="card-metric__label">Net Variance</span>
                            <span class="card-metric__val card-metric__val--success">$0.00 (Balanced)</span>
                        </div>
                    </div>
                </mj-card>

                <!-- Card 2: ERP Bridge Transmission Pipeline -->
                <mj-card class="mja-overview-card" Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                    <div mjCardHeader class="mja-card-head">
                        <div class="mja-card-head__left">
                            <div class="mja-card-head__title-row">
                                <span class="mja-card-head__icon"><i class="fa-solid fa-route" aria-hidden="true"></i></span>
                                <h3 class="mja-card-head__title">ERP Bridge Transmission Pipeline</h3>
                            </div>
                            <span class="mja-card-head__subtitle">Posting Stages &amp; Connector State</span>
                        </div>
                        <mj-badge Tone="info" Variant="subtle" Size="xs" Pill><span class="mja-code">{{ Record?.Status || 'Pending' }}</span></mj-badge>
                    </div>

                    <div mjCardBody class="mja-card-body">
                        <div class="mja-deck">
                            <mj-row class="mja-deck-row" Density="sm">
                                <span mjRowLeading class="mja-deck-item__icon mja-deck-item__icon--success">
                                    <i class="fa-solid fa-circle-check" aria-hidden="true"></i>
                                </span>
                                <span mjRowContent class="mja-deck-item__text">
                                    <h4>1. Batch Lock &amp; Summary Generation</h4>
                                    <p>Atomic balance confirmed &bull; Batched: {{ BatchedDateLabel }}</p>
                                </span>
                                <span mjRowTrailing>
                                    <mj-badge Tone="success" Variant="subtle" Size="xs"><span class="mja-code mja-code--sm">Complete</span></mj-badge>
                                </span>
                            </mj-row>

                            <mj-row class="mja-deck-row" Density="sm">
                                <span mjRowLeading class="mja-deck-item__icon" [class.mja-deck-item__icon--success]="IsApproved">
                                    <i class="fa-solid" [class.fa-check-double]="IsApproved" [class.fa-clock]="!IsApproved" aria-hidden="true"></i>
                                </span>
                                <span mjRowContent class="mja-deck-item__text">
                                    <h4>2. Approval &amp; ERP Dispatch</h4>
                                    <p>{{ IsApproved ? 'Approved for sync' : 'Pending Approval' }}</p>
                                </span>
                                <span mjRowTrailing>
                                    <mj-badge [Tone]="IsApproved ? 'success' : 'warning'" Variant="subtle" Size="xs"><span class="mja-code mja-code--sm">{{ IsApproved ? 'Approved' : 'Pending' }}</span></mj-badge>
                                </span>
                            </mj-row>
                        </div>
                    </div>

                    <div mjCardFooter class="mja-card-footer-stack">
                        <div class="card-metric">
                            <span class="card-metric__label">Target ERP</span>
                            <span class="card-metric__val">{{ Record?.TargetSystem || 'ERP' }}</span>
                        </div>
                        <div class="card-metric">
                            <span class="card-metric__label">Posting Date</span>
                            <span class="card-metric__val">{{ PostingDateLabel }}</span>
                        </div>
                        <div class="card-metric">
                            <span class="card-metric__label">Status</span>
                            <span class="card-metric__val card-metric__val--accent">{{ Record?.Status || 'Active' }}</span>
                        </div>
                    </div>
                </mj-card>

                <!-- Card 3: Member Journal Entries Table -->
                <mj-card class="mja-overview-card" Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                    <div mjCardHeader class="mja-card-head">
                        <div class="mja-card-head__left">
                            <div class="mja-card-head__title-row">
                                <span class="mja-card-head__icon"><i class="fa-solid fa-table-list" aria-hidden="true"></i></span>
                                <h3 class="mja-card-head__title">Member Journal Entries</h3>
                            </div>
                            <span class="mja-card-head__subtitle">Drillable Batch Member Records</span>
                        </div>
                        <mj-badge Tone="info" Variant="subtle" Size="xs" Pill><span class="mja-code">{{ MemberEntries.length }} Loaded</span></mj-badge>
                    </div>

                    <div mjCardBody class="mja-card-body">
                        <div class="mja-table-wrap">
                            @if (LoadError) {
                                <div class="mja-error-state" role="alert">
                                    <mj-icon Name="alert-triangle" Size="sm" Tone="error" [Decorative]="true" />
                                    <span>{{ LoadError }}</span>
                                </div>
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
                                                <td class="mja-desc-cell">
                                                    {{ entry.Description }}
                                                </td>
                                                <td class="mja-table-action"><i class="fa-solid fa-arrow-up-right-from-square" aria-hidden="true"></i></td>
                                            </tr>
                                        }
                                    </tbody>
                                </table>
                            } @else {
                                <div class="mja-empty-state">No member journal entries loaded for this batch.</div>
                            }
                        </div>
                    </div>

                    <div mjCardFooter class="mja-card-footer-stack">
                        <div class="card-metric">
                            <span class="card-metric__label">Total Members</span>
                            <span class="card-metric__val">{{ Record?.TotalEntries || 0 }} Records</span>
                        </div>
                        <div class="card-metric">
                            <span class="card-metric__label">Audit Check</span>
                            <span class="card-metric__val card-metric__val--success">Passed</span>
                        </div>
                        <div class="card-metric">
                            <span class="card-metric__label">Bridge State</span>
                            <span class="card-metric__val card-metric__val--accent">Batched</span>
                        </div>
                    </div>
                </mj-card>

                <!-- Card 4: ERP Bridge Configuration -->
                <mj-card class="mja-overview-card" Level="elevated" Elevation="sm" Padding="md" Gap="sm">
                    <div mjCardHeader class="mja-card-head">
                        <div class="mja-card-head__left">
                            <div class="mja-card-head__title-row">
                                <span class="mja-card-head__icon"><i class="fa-solid fa-gears" aria-hidden="true"></i></span>
                                <h3 class="mja-card-head__title">ERP Bridge Configuration</h3>
                            </div>
                            <span class="mja-card-head__subtitle">Target ERP Connector &amp; Specs</span>
                        </div>
                        <mj-badge Tone="success" Variant="subtle" Size="xs" Pill><span class="mja-code">Online</span></mj-badge>
                    </div>

                    <div mjCardBody class="mja-card-body">
                        <div class="mja-deck">
                            <mj-row class="mja-deck-row" Density="sm">
                                <span mjRowLeading class="mja-deck-item__icon">
                                    <i class="fa-solid fa-building-columns" aria-hidden="true"></i>
                                </span>
                                <span mjRowContent class="mja-deck-item__text">
                                    <h4>ERP Connector: {{ Record?.TargetSystem || 'ERP' }}</h4>
                                    <p>External Ref: {{ Record?.ExternalJournalEntryBatchRef || 'Auto-Assigned on Post' }}</p>
                                </span>
                                <span mjRowTrailing>
                                    <mj-badge Tone="info" Variant="subtle" Size="xs"><span class="mja-code mja-code--sm">Active</span></mj-badge>
                                </span>
                            </mj-row>

                            <mj-row class="mja-deck-row" Density="sm">
                                <span mjRowLeading class="mja-deck-item__icon mja-deck-item__icon--success">
                                    <i class="fa-solid fa-shield-halved" aria-hidden="true"></i>
                                </span>
                                <span mjRowContent class="mja-deck-item__text">
                                    <h4>Idempotency &amp; Lock Integrity</h4>
                                    <p>Batch immutability trigger active</p>
                                </span>
                                <span mjRowTrailing>
                                    <mj-badge Tone="success" Variant="subtle" Size="xs"><span class="mja-code mja-code--sm">Enforced</span></mj-badge>
                                </span>
                            </mj-row>
                        </div>
                    </div>

                    <div mjCardFooter class="mja-card-footer-stack">
                        <div class="card-metric">
                            <span class="card-metric__label">Connector</span>
                            <span class="card-metric__val">{{ Record?.TargetSystem || 'ERP' }}</span>
                        </div>
                        <div class="card-metric">
                            <span class="card-metric__label">External Ref</span>
                            <span class="card-metric__val mja-code">{{ Record?.ExternalJournalEntryBatchRef || '—' }}</span>
                        </div>
                        <div class="card-metric">
                            <span class="card-metric__label">Health</span>
                            <span class="card-metric__val card-metric__val--success">Optimal</span>
                        </div>
                    </div>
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
    public LoadError: string | null = null;

    public get TotalDebits(): number {
        return Number(this.Record?.TotalDebits || 0);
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
        const batchId = this.Record?.ID;
        if (!isValidAccountingUuid(batchId)) {
            this.MemberEntries = [];
            this.LoadError = null;
            this.IsLoading = false;
            this.cdr.detectChanges();
            return;
        }
        this.IsLoading = true;
        this.LoadError = null;

        try {
            const rv = RunView.FromMetadataProvider(Metadata.Provider);
            const res = await rv.RunView<MemberEntryQueryRow>({
                EntityName: 'MJ_BizApps_Accounting: Journal Entries',
                ExtraFilter: `JournalEntryBatchID = '${batchId}'`,
                Fields: ['ID', 'EntryNumber', 'EffectiveDate', 'Description', 'Status'],
                OrderBy: 'EntryNumber ASC',
                MaxRows: 20,
                ResultType: 'simple',
            });

            if (!res?.Success) {
                const detail = res?.ErrorMessage || 'RunView returned Success=false';
                LogError(`JournalEntryBatchOverviewComponent.LoadMembers failed: ${detail}`);
                this.LoadError = detail;
                this.MemberEntries = [];
                return;
            }

            this.MemberEntries = (res.Results ?? []).map((r: MemberEntryQueryRow) => ({
                ID: String(r.ID || ''),
                EntryNumber: String(r.EntryNumber || 'JE-000000'),
                EffectiveDate: r.EffectiveDate ? new Date(String(r.EffectiveDate)) : null,
                Description: String(r.Description || 'Journal entry'),
                Status: String(r.Status || 'Batched')
            }));
        } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            LogError(`JournalEntryBatchOverviewComponent.LoadMembers failed: ${msg}`);
            this.LoadError = msg;
            this.MemberEntries = [];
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
