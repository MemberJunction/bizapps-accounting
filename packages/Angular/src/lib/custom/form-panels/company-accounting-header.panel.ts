import { Component, OnInit, ChangeDetectorRef, inject } from '@angular/core';
import { RegisterClassEx } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { UserInfoEngine, MJCompanyEntity } from '@memberjunction/core-entities';
import { LogError, Metadata } from '@memberjunction/core';
import { AccountingEngineBase } from '@mj-biz-apps/accounting-engine-base';
import { BusinessTimeZoneEngine } from '@mj-biz-apps/common-entities';
import { isValidAccountingUuid } from './journal-entry-panel.helpers';

const COMPANY_ACCOUNTING_HERO_CSS = `
.mja-comp-hero {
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

.mja-comp-hero--collapsed {
    padding: var(--mj-space-3) var(--mj-space-4);
}

.mja-comp-hero__main-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--mj-space-4);
    width: 100%;
}

.mja-comp-hero__identity {
    display: flex;
    align-items: center;
    gap: var(--mj-space-3-5, var(--mj-space-3));
    min-width: 0;
}

.mja-comp-hero__avatar {
    width: 44px;
    height: 44px;
    border-radius: var(--mj-radius-md);
    background: var(--mj-status-success);
    color: var(--mj-brand-on-primary);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--mj-text-base);
    flex-shrink: 0;
}

.mja-comp-hero--collapsed .mja-comp-hero__avatar {
    width: 30px;
    height: 30px;
    font-size: var(--mj-text-xs);
    border-radius: var(--mj-radius-sm);
}

.mja-comp-hero__copy {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
}

.mja-comp-hero__title-row {
    display: flex;
    align-items: center;
    gap: var(--mj-space-2);
    flex-wrap: wrap;
}

.mja-comp-hero__title {
    font-size: var(--mj-text-lg);
    font-weight: 700;
    color: var(--mj-text-primary);
    margin: 0;
    line-height: 1.25;
}

.mja-comp-hero--collapsed .mja-comp-hero__title {
    font-size: var(--mj-text-sm);
}

.mja-comp-hero__meta {
    display: flex;
    align-items: center;
    gap: var(--mj-space-2);
    color: var(--mj-text-secondary);
    font-size: var(--mj-text-xs);
    flex-wrap: wrap;
}

.mja-comp-hero__collapse-btn {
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

.mja-comp-hero__collapse-btn:hover {
    color: var(--mj-text-primary);
    border-color: var(--mj-brand-primary);
    background: color-mix(in srgb, var(--mj-brand-primary) 10%, transparent);
}

.mja-comp-hero__expanded {
    padding-top: var(--mj-space-3);
    border-top: 1px solid var(--mj-border-subtle);
    display: flex;
    flex-direction: column;
    gap: var(--mj-space-3);
    animation: mjaCompFadeIn 0.2s ease;
}

.mja-comp-hero__stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
    gap: var(--mj-space-3);
}

.mja-comp-stat ::ng-deep .mj-metric-label {
    font-size: 10px;
    font-weight: 700;
    color: var(--mj-text-muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
}

.mja-comp-stat ::ng-deep .mj-metric-value {
    font-size: var(--mj-text-sm);
    font-weight: 700;
}

.mja-comp-code {
    font-family: var(--mj-font-family-mono);
    font-weight: 600;
    font-size: var(--mj-text-sm);
    color: var(--mj-brand-primary);
}

@keyframes mjaCompFadeIn {
    from { opacity: 0; transform: translateY(-4px); }
    to { opacity: 1; transform: translateY(0); }
}
`;

