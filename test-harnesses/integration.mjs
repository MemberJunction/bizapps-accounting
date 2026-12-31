/**
 * Client-transport integration suite dispatcher for BizApps Accounting.
 *
 * Dependency-ordered execution & sharding:
 *   - `WORLD_BUNDLES` (`acct-world`) initializes shared Chart of Accounts & Fiscal world fixtures first.
 *   - `DOMAIN_BUNDLES` (`acct-ledger`, `acct-batch`, `acct-isa`) partition cleanly across `--shard=K/N`.
 *
 * Usage:
 *   node test-harnesses/integration.mjs                  # world + all domain bundles
 *   node test-harnesses/integration.mjs --world-only     # prerequisite acct-world only
 *   node test-harnesses/integration.mjs --shard=1/2      # domain shard 1 of 2 (after --world-only)
 *   node test-harnesses/integration.mjs --list           # print JSON plan (no DB/MJAPI required)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

process.env.MJ_INTEGRATION_TEST = '1';
process.env.RUN_MUTATION_TESTS = process.env.RUN_MUTATION_TESTS ?? '1';

export const WORLD_BUNDLES = ['acct-world'];
export const DOMAIN_BUNDLES = ['acct-ledger', 'acct-batch', 'acct-isa'];
export const ALL_BUNDLES = [...WORLD_BUNDLES, ...DOMAIN_BUNDLES];

export function ParseShardSpec(spec) {
    if (typeof spec !== 'string' || !/^\d+\/\d+$/.test(spec.trim())) {
        return { error: `Invalid --shard spec '${String(spec)}'. Expected K/N (1-indexed), e.g. 1/2.` };
    }
    const [idxStr, totalStr] = spec.trim().split('/');
    const index = Number(idxStr);
    const total = Number(totalStr);
    if (!Number.isInteger(index) || !Number.isInteger(total) || total < 1 || index < 1 || index > total) {
        return { error: `Invalid --shard bounds '${spec}': index must satisfy 1 <= index <= total.` };
    }
    return { index, total };
}

export function PartitionBundles(bundles, shard) {
    if (!shard) return [...bundles];
    return bundles.filter((_, idx) => idx % shard.total === shard.index - 1);
}

function parseCliArgs(argv) {
    const only = [];
    let listOnly = false;
    let worldOnly = false;
    let shard = null;

    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--list') {
            listOnly = true;
        } else if (arg === '--world-only') {
            worldOnly = true;
        } else if (arg === '--shard') {
            const val = argv[i + 1];
            if (!val || val.startsWith('-')) {
                console.error('--shard requires a K/N value (e.g. --shard 1/2).');
                process.exit(2);
            }
            const parsed = ParseShardSpec(val);
            if (parsed.error) {
                console.error(parsed.error);
                process.exit(2);
            }
            shard = parsed;
            i++;
        } else if (arg.startsWith('--shard=')) {
            const parsed = ParseShardSpec(arg.slice('--shard='.length));
            if (parsed.error) {
                console.error(parsed.error);
                process.exit(2);
            }
            shard = parsed;
        } else if (arg.startsWith('-')) {
            console.error(`Unknown option: ${arg}`);
            process.exit(2);
        } else {
            only.push(arg);
        }
    }

    if (worldOnly && shard) {
        console.error('--world-only cannot be combined with --shard.');
        process.exit(2);
    }

    return { only, listOnly, worldOnly, shard };
}

const { only, listOnly, worldOnly, shard } = parseCliArgs(process.argv.slice(2));
const requested = only.length
    ? only
    : worldOnly
        ? WORLD_BUNDLES
        : shard
            ? PartitionBundles(DOMAIN_BUNDLES, shard)
            : ALL_BUNDLES;

if (listOnly) {
    console.log(JSON.stringify({
        worldBundles: WORLD_BUNDLES,
        domainBundles: DOMAIN_BUNDLES,
        shard: shard ? `${shard.index}/${shard.total}` : null,
        worldOnly,
        selected: requested,
    }, null, 2));
    process.exit(0);
}

const dotenv = await import('dotenv');
dotenv.default.config({ path: path.resolve(here, '..', '.env'), quiet: true });
dotenv.default.config({ path: path.resolve(here, '../../MJ/.env'), quiet: true });

const { bootstrapIntegrationClient } = await import('@memberjunction/testing-integration/client');
const { Metadata } = await import('@memberjunction/core');
const { IntegrationCheckRegistry } = await import('@memberjunction/testing-integration/registry');

await bootstrapIntegrationClient();
await import('../packages/IntegrationTests/dist/index.js');

const user = Metadata.Provider.CurrentUser;
if (!user) {
    console.error('GraphQL provider has no CurrentUser — check MJ_API_KEY and that MJAPI is running.');
    process.exit(1);
}

const ctx = { User: user, Provider: Metadata.Provider, Schema: process.env.MJ_CORE_SCHEMA || '__mj', Storage: undefined };
let pass = 0;
let fail = 0;

const label = shard ? ` [shard ${shard.index}/${shard.total}]` : worldOnly ? ' [world-only]' : '';
console.log(`\n  Accounting integration${label} (GraphQL)\n`);

for (const request of requested) {
    const [b, id] = request.includes('.') ? request.split('.') : [request, null];
    const checks = IntegrationCheckRegistry.Instance.GetBundle(b).filter((c) => !id || c.Id === request);
    if (checks.length === 0) {
        console.error(`  unknown bundle/check: ${request}`);
        fail++;
        continue;
    }
    const lifecycle = IntegrationCheckRegistry.Instance.GetLifecycle(b);
    try {
        if (lifecycle?.Setup) await lifecycle.Setup(ctx);
        for (const check of checks) {
            const t = Date.now();
            try {
                await check.Fn(ctx);
                console.log(`  ok   ${check.Id.padEnd(22)} ${Date.now() - t}ms  ${check.Name}`);
                pass++;
            } catch (e) {
                console.error(`  FAIL ${check.Id.padEnd(22)} ${e instanceof Error ? e.message : e}`);
                fail++;
            }
        }
    } catch (e) {
        console.error(`  FAIL ${b}.<setup>  ${e instanceof Error ? e.message : e}`);
        fail++;
    } finally {
        if (lifecycle?.Teardown) {
            await lifecycle.Teardown(ctx).catch((e) => console.warn(`  teardown warn (${b}): ${e instanceof Error ? e.message : e}`));
        }
    }
}

console.log(`\n  ${pass} passed / ${fail} failed\n`);
if (pass === 0 && fail === 0) {
    console.error('  ERROR: 0 integration checks executed (vacuous pass prevented).');
    process.exit(1);
}
process.exit(fail ? 1 : 0);
