/**
 * Resolves the external packages imported by the tier-2 live server harnesses
 * (`live-bootstrap.ts`, `*.live.test.ts`, `harness-paths.mts`, and the `tsx`
 * scripts) from this repo's own installed workspace packages (`packages/Server`,
 * `packages/CoreEntitiesServer`, and root `@memberjunction/cli`) so the
 * harnesses can run from a plain clone without an enclosing mjdev instance
 * (#512).
 */
import { createRequire } from 'node:module';
import path from 'node:path';

/**
 * Resolve `specifier` from the first anchor whose `createRequire` finds it.
 * Prefers a resolution inside `repoRoot` so a nested dev workspace does not
 * accidentally pick up a sibling checkout's copy; falls back to the first
 * successful resolution (for example a hoisted mjdev instance).
 */
function resolveFromAnchors(specifier, anchors, repoRoot) {
  const rootPrefix = repoRoot.endsWith(path.sep) ? repoRoot : `${repoRoot}${path.sep}`;
  let fallback = null;
  for (const anchor of anchors) {
    if (!anchor) continue;
    try {
      const req = createRequire(anchor);
      const resolved = req.resolve(specifier);
      if (resolved.startsWith(rootPrefix)) return resolved;
      if (!fallback) fallback = resolved;
    } catch {
      // Try next anchor.
    }
  }
  return fallback;
}

/**
 * Returns the full alias map for `test-harnesses/server/vitest.config.ts` and
 * `plain-clone-loader.mjs`: this repo's own 5 built packages plus the external
 * packages imported by `live-bootstrap.ts` and `harness-paths.mts`.
 */
export function ResolveTier2HarnessAliases(repoRoot) {
  const serverPkg = path.join(repoRoot, 'packages/Server/package.json');
  const coreEntitiesPkg = path.join(repoRoot, 'packages/CoreEntitiesServer/package.json');
  const rootPkg = path.join(repoRoot, 'package.json');

  const mjServerPkg = resolveFromAnchors('@memberjunction/server/package.json', [serverPkg], repoRoot);
  const sqlProviderPkg = resolveFromAnchors(
    '@memberjunction/sqlserver-dataprovider/package.json',
    [coreEntitiesPkg, serverPkg],
    repoRoot,
  );
  const mjCliPkg = resolveFromAnchors('@memberjunction/cli/package.json', [rootPkg], repoRoot);

  const aliases = {
    '@mj-biz-apps/accounting-entities': path.join(repoRoot, 'packages/Entities/dist/index.js'),
    '@mj-biz-apps/accounting-engine-base': path.join(repoRoot, 'packages/EngineBase/dist/index.js'),
    '@mj-biz-apps/accounting-core-entities-server': path.join(repoRoot, 'packages/CoreEntitiesServer/dist/index.js'),
    '@mj-biz-apps/accounting-actions': path.join(repoRoot, 'packages/Actions/dist/index.js'),
    '@mj-biz-apps/accounting-server': path.join(repoRoot, 'packages/Server/dist/index.js'),
  };

  const externalSpecs = [
    ['@memberjunction/server-bootstrap-lite', [mjCliPkg, mjServerPkg, serverPkg, rootPkg]],
    ['@memberjunction/sqlserver-dataprovider', [coreEntitiesPkg, serverPkg, rootPkg]],
    ['@memberjunction/core', [coreEntitiesPkg, serverPkg, rootPkg]],
    ['@mj-biz-apps/common-entities', [coreEntitiesPkg, serverPkg, rootPkg]],
    ['@mj-biz-apps/tasks-entities', [coreEntitiesPkg, serverPkg, rootPkg]],
    ['mssql', [sqlProviderPkg, coreEntitiesPkg, serverPkg, rootPkg]],
    ['dotenv', [mjServerPkg, mjCliPkg, serverPkg, rootPkg]],
  ];

  for (const [specifier, anchors] of externalSpecs) {
    const resolved = resolveFromAnchors(specifier, anchors, repoRoot);
    if (resolved) {
      aliases[specifier] = resolved;
    }
  }

  return aliases;
}
