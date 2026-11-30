import { Metadata, RunView, type IMetadataProvider } from '@memberjunction/core';
import { ToCalendarDay, FromCalendarDay, type CalendarDay } from '@mj-biz-apps/common-entities';
import type { mjBizAppsAccountingJournalEntryEntity } from '@mj-biz-apps/accounting-entities';
import { sqlLiteral } from '../../transfer-pending/list-scaffold/sql-filter';
import { isBalanced, type JEStatus } from '../shared/je-rules';

const DATE_DISPLAY_OPTIONS: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' };

const JE_ENTITY = 'MJ_BizApps_Accounting: Journal Entries';
const JEL_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Lines';
const GL_ENTITY = 'MJ_BizApps_Accounting: GL Accounts';
const BATCH_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Batches';

export const JOURNAL_ENTRY_ENTITY = JE_ENTITY;
export const JOURNAL_ENTRY_LINE_ENTITY = JEL_ENTITY;
export const GL_ACCOUNT_ENTITY = GL_ENTITY;
export const JOURNAL_ENTRY_BATCH_ENTITY = BATCH_ENTITY;

const HEADER_COLLAPSED_KEY = 'mj.identityHeader.collapsed.journalEntry';

export const JOURNAL_ENTRY_HEADER_SETTING_KEY = HEADER_COLLAPSED_KEY;

export interface JournalLineTotals {
    Debits: number;
    Credits: number;
}

export interface JournalLineAmount {
    DebitAmount: number | null;
    CreditAmount: number | null;
}

/** Functional-currency amount for the hero / totals strip. Empty string when the cell is blank. */
export function formatJournalMoney(amount: number | null | undefined): string {
    if (amount == null) {
        return '';
    }
    return amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function journalLineTotals(lines: readonly JournalLineAmount[]): JournalLineTotals {
    let debits = 0;
    let credits = 0;
    for (const line of lines) {
        debits += line.DebitAmount ?? 0;
        credits += line.CreditAmount ?? 0;
    }
    return { Debits: debits, Credits: credits };
}

export function journalStatusChipClass(status: JEStatus | null | undefined): string {
    switch (status) {
        case 'GLPosted':
            return 'mja-je-chip mja-je-chip--ok';
        case 'Batched':
            return 'mja-je-chip mja-je-chip--info';
        case 'Pending':
            return 'mja-je-chip mja-je-chip--warn';
        default:
            return 'mja-je-chip';
    }
}

/**
 * A `DATE` column's calendar day, formatted for display (`EffectiveDate`/`PostingDate`, never a
 * timestamp).
 *
 * Reads the value's UTC parts via `ToCalendarDay` rather than local parts, then re-anchors to UTC
 * midnight of that day before formatting. `timeZone: 'UTC'` is load-bearing: without it the
 * formatter would re-interpret `FromCalendarDay`'s UTC midnight in the viewer's zone, sliding the
 * day back by one anywhere west of Greenwich — the same bug this fixes, reintroduced one call later.
 * See `formatJournalTimestamp` for a true `DATETIMEOFFSET` field, which this must NOT be used for.
 *
 * `options` lets a caller pick a shorter/longer rendering (e.g. the batch hero cards drop the
 * year) without forking the UTC-anchoring logic — `timeZone` is always forced to `'UTC'` regardless
 * of what a caller passes, so a copy/pasted options object can never reintroduce the local-parts bug.
 */
export function formatJournalDate(
    value: Date | string | null | undefined,
    options: Intl.DateTimeFormatOptions = DATE_DISPLAY_OPTIONS,
): string {
    const day = ToCalendarDay(value);
    if (day === null) {
        return '—';
    }
    return FromCalendarDay(day).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
}

/**
 * The `YYYY-MM` month a `DATE`-column value belongs to, read by UTC parts. The driver delivers a
 * DATE as UTC midnight, so local getters put the 1st of a month into the PRIOR month for every
 * viewer west of UTC.
 */
export function calendarMonthOf(value: Date | string | null | undefined): string | null {
    return ToCalendarDay(value)?.slice(0, 7) ?? null;
}

/** The first and last calendar day among `DATE`-column values; null when none is a valid day. */
export function calendarDaySpan(values: ReadonlyArray<Date | string | null | undefined>): { First: CalendarDay; Last: CalendarDay } | null {
    const days = values.map((v) => ToCalendarDay(v)).filter((d): d is CalendarDay => d !== null).sort();
    return days.length ? { First: days[0], Last: days[days.length - 1] } : null;
}

/**
 * A true timestamp (`DATETIMEOFFSET`), formatted in the VIEWER'S local time.
 *
 * Unlike a calendar day, a timestamp has no single "day" independent of a zone — the business zone
 * governs "today" and cutoffs only, never display (spec §3), so this stays on local parts. Used for
 * `GLPostedAt`; do not repoint a `DATE`-column field (like `EffectiveDate`) at this — use
 * `formatJournalDate` instead.
 */
export function formatJournalTimestamp(value: Date | string | null | undefined): string {
    if (value == null || value === '') {
        return '—';
    }
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) {
        return '—';
    }
    return date.toLocaleDateString('en-US', DATE_DISPLAY_OPTIONS);
}

