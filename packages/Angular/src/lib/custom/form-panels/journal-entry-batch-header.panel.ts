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
    transition: background-color var(--mj-transition-base), border-color var(--mj-transition-base);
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
    gap: var(--mj-space-3-5);
    min-width: 0;
}

.mj-batch-hero__avatar {
    width: var(--mj-space-11);
    height: var(--mj-space-11);
    border-radius: var(--mj-radius-md);
    background: color-mix(in srgb, var(--mj-brand-primary) 18%, var(--mj-bg-surface));
    color: var(--mj-brand-primary);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--mj-text-base);
    flex-shrink: 0;
}

.mj-batch-hero--collapsed .mj-batch-hero__avatar {
    width: var(--mj-space-8);
    height: var(--mj-space-8);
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
    flex-wrap: wrap;
    gap: var(--mj-space-2);
    color: var(--mj-text-secondary);
    font-size: var(--mj-text-xs);
}

.mj-batch-hero__collapse-btn {
    width: var(--mj-control-height-sm);
    height: var(--mj-control-height-sm);
    border-radius: var(--mj-radius-sm);
    background: var(--mj-bg-surface);
    border: 1px solid var(--mj-border-default);
    color: var(--mj-text-secondary);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: color var(--mj-transition-fast), border-color var(--mj-transition-fast), background-color var(--mj-transition-fast);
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
            <div class="mj-batch-hero" [class.mj-batch-hero--collapsed]="IsCollapsed">
                <div class="mj-batch-hero__main-row">
                    <div class="mj-batch-hero__identity">
                        <div class="mj-batch-hero__avatar">
                            <i class="fa-solid fa-layer-group" aria-hidden="true"></i>
                        </div>
                        <div class="mj-batch-hero__copy">
                            <div class="mj-batch-hero__title-row">
                                <span class="mj-batch-code">{{ BatchNumber }}</span>
                                <h1 class="mj-batch-hero__title">{{ TargetSystem }} ERP Batch</h1>
                                <mj-badge [Tone]="StatusBadgeTone" Variant="subtle" Size="xs" [Pill]="true">{{ Status }}</mj-badge>
                                <mj-badge Tone="info" Variant="subtle" Size="xs" [Pill]="true">{{ TargetSystem }}</mj-badge>
                            </div>
                            <div class="mj-batch-hero__meta">
                                <span>Posting Date: <strong>{{ PostingDateLabel }}</strong></span>
                                <span aria-hidden="true">&bull;</span>
                                <span>Total Volume: <strong>{{ TotalDebitsFormatted }}</strong></span>
                                <span aria-hidden="true">&bull;</span>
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
                            <mj-metric Label="Total Volume" [Value]="TotalDebitsFormatted" Tone="success" Size="xs" Density="xs" />
                            <mj-metric Label="Member Entries" [Value]="MemberEntriesLabel" Tone="info" Size="xs" Density="xs" />
                            <mj-metric Label="Target ERP" [Value]="TargetSystem" Tone="neutral" Size="xs" Density="xs" />
                            <mj-metric Label="Transmission Status" [Value]="Status" [Tone]="StatusBadgeTone" Size="xs" Density="xs" />
                        </div>
                    </div>
                }
            </div>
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

    public get MemberEntriesLabel(): string {
        return `${this.TotalEntries} JEs`;
    }

    public get TotalDebits(): number {
        return Number(this.Record?.TotalDebits || 0);
    }

    public get TotalDebitsFormatted(): string {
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

    public get StatusBadgeTone(): PrimitiveTone {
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
