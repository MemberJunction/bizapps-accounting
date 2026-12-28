import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CompositeKey, Metadata, RunView, type IMetadataProvider, type RunViewParams } from '@memberjunction/core';
import { NormalizeUUID } from '@memberjunction/global';
import { AccountingEngineBase, UserCanOperateJournalEntryBatches } from '@mj-biz-apps/accounting-engine-base';
import { GraphQLDataProvider } from '@memberjunction/graphql-dataprovider';
import { NavigationService } from '@memberjunction/ng-shared';
import { SharedGenericModule } from '@memberjunction/ng-shared-generic';
import { MJButtonDirective, MJDialogComponent, MJDialogActionsComponent, MJDropdownComponent } from '@memberjunction/ng-ui-components';
import { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { BusinessTimeZoneEngine, IsCalendarDay } from '@mj-biz-apps/common-entities';
import { calendarDaySpan, formatJournalDate } from '../form-panels/journal-entry-panel.helpers';
import { DownloadCsvFile } from '../form-panels/journal-entry-batch-form.data';
import {
    AllUuids,
    AriaSort,
    BATCH_DAY_FORMAT,
    BATCH_FORM_READ_LIMIT,
    CollectPages,
    NextSort,
    RemainingPages,
    SortIconClass,
    TargetSystemLabel,
    type TableSort,
} from '../form-panels/journal-entry-batch-form.model';
import {
    BatchesCsv,
    BatchesMatching,
    BatchListFilter,
    CountByStatus,
    DefaultBatchRange,
    EntryTypeOptions,
    ExcludedTypeCodes,
    LeftOutTypesText,
    OfferedTypeOptions,
    PendingTypeFilter,
    REVENUE_RECOGNITION_TYPE,
    SortBatches,
    TargetSystemName,
    type BatchDateRange,
    type BatchSortKey,
    type EntryTypeOption,
} from './accounting-batches.model';
import { BuildBatchCandidatesComponent } from './build-batch-candidates.component';
import { EntryTypePickerComponent } from './entry-type-picker.component';
import { ClosedBooksProblem, PostingDateMonthWarning, PostingMonthLabel } from '../shared/posting-date-warning';
import {
    ALL_ENTRIES,
    NO_ENTRIES,
    IncludedCandidateIds,
    IsEntryIncluded,
    SelectionRequestIds,
    ToggleEntrySelection,
    type EntrySelection,
} from '../shared/entry-selection';
import {
    JournalEntryBatchDispatchClient,
    PreviewEntryWire,
    HeldBackEntryWire,
    BuildJournalEntryBatchOptionsInput,
} from '../JournalEntryBatchDispatch/journal-entry-batch-dispatch.client';
import { BatchAction, BatchActionDialogState } from '../JournalEntryBatchDispatch/batch-action-dialog/batch-action-dialog.state';
import { BatchActionDialogComponent } from '../JournalEntryBatchDispatch/batch-action-dialog/batch-action-dialog.component';
import { RetryConfirmState } from '../JournalEntryBatchDispatch/retry-confirm-dialog/retry-confirm-dialog.state';
import { RetryConfirmDialogComponent } from '../JournalEntryBatchDispatch/retry-confirm-dialog/retry-confirm-dialog.component';
import { SendApprovedBatchesComponent } from '../JournalEntryBatchDispatch/send-approved-batches/send-approved-batches.component';
import {
    CompanyApprovers,
    IsErpAcceptedFailedBatch,
    MayArchiveBatch,
    MayCancelApprovedBatch,
    MayCancelPendingBatch,
    MayDecideBatch,
    MayHoldBatch,
    MayUnarchiveBatch,
} from '../JournalEntryBatchDispatch/batch-action-permission';

/**
 * The batch fields this page reads, PICKED from the generated entity class rather than
 * re-declared (a hand-written interface mirroring an entity is an
 * MJ anti-pattern). The compiler now checks every field name and type against the schema,
 * so `Status` carries the real CHECK-constraint union — widening it is a CodeGen concern,
 * never a hand edit here.
 *
 * Picked from the CLASS, not the Zod-inferred `...EntityType`: this package declares no zod
 * dependency of its own and resolves a different zod than @mj-biz-apps/accounting-entities
 * does, so `z.infer` degrades every field to `T | undefined` across the package boundary.
 * The class's declared property types are immune to that skew.
 */
export type BatchItem = Pick<
    mjBizAppsAccountingJournalEntryBatchEntity,
    | 'ID'
    | 'JournalEntryBatchNumber'
    | 'Status'
    | 'TargetSystem'
    | 'PostingDate'
    | 'BatchedAt'
    | 'TotalEntries'
    | 'TotalDebits'
    | 'TotalCredits'
    | 'Company'
    | 'ExternalJournalEntryBatchRef'
    | 'ArchiveReason'
    | 'CancelReason'
    | 'HoldReason'
    | 'HeldAt'
    | 'HeldByUserID'
    | 'HeldByUser'
    | 'CompanyID'
    | 'BatchedByUserID'
    | 'ApprovedByUserID'
>;

interface StageCount {
    Status: string;
    Count: number;
    Color: string;
    Icon: string;
}

const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';

/** The company-profile fields the Build dialog and the Archive rule read. */
type CompanyProfileRow = { ID: string; Name?: string | null; ApprovalCFOUserID?: string | null };
const JE_ENTITY = 'MJ_BizApps_Accounting: Journal Entries';

/** The batch fields the list reads: `BatchItem`'s own. */
const BATCH_FIELDS: Array<keyof BatchItem> = [
    'ID', 'JournalEntryBatchNumber', 'Status', 'TargetSystem', 'PostingDate', 'BatchedAt', 'TotalEntries', 'TotalDebits', 'TotalCredits',
    'Company', 'ExternalJournalEntryBatchRef', 'ArchiveReason', 'CancelReason', 'HoldReason', 'HeldAt', 'HeldByUserID', 'HeldByUser', 'CompanyID', 'BatchedByUserID', 'ApprovedByUserID',
];

interface BatchColumn {
    Key: BatchSortKey;
    Label: string;
    Numeric?: boolean;
}

const BATCH_COLUMNS: readonly BatchColumn[] = [
    { Key: 'batch', Label: 'Batch' },
    { Key: 'erp', Label: 'ERP' },
    { Key: 'postingDate', Label: 'Posting date' },
    { Key: 'company', Label: 'Company' },
    { Key: 'status', Label: 'Status' },
    { Key: 'entries', Label: 'Entries', Numeric: true },
    { Key: 'amount', Label: 'Amount', Numeric: true },
];

/** `1 entry`, `3 entries`. */
function countOf(count: number, one: string, many: string): string {
    return `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;
}

/**
 * Journal Entry Batches Workspace.
 *
 * The app's one batch list: batches by posting-date range, status, company and ERP, each with the
 * actions its status and the signed-in user allow, and the Build Batch dialog. The list rules live
 * in `accounting-batches.model.ts`.
 */
@Component({
    selector: 'mj-accounting-batches-page',
    standalone: true,
    imports: [CommonModule, FormsModule, SharedGenericModule, MJButtonDirective, MJDialogComponent, MJDialogActionsComponent, MJDropdownComponent, BatchActionDialogComponent, RetryConfirmDialogComponent, SendApprovedBatchesComponent, BuildBatchCandidatesComponent, EntryTypePickerComponent],
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <div class="mja-batches-layout">
            <!-- Notification Banner -->
            @if (ActionMessage) {
                <div class="mja-banner" [class.mja-banner--error]="ActionMessageIsError" [class.mja-banner--success]="!ActionMessageIsError" role="status">
                    <i class="fa-solid" [class.fa-circle-check]="!ActionMessageIsError" [class.fa-triangle-exclamation]="ActionMessageIsError"></i>
                    <span>{{ ActionMessage }}</span>
                    <button type="button" class="mja-banner-close" (click)="ActionMessage = null" aria-label="Dismiss">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
            }

            <!-- Header Toolbar -->
            <header class="mja-head-card">
                <div class="mja-head-top">
                    <div class="mja-identity">
                        <div class="mja-avatar">
                            <i class="fa-solid fa-layer-group" aria-hidden="true"></i>
                        </div>
                        <div class="mja-titles">
                            <h1 class="mja-title">Journal Entry Batches</h1>
                            <p class="mja-sub">Review, approve and dispatch journal entry batches to the ERP.</p>
                        </div>
                    </div>

                    <div class="mja-actions">
                        <!-- Sends every Approved batch now instead of waiting for the hourly job (golive #451). -->
                        @if (MayOperateBatches) {
                            <mja-send-approved-batches [ApprovedCount]="ApprovedBatchCount" (Sent)="LoadBatches()" />
                        }
                        @if (MayOperateBatches) {
                            <button mjButton variant="primary" size="sm" type="button" (click)="OpenBuildBatchModal()">
                                <i class="fa-solid fa-plus"></i> Build Batch
                            </button>
                        }
                    </div>
                </div>

                <!-- Status tabs. Each count is of the batches the other filters leave. -->
                <div class="mja-stage-tabs">
                    <button
                        type="button"
                        class="mja-stage-tab"
                        [class.mja-stage-tab--active]="SelectedStage === 'All'"
                        (click)="SetStage('All')">
                        <span>All</span>
                        <span class="mja-tab-count">{{ MatchingCount }}</span>
                    </button>
                    @for (stage of Stages; track stage.Status) {
                        <button
                            type="button"
                            class="mja-stage-tab"
                            [class.mja-stage-tab--active]="SelectedStage === stage.Status"
                            (click)="SetStage(stage.Status)">
                            <i [class]="stage.Icon" [style.color]="stage.Color"></i>
                            <span>{{ stage.Status }}</span>
                            <span class="mja-tab-count" [class.mja-count--highlight]="stage.Count > 0">{{ stage.Count }}</span>
                        </button>
                    }
                </div>

                <!-- Filter Controls Bar -->
                <div class="mja-filter-bar">
                    <div class="mja-search-box">
                        <i class="fa-solid fa-magnifying-glass"></i>
                        <input
                            type="search"
                            class="mja-search-input"
                            placeholder="Search batch number or ERP reference"
                            aria-label="Search batches"
                            [(ngModel)]="SearchTerm"
                            (ngModelChange)="OnFilterChange()" />
                    </div>

                    <div class="mja-filter-group">
                        <label class="mja-filter-label">
                            <span>Posting date from</span>
                            <input type="date" class="mja-select" [(ngModel)]="Range.From" (ngModelChange)="OnRangeChange()" aria-label="Posting date from" />
                        </label>
                        <label class="mja-filter-label">
                            <span>to</span>
                            <input type="date" class="mja-select" [(ngModel)]="Range.To" (ngModelChange)="OnRangeChange()" aria-label="Posting date to" />
                        </label>
                        <label class="mja-filter-label">
                            <span>Company</span>
                            <select class="mja-select" [(ngModel)]="SelectedCompanyID" (ngModelChange)="OnFilterChange()" aria-label="Company">
                                <option value="">All companies</option>
                                @for (company of ListCompanyOptions; track company.Value) {
                                    <option [value]="company.Value">{{ company.Label }}</option>
                                }
                            </select>
                        </label>
                        <label class="mja-filter-label">
                            <span>ERP</span>
                            <select class="mja-select" [(ngModel)]="SelectedTarget" (ngModelChange)="OnFilterChange()" aria-label="ERP">
                                <option value="">All ERPs</option>
                                @for (target of TargetOptions; track target) {
                                    <option [value]="target">{{ TargetName(target) }}</option>
                                }
                            </select>
                        </label>

                        <button mjButton variant="flat" size="sm" type="button" (click)="ResetFilters()">
                            <i class="fa-solid fa-rotate-left"></i> Reset filters
                        </button>
                        <button mjButton variant="flat" size="sm" type="button" [disabled]="FilteredBatches.length === 0" (click)="ExportBatches()"
                                title="Download the listed batches as a CSV file">
                            <i class="fa-solid fa-download"></i> Export
                        </button>
                    </div>
                </div>
                @if (HasDateRange) {
                    <p class="mja-filter-note">Pending, approved and failed batches are always listed, regardless of posting date.</p>
                }
            </header>

            <!-- Main Content Area -->
            <main class="mja-body-card">
                @if (LoadError) {
                    <div class="mja-banner mja-banner--error mja-banner--inset" role="alert">
                        <i class="fa-solid fa-triangle-exclamation"></i>
                        <span>The batches could not be loaded. {{ LoadError }}</span>
                    </div>
                }
                @if (IsLoading && Batches.length === 0) {
                    <div class="mja-loading"><mj-loading text="Loading batches…" size="small"></mj-loading></div>
                } @else if (FilteredBatches.length === 0 && !LoadError) {
                    <div class="mja-empty-hero">
                        <div class="mja-empty-icon">
                            <i class="fa-solid fa-layer-group"></i>
                        </div>
                        <h3 class="mja-empty-title">{{ EmptyTitle }}</h3>
                        <p class="mja-empty-desc">{{ EmptyText }}</p>
                        @if (MayOperateBatches && Batches.length === 0) {
                            <div class="mja-empty-actions">
                                <button mjButton variant="primary" size="md" type="button" (click)="OpenBuildBatchModal()">
                                    <i class="fa-solid fa-plus"></i> Build Batch
                                </button>
                            </div>
                        }
                    </div>
                } @else if (FilteredBatches.length > 0) {
                    <div class="mja-table-wrap">
                        <table class="mja-table" aria-label="Journal entry batches">
                            <thead>
                                <tr>
                                    @for (column of BatchColumns; track column.Key) {
                                        <th [class.mja-th-right]="column.Numeric" [attr.aria-sort]="SortState(column.Key)">
                                            <button type="button" class="mja-sort" (click)="SortBy(column.Key)">
                                                {{ column.Label }} <i [class]="SortIcon(column.Key)" aria-hidden="true"></i>
                                            </button>
                                        </th>
                                    }
                                    <th><span class="mja-sr">Actions</span></th>
                                </tr>
                            </thead>
                            <tbody>
                                @for (batch of FilteredBatches; track batch.ID) {
                                    <tr (click)="OpenBatchRecord(batch.ID)">
                                        <td>
                                            <strong class="mja-batch-num">{{ batch.JournalEntryBatchNumber }}</strong>
                                        </td>
                                        <td>
                                            <span class="mja-target-badge">
                                                <i class="fa-solid fa-server"></i> {{ TargetName(batch.TargetSystem) }}
                                            </span>
                                        </td>
                                        <td>{{ FormatDay(batch.PostingDate) }}</td>
                                        <td>{{ batch.Company || '—' }}</td>
                                        <td>
                                            <span class="mja-status-pill" [attr.data-status]="batch.Status">
                                                {{ batch.Status }}
                                            </span>
                                            @if (batch.Status === 'On Hold' && batch.HoldReason) {
                                                <span class="mja-archive-reason" [title]="HoldDetailTitle(batch)">
                                                    {{ batch.HoldReason }}
                                                    @if (batch.HeldByUser) { — {{ batch.HeldByUser }} }
                                                </span>
                                            }
                                            @if (batch.Status === 'Archived' && batch.ArchiveReason) {
                                                <span class="mja-archive-reason" [title]="batch.ArchiveReason">{{ batch.ArchiveReason }}</span>
                                            }
                                            @if (batch.Status === 'Cancelled' && batch.CancelReason) {
                                                <span class="mja-archive-reason" [title]="batch.CancelReason">{{ batch.CancelReason }}</span>
                                            }
                                        </td>
                                        <td class="mja-td-right">{{ batch.TotalEntries }}</td>
                                        <td class="mja-td-right">
                                            <strong>{{ batch.TotalDebits | currency }}</strong>
                                        </td>
                                        <td class="mja-td-action">
                                            <div class="mja-row-actions">
                                                <!-- Confirm/affirmative LEFT, then secondary, per the MJ button convention. -->
                                                @if (CanDispatch(batch)) {
                                                    <button mjButton variant="primary" size="sm" type="button"
                                                            aria-label="Dispatch"
                                                            [disabled]="DispatchingBatchID === batch.ID"
                                                            [title]="'Sends this approved batch to ' + ErpName(batch) + '.'"
                                                            (click)="OnDispatch(batch, $event)">
                                                        <i class="fa-solid fa-paper-plane" aria-hidden="true"></i> <span class="mja-btn-label">Dispatch</span>
                                                    </button>
                                                }
                                                @if (CanRetry(batch)) {
                                                    <button mjButton variant="primary" size="sm" type="button"
                                                            aria-label="Retry"
                                                            [disabled]="DispatchingBatchID === batch.ID"
                                                            title="Sends this batch again. The ERP is checked first, so a batch it already holds is not posted twice."
                                                            (click)="OnDispatch(batch, $event)">
                                                        <i class="fa-solid fa-rotate-right" aria-hidden="true"></i> <span class="mja-btn-label">Retry</span>
                                                    </button>
                                                }
                                                @if (CanDecide(batch)) {
                                                    <button mjButton variant="success" size="sm" type="button"
                                                            aria-label="Approve"
                                                            [disabled]="DecidingBatchID === batch.ID"
                                                            title="Approves this batch for dispatch to the ERP."
                                                            (click)="OnApprove(batch, $event)">
                                                        <i class="fa-solid fa-thumbs-up" aria-hidden="true"></i> <span class="mja-btn-label">Approve</span>
                                                    </button>
                                                }
                                                @if (CanHold(batch)) {
                                                    <button mjButton variant="secondary" size="sm" type="button"
                                                            aria-label="Put on hold"
                                                            [disabled]="HoldingBatchID === batch.ID"
                                                            title="Puts this batch on hold so it is not sent to the ERP or picked up by builds."
                                                            (click)="OnHold(batch, $event)">
                                                        <i class="fa-solid fa-pause" aria-hidden="true"></i> <span class="mja-btn-label">Put on hold</span>
                                                    </button>
                                                }
                                                @if (CanReleaseHold(batch)) {
                                                    <button mjButton variant="secondary" size="sm" type="button"
                                                            aria-label="Release"
                                                            [disabled]="HoldingBatchID === batch.ID"
                                                            title="Releases this batch from On Hold back to Pending."
                                                            (click)="OnReleaseHold(batch, $event)">
                                                        <i class="fa-solid fa-play" aria-hidden="true"></i> <span class="mja-btn-label">Release</span>
                                                    </button>
                                                }
                                                @if (CanArchive(batch)) {
                                                    <button mjButton variant="secondary" size="sm" type="button"
                                                            aria-label="Archive"
                                                            [disabled]="ArchivingBatchID === batch.ID"
                                                            title="Closes this batch without sending it. Its entries stay locked to it."
                                                            (click)="OnArchive(batch, $event)">
                                                        <i class="fa-solid fa-box-archive" aria-hidden="true"></i> <span class="mja-btn-label">Archive</span>
                                                    </button>
                                                }
                                                @if (CanUnarchive(batch)) {
                                                    <button mjButton variant="secondary" size="sm" type="button"
                                                            aria-label="Unarchive"
                                                            [disabled]="ArchivingBatchID === batch.ID"
                                                            title="Returns this archived batch back to Pending."
                                                            (click)="OnUnarchive(batch, $event)">
                                                        <i class="fa-solid fa-box-open" aria-hidden="true"></i> <span class="mja-btn-label">Unarchive</span>
                                                    </button>
                                                }
                                                @if (CanCancel(batch)) {
                                                    <button mjButton variant="secondary" size="sm" type="button"
                                                            aria-label="Cancel"
                                                            [disabled]="CancellingBatchID === batch.ID"
                                                            title="Cancels this batch. Its entries become available for a new batch."
                                                            (click)="OnCancel(batch, $event)">
                                                        <i class="fa-solid fa-ban" aria-hidden="true"></i> <span class="mja-btn-label">Cancel</span>
                                                    </button>
                                                }
                                            </div>
                                        </td>
                                    </tr>
                                }
                            </tbody>
                        </table>
                    </div>
                }
            </main>

            <!-- Build Batch Modal Dialog -->
            <mj-dialog [Visible]="BuildModalVisible" Title="Build Journal Entry Batch" Width="min(1280px, 96vw)" (Close)="CloseBuildBatchModal()">
                <div class="mja-modal-content">
                    @if (ModalErrorMessage) {
                        <div class="mja-banner mja-banner--error" role="alert">
                            <i class="fa-solid fa-triangle-exclamation"></i>
                            <span>{{ ModalErrorMessage }}</span>
                        </div>
                    }

                    <div class="mja-modal-controls">
                        <div class="mja-modal-field">
                            <label class="mja-modal-label">Company</label>
                            <mj-dropdown
                                [Data]="BuildCompanyOptions"
                                TextField="Label"
                                ValueField="Value"
                                [ValuePrimitive]="true"
                                [(ngModel)]="BuildCompanyID"
                                (ngModelChange)="OnBuildCompanyChange()"
                                Placeholder="Choose a company…"
                                aria-label="Company">
                            </mj-dropdown>
                        </div>

                        <div class="mja-modal-field">
                            <label class="mja-modal-label">ERP</label>
                            <mj-dropdown
                                [Data]="TargetChoices"
                                TextField="Label"
                                ValueField="Value"
                                [ValuePrimitive]="true"
                                [(ngModel)]="BuildTarget"
                                aria-label="ERP">
                            </mj-dropdown>
                        </div>

                        <div class="mja-modal-field">
                            <label class="mja-modal-label">Effective date from</label>
                            <div class="mja-date-wrap">
                                <input
                                    type="date"
                                    class="mj-input mja-modal-date-input"
                                    [(ngModel)]="BuildStartDate"
                                    (ngModelChange)="OnBuildPreviewFilterChange()"
                                    aria-label="Effective date from" />
                                @if (BuildStartDate) {
                                    <button type="button" class="mja-date-clear" (click)="ClearBuildStartDate()" aria-label="Clear the effective date from" title="Clear this date">
                                        <i class="fa-solid fa-xmark" aria-hidden="true"></i>
                                    </button>
                                }
                            </div>
                            @if (!BuildStartDate) {
                                <span class="mja-modal-hint" data-hint="from">Leave blank to include every earlier pending entry.</span>
                            }
                        </div>

                        <div class="mja-modal-field">
                            <label class="mja-modal-label">Effective date to</label>
                            <div class="mja-date-wrap">
                                <input
                                    type="date"
                                    class="mj-input mja-modal-date-input"
                                    [(ngModel)]="BuildCutoffDate"
                                    (ngModelChange)="OnBuildPreviewFilterChange()"
                                    aria-label="Effective date to" />
                                @if (BuildCutoffDate) {
                                    <button type="button" class="mja-date-clear" (click)="ClearBuildCutoffDate()" aria-label="Clear the effective date to" title="Clear this date">
                                        <i class="fa-solid fa-xmark" aria-hidden="true"></i>
                                    </button>
                                }
                            </div>
                            @if (!BuildCutoffDate) {
                                <span class="mja-modal-hint" data-hint="to">Leave blank to include entries through the posting date.</span>
                            }
                        </div>

                        <!-- The journal date the ERP receives (golive #315); it also ends the pool. -->
                        <div class="mja-modal-field">
                            <label class="mja-modal-label">Posting date</label>
                            <input
                                type="date"
                                class="mj-input mja-modal-date-input"
                                [(ngModel)]="BuildPostingDate"
                                (ngModelChange)="OnBuildPreviewFilterChange()"
                                title="The journal date sent to the ERP. Entries dated later wait for a later batch."
                                aria-label="Posting date" />
                        </div>

                        <!-- A ticked type is in the pool; the types offered are those with pending entries this batch could take. -->
                        <div class="mja-modal-field">
                            <label class="mja-modal-label">Entry types</label>
                            <mja-entry-type-picker [Options]="OfferedTypes" [Disabled]="IsBuildingBatch"
                                (Changed)="OnTypeToggle($event.Option, $event.Included)" (SetAll)="SetAllTypes($event)" />
                            @if (LeftOutTypes && !TypesLoading) {
                                <span class="mja-modal-hint" data-hint="types">{{ LeftOutTypes }}</span>
                            }
                        </div>
                    </div>

                    <!-- A prior or future month is allowed but confirmed: the ERP books the batch in that month. -->
                    @if (PostingDateWarning) {
                        <div class="mja-modal-posting-warning" role="alert">
                            <span>{{ PostingDateWarning }}</span>
                            <label class="mja-modal-checkbox-label">
                                <input type="checkbox" [checked]="PostingDateConfirmed" (change)="OnPostingDateConfirmChange($event)" />
                                <span>Yes, post this batch in {{ PostingMonth }}</span>
                            </label>
                        </div>
                    }

                    @if (!BuildCompanyID) {
                        <div class="mja-modal-empty">
                            <i class="fa-solid fa-building"></i>
                            <p>{{ NoBuildCompanies ? 'No company has pending entries.' : 'Choose a company to list its pending entries.' }}</p>
                        </div>
                    } @else {
                        <!-- Preview Statistics -->
                        <div class="mja-modal-facts" [class.mja-modal-facts--busy]="IsPreviewLoading">
                            <div class="mja-fact-item">
                                <span class="mja-fact-lbl">Selected</span>
                                <strong class="mja-fact-val">{{ IncludedCount }} of {{ PreviewCandidateCount }} {{ PreviewCandidateCount === 1 ? 'entry' : 'entries' }}</strong>
                            </div>
                            <div class="mja-fact-item" title="Every line of every selected entry, before netting.">
                                <span class="mja-fact-lbl">Gross</span>
                                <strong class="mja-fact-val">Dr {{ PreviewGrossDebits | currency }}</strong>
                                <strong class="mja-fact-val">Cr {{ PreviewGrossCredits | currency }}</strong>
                            </div>
                            <div class="mja-fact-item" title="The summary entry this batch posts.">
                                <span class="mja-fact-lbl">Net to post</span>
                                <strong class="mja-fact-val">Dr {{ PreviewTotalDebits | currency }}</strong>
                                <strong class="mja-fact-val">Cr {{ PreviewTotalCredits | currency }}</strong>
                            </div>
                            <div class="mja-fact-item">
                                <span class="mja-fact-lbl">Effective dates</span>
                                <strong class="mja-fact-val">{{ CoveredDatesLabel }}</strong>
                            </div>
                        </div>

                        <!-- Netting is why the two pairs differ: a booking's Cr Deferred Revenue and its
                             recognition's Dr Deferred Revenue cancel inside the batch (golive #284). -->
                        @if (NetsBelowGross) {
                            <p class="mja-fact-note">
                                Debits and credits to the same account and dimensions offset each other, so the batch posts the net amount.
                            </p>
                        }

                        <!-- Held back by AccountingCompanyProfile.PostingStartDate: never in any batch, so say how many. -->
                        @if (PreviewBeforePostingStartCount > 0) {
                            <div class="mja-banner mja-banner--notice" role="status">
                                <i class="fa-solid fa-calendar-xmark"></i>
                                <span>{{ BeforePostingStartNotice }}</span>
                            </div>
                        }

                        <!-- golive #448: an entry dated after the posting date would reach the ERP before it happened, so it waits. -->
                        @if (PreviewAfterPostingDateCount > 0) {
                            <div class="mja-banner mja-banner--notice mja-banner-held-back" role="status">
                                <i class="fa-solid fa-calendar-plus"></i>
                                <span>
                                    {{ AfterPostingDateNotice }}
                                    <details>
                                        <summary>Show {{ PreviewAfterPostingDateEntries.length < PreviewAfterPostingDateCount ? 'the oldest ' + PreviewAfterPostingDateEntries.length : (PreviewAfterPostingDateCount === 1 ? 'it' : 'them') }}</summary>
                                        <ul class="mja-held-back-list">
                                            @for (e of PreviewAfterPostingDateEntries; track e.ID) {
                                                <li><b>{{ e.EntryNumber }}</b>@if (e.Description) { · {{ e.Description }} } — {{ e.Reason }}</li>
                                            }
                                        </ul>
                                    </details>
                                </span>
                            </div>
                        }

                        <!-- Candidate List. It stays up while a tick re-totals, so open rows and the sort are kept. -->
                        @if (IsPreviewLoading && PreviewCandidateCount === 0) {
                            <div class="mja-modal-loading"><mj-loading text="Loading pending entries…" size="small"></mj-loading></div>
                        } @else if (PreviewCandidateCount === 0) {
                            <div class="mja-modal-empty">
                                <i class="fa-solid fa-inbox"></i>
                                <p>No pending entries match these filters.</p>
                            </div>
                        } @else {
                            <mja-build-batch-candidates
                                [Entries]="PreviewEntries"
                                [Selection]="Selection"
                                [TypeOptions]="TypeOptions"
                                [Disabled]="IsBuildingBatch"
                                (Toggle)="ToggleEntry($event)"
                                (ToggleAll)="SetAllEntriesIncluded($event)" />
                        }
                    }
                </div>

                <mj-dialog-actions>
                    @if (BuildBlockedReason) {
                        <span class="mja-modal-blocked" role="status">{{ BuildBlockedReason }}</span>
                    }
                    <button
                        mjButton
                        variant="primary"
                        size="sm"
                        type="button"
                        [disabled]="!CanBuild"
                        [title]="BuildBlockedReason || 'Builds a batch from the selected entries.'"
                        (click)="ExecuteBuildBatch()">
                        @if (IsBuildingBatch) {
                            <i class="fa-solid fa-spinner fa-spin"></i> Building batch…
                        } @else {
                            <i class="fa-solid fa-layer-group"></i> Build Batch ({{ IncludedCount }})
                        }
                    </button>
                    <button mjButton variant="flat" size="sm" type="button" [disabled]="IsBuildingBatch" (click)="CloseBuildBatchModal()">
                        Cancel
                    </button>
                </mj-dialog-actions>
            </mj-dialog>

            <!-- Reject, Archive and Cancel (#405): the shared batch-action dialog, as on Batch approvals and Dispatch status. -->
            <mja-batch-action-dialog [State]="ActionDialog" (Confirm)="ConfirmActionDialog()" (Dismiss)="CloseActionDialog()" />

            <!-- A Failed batch's retry, when the ERP lookup cannot settle whether it posted (#182, #466). -->
            <mja-retry-confirm-dialog [State]="RetryConfirm" (Confirm)="ConfirmRetry()" (Dismiss)="CancelRetry()" />
        </div>
    `,
    styles: [`
        /* The page's own scroll container (bc-aidp-next-golive#367).

           The host is sized to the shell's content pane, so anything past the first screen has to
           scroll INSIDE it -- there is no window scrollbar to fall back on, and the shell's content
           pane clips what overflows. The host therefore hides its own overflow and the layout below
           carries overflow-y:auto, which is how the orders dashboard does it. What this replaces
           was min-height:100% on the layout with no scroller anywhere: the content grew past the
           host exactly as intended and then had nowhere to go. */
        :host {
            display: flex;
            flex-direction: column;
            width: 100%;
            height: 100%;
            min-height: 0;
            overflow: hidden;
            box-sizing: border-box;
        }

        .mja-batches-layout {
            display: flex;
            flex-direction: column;
            gap: 16px;
            padding: 20px 24px;
            height: 100%;
            /* min-height:0 so a flex child that overflows cannot push this box taller than the
               host -- without it auto resolves to the content height and nothing scrolls. */
            min-height: 0;
            overflow-y: auto;
            background: var(--mj-bg-surface-sunken, #f8fafc);
            box-sizing: border-box;
        }

        /* Banner */
        .mja-banner {
            display: flex;
            align-items: center;
            gap: 10px;
            padding: 10px 16px;
            border-radius: 8px;
            font-size: 13px;
            font-weight: 500;
        }
        .mja-banner-held-back {
            align-items: flex-start;
        }
        .mja-banner-held-back summary {
            cursor: pointer;
            margin-top: 4px;
        }
        .mja-held-back-list {
            margin: 4px 0 0;
            padding-left: 18px;
            font-weight: 400;
        }
        .mja-banner--success {
            background: #f0fdf4;
            color: #166534;
            border: 1px solid #bbf7d0;
        }
        .mja-banner--error {
            background: #fef2f2;
            color: #991b1b;
            border: 1px solid #fecaca;
        }
        .mja-banner-close {
            margin-left: auto;
            background: transparent;
            border: none;
            cursor: pointer;
            color: inherit;
            opacity: 0.7;
        }
        .mja-banner-close:hover { opacity: 1; }
        /* A notice inside the dialog: allowed, but the operator should read it. */
        .mja-banner--notice {
            background: color-mix(in srgb, var(--mj-status-warning) 10%, var(--mj-bg-surface));
            border: 1px solid color-mix(in srgb, var(--mj-status-warning) 40%, transparent);
            color: var(--mj-text-primary);
            font-weight: 400;
        }
        .mja-banner--inset {
            margin: 12px 16px 0;
        }

        /* 1. Header Card */
        .mja-head-card {
            background: var(--mj-bg-surface-card, #ffffff);
            border: 1px solid var(--mj-border-default, #e2e8f0);
            border-radius: var(--mj-radius-lg, 12px);
            padding: 16px 20px;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
            display: flex;
            flex-direction: column;
            gap: 14px;
        }

        .mja-head-top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 16px;
            flex-wrap: wrap;
        }

        .mja-actions {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
        }

        .mja-identity {
            display: flex;
            align-items: center;
            gap: 14px;
        }

        .mja-avatar {
            width: 44px;
            height: 44px;
            border-radius: var(--mj-radius-md, 8px);
            background: linear-gradient(135deg, #3b82f6, #1d4ed8);
            color: #ffffff;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 20px;
            box-shadow: 0 2px 4px rgba(59, 130, 246, 0.25);
        }

        .mja-titles {
            display: flex;
            flex-direction: column;
            gap: 2px;
        }

        .mja-title {
            margin: 0;
            font-size: 18px;
            font-weight: 700;
            color: var(--mj-text-primary, #0f172a);
        }

        .mja-sub {
            margin: 0;
            font-size: 13px;
            color: var(--mj-text-muted, #64748b);
        }

        /* Phase / Stage Tabs */
        .mja-stage-tabs {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
            border-top: 1px solid var(--mj-border-subtle, #f1f5f9);
            padding-top: 12px;
        }

        .mja-stage-tab {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 6px 12px;
            border-radius: 9999px;
            border: 1px solid var(--mj-border-default, #e2e8f0);
            background: var(--mj-bg-surface, #ffffff);
            color: var(--mj-text-secondary, #475569);
            font-size: 12px;
            font-weight: 500;
            cursor: pointer;
            transition: all 0.15s ease;
        }

        .mja-stage-tab:hover {
            border-color: var(--mj-border-strong);
            background: var(--mj-bg-surface-hover, #f8fafc);
        }

        .mja-stage-tab--active {
            background: var(--mj-brand-primary, #0f172a);
            color: #ffffff;
            border-color: var(--mj-brand-primary, #0f172a);
        }

        .mja-stage-tab--active i {
            color: #ffffff !important;
        }

        .mja-tab-count {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 18px;
            height: 18px;
            padding: 0 4px;
            border-radius: 9999px;
            background: rgba(0, 0, 0, 0.06);
            font-size: 11px;
            font-weight: 600;
        }

        .mja-stage-tab--active .mja-tab-count {
            background: rgba(255, 255, 255, 0.2);
            color: #ffffff;
        }

        .mja-count--highlight {
            background: #fef3c7;
            color: #b45309;
        }

        /* Filter Controls */
        .mja-filter-bar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 16px;
            flex-wrap: wrap;
        }

        .mja-search-box {
            position: relative;
            flex: 1;
            max-width: 380px;
            min-width: 240px;
        }

        .mja-search-box i {
            position: absolute;
            left: 12px;
            top: 50%;
            transform: translateY(-50%);
            color: var(--mj-text-muted, #94a3b8);
            font-size: 13px;
        }

        .mja-search-input {
            width: 100%;
            height: 34px;
            padding: 0 12px 0 34px;
            border: 1px solid var(--mj-border-default);
            border-radius: var(--mj-radius-sm, 6px);
            font-size: 13px;
            outline: none;
            background: var(--mj-bg-surface);
            color: var(--mj-text-primary);
            box-sizing: border-box;
            color-scheme: light dark;
        }

        .mja-search-input:focus {
            border-color: var(--mj-brand-primary);
        }

        .mja-filter-group {
            display: flex;
            align-items: center;
            gap: 12px;
            flex-wrap: wrap;
        }

        .mja-filter-note {
            margin: 0;
            font-size: 12px;
            color: var(--mj-text-muted, #64748b);
        }

        /* Read by a screen reader, not shown. */
        .mja-sr {
            position: absolute;
            width: 1px;
            height: 1px;
            overflow: hidden;
            clip-path: inset(50%);
            white-space: nowrap;
        }

        /* A column header that sorts: the header's own text, as a button. */
        .mja-sort {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 0;
            border: none;
            background: transparent;
            font: inherit;
            color: inherit;
            cursor: pointer;
        }
        .mja-sort:hover { color: var(--mj-text-primary, #0f172a); }
        .mja-sort:focus-visible {
            outline: 2px solid var(--mj-brand-primary);
            outline-offset: 2px;
        }
        .mja-sort i { font-size: 11px; }

        .mja-filter-label {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            font-size: 12px;
            color: var(--mj-text-secondary);
            font-weight: 500;
        }

        .mja-select {
            height: 34px;
            padding: 0 10px;
            border: 1px solid var(--mj-border-default);
            border-radius: var(--mj-radius-sm, 6px);
            font-size: 13px;
            background: var(--mj-bg-surface);
            color: var(--mj-text-primary);
            outline: none;
            color-scheme: light dark;
        }

        .mja-select:focus {
            border-color: var(--mj-brand-primary);
        }

        /* 2. Body Card */
        .mja-body-card {
            background: var(--mj-bg-surface-card, #ffffff);
            border: 1px solid var(--mj-border-default, #e2e8f0);
            border-radius: var(--mj-radius-lg, 12px);
            padding: 0;
            overflow: hidden;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
            flex: 1;
            display: flex;
            flex-direction: column;
            container-type: inline-size;
        }

        /* Empty State */
        .mja-empty-hero {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 60px 24px;
            text-align: center;
            max-width: 480px;
            margin: 0 auto;
        }

        .mja-empty-icon {
            width: 56px;
            height: 56px;
            border-radius: 50%;
            background: #f1f5f9;
            color: #64748b;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 24px;
            margin-bottom: 16px;
        }

        .mja-empty-title {
            margin: 0 0 8px 0;
            font-size: 16px;
            font-weight: 600;
            color: var(--mj-text-primary, #0f172a);
        }

        .mja-empty-desc {
            margin: 0 0 20px 0;
            font-size: 13px;
            color: var(--mj-text-muted, #64748b);
            line-height: 1.5;
        }

        /* Table */
        .mja-table-wrap {
            overflow-x: auto;
            width: 100%;
        }

        .mja-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 13px;
            text-align: left;
        }

        .mja-table thead th {
            background: var(--mj-bg-surface-sunken, #f8fafc);
            padding: 10px 16px;
            font-weight: 600;
            color: var(--mj-text-secondary, #475569);
            border-bottom: 1px solid var(--mj-border-default, #e2e8f0);
            white-space: nowrap;
        }

        .mja-table tbody tr {
            border-bottom: 1px solid var(--mj-border-subtle, #f1f5f9);
            cursor: pointer;
            transition: background 0.1s ease;
        }

        .mja-table tbody tr:hover {
            background: var(--mj-bg-surface-hover, #f8fafc);
        }

        .mja-table tbody td {
            padding: 12px 16px;
            color: var(--mj-text-primary, #0f172a);
            vertical-align: middle;
        }

        .mja-batch-num {
            color: #0284c7;
            font-variant-numeric: tabular-nums;
        }

        .mja-target-badge {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 3px 8px;
            border-radius: 4px;
            background: #f1f5f9;
            color: #334155;
            font-size: 11.5px;
            font-weight: 500;
        }

        .mja-status-pill {
            display: inline-block;
            padding: 2px 8px;
            border-radius: 9999px;
            font-size: 11px;
            font-weight: 600;
            text-transform: capitalize;
        }

        .mja-status-pill[data-status="Pending"] { background: #fef3c7; color: #b45309; }
        .mja-status-pill[data-status="Approved"] { background: #e0f2fe; color: #0369a1; }
        .mja-status-pill[data-status="Sent"] { background: #ede9fe; color: #6d28d9; }
        .mja-status-pill[data-status="Posted"] { background: #dcfce7; color: #15803d; }
        .mja-status-pill[data-status="Failed"] { background: #fee2e2; color: #b91c1c; }
        .mja-status-pill[data-status="Cancelled"] { background: #f1f5f9; color: #64748b; }
        .mja-status-pill[data-status="Archived"] { background: #e2e8f0; color: #475569; }

        .mja-archive-reason {
            display: block;
            margin-top: 4px;
            max-width: 260px;
            font-size: 11px;
            line-height: 1.35;
            color: var(--mj-text-muted, #94a3b8);
        }

        .mja-th-right, .mja-td-right {
            text-align: right;
            font-variant-numeric: tabular-nums;
        }

        .mja-td-action {
            /* Shrink-to-fit, not 32px: this cell held a lone open-record icon until the Archive
               action joined it, and a fixed 32px wrapped the icon under the button. */
            width: 1%;
            white-space: nowrap;
            text-align: right;
            color: var(--mj-text-muted, #94a3b8);
        }

        .mja-td-action > * { vertical-align: middle; }

        /* Up to four buttons (Approve, Reject, Archive, Cancel on a Pending batch, #466): they wrap
           two to a line instead of widening the table past the page. The min-width keeps a pair on
           one line, since the shrink-to-fit cell would otherwise stack them one per line. */
        .mja-row-actions {
            display: inline-flex;
            flex-wrap: wrap;
            justify-content: flex-end;
            gap: 6px;
            min-width: 210px;
            max-width: 220px;
            white-space: nowrap;
        }
        /* A row with no actions (Posted, Archived) keeps no blank 210px. */
        .mja-row-actions:empty { display: none; }

        /* At 1024px viewports (container <= 1080px), collapse row action button text to icon-only
           with tooltip + aria-label so every column fits without horizontal scrolling (#457). */
        @container (max-width: 1080px) {
            .mja-table thead th,
            .mja-table tbody td {
                padding: 10px 10px;
            }
            .mja-row-actions {
                min-width: 0;
                max-width: none;
                flex-wrap: nowrap;
                gap: 4px;
            }
            .mja-row-actions .mja-btn-label {
                display: none;
            }
        }

        .mja-loading {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 10px;
            padding: 60px;
            color: var(--mj-text-muted, #64748b);
            font-size: 13px;
        }

        /* Modal content */
        .mja-modal-content {
            display: flex;
            flex-direction: column;
            gap: 16px;
            padding: 4px 0;
            color: var(--mj-text-primary);
        }
        .mja-modal-controls {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
            gap: 16px;
            align-items: start;
        }
        /* An optional date with its own clear button: a native date box offers none outside its picker. */
        .mja-date-wrap {
            display: flex;
            align-items: center;
            gap: 4px;
        }
        .mja-date-clear {
            flex: none;
            width: 28px;
            height: 28px;
            border: none;
            border-radius: var(--mj-radius-sm, 6px);
            background: transparent;
            color: var(--mj-text-muted);
            cursor: pointer;
        }
        .mja-date-clear:hover {
            background: var(--mj-bg-surface-hover);
            color: var(--mj-text-primary);
        }
        .mja-date-clear:focus-visible {
            outline: 2px solid var(--mj-brand-primary);
            outline-offset: 1px;
        }
        .mja-modal-field {
            display: flex;
            flex-direction: column;
            gap: 6px;
            min-width: 0;
        }
        .mja-modal-hint {
            font-size: 12px;
            color: var(--mj-text-muted);
        }
        .mja-modal-posting-warning {
            display: flex;
            flex-direction: column;
            gap: 6px;
            margin-top: 12px;
            padding: 9px 12px;
            border-radius: 8px;
            font-size: 12.5px;
            background: color-mix(in srgb, var(--mj-status-warning) 10%, var(--mj-bg-surface));
            border: 1px solid color-mix(in srgb, var(--mj-status-warning) 40%, transparent);
        }
        .mja-modal-label {
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: var(--mj-text-muted);
        }
        .mj-input, .mja-modal-date-input {
            height: 34px;
            padding: 0 10px;
            border: 1px solid var(--mj-border-default);
            border-radius: var(--mj-radius-sm, 6px);
            font-size: 13px;
            background: var(--mj-bg-surface);
            color: var(--mj-text-primary);
            outline: none;
            box-sizing: border-box;
            color-scheme: light dark;
            width: 100%;
        }
        .mj-input:focus, .mja-modal-date-input:focus {
            border-color: var(--mj-brand-primary);
        }
        .mja-modal-checkbox-label {
            display: inline-flex;
            align-items: center;
            gap: 10px;
            font-size: 13px;
            color: var(--mj-text-primary);
            cursor: pointer;
            user-select: none;
        }
        .mja-modal-checkbox-label input[type="checkbox"] {
            accent-color: var(--mj-brand-primary);
            width: 16px;
            height: 16px;
            cursor: pointer;
        }
        /* The totals of a selection still being re-totalled. */
        .mja-modal-facts--busy .mja-fact-val {
            opacity: 0.5;
        }
        .mja-modal-facts {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 12px;
            padding: 12px 16px;
            background: var(--mj-bg-surface-sunken);
            border: 1px solid var(--mj-border-default);
            border-radius: var(--mj-radius-md, 8px);
        }
        .mja-fact-item {
            display: flex;
            flex-direction: column;
            gap: 3px;
        }
        .mja-fact-lbl {
            font-size: 10.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.04em;
            color: var(--mj-text-muted);
        }
        .mja-fact-val {
            font-size: 13.5px;
            font-weight: 700;
            color: var(--mj-text-primary);
        }
        .mja-fact-note {
            margin: 0;
            font-size: 12px;
            color: var(--mj-text-muted);
        }
        .mja-modal-blocked {
            margin-right: auto;
            font-size: 12px;
            color: var(--mj-text-muted);
        }
        .mja-modal-loading, .mja-modal-empty {
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
            padding: 32px 20px;
            gap: 10px;
            color: var(--mj-text-muted);
            font-size: 13px;
        }
        @media (max-width: 640px) {
            .mja-batches-layout {
                padding: 12px;
            }
            .mja-head-card {
                padding: 14px;
            }
            .mja-search-box {
                min-width: 0;
                max-width: none;
                flex: 1 1 100%;
            }
            .mja-modal-facts {
                grid-template-columns: repeat(2, minmax(0, 1fr));
            }
        }
    `]
})
export class AccountingBatchesPageComponent implements OnInit {
    private cdr = inject(ChangeDetectorRef);
    private navService = inject(NavigationService, { optional: true });

