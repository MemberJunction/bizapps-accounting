import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const PKG_ROOT = join(HERE, '..', '..');
const REPO_ROOT = join(PKG_ROOT, '..', '..');
const SHELL_ROOT = join(PKG_ROOT, 'src', 'lib', 'custom', 'shell');

function readPkgFile(relPath: string): string {
  return readFileSync(join(PKG_ROOT, relPath), 'utf8');
}

function readRepoFile(relPath: string): string {
  return readFileSync(join(REPO_ROOT, relPath), 'utf8');
}

describe('Accounting Shell MJ UI Primitives Adoption (AC-S1-1 .. AC-S1-5)', () => {
  it('AC-S1-1: declares @memberjunction/ui-primitives-core and @memberjunction/ng-dashboard-viewer as 6.3-line peers & devDependencies only', () => {
    const pkgJson = JSON.parse(readPkgFile('package.json')) as {
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };

    expect(pkgJson.dependencies?.['@memberjunction/ui-primitives-core']).toBeUndefined();
    expect(pkgJson.dependencies?.['@memberjunction/ng-dashboard-viewer']).toBeUndefined();

    expect(pkgJson.peerDependencies?.['@memberjunction/ui-primitives-core']).toMatch(/^>=6\.3\.\d+.* <6\.4\.0$/);
    expect(pkgJson.peerDependencies?.['@memberjunction/ng-dashboard-viewer']).toMatch(/^>=6\.3\.\d+.* <6\.4\.0$/);
    expect(pkgJson.devDependencies?.['@memberjunction/ui-primitives-core']).toMatch(/^6\.3\.\d+/);
    expect(pkgJson.devDependencies?.['@memberjunction/ng-dashboard-viewer']).toMatch(/^6\.3\.\d+/);
  });

  it('AC-S1-2: shell module and category shells compose @memberjunction/ui-primitives-core/angular components', () => {
    const shellModule = readFileSync(join(SHELL_ROOT, 'shell.module.ts'), 'utf8');
    expect(shellModule).toContain("from '@memberjunction/ui-primitives-core/angular'");
    for (const symbol of [
      'MJSurfaceComponent',
      'MJCardComponent',
      'MJStatTileComponent',
      'MJMetricComponent',
      'MJBadgeComponent',
      'MJRowComponent',
    ]) {
      expect(shellModule).toContain(symbol);
    }

    for (const categoryHtml of [
      'accounts-category.component.html',
      'batches-category.component.html',
      'reports-category.component.html',
      'journal-entries-category.component.html',
      'configuration-category.component.html',
    ]) {
      const html = readFileSync(join(SHELL_ROOT, categoryHtml), 'utf8');
      expect(html, `${categoryHtml} must keep <mj-page-layout>`).toContain('<mj-page-layout>');
      expect(html, `${categoryHtml} must compose <mj-surface>`).toContain('<mj-surface');
    }

    const reportsHtml = readFileSync(join(SHELL_ROOT, 'reports-category.component.html'), 'utf8');
    expect(reportsHtml).toContain('<mj-card');
    expect(reportsHtml).toContain('<mj-row');
    expect(reportsHtml).toContain('<mj-badge');

    const batchesDashHtml = readFileSync(join(SHELL_ROOT, 'pages', 'batches-dashboard.page.html'), 'utf8');
    expect(batchesDashHtml).toContain('<mj-surface');
    expect(batchesDashHtml).toContain('<mj-stat-tile');
    expect(batchesDashHtml).toContain('<mj-card');
    expect(batchesDashHtml).toContain('<mj-badge');
    expect(batchesDashHtml).toContain('<mj-row');

    const allBatchesHtml = readFileSync(join(SHELL_ROOT, 'pages', 'all-batches.page.html'), 'utf8');
    const allJesHtml = readFileSync(join(SHELL_ROOT, 'pages', 'all-journal-entries.page.html'), 'utf8');
    const erpSyncHtml = readFileSync(join(SHELL_ROOT, 'pages', 'erp-sync.page.html'), 'utf8');
    expect(allBatchesHtml).toContain('<mj-surface');
    expect(allBatchesHtml).toContain('<mj-metric');
    expect(allBatchesHtml).toContain('<mj-badge');
    expect(allJesHtml).toContain('<mj-surface');
    expect(allJesHtml).toContain('<mj-metric');
    expect(allJesHtml).toContain('<mj-badge');
    expect(erpSyncHtml).toContain('<mj-surface');
    expect(erpSyncHtml).toContain('<mj-stat-tile');
  });

  it('AC-S1-2: enforces zero-any, no .Get()/.Set(), no localStorage, and zero raw color literals in upgraded shell files', () => {
    const tsFiles = [
      'shell.module.ts',
      'accounts-category.component.ts',
      'batches-category.component.ts',
      'reports-category.component.ts',
      'journal-entries-category.component.ts',
      'configuration-category.component.ts',
      'pages/accounting-dashboard.base.ts',
      'pages/journal-entry-batches-dashboard.page.ts',
      'pages/all-batches.page.ts',
      'pages/all-journal-entries.page.ts',
      'pages/erp-sync.page.ts',
      'pages/je-approvals.page.ts',
      'pages/shell-page-pending.component.ts',
    ];

    for (const rel of tsFiles) {
      const src = readFileSync(join(SHELL_ROOT, rel), 'utf8');
      expect(src, `${rel} must not contain any types`).not.toMatch(/:\s*any\b|\bas\s+any\b|<any>/);
      expect(src, `${rel} must not use BaseEntity.Get/Set`).not.toMatch(/\.\s*(Get|Set)\s*\(/);
      expect(src, `${rel} must not use localStorage`).not.toMatch(/\blocalStorage\b/);
    }

    const upgradedStylesAndTemplates = [
      'category-shell.css',
      'reports-category.component.html',
      'accounts-category.component.html',
      'batches-category.component.html',
      'journal-entries-category.component.html',
      'pages/batches-dashboard.page.html',
      'pages/all-batches.page.html',
      'pages/all-batches.page.css',
      'pages/all-journal-entries.page.html',
      'pages/all-journal-entries.page.css',
      'pages/erp-sync.page.html',
      'pages/erp-sync.page.css',
      'pages/je-approvals.page.html',
      'pages/je-approvals.page.css',
    ];

    for (const rel of upgradedStylesAndTemplates) {
      const content = readFileSync(join(SHELL_ROOT, rel), 'utf8');
      expect(content, `${rel} must not contain raw hex/rgb/rgba/hsl color literals`).not.toMatch(
        /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(/,
      );
    }
  });

  it('AC-S1-3: preserves BaseResourceComponent registrations, NotifyLoadComplete(), and forbids public-api re-exports', () => {
    const publicApi = readPkgFile('src/public-api.ts');
    expect(publicApi).not.toContain('@memberjunction/ui-primitives-core');
    expect(publicApi).not.toContain('@memberjunction/ng-dashboard-viewer');

    for (const [file, driverClass] of [
      ['accounts-category-resource.component.ts', 'AccountsCategoryResource'],
      ['batches-category-resource.component.ts', 'BatchesCategoryResource'],
      ['reports-category-resource.component.ts', 'ReportsCategoryResource'],
      ['journal-entries-category-resource.component.ts', 'JournalEntriesCategoryResource'],
      ['configuration-category-resource.component.ts', 'ConfigurationCategoryResource'],
    ]) {
      const src = readFileSync(join(SHELL_ROOT, file), 'utf8');
      expect(src).toContain(`@RegisterClass(BaseResourceComponent, '${driverClass}')`);
    }

    const resourcesDir = join(PKG_ROOT, 'src', 'lib', 'custom', 'resources');
    for (const [file, driverClass] of [
      ['accounting-overview-resource.component.ts', 'AccountingOverviewResource'],
      ['batches-resource.component.ts', 'BatchesResource'],
      ['journal-entries-resource.component.ts', 'JournalEntriesResource'],
    ]) {
      const src = readFileSync(join(resourcesDir, file), 'utf8');
      expect(src).toContain(`@RegisterClass(BaseResourceComponent, '${driverClass}')`);
      expect(src).toContain('this.NotifyLoadComplete()');
    }
  });

  it('AC-S1-5: documents MJ UI Primitives adoption in packages/Angular/README.md and adds changeset', () => {
    const readmePath = join(PKG_ROOT, 'README.md');
    expect(existsSync(readmePath)).toBe(true);
    const readme = readFileSync(readmePath, 'utf8');
    expect(readme).toContain('@memberjunction/ui-primitives-core/angular');
    expect(readme).toContain('accounts-category');
    expect(readme).toContain('batches-category');
    expect(readme).toContain('reports-category');
    expect(readme).toContain('journal-entries-category');

    const changesetPath = join(REPO_ROOT, '.changeset', 's6-accounting-primitives-adoption.md');
    expect(existsSync(changesetPath)).toBe(true);
    const changeset = readRepoFile('.changeset/s6-accounting-primitives-adoption.md');
    expect(changeset).toContain('"@mj-biz-apps/accounting-ng"');
  });
});