@RegisterClassEx(BaseFormPanel, {
    key: 'form-panel:Companies:accounting-header',
    metadata: {
        entity: 'MJ: Companies',
        slot: 'header',
        sortKey: 20,
        contributionKey: 'header',
    },
})
@RegisterClassEx(BaseFormPanel, {
    key: 'form-panel:AccountingCompanyProfiles:header',
    metadata: {
        entity: 'MJ_BizApps_Accounting: Accounting Company Profiles',
        slot: 'header',
        sortKey: 100,
        contributionKey: 'header',
    },
})
@Component({
    standalone: false,
    selector: 'mja-company-accounting-header-panel',
    template: `
        <mj-surface Level="bare" [Frameless]="true" Padding="none">
            <mj-card class="mja-comp-hero" [class.mja-comp-hero--collapsed]="IsCollapsed" Level="elevated" Elevation="none" Padding="none" Gap="none">
                <div class="mja-comp-hero__main-row">
                    <div class="mja-comp-hero__identity">
                        <div class="mja-comp-hero__avatar">
                            <i class="fa-solid fa-landmark" aria-hidden="true"></i>
                        </div>
                        <div class="mja-comp-hero__copy">
                            <div class="mja-comp-hero__title-row">
                                @if (CompanyCode) {
                                    <span class="mja-comp-code">{{ CompanyCode }}</span>
                                }
                                <h1 class="mja-comp-hero__title">{{ DisplayName }}</h1>
                                <mj-badge Tone="success" Variant="subtle" Size="xs" Pill>{{ LegalStructure }}</mj-badge>
                                <mj-badge Tone="info" Variant="subtle" Size="xs" Pill>{{ CurrencyCode }}</mj-badge>
                            </div>
                            <div class="mja-comp-hero__meta">
                                <span>Functional Currency: <strong>{{ CurrencyCode }}</strong></span>
                                <span>&bull;</span>
                                <span>Jurisdiction: <strong>{{ Jurisdiction }}</strong></span>
                                @if (TaxID) {
                                    <span>&bull;</span>
                                    <span>Tax ID: <strong>{{ TaxID }}</strong></span>
                                }
                            </div>
                        </div>
                    </div>

                    <button
                        class="mja-comp-hero__collapse-btn"
                        (click)="ToggleCollapse()"
                        [attr.aria-expanded]="!IsCollapsed"
                        [attr.aria-label]="IsCollapsed ? 'Expand details' : 'Collapse details'"
                        [title]="IsCollapsed ? 'Expand details' : 'Collapse details'"
                        type="button">
                        <i class="fa-solid" [class.fa-chevron-up]="!IsCollapsed" [class.fa-chevron-down]="IsCollapsed" aria-hidden="true"></i>
                    </button>
                </div>

                @if (!IsCollapsed) {
                    <div class="mja-comp-hero__expanded">
                        <div class="mja-comp-hero__stats">
                            <mj-metric
                                class="mja-comp-stat"
                                Label="Legal Structure"
                                [Value]="LegalStructure"
                                Tone="success"
                                Size="xs"
                                Density="xs" />
                            <mj-metric
                                class="mja-comp-stat"
                                Label="Currency"
                                [Value]="CurrencyCode"
                                Tone="info"
                                Size="xs"
                                Density="xs" />
                            <mj-metric
                                class="mja-comp-stat"
                                Label="Operating Timezone"
                                [Value]="TimeZone"
                                Tone="neutral"
                                Size="xs"
                                Density="xs" />
                            <mj-metric
                                class="mja-comp-stat"
                                Label="Fiscal Year Start"
                                [Value]="FiscalYearStart"
                                Tone="neutral"
                                Size="xs"
                                Density="xs" />
                        </div>
                        @if (ERPJournalCode) {
                            <div class="mja-comp-stat">
                                <span class="mja-comp-stat__label">ERP Journal Code</span>
                                <span class="mja-comp-stat__value mja-comp-code">{{ ERPJournalCode }}</span>
                            </div>
                        }
                    </div>
                }
            </mj-card>
        </mj-surface>
    `,
    styles: [COMPANY_ACCOUNTING_HERO_CSS]
})
export class CompanyAccountingHeaderPanel extends BaseFormPanel<MJCompanyEntity> implements OnInit {
    private cdr = inject(ChangeDetectorRef);
    public IsCollapsed = false;

    public CompanyCode = '';
    public CurrencyCode = 'USD';
    public LegalStructure = 'Legal Entity';
    public Jurisdiction = 'United States';
    public TaxID = '';
    public TimeZone = BusinessTimeZoneEngine.Instance.Zone;
    public FiscalYearStart = 'Jan 1';
    public ERPJournalCode = '';

    private get StorageKey(): string {
        const id = this.Record?.ID ? String(this.Record.ID).toLowerCase() : 'new';
        return `mj.companyAccountingHero.collapsed.${id}`;
    }

    public async ngOnInit(): Promise<void> {
        const raw = UserInfoEngine.Instance.GetSetting(this.StorageKey);
        if (raw) {
            try {
                this.IsCollapsed = JSON.parse(raw) === true;
            } catch {
                this.IsCollapsed = false;
            }
        }

        await this.LoadProfile();
    }

    public async LoadProfile(): Promise<void> {
        if (!isValidAccountingUuid(this.Record?.ID)) return;

        try {
            const provider = Metadata.Provider;
            if (!provider?.CurrentUser) return;
            await AccountingEngineBase.Instance.Config(false, provider.CurrentUser, provider);
            const p = AccountingEngineBase.Instance.CompanyProfileByID(this.Record.ID);

            if (p) {
                this.CompanyCode = p.CompanyCode || '';
                this.CurrencyCode = p.FunctionalCurrencyCode || 'USD';
                this.LegalStructure = p.LegalStructureType || p.EntityType || 'Corporation';
                this.Jurisdiction = p.JurisdictionCountry || 'US';
                this.TaxID = p.FederalTaxID || '';
                this.TimeZone = p.OperatingTimeZone || BusinessTimeZoneEngine.Instance.Zone;
                this.ERPJournalCode = p.ERPJournalCode || '';
                const m = Number(p.FiscalYearStartMonth || 1);
                const d = Number(p.FiscalYearStartDay || 1);
                const date = new Date(2026, m - 1, d);
                this.FiscalYearStart = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                this.cdr.detectChanges();
            }
        } catch (e) {
            const msg = e instanceof Error ? e.message : String(e);
            LogError(`CompanyAccountingHeaderPanel.LoadProfile failed: ${msg}`);
        }
    }

    public ToggleCollapse(): void {
        this.IsCollapsed = !this.IsCollapsed;
        UserInfoEngine.Instance.SetSettingDebounced(this.StorageKey, JSON.stringify(this.IsCollapsed));
        this.cdr.detectChanges();
    }

    public get DisplayName(): string {
        return this.Record?.Name || 'Accounting Company';
    }
}
