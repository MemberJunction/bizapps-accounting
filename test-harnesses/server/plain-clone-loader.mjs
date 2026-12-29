/**
 * Node ESM/CJS resolve hook for running tier-2 `tsx` harnesses from a plain
 * clone where `mssql`, `dotenv`, `@memberjunction/server-bootstrap-lite`,
 * `@memberjunction/sqlserver-dataprovider`, `@mj-biz-apps/common-entities`, and
 * `@mj-biz-apps/tasks-entities` are installed under workspace packages rather
 * than the repo root (#512).
 *
 * Usage:
 *   npx tsx --import ./test-harnesses/server/plain-clone-loader.mjs test-harnesses/server/block0-runtime.ts
 */
import { registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ResolveTier2HarnessAliases } from './resolve-workspace-deps.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const aliases = ResolveTier2HarnessAliases(repoRoot);

registerHooks({
  resolve(specifier, context, nextResolve) {
    const target = aliases[specifier];
    if (target) {
      return { url: pathToFileURL(target).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