    public IsLoading = false;
    public Batches: BatchItem[] = [];
    public FilteredBatches: BatchItem[] = [];

    public SelectedStage = 'All';
    public SearchTerm = '';
    public SelectedTarget = '';
    public SelectedCompanyID = '';
    public PendingJECount = 0;
    /** Why the last read of the list failed, or null. */
    public LoadError: string | null = null;
    /** The posting dates the list was asked for. Batches still needing action are listed whatever it says. */
    public Range: BatchDateRange = { From: '', To: '' };
    /** A column sort, or null for the order read: newest posting date first. */
    public Sort: TableSort<BatchSortKey> | null = null;
    /** How many batches the company, ERP and search leave, before the status tab: the All tab's count. */
    public MatchingCount = 0;
    public readonly BatchColumns = BATCH_COLUMNS;
    /** Numbers each read of the list. Only the latest one's answer is applied. */
    private loadToken = 0;

    public TargetOptions: string[] = ['BusinessCentral', 'QuickBooks', 'NetSuite', 'Sage', 'Xero', 'Other'];
    /** The same systems by display name, for the Build dialog's dropdown. */
    public readonly TargetChoices = this.TargetOptions.map((target) => ({ Label: TargetSystemName(target), Value: target }));

    public Stages: StageCount[] = [
        { Status: 'Pending', Count: 0, Color: '#d97706', Icon: 'fa-solid fa-clock' },
        { Status: 'On Hold', Count: 0, Color: '#b45309', Icon: 'fa-solid fa-pause' },
        { Status: 'Approved', Count: 0, Color: '#0284c7', Icon: 'fa-solid fa-user-check' },
        { Status: 'Sent', Count: 0, Color: '#7c3aed', Icon: 'fa-solid fa-paper-plane' },
        { Status: 'Posted', Count: 0, Color: '#16a34a', Icon: 'fa-solid fa-circle-check' },
        { Status: 'Failed', Count: 0, Color: '#dc2626', Icon: 'fa-solid fa-triangle-exclamation' },
        { Status: 'Cancelled', Count: 0, Color: '#64748b', Icon: 'fa-solid fa-ban' },
        { Status: 'Archived', Count: 0, Color: '#475569', Icon: 'fa-solid fa-box-archive' },
    ];

