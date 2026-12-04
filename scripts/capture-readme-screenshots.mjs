#!/usr/bin/env node
/**
 * Deterministic Marketing Screenshot Capture for BizApps Accounting (`README.md` & `docs/SHOWCASE_GUIDE.md`)
 *
 * Drives `playwright-cli` at 1440x900 HiDPI against a live seeded More Cheese (ICF)
 * MJExplorer instance (logged in as Claire Dubois, initials CD), asserts 0 console
 * errors on every shot, optimizes PNGs (< 500 KB), and writes curated screenshots to
 * `docs/images/readme/`.
 *
 * Usage:
 *   pnpm run screenshots:refresh
 *   node scripts/capture-readme-screenshots.mjs --url http://localhost:4208 --out docs/images/readme
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const argVal = (flag, fallback = null) => {
    const idx = args.indexOf(flag);
    return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : fallback;
};

const BASE_URL = argVal('--url', 'http://localhost:4208').replace(/\/$/, '');
const OUT_DIR = resolve(argVal('--out', 'docs/images/readme'));
const MIRROR_DIR = argVal('--mirror') ? resolve(argVal('--mirror')) : null;
const SESSION = argVal('--session', 'pod3-pw');
const SKIP_CHAT_LLM = args.includes('--skip-chat') || args.includes('--skip-chat-llm');
const ONLY_SHOTS = argVal('--only')
    ? new Set(argVal('--only').split(',').map((s) => Number(s.trim())).filter(Boolean))
    : null;
const shouldRun = (n) => !ONLY_SHOTS || ONLY_SHOTS.has(n);
const WORK_DIR = join(tmpdir(), `pw-accounting-work-${process.pid}`);

mkdirSync(OUT_DIR, { recursive: true });
mkdirSync(WORK_DIR, { recursive: true });
if (MIRROR_DIR) mkdirSync(MIRROR_DIR, { recursive: true });

function resolvePlaywrightCli() {
    const which = spawnSync('which', ['playwright-cli'], { encoding: 'utf8' });
    if (which.status === 0 && which.stdout.trim()) return which.stdout.trim();
    const nvmDir = join(homedir(), '.nvm', 'versions', 'node');
    if (existsSync(nvmDir)) {
        for (const ver of readdirSync(nvmDir).sort().reverse()) {
            const candidate = join(nvmDir, ver, 'bin', 'playwright-cli');
            if (existsSync(candidate)) return candidate;
        }
    }
    throw new Error('playwright-cli not found in PATH or ~/.nvm.');
}

const PW = resolvePlaywrightCli();

function pw(...cmdArgs) {
    return execFileSync(PW, [`-s=${SESSION}`, ...cmdArgs], {
        cwd: WORK_DIR,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 150_000,
    });
}

function assertZeroConsoleErrors(label) {
    const out = pw('console', 'error');
    const m = out.match(/Returning (\d+) messages for level "error"/);
    const count = m ? Number(m[1]) : 0;
    if (count > 0) {
        throw new Error(`[${label}] Expected 0 console errors, found ${count}:\n${out}`);
    }
}

async function optimizePng(filePath) {
    const maxBytes = 490 * 1024;
    let size = statSync(filePath).size;
    if (size <= maxBytes) return size;
    try {
        const req = createRequire(import.meta.url);
        let sharp;
        try {
            sharp = req('sharp');
        } catch {
            sharp = req(resolve(process.cwd(), '../node_modules/sharp'));
        }
        const buf = await sharp(filePath)
            .resize({ width: 2160, withoutEnlargement: true })
            .png({ compressionLevel: 9, palette: true, quality: 90, effort: 8 })
            .toBuffer();
        if (buf.length < size) {
            writeFileSync(filePath, buf);
            size = buf.length;
        }
        if (size > maxBytes) {
            const buf2 = await sharp(filePath)
                .resize({ width: 1440, withoutEnlargement: true })
                .png({ compressionLevel: 9, palette: true, quality: 88, effort: 8 })
                .toBuffer();
            writeFileSync(filePath, buf2);
            size = buf2.length;
        }
    } catch {
        if (process.platform === 'darwin') {
            spawnSync('sips', ['--resampleWidth', '1440', filePath], { stdio: 'ignore' });
            size = statSync(filePath).size;
        }
    }
    return size;
}

const configPath = join(WORK_DIR, 'pw-config.json');
writeFileSync(
    configPath,
    JSON.stringify({
        browser: {
            contextOptions: {
                viewport: { width: 1440, height: 900 },
                deviceScaleFactor: 2,
            },
        },
    }),
);

const shots = [];
async function recordShot(filename, description) {
    const outPath = join(OUT_DIR, filename);
    const bytes = await optimizePng(outPath);
    if (MIRROR_DIR) copyFileSync(outPath, join(MIRROR_DIR, filename));
    const kb = Math.round(bytes / 1024);
    shots.push({ filename, description, kb });
    console.log(`  ✔ ${filename} (${kb} KB) — ${description}`);
}

async function main() {
    console.log(`\n=== BizApps Accounting README Screenshot Capture (${BASE_URL}) ===`);
    console.log(`Output: ${OUT_DIR}\n`);

    try {
        try { pw('close'); } catch { /* ignore */ }

        // 1. Accounting & Financial Overview (/app/accounting)
        pw('open', `${BASE_URL}/app/accounting`, `--config=${configPath}`);
        pw('run-code', `async page => {
            await page.waitForSelector('text=Accounting & Financial Overview', { timeout: 35000 }).catch(() => {});
            await page.waitForTimeout(4500);
            ${shouldRun(1) ? `await page.screenshot({ path: '${join(OUT_DIR, '01-accounting-overview.png')}', scale: 'device', type: 'png' });` : ''}
        }`);
        if (shouldRun(1)) {
            assertZeroConsoleErrors('01-accounting-overview');
            await recordShot('01-accounting-overview.png', 'Accounting & Financial Overview — Subledger KPIs, Batch Stages & 6-Month Volume Chart');
        }

        // 2. Journal Entry Batches Workspace (Batches top nav tab)
        if (shouldRun(2) || shouldRun(3)) {
            pw('run-code', `async page => {
                await page.getByText('Batches', { exact: true }).first().click();
                await page.waitForSelector('text=Journal Entry Batches', { timeout: 20000 }).catch(() => {});
                await page.waitForTimeout(3500);
                ${shouldRun(2) ? `await page.screenshot({ path: '${join(OUT_DIR, '02-journal-entry-batches.png')}', scale: 'device', type: 'png' });` : ''}
            }`);
            if (shouldRun(2)) {
                assertZeroConsoleErrors('02-journal-entry-batches');
                await recordShot('02-journal-entry-batches.png', 'Journal Entry Batches — Multi-ERP Stage Control Center & Send Approved Batches');
            }
        }

        // 3. Build Batch & Live Netting Preview Modal
        if (shouldRun(3)) {
            pw('run-code', `async page => {
                const buildBtn = page.getByRole('button', { name: /Build Batch/i }).first();
                if (await buildBtn.isVisible().catch(() => false)) {
                    await buildBtn.click();
                    await page.waitForTimeout(2500);
                    // Open mj-dropdown[aria-label="Company"] and select International Cheese Federation HQ
                    const companyDd = page.locator('mj-dropdown[aria-label="Company"]').first();
                    if (await companyDd.isVisible().catch(() => false)) {
                        await companyDd.click();
                        await page.waitForTimeout(800);
                        const hqOpt = page.getByText(/International Cheese Federation HQ/i).last();
                        if (await hqOpt.isVisible().catch(() => false)) {
                            await hqOpt.click();
                            await page.waitForTimeout(2500);
                        }
                    }
                }
                await page.screenshot({ path: '${join(OUT_DIR, '03-build-batch-preview-modal.png')}', scale: 'device', type: 'png' });
                const closeBtn = page.locator('.mj-dialog-close, button[aria-label="Close"], button:has-text("Cancel")').last();
                if (await closeBtn.isVisible().catch(() => false)) {
                    await closeBtn.click({ force: true }).catch(() => {});
                } else {
                    await page.keyboard.press('Escape').catch(() => {});
                }
                await page.waitForTimeout(800);
            }`);
            assertZeroConsoleErrors('03-build-batch-preview-modal');
            await recordShot('03-build-batch-preview-modal.png', 'Build Batch Modal — Live Pending JE Candidate Selection & Netting Preview');
        }

        // 4. Periods & Month-End Close Cutoffs (Periods top nav tab)
        if (shouldRun(4)) {
            pw('goto', `${BASE_URL}/app/accounting`);
            pw('run-code', `async page => {
                await page.waitForSelector('text=Periods', { timeout: 25000 }).catch(() => {});
                await page.getByText('Periods', { exact: true }).first().click();
                await page.waitForSelector('text=International Cheese Federation HQ', { timeout: 20000 }).catch(() => {});
                await page.waitForTimeout(3500);
                await page.screenshot({ path: '${join(OUT_DIR, '04-periods-month-close.png')}', scale: 'device', type: 'png' });
            }`);
            assertZeroConsoleErrors('04-periods-month-close');
            await recordShot('04-periods-month-close.png', 'Periods & Month Close — Books Closed Through & Posting Start Date Cutoffs Across 3 ICF Entities');
        }

        // 5. Batch Detail Form (open a Posted / Failed ERP batch from Batches table)
        if (shouldRun(5)) {
            pw('run-code', `async page => {
                await page.getByText('Batches', { exact: true }).first().click();
                await page.waitForTimeout(2500);
                // Click the Approved or Posted ICF-HQ batch row to open the custom Batch form panel
                const batchRow = page.getByText(/BATCH-000004|BATCH-000001/i).first();
                if (await batchRow.isVisible().catch(() => false)) {
                    await batchRow.click();
                    await page.waitForTimeout(4000);
                }
                await page.screenshot({ path: '${join(OUT_DIR, '05-batch-detail-and-summary-je.png')}', scale: 'device', type: 'png' });
            }`);
            assertZeroConsoleErrors('05-batch-detail-and-summary-je');
            await recordShot('05-batch-detail-and-summary-je.png', 'ERP Posting Batch Detail — Consolidated Summary JE, Approval Trail & Dispatch Controls');
        }

        // 6. Balanced Journal Entry Detail Form (drill straight from Batch Member Journal Entries table!)
        if (shouldRun(6)) {
            pw('run-code', `async page => {
                // If running standalone (--only 6), open BATCH-000004 first
                const memberHeader = page.getByText('Member Journal Entries').first();
                if (!(await memberHeader.isVisible().catch(() => false))) {
                    await page.getByText('Batches', { exact: true }).first().click();
                    await page.waitForTimeout(2500);
                    await page.getByText(/BATCH-000004|BATCH-000001/i).first().click();
                    await page.waitForTimeout(4000);
                }
                const jeLink = page.getByText(/JE-ICF-HQ-2026-000009|JE-ICF-HQ-2026-/i).first();
                if (await jeLink.isVisible().catch(() => false)) {
                    await jeLink.scrollIntoViewIfNeeded().catch(() => {});
                    await jeLink.click({ force: true });
                    await page.waitForTimeout(5000);
                }
                await page.screenshot({ path: '${join(OUT_DIR, '06-journal-entry-detail-form.png')}', scale: 'device', type: 'png' });
            }`);
            assertZeroConsoleErrors('06-journal-entry-detail-form');
            await recordShot('06-journal-entry-detail-form.png', 'Balanced Journal Entry Detail — Multi-Line Debits/Credits, Analytical Dimensions & Audit Trail');
        }

        // 7. Chief of Staff AI Accounting & Close-Readiness Copilot (/app/chat)
        if (!SKIP_CHAT_LLM && shouldRun(7)) {
            pw('goto', `${BASE_URL}/app/chat`);
            pw('run-code', `async page => {
                await page.waitForTimeout(4500);
                const textarea = page.locator('textarea, [contenteditable="true"]').first();
                if (await textarea.isVisible().catch(() => false)) {
                    await textarea.click();
                    await textarea.fill('Give me an executive close-readiness briefing for the International Cheese Federation (ICF) companies right now without asking follow-up questions. List open finance exceptions, ERP journal entry batches that are pending, approved, or failed, any high-risk anomaly journal entries, and upcoming tax liabilities.');
                    await page.waitForTimeout(400);
                    await textarea.press('Control+Enter').catch(() => {});
                    await page.waitForTimeout(300);
                    const val = await textarea.inputValue().catch(() => '');
                    if (val.length > 10) await textarea.press('Enter');
                    await page.waitForTimeout(4000);
                    await page.waitForFunction(() => {
                        const txt = document.body.innerText || '';
                        const working = txt.includes('The agent is working') || txt.includes('thinking through');
                        const grounded = (txt.includes('Hokkaido') || txt.includes('NetSuite') || txt.includes('Wisconsin') || txt.includes('ICF-HQ') || txt.includes('Finance Exception')) && txt.length > 600;
                        return !working && grounded;
                    }, undefined, { timeout: 120000 }).catch(() => {});
                    await page.waitForTimeout(2500);
                }
                await page.screenshot({ path: '${join(OUT_DIR, '07-chief-of-staff-accounting-copilot.png')}', scale: 'device', type: 'png' });
            }`);
            assertZeroConsoleErrors('07-chief-of-staff-accounting-copilot');
            await recordShot('07-chief-of-staff-accounting-copilot.png', 'Chief of Staff AI Accounting Copilot — Grounded ICF Close-Readiness Briefing');
        }

        console.log(`\nPASS — Captured ${shots.length} marketing screenshots (0 console errors).\n`);
    } finally {
        try { pw('close'); } catch { /* ignore */ }
    }
}

main().catch((err) => {
    console.error('\n[screenshots:refresh] FAILED:', err);
    process.exit(1);
});
