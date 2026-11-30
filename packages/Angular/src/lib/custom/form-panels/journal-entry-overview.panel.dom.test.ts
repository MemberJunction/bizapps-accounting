import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IMetadataProvider, Metadata, UserInfo } from '@memberjunction/core';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormPanel } from '@memberjunction/ng-base-forms';
import { NavigationService } from '@memberjunction/ng-shared';
import type { mjBizAppsAccountingJournalEntryEntity } from '@mj-biz-apps/accounting-entities';
import { CustomFormsModule } from '../custom-forms.module';
import { JournalEntryOverviewPanel } from './journal-entry-overview.panel';
import { BatchOperatorCatalog } from '../../../__tests__/support/batch-operator';
import { entityObject, installStubProvider, stubEntityInfo } from '../../../__tests__/support/entity-stubs';

/**
 * The journal entry form's Posting card offers "Build a batch…" on an unbatched entry only to holders
 * of the batch-operator grant (#448), the Finance role's Authorization the server's Build requires.
 * The card's own layout is not under test, so the template is replaced; its gate is read from source.
 */
const USER_ID = '00000000-0000-0000-0000-0000000000a1';

describe('JournalEntryOverviewPanel — "Build a batch…" needs the batch-operator grant (#448)', () => {
  let opened: string[];

  beforeEach(async () => {
    opened = [];
    const nav = { OpenNavItemByName: async (name: string) => { opened.push(name); } };
    await TestBed.configureTestingModule({
      declarations: [JournalEntryOverviewPanel],
      providers: [{ provide: NavigationService, useValue: nav }],
    })
      .overrideComponent(JournalEntryOverviewPanel, { set: { template: '' } })
      .compileComponents();
  });

  function signIn(holdsGrant: boolean): void {
    const user = new UserInfo();
    user.ID = USER_ID;
    const provider: Pick<IMetadataProvider, 'CurrentUser' | 'Authorizations'> = {
      CurrentUser: user,
      Authorizations: BatchOperatorCatalog(holdsGrant ? [USER_ID] : []),
    };
    vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue(provider as IMetadataProvider);
  }

  it('lets a holder go to the batch builder', async () => {
    signIn(true);
    const panel = TestBed.createComponent(JournalEntryOverviewPanel).componentInstance;
    expect(panel.MayBuild).toBe(true);
    await panel.OpenBatchBuilder();
    expect(opened).toEqual(['Batches']);
  });

  it('offers anyone else nothing to build', async () => {
    signIn(false);
    const panel = TestBed.createComponent(JournalEntryOverviewPanel).componentInstance;
    expect(panel.MayBuild).toBe(false);
    await panel.OpenBatchBuilder();
    expect(opened).toEqual([]);
  });

  it('renders the link only inside the MayBuild gate, and the "Not yet batched." hint either way', () => {
    const html = readFileSync(join(__dirname, 'journal-entry-overview.panel.html'), 'utf8');
    expect(html).toMatch(/@if \(MayBuild\) \{\s*<button[^>]*\(click\)="OpenBatchBuilder\(\)"/);
    expect(html).toMatch(/\}\s*<span class="mja-je-ov-fact__hint">Not yet batched\.<\/span>/);
  });
});

describe('JournalEntryOverviewPanel — UI Primitives & ClassFactory (DOM)', () => {
  const JE_ENTITY = 'MJ_BizApps_Accounting: Journal Entries';

  beforeEach(async () => {
    installStubProvider([
      stubEntityInfo(JE_ENTITY, [
        'ID',
        'EntryNumber',
        'Status',
        'EntryType',
        'JournalEntryBatchID',
        'JournalEntryBatch',
        'GLPostedAt',
        'GLReferenceID',
        'LinkedEntity',
        'LinkedRecordID',
        'ReversesJournalEntryID',
        'ReversesJournalEntry',
        'ReversedByJournalEntryID',
        'ReversedByJournalEntry',
      ]),
    ]);

    await TestBed.configureTestingModule({
      imports: [CustomFormsModule],
    }).compileComponents();
  });

  it('keeps BaseFormPanel ClassFactory registration for Journal Entries overview', () => {
    const reg = MJGlobal.Instance.ClassFactory.GetRegistration(
      BaseFormPanel,
      'form-panel:JournalEntries:overview',
    );
    expect(reg).toBeDefined();
    expect(reg?.SubClass).toBe(JournalEntryOverviewPanel);
    expect(reg?.Metadata).toMatchObject({
      entity: JE_ENTITY,
      slot: 'before-fields',
      sortKey: 90,
      contributionKey: 'overview',
      inclusion: 'Primary',
      replacesSectionKey: 'lifecycleAndPosting',
    });
  });

  it('renders bare frameless mj-surface, 4 mj-cards, and mj-row summary facts in baseline order', async () => {
    const entry = await entityObject<mjBizAppsAccountingJournalEntryEntity>(JE_ENTITY);
    entry.LoadFromData({
      ID: '00000000-0000-0000-0000-000000000601',
      EntryNumber: 'JE-2026-0601',
      Status: 'Batched',
      EntryType: 'Automated',
      JournalEntryBatchID: '00000000-0000-0000-0000-000000000701',
      JournalEntryBatch: 'BAT-2026-09',
      GLReferenceID: 'ERP-GL-901',
      LinkedEntity: 'Invoices',
      LinkedRecordID: '00000000-0000-0000-0000-000000000801',
    });

    const fixture = TestBed.createComponent(JournalEntryOverviewPanel);
    fixture.componentInstance.Record = entry;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const surface = el.querySelector('mj-surface');
    expect(surface).not.toBeNull();
    expect(surface?.classList.contains('mj-surface-bare')).toBe(true);
    expect(surface?.classList.contains('mj-surface-frameless')).toBe(true);

    expect(el.querySelectorAll('mj-card').length).toBe(4);
    const cardHeadings = Array.from(el.querySelectorAll('.mja-je-ov-card__h h3')).map((h) =>
      h.textContent?.trim(),
    );
    expect(cardHeadings).toEqual(['Lifecycle', 'Posting', 'Source', 'Reversal']);

    expect(el.querySelectorAll('mj-row').length).toBe(5);
    const rowLabels = Array.from(el.querySelectorAll('mj-row .mja-je-ov-fact__l')).map((l) =>
      l.textContent?.trim(),
    );
    expect(rowLabels).toEqual(['Batch', 'GL posted', 'GL reference', 'Entity', 'Record']);
  });
});