    // Build Batch Modal & Preview State
    public BuildModalVisible = false;
    public IsPreviewLoading = false;
    public IsBuildingBatch = false;
    public CompanyOptions: { Label: string; Value: string }[] = [];
    /** The Build dialog's company choices: the companies with pending entries, counted when the dialog opens. */
    public BuildCompanyOptions: { Label: string; Value: string }[] = [];
    /** True once the dialog's companies have been counted and none has a pending entry. */
    public NoBuildCompanies = false;
    public BuildCompanyID = '';
    public BuildTarget = 'BusinessCentral';
    /** The oldest effective date to include (`YYYY-MM-DD`), or blank for no start. */
    public BuildStartDate = '';
    /** The newest effective date to include (`YYYY-MM-DD`), or blank to run through the posting date. */
    public BuildCutoffDate = '';
    /** The batch's posting date (`YYYY-MM-DD`) — the journal date the ERP receives (golive #315). */
    public BuildPostingDate = '';
    /** One choice per entry type; a type not ticked is left out of the pool. Revenue recognition and opening balances start unticked. */
    public TypeOptions: EntryTypeOption[] = EntryTypeOptions([{ Code: REVENUE_RECOGNITION_TYPE }]);
    private typeOptionsLoaded = false;
    /** The types the dropdown offers: those with pending entries of the chosen company that this batch could take. None until a company is chosen. */
    public OfferedTypes: EntryTypeOption[] = [];
    /** The codes of the types the chosen company has pending entries of; null until counted, or when they cannot be. */
    private pendingTypeCodes: ReadonlySet<string> | null = null;
    private pendingTypesSeq = 0;
    /** True while a new company's types are being counted: the line under the dropdown waits for them. */
    public TypesLoading = false;
    public ModalErrorMessage: string | null = null;

