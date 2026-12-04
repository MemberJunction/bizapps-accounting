import { Component, OnInit, ChangeDetectorRef, inject } from '@angular/core';
import { RegisterClassEx } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { UserInfoEngine } from '@memberjunction/core-entities';
import type { PrimitiveTone } from '@memberjunction/ui-primitives-core';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { formatJournalDate } from './journal-entry-panel.helpers';

const BATCH_HERO_CSS = `
.mj-batch-hero {
    display: flex;
    flex-direction: column;
    gap: var(--mj-space-3);
    padding: var(--mj-space-4) var(--mj-space-5);
    margin-bottom: var(--mj-space-4);
    background: var(--mj-bg-surface-card);
    border: 1px solid var(--mj-border-default);
    border-radius: var(--mj-radius-lg);
    transition: all 0.2s ease;
}

.mj-batch-hero--collapsed {
    padding: var(--mj-space-3) var(--mj-space-4);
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
    gap: var(--mj-space-3);
    min-width: 0;
}

.mj-batch-hero__avatar {
    width: 44px;
    height: 44px;
    border-radius: var(--mj-radius-md);
    background: var(--mj-brand-primary);
    color: var(--mj-brand-on-primary);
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
    gap: 3px;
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
    font-weight: 700;
    color: var(--mj-text-primary);
    margin: 0;
    line-height: 1.25;
}

.mj-batch-hero--collapsed .mj-batch-hero__title {
    font-size: var(--mj-text-sm);
}

.mj-batch-hero__meta {
    display: flex;
    align-items: center;
    gap: var(--mj-space-2);
    color: var(--mj-text-secondary);
    font-size: var(--mj-text-xs);
    flex-wrap: wrap;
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
    transition: all 0.15s ease;
    flex-shrink: 0;
}

.mj-batch-hero__collapse-btn:hover {
    color: var(--mj-text-primary);
    border-color: var(--mj-brand-primary);
    background: color-mix(in srgb, var(--mj-brand-primary) 10%, transparent);
}

.mj-batch-hero__expanded {
    padding-top: var(--mj-space-3);
    border-top: 1px solid var(--mj-border-subtle);
    display: flex;
    flex-direction: column;
    gap: var(--mj-space-3);
    animation: mjBatchFadeIn 0.2s ease;
}

.mj-batch-hero__stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
    gap: var(--mj-space-3);
}

.mj-batch-stat ::ng-deep .mj-metric-label {
    font-size: 10px;
    font-weight: 700;
    color: var(--mj-text-muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
}

.mj-batch-stat ::ng-deep .mj-metric-value {
    font-size: var(--mj-text-sm);
    font-weight: 700;
}

.mj-batch-code {
    font-family: var(--mj-font-family-mono);
    font-weight: 600;
    font-size: var(--mj-text-sm);
    color: var(--mj-brand-primary);
}

@keyframes mjBatchFadeIn {
    from { opacity: 0; transform: translateY(-4px); }
    to { opacity: 1; transform: translateY(0); }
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
            <mj-card class="mj-batch-hero" [class.mj-batch-hero--collapsed]="IsCollapsed" Level="elevated" Elevation="none" Padding="none" Gap="none">
                <div class="mj-batch-hero__main-row">
                    <div class="mj-batch-hero__identity">
                        <div class="mj-batch-hero__avatar">
                            <i class="fa-solid fa-layer-group" aria-hidden="true"></i>
                        </div>
                        <div class="mj-batch-hero__copy">
                            <div class="mj-batch-hero__title-row">
                                <span class="mj-batch-code">{{ BatchNumber }}</span>
                                <h1 class="mj-batch-hero__title">{{ TargetSystem }} ERP Batch</h1>
                                <mj-badge [Tone]="StatusTone" Variant="subtle" Size="xs" Pill>{{ Status }}</mj-badge>
                                <mj-badge Tone="info" Variant="subtle" Size="xs" Pill>{{ TargetSystem }}</mj-badge>
                            </div>
                            <div class="mj-batch-hero__meta">
                                <span>Posting Date: <strong>{{ PostingDateLabel }}</strong></span>
                                <span>&bull;</span>
                                <span>Total Volume: <strong>{{ TotalDebitsLabel }}</strong></span>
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
                                [Value]="TotalDebitsLabel"
                                Tone="success"
                                Size="xs"
                                Density="xs" />
                            <mj-metric
                                class="mj-batch-stat"
                                Label="Member Entries"
                                [Value]="MemberEntriesLabel"
                                Tone="info"
                                Size="xs"
                                Density="xs" />
                            <mj-metric
                                class="mj-batch-stat"
                                Label="Target ERP"
                                [Value]="TargetSystem"
                                Tone="neutral"
                                Size="xs"
                                Density="xs" />
                            <mj-metric
                                class="mj-batch-stat"
                                Label="Transmission Status"
                                [Value]="Status"
                                Tone="warning"
                                Size="xs"
                                Density="xs" />
                        </div>
                    </div>
                }
            </mj-card>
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

    public get TotalEntries(): number {
        return this.Record?.TotalEntries || 0;
    }

    public get TotalDebits(): number {
        return Number(this.Record?.TotalDebits || 0);
    }

    public get TotalDebitsLabel(): string {
        return `$${this.TotalDebits.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
    }

    public get MemberEntriesLabel(): string {
        return `${this.TotalEntries} JEs`;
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

    public get StatusTone(): PrimitiveTone {
        switch (this.Status) {
            case 'Posted':
                return 'success';
            case 'Approved':
                return 'info';
            case 'Sent':
                return 'warning';
            case 'Failed':
                return 'error';
            default:
                return 'neutral';
        }
    }
}
