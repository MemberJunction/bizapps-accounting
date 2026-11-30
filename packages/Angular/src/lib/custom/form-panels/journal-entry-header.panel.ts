import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { Metadata } from '@memberjunction/core';
import { UserInfoEngine } from '@memberjunction/core-entities';
import { RegisterClassEx } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import type { PrimitiveTone } from '@memberjunction/ui-primitives-core';
import type { mjBizAppsAccountingJournalEntryEntity } from '@mj-biz-apps/accounting-entities';
import { isBalanced } from '../shared/je-rules';
import {
    formatJournalDate,
    formatJournalMoney,
    JOURNAL_ENTRY_ENTITY,
    JOURNAL_ENTRY_HEADER_SETTING_KEY,
    type JournalBalanceBadgeDescriptor,
    type JournalLineAmount,
    type JournalLinesLoadStatus,
    journalLineTotals,
    journalStatusChipClass,
    loadJournalEntryLinesSummary,
    resolveJournalBalanceBadge,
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
    private loadToken = 0;
    private loadedLines: JournalLineAmount[] = [];

    public Collapsed = false;
    public LinesReady = false;
    public LinesStatus: JournalLinesLoadStatus = 'loading';
    public LinesError: string | null = null;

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
    }

    public get Title(): string {
        return this.Record?.EntryNumber || 'New journal entry';
    }

    public get StatusClass(): string {
        return journalStatusChipClass(this.Record?.Status);
    }

    public get StatusBadgeTone(): PrimitiveTone {
        switch (this.Record?.Status) {
            case 'GLPosted':
                return 'success';
            case 'Batched':
                return 'info';
            case 'Pending':
                return 'warning';
            default:
                return 'neutral';
        }
    }

    public get IsReversal(): boolean {
        return this.Record?.EntryType === 'Reversal' || !!this.Record?.ReversesJournalEntryID;
    }

    public get EffectiveDateLabel(): string {
        return formatJournalDate(this.Record?.EffectiveDate);
    }

    public get Totals(): { Debits: number; Credits: number } {
        return journalLineTotals(this.loadedLines);
    }

    public get DebitsLabel(): string {
        if (this.LinesStatus !== 'ready') {
            return '—';
        }
        return formatJournalMoney(this.Totals.Debits) || '0.00';
    }

    public get CreditsLabel(): string {
        if (this.LinesStatus !== 'ready') {
            return '—';
        }
        return formatJournalMoney(this.Totals.Credits) || '0.00';
    }

    public get Difference(): number {
        return this.Totals.Debits - this.Totals.Credits;
    }

    public get Balanced(): boolean {
        if (this.LinesStatus !== 'ready') {
            return false;
        }
        return isBalanced(this.Totals.Debits, this.Totals.Credits);
    }

    public get DifferenceLabel(): string {
        return formatJournalMoney(Math.abs(this.Difference)) || '0.00';
    }

    public get DifferenceDisplayValue(): string {
        if (this.LinesStatus !== 'ready') {
            return '—';
        }
        return this.Balanced ? '0.00' : this.DifferenceLabel;
    }

    public get BalanceBadge(): JournalBalanceBadgeDescriptor {
        return resolveJournalBalanceBadge(this.LinesStatus, this.Totals.Debits, this.Totals.Credits);
    }

    private async loadLines(): Promise<void> {
        const token = ++this.loadToken;
        this.LinesStatus = 'loading';
        this.LinesReady = false;
        this.LinesError = null;
        this.loadedLines = [];
        this.cdr.detectChanges();

        try {
            const fallbackLines = this.Record?.Lines?.Items ?? [];
            const outcome = await loadJournalEntryLinesSummary(
                this.Record?.ID,
                this.Record?.IsSaved ?? false,
                Metadata.Provider,
                fallbackLines,
            );
            if (token !== this.loadToken) {
                return;
            }
            this.loadedLines = outcome.Lines;
            this.LinesStatus = outcome.Status;
            this.LinesError = outcome.ErrorMessage;
        } catch (err) {
            if (token !== this.loadToken) {
                return;
            }
            this.loadedLines = [];
            this.LinesStatus = 'error';
            this.LinesError = err instanceof Error ? err.message : String(err);
        } finally {
            if (token === this.loadToken) {
                this.LinesReady = true;
                this.cdr.detectChanges();
                this.FormComponent?.cdr?.detectChanges();
            }
        }
    }
}