    public ActionMessage: string | null = null;
    public ActionMessageIsError = false;

    public PreviewEntries: PreviewEntryWire[] = [];
    public PreviewTotalDebits = 0;
    public PreviewTotalCredits = 0;
    public PreviewGrossDebits = 0;
    public PreviewGrossCredits = 0;
    public PreviewCandidateCount = 0;
    /** Calendar days (`YYYY-MM-DD`) — the EffectiveDate span of the ticked entries. */
    public PreviewCoveredStartDate: string | null = null;
    public PreviewCoveredEndDate: string | null = null;
    /**
     * How many unticked entries are older than the newest ticked one, as the server counts them.
     * Leaving an older entry for a later batch is allowed and no longer warned about; the count is kept with the preview.
     */
    public PreviewOutOfOrderSkipCount = 0;
    /** Entries dated before their company's posting start date: held back, and left Pending, by every build. */
    public PreviewBeforePostingStartCount = 0;
    /** Entries dated after the posting date (golive #448): held back until a batch posts on or after their date. */
    public PreviewAfterPostingDateCount = 0;
    /** The oldest of those, each with the reason it is held back. */
    public PreviewAfterPostingDateEntries: HeldBackEntryWire[] = [];
    /** Numbers each preview request. Only the latest one's response is applied (#254): ticking
     *  fast fires overlapping previews, and a slower earlier one must not overwrite a newer one. */
    private previewRequestSeq = 0;

