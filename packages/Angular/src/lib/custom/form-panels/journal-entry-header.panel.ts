import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { Metadata, RunView } from '@memberjunction/core';
import { UserInfoEngine } from '@memberjunction/core-entities';
import { RegisterClassEx } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import type { PrimitiveTone } from '@memberjunction/ui-primitives-core';
import type { mjBizAppsAccountingJournalEntryEntity } from '@mj-biz-apps/accounting-entities';
import {
    formatJournalDate,
    formatJournalMoney,
    JOURNAL_ENTRY_ENTITY,
    JOURNAL_ENTRY_HEADER_SETTING_KEY,
    JOURNAL_ENTRY_LINE_ENTITY,
    journalBalanceStatus,
    journalLineTotals,
    journalStatusBadgeTone,
    type JournalBalanceStatus,
    type JournalLineAmount,
} from './journal-entry-panel.helpers';

/**
 * Journal Entry identity strip. Replaces the generated Entry Details panel;
 * remaining generated sections stay under Details.
 */
@RegisterClassEx(BaseFormPanel, {
    key: 'form-panel:JournalEntries:header',
    metadata: {
        entity: JOURNAL_ENTRY_ENTITY,
        slot: 'before-fields',
        sortKey: 100,
        contributionKey: 'header',
        replacesSectionKey: 'entryDetails',
    },
})
@Component({
    standalone: false,
    selector: 'mja-journal-entry-header-panel',
    templateUrl: './journal-entry-header.panel.html',
    styleUrls: ['./journal-entry-form-panels.css'],
})
export class JournalEntryHeaderPanel extends BaseFormPanel<mjBizAppsAccountingJournalEntryEntity> implements OnInit {
    private cdr = inject(ChangeDetectorRef);
    public Collapsed = false;
    public LinesReady = false;
    public LinesLoadError = false;
    public LoadedLineAmounts: readonly JournalLineAmount[] = [];

    public async ngOnInit(): Promise<void> {
        const raw = UserInfoEngine.Instance.GetSetting(JOURNAL_ENTRY_HEADER_SETTING_KEY);
        if (raw) {
            try {
                this.Collapsed = JSON.parse(raw) === true;
            } catch {
                this.Collapsed = false;
            }
        }
        await this.loadLines();
    }

    public override OnRecordRefreshed(_record: mjBizAppsAccountingJournalEntryEntity): void {
        void this.loadLines();
    }

    public ToggleCollapsed(): void {
        this.Collapsed = !this.Collapsed;
        UserInfoEngine.Instance.SetSettingDebounced(
            JOURNAL_ENTRY_HEADER_SETTING_KEY,
            JSON.stringify(this.Collapsed),
        );
        this.detectChanges();
    }

    public get Title(): string {
        return this.Record.EntryNumber || 'New journal entry';
    }

    public get StatusTone(): PrimitiveTone {
        return journalStatusBadgeTone(this.Record.Status);
    }

    public get IsReversal(): boolean {
        return this.Record.EntryType === 'Reversal' || !!this.Record.ReversesJournalEntryID;
    }

    public get EffectiveDateLabel(): string {
        return formatJournalDate(this.Record.EffectiveDate);
    }

    public get Totals(): { Debits: number; Credits: number } {
        return journalLineTotals(this.LoadedLineAmounts);
    }

    public get DebitsLabel(): string {
        return formatJournalMoney(this.Totals.Debits) || '0.00';
    }

    public get CreditsLabel(): string {
        return formatJournalMoney(this.Totals.Credits) || '0.00';
    }

    public get Difference(): number {
        return this.Totals.Debits - this.Totals.Credits;
    }

    public get BalanceStatus(): JournalBalanceStatus {
        return journalBalanceStatus(this.LinesReady, this.Totals, this.LinesLoadError);
    }

    public get Balanced(): boolean {
        return this.BalanceStatus === 'balanced';
    }

    public get BalanceBadgeTone(): PrimitiveTone {
        switch (this.BalanceStatus) {
            case 'balanced':
                return 'success';
            case 'unbalanced':
                return 'error';
            case 'error':
                return 'warning';
            default:
                return 'neutral';
        }
    }

    public get BalanceBadgeIcon(): string | null {
        switch (this.BalanceStatus) {
            case 'balanced':
                return 'check';
            case 'unbalanced':
            case 'error':
                return 'alert-triangle';
            default:
                return null;
        }
    }

    public get BalanceBadgeLabel(): string {
        switch (this.BalanceStatus) {
            case 'balanced':
                return 'Balanced';
            case 'unbalanced':
                return `Unbalanced (${this.DifferenceLabel})`;
            case 'error':
                return 'Unavailable';
            default:
                return 'Loading…';
        }
    }

    public get DifferenceLabel(): string {
        return formatJournalMoney(Math.abs(this.Difference)) || '0.00';
    }

    private async loadLines(): Promise<void> {
        this.LinesReady = false;
        this.LinesLoadError = false;
        this.LoadedLineAmounts = [];
        this.detectChanges();

        if (!this.Record?.IsSaved || !this.Record?.ID) {
            this.LoadedLineAmounts = this.Record?.Lines?.Items ?? [];
            this.LinesReady = true;
            this.detectChanges();
            return;
        }

        try {
            const rv = RunView.FromMetadataProvider(Metadata.Provider);
            const res = await rv.RunView<JournalLineAmount>({
                EntityName: JOURNAL_ENTRY_LINE_ENTITY,
                ExtraFilter: `JournalEntryID = '${this.Record.ID}'`,
                Fields: ['DebitAmount', 'CreditAmount'],
                ResultType: 'simple',
            });
            if (res?.Success && res.Results) {
                this.LoadedLineAmounts = res.Results;
            } else {
                this.LinesLoadError = true;
            }
        } catch (e) {
            console.warn('[JournalEntryHeader] Error loading line totals:', e);
            this.LinesLoadError = true;
        } finally {
            this.LinesReady = true;
            this.detectChanges();
        }
    }

    private detectChanges(): void {
        this.cdr.detectChanges();
        this.FormComponent?.cdr?.detectChanges();
    }
}
