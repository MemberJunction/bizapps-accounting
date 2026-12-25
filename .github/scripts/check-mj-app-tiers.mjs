#!/usr/bin/env node
// ==============================================================================
// mj-app.json package tier guard (#397)
//
// An Open App manifest (`mj-app.json`) groups published packages into `server`,
// `client`, and `shared`. The MemberJunction Open App engine imports `client`
// and `shared` packages into the browser bundle (MJExplorer). If any `client`
// or `shared` package depends — directly or transitively through this repo's
// own packages — on server-only code, the browser bundle fails to compile or
// pulls Node-only modules into the client workspace (#146).
//
// This guard checks every package listed under `packages.client` and
// `packages.shared` in `mj-app.json` and fails if its runtime dependency graph
// (`dependencies` + `peerDependencies`, walking local workspace packages)
// reaches any server-only package.
//
// Usage:  node .github/scripts/check-mj-app-tiers.mjs [repo-root]
//         node .github/scripts/check-mj-app-tiers.mjs --self-test
// ==============================================================================
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Known server-only packages that must never be reachable from `client` or
 * `shared` packages in `mj-app.json`. Every package listed under
 * `mj-app.json`'s `packages.server` is added to this set dynamically.
 */
const KNOWN_SERVER_ONLY_PACKAGES = new Set([
  '@memberjunction/server',
  '@memberjunction/server-bootstrap-lite',
  '@memberjunction/sqlserver-dataprovider',
  '@memberjunction/postgresql-dataprovider',
  '@memberjunction/generic-database-provider',
  '@memberjunction/core-entities-server',
  '@memberjunction/actions',
  '@memberjunction/integration-engine',
  '@memberjunction/aiengine',
  '@memberjunction/ai',
  '@memberjunction/queue',
  '@memberjunction/storage',
  'mssql',
  'pg',
  'tedious',
  'typeorm',
]);

/** Package name patterns that are always server-only in the MJ / BizApps ecosystem. */
const SERVER_ONLY_PATTERNS = [
  /^@memberjunction\/.*-server$/,
  /^@mj-biz-apps\/.*-server$/,
  /^@mj-biz-apps\/.*-actions$/,
];

function isServerOnlyPackage(name, declaredServerPackages) {
  if (declaredServerPackages.has(name) || KNOWN_SERVER_ONLY_PACKAGES.has(name)) {
    return true;
  }
  return SERVER_ONLY_PATTERNS.some((pattern) => pattern.test(name));
}

function loadLocalPackageManifests(root) {
  const packagesDir = join(root, 'packages');
  const manifests = new Map();
  if (!existsSync(packagesDir)) return manifests;
  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const pkgFile = join(packagesDir, entry.name, 'package.json');
    if (!existsSync(pkgFile)) continue;
    const json = JSON.parse(readFileSync(pkgFile, 'utf8'));
    if (json.name) {
      manifests.set(json.name, { file: pkgFile, json });
    }
  }
  return manifests;
}

function runtimeDependenciesOf(manifest) {
  return [
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.peerDependencies ?? {}),
  ];
}

/**
 * Checks `mj-app.json` tier boundaries under `root`.
 * Returns an array of human-readable violation strings (empty when clean).
 */
export function CheckMjAppTiers(root) {
  const manifestPath = join(root, 'mj-app.json');
  if (!existsSync(manifestPath)) {
    return ['mj-app.json not found at repository root.'];
  }
  const appManifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const pkgs = appManifest.packages ?? {};
  const serverEntries = Array.isArray(pkgs.server) ? pkgs.server : [];
  const clientEntries = Array.isArray(pkgs.client) ? pkgs.client : [];
  const sharedEntries = Array.isArray(pkgs.shared) ? pkgs.shared : [];

  const declaredServer = new Set(serverEntries.map((p) => p?.name).filter(Boolean));
  const localManifests = loadLocalPackageManifests(root);
  const violations = [];

  for (const [tier, entries] of [['client', clientEntries], ['shared', sharedEntries]]) {
    for (const entry of entries) {
      const pkgName = entry?.name;
      if (!pkgName) continue;
      if (isServerOnlyPackage(pkgName, declaredServer)) {
        violations.push(`mj-app.json lists server-only package ${pkgName} under "${tier}". Move it to "server".`);
      }
      if (!localManifests.has(pkgName)) {
        violations.push(`mj-app.json lists ${pkgName} under "${tier}", but no matching package.json was found under packages/.`);
        continue;
      }

      // BFS through local workspace packages so every violation prints the shortest offending chain.
      const queue = [{ name: pkgName, chain: [pkgName] }];
      const visited = new Set([pkgName]);
      const reportedTargets = new Set();

      while (queue.length > 0) {
        const current = queue.shift();
        const local = localManifests.get(current.name);
        if (!local) continue;

        for (const dep of runtimeDependenciesOf(local.json)) {
          if (isServerOnlyPackage(dep, declaredServer)) {
            if (!reportedTargets.has(dep)) {
              reportedTargets.add(dep);
              const chain = [...current.chain, dep].join(' -> ');
              violations.push(`"${tier}" package ${pkgName} reaches server-only package ${dep} (${chain}).`);
            }
            continue;
          }
          if (localManifests.has(dep) && !visited.has(dep)) {
            visited.add(dep);
            queue.push({ name: dep, chain: [...current.chain, dep] });
          }
        }
      }
    }
  }

  return violations;
}

