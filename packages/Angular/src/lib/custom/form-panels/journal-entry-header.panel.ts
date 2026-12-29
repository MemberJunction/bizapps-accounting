import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { LogError, Metadata, RunView } from '@memberjunction/core';
import { UserInfoEngine } from '@memberjunction/core-entities';
import { RegisterClassEx } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import type { PrimitiveTone } from '@memberjunction/ui-primitives-core';
import type { mjBizAppsAccountingJournalEntryEntity } from '@mj-biz-apps/accounting-entities';
import { isBalanced } from '../shared/je-rules';
import {
    deriveJournalBalanceBadge,
    deriveJournalBalanceState,
    formatJournalDate,
    formatJournalMoney,
    isValidAccountingUuid,
    JOURNAL_ENTRY_ENTITY,
    JOURNAL_ENTRY_HEADER_SETTING_KEY,
    JOURNAL_ENTRY_LINE_ENTITY,
    journalLineTotals,
    journalStatusChipClass,
    journalStatusTone,
    type JournalBalanceBadgePresentation,
    type JournalBalanceState,
    type JournalLineAmountRow,
    type JournalLineTotals,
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
    public LinesError = false;
    public HasValidScope = true;
    public LineTotals: JournalLineTotals = { Debits: 0, Credits: 0 };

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
        void this.loadLines(true);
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

    public get StatusTone(): PrimitiveTone {
        return journalStatusTone(this.Record?.Status);
    }

    public get IsReversal(): boolean {
        return this.Record?.EntryType === 'Reversal' || !!this.Record?.ReversesJournalEntryID;
    }

    public get EffectiveDateLabel(): string {
        return formatJournalDate(this.Record?.EffectiveDate);
    }

    public get Totals(): JournalLineTotals {
        return this.LineTotals;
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

    public get Balanced(): boolean {
        return this.LinesReady && !this.LinesError && this.HasValidScope && isBalanced(this.Totals.Debits, this.Totals.Credits);
    }

    public get DifferenceLabel(): string {
        return formatJournalMoney(Math.abs(this.Difference)) || '0.00';
    }

    public get HasEmptyScope(): boolean {
        return this.LinesReady && !this.HasValidScope;
    }

    public get BalanceState(): JournalBalanceState {
        return deriveJournalBalanceState({
            LinesLoaded: this.LinesReady,
            LinesError: this.LinesError,
            TotalDebits: this.Totals.Debits,
            TotalCredits: this.Totals.Credits,
        });
    }

    public get BalanceBadge(): JournalBalanceBadgePresentation {
        return deriveJournalBalanceBadge({
            LinesLoaded: this.LinesReady,
            LinesError: this.LinesError,
            TotalDebits: this.Totals.Debits,
            TotalCredits: this.Totals.Credits,
        });
    }

    public get DifferenceDisplay(): string {
        if (this.HasEmptyScope) {
            return '—';
        }
        switch (this.BalanceState) {
            case 'Loading':
                return 'Loading';
            case 'Error':
                return 'Error';
            case 'Balanced':
                return 'Balanced';
            case 'Unbalanced':
                return this.DifferenceLabel;
        }
    }

    public get DifferenceTone(): PrimitiveTone {
        if (this.HasEmptyScope) {
            return 'neutral';
        }
        switch (this.BalanceState) {
            case 'Loading':
                return 'neutral';
            case 'Error':
                return 'error';
            case 'Balanced':
                return 'success';
            case 'Unbalanced':
                return 'error';
        }
    }

    private detectChangesSafe(): void {
        this.cdr.detectChanges();
        this.FormComponent?.cdr?.detectChanges();
    }

    private async loadLines(_force = false): Promise<void> {
        const provider = Metadata.Provider;
        const recordId = this.Record?.ID;
        const companyId = this.Record?.CompanyID;
        const hasValidCompanyScope = companyId == null || companyId === '' || isValidAccountingUuid(companyId);

        if (!this.Record?.IsSaved || !provider?.CurrentUser || !isValidAccountingUuid(recordId) || !hasValidCompanyScope) {
            this.HasValidScope = false;
            this.LinesError = false;
            this.LineTotals = { Debits: 0, Credits: 0 };
            this.LinesReady = true;
            this.detectChangesSafe();
            return;
        }

        this.HasValidScope = true;
        this.LinesReady = false;
        this.LinesError = false;
        try {
            const rv = RunView.FromMetadataProvider(provider);
            const res = await rv.RunView<JournalLineAmountRow>(
                {
                    EntityName: JOURNAL_ENTRY_LINE_ENTITY,
                    ExtraFilter: `JournalEntryID = '${recordId}'`,
                    Fields: ['ID', 'DebitAmount', 'CreditAmount'],
                    ResultType: 'simple',
                },
                provider.CurrentUser,
            );

            if (!res?.Success) {
                const detail = res?.ErrorMessage || 'RunView returned Success=false';
                LogError(`JournalEntryHeaderPanel.loadLines failed: ${detail}`);
                this.LinesError = true;
                this.LineTotals = { Debits: 0, Credits: 0 };
                return;
            }

            this.LineTotals = journalLineTotals(res.Results ?? []);
        } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            LogError(`JournalEntryHeaderPanel.loadLines failed: ${msg}`);
            this.LinesError = true;
            this.LineTotals = { Debits: 0, Credits: 0 };
        } finally {
            this.LinesReady = true;
            this.detectChangesSafe();
        }
    }
}