    /**
     * The operator's ticked entries (golive #193, #284): every candidate, or an explicit include
     * set. Sent to the preview as it is, so the server's totals and the ticks on screen always
     * describe the same selection. After Clear All the set is empty, so entries that a later filter
     * change brings into the pool start unticked.
     */
    public Selection: EntrySelection = ALL_ENTRIES;

    /** Per-row in-flight ids so the acting row's button disables, not every row's. */
    public ArchivingBatchID: string | null = null;
    public CancellingBatchID: string | null = null;
    public DecidingBatchID: string | null = null;
    public DispatchingBatchID: string | null = null;
    public HoldingBatchID: string | null = null;

    /** The Hold / Unarchive / Archive / Cancel / Approve-from-On-Hold dialog (#405, golive #567). */
    public ActionDialog = new BatchActionDialogState<BatchItem>();

    /** A Failed batch's retry waiting on the operator's ERP check (#182), shared with Dispatch status. */
    public RetryConfirm = new RetryConfirmState<BatchItem>();

    /** Whether any row's action is in flight: one batch action at a time. */
    private get anyRowBusy(): boolean {
        return !!(this.ArchivingBatchID || this.CancellingBatchID || this.DecidingBatchID || this.DispatchingBatchID || this.HoldingBatchID);
    }

    /** Tooltip for an On Hold row showing who placed it on hold, when, and why (golive #567). */
    public HoldDetailTitle(batch: BatchItem): string {
        const parts: string[] = [];
        if (batch.HoldReason) parts.push(batch.HoldReason);
        if (batch.HeldByUser) parts.push(`Held by ${batch.HeldByUser}`);
        if (batch.HeldAt) parts.push(`on ${this.FormatDay(batch.HeldAt)}`);
        return parts.join(' — ');
    }

    /**
     * Approve shows on a Pending or On Hold batch to the company's configured approver (golive #567).
     * Approving from On Hold opens the posting-date confirmation dialog first.
     */
    public CanDecide(batch: BatchItem): boolean {
        if ((batch.Status !== 'Pending' && batch.Status !== 'On Hold') || this.DecidingBatchID === batch.ID) return false;
        return MayDecideBatch(batch, Metadata.Provider?.CurrentUser?.ID, this.companyApprovers);
    }

    /** Put on hold is allowed on Pending or Approved batches for the company approver or batch builder (#567). */
    public CanHold(batch: BatchItem): boolean {
        if ((batch.Status !== 'Pending' && batch.Status !== 'Approved') || this.HoldingBatchID === batch.ID) return false;
        return MayHoldBatch(batch, Metadata.Provider?.CurrentUser?.ID, this.companyApprovers);
    }

    /** Release from On Hold back to Pending is allowed for the company approver or batch builder (#567). */
    public CanReleaseHold(batch: BatchItem): boolean {
        if (batch.Status !== 'On Hold' || this.HoldingBatchID === batch.ID) return false;
        return MayHoldBatch(batch, Metadata.Provider?.CurrentUser?.ID, this.companyApprovers);
    }

    /** Unarchive returns an Archived batch to Pending with a required reason (#567 decision #5). */
    public CanUnarchive(batch: BatchItem): boolean {
        if (batch.Status !== 'Archived' || this.ArchivingBatchID === batch.ID) return false;
        return MayUnarchiveBatch(batch, Metadata.Provider?.CurrentUser?.ID, this.companyApprovers, this.MayOperateBatches);
    }

    /** How many listed batches are Approved: what Send approved batches will send (golive #451). */
    public get ApprovedBatchCount(): number {
        return this.Batches.filter(b => b.Status === 'Approved').length;
    }

    /** Dispatch sends an Approved batch to the ERP; it needs the batch-operator Authorization (#448). */
    public CanDispatch(batch: BatchItem): boolean {
        return batch.Status === 'Approved' && this.DispatchingBatchID !== batch.ID && this.MayOperateBatches;
    }

    /** Retry re-sends a Failed batch under its original approval; same Authorization as Dispatch. */
    public CanRetry(batch: BatchItem): boolean {
        return batch.Status === 'Failed' && this.DispatchingBatchID !== batch.ID && this.MayOperateBatches;
    }

    /**
     * Record the approver's approval: the batch moves Pending→Approved and can be dispatched. The
     * decision is recorded on the batch's approval Task too, so the Task closes with it.
     */
    public async OnApprove(batch: BatchItem, event: Event): Promise<void> {
        // The row itself opens the record — an action button inside it must not also navigate.
        event.stopPropagation();
        if (this.anyRowBusy) return;
        if (batch.Status === 'On Hold') {
            this.openActionDialog(batch, 'ApproveOnHold');
            return;
        }
        await this.approve(batch);
    }

    private async approve(batch: BatchItem, postingDate?: string): Promise<false> {
        this.DecidingBatchID = batch.ID;
        this.ActionMessage = null;
        this.cdr.markForCheck();
        try {
            const res = postingDate
                ? await this.dispatchClient.RecordDecision(batch.ID, 'Approved', undefined, postingDate)
                : await this.dispatchClient.RecordDecision(batch.ID, 'Approved');
            this.ActionMessageIsError = !res.Success;
            this.ActionMessage = res.Success
                ? `Approved batch ${batch.JournalEntryBatchNumber}. It can now be dispatched to ${this.ErpName(batch)}.`
                : (res.ErrorMessage ?? `Your approval of batch ${batch.JournalEntryBatchNumber} was not recorded. Try again.`);
            await this.LoadBatches();
            return false;
        } finally {
            this.DecidingBatchID = null;
            this.cdr.markForCheck();
        }
    }

    public OnHold(batch: BatchItem, event: Event): void {
        event.stopPropagation();
        this.openActionDialog(batch, 'Hold');
    }

    public async OnReleaseHold(batch: BatchItem, event: Event): Promise<void> {
        event.stopPropagation();
        if (this.anyRowBusy) return;
        this.HoldingBatchID = batch.ID;
        this.ActionMessage = null;
        this.cdr.markForCheck();
        try {
            const res = await this.dispatchClient.ReleaseBatchHold(batch.ID);
            this.ActionMessageIsError = !res.Success;
            this.ActionMessage = res.Success
                ? `Released batch ${batch.JournalEntryBatchNumber} from hold back to Pending.`
                : (res.ErrorMessage ?? `Batch ${batch.JournalEntryBatchNumber} hold was not released. Try again.`);
            await this.LoadBatches();
        } finally {
            this.HoldingBatchID = null;
            this.cdr.markForCheck();
        }
    }

    public OnUnarchive(batch: BatchItem, event: Event): void {
        event.stopPropagation();
        this.openActionDialog(batch, 'Unarchive');
    }

    /**
     * Send an Approved batch, or retry a Failed one. `Success` means only that the call returned: an
     * ERP rejection comes back as `Success` with the batch at `Failed`, so anything other than `Posted`
     * is reported as an error. A retry the server's ERP lookup cannot settle opens the retry dialog.
     */
    public async OnDispatch(batch: BatchItem, event: Event): Promise<void> {
        event.stopPropagation();
        if (this.anyRowBusy || !(this.CanDispatch(batch) || this.CanRetry(batch))) return;
        await this.dispatch(batch, false);
    }

    /** Retry with the operator's word that the batch has not posted in the ERP. */
    public async ConfirmRetry(): Promise<void> {
        const batch = this.RetryConfirm.Batch;
        if (!batch || !this.RetryConfirm.CanConfirm) return;
        this.RetryConfirm.Close();
        if (!this.CanRetry(batch)) return;
        await this.dispatch(batch, true);
    }

    public CancelRetry(): void {
        this.RetryConfirm.Close();
        this.cdr.markForCheck();
    }

    private async dispatch(batch: BatchItem, confirmNotAlreadyPostedInERP: boolean): Promise<void> {
        this.DispatchingBatchID = batch.ID;
        this.ActionMessage = null;
        this.cdr.markForCheck();
        try {
            const res = await this.dispatchClient.DispatchJournalEntryBatch(batch.ID, confirmNotAlreadyPostedInERP);
            if (res.Success && res.ConfirmationRequired) {
                this.RetryConfirm.Open(batch, res.ConfirmationRequired, res.ConfirmationKind ?? null);
                return;
            }
            this.ActionMessageIsError = !(res.Success && res.Status === 'Posted');
            if (res.Success && res.Status === 'Posted') {
                const ref = res.ExternalJournalEntryBatchRef ? ` (ref ${res.ExternalJournalEntryBatchRef})` : '';
                this.ActionMessage = `Dispatched batch ${batch.JournalEntryBatchNumber} to ${this.ErpName(batch)}. Posted${ref}.`;
            } else if (res.Success) {
                this.ActionMessage = `Batch ${batch.JournalEntryBatchNumber} did not post. Status: ${res.Status ?? 'unknown'}. Open the batch for the ERP's message, then retry.`;
            } else {
                this.ActionMessage = res.ErrorMessage ?? `Batch ${batch.JournalEntryBatchNumber} was not sent to the ERP. Try again.`;
            }
            // Every outcome reloads: a server error can land after the batch has already moved.
            await this.LoadBatches();
        } finally {
            this.DispatchingBatchID = null;
            this.cdr.markForCheck();
        }
    }

