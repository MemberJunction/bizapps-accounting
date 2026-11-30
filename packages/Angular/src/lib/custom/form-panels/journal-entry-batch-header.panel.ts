import { Component, OnInit, ChangeDetectorRef, inject } from '@angular/core';
import { RegisterClassEx } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { UserInfoEngine } from '@memberjunction/core-entities';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { batchStatusBadgeProps, formatJournalDate, type StatusBadgeAppearance } from './journal-entry-panel.helpers';

const BATCH_HERO_CSS = `
.mj-batch-hero {
    margin-bottom: var(--mj-space-4);
    transition: padding var(--mj-transition-fast);
}

.mj-batch-hero__main-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--mj-space-4);
    width: 100%;
}

.mj-batch-hero__identity {
    display: flex;
    align-items: center;
    gap: var(--mj-space-3-5);
    min-width: 0;
}

.mj-batch-hero__avatar {
    width: 44px;
    height: 44px;
    border-radius: var(--mj-radius-md);
    background: var(--mj-status-info-bg);
    border: 1px solid var(--mj-status-info-border);
    color: var(--mj-status-info-text);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--mj-text-base);
    flex-shrink: 0;
}

.mj-batch-hero--collapsed .mj-batch-hero__avatar {
    width: 30px;
    height: 30px;
    font-size: var(--mj-text-xs);
    border-radius: var(--mj-radius-sm);
}

.mj-batch-hero__copy {
    display: flex;
    flex-direction: column;
    gap: var(--mj-space-1);
    min-width: 0;
}

.mj-batch-hero__title-row {
    display: flex;
    align-items: center;
    gap: var(--mj-space-2);
    flex-wrap: wrap;
}

.mj-batch-hero__title {
    font-size: var(--mj-text-lg);
    font-weight: var(--mj-font-bold);
    color: var(--mj-text-primary);
    margin: 0;
    line-height: var(--mj-leading-tight);
}

.mj-batch-hero--collapsed .mj-batch-hero__title {
    font-size: var(--mj-text-sm);
}

.mj-batch-hero__meta {
    display: flex;
    align-items: center;
    gap: var(--mj-space-2);
    flex-wrap: wrap;
    color: var(--mj-text-secondary);
    font-size: var(--mj-text-xs);
}

.mj-batch-hero__collapse-btn {
    width: 30px;
    height: 30px;
    border-radius: var(--mj-radius-sm);
    background: var(--mj-bg-surface);
    border: 1px solid var(--mj-border-default);
    color: var(--mj-text-secondary);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: background-color var(--mj-transition-fast), border-color var(--mj-transition-fast), color var(--mj-transition-fast);
    flex-shrink: 0;
}

.mj-batch-hero__collapse-btn:hover {
    color: var(--mj-text-primary);
    border-color: var(--mj-brand-primary);
    background: var(--mj-bg-surface-hover);
}

.mj-batch-hero__expanded {
    padding-top: var(--mj-space-3-5);
    border-top: 1px solid var(--mj-border-subtle);
    display: flex;
    flex-direction: column;
    gap: var(--mj-space-3);
}

.mj-batch-hero__stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
    gap: var(--mj-space-3);
}

.mj-batch-code {
    font-family: var(--mj-font-family-mono);
    font-size: var(--mj-text-sm);
    font-weight: var(--mj-font-semibold);
    color: var(--mj-brand-primary);
}
`;

