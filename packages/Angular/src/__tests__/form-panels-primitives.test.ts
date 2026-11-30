import '@angular/compiler';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MJGlobal } from '@memberjunction/global';
import { BaseFormComponent, BaseFormPanel } from '@memberjunction/ng-base-forms';
import { LoadBizAppsAccountingClient } from '../public-api';
import { LoadJournalEntryFormPanels } from '../lib/custom/custom-forms.module';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const PKG_ROOT = join(HERE, '..', '..');
const REPO_ROOT = join(PKG_ROOT, '..', '..');
const FORM_PANELS_DIR = join(PKG_ROOT, 'src', 'lib', 'custom', 'form-panels');

const READ_ONLY_PANEL_FILES = [
  'company-accounting-header.panel.ts',
  'company-accounting-overview.panel.ts',
  'journal-entry-batch-header.panel.ts',
  'journal-entry-batch-overview.panel.ts',
  'journal-entry-header.panel.ts',
  'journal-entry-header.panel.html',
  'journal-entry-overview.panel.ts',
  'journal-entry-overview.panel.html',
];

const EXPECTED_FORM_PANEL_REGISTRATIONS: ReadonlyArray<{
  key: string;
  entity: string;
  slot: string;
  sortKey: number;
  contributionKey: string;
}> = [
  {
    key: 'form-panel:Companies:accounting-header',
    entity: 'MJ: Companies',
    slot: 'header',
    sortKey: 20,
    contributionKey: 'header',
  },
  {
    key: 'form-panel:AccountingCompanyProfiles:header',
    entity: 'MJ_BizApps_Accounting: Accounting Company Profiles',
    slot: 'header',
    sortKey: 100,
    contributionKey: 'header',
  },
  {
    key: 'form-panel:Companies:accounting-overview',
    entity: 'MJ: Companies',
    slot: 'before-fields',
    sortKey: 20,
    contributionKey: 'overview',
  },
  {
    key: 'form-panel:AccountingCompanyProfiles:overview',
    entity: 'MJ_BizApps_Accounting: Accounting Company Profiles',
    slot: 'before-fields',
    sortKey: 100,
    contributionKey: 'overview',
  },
  {
    key: 'form-panel:JournalEntryBatches:header',
    entity: 'MJ_BizApps_Accounting: Journal Entry Batches',
    slot: 'header',
    sortKey: 100,
    contributionKey: 'header',
  },
  {
    key: 'form-panel:JournalEntryBatches:overview',
    entity: 'MJ_BizApps_Accounting: Journal Entry Batches',
    slot: 'before-fields',
    sortKey: 100,
    contributionKey: 'overview',
  },
  {
    key: 'form-panel:JournalEntries:header',
    entity: 'MJ_BizApps_Accounting: Journal Entries',
    slot: 'before-fields',
    sortKey: 100,
    contributionKey: 'header',
  },
  {
    key: 'form-panel:JournalEntries:overview',
    entity: 'MJ_BizApps_Accounting: Journal Entries',
    slot: 'before-fields',
    sortKey: 90,
    contributionKey: 'overview',
  },
];