    /**
     * Archive is offered wherever the server's LEGAL_TRANSITIONS allows it (Pending / Approved / Failed),
     * except on a Failed batch carrying the ERP's reference, which the server refuses (#413), and only to
     * the users the server would let archive it (#448, golive #325): on a Pending batch the company's
     * approver or a holder of the batch-operator Authorization (the Finance role), and past approval the
     * company's approver or the user who approved it.
     */
    public CanArchive(batch: BatchItem): boolean {
        if (IsErpAcceptedFailedBatch(batch)) return false;
        if (!['Pending', 'On Hold', 'Approved', 'Failed'].includes(batch.Status) || this.ArchivingBatchID === batch.ID) return false;
        return MayArchiveBatch(batch, Metadata.Provider?.CurrentUser?.ID, this.companyApprovers, this.MayOperateBatches);
    }

    /**
     * Whether the signed-in user holds the batch-operator Authorization (the Finance role) that Build
     * requires on the server (#448), and that also lets a user archive a Pending batch (golive #325).
     * The server stays the authority.
     */
    public get MayOperateBatches(): boolean {
        return UserCanOperateJournalEntryBatches(Metadata.Provider?.CurrentUser, Metadata.Provider?.Authorizations);
    }

    /**
     * Archive a batch that must never post to the ERP (golive #214): terminal, no ERP call, and the
     * batch's journal entries STAY locked to it — the opposite of a reject/cancel, which returns them
     * to the candidate pool. The reason is required and is the only record of why it will never post.
     */
    public OnArchive(batch: BatchItem, event: Event): void {
        // The row itself opens the record — an action button inside it must not also navigate.
        event.stopPropagation();
        this.openActionDialog(batch, 'Archive');
    }

    /**
     * Cancel is offered on a Pending (golive #302), Approved or Failed (#183) batch. The server decides
     * who may cancel: the company's CFO or the batch's builder before approval (#308), the CFO or the
     * approver after it (#339). The button shows only to those users; the server check stays the
     * authority. Not on a Failed batch carrying the ERP's reference: the ERP accepted it, and the
     * server refuses (#412).
     */
    public CanCancel(batch: BatchItem): boolean {
        if (IsErpAcceptedFailedBatch(batch)) return false;
        if (!['Pending', 'On Hold', 'Approved', 'Failed'].includes(batch.Status) || this.CancellingBatchID === batch.ID) return false;
        const userId = Metadata.Provider?.CurrentUser?.ID;
        return batch.Status === 'Pending' || batch.Status === 'On Hold'
            ? MayCancelPendingBatch(batch, userId, this.companyApprovers)
            : MayCancelApprovedBatch(batch, userId, this.companyApprovers);
    }

    /** Each company's configured approver, read with the batches; decides who sees Cancel (#308, #339). */
    private companyApprovers: CompanyApprovers = new Map();

    /**
     * Cancel a Pending, Approved or Failed batch: the batch becomes Cancelled, its summary journal entry
     * is deleted and its journal entries return to the candidate pool — the opposite of Archive, which
     * keeps them locked. A Pending batch's approval request is closed. A Failed batch may already be in
     * the ERP, so the server looks its number up first (#207); the dialog asks the operator only when
     * it cannot say.
     */
    public OnCancel(batch: BatchItem, event: Event): void {
        // The row itself opens the record — an action button inside it must not also navigate.
        event.stopPropagation();
        this.openActionDialog(batch, 'Cancel');
    }

    public CloseActionDialog(): void {
        if (this.ActionDialog.Busy) return;
        this.ActionDialog.Close();
        this.cdr.markForCheck();
    }

    /**
     * Run the dialog's action with its reason. A cancel's first attempt carries no ERP confirmation: the
     * server checks the ERP itself, and only when it cannot settle it does the dialog stay open and ask.
     * Every other answer closes the dialog (the message is on the page, and the dialog would hide it)
     * and reloads the list: an action whose response timed out may still have gone through.
     */
    public async ConfirmActionDialog(): Promise<void> {
        const dialog = this.ActionDialog;
        const batch = dialog.Batch;
        if (!batch || !dialog.Action || !dialog.CanConfirm) return;
        const action = dialog.Action;
        this.setRowBusy(action, batch.ID);
        dialog.Busy = true;
        this.ActionMessage = null;
        this.cdr.markForCheck();
        try {
            const needsCheck = await this.runActionDialog(batch, action, dialog);
            dialog.Busy = false;
            if (needsCheck) return;
            dialog.Close();
            if (action !== 'ApproveOnHold') await this.LoadBatches();
        } finally {
            dialog.Busy = false;
            this.setRowBusy(action, null);
            this.cdr.markForCheck();
        }
    }

    private runActionDialog(batch: BatchItem, action: BatchAction, dialog: BatchActionDialogState<BatchItem>): Promise<boolean> {
        switch (action) {
            case 'ApproveOnHold': return this.approve(batch, dialog.PostingDate.trim());
            case 'Hold': return this.hold(batch, dialog.TrimmedReason);
            case 'Unarchive': return this.unarchive(batch, dialog.TrimmedReason);
            case 'Archive': return this.archive(batch, dialog.TrimmedReason);
            default: return this.cancel(batch, dialog);
        }
    }

    private openActionDialog(batch: BatchItem, action: BatchAction): void {
        if (this.anyRowBusy) return;
        this.ActionDialog.Open(batch, action, Metadata.Provider);
        this.cdr.markForCheck();
    }

    private setRowBusy(action: BatchAction, id: string | null): void {
        if (action === 'Archive' || action === 'Unarchive') this.ArchivingBatchID = id;
        else if (action === 'Hold') this.HoldingBatchID = id;
        else if (action === 'ApproveOnHold') this.DecidingBatchID = id;
        else this.CancellingBatchID = id;
    }

    /** Put on hold; warns if related orders have pending revenue recognition entries (#567 decision #2). */
    private async hold(batch: BatchItem, reason: string): Promise<false> {
        const res = await this.dispatchClient.HoldBatch(batch.ID, reason);
        this.ActionMessageIsError = !res.Success;
        if (res.Success) {
            const warning = res.PendingRecognitionWarning ? ` ${res.PendingRecognitionWarning}` : '';
            this.ActionMessage = `Placed batch ${batch.JournalEntryBatchNumber} on hold.${warning}`;
        } else {
            this.ActionMessage = res.ErrorMessage ?? `Batch ${batch.JournalEntryBatchNumber} was not placed on hold. Try again.`;
        }
        return false;
    }

    /** Unarchive; returns an Archived batch back to Pending (#567 decision #5). */
    private async unarchive(batch: BatchItem, reason: string): Promise<false> {
        const res = await this.dispatchClient.UnarchiveBatch(batch.ID, reason);
        this.ActionMessageIsError = !res.Success;
        this.ActionMessage = res.Success
            ? `Unarchived batch ${batch.JournalEntryBatchNumber}. It is now Pending.`
            : (res.ErrorMessage ?? `Batch ${batch.JournalEntryBatchNumber} was not unarchived. Try again.`);
        return false;
    }

    /** Archive; never needs the ERP check. */
    private async archive(batch: BatchItem, reason: string): Promise<false> {
        const res = await this.dispatchClient.ArchiveBatch(batch.ID, reason);
        this.ActionMessageIsError = !res.Success;
        this.ActionMessage = res.Success
            ? `Archived batch ${batch.JournalEntryBatchNumber}. Nothing was sent to the ERP; its entries stay locked to it.`
            : (res.ErrorMessage ?? `Batch ${batch.JournalEntryBatchNumber} was not archived. Try again.`);
        return false;
    }

    /** Cancel; true when the server asks for the ERP check and the dialog must stay open. */
    private async cancel(batch: BatchItem, dialog: BatchActionDialogState<BatchItem>): Promise<boolean> {
        const res = await this.dispatchClient.CancelBatch(batch.ID, dialog.TrimmedReason, dialog.ConfirmsNotPostedInERP);
        if (res.Success && res.ConfirmationRequired) {
            dialog.AskForERPCheck(res.ConfirmationRequired, res.ConfirmationKind ?? null);
            return true;
        }
        this.ActionMessageIsError = !res.Success;
        this.ActionMessage = res.Success
            ? `Cancelled batch ${batch.JournalEntryBatchNumber}. Its entries are available for a new batch.`
            : (res.ErrorMessage ?? `Batch ${batch.JournalEntryBatchNumber} was not cancelled. Try again.`);
        return false;
    }

    private get dispatchClient(): JournalEntryBatchDispatchClient {
        return new JournalEntryBatchDispatchClient(Metadata.Provider as GraphQLDataProvider);
    }

    ngOnInit(): void {
        this.Range = DefaultBatchRange(this.businessToday());
        void this.LoadBatches();
    }

    /** Today's business day, or blank when the business zone cannot be read: the list then has no default range. */
    private businessToday(): string {
        try {
            return BusinessTimeZoneEngine.Instance.Today();
        } catch {
            return '';
        }
    }

    /**
     * Reads the list for the posting-date range, with the companies and entry types the screen
     * offers. A failed read keeps the batches already listed and says so above them.
     */
    public async LoadBatches(): Promise<void> {
        const token = ++this.loadToken;
        this.IsLoading = true;
        this.cdr.markForCheck();
        try {
            const provider = Metadata.Provider;
            const [read, profiles] = await Promise.all([this.readBatches(provider), this.readCompanyProfiles(provider)]);
            if (token !== this.loadToken) return;
            this.applyCompanyProfiles(profiles);
            this.loadTypeOptions();
            this.LoadError = read.Error;
            if (!read.Error) {
                this.Batches = read.Rows;
                this.PendingJECount = read.PendingEntries;
            }
            this.applyFilters();
        } catch (e) {
            if (token === this.loadToken) this.LoadError = e instanceof Error ? e.message : String(e);
        } finally {
            if (token === this.loadToken) {
                this.IsLoading = false;
                this.cdr.markForCheck();
            }
        }
    }

    /**
     * Every batch the range asks for, with the count of pending entries, in one batched call. A
     * range holding more batches than one call returns is continued by offset in a second call,
     * so the list is never cut short.
     */
    private async readBatches(provider: IMetadataProvider): Promise<{ Rows: BatchItem[]; PendingEntries: number; Error: string | null }> {
        const user = provider?.CurrentUser;
        const rv = RunView.FromMetadataProvider(provider);
        const batchRead: RunViewParams = {
            EntityName: BATCH_ENTITY,
            ExtraFilter: BatchListFilter(this.Range),
            Fields: BATCH_FIELDS,
            OrderBy: 'PostingDate DESC, JournalEntryBatchNumber DESC, ID DESC',
            ResultType: 'simple',
            MaxRows: BATCH_FORM_READ_LIMIT,
        };
        const pendingRead: RunViewParams = { EntityName: JE_ENTITY, ExtraFilter: "Status = 'Pending'", Fields: ['ID'], ResultType: 'simple', MaxRows: 1 };
        const [first, pending] = await rv.RunViews<BatchItem>([batchRead, pendingRead], user);
        if (!first) return { Rows: [], PendingEntries: 0, Error: 'The batch list did not answer. Try again.' };
        const pages = first.Success ? RemainingPages([first]) : [];
        const rest = pages.length > 0 ? await rv.RunViews<BatchItem>(pages.map((page) => ({ ...batchRead, StartRow: page.StartRow })), user) : [];
        return { ...CollectPages([first], rest, 'batches'), PendingEntries: pending?.Success ? (pending.TotalRowCount ?? 0) : 0 };
    }

    /** The company profiles from the accounting engine's cache, by name; none when they cannot be read. */
    private async readCompanyProfiles(provider: IMetadataProvider): Promise<CompanyProfileRow[]> {
        try {
            await AccountingEngineBase.Instance.Config(false, provider?.CurrentUser, provider);
            return [...AccountingEngineBase.Instance.CompanyProfiles]
                .sort((a, b) => (a.Name ?? '').localeCompare(b.Name ?? ''))
                .map((p): CompanyProfileRow => ({ ID: p.ID, Name: p.Name, ApprovalCFOUserID: p.ApprovalCFOUserID }));
        } catch {
            return [];
        }
    }

