import { describe, it, expect, vi, afterEach } from 'vitest';
import { RunView, type IMetadataProvider, type RunViewParams } from '@memberjunction/core';
import {
  calendarDaySpan,
  calendarMonthOf,
  formatJournalDate,
  formatJournalMoney,
  JOURNAL_ENTRY_LINE_ENTITY,
  journalLineTotals,
  journalStatusChipClass,
  loadJournalEntryLinesSummary,
  resolveJournalBalanceBadge,
} from '../lib/custom/form-panels/journal-entry-panel.helpers';
import { isBalanced } from '../lib/custom/shared/je-rules';
import { stubbedReadsProvider, viewResult } from './support/business-clock';

/**
 * Run `fn` with the machine's zone pinned. Restoring an UNSET `TZ` must `delete` it: assigning
 * `undefined` back stores the string "undefined", which ICU reads as UTC, so every later test in
 * this worker would quietly run in a zone nobody chose.
 */
const AT = (tz: string, fn: () => void) => {
  const original = process.env.TZ;
  process.env.TZ = tz;
  try {
    fn();
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
};

describe('formatJournalMoney', () => {
  it('formats two decimal places', () => {
    expect(formatJournalMoney(12)).toBe('12.00');
    expect(formatJournalMoney(12.5)).toBe('12.50');
    expect(formatJournalMoney(1000.1)).toBe('1,000.10');
  });

  it('returns empty string for nullish amounts so blank Dr/Cr cells stay blank', () => {
    expect(formatJournalMoney(null)).toBe('');
    expect(formatJournalMoney(undefined)).toBe('');
  });
});

describe('journalLineTotals', () => {
  it('sums debit and credit independently', () => {
    expect(journalLineTotals([
      { DebitAmount: 100, CreditAmount: null },
      { DebitAmount: null, CreditAmount: 40 },
      { DebitAmount: 25.5, CreditAmount: null },
      { DebitAmount: null, CreditAmount: 85.5 },
    ])).toEqual({ Debits: 125.5, Credits: 125.5 });
  });

  it('treats an empty line set as zeros', () => {
    expect(journalLineTotals([])).toEqual({ Debits: 0, Credits: 0 });
  });
});

describe('journalStatusChipClass', () => {
  it('maps each generated Status value to a chip tone', () => {
    expect(journalStatusChipClass('GLPosted')).toContain('mja-je-chip--ok');
    expect(journalStatusChipClass('Batched')).toContain('mja-je-chip--info');
    expect(journalStatusChipClass('Pending')).toContain('mja-je-chip--warn');
  });

  it('falls back without throwing when Status is missing', () => {
    expect(journalStatusChipClass(null)).toBe('mja-je-chip');
  });
});

describe('formatJournalDate', () => {
  it('renders a readable date', () => {
    expect(formatJournalDate(new Date(2026, 7, 19))).toMatch(/2026/);
  });

  it('returns an em dash for empty values', () => {
    expect(formatJournalDate(null)).toBe('—');
    expect(formatJournalDate('')).toBe('—');
  });

  it('renders the stored calendar day west of Greenwich, where local parts would show the day before', () => {
    // EffectiveDate is a DATE column: it travels as UTC midnight of its day. A viewer in New York
    // reading local parts off that same instant would land on the 30th — the exact day-shift this
    // helper exists to remove.
    AT('America/New_York', () => {
      expect(formatJournalDate(new Date('2026-08-31T00:00:00.000Z'))).toBe('Aug 31, 2026');
    });
  });

  it('honors a caller-supplied options object (the batch panels drop the year) while still forcing timeZone: UTC', () => {
    // journal-entry-batch-header.panel.ts's PostingDateLabel and journal-entry-batch-overview.panel.ts's
    // PostingDateLabel/FormatDate all call this helper with { month: 'short', day: 'numeric' } (no
    // year). The point of this test is that a shorter format string does NOT reopen the local-parts
    // bug: `timeZone: 'UTC'` must still win even though the caller's options object never mentions it.
    AT('America/New_York', () => {
      expect(formatJournalDate(new Date('2026-08-31T00:00:00.000Z'), { month: 'short', day: 'numeric' })).toBe('Aug 31');
    });
  });
});

describe('isBalanced with journalLineTotals', () => {
  it('agrees that matching Dr/Cr is balanced', () => {
    const totals = journalLineTotals([
      { DebitAmount: 10.001, CreditAmount: null },
      { DebitAmount: null, CreditAmount: 10 },
    ]);
    expect(isBalanced(totals.Debits, totals.Credits)).toBe(true);
  });

  it('detects unbalance when debits and credits differ', () => {
    const totals = journalLineTotals([
      { DebitAmount: 100, CreditAmount: null },
      { DebitAmount: null, CreditAmount: 80 },
    ]);
    expect(isBalanced(totals.Debits, totals.Credits)).toBe(false);
  });
});


describe('calendarMonthOf — DATE-column month buckets (golive #168)', () => {
  it('files the 1st of a month under that month for a viewer west of UTC', () => {
    // The overview's monthly JE volume bars bucketed `new Date(EffectiveDate)` by local
    // getFullYear/getMonth: in Chicago, UTC midnight on 1 September is 31 August, 7 PM.
    AT('America/Chicago', () => {
      expect(calendarMonthOf(new Date('2026-09-01T00:00:00.000Z'))).toBe('2026-09');
      expect(calendarMonthOf('2026-09-01T00:00:00.000Z')).toBe('2026-09');
      expect(calendarMonthOf('2026-09-01')).toBe('2026-09');
    });
  });

  it('answers null for a missing or unreadable value', () => {
    expect(calendarMonthOf(null)).toBeNull();
    expect(calendarMonthOf('')).toBeNull();
    expect(calendarMonthOf('not a date')).toBeNull();
  });
});

describe('calendarDaySpan — the batch preview covered range (golive #168)', () => {
  it('reports the first and last calendar day, unshifted, for a viewer west of UTC', () => {
    AT('America/Los_Angeles', () => {
      const span = calendarDaySpan(['2026-09-01T00:00:00.000Z', '2026-08-01T00:00:00.000Z', null, '2026-08-15T00:00:00.000Z']);
      expect(span).toEqual({ First: '2026-08-01', Last: '2026-09-01' });
      expect(formatJournalDate(span?.First)).toBe('Aug 1, 2026');
      expect(formatJournalDate(span?.Last)).toBe('Sep 1, 2026');
    });
  });

  it('is null when no value is a calendar day', () => {
    expect(calendarDaySpan([])).toBeNull();
    expect(calendarDaySpan([null, 'garbage'])).toBeNull();
  });
});

describe('resolveJournalBalanceBadge — tri-state balance computation', () => {
  it('returns neutral Loading when status is loading, even on zero totals', () => {
    expect(resolveJournalBalanceBadge('loading', 0, 0)).toEqual({
      State: 'loading',
      Label: 'Loading',
      Tone: 'neutral',
      Icon: null,
    });
  });

  it('returns error Error badge when status is error, even on zero or equal totals', () => {
    expect(resolveJournalBalanceBadge('error', 0, 0)).toEqual({
      State: 'error',
      Label: 'Error',
      Tone: 'error',
      Icon: 'alert-triangle',
    });
    expect(resolveJournalBalanceBadge('error', 100, 100)).toEqual({
      State: 'error',
      Label: 'Error',
      Tone: 'error',
      Icon: 'alert-triangle',
    });
  });

  it('returns success Balanced badge when ready and debits equal credits within cent tolerance', () => {
    expect(resolveJournalBalanceBadge('ready', 100.001, 100)).toEqual({
      State: 'balanced',
      Label: 'Balanced',
      Tone: 'success',
      Icon: 'check',
    });
  });

  it('returns error Unbalanced badge when ready and debits differ from credits', () => {
    expect(resolveJournalBalanceBadge('ready', 150, 100)).toEqual({
      State: 'unbalanced',
      Label: 'Unbalanced',
      Tone: 'error',
      Icon: 'alert-triangle',
    });
  });
});

describe('loadJournalEntryLinesSummary — RunView ResultType simple & finally ready flag', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads line amounts with ResultType simple and sets Ready true on success', async () => {
    const provider: IMetadataProvider = stubbedReadsProvider();
    const runViewSpy = vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue(
      viewResult([
        { DebitAmount: 250, CreditAmount: null },
        { DebitAmount: null, CreditAmount: 250 },
      ]),
    );

    const outcome = await loadJournalEntryLinesSummary('je-123', true, provider);

    expect(runViewSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        EntityName: JOURNAL_ENTRY_LINE_ENTITY,
        ExtraFilter: "JournalEntryID = 'je-123'",
        Fields: ['DebitAmount', 'CreditAmount'],
        ResultType: 'simple',
      }),
      provider.CurrentUser,
    );
    expect(outcome).toEqual({
      Lines: [
        { DebitAmount: 250, CreditAmount: null },
        { DebitAmount: null, CreditAmount: 250 },
      ],
      Status: 'ready',
      Ready: true,
      ErrorMessage: null,
    });
  });

  it('sets Ready true in finally and maps RunView Success:false to error status', async () => {
    const provider: IMetadataProvider = stubbedReadsProvider();
    vi.spyOn(RunView.prototype, 'RunView').mockResolvedValue({
      Success: false,
      Results: [],
      RowCount: 0,
      TotalRowCount: 0,
      ExecutionTime: 0,
      ErrorMessage: 'Line query failed',
    });

    const outcome = await loadJournalEntryLinesSummary('je-456', true, provider);

    expect(outcome).toEqual({
      Lines: [],
      Status: 'error',
      Ready: true,
      ErrorMessage: 'Line query failed',
    });
  });

  it('sets Ready true in finally and maps thrown RunView errors to error status', async () => {
    const provider: IMetadataProvider = stubbedReadsProvider();
    vi.spyOn(RunView.prototype, 'RunView').mockRejectedValue(new Error('Network unavailable'));

    const outcome = await loadJournalEntryLinesSummary('je-789', true, provider);

    expect(outcome).toEqual({
      Lines: [],
      Status: 'error',
      Ready: true,
      ErrorMessage: 'Network unavailable',
    });
  });

  it('returns fallback lines with Ready true without calling RunView for unsaved records', async () => {
    const provider: IMetadataProvider = stubbedReadsProvider();
    const runViewSpy = vi.spyOn(RunView.prototype, 'RunView');

    const outcome = await loadJournalEntryLinesSummary(null, false, provider, [
      { DebitAmount: 50, CreditAmount: null },
      { DebitAmount: null, CreditAmount: 50 },
    ]);

    expect(runViewSpy).not.toHaveBeenCalled();
    expect(outcome).toEqual({
      Lines: [
        { DebitAmount: 50, CreditAmount: null },
        { DebitAmount: null, CreditAmount: 50 },
      ],
      Status: 'ready',
      Ready: true,
      ErrorMessage: null,
    });
  });
});
