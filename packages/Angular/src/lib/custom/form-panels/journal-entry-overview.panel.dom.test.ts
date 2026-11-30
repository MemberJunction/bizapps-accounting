import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ChangeDetectorRef, NO_ERRORS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IMetadataProvider, Metadata, UserInfo } from '@memberjunction/core';
import { BaseFormComponent, BaseFormsModule } from '@memberjunction/ng-base-forms';
import { LinkDirectivesModule } from '@memberjunction/ng-link-directives';
import { NavigationService } from '@memberjunction/ng-shared';
import {
  MJBadgeComponent,
  MJCardBodyDirective,
  MJCardComponent,
  MJCardHeaderDirective,
  MJSurfaceComponent,
} from '@memberjunction/ui-primitives-core/angular';
import type {
  mjBizAppsAccountingJournalEntryEntity,
  mjBizAppsAccountingJournalEntryLineEntity,
} from '@mj-biz-apps/accounting-entities';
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
    const provider = { CurrentUser: user, Authorizations: BatchOperatorCatalog(holdsGrant ? [USER_ID] : []) };
    vi.spyOn(Metadata, 'Provider', 'get').mockReturnValue(provider as unknown as IMetadataProvider);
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

const JE_ENTITY = 'MJ_BizApps_Accounting: Journal Entries';
const JEL_ENTITY = 'MJ_BizApps_Accounting: Journal Entry Lines';

describe('JournalEntryOverviewPanel — primitives, balanced/unbalanced badge & multi-currency fixture (DOM)', () => {
  beforeEach(async () => {
    installStubProvider([
      stubEntityInfo(JE_ENTITY, [
        'ID',
        'Status',
        'GLPostedAt',
        'GLReferenceID',
        'JournalEntryBatchID',
        'JournalEntryBatch',
        'LinkedEntity',
        'LinkedRecordID',
        'ReversesJournalEntryID',
        'ReversesJournalEntry',
        'ReversedByJournalEntryID',
        'ReversedByJournalEntry',
      ]),
      stubEntityInfo(JEL_ENTITY, ['ID', 'JournalEntryID', 'DebitAmount', 'CreditAmount']),
    ]);

    await TestBed.configureTestingModule({
      declarations: [JournalEntryOverviewPanel],
      imports: [
        CommonModule,
        BaseFormsModule,
        LinkDirectivesModule,
        MJSurfaceComponent,
        MJCardComponent,
        MJCardHeaderDirective,
        MJCardBodyDirective,
        MJBadgeComponent,
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).compileComponents();
  });

  function stubFormHost(): BaseFormComponent {
    const host: Pick<BaseFormComponent, 'cdr' | 'OnFormNavigate' | 'SetSectionRowCount'> = {
      cdr: { detectChanges: () => undefined } as ChangeDetectorRef,
      OnFormNavigate: () => undefined,
      SetSectionRowCount: () => undefined,
    };
    return host as never;
  }

  it('renders bare frameless mj-surface root, 4 mj-cards, and balanced/unbalanced badges across USD/EUR multi-currency entries', async () => {
    const usdEntry = await entityObject<mjBizAppsAccountingJournalEntryEntity>(JE_ENTITY);
    await usdEntry.LoadFromData({
      ID: 'je-usd-1',
      Status: 'GLPosted',
      GLReferenceID: 'ERP-USD-9001',
    });
    const usdDr = (await usdEntry.Lines.Create()) as mjBizAppsAccountingJournalEntryLineEntity;
    usdDr.DebitAmount = 2500;
    const usdCr = (await usdEntry.Lines.Create()) as mjBizAppsAccountingJournalEntryLineEntity;
    usdCr.CreditAmount = 2500;

    const balancedFixture = TestBed.createComponent(JournalEntryOverviewPanel);
    balancedFixture.componentInstance.Record = usdEntry;
    balancedFixture.componentInstance.FormComponent = stubFormHost();
    balancedFixture.detectChanges();

    const balancedEl = balancedFixture.nativeElement as HTMLElement;
    const rootSurface = balancedEl.querySelector('mj-surface');
    expect(rootSurface).not.toBeNull();
    expect(rootSurface?.classList.contains('mj-surface-bare')).toBe(true);
    expect(rootSurface?.classList.contains('mj-surface-frameless')).toBe(true);
    expect(balancedEl.querySelectorAll('mj-card')).toHaveLength(4);

    const balancedBadges = Array.from(balancedEl.querySelectorAll('mj-badge')).map((b) =>
      b.textContent?.trim(),
    );
    expect(balancedBadges).toEqual(['GLPosted', 'Balanced']);

    // Unbalanced EUR entry fixture
    const eurEntry = await entityObject<mjBizAppsAccountingJournalEntryEntity>(JE_ENTITY);
    await eurEntry.LoadFromData({
      ID: 'je-eur-2',
      Status: 'Pending',
      GLReferenceID: 'ERP-EUR-9002',
    });
    const eurDr = (await eurEntry.Lines.Create()) as mjBizAppsAccountingJournalEntryLineEntity;
    eurDr.DebitAmount = 1800;
    const eurCr = (await eurEntry.Lines.Create()) as mjBizAppsAccountingJournalEntryLineEntity;
    eurCr.CreditAmount = 1500;

    const unbalancedFixture = TestBed.createComponent(JournalEntryOverviewPanel);
    unbalancedFixture.componentInstance.Record = eurEntry;
    unbalancedFixture.componentInstance.FormComponent = stubFormHost();
    unbalancedFixture.detectChanges();

    const unbalancedEl = unbalancedFixture.nativeElement as HTMLElement;
    const unbalancedBadges = Array.from(unbalancedEl.querySelectorAll('mj-badge')).map((b) =>
      b.textContent?.trim(),
    );
    expect(unbalancedBadges).toEqual(['Pending', 'Unbalanced']);
  });
});