function writeFixture(baseDir, appJson, packages) {
  mkdirSync(baseDir, { recursive: true });
  writeFileSync(join(baseDir, 'mj-app.json'), JSON.stringify(appJson, null, 2));
  for (const [dirName, pkgJson] of Object.entries(packages)) {
    const dir = join(baseDir, 'packages', dirName);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify(pkgJson, null, 2));
  }
}

function runSelfTest() {
  const scratch = mkdtempSync(join(tmpdir(), 'check-mj-app-tiers-'));
  try {
    const cases = [
      {
        name: 'clean client/shared/server layout passes',
        app: {
          packages: {
            server: [{ name: '@mj-biz-apps/demo-server' }, { name: '@mj-biz-apps/demo-actions' }],
            client: [{ name: '@mj-biz-apps/demo-ng' }],
            shared: [{ name: '@mj-biz-apps/demo-entities' }],
          },
        },
        packages: {
          Server: { name: '@mj-biz-apps/demo-server', dependencies: { '@mj-biz-apps/demo-actions': '1.0.0' }, peerDependencies: { '@memberjunction/server': '^6.3.0' } },
          Actions: { name: '@mj-biz-apps/demo-actions', dependencies: { '@mj-biz-apps/demo-entities': '1.0.0' }, peerDependencies: { '@memberjunction/actions': '^6.3.0' } },
          Entities: { name: '@mj-biz-apps/demo-entities', peerDependencies: { '@memberjunction/core': '^6.3.0' } },
          Angular: { name: '@mj-biz-apps/demo-ng', dependencies: { '@mj-biz-apps/demo-entities': '1.0.0' }, devDependencies: { mssql: '^12.0.0' } },
        },
        expectViolations: 0,
      },
      {
        name: 'actions package listed under shared fails (#146 regression)',
        app: {
          packages: {
            server: [{ name: '@mj-biz-apps/demo-server' }],
            client: [{ name: '@mj-biz-apps/demo-ng' }],
            shared: [{ name: '@mj-biz-apps/demo-entities' }, { name: '@mj-biz-apps/demo-actions' }],
          },
        },
        packages: {
          Server: { name: '@mj-biz-apps/demo-server' },
          Actions: { name: '@mj-biz-apps/demo-actions', peerDependencies: { '@memberjunction/actions': '^6.3.0', '@memberjunction/core-entities-server': '^6.3.0' } },
          Entities: { name: '@mj-biz-apps/demo-entities' },
          Angular: { name: '@mj-biz-apps/demo-ng' },
        },
        expectViolations: 3, // name pattern + @memberjunction/actions + @memberjunction/core-entities-server
      },
      {
        name: 'transitive dependency from client through local helper to server-only package fails',
        app: {
          packages: {
            server: [{ name: '@mj-biz-apps/demo-server' }],
            client: [{ name: '@mj-biz-apps/demo-ng' }],
            shared: [{ name: '@mj-biz-apps/demo-entities' }],
          },
        },
        packages: {
          Server: { name: '@mj-biz-apps/demo-server' },
          Helper: { name: '@mj-biz-apps/demo-helper', peerDependencies: { '@memberjunction/sqlserver-dataprovider': '^6.3.0' } },
          Entities: { name: '@mj-biz-apps/demo-entities' },
          Angular: { name: '@mj-biz-apps/demo-ng', dependencies: { '@mj-biz-apps/demo-helper': '1.0.0' } },
        },
        expectViolations: 1,
      },
      {
        name: 'server-only package only in devDependencies does not fail',
        app: {
          packages: {
            server: [{ name: '@mj-biz-apps/demo-server' }],
            client: [{ name: '@mj-biz-apps/demo-ng' }],
            shared: [{ name: '@mj-biz-apps/demo-entities' }],
          },
        },
        packages: {
          Server: { name: '@mj-biz-apps/demo-server' },
          Entities: { name: '@mj-biz-apps/demo-entities', devDependencies: { '@memberjunction/sqlserver-dataprovider': '6.3.0' } },
          Angular: { name: '@mj-biz-apps/demo-ng', dependencies: { '@mj-biz-apps/demo-entities': '1.0.0' } },
        },
        expectViolations: 0,
      },
    ];

    let failed = 0;
    for (let i = 0; i < cases.length; i++) {
      const c = cases[i];
      const dir = join(scratch, `case-${i}`);
      writeFixture(dir, c.app, c.packages);
      const found = CheckMjAppTiers(dir);
      const ok = found.length === c.expectViolations;
      console.log(`${ok ? '✓' : '✗'} ${c.name} (expected ${c.expectViolations}, found ${found.length})`);
      if (!ok) {
        failed++;
        for (const v of found) console.log(`    ${v}`);
      }
    }
    if (failed > 0) {
      console.error(`\nSelf-test failed: ${failed} of ${cases.length} fixtures.`);
      process.exit(1);
    }
    console.log(`\nSelf-test passed: ${cases.length} fixtures.`);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

const isMain = process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
if (isMain) {
  const arg = process.argv[2];
  if (arg === '--self-test') {
    runSelfTest();
  } else {
    const root = arg ?? process.cwd();
    const violations = CheckMjAppTiers(root);
    if (violations.length > 0) {
      console.error('✗ mj-app.json tier guard failed:');
      for (const v of violations) {
        console.error(`  - ${v}`);
      }
      process.exit(1);
    }
    console.log('✓ mj-app.json tier guard: no client or shared package reaches a server-only package.');
  }
}