/**
 * Load the entry's `Lines` collection and each line's `Dimensions`.
 * Uses the related-record graph — no parallel RunView.
 */
export async function ensureJournalEntryLines(
    record: mjBizAppsAccountingJournalEntryEntity,
    force = false,
): Promise<void> {
    if (!record.IsSaved) {
        return;
    }
    if (force) {
        await record.Lines.Load(true);
    } else {
        await record.LoadRelatedRecords('Lines');
    }
    await Promise.all(record.Lines.Items.map((line) => line.Dimensions.Load(force)));
}

export type JournalLinesLoadStatus = 'loading' | 'ready' | 'error';

export type JournalBalanceBadgeState = 'loading' | 'balanced' | 'unbalanced' | 'error';

export interface JournalBalanceBadgeDescriptor {
    State: JournalBalanceBadgeState;
    Label: string;
    Tone: 'neutral' | 'success' | 'error';
    Icon: 'check' | 'alert-triangle' | null;
}

export interface JournalLinesLoadOutcome {
    Lines: JournalLineAmount[];
    Status: JournalLinesLoadStatus;
    Ready: boolean;
    ErrorMessage: string | null;
}

/**
 * Resolves the tri-state balance badge descriptor from the current line-load status and totals.
 * Never reports Balanced on zero lines while lines are still loading or failed to load.
 */
export function resolveJournalBalanceBadge(
    loadStatus: JournalLinesLoadStatus,
    debits: number,
    credits: number,
): JournalBalanceBadgeDescriptor {
    if (loadStatus === 'loading') {
        return { State: 'loading', Label: 'Loading', Tone: 'neutral', Icon: null };
    }
    if (loadStatus === 'error') {
        return { State: 'error', Label: 'Error', Tone: 'error', Icon: 'alert-triangle' };
    }
    if (isBalanced(debits, credits)) {
        return { State: 'balanced', Label: 'Balanced', Tone: 'success', Icon: 'check' };
    }
    return { State: 'unbalanced', Label: 'Unbalanced', Tone: 'error', Icon: 'alert-triangle' };
}

/**
 * Loads journal entry line amounts via RunView (`ResultType: 'simple'`), always setting
 * `Ready = true` in a `finally` block and mapping `Success: false` or thrown errors to `'error'`.
 */
export async function loadJournalEntryLinesSummary(
    journalEntryId: string | null | undefined,
    isSaved: boolean,
    provider: IMetadataProvider | null | undefined = Metadata.Provider,
    fallbackLines: readonly JournalLineAmount[] = [],
): Promise<JournalLinesLoadOutcome> {
    if (!isSaved || !journalEntryId) {
        return {
            Lines: fallbackLines.map((line) => ({
                DebitAmount: line.DebitAmount ?? null,
                CreditAmount: line.CreditAmount ?? null,
            })),
            Status: 'ready',
            Ready: true,
            ErrorMessage: null,
        };
    }

    let ready = false;
    let status: JournalLinesLoadStatus = 'loading';
    let lines: JournalLineAmount[] = [];
    let errorMessage: string | null = null;

    try {
        const activeProvider = provider ?? Metadata.Provider;
        const rv = RunView.FromMetadataProvider(activeProvider);
        const res = await rv.RunView<JournalLineAmount>(
            {
                EntityName: JEL_ENTITY,
                ExtraFilter: `JournalEntryID = '${sqlLiteral(journalEntryId)}'`,
                Fields: ['DebitAmount', 'CreditAmount'],
                ResultType: 'simple',
            },
            activeProvider?.CurrentUser,
        );
        if (!res?.Success) {
            status = 'error';
            errorMessage = res?.ErrorMessage || 'Failed to load journal entry lines.';
        } else {
            lines = (res.Results ?? []).map((row) => ({
                DebitAmount: row.DebitAmount ?? null,
                CreditAmount: row.CreditAmount ?? null,
            }));
            status = 'ready';
        }
    } catch (err) {
        status = 'error';
        errorMessage = err instanceof Error ? err.message : String(err);
    } finally {
        ready = true;
    }

    return { Lines: lines, Status: status, Ready: ready, ErrorMessage: errorMessage };
}
