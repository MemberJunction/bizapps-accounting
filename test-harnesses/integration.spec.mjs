import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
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

test('integration.yml: preserves DAG order (MJ -> common -> tasks -> accounting) and world-before-shards', () => {
    const yml = readFileSync(join(HERE, '..', '.github', 'workflows', 'integration.yml'), 'utf8');
    assert.ok(yml.includes('integration-sqlserver:'));
    assert.ok(yml.includes('integration-postgres:'));
    const mjIdx = yml.indexOf('Apply MJ Core migrations');
    const commonIdx = yml.indexOf('Apply BizApps Common migrations');
    const tasksIdx = yml.indexOf('Apply BizApps Tasks migrations');
    const acctIdx = yml.indexOf('Apply BizApps Accounting migrations');
    const worldIdx = yml.indexOf('node test-harnesses/integration.mjs --world-only');
    const shardIdx = yml.indexOf('node test-harnesses/integration.mjs --shard=1/2');
    assert.ok(mjIdx > 0 && commonIdx > mjIdx && tasksIdx > commonIdx && acctIdx > tasksIdx && worldIdx > acctIdx && shardIdx > worldIdx);
});
