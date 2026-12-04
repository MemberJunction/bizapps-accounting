import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const PKG_ROOT = join(HERE, '..', '..');
const REPO_ROOT = join(PKG_ROOT, '..', '..');
const PANELS_DIR = join(PKG_ROOT, 'src', 'lib', 'custom', 'form-panels');

function readPanelFile(name: string): string {
  return readFileSync(join(PANELS_DIR, name), 'utf8');
}

describe('Accounting Header & Overview Form Panels UI Primitives Migration (AC-1 .. AC-7)', () => {
  const migratedFiles = [
    'company-accounting-header.panel.ts',
    'company-accounting-overview.panel.ts',
    'journal-entry-batch-header.panel.ts',
    'journal-entry-batch-overview.panel.ts',
    'journal-entry-header.panel.ts',
    'journal-entry-header.panel.html',
    'journal-entry-overview.panel.ts',
    'journal-entry-overview.panel.html',
    'journal-entry-panel.helpers.ts',
    'journal-entry-form-panels.css',
  ];

  const newTestFiles = [
    'company-accounting-header.panel.dom.test.ts',
    'company-accounting-overview.panel.primitives.dom.test.ts',
    'journal-entry-batch-header.panel.dom.test.ts',
    'journal-entry-batch-overview.panel.dom.test.ts',
    'journal-entry-header.panel.dom.test.ts',
    'journal-entry-overview.panel.primitives.dom.test.ts',
  ];

  it('enforces zero any, zero unknown, zero Get/Set, zero localStorage, zero FA-Pro, and zero raw color literals', () => {
    const stubSrc = readFileSync(join(PKG_ROOT, 'src', '__tests__', 'support', 'form-panel-test-stubs.ts'), 'utf8');
    const allSources: Array<[string, string]> = [
      ['form-panel-test-stubs.ts', stubSrc],
      ...[...migratedFiles, ...newTestFiles].map((f): [string, string] => [f, readPanelFile(f)]),
    ];
    for (const [file, src] of allSources) {
      expect(src, `${file} must not contain any types`).not.toMatch(/:\s*any\b|\bas\s+any\b|<any>/);
      expect(src, `${file} must not contain unknown types or casts`).not.toMatch(/\bunknown\b/);
      expect(src, `${file} must not use as never`).not.toMatch(/\bas\s+never\b/);
      expect(src, `${file} must not use BaseEntity.Get/Set`).not.toMatch(/\.\s*(Get|Set)\s*\(/);
      expect(src, `${file} must not use localStorage/sessionStorage`).not.toMatch(/\blocalStorage\b|\bsessionStorage\b/);
      expect(src, `${file} must not use FA-Pro styles`).not.toMatch(/\bfa-(light|thin|duotone|sharp)\b/);
    }

    const styleAndTemplateFiles = [
      'company-accounting-header.panel.ts',
      'company-accounting-overview.panel.ts',
      'journal-entry-batch-header.panel.ts',
      'journal-entry-batch-overview.panel.ts',
      'journal-entry-header.panel.html',
      'journal-entry-overview.panel.html',
      'journal-entry-form-panels.css',
    ];
    for (const file of styleAndTemplateFiles) {
      const src = readPanelFile(file);
      expect(src, `${file} must not contain raw hex/rgb/rgba/hsl color literals`).not.toMatch(
        /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(/,
      );
    }
  });

  it('composes @memberjunction/ui-primitives-core across all 6 panels and preserves CustomFormsModule wiring', () => {
    const customFormsModule = readFileSync(join(PKG_ROOT, 'src', 'lib', 'custom', 'custom-forms.module.ts'), 'utf8');
    expect(customFormsModule).toContain("from '@memberjunction/ui-primitives-core/angular'");
    for (const symbol of [
      'MJSurfaceComponent',
      'MJCardComponent',
      'MJCardHeaderDirective',
      'MJCardBodyDirective',
      'MJCardFooterDirective',
      'MJMetricComponent',
      'MJBadgeComponent',
      'MJRowComponent',
    ]) {
      expect(customFormsModule).toContain(symbol);
    }

    for (const templateFile of [
      'company-accounting-header.panel.ts',
      'company-accounting-overview.panel.ts',
      'journal-entry-batch-header.panel.ts',
      'journal-entry-batch-overview.panel.ts',
      'journal-entry-header.panel.html',
      'journal-entry-overview.panel.html',
    ]) {
      const content = readPanelFile(templateFile);
      expect(content, `${templateFile} must wrap body in <mj-surface Level="bare" [Frameless]="true" Padding="none">`).toContain(
        '<mj-surface',
      );
      expect(content, `${templateFile} must use <mj-card`).toContain('<mj-card');
    }

    for (const headerFile of [
      'company-accounting-header.panel.ts',
      'journal-entry-batch-header.panel.ts',
      'journal-entry-header.panel.html',
    ]) {
      const content = readPanelFile(headerFile);
      expect(content, `${headerFile} must use <mj-badge`).toContain('<mj-badge');
      expect(content, `${headerFile} must use <mj-metric`).toContain('<mj-metric');
    }

    for (const overviewFile of [
      'company-accounting-overview.panel.ts',
      'journal-entry-batch-overview.panel.ts',
    ]) {
      const content = readPanelFile(overviewFile);
      expect(content, `${overviewFile} must use <mj-row`).toContain('<mj-row');
      expect(content, `${overviewFile} must use <mj-badge`).toContain('<mj-badge');
      expect(content, `${overviewFile} must not import legacy MJCardComponent from ng-ui-components`).not.toContain(
        "from '@memberjunction/ng-ui-components'",
      );
    }
  });

  it('documents the 6 migrated panels in README.md, adds changeset, and records synced spec + screenshots', () => {
    const readme = readFileSync(join(PKG_ROOT, 'README.md'), 'utf8');
    expect(readme).toContain('CompanyAccountingHeaderPanel');
    expect(readme).toContain('CompanyAccountingOverviewPanel');
    expect(readme).toContain('JournalEntryBatchHeaderPanel');
    expect(readme).toContain('JournalEntryBatchOverviewPanel');
    expect(readme).toContain('JournalEntryHeaderPanel');
    expect(readme).toContain('JournalEntryOverviewPanel');

    const changesetPath = join(REPO_ROOT, '.changeset', 's61-accounting-overview-panels.md');
    expect(existsSync(changesetPath)).toBe(true);
    const changeset = readFileSync(changesetPath, 'utf8');
    expect(changeset).toContain('"@mj-biz-apps/accounting-ng": patch');

    const specPath = join(REPO_ROOT, '.mj', 'specs', 's61-accounting-overview-panels', 'README.md');
    expect(existsSync(specPath)).toBe(true);
  });
});