    /** The Build dialog's company choices and each company's approver, from one read of the profiles (#366, golive #325). */
    private applyCompanyProfiles(profiles: readonly CompanyProfileRow[]): void {
        const approvers = new Map<string, string>();
        for (const p of profiles) {
            if (p.ApprovalCFOUserID) approvers.set(NormalizeUUID(p.ID), p.ApprovalCFOUserID);
        }
        this.companyApprovers = approvers;
        this.CompanyOptions = profiles.map(p => ({ Label: p.Name?.trim() || p.ID, Value: p.ID }));
    }

    /**
     * The Build dialog's companies: those with a pending entry, one count per company in one batched
     * call. A company chosen earlier that has none left is dropped, and a lone company is chosen.
     * When the entries cannot be counted, every company is offered.
     */
    private async loadBuildCompanies(): Promise<void> {
        // The dialog can open before the list's first read has brought the companies and entry types.
        if (this.CompanyOptions.length === 0) this.applyCompanyProfiles(await this.readCompanyProfiles(Metadata.Provider));
        this.loadTypeOptions();
        const withEntries = await this.companiesWithPendingEntries().catch(() => null);
        this.BuildCompanyOptions = withEntries ?? this.CompanyOptions;
        this.NoBuildCompanies = withEntries !== null && withEntries.length === 0;
        if (!this.BuildCompanyOptions.some((company) => company.Value === this.BuildCompanyID)) this.BuildCompanyID = '';
        if (!this.BuildCompanyID && this.BuildCompanyOptions.length === 1) this.BuildCompanyID = this.BuildCompanyOptions[0].Value;
        this.offerTypes();
    }

    /** The companies on file that have a pending entry, or null when that cannot be counted. */
    private async companiesWithPendingEntries(): Promise<{ Label: string; Value: string }[] | null> {
        const companies = this.CompanyOptions;
        if (companies.length === 0 || !AllUuids(companies.map((company) => company.Value))) return null;
        const provider = Metadata.Provider;
        const reads: RunViewParams[] = companies.map((company) => ({
            EntityName: JE_ENTITY, ExtraFilter: `Status='Pending' AND CompanyID='${company.Value}'`, Fields: ['ID'], ResultType: 'simple', MaxRows: 1,
        }));
        const counts = await RunView.FromMetadataProvider(provider).RunViews(reads, provider?.CurrentUser);
        if (counts.length !== companies.length || counts.some((count) => !count.Success)) return null;
        return companies.filter((_, index) => (counts[index].TotalRowCount ?? 0) > 0);
    }

    /**
     * The Build dialog's entry types, from the engine's cache: every active type but the batch's own
     * summary type. Set once, so a reload of the list keeps what the operator ticked. A user who may
     * not read the types keeps the one choice the dialog starts with, revenue recognition.
     */
    private loadTypeOptions(): void {
        if (this.typeOptionsLoaded) return;
        try {
            const types = AccountingEngineBase.Instance.JournalEntryTypes.filter((type) => type.IsActive && !type.IsJournalEntryBatchSummary);
            if (types.length === 0) return;
            this.TypeOptions = EntryTypeOptions(types);
            this.typeOptionsLoaded = true;
            this.offerTypes();
        } catch {
            // The engine has not loaded the types: the starting choice stands.
        }
    }

    public SetStage(stage: string): void {
        this.SelectedStage = stage;
        this.applyFilters();
    }

    public OnFilterChange(): void {
        this.applyFilters();
    }

    /** A new posting-date range is a new read: the list holds only the range it was asked for. */
    public OnRangeChange(): void {
        void this.LoadBatches();
    }

    public get HasDateRange(): boolean {
        return IsCalendarDay(this.Range.From) || IsCalendarDay(this.Range.To);
    }

    /** Back to the screen's opening state: every status, company and ERP, the last 90 days, the order read. */
    public ResetFilters(): void {
        const opening = DefaultBatchRange(this.businessToday());
        const rangeChanged = opening.From !== this.Range.From || opening.To !== this.Range.To;
        this.SelectedStage = 'All';
        this.SearchTerm = '';
        this.SelectedTarget = '';
        this.SelectedCompanyID = '';
        this.Sort = null;
        this.Range = opening;
        if (rangeChanged) void this.LoadBatches();
        else this.applyFilters();
    }

    /** The batches on screen: those the company, ERP and search leave, then the status tab, in the chosen order. */
    private applyFilters(): void {
        const matching = BatchesMatching(this.Batches, { CompanyID: this.SelectedCompanyID, TargetSystem: this.SelectedTarget, Search: this.SearchTerm });
        const counts = CountByStatus(matching);
        for (const stage of this.Stages) stage.Count = counts.get(stage.Status) ?? 0;
        this.MatchingCount = matching.length;
        const staged = this.SelectedStage === 'All' ? matching : matching.filter((batch) => batch.Status === this.SelectedStage);
        this.FilteredBatches = SortBatches(staged, this.Sort);
        this.cdr.markForCheck();
    }

    public SortBy(key: BatchSortKey): void {
        this.Sort = NextSort(this.Sort, key);
        this.applyFilters();
    }

    public SortState(key: BatchSortKey): 'ascending' | 'descending' | 'none' {
        return AriaSort(this.Sort, key);
    }

    public SortIcon(key: BatchSortKey): string {
        return SortIconClass(AriaSort(this.Sort, key));
    }

    /** The batches listed, in the order on screen, as a CSV file. */
    public ExportBatches(): void {
        DownloadCsvFile('journal-entry-batches.csv', BatchesCsv(this.FilteredBatches));
    }

    /** The company filter's choices: the companies on file, or those of the batches listed when they cannot be read. */
    public get ListCompanyOptions(): { Label: string; Value: string }[] {
        if (this.CompanyOptions.length > 0) return this.CompanyOptions;
        const byId = new Map<string, string>();
        for (const batch of this.Batches) {
            if (batch.CompanyID) byId.set(batch.CompanyID, batch.Company || batch.CompanyID);
        }
        return [...byId].map(([Value, Label]) => ({ Label, Value })).sort((a, b) => a.Label.localeCompare(b.Label));
    }

    public get EmptyTitle(): string {
        if (this.Batches.length > 0) return 'No batches match these filters';
        return this.HasDateRange ? 'No batches in this date range' : 'No batches yet';
    }

    public get EmptyText(): string {
        if (this.Batches.length > 0) return 'Change the date range, company, status or search.';
        const ready = `${countOf(this.PendingJECount, 'pending journal entry is', 'pending journal entries are')} ready to batch.`;
        return this.HasDateRange ? `Change the posting dates to see older batches. ${ready}` : ready;
    }

    /** A calendar day as mm/dd/yyyy: the stored day, never the browser's. */
    public FormatDay(value: Date | string | null | undefined): string {
        return formatJournalDate(value, BATCH_DAY_FORMAT);
    }

    /** An ERP's display name for a column or a choice: "Business Central". */
    public TargetName(targetSystem: string | null | undefined): string {
        return TargetSystemName(targetSystem);
    }

    /** A batch's ERP inside a sentence: its name, or "the ERP" for a system with none. */
    public ErpName(batch: Pick<BatchItem, 'TargetSystem'>): string {
        return TargetSystemLabel(batch.TargetSystem);
    }

    public OpenBatchRecord(id: string): void {
        if (!this.navService) return;
        this.navService.OpenEntityRecord(BATCH_ENTITY, CompositeKey.FromID(id));
    }

    // ─── include / exclude (golive #193) ──────────────────────────────────────────────────────
    //
    // The build's own contract already carries the operator's selection end to end
    // (`PreviewJournalEntryBatchOptionsInput.IncludedJournalEntryIDs` and
    // `BuildJournalEntryBatchOptionsInput { Source: 'Explicit', JournalEntryIDs }`, served by
    // `buildJournalEntryBatchFromExplicitIds`). This page previously ignored it and swept every
    // candidate, so an operator with entries that must NOT post yet had no way to build at all.

    public IsExcluded(id: string): boolean {
        return !IsEntryIncluded(this.Selection, id);
    }

    /** Ticking re-previews: the netted totals and the out-of-order warning are both functions of
     *  the selection, and both are computed server-side by the code the build itself runs. */
    public async ToggleEntry(id: string): Promise<void> {
        if (this.IsBuildingBatch) return;
        this.Selection = ToggleEntrySelection(this.Selection, id, this.PreviewEntries.map(e => e.ID));
        await this.LoadBuildPreview();
    }

    public async SetAllEntriesIncluded(included: boolean): Promise<void> {
        if (this.IsBuildingBatch) return;
        this.Selection = included ? ALL_ENTRIES : NO_ENTRIES;
        await this.LoadBuildPreview();
    }

    /** The candidates on screen that are ticked: the set the preview totals and the build sends. */
    public get IncludedEntryIDs(): string[] {
        return IncludedCandidateIds(this.Selection, this.PreviewEntries.map(e => e.ID));
    }

    public get IncludedCount(): number {
        return this.IncludedEntryIDs.length;
    }

    public get ExcludedCount(): number {
        return this.PreviewCandidateCount - this.IncludedCount;
    }

    public get AllEntriesIncluded(): boolean {
        return this.PreviewCandidateCount > 0 && this.ExcludedCount === 0;
    }

    /** Cent-level tolerance — amounts are decimal(18,2), matching the server's FOOT_TOLERANCE. */
    public get IsBalanced(): boolean {
        return Math.abs(this.PreviewTotalDebits - this.PreviewTotalCredits) < 0.005;
    }

    /** True when netting inside the batch removes some of the ticked entries' volume. */
    public get NetsBelowGross(): boolean {
        return this.PreviewGrossDebits - this.PreviewTotalDebits > 0.005;
    }

    /** Today's business day. */
    public get Today(): string {
        return BusinessTimeZoneEngine.Instance.Today();
    }

    /** The posting date whose prior/future-month warning was confirmed; any other date asks again. */
    private confirmedPostingDate: string | null = null;

    /** "Are you sure?" text when the posting date is in a prior or future month (golive #315), or null. */
    public get PostingDateWarning(): string | null {
        return PostingDateMonthWarning(this.BuildPostingDate, this.Today);
    }

    /** The posting date's month, e.g. `September 2026`, for the confirmation label. */
    public get PostingMonth(): string {
        return IsCalendarDay(this.BuildPostingDate) ? PostingMonthLabel(this.BuildPostingDate) : '';
    }

    public get PostingDateConfirmed(): boolean {
        return !!this.BuildPostingDate && this.BuildPostingDate === this.confirmedPostingDate;
    }

    public ConfirmPostingDate(confirmed: boolean): void {
        this.confirmedPostingDate = confirmed ? this.BuildPostingDate : null;
        this.cdr.markForCheck();
    }

    public OnPostingDateConfirmChange(event: Event): void {
        this.ConfirmPostingDate((event.target as HTMLInputElement).checked);
    }

    /** Why the posting date falls in a month finance has closed for the selected company (golive #316, #366), or null. */
    public get ClosedBooksProblem(): string | null {
        const included = new Set(this.IncludedEntryIDs);
        const companies = this.BuildCompanyID
            ? [this.BuildCompanyID]
            : this.PreviewEntries.filter(e => included.has(e.ID)).map(e => e.CompanyID);
        return ClosedBooksProblem(this.BuildPostingDate, companies);
    }

    /** Non-null = why Build is disabled. Saying it beats a dead button with no explanation. */
    public get BuildBlockedReason(): string | null {
        // The preview re-queries on every change and its pool ends at the posting date, so no ticked
        // entry can postdate it; the server refuses that case regardless.
        if (!this.MayOperateBatches) return 'Building a batch requires the Finance role.';
        if (!this.BuildCompanyID.trim()) return this.NoBuildCompanies ? 'No company has pending entries.' : 'Choose a company.';
        if (!IsCalendarDay(this.BuildPostingDate)) return 'Choose a posting date.';
        if (this.ClosedBooksProblem) return this.ClosedBooksProblem;
        if (this.PostingDateWarning && !this.PostingDateConfirmed) return `Confirm posting this batch in ${this.PostingMonth}.`;
        if (this.EffectiveRangeProblem) return this.EffectiveRangeProblem;
        if (this.PreviewCandidateCount === 0) return 'No pending entries match these filters.';
        if (this.IncludedCount === 0) return 'Select at least one entry.';
        if (!this.IsBalanced) return 'The selected entries do not balance. Select or clear entries until debits equal credits.';
        return null;
    }