@RegisterClassEx(BaseFormPanel, {
    key: 'form-panel:JournalEntryBatches:header',
    metadata: {
        entity: 'MJ_BizApps_Accounting: Journal Entry Batches',
        slot: 'header',
        sortKey: 100,
        contributionKey: 'header',
    },
})
@Component({
    standalone: false,
    selector: 'mja-journal-entry-batch-header-panel',
    template: `
        <mj-surface Level="bare" [Frameless]="true" Padding="none">
            <mj-surface
                class="mj-batch-hero"
                [class.mj-batch-hero--collapsed]="IsCollapsed"
                Level="base"
                [Padding]="IsCollapsed ? 'sm' : 'md'"
                Radius="surface">
                <div class="mj-batch-hero__main-row">
                    <div class="mj-batch-hero__identity">
                        <div class="mj-batch-hero__avatar">
                            <i class="fa-solid fa-layer-group" aria-hidden="true"></i>
                        </div>
                        <div class="mj-batch-hero__copy">
                            <div class="mj-batch-hero__title-row">
                                <span class="mj-batch-code">{{ BatchNumber }}</span>
                                <h1 class="mj-batch-hero__title">{{ TargetSystem }} ERP Batch</h1>
                                <mj-badge [Tone]="StatusBadge.Tone" [Variant]="StatusBadge.Variant" Size="xs" [Pill]="true">{{ Status }}</mj-badge>
                                <mj-badge Tone="info" Variant="subtle" Size="xs" [Pill]="true">{{ TargetSystem }}</mj-badge>
                            </div>
                            <div class="mj-batch-hero__meta">
                                <span>Posting Date: <strong>{{ PostingDateLabel }}</strong></span>
                                <span>&bull;</span>
                                <span>Total Volume: <strong>{{ FormattedTotalDebits }}</strong></span>
                                <span>&bull;</span>
                                <span>Entries: <strong>{{ TotalEntries }}</strong></span>
                            </div>
                        </div>
                    </div>

                    <button
                        class="mj-batch-hero__collapse-btn"
                        (click)="ToggleCollapse()"
                        [attr.aria-expanded]="!IsCollapsed"
                        [attr.aria-label]="IsCollapsed ? 'Expand details' : 'Collapse details'"
                        [title]="IsCollapsed ? 'Expand details' : 'Collapse details'"
                        type="button">
                        <i class="fa-solid" [class.fa-chevron-up]="!IsCollapsed" [class.fa-chevron-down]="IsCollapsed" aria-hidden="true"></i>
                    </button>
                </div>

                @if (!IsCollapsed) {
                    <div class="mj-batch-hero__expanded">
                        <div class="mj-batch-hero__stats">
                            <mj-metric
                                class="mj-batch-stat"
                                Label="Total Volume"
                                [Value]="FormattedTotalDebits"
                                Size="xs"
                                Density="xs"
                                Tone="success" />
                            <mj-metric
                                class="mj-batch-stat"
                                Label="Member Entries"
                                [Value]="TotalEntries + ' JEs'"
                                Size="xs"
                                Density="xs"
                                Tone="info" />
                            <mj-metric
                                class="mj-batch-stat"
                                Label="Target ERP"
                                [Value]="TargetSystem"
                                Size="xs"
                                Density="xs"
                                Tone="neutral" />
                            <mj-metric
                                class="mj-batch-stat"
                                Label="Transmission Status"
                                [Value]="Status"
                                Size="xs"
                                Density="xs"
                                [Tone]="StatusBadge.Tone" />
                        </div>
                    </div>
                }
            </mj-surface>
        </mj-surface>
    `,
    styles: [BATCH_HERO_CSS]
})
export class JournalEntryBatchHeaderPanel extends BaseFormPanel<mjBizAppsAccountingJournalEntryBatchEntity> implements OnInit {
    private cdr = inject(ChangeDetectorRef);
    public IsCollapsed = false;

    private get StorageKey(): string {
        const id = this.Record?.ID ? String(this.Record.ID).toLowerCase() : 'new';
        return `mj.batchHero.collapsed.${id}`;
    }

    public ngOnInit(): void {
        const raw = UserInfoEngine.Instance.GetSetting(this.StorageKey);
        if (raw) {
            try {
                this.IsCollapsed = JSON.parse(raw) === true;
            } catch {
                this.IsCollapsed = false;
            }
        }
    }

    public ToggleCollapse(): void {
        this.IsCollapsed = !this.IsCollapsed;
        UserInfoEngine.Instance.SetSettingDebounced(this.StorageKey, JSON.stringify(this.IsCollapsed));
        this.cdr.detectChanges();
    }

    public get BatchNumber(): string {
        return this.Record?.JournalEntryBatchNumber || 'BAT-PENDING';
    }

    public get TargetSystem(): string {
        return this.Record?.TargetSystem || 'ERP';
    }

    public get Status(): string {
        return this.Record?.Status || 'Pending';
    }

    public get StatusBadge(): StatusBadgeAppearance {
        return batchStatusBadgeProps(this.Status);
    }

    public get TotalEntries(): number {
        return this.Record?.TotalEntries || 0;
    }

    public get TotalDebits(): number {
        return Number(this.Record?.TotalDebits || 0);
    }

    public get FormattedTotalDebits(): string {
        return `$${this.TotalDebits.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
    }

    /**
     * `PostingDate` is a `DATE` column — a calendar day, not a timestamp — so it goes through
     * `formatJournalDate` (UTC parts in, UTC-anchored formatting out) rather than the viewer's
     * local parts, which would slide the day back by one anywhere west of Greenwich.
     */
    public get PostingDateLabel(): string {
        if (!this.Record?.PostingDate) return 'Pending Date';
        return formatJournalDate(this.Record.PostingDate);
    }
}
