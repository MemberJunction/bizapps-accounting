import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(HERE, '..');
const HARNESS = join(HERE, 'integration.mjs');

test('bizapps-accounting integration.mjs: --world-only selects acct-world', () => {
    const res = spawnSync(process.execPath, [HARNESS, '--list', '--world-only'], { encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr);
    const plan = JSON.parse(res.stdout);
    assert.deepEqual(plan.selected, ['acct-world']);
});

test('bizapps-accounting integration.mjs: --shard=1/2 and 2/2 partition all domain bundles disjointly', () => {
    const plans = [1, 2].map((k) => {
        const res = spawnSync(process.execPath, [HARNESS, '--list', `--shard=${k}/2`], { encoding: 'utf8' });
        assert.equal(res.status, 0, res.stderr);
        return JSON.parse(res.stdout);
    });
    for (const p of plans) {
        assert.ok(p.selected.length > 0);
        assert.ok(!p.selected.includes('acct-world'));
    }
    const all = plans.flatMap((p) => p.selected);
    assert.equal(new Set(all).size, all.length);
    assert.deepEqual(all.sort(), [...plans[0].domainBundles].sort());
});

test('bizapps-accounting integration.mjs: invalid --shard args exit 2 cleanly', () => {
    for (const args of [['--shard'], ['--shard=0/2'], ['--shard=3/2'], ['--world-only', '--shard=1/2']]) {
        const res = spawnSync(process.execPath, [HARNESS, ...args], { encoding: 'utf8' });
        assert.equal(res.status, 2, `expected exit 2 for ${args.join(' ')}, got ${res.status}`);
        assert.doesNotMatch(res.stderr, /\n\s+at /);
    }
});

test('acct-batch.checks.ts does not depend on in-process WorldCompanies() across sharded processes', () => {
    const src = readFileSync(
        join(REPO_ROOT, 'packages', 'IntegrationTests', 'src', 'checks', 'acct-batch.checks.ts'),
        'utf8',
    );
    assert.doesNotMatch(src, /\bWorldCompanies\(\)/, 'acct-batch must look up BCP via GraphQL so it runs safely in an isolated shard process');
    assert.match(src, /CompanyCode\s*=\s*'BCP'/);
});

test('integration.yml: preserves DAG order, registers dynamicPackages, seeds orders catalog-world, and isolates 2 SQL shards', () => {
    const yml = readFileSync(join(REPO_ROOT, '.github', 'workflows', 'integration.yml'), 'utf8');
    const sqlBlock = yml.split('\n  integration-sqlserver:\n')[1].split('\n  integration-postgres:\n')[0];
    const pgBlock = yml.split('\n  integration-postgres:\n')[1];

    assert.doesNotMatch(sqlBlock, /uses:\s*actions\/checkout[\s\S]*?path:\s*\.\.\//, 'actions/checkout must not use a path outside GITHUB_WORKSPACE');
    assert.doesNotMatch(sqlBlock, /bizapps-orders\s*&&\s*pnpm install/, 'bizapps-orders must join the parent workspace via ci-install instead of running a standalone install');
    const cloneOrdersIdx = sqlBlock.indexOf('Shallow-clone bizapps-orders into parent workspace before ci-install');
    const ciInstallIdx = sqlBlock.indexOf('uses: ./.github/actions/ci-install');
    assert.ok(cloneOrdersIdx > 0 && ciInstallIdx > cloneOrdersIdx, 'bizapps-orders must be cloned before ci-install so it joins the single-copy workspace');

    const mjIdx = sqlBlock.indexOf('Apply MJ Core migrations');
    const commonIdx = sqlBlock.indexOf('Apply BizApps Common migrations');
    const tasksIdx = sqlBlock.indexOf('Apply BizApps Tasks migrations');
    const acctIdx = sqlBlock.indexOf('Apply BizApps Accounting migrations');
    const ordersIdx = sqlBlock.indexOf('Apply BizApps Orders migrations/metadata and seed catalog-world');
    const regIdx = sqlBlock.indexOf("PackageName: '@mj-biz-apps/accounting-server'");
    const worldIdx = sqlBlock.indexOf('node test-harnesses/integration.mjs --world-only', regIdx);
    const cloneIdx = sqlBlock.indexOf('Clone 2 isolated worker databases');
    const shard1Idx = sqlBlock.indexOf('GRAPHQL_PORT=4001 MJAPI_URL=http://127.0.0.1:4001 node test-harnesses/integration.mjs --shard=1/2');
    const shard2Idx = sqlBlock.indexOf('GRAPHQL_PORT=4002 MJAPI_URL=http://127.0.0.1:4002 node test-harnesses/integration.mjs --shard=2/2');
    assert.ok(
        mjIdx > 0 && commonIdx > mjIdx && tasksIdx > commonIdx && acctIdx > tasksIdx &&
        ordersIdx > acctIdx && regIdx > ordersIdx && worldIdx > regIdx &&
        cloneIdx > worldIdx && shard1Idx > cloneIdx && shard2Idx > shard1Idx,
    );

    assert.ok(pgBlock.includes("PackageName: '@mj-biz-apps/accounting-server'"));
    assert.ok(pgBlock.includes('node test-harnesses/integration.mjs acct-world.AW1'));
});
