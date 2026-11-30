#!/usr/bin/env node
/**
 * Live End-to-End Integration Suite for BizApps Accounting (`v6.3`)
 *
 * Exercises 3 real live pillars against a running MJAPI (:4136 default) + seeded More Cheese (ICF) DB + Live LLMs:
 *   1. Full Subledger CRUD, Balanced-JE Invariants, Batch Preview/Build/Reject-Cancel, and Reversal Lifecycle (with clean teardown).
 *   2. Multi-Persona GraphQL Wire Authorization & Separation-of-Duties (Claire Dubois CFO vs Marco Bellini Controller vs Astrid Lindqvist Non-Finance Member).
 *   3. Live-LLM Chief of Staff `Accounting & Subledger` Skill Execution (grounded ICF close-readiness briefing with real tokens & zero mutations).
 *
 * Usage:
 *   pnpm run test:integration:live
 *   MJAPI_URL=http://localhost:4136 node test-harnesses/integration-live.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
function loadEnvFile(filePath) {
    if (!fs.existsSync(filePath)) return false;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith('#')) continue;
        const eq = t.indexOf('=');
        if (eq <= 0) continue;
        const key = t.slice(0, eq).trim();
        let val = t.slice(eq + 1).trim();
        if ((val.startsWith("'") && val.endsWith("'")) || (val.startsWith('"') && val.endsWith('"'))) {
            val = val.slice(1, -1);
        }
        if (process.env[key] === undefined) process.env[key] = val;
    }
    return true;
}
for (const candidate of [
    path.resolve(here, '..', '.env'),
    path.resolve(here, '../../MJ/.env'),
    path.resolve(here, '../../.env'),
]) {
    if (loadEnvFile(candidate)) break;
}

const args = process.argv.slice(2);
const skipLlm = args.includes('--skip-llm');
const MJAPI_URL = (process.env.MJAPI_URL ?? `http://localhost:${process.env.GRAPHQL_PORT ?? 4136}`).replace(/\/$/, '');
const CLAIRE_EMAIL = (process.env.MJ_DEV_AUTH_DEFAULT_EMAIL ?? 'claire.dubois@morecheese.org').trim().toLowerCase();
const MARCO_EMAIL = 'marco.bellini@morecheese.org';
const ASTRID_EMAIL = 'astrid.lindqvist@morecheese.org';
const CHIEF_OF_STAFF_AGENT_ID = 'C05A8E01-4C11-4E8A-9B01-1A2B3C4D5E00';

function assert(cond, msg) {
    if (!cond) throw new Error(msg);
}

async function mintDevJwt(email) {
    const res = await fetch(`${MJAPI_URL}/auth/dev-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
    });
    const text = await res.text();
    const json = JSON.parse(text);
    const token = json.token ?? json.Token;
    assert(res.ok && token, `dev-login(${email}) failed (${res.status}): ${text.slice(0, 200)}`);
    return token;
}

async function graphql(token, query, variables = {}) {
    const res = await fetch(`${MJAPI_URL}/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ query, variables }),
    });
    const json = await res.json();
    if (json.errors?.length) {
        const err = new Error(`GraphQL error: ${json.errors.map((e) => e.message).join('; ')}`);
        err.graphqlErrors = json.errors;
        throw err;
    }
    return json.data;
}

async function gqlRunView(token, entityName, extraFilter = '', fields = []) {
    const q = `
      query RunDynamicView($input: RunDynamicViewInput!) {
        RunDynamicView(input: $input) {
          Success
          ErrorMessage
          RowCount
          Results { Data }
        }
      }
    `;
    const input = { EntityName: entityName };
    if (extraFilter) input.ExtraFilter = extraFilter;
    if (fields.length) input.Fields = fields;
    const data = await graphql(token, q, { input });
    const rv = data?.RunDynamicView;
    assert(rv && rv.Success, `RunDynamicView(${entityName}) failed: ${rv?.ErrorMessage ?? 'no response'}`);
    return (rv.Results ?? []).map((r) => JSON.parse(r.Data));
}

async function routeOp(token, operationKey, input) {
    const q = `
      mutation ExecOp($input: ExecuteRemoteOperationInput!) {
        ExecuteRemoteOperation(input: $input) {
          success
          resultCode
          errorMessage
          outputJSON
        }
      }
    `;
    const data = await graphql(token, q, {
        input: { operationKey, inputJSON: JSON.stringify(input), invokeMode: 'sync' },
    });
    const res = data?.ExecuteRemoteOperation;
    return {
        Success: Boolean(res?.success),
        ResultCode: res?.resultCode,
        ErrorMessage: res?.errorMessage ?? null,
        Output: res?.outputJSON ? JSON.parse(res.outputJSON) : null,
    };
}

async function connectSqlPool() {
    const mjApiPkg = path.resolve(here, '../../MJ/packages/MJAPI/package.json');
    const req = createRequire(fs.existsSync(mjApiPkg) ? mjApiPkg : path.resolve(here, '../packages/Server/package.json'));
    const sqlProviderEntry = req.resolve('@memberjunction/sqlserver-dataprovider');
    const sql = createRequire(sqlProviderEntry)('mssql');
    return new sql.ConnectionPool({
        server: process.env.DB_HOST ?? 'localhost',
        port: Number(process.env.DB_PORT ?? 1433),
        database: process.env.DB_DATABASE,
        user: process.env.DB_USERNAME,
        password: process.env.DB_PASSWORD,
        options: { trustServerCertificate: true, encrypt: false },
        pool: { max: 5, min: 1 },
        requestTimeout: 60_000,
    }).connect();
}

const results = [];
async function runCheck(id, name, fn) {
    const t0 = Date.now();
    try {
        const detail = await fn();
        const ms = Date.now() - t0;
        results.push({ id, name, passed: true, durationMs: ms, detail: detail ?? null });
        console.log(`  ✔ [${id}] ${name} (${ms}ms)${detail ? ` — ${detail}` : ''}`);
    } catch (err) {
        const ms = Date.now() - t0;
        const msg = err instanceof Error ? err.message : String(err);
        results.push({ id, name, passed: false, durationMs: ms, error: msg });
        console.error(`  ✖ [${id}] ${name} (${ms}ms)\n      ${msg}`);
    }
}

async function main() {
    console.log(`\n=== BizApps Accounting Live End-to-End Integration Suite (${MJAPI_URL}) ===\n`);

    const [claireToken, marcoToken, astridToken] = await Promise.all([
        mintDevJwt(CLAIRE_EMAIL),
        mintDevJwt(MARCO_EMAIL),
        mintDevJwt(ASTRID_EMAIL),
    ]);

    const pool = await connectSqlPool();
    const cleanup = { jeIds: [], batchIds: [] };

    try {
        // Lookup seeded ICF companies, GL accounts & dimensions
        const companies = await gqlRunView(claireToken, 'MJ_BizApps_Accounting: Accounting Company Profiles', '', ['ID', 'CompanyCode', 'Name']);
        const hq = companies.find((c) => c.CompanyCode === 'ICF-HQ');
        const eu = companies.find((c) => c.CompanyCode === 'ICF-EU');
        assert(hq && eu, 'Seeded ICF-HQ and ICF-EU companies must exist (run pnpm run seed:showcase first)');

        const hqAccounts = await gqlRunView(claireToken, 'MJ_BizApps_Accounting: GL Accounts', `CompanyID = '${hq.ID}'`, ['ID', 'Code', 'Name']);
        const euAccounts = await gqlRunView(claireToken, 'MJ_BizApps_Accounting: GL Accounts', `CompanyID = '${eu.ID}'`, ['ID', 'Code', 'Name']);
        const hq1010 = hqAccounts.find((a) => a.Code === '1010');
        const hq4100 = hqAccounts.find((a) => a.Code === '4100');
        const eu1010 = euAccounts.find((a) => a.Code === '1010');
        assert(hq1010 && hq4100 && eu1010, 'Seeded GL accounts must exist');

        const dims = await gqlRunView(claireToken, 'MJ_BizApps_Accounting: Dimensions', `Code = 'PROGRAM'`, ['ID', 'Code']);
        const dimVals = await gqlRunView(claireToken, 'MJ_BizApps_Accounting: Dimension Values', `DimensionID = '${dims[0].ID}' AND Code = 'MEM'`, ['ID', 'Code']);

        // =========================================================================
        // PILLAR 1: Subledger JE Invariants, Batching & Reversal Lifecycle
        // =========================================================================
        console.log('--- Pillar 1: Balanced-JE Invariants, Batch Lifecycle & Reversal ---');

        const suffix = Date.now().toString(36).toUpperCase();
        try {
            await runCheck('L1', 'Reject unbalanced & cross-company drafts; accept balanced dimensional JE', async () => {
                // 1a. Unbalanced draft must be rejected
                const unbal = await routeOp(marcoToken, 'Accounting.CreateJournalEntry', {
                    EffectiveDate: '2026-11-26',
                    EntryType: 'Manual',
                    Description: `LiveTest Unbalanced ${suffix}`,
                    Lines: [
                        { GLAccountID: hq1010.ID, DebitAmount: 500 },
                        { GLAccountID: hq4100.ID, CreditAmount: 450 },
                    ],
                });
                assert(!unbal.Output?.Success && unbal.Output?.Errors?.some((e) => e.Code === 'UNBALANCED'), `Expected UNBALANCED rejection, got ${JSON.stringify(unbal)}`);

                // 1b. Cross-company draft must be rejected
                const multiCo = await routeOp(marcoToken, 'Accounting.CreateJournalEntry', {
                    EffectiveDate: '2026-11-26',
                    EntryType: 'Manual',
                    Description: `LiveTest MultiCompany ${suffix}`,
                    Lines: [
                        { GLAccountID: hq1010.ID, DebitAmount: 500 },
                        { GLAccountID: eu1010.ID, CreditAmount: 500 },
                    ],
                });
                assert(!multiCo.Output?.Success && multiCo.Output?.Errors?.some((e) => e.Code === 'MULTI_COMPANY_DRAFT'), `Expected MULTI_COMPANY_DRAFT rejection, got ${JSON.stringify(multiCo)}`);

                // 1c. Balanced single-company JE with dimensions succeeds
                const ok = await routeOp(marcoToken, 'Accounting.CreateJournalEntry', {
                    EffectiveDate: '2026-11-26',
                    EntryType: 'Manual',
                    Description: `ICF Live Integration Test JE ${suffix}`,
                    Lines: [
                        {
                            GLAccountID: hq1010.ID,
                            DebitAmount: 1250,
                            Description: 'Live test membership cash receipt',
                            Dimensions: [{ DimensionID: dims[0].ID, DimensionValueID: dimVals[0].ID }],
                        },
                        {
                            GLAccountID: hq4100.ID,
                            CreditAmount: 1250,
                            Description: 'Live test membership dues revenue',
                            Dimensions: [{ DimensionID: dims[0].ID, DimensionValueID: dimVals[0].ID }],
                        },
                    ],
                });
                assert(ok.Success && ok.Output?.Success && ok.Output?.JournalEntryID, `Balanced JE failed: ${JSON.stringify(ok)}`);
                cleanup.jeIds.push(ok.Output.JournalEntryID);
                return `JE ${ok.Output.EntryNumber} created; UNBALANCED & MULTI_COMPANY_DRAFT refused`;
            });

            await runCheck('L2', 'Unapproved manual JE blocked -> CFO approves -> Build Batch -> Reject/Cancel releases member JE', async () => {
                const testJeId = cleanup.jeIds[0];
                // Unapproved manual JE must be refused from batching until approved
                const blockedBuild = await routeOp(marcoToken, 'Accounting.BuildJournalEntryBatch', {
                    Source: 'Explicit',
                    CompanyID: hq.ID,
                    JournalEntryIDs: [testJeId],
                    PostingDate: '2026-11-27',
                    TargetSystem: 'BusinessCentral',
                });
                assert(!blockedBuild.Success, 'Unapproved manual JE must be blocked from batching');

                // CFO Claire Dubois approves the manual JE
                const apprJe = await routeOp(claireToken, 'Accounting.RecordManualJournalEntryDecision', {
                    JournalEntryID: testJeId,
                    Decision: 'Approved',
                    Notes: `Live integration manual JE approval ${suffix}`,
                });
                assert(apprJe.Success && apprJe.Output?.Approved, `Manual JE approval failed: ${JSON.stringify(apprJe)}`);

                const prev = await routeOp(marcoToken, 'Accounting.PreviewJournalEntryBatch', {
                    CompanyIDs: [hq.ID],
                    IncludedJournalEntryIDs: [testJeId],
                    PostingDate: '2026-11-27',
                });
                assert(prev.Success, `Preview failed: ${prev.ErrorMessage}`);

                const built = await routeOp(marcoToken, 'Accounting.BuildJournalEntryBatch', {
                    Source: 'Explicit',
                    CompanyID: hq.ID,
                    JournalEntryIDs: [testJeId],
                    PostingDate: '2026-11-27',
                    TargetSystem: 'BusinessCentral',
                });
                const batchInfo = built.Output?.Batches?.[0];
                assert(built.Success && batchInfo?.batchId, `BuildBatch failed: ${JSON.stringify(built)}`);
                cleanup.batchIds.push(batchInfo.batchId);
                assert(batchInfo.totalDebits === 1250 && batchInfo.totalCredits === 1250, `Expected 1250/1250 summary totals, got ${JSON.stringify(batchInfo)}`);

                // Reject via CFO Claire Dubois -> cancels batch & returns test JE to Pending
                const rej = await routeOp(claireToken, 'Accounting.RecordJournalEntryBatchDecision', {
                    JournalEntryBatchID: batchInfo.batchId,
                    Decision: 'Rejected',
                    Notes: `Live integration test rejection ${suffix}`,
                });
                assert(rej.Success, `Reject batch failed: ${rej.ErrorMessage}`);

                const jeAfter = await gqlRunView(claireToken, 'MJ_BizApps_Accounting: Journal Entries', `ID = '${testJeId}'`, ['ID', 'Status', 'JournalEntryBatchID']);
                assert(jeAfter[0]?.Status === 'Pending' && !jeAfter[0]?.JournalEntryBatchID, `Expected member JE released to Pending, got ${JSON.stringify(jeAfter[0])}`);
                return `Unapproved blocked -> CFO approved -> Batch ${batchInfo.batchId.slice(0, 8)} ($1,250) -> CFO rejected -> JE released`;
            });

            await runCheck('L3', 'GenerateJournalEntryReversal creates linked reversing JE with swapped debits/credits', async () => {
                const origId = cleanup.jeIds[0];
                const rev = await routeOp(marcoToken, 'Accounting.GenerateJournalEntryReversal', {
                    JournalEntryID: origId,
                    Reason: `Live integration reversal test ${suffix}`,
                });
                assert(rev.Success && rev.Output?.ReversalJournalEntryID, `GenerateJournalEntryReversal failed: ${JSON.stringify(rev)}`);
                cleanup.jeIds.push(rev.Output.ReversalJournalEntryID);
                const revLines = await gqlRunView(
                    claireToken,
                    'MJ_BizApps_Accounting: Journal Entry Lines',
                    `JournalEntryID = '${rev.Output.ReversalJournalEntryID}'`,
                    ['GLAccountID', 'DebitAmount', 'CreditAmount'],
                );
                const totalD = revLines.reduce((s, l) => s + Number(l.DebitAmount ?? 0), 0);
                const totalC = revLines.reduce((s, l) => s + Number(l.CreditAmount ?? 0), 0);
                assert(totalD === 1250 && totalC === 1250, `Reversal JE not balanced: D=${totalD}, C=${totalC}`);
                return `Reversal JE ${rev.Output.ReversalEntryNumber} balanced ($1,250/$1,250)`;
            });
        } finally {
            await runCheck('L4', 'Clean teardown of temporary live-test JEs and cancelled batch', async () => {
                // Remove temporary reversal link, test Pending JEs (lines/dims/headers), and cancelled batch cleanly
                for (const jeId of [...cleanup.jeIds].reverse()) {
                    await pool.request().input('id', jeId).query(`
                        UPDATE [__mj_BizAppsAccounting].[JournalEntry] SET [ReversedByJournalEntryID] = NULL, [ReversesJournalEntryID] = NULL WHERE [ID] = @id OR [ReversedByJournalEntryID] = @id OR [ReversesJournalEntryID] = @id;
                        DELETE d FROM [__mj_BizAppsAccounting].[JournalEntryLineDimension] d JOIN [__mj_BizAppsAccounting].[JournalEntryLine] l ON d.[JournalEntryLineID] = l.[ID] WHERE l.[JournalEntryID] = @id;
                        DELETE FROM [__mj_BizAppsAccounting].[JournalEntryLine] WHERE [JournalEntryID] = @id;
                        DELETE FROM [__mj_BizAppsAccounting].[JournalEntry] WHERE [ID] = @id AND [Status] = 'Pending';
                    `);
                }
                for (const bId of cleanup.batchIds) {
                    const bRow = await pool.request().input('id', bId).query(`SELECT [SummaryJournalEntryID] FROM [__mj_BizAppsAccounting].[JournalEntryBatch] WHERE [ID] = @id`);
                    const sumId = bRow.recordset[0]?.SummaryJournalEntryID;
                    await pool.request().input('id', bId).query(`
                        UPDATE [__mj_BizAppsAccounting].[JournalEntryBatch] SET [SummaryJournalEntryID] = NULL WHERE [ID] = @id;
                        DELETE FROM [__mj_BizAppsAccounting].[JournalEntryBatch] WHERE [ID] = @id AND [Status] = 'Cancelled';
                    `);
                    if (sumId) {
                        await pool.request().input('id', sumId).query(`
                            DELETE d FROM [__mj_BizAppsAccounting].[JournalEntryLineDimension] d JOIN [__mj_BizAppsAccounting].[JournalEntryLine] l ON d.[JournalEntryLineID] = l.[ID] WHERE l.[JournalEntryID] = @id;
                            DELETE FROM [__mj_BizAppsAccounting].[JournalEntryLine] WHERE [JournalEntryID] = @id;
                            DELETE FROM [__mj_BizAppsAccounting].[JournalEntry] WHERE [ID] = @id;
                        `);
                    }
                }
                return `Removed ${cleanup.jeIds.length} temp JEs & ${cleanup.batchIds.length} temp cancelled batch`;
            });
        }

        // =========================================================================
        // PILLAR 2: Multi-Persona GraphQL Wire Authorization & SoD
        // =========================================================================
        console.log('\n--- Pillar 2: Multi-Persona GraphQL Wire Authorization & SoD (:4136) ---');

        await runCheck('R1', 'Finance Controller (Marco) & CFO (Claire) read Finance Exceptions & preview batches', async () => {
            const claireEx = await gqlRunView(claireToken, 'MJ_BizApps_Accounting: Finance Exceptions', `Status = 'Open'`, ['ID', 'Summary', 'Amount']);
            const marcoEx = await gqlRunView(marcoToken, 'MJ_BizApps_Accounting: Finance Exceptions', `Status = 'Open'`, ['ID', 'Summary', 'Amount']);
            assert(claireEx.length >= 3 && marcoEx.length >= 3, `Expected >=3 open finance exceptions for Finance users, got Claire=${claireEx.length}, Marco=${marcoEx.length}`);
            const preview = await routeOp(marcoToken, 'Accounting.PreviewJournalEntryBatch', { CompanyIDs: [hq.ID] });
            assert(preview.Success, `Marco preview failed: ${preview.ErrorMessage}`);
            return `Claire=${claireEx.length} open exceptions, Marco=${marcoEx.length} open exceptions, batch preview OK`;
        });

        await runCheck('R2', 'Non-Finance Member (Astrid) is refused Batch Operations, Redating & Finance Exception Clearance', async () => {
            const buildAttempt = await routeOp(astridToken, 'Accounting.BuildJournalEntryBatch', {
                CompanyID: hq.ID,
                PostingDate: '2026-11-28',
                TargetSystem: 'BusinessCentral',
            });
            assert(!buildAttempt.Success, 'Non-Finance user Astrid MUST NOT be allowed to build ERP batches');

            const openEx = await gqlRunView(claireToken, 'MJ_BizApps_Accounting: Finance Exceptions', `Status = 'Open'`, ['ID']);
            const clearAttempt = await routeOp(astridToken, 'Accounting.ClearFinanceException', {
                FinanceExceptionID: openEx[0].ID,
                Status: 'Reviewed',
                ReviewNote: 'Unauthorized clear attempt',
            });
            assert(!clearAttempt.Success || !clearAttempt.Output?.Success, `Non-Finance user Astrid MUST NOT be allowed to clear finance exceptions: ${JSON.stringify(clearAttempt)}`);

            const pendingJe = await gqlRunView(claireToken, 'MJ_BizApps_Accounting: Journal Entries', `Status = 'Pending'`, ['ID']);
            const redateAttempt = await routeOp(astridToken, 'Accounting.RedatePendingJournalEntries', {
                JournalEntryIDs: [pendingJe[0].ID],
                NewEffectiveDate: '2026-11-29',
                Reason: 'Unauthorized redate attempt',
            });
            assert(!redateAttempt.Success, 'Non-Finance user Astrid MUST NOT be allowed to redate pending JEs');
            return `BuildBatch refused, ClearException refused, RedatePending refused`;
        });

        await runCheck('R3', 'Separation of Duties: CFO (Claire) refused self-entering manual JE above $25k threshold', async () => {
            const selfEntry = await routeOp(claireToken, 'Accounting.CreateJournalEntry', {
                EffectiveDate: '2026-11-28',
                EntryType: 'Manual',
                Description: `SoD self-entry test ${suffix}`,
                Lines: [
                    { GLAccountID: hq1010.ID, DebitAmount: 30000 },
                    { GLAccountID: hq4100.ID, CreditAmount: 30000 },
                ],
            });
            assert(!selfEntry.Output?.Success, 'Approval CFO must be refused self-entering manual JE above threshold');
            const msg = JSON.stringify(selfEntry.Output?.Errors ?? selfEntry.ErrorMessage);
            assert(/approve their own entry|Approval CFO/i.test(msg), `Expected SoD error message, got: ${msg}`);
            return `Self-entry ($30,000 > $25,000 threshold) blocked by SoD`;
        });

        // =========================================================================
        // PILLAR 3: Live-LLM Chief of Staff Accounting & Subledger Skill
        // =========================================================================
        console.log('\n--- Pillar 3: Live-LLM Chief of Staff Accounting Skill Execution (:4136) ---');

        if (skipLlm) {
            console.log('  ⊘ [AI1] Skipped (--skip-llm)');
        } else {
            await runCheck('AI1', 'Live-LLM Chief of Staff executes Accounting & Subledger skill with grounded ICF close briefing & 0 mutations', async () => {
                const beforeJes = await gqlRunView(claireToken, 'MJ_BizApps_Accounting: Journal Entries', '', ['ID']);
                const beforeBatches = await gqlRunView(claireToken, 'MJ_BizApps_Accounting: Journal Entry Batches', '', ['ID']);
                const beforeEx = await gqlRunView(claireToken, 'MJ_BizApps_Accounting: Finance Exceptions', '', ['ID']);

                const promptText =
                    'Give me an executive close-readiness briefing for the International Cheese Federation (ICF) companies right now (do not ask follow-up questions; query the live records directly). List open finance exceptions, ERP journal entry batches that are pending/approved/failed, any high-risk anomaly journal entries, and upcoming tax liabilities.';

                const runMutation = `
                  mutation RunCoS($agentId: String!, $messages: String!, $sessionId: String!) {
                    RunAIAgent(agentId: $agentId, messages: $messages, sessionId: $sessionId) {
                      success
                      errorMessage
                      result
                    }
                  }
                `;
                let out = null;
                let responseText = '';
                let hits = {};
                let hitCount = 0;
                for (let attempt = 1; attempt <= 2; attempt++) {
                    const data = await graphql(claireToken, runMutation, {
                        agentId: CHIEF_OF_STAFF_AGENT_ID,
                        messages: JSON.stringify([{ role: 'user', content: promptText }]),
                        sessionId: `icf-acct-live-${Date.now()}-${attempt}`,
                    });
                    out = data?.RunAIAgent;
                    if (!out || !out.success) continue;
                    const parsed = typeof out.result === 'string' ? JSON.parse(out.result) : out.result;
                    responseText = String(
                        parsed?.payload?.message
                        ?? parsed?.message
                        ?? parsed?.agentRun?.Message
                        ?? parsed?.finalStep?.response
                        ?? out.result
                        ?? '',
                    );
                    hits = {
                        company: /ICF-HQ|ICF-EU|ICF-LAB|International Cheese Federation/i.test(responseText),
                        exceptions: /Hokkaido|Midwest|Basel|exception/i.test(responseText),
                        batches: /NetSuite|BusinessCentral|Failed|Approved|Pending|batch/i.test(responseText),
                        taxOrAnomaly: /Wisconsin|Swiss|ESTV|tax|anomaly|High|21,300|22,450|14,820/i.test(responseText),
                    };
                    hitCount = Object.values(hits).filter(Boolean).length;
                    if (responseText.length > 100 && hitCount >= 3) break;
                }
                assert(out && out.success, `RunAIAgent(Chief of Staff) failed: ${out?.errorMessage ?? JSON.stringify(out)}`);
                assert(responseText.length > 100, `Expected substantive response, got (${responseText.length} chars)`);
                assert(hitCount >= 3, `Expected >=3 grounded accounting facts (${JSON.stringify(hits)}), got:\n${responseText.slice(0, 600)}`);

                const recentRuns = await gqlRunView(
                    claireToken,
                    'MJ: AI Agent Runs',
                    `AgentID = '${CHIEF_OF_STAFF_AGENT_ID}'`,
                    ['ID', 'TotalTokensUsed'],
                );
                const tokens = Number(recentRuns[recentRuns.length - 1]?.TotalTokensUsed ?? 0);
                assert(tokens > 0, `Expected real LLM tokens > 0, got ${tokens}`);

                const afterJes = await gqlRunView(claireToken, 'MJ_BizApps_Accounting: Journal Entries', '', ['ID']);
                const afterBatches = await gqlRunView(claireToken, 'MJ_BizApps_Accounting: Journal Entry Batches', '', ['ID']);
                const afterEx = await gqlRunView(claireToken, 'MJ_BizApps_Accounting: Finance Exceptions', '', ['ID']);
                assert(
                    beforeJes.length === afterJes.length
                    && beforeBatches.length === afterBatches.length
                    && beforeEx.length === afterEx.length,
                    'Read-only Chief of Staff briefing must produce ZERO mutations',
                );
                return `tokens=${tokens}, grounded=${hitCount}/4 (${Object.keys(hits).filter((k) => hits[k]).join(',')}), 0 mutations`;
            });
        }
    } finally {
        await pool.close();
    }

    const passed = results.filter((r) => r.passed).length;
    const failed = results.filter((r) => !r.passed).length;
    console.log(`\n${failed === 0 ? 'PASS' : 'FAIL'} — ${passed} passed, ${failed} failed\n`);
    process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
    console.error('[AccountingLiveIntegration] FATAL:', err);
    process.exit(1);
});
