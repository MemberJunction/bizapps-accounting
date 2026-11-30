import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { UserInfoEngine } from '@memberjunction/core-entities';
import {
  MJBadgeComponent,
  MJMetricComponent,
  MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import type { mjBizAppsAccountingJournalEntryBatchEntity } from '@mj-biz-apps/accounting-entities';
import { JournalEntryBatchHeaderPanel } from './journal-entry-batch-header.panel';

describe('JournalEntryBatchHeaderPanel (DOM)', () => {
  beforeEach(async () => {
    vi.spyOn(UserInfoEngine.Instance, 'GetSetting').mockReturnValue(undefined);
    vi.spyOn(UserInfoEngine.Instance, 'SetSettingDebounced').mockImplementation(() => undefined);

    await TestBed.configureTestingModule({
      declarations: [JournalEntryBatchHeaderPanel],
      imports: [CommonModule, MJSurfaceComponent, MJBadgeComponent, MJMetricComponent],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
  });

  it('renders bare frameless mj-surface root and maps Draft, Posted, Reversed, Failed, and unknown status to mj-badge variants', () => {
    const cases: Array<{ status: string; expectedClass: string; expectedToneVar: string }> = [
      { status: 'Draft', expectedClass: 'mj-badge-subtle', expectedToneVar: '' },
      { status: 'Posted', expectedClass: 'mj-badge-subtle', expectedToneVar: '--mj-tone-success-text' },
      { status: 'Reversed', expectedClass: 'mj-badge-outline', expectedToneVar: '--mj-tone-warning-text' },
      { status: 'Failed', expectedClass: 'mj-badge-subtle', expectedToneVar: '--mj-tone-error-text' },
      { status: 'UnexpectedStatus', expectedClass: 'mj-badge-subtle', expectedToneVar: '' },
    ];

    for (const c of cases) {
      const fixture = TestBed.createComponent(JournalEntryBatchHeaderPanel);
      const recordData: Pick<
        mjBizAppsAccountingJournalEntryBatchEntity,
        'ID' | 'JournalEntryBatchNumber' | 'TargetSystem' | 'Status' | 'TotalEntries' | 'TotalDebits' | 'PostingDate'
      > = {
        ID: `batch-${c.status}`,
        JournalEntryBatchNumber: `JEB-${c.status}`,
        TargetSystem: 'Other',
        Status: c.status as mjBizAppsAccountingJournalEntryBatchEntity['Status'],
        TotalEntries: 4,
        TotalDebits: 12500.5,
        PostingDate: new Date('2026-11-15T00:00:00.000Z'),
      };
      fixture.componentInstance.Record = recordData as never;

      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;

      const rootSurface = el.querySelector('mj-surface');
      expect(rootSurface).not.toBeNull();
      expect(rootSurface?.classList.contains('mj-surface-bare')).toBe(true);
      expect(rootSurface?.classList.contains('mj-surface-frameless')).toBe(true);
      expect(el.querySelector('mj-card')).toBeNull();

      const badges = Array.from(el.querySelectorAll('mj-badge'));
      expect(badges).toHaveLength(2);
      const statusBadge = badges[0] as HTMLElement;
      expect(statusBadge.textContent?.trim()).toBe(c.status);
      expect(statusBadge.classList.contains(c.expectedClass)).toBe(true);
      if (c.expectedToneVar) {
        expect(statusBadge.getAttribute('style')).toContain(c.expectedToneVar);
      }

      const metricLabels = Array.from(el.querySelectorAll('mj-metric .mj-metric-label')).map((n) =>
        n.textContent?.trim(),
      );
      expect(metricLabels).toEqual([
        'Total Volume',
        'Member Entries',
        'Target ERP',
        'Transmission Status',
      ]);
    }
  });

  it('handles null Record and zero totals safely', () => {
    const fixture = TestBed.createComponent(JournalEntryBatchHeaderPanel);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.mj-batch-code')?.textContent?.trim()).toBe('BAT-PENDING');
    const metricValues = Array.from(el.querySelectorAll('mj-metric .mj-metric-value')).map((n) =>
      n.textContent?.trim(),
    );
    expect(metricValues).toEqual(['$0.00', '0 JEs', 'ERP', 'Pending']);
  });
});