    /** Why the effective dates cannot match anything: the range ends before it starts. Otherwise null. */
    public get EffectiveRangeProblem(): string | null {
        const reversed = IsCalendarDay(this.BuildStartDate) && IsCalendarDay(this.BuildCutoffDate) && this.BuildStartDate > this.BuildCutoffDate;
        return reversed ? 'The effective date range ends before it starts.' : null;
    }

    public get CanBuild(): boolean {
        return !this.IsBuildingBatch && !this.IsPreviewLoading && this.BuildBlockedReason === null;
    }

    public async OpenBuildBatchModal(): Promise<void> {
        if (!this.MayOperateBatches) return;
        this.BuildModalVisible = true;
        // A fresh session starts with everything ticked — the sweep remains the one-click default.
        this.Selection = ALL_ENTRIES;
        this.ModalErrorMessage = null;
        this.confirmedPostingDate = null;
        if (!this.BuildCutoffDate) {
            this.BuildCutoffDate = BusinessTimeZoneEngine.Instance.Today();
        }
        if (!this.BuildPostingDate) {
            this.BuildPostingDate = BusinessTimeZoneEngine.Instance.Today();
        }
        this.clearPreview();
        this.cdr.markForCheck();
        await this.loadBuildCompanies();
        await Promise.all([this.LoadBuildPreview(), this.loadPendingTypes(true)]);
    }

    public CloseBuildBatchModal(): void {
        this.BuildModalVisible = false;
        // Drop any preview still in flight — it answers a session that is over.
        this.previewRequestSeq++;
        this.IsPreviewLoading = false;
        this.ModalErrorMessage = null;
    }

    /** A date changed: the pool is previewed again, and so are the types that have entries in it. */
    public async OnBuildPreviewFilterChange(): Promise<void> {
        await Promise.all([this.LoadBuildPreview(), this.loadPendingTypes(false)]);
    }

    /**
     * A new company swaps the whole candidate pool, so a hand-ticked set from the old company would
     * leave nothing included. Start from every entry, as opening the dialog does.
     */
    public async OnBuildCompanyChange(): Promise<void> {
        this.Selection = ALL_ENTRIES;
        // The entries on screen belong to the company just left.
        this.clearPreview();
        await Promise.all([this.LoadBuildPreview(), this.loadPendingTypes(true)]);
    }

    /** Ticks or unticks an entry type and previews the pool again. */
    public async OnTypeToggle(option: EntryTypeOption, included: boolean): Promise<void> {
        option.Included = included;
        this.offerTypes();
        await this.LoadBuildPreview();
    }

    /** Ticks or unticks every type offered. */
    public async SetAllTypes(included: boolean): Promise<void> {
        for (const option of this.OfferedTypes) option.Included = included;
        this.offerTypes();
        await this.LoadBuildPreview();
    }

    /** The offered types a build will leave out, by name. */
    public get LeftOutTypes(): string {
        return LeftOutTypesText(this.OfferedTypes);
    }

    /** A fresh list each time, so the dropdown sees a tick change. */
    private offerTypes(): void {
        // No company, no types to choose between: the dropdown reads "All types" and holds nothing.
        this.OfferedTypes = this.BuildCompanyID ? OfferedTypeOptions(this.TypeOptions, this.pendingTypeCodes) : [];
        this.cdr.markForCheck();
    }

    /**
     * Which types have pending entries this batch could take, for the chosen company and dates: one
     * count per type, all in one batched call. A new company starts from every type until its count
     * lands; a change of dates keeps the types on screen until then. A failure, or types with no
     * record ID, leaves every type offered.
     */
    private async loadPendingTypes(newCompany: boolean): Promise<void> {
        const seq = ++this.pendingTypesSeq;
        if (newCompany) this.pendingTypeCodes = null;
        this.TypesLoading = newCompany;
        this.offerTypes();
        try {
            const counted = await this.countPendingTypes();
            if (seq !== this.pendingTypesSeq) return;
            this.pendingTypeCodes = counted;
        } catch {
            if (seq !== this.pendingTypesSeq) return;
            this.pendingTypeCodes = null;
        }
        this.TypesLoading = false;
        this.offerTypes();
    }

    /** The codes of the types with a pending entry in reach, or null when they cannot be counted. */
    private async countPendingTypes(): Promise<ReadonlySet<string> | null> {
        const types = this.TypeOptions.filter((option) => option.ID);
        if (!this.BuildCompanyID || types.length === 0 || types.length !== this.TypeOptions.length) return null;
        if (!AllUuids([this.BuildCompanyID, ...types.map((option) => option.ID ?? '')])) return null;
        const limits = { StartDate: this.BuildStartDate, Cutoff: this.BuildCutoffDate, PostingDate: this.BuildPostingDate };
        const provider = Metadata.Provider;
        const reads: RunViewParams[] = types.map((option) => ({
            EntityName: JE_ENTITY, ExtraFilter: PendingTypeFilter(this.BuildCompanyID, option.ID ?? '', limits),
            Fields: ['ID'], ResultType: 'simple', MaxRows: 1,
        }));
        const counts = await RunView.FromMetadataProvider(provider).RunViews(reads, provider?.CurrentUser);
        if (counts.length !== types.length || counts.some((count) => !count.Success)) return null;
        return new Set(types.filter((_, index) => (counts[index].TotalRowCount ?? 0) > 0).map((option) => option.Code));
    }

    public async ClearBuildStartDate(): Promise<void> {
        this.BuildStartDate = '';
        await this.OnBuildPreviewFilterChange();
    }

    public async ClearBuildCutoffDate(): Promise<void> {
        this.BuildCutoffDate = '';
        await this.OnBuildPreviewFilterChange();
    }

    /**
     * The entries are listed once a company is chosen: a batch belongs to one company, and listing
     * every company's pending entries first is a long read of rows nobody can build together.
     */
    public async LoadBuildPreview(): Promise<void> {
        const seq = ++this.previewRequestSeq;
        if (!this.BuildCompanyID) {
            this.IsPreviewLoading = false;
            this.clearPreview();
            this.cdr.markForCheck();
            return;
        }
        this.IsPreviewLoading = true;
        this.ModalErrorMessage = null;
        this.cdr.markForCheck();

        try {
            // Send the selection as it is, so the netted totals and the out-of-order count describe
            // what the TICKED entries would produce. It is never derived from the previous response's
            // candidates: after a filter change those are the old pool (golive #284). The server
            // still returns every candidate, so an unticked entry stays visible and re-tickable.
            const previewRes = await this.dispatchClient.PreviewJournalEntryBatch({
                CompanyIDs: [this.BuildCompanyID],
                StartDate: this.BuildStartDate || null,
                Cutoff: this.BuildCutoffDate || null,
                PostingDate: this.BuildPostingDate || null,
                ExcludeEntryTypeCodes: ExcludedTypeCodes(this.TypeOptions),
                IncludedJournalEntryIDs: SelectionRequestIds(this.Selection),
            });
            if (seq !== this.previewRequestSeq) return; // superseded by a newer request

            if (previewRes.Success) {
                this.PreviewEntries = previewRes.Candidates ?? [];
                this.PreviewCandidateCount = this.PreviewEntries.length;
                this.PreviewTotalDebits = previewRes.TotalDebits;
                this.PreviewTotalCredits = previewRes.TotalCredits;
                this.PreviewGrossDebits = previewRes.GrossDebits;
                this.PreviewGrossCredits = previewRes.GrossCredits;
                this.PreviewOutOfOrderSkipCount = previewRes.OutOfOrderSkipCount;
                this.PreviewBeforePostingStartCount = previewRes.BeforePostingStartCount;
                this.PreviewAfterPostingDateCount = previewRes.AfterPostingDateCount;
                this.PreviewAfterPostingDateEntries = previewRes.AfterPostingDateEntries;
                this.setCoveredDateRange(this.PreviewEntries);
            } else {
                this.ModalErrorMessage = previewRes.ErrorMessage ?? 'The pending entries could not be loaded. Try again.';
                this.clearPreview();
            }
        } catch (e) {
            if (seq !== this.previewRequestSeq) return;
            this.ModalErrorMessage = e instanceof Error ? e.message : String(e);
        } finally {
            if (seq === this.previewRequestSeq) {
                this.IsPreviewLoading = false;
                this.cdr.markForCheck();
            }
        }
    }

    /** The effective-date span the ticked entries cover — the modal's fourth fact. */
    private setCoveredDateRange(entries: PreviewEntryWire[]): void {
        const span = calendarDaySpan(entries.filter(e => IsEntryIncluded(this.Selection, e.ID)).map(e => e.EffectiveDate));
        this.PreviewCoveredStartDate = span?.First ?? null;
        this.PreviewCoveredEndDate = span?.Last ?? null;
    }

    /** The selected entries' effective dates, first to last, as stored days. */
    public get CoveredDatesLabel(): string {
        if (!this.PreviewCoveredStartDate || !this.PreviewCoveredEndDate) return '—';
        const from = this.FormatDay(this.PreviewCoveredStartDate);
        const to = this.FormatDay(this.PreviewCoveredEndDate);
        return from === to ? from : `${from} to ${to}`;
    }

    public get BeforePostingStartNotice(): string {
        const one = this.PreviewBeforePostingStartCount === 1;
        return `${countOf(this.PreviewBeforePostingStartCount, 'entry is', 'entries are')} dated before the company's posting start date. `
            + `${one ? 'It stays pending and is' : 'They stay pending and are'} not in this batch.`;
    }

    public get AfterPostingDateNotice(): string {
        const one = this.PreviewAfterPostingDateCount === 1;
        return `${countOf(this.PreviewAfterPostingDateCount, 'entry is', 'entries are')} dated after the posting date. `
            + `${one ? 'It stays' : 'They stay'} pending for a batch posted on or after ${one ? 'its' : 'their'} own date.`;
    }

    private clearPreview(): void {
        this.PreviewEntries = [];
        this.PreviewCandidateCount = 0;
        this.PreviewTotalDebits = 0;
        this.PreviewTotalCredits = 0;
        this.PreviewGrossDebits = 0;
        this.PreviewGrossCredits = 0;
        this.PreviewOutOfOrderSkipCount = 0;
        this.PreviewBeforePostingStartCount = 0;
        this.PreviewAfterPostingDateCount = 0;
        this.PreviewAfterPostingDateEntries = [];
        this.PreviewCoveredStartDate = null;
        this.PreviewCoveredEndDate = null;
    }

    public async ExecuteBuildBatch(): Promise<void> {
        if (!this.CanBuild) return;
        this.IsBuildingBatch = true;
        this.ModalErrorMessage = null;
        this.cdr.markForCheck();

        try {
            // Build EXACTLY the ticked set. Source='Explicit' re-validates server-side that every
            // id is still Pending and loud-rejects a stale selection — the preview is a snapshot.
            // With nothing unticked this is the same set the criteria sweep would have taken.
            // No CompanyID: an Explicit build groups the ids by each entry's own company, and the
            // preview already limited them to the chosen one.
            const buildRes = await this.dispatchClient.BuildJournalEntryBatch({
                TargetSystem: this.BuildTarget,
                StartDate: this.BuildStartDate || null,
                Cutoff: this.BuildCutoffDate || null,
                PostingDate: this.BuildPostingDate || null,
                ExcludeEntryTypeCodes: ExcludedTypeCodes(this.TypeOptions),
                Source: 'Explicit',
                JournalEntryIDs: this.IncludedEntryIDs,
            });

            if (buildRes.Success) {
                if (buildRes.NothingToBatch) {
                    this.ActionMessage = 'There are no pending journal entries to batch.';
                    this.ActionMessageIsError = false;
                } else {
                    const debits = buildRes.TotalDebits.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
                    this.ActionMessage = `Built ${countOf(buildRes.CompanyCount, 'batch', 'batches')} from ${countOf(buildRes.JECount, 'journal entry', 'journal entries')}: ${countOf(buildRes.SummaryLineCount, 'summary line', 'summary lines')}, debits ${debits}.`;
                    this.ActionMessageIsError = false;
                }
                this.BuildModalVisible = false;
                this.SelectedStage = 'All';
                await this.LoadBatches();
            } else {
                this.ModalErrorMessage = buildRes.ErrorMessage ?? 'The journal entry batch was not built. Try again.';
            }
        } catch (e) {
            this.ModalErrorMessage = e instanceof Error ? e.message : String(e);
        } finally {
            this.IsBuildingBatch = false;
            this.cdr.markForCheck();
        }
    }
}