describe('Form Panels Primitives Adoption, ClassFactory Registration & Hygiene (AC-1 .. AC-8)', () => {
  it('AC-3: resolves all BaseFormPanel slots/sortKeys and BaseFormComponent entity registrations via ClassFactory', () => {
    LoadBizAppsAccountingClient();
    LoadJournalEntryFormPanels();

    const panelRegs = MJGlobal.Instance.ClassFactory.GetRegistrationsByRootClass(BaseFormPanel);
    for (const expected of EXPECTED_FORM_PANEL_REGISTRATIONS) {
      const reg = MJGlobal.Instance.ClassFactory.GetRegistration(BaseFormPanel, expected.key);
      expect(reg, `Missing BaseFormPanel registration for ${expected.key}`).toBeDefined();
      const matched = panelRegs.find((r) => r.Key?.toLowerCase() === expected.key.toLowerCase());
      expect(matched, `Registration list missing ${expected.key}`).toBeDefined();
      const meta = matched?.Metadata as Record<string, unknown> | undefined;
      expect(meta?.['entity']).toBe(expected.entity);
      expect(meta?.['slot']).toBe(expected.slot);
      expect(meta?.['sortKey']).toBe(expected.sortKey);
      expect(meta?.['contributionKey']).toBe(expected.contributionKey);
    }

    for (const entityName of [
      'MJ_BizApps_Accounting: Accounting Company Profiles',
      'MJ_BizApps_Accounting: Journal Entry Batches',
      'MJ_BizApps_Accounting: Journal Entries',
      'MJ_BizApps_Accounting: GL Accounts',
    ]) {
      const formReg = MJGlobal.Instance.ClassFactory.GetRegistration(BaseFormComponent, entityName);
      expect(formReg, `Missing BaseFormComponent registration for ${entityName}`).toBeDefined();
    }
  });

  it('AC-1: wraps every read-only panel root in bare frameless zero-padding mj-surface and uses ui-primitives-core', () => {
    const panelTemplates = [
      'company-accounting-header.panel.ts',
      'company-accounting-overview.panel.ts',
      'journal-entry-batch-header.panel.ts',
      'journal-entry-batch-overview.panel.ts',
      'journal-entry-header.panel.html',
      'journal-entry-overview.panel.html',
    ];

    for (const file of panelTemplates) {
      const content = readFileSync(join(FORM_PANELS_DIR, file), 'utf8');
      expect(content, `${file} must wrap root in bare frameless no-padding mj-surface`).toMatch(
        /<mj-surface[^>]*Level="bare"[^>]*\[Frameless\]="true"[^>]*Padding="none"/,
      );
    }

    for (const ovFile of [
      'company-accounting-overview.panel.ts',
      'journal-entry-batch-overview.panel.ts',
    ]) {
      const content = readFileSync(join(FORM_PANELS_DIR, ovFile), 'utf8');
      expect(content, `${ovFile} must import primitives from @memberjunction/ui-primitives-core/angular`).toContain(
        "from '@memberjunction/ui-primitives-core/angular'",
      );
      expect(content, `${ovFile} must not import legacy MJCardGridComponent`).not.toContain(
        'MJCardGridComponent',
      );
      expect(content, `${ovFile} must not import legacy @memberjunction/ng-ui-components`).not.toContain(
        '@memberjunction/ng-ui-components',
      );
    }
  });

  it('AC-4: enforces zero any, zero lazy unknown casts, zero Get/Set, zero localStorage, zero non-fa-solid icons, zero raw colors, and zero decorative left borders', () => {
    for (const file of READ_ONLY_PANEL_FILES) {
      const content = readFileSync(join(FORM_PANELS_DIR, file), 'utf8');
      expect(content, `${file} must not contain any types`).not.toMatch(/:\s*any\b|\bas\s+any\b|<any>/);
      expect(content, `${file} must not contain lazy unknown casts`).not.toMatch(/\bas\s+unknown\b/);
      expect(content, `${file} must not use BaseEntity.Get/Set`).not.toMatch(/\.\s*(Get|Set)\s*\(/);
      expect(content, `${file} must not use localStorage`).not.toMatch(/\blocalStorage\b/);
      expect(content, `${file} must not use non-fa-solid icon families`).not.toMatch(
        /\bfa-(regular|light|thin|duotone|brands|sharp)\b/,
      );
      const withoutLineComments = file.endsWith('.ts') ? content.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '') : content;
      expect(withoutLineComments, `${file} must not contain raw hex/rgb/rgba/hsl color literals`).not.toMatch(
        /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(/,
      );
      expect(content, `${file} must not contain decorative left borders`).not.toMatch(/border-left\s*:/i);
    }

    const publicApi = readFileSync(join(PKG_ROOT, 'src', 'public-api.ts'), 'utf8');
    expect(publicApi).not.toContain('@memberjunction/ui-primitives-core');
  });

  it('AC-5: verifies caret dependency declarations on @memberjunction/ui-primitives-core and ^21.1.3 @angular/* devDependencies', () => {
    const pkgJson = JSON.parse(readFileSync(join(PKG_ROOT, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };

    expect(pkgJson.dependencies?.['@memberjunction/ui-primitives-core']).toBeUndefined();
    expect(pkgJson.peerDependencies?.['@memberjunction/ui-primitives-core']).toMatch(/^\^/);
    expect(pkgJson.devDependencies?.['@memberjunction/ui-primitives-core']).toMatch(/^\^/);

    for (const [dep, version] of Object.entries(pkgJson.devDependencies ?? {})) {
      if (dep.startsWith('@angular/')) {
        expect(version, `devDependency ${dep} must use ^21.1.3`).toBe('^21.1.3');
      }
    }
  });

  it('AC-7 & AC-8: verifies README, .mj/specs, s61 changeset, and PR CI workflows exist', () => {
    const readme = readFileSync(join(PKG_ROOT, 'README.md'), 'utf8');
    expect(readme).toContain('CompanyAccountingHeaderPanel');
    expect(readme).toContain('JournalEntryBatchHeaderPanel');
    expect(readme).toContain('JournalEntryHeaderPanel');
    expect(readme).toContain('JournalEntryOverviewPanel');

    const specPath = join(REPO_ROOT, '.mj', 'specs', 's61-accounting-overview-panels', 'README.md');
    expect(existsSync(specPath), 'Missing .mj/specs/s61-accounting-overview-panels/README.md').toBe(true);

    const changesetPath = join(REPO_ROOT, '.changeset', 's61-accounting-overview-panels.md');
    expect(existsSync(changesetPath), 'Missing .changeset/s61-accounting-overview-panels.md').toBe(true);
    const changeset = readFileSync(changesetPath, 'utf8');
    expect(changeset).toContain('"@mj-biz-apps/accounting-ng"');

    const buildWorkflowPath = join(REPO_ROOT, '.github', 'workflows', 'build.yml');
    const repoChecksPath = join(REPO_ROOT, '.github', 'workflows', 'repo-checks.yml');
    expect(existsSync(buildWorkflowPath)).toBe(true);
    expect(existsSync(repoChecksPath)).toBe(true);
    expect(readFileSync(buildWorkflowPath, 'utf8')).toContain('pnpm run test');
  });
});
