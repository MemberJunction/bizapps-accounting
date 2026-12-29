#!/usr/bin/env node
/**
 * International Cheese Federation (ICF) — "More Cheese" Accounting Showcase Seeder
 *
 * Idempotently seeds a rich, executive-demo-ready AR subledger & ERP batching world
 * across three International Cheese Federation legal entities:
 *   - ICF-HQ  (International Cheese Federation HQ, USD, Business Central)
 *   - ICF-EU  (ICF European Appellation Guild GmbH, EUR -> USD, NetSuite)
 *   - ICF-LAB (ICF Sensory & Accreditation Labs LLC, USD, QuickBooks)
 *
 * Usage:
 *   pnpm run seed:showcase
 *   node scripts/seed-more-cheese-accounting.mjs
 *   node scripts/seed-more-cheese-accounting.mjs --presenter claire.dubois@morecheese.org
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

const serverReq = createRequire(path.resolve(here, '../packages/Server/package.json'));
const mjApiPkg = path.resolve(here, '../../MJ/packages/MJAPI/package.json');
const mjReq = fs.existsSync(mjApiPkg) ? createRequire(mjApiPkg) : serverReq;
async function importPkg(specifier, fromReq = serverReq) {
    try {
        return await import(specifier);
    } catch {
        const resolved = fromReq.resolve(specifier);
        return await import(pathToFileURL(resolved).href);
    }
}

const args = process.argv.slice(2);
const argVal = (flag) => {
    const idx = args.indexOf(flag);
    return idx >= 0 && idx + 1 < args.length ? args[idx + 1] : null;
};

const PRESENTER_EMAIL = (
    argVal('--presenter')
    ?? process.env.MJ_DEV_AUTH_DEFAULT_EMAIL
    ?? 'claire.dubois@morecheese.org'
).trim().toLowerCase();
const MJAPI_URL = (process.env.MJAPI_URL ?? `http://localhost:${process.env.GRAPHQL_PORT ?? 4136}`).replace(/\/$/, '');
const CORE_SCHEMA = process.env.MJ_CORE_SCHEMA || '__mj';

const log = (msg) => console.log(`[ICF-Accounting-Seed] ${msg}`);
const q = (v) => String(v ?? '').replace(/'/g, "''");

// ── GraphQL helper against running MJAPI for remote ops & batching ─────────────
async function mintDevJwt(email) {
    const res = await fetch(`${MJAPI_URL}/auth/dev-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
    });
    const text = await res.text();
    let json;
    try {
        json = JSON.parse(text);
    } catch {
        throw new Error(`dev-login(${email}) returned non-JSON (${res.status}): ${text.slice(0, 200)}`);
    }
    const token = json.token ?? json.Token;
    if (!res.ok || !token) {
        throw new Error(`dev-login(${email}) failed (${res.status}): ${json.error ?? text.slice(0, 200)}`);
    }
    return token;
}

async function gql(token, query, variables = {}) {
    const res = await fetch(`${MJAPI_URL}/`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ query, variables }),
    });
    const json = await res.json();
    if (json.errors?.length) {
        throw new Error(`GraphQL error: ${json.errors.map((e) => e.message).join('; ')}`);
    }
    return json.data;
}

async function routeOp(token, operationKey, input) {
    const query = `
      mutation ExecOp($input: ExecuteRemoteOperationInput!) {
        ExecuteRemoteOperation(input: $input) {
          success
          resultCode
          errorMessage
          outputJSON
        }
      }
    `;
    const data = await gql(token, query, {
        input: { operationKey, inputJSON: JSON.stringify(input), invokeMode: 'sync' },
    });
    const res = data?.ExecuteRemoteOperation;
    if (!res) throw new Error(`RemoteOp ${operationKey} returned empty response`);
    return {
        Success: res.success,
        ResultCode: res.resultCode,
        ErrorMessage: res.errorMessage,
        Output: res.outputJSON ? JSON.parse(res.outputJSON) : null,
    };
}

// ── SQLServerDataProvider connection ───────────────────────────────────────────
async function connect() {
    const { LoadBizAppsCommonServer } = await importPkg('@mj-biz-apps/common-server', mjReq);
    const { LoadBizAppsTasksServer } = await importPkg('@mj-biz-apps/tasks-server', mjReq);
    const { LoadBizAppsAccountingServer } = await import(pathToFileURL(path.resolve(here, '../packages/Server/dist/index.js')).href);
    LoadBizAppsCommonServer();
    LoadBizAppsTasksServer();
    LoadBizAppsAccountingServer();

    const sqlProviderEntry = mjReq.resolve('@memberjunction/sqlserver-dataprovider');
    const sql = createRequire(sqlProviderEntry)('mssql');
    const pool = await new sql.ConnectionPool({
        server: process.env.DB_HOST ?? 'localhost',
        port: Number(process.env.DB_PORT ?? 1433),
        database: process.env.DB_DATABASE,
        user: process.env.DB_USERNAME,
        password: process.env.DB_PASSWORD,
        options: { trustServerCertificate: true, encrypt: false },
        pool: { max: 10, min: 1 },
        requestTimeout: 60_000,
    }).connect();

    const { setupSQLServerClient, SQLServerProviderConfigData, UserCache } = await importPkg('@memberjunction/sqlserver-dataprovider', mjReq);
    const provider = await setupSQLServerClient(new SQLServerProviderConfigData(pool, CORE_SCHEMA));
    await UserCache.Instance.Refresh(provider);
    return { provider, pool, UserCache, users: UserCache.Users, close: () => pool.close() };
}

async function main() {
    const runtime = await connect();
    try {
        const { CompositeKey, RunView } = await importPkg('@memberjunction/core', mjReq);
        const { UserCache } = runtime;
        const provider = runtime.provider;
        const rv = RunView.FromMetadataProvider(provider);

        const sysUser =
            runtime.users.find((u) => u.Type?.toLowerCase() === 'owner')
            ?? runtime.users[0];
        if (!sysUser) throw new Error('No Owner/System user in UserCache');

        async function findRows(entityName, extraFilter = '', fields = undefined, orderBy = undefined) {
            const r = await rv.RunView(
                { EntityName: entityName, ExtraFilter: extraFilter || undefined, Fields: fields, OrderBy: orderBy, ResultType: 'simple' },
                sysUser,
            );
            if (!r.Success) throw new Error(`RunView(${entityName}) failed: ${r.ErrorMessage}`);
            return r.Results ?? [];
        }

        async function findOne(entityName, extraFilter, fields = ['ID']) {
            const rows = await findRows(entityName, extraFilter, fields);
            return rows[0] ?? null;
        }

        async function loadById(entity, id) {
            const key = new CompositeKey();
            key.KeyValuePairs.push({ FieldName: 'ID', Value: id });
            return entity.InnerLoad(key);
        }

        async function requireSave(entity, label) {
            const ok = await entity.Save();
            if (!ok) {
                throw new Error(`Save(${label}) failed: ${entity.LatestResult?.CompleteMessage ?? entity.LatestResult?.Message ?? 'unknown'}`);
            }
        }

        // 1. Ensure ICF personas exist (Claire Dubois presenter, Marco Bellini controller, Astrid Lindqvist non-finance member)
        const roleRows = await findRows('MJ: Roles', '', ['ID', 'Name']);
        const roleByName = new Map(roleRows.map((r) => [r.Name.toLowerCase(), r.ID]));
        const appRows = await findRows('MJ: Applications', '', ['ID', 'Name']);
        const appByName = new Map(appRows.map((a) => [a.Name.toLowerCase(), a.ID]));

        const PERSONAS = [
            {
                key: 'claire',
                name: 'Claire Dubois',
                first: 'Claire',
                last: 'Dubois',
                email: PRESENTER_EMAIL,
                title: 'Managing Director, ICF',
                type: 'Owner',
                roles: ['UI', 'Developer', 'Finance', 'CFO'],
                apps: ['Accounting', 'Chat'],
            },
            {
                key: 'marco',
                name: 'Marco Bellini',
                first: 'Marco',
                last: 'Bellini',
                email: 'marco.bellini@morecheese.org',
                title: 'Finance Controller, ICF',
                type: 'User',
                roles: ['UI', 'Developer', 'Finance', 'Senior Finance (AR)'],
                apps: ['Accounting', 'Chat'],
            },
            {
                key: 'astrid',
                name: 'Astrid Lindqvist',
                first: 'Astrid',
                last: 'Lindqvist',
                email: 'astrid.lindqvist@morecheese.org',
                title: 'Independent Farmstead Member',
                type: 'User',
                roles: ['UI'],
                apps: ['Chat'],
            },
        ];

        const userIds = {};
        for (const p of PERSONAS) {
            const existing = await findOne('MJ: Users', `LOWER(Email) = '${q(p.email)}'`, ['ID']);
            const u = await provider.GetEntityObject('MJ: Users', sysUser);
            if (existing) await loadById(u, existing.ID);
            else u.NewRecord();
            u.Name = p.name;
            u.FirstName = p.first;
            u.LastName = p.last;
            u.Email = p.email;
            u.Title = p.title;
            u.Type = p.type;
            u.IsActive = true;
            await requireSave(u, `User ${p.email}`);
            userIds[p.key] = u.ID;

            const curRoles = new Set((await findRows('MJ: User Roles', `UserID = '${u.ID}'`, ['RoleID'])).map((r) => r.RoleID.toLowerCase()));
            for (const rn of p.roles) {
                const rid = roleByName.get(rn.toLowerCase());
                if (!rid || curRoles.has(rid.toLowerCase())) continue;
                const ur = await provider.GetEntityObject('MJ: User Roles', sysUser);
                ur.NewRecord();
                ur.UserID = u.ID;
                ur.RoleID = rid;
                await requireSave(ur, `UserRole ${p.email}/${rn}`);
            }

            const curApps = new Set((await findRows('MJ: User Applications', `UserID = '${u.ID}'`, ['ApplicationID'])).map((a) => a.ApplicationID.toLowerCase()));
            for (const an of p.apps) {
                const aid = appByName.get(an.toLowerCase());
                if (!aid || curApps.has(aid.toLowerCase())) continue;
                const ua = await provider.GetEntityObject('MJ: User Applications', sysUser);
                ua.NewRecord();
                ua.UserID = u.ID;
                ua.ApplicationID = aid;
                ua.Sequence = 10;
                ua.IsActive = true;
                await requireSave(ua, `UserApp ${p.email}/${an}`);
            }
        }
        await UserCache.Instance.Refresh(provider);
        const claireUser = UserCache.Users.find((u) => u.Email?.toLowerCase() === PRESENTER_EMAIL) ?? sysUser;
        log(`Verified 3 ICF personas (Claire Dubois CFO/Owner, Marco Bellini Controller, Astrid Lindqvist Member)`);

        // Also seed matching People records with LinkedUserID so TasksAppApprovalGate & Tasks RLS resolve every persona
        const allUsers = await findRows('MJ: Users', '', ['ID', 'Email']);
        const userIdByEmail = new Map(allUsers.map((u) => [String(u.Email ?? '').toLowerCase(), u.ID]));
        const PEOPLE_SPECS = [
            { first: 'Claire', last: 'Dubois', email: PRESENTER_EMAIL, title: 'Managing Director, ICF' },
            { first: 'Marco', last: 'Bellini', email: 'marco.bellini@morecheese.org', title: 'Finance Controller, ICF' },
            { first: 'Bianca', last: 'Fonseca', email: 'bianca.fonseca@morecheese.org', title: 'VP Sponsorships & Partnerships, ICF' },
            { first: 'Haruto', last: 'Yamamoto', email: 'haruto.yamamoto@morecheese.org', title: 'Master Affineur, Kyoto Guild' },
            { first: 'Astrid', last: 'Lindqvist', email: 'astrid.lindqvist@morecheese.org', title: 'Independent Farmstead Member' },
        ];
        for (const ps of PEOPLE_SPECS) {
            const existing = await findOne('MJ_BizApps_Common: People', `LOWER(Email) = '${q(ps.email)}'`, ['ID']);
            const per = await provider.GetEntityObject('MJ_BizApps_Common: People', claireUser);
            if (existing) await loadById(per, existing.ID);
            else per.NewRecord();
            per.FirstName = ps.first;
            per.LastName = ps.last;
            per.Email = ps.email;
            per.Title = ps.title;
            per.Status = 'Active';
            const linkedUid = userIdByEmail.get(ps.email.toLowerCase());
            if (linkedUid) per.LinkedUserID = linkedUid;
            await requireSave(per, `Person ${ps.email}`);
        }

        // 2. Three ICF Legal Entities (IsA __mj.Company -> AccountingCompanyProfile)
        const COMPANY_SPECS = [
            {
                key: 'hq',
                code: 'ICF-HQ',
                name: 'International Cheese Federation HQ',
                desc: 'Global trade & professional association for artisan cheesemakers, affineurs, and creameries.',
                website: 'https://morecheese.org',
                domain: 'morecheese.org',
                entityType: 'LegalEntity',
                legalStructure: 'NonProfit-501c6',
                country: 'US',
                region: 'WI',
                taxId: '39-4821904',
                tz: 'America/Chicago',
                funcCurr: 'USD',
                repCurr: 'USD',
                postingStart: '2026-01-01',
                closedThrough: '2026-09-30',
                threshold: 25000,
                erp: 'BusinessCentral',
            },
            {
                key: 'eu',
                code: 'ICF-EU',
                name: 'ICF European Appellation Guild GmbH',
                desc: 'European chapter administering PDO/PGI raw-milk standards and the Basel World Cheese Congress.',
                website: 'https://eu.morecheese.org',
                domain: 'eu.morecheese.org',
                entityType: 'Subsidiary',
                legalStructure: 'International-GmbH',
                country: 'CH',
                region: 'ZH',
                taxId: 'CHE-318.490.221',
                tz: 'Europe/Zurich',
                funcCurr: 'EUR',
                repCurr: 'USD',
                postingStart: '2026-01-01',
                closedThrough: '2026-08-31',
                threshold: 20000,
                erp: 'NetSuite',
            },
            {
                key: 'lab',
                code: 'ICF-LAB',
                name: 'ICF Sensory & Accreditation Labs LLC',
                desc: 'Accredited microbiology, aging-cave food safety, and sensory judging lab subsidiary.',
                website: 'https://labs.morecheese.org',
                domain: 'labs.morecheese.org',
                entityType: 'Subsidiary',
                legalStructure: 'LLC',
                country: 'US',
                region: 'VT',
                taxId: '03-9184722',
                tz: 'America/New_York',
                funcCurr: 'USD',
                repCurr: 'USD',
                postingStart: '2026-02-01',
                closedThrough: '2026-09-30',
                threshold: 10000,
                erp: 'QuickBooks',
            },
        ];

        const companyIds = {};
        const financeRoleId = roleByName.get('finance') ?? null;
        for (const c of COMPANY_SPECS) {
            const existing = await findOne(
                'MJ_BizApps_Accounting: Accounting Company Profiles',
                `CompanyCode = '${q(c.code)}'`,
                ['ID'],
            );
            const rec = await provider.GetEntityObject('MJ_BizApps_Accounting: Accounting Company Profiles', claireUser);
            if (existing) await loadById(rec, existing.ID);
            else rec.NewRecord();
            rec.Name = c.name;
            rec.Description = c.desc;
            rec.Website = c.website;
            rec.Domain = c.domain;
            rec.CompanyCode = c.code;
            rec.EntityType = c.entityType;
            rec.LegalStructureType = c.legalStructure;
            rec.JurisdictionCountry = c.country;
            rec.JurisdictionRegion = c.region;
            rec.FederalTaxID = c.taxId;
            rec.OperatingTimeZone = c.tz;
            rec.FunctionalCurrencyCode = c.funcCurr;
            rec.ReportingCurrencyCode = c.repCurr;
            rec.FiscalYearStartMonth = 1;
            rec.FiscalYearStartDay = 1;
            rec.ApprovalCFOUserID = userIds.claire;
            rec.IsActive = true;
            rec.PostingStartDate = new Date(`${c.postingStart}T00:00:00Z`);
            rec.BooksClosedThroughDate = new Date(`${c.closedThrough}T00:00:00Z`);
            rec.ManualJournalEntryApprovalThreshold = c.threshold;
            if (financeRoleId) rec.ManualJournalEntryApproverRoleID = financeRoleId;
            await requireSave(rec, `AccountingCompanyProfile ${c.code}`);
            companyIds[c.key] = rec.ID;
        }
        // Set EU & LAB parent to HQ
        for (const childKey of ['eu', 'lab']) {
            const rec = await provider.GetEntityObject('MJ_BizApps_Accounting: Accounting Company Profiles', claireUser);
            await loadById(rec, companyIds[childKey]);
            if (rec.ParentAccountingCompanyID?.toLowerCase() !== companyIds.hq.toLowerCase()) {
                rec.ParentAccountingCompanyID = companyIds.hq;
                await requireSave(rec, `Set ParentAccountingCompanyID on ${childKey}`);
            }
        }
        log(`Upserted 3 ICF Accounting Company Profiles (ICF-HQ, ICF-EU, ICF-LAB)`);

        // 3. Multi-currency FX Spot Rates
        const SPOT_RATES = [
            { from: 'EUR', to: 'USD', date: '2026-10-01', rate: 1.0925, source: 'ECB' },
            { from: 'EUR', to: 'USD', date: '2026-11-01', rate: 1.0840, source: 'ECB' },
            { from: 'CHF', to: 'USD', date: '2026-11-01', rate: 1.1420, source: 'SNB' },
            { from: 'GBP', to: 'USD', date: '2026-11-01', rate: 1.2865, source: 'BOE' },
            { from: 'CHF', to: 'EUR', date: '2026-11-01', rate: 1.0535, source: 'ECB' },
        ];
        for (const sr of SPOT_RATES) {
            const ex = await findOne(
                'MJ_BizApps_Accounting: Currency Spot Rates',
                `FromCurrencyCode = '${sr.from}' AND ToCurrencyCode = '${sr.to}' AND RateDate = '${sr.date}'`,
                ['ID'],
            );
            const rec = await provider.GetEntityObject('MJ_BizApps_Accounting: Currency Spot Rates', claireUser);
            if (ex) await loadById(rec, ex.ID);
            else rec.NewRecord();
            rec.FromCurrencyCode = sr.from;
            rec.ToCurrencyCode = sr.to;
            rec.RateDate = new Date(`${sr.date}T00:00:00Z`);
            rec.Rate = sr.rate;
            rec.Source = sr.source;
            rec.IsActive = true;
            await requireSave(rec, `SpotRate ${sr.from}->${sr.to} ${sr.date}`);
        }
        log(`Upserted ${SPOT_RATES.length} FX spot rates`);

        // 4. Analytical Dimensions & Values
        const DIM_SPECS = [
            {
                code: 'PROGRAM',
                name: 'ICF Program',
                desc: 'Functional association program for revenue & cost attribution.',
                order: 10,
                values: [
                    { code: 'MEM', name: 'Creamery Memberships' },
                    { code: 'WCC', name: 'World Cheese Congress' },
                    { code: 'LAB', name: 'Sensory & Food Safety Labs' },
                    { code: 'APP', name: 'Protected Appellation Advocacy' },
                ],
            },
            {
                code: 'REGION',
                name: 'Geographic Chapter',
                desc: 'Regional guild chapter dimension.',
                order: 20,
                values: [
                    { code: 'NA', name: 'North America' },
                    { code: 'EU', name: 'Europe & Alpine' },
                    { code: 'APAC', name: 'Asia-Pacific' },
                ],
            },
        ];
        const dimIds = {};
        const dimValIds = {};
        for (const d of DIM_SPECS) {
            const ex = await findOne('MJ_BizApps_Accounting: Dimensions', `Code = '${q(d.code)}'`, ['ID']);
            const rec = await provider.GetEntityObject('MJ_BizApps_Accounting: Dimensions', claireUser);
            if (ex) await loadById(rec, ex.ID);
            else rec.NewRecord();
            rec.Code = d.code;
            rec.Name = d.name;
            rec.Description = d.desc;
            rec.DisplayOrder = d.order;
            rec.IsActive = true;
            await requireSave(rec, `Dimension ${d.code}`);
            dimIds[d.code] = rec.ID;

            for (const dv of d.values) {
                const exV = await findOne(
                    'MJ_BizApps_Accounting: Dimension Values',
                    `DimensionID = '${rec.ID}' AND Code = '${q(dv.code)}'`,
                    ['ID'],
                );
                const vRec = await provider.GetEntityObject('MJ_BizApps_Accounting: Dimension Values', claireUser);
                if (exV) await loadById(vRec, exV.ID);
                else vRec.NewRecord();
                vRec.DimensionID = rec.ID;
                vRec.Code = dv.code;
                vRec.Name = dv.name;
                vRec.IsActive = true;
                await requireSave(vRec, `DimensionValue ${d.code}.${dv.code}`);
                dimValIds[`${d.code}.${dv.code}`] = vRec.ID;
            }
        }
        log(`Upserted 2 analytical dimensions (PROGRAM, REGION) & 7 dimension values`);

        // 5. Chart of Accounts (GLAccount) per company + Role-based GLAccountLinks
        const COA_TEMPLATE = [
            { code: '1010', name: 'Operating Cash — Checking', type: 'Asset', role: 'Cash', control: false, extPrefix: '10100' },
            { code: '1020', name: 'World Cheese Congress Escrow', type: 'Asset', role: null, control: false, extPrefix: '10200' },
            { code: '1200', name: 'Accounts Receivable — Subledger', type: 'Asset', role: 'Accounts Receivable', control: true, extPrefix: '12000' },
            { code: '1210', name: 'Unbilled Sponsorship Receivable', type: 'Asset', role: 'Unbilled Receivable', control: false, extPrefix: '12100' },
            { code: '1300', name: 'Intercompany Due From Affiliates', type: 'Asset', role: null, control: false, extPrefix: '13000' },
            { code: '2100', name: 'Customer & Exhibitor Deposits', type: 'Liability', role: 'Customer Deposits', control: false, extPrefix: '21000' },
            { code: '2200', name: 'Deferred Membership Dues', type: 'Liability', role: 'Deferred Revenue', control: false, extPrefix: '22000' },
            { code: '2210', name: 'Deferred Congress Sponsorships', type: 'Liability', role: null, control: false, extPrefix: '22100' },
            { code: '2300', name: 'Sales & VAT Tax Payable', type: 'Liability', role: 'Tax Payable', control: false, extPrefix: '23000' },
            { code: '2400', name: 'Intercompany Due To Affiliates', type: 'Liability', role: null, control: false, extPrefix: '24000' },
            { code: '3100', name: 'Unrestricted Federation Net Assets', type: 'Equity', role: null, control: false, extPrefix: '31000' },
            { code: '4100', name: 'Creamery & Associate Membership Dues', type: 'Revenue', role: 'Sales', control: false, extPrefix: '41000' },
            { code: '4200', name: 'World Cheese Congress Exhibitor & Pass Revenue', type: 'Revenue', role: null, control: false, extPrefix: '42000' },
            { code: '4300', name: 'Sensory Lab Accreditation & Culture Testing Fees', type: 'Revenue', role: null, control: false, extPrefix: '43000' },
            { code: '4400', name: 'Dairy Pavilion Corporate Sponsorships', type: 'Revenue', role: null, control: false, extPrefix: '44000' },
            { code: '4900', name: 'Member Concessions & Early-Bird Discounts', type: 'Revenue', role: 'Sales Discounts', control: false, extPrefix: '49000' },
            { code: '5100', name: 'Cold-Chain Exhibition & Judging Logistics', type: 'Expense', role: null, control: false, extPrefix: '51000' },
            { code: '6100', name: 'Payment Gateway & Wire Processing Fees', type: 'Expense', role: 'Payment Processing Fees', control: false, extPrefix: '61000' },
        ];

        const glRoleRows = await findRows('MJ_BizApps_Accounting: GL Account Roles', '', ['ID', 'Name']);
        const glRoleByName = new Map(glRoleRows.map((r) => [r.Name.toLowerCase(), r.ID]));
        const companyEntityId = provider.EntityByName('MJ: Companies')?.ID
            ?? provider.EntityByName('MJ_BizApps_Accounting: Accounting Company Profiles')?.ID;

        const glIds = {};
        for (const c of COMPANY_SPECS) {
            const cid = companyIds[c.key];
            glIds[c.key] = {};
            for (const a of COA_TEMPLATE) {
                const ex = await findOne(
                    'MJ_BizApps_Accounting: GL Accounts',
                    `CompanyID = '${cid}' AND Code = '${q(a.code)}'`,
                    ['ID'],
                );
                const rec = await provider.GetEntityObject('MJ_BizApps_Accounting: GL Accounts', claireUser);
                if (ex) await loadById(rec, ex.ID);
                else rec.NewRecord();
                rec.CompanyID = cid;
                rec.Code = a.code;
                rec.Name = a.name;
                rec.AccountType = a.type;
                rec.CurrencyCode = c.funcCurr;
                rec.ExternalSystem = c.erp;
                rec.ExternalAccountID = `${c.code}-${a.extPrefix}`;
                rec.IsActive = true;
                rec.IsControlAccount = a.control;
                await requireSave(rec, `GLAccount ${c.code}:${a.code}`);
                glIds[c.key][a.code] = rec.ID;

                if (a.role && companyEntityId) {
                    const roleId = glRoleByName.get(a.role.toLowerCase());
                    if (roleId) {
                        const exL = await findOne(
                            'MJ_BizApps_Accounting: GL Account Links',
                            `GLAccountID = '${rec.ID}' AND GLAccountRoleID = '${roleId}' AND RecordID = '${cid}'`,
                            ['ID'],
                        );
                        if (!exL) {
                            const lnk = await provider.GetEntityObject('MJ_BizApps_Accounting: GL Account Links', claireUser);
                            lnk.NewRecord();
                            lnk.GLAccountID = rec.ID;
                            lnk.GLAccountRoleID = roleId;
                            lnk.EntityID = companyEntityId;
                            lnk.RecordID = cid;
                            lnk.Status = 'Active';
                            lnk.Comments = `ICF ${c.code} company default for ${a.role}`;
                            await requireSave(lnk, `GLAccountLink ${c.code}:${a.role}`);
                        }
                    }
                }
            }
        }
        log(`Upserted ${COMPANY_SPECS.length * COA_TEMPLATE.length} GL Accounts + company-default GL Account Links`);

        // 6. Intercompany Account Match (ICF-HQ <-> ICF-EU)
        const exIc = await findOne(
            'MJ_BizApps_Accounting: Intercompany Account Matches',
            `SourceCompanyID = '${companyIds.hq}' AND TargetCompanyID = '${companyIds.eu}'`,
            ['ID'],
        );
        if (!exIc) {
            const ic = await provider.GetEntityObject('MJ_BizApps_Accounting: Intercompany Account Matches', claireUser);
            ic.NewRecord();
            ic.SourceCompanyID = companyIds.hq;
            ic.TargetCompanyID = companyIds.eu;
            ic.DueToGLAccountID = glIds.hq['2400'];
            ic.DueFromGLAccountID = glIds.eu['1300'];
            ic.Status = 'Active';
            ic.Comments = 'Cross-border World Cheese Congress sponsorship & appellation standards allocation';
            await requireSave(ic, 'IntercompanyAccountMatch HQ->EU');
        }

        // 7. Tax Authorities, Jurisdictions, Rates, Nexus & Tax Liabilities
        const TAX_SPECS = [
            {
                authCode: 'US-WI-DOR', authName: 'Wisconsin Department of Revenue', country: 'US',
                jurCode: 'US-WI-MAD', jurName: 'Madison, Wisconsin (ICF HQ)', region: 'WI', city: 'Madison',
                rate: 0.055, companyKey: 'hq', nexusNum: 'WI-456-8821034-02',
                accrued: 14820.50, remitted: 9200.00, status: 'PartiallyPaid', dueDate: '2026-12-20', freq: 'Quarterly',
            },
            {
                authCode: 'CH-ESTV', authName: 'Swiss Federal Tax Administration (ESTV)', country: 'CH',
                jurCode: 'CH-BS-BASEL', jurName: 'Basel-Stadt Canton (Congress Venue)', region: 'BS', city: 'Basel',
                rate: 0.081, companyKey: 'eu', nexusNum: 'CHE-318.490.221 MWST',
                accrued: 22450.00, remitted: 0.00, status: 'Open', dueDate: '2026-12-31', freq: 'Quarterly',
            },
            {
                authCode: 'US-VT-TAX', authName: 'Vermont Department of Taxes', country: 'US',
                jurCode: 'US-VT-BTV', jurName: 'Burlington, Vermont (Sensory Lab)', region: 'VT', city: 'Burlington',
                rate: 0.06, companyKey: 'lab', nexusNum: 'VT-102-774190-01',
                accrued: 4380.00, remitted: 4380.00, status: 'Filed', dueDate: '2026-11-25', freq: 'Monthly',
            },
        ];
        for (const t of TAX_SPECS) {
            let authId = (await findOne('MJ_BizApps_Accounting: Tax Authorities', `Code = '${q(t.authCode)}'`, ['ID']))?.ID;
            if (!authId) {
                const a = await provider.GetEntityObject('MJ_BizApps_Accounting: Tax Authorities', claireUser);
                a.NewRecord();
                a.Code = t.authCode;
                a.Name = t.authName;
                a.CountryCode = t.country;
                a.IsActive = true;
                await requireSave(a, `TaxAuthority ${t.authCode}`);
                authId = a.ID;
            }
            let jurId = (await findOne('MJ_BizApps_Accounting: Tax Jurisdictions', `Code = '${q(t.jurCode)}'`, ['ID']))?.ID;
            if (!jurId) {
                const j = await provider.GetEntityObject('MJ_BizApps_Accounting: Tax Jurisdictions', claireUser);
                j.NewRecord();
                j.TaxAuthorityID = authId;
                j.Code = t.jurCode;
                j.Name = t.jurName;
                j.CountryCode = t.country;
                j.RegionCode = t.region;
                j.CityName = t.city;
                j.IsActive = true;
                await requireSave(j, `TaxJurisdiction ${t.jurCode}`);
                jurId = j.ID;
            }
            const exRate = await findOne('MJ_BizApps_Accounting: Tax Rates', `TaxJurisdictionID = '${jurId}' AND TaxCategory = 'Standard'`, ['ID']);
            if (!exRate) {
                const r = await provider.GetEntityObject('MJ_BizApps_Accounting: Tax Rates', claireUser);
                r.NewRecord();
                r.TaxJurisdictionID = jurId;
                r.TaxCategory = 'Standard';
                r.Rate = t.rate;
                r.EffectiveFrom = new Date('2026-01-01T00:00:00Z');
                r.Source = 'Avalara';
                await requireSave(r, `TaxRate ${t.jurCode}`);
            }
            const exNex = await findOne('MJ_BizApps_Accounting: Company Tax Nexus', `CompanyID = '${companyIds[t.companyKey]}' AND TaxJurisdictionID = '${jurId}'`, ['ID']);
            if (!exNex) {
                const nx = await provider.GetEntityObject('MJ_BizApps_Accounting: Company Tax Nexus', claireUser);
                nx.NewRecord();
                nx.CompanyID = companyIds[t.companyKey];
                nx.TaxJurisdictionID = jurId;
                nx.NexusType = 'Physical';
                nx.RegistrationNumber = t.nexusNum;
                nx.RegisteredFrom = new Date('2026-01-01T00:00:00Z');
                nx.Status = 'Active';
                await requireSave(nx, `CompanyTaxNexus ${t.jurCode}`);
            }
            const exLiab = await findOne(
                'MJ_BizApps_Accounting: Tax Liabilities',
                `CompanyID = '${companyIds[t.companyKey]}' AND TaxJurisdictionID = '${jurId}'`,
                ['ID'],
            );
            const lb = await provider.GetEntityObject('MJ_BizApps_Accounting: Tax Liabilities', claireUser);
            if (exLiab) await loadById(lb, exLiab.ID);
            else lb.NewRecord();
            lb.CompanyID = companyIds[t.companyKey];
            lb.TaxAuthorityID = authId;
            lb.TaxJurisdictionID = jurId;
            lb.AccruedAmount = t.accrued;
            lb.RemittedAmount = t.remitted;
            lb.Status = t.status;
            lb.DueDate = new Date(`${t.dueDate}T00:00:00Z`);
            lb.FilingFrequency = t.freq;
            await requireSave(lb, `TaxLiability ${t.jurCode}`);
        }
        log(`Upserted 3 Tax Authorities, Jurisdictions, Rates, Nexuses & Tax Liabilities`);

        // 8. Balanced Journal Entries across 6 months (2026-06 -> 2026-11) via Accounting.CreateJournalEntry Remote Op
        // Separation of duties: Marco Bellini (Finance Controller) enters JEs; Claire Dubois (Approval CFO) approves them!
        const claireToken = await mintDevJwt(PRESENTER_EMAIL);
        const marcoToken = await mintDevJwt('marco.bellini@morecheese.org');
        const JE_SPECS = [
            // Historical months (for rich 6-month bar chart + Posted batches)
            {
                key: 'je_jun_mem', company: 'hq', date: '2026-06-15', type: 'Manual',
                desc: 'June 2026 Annual Creamery Membership Dues — North America Cohort',
                lines: [
                    { acct: '1200', debit: 48500, desc: 'AR — 97 Farmstead & Producer Guild renewals', prog: 'MEM', reg: 'NA' },
                    { acct: '2200', credit: 48500, desc: 'Deferred annual membership dues (12-month schedule)', prog: 'MEM', reg: 'NA' },
                ],
                targetBatch: 'posted_hq_aug',
            },
            {
                key: 'je_jul_wcc', company: 'hq', date: '2026-07-18', type: 'Manual',
                desc: 'July 2026 World Cheese Congress Early-Bird Pavilion Deposits',
                lines: [
                    { acct: '1020', debit: 84000, desc: 'Wire deposits received — Verhoeven, Womack & Alpine Pavilion', prog: 'WCC', reg: 'NA' },
                    { acct: '2100', credit: 84000, desc: 'Exhibitor booth deposits held in Congress escrow', prog: 'WCC', reg: 'NA' },
                ],
                targetBatch: 'posted_hq_aug',
            },
            {
                key: 'je_aug_rev', company: 'hq', date: '2026-08-24', type: 'Adjustment',
                desc: 'August 2026 Monthly Membership Dues Revenue Recognition',
                lines: [
                    { acct: '2200', debit: 32400, desc: 'Release 1/12th earned membership dues for Aug 2026', prog: 'MEM', reg: 'NA' },
                    { acct: '4100', credit: 32400, desc: 'Recognized Creamery Membership Dues revenue', prog: 'MEM', reg: 'NA' },
                ],
                targetBatch: 'posted_hq_aug',
            },
            {
                key: 'je_aug_eu_pdo', company: 'eu', date: '2026-08-20', type: 'Manual',
                desc: 'Basel Raw-Milk Appellation Guild Sponsorships (EUR)',
                lines: [
                    { acct: '1200', debit: 62000, desc: 'AR — Gruyere & Comte Producer Consortia sponsorships', prog: 'APP', reg: 'EU' },
                    { acct: '4400', credit: 57354.30, desc: 'Corporate Dairy Pavilion sponsorship revenue', prog: 'APP', reg: 'EU' },
                    { acct: '2300', credit: 4645.70, desc: 'Swiss/EU VAT accrued at 8.1%', prog: 'APP', reg: 'EU' },
                ],
                targetBatch: 'posted_eu_sep',
            },
            {
                key: 'je_sep_eu_booth', company: 'eu', date: '2026-09-14', type: 'Manual',
                desc: 'September 2026 European Affineur Congress Booth Allocations',
                lines: [
                    { acct: '1010', debit: 41200, desc: 'SEPA transfer settled — 18 European creamery booths', prog: 'WCC', reg: 'EU' },
                    { acct: '4200', credit: 41200, desc: 'World Cheese Congress exhibitor revenue', prog: 'WCC', reg: 'EU' },
                ],
                targetBatch: 'posted_eu_sep',
            },
            {
                key: 'je_sep_lab_accr', company: 'lab', date: '2026-09-22', type: 'Manual',
                desc: 'Q3 Sensory Judging & Cave Microbiome Accreditation Fees',
                lines: [
                    { acct: '1200', debit: 28900, desc: 'AR — 34 Grade-A Artisan Creamery lab inspections', prog: 'LAB', reg: 'NA' },
                    { acct: '4300', credit: 28900, desc: 'Sensory lab accreditation revenue', prog: 'LAB', reg: 'NA' },
                ],
                targetBatch: 'posted_lab_sep',
            },
            // October 2026 -> Approved batch (ready to dispatch) + Failed batch (NetSuite period lock demo)
            {
                key: 'je_oct_hq_spons', company: 'hq', date: '2026-10-12', type: 'Manual',
                desc: 'October 2026 Platinum Dairy Pavilion Sponsorship — Alpine Heritage Co-op',
                lines: [
                    { acct: '1200', debit: 125000, desc: 'AR — Platinum Pavilion multi-year anchor sponsor', prog: 'WCC', reg: 'NA' },
                    { acct: '2210', credit: 75000, desc: 'Deferred Congress sponsorship (FY2027 event tranche)', prog: 'WCC', reg: 'NA' },
                    { acct: '4400', credit: 50000, desc: 'Current-year digital & publication sponsorship recognition', prog: 'WCC', reg: 'NA' },
                ],
                targetBatch: 'approved_hq_oct',
            },
            {
                key: 'je_oct_hq_mem', company: 'hq', date: '2026-10-20', type: 'Adjustment',
                desc: 'October 2026 Membership Dues Recognition & Gateway Fees',
                lines: [
                    { acct: '2200', debit: 34800, desc: 'Release Oct 2026 earned membership dues', prog: 'MEM', reg: 'NA' },
                    { acct: '6100', debit: 1420.50, desc: 'Stripe & international wire processing fees', prog: 'MEM', reg: 'NA' },
                    { acct: '4100', credit: 34800, desc: 'Recognized membership dues revenue', prog: 'MEM', reg: 'NA' },
                    { acct: '1010', credit: 1420.50, desc: 'Net settlement fee deduction from checking', prog: 'MEM', reg: 'NA' },
                ],
                targetBatch: 'approved_hq_oct',
            },
            {
                key: 'je_oct_eu_fail', company: 'eu', date: '2026-10-16', type: 'Manual',
                desc: 'October 2026 Alpine Intercompany Allocation & Cold-Chain Freight',
                lines: [
                    { acct: '5100', debit: 19650, desc: 'Refrigerated showcase logistics — Zurich to Basel', prog: 'WCC', reg: 'EU' },
                    { acct: '2400', credit: 19650, desc: 'Intercompany Due To ICF-HQ shared congress logistics', prog: 'WCC', reg: 'EU' },
                ],
                targetBatch: 'failed_eu_oct',
            },
            // November 2026 -> Pending CFO Approval batch + Unbatched Pending entries (for Build Batch modal!)
            {
                key: 'je_nov_hq_batch_pending', company: 'hq', date: '2026-11-06', type: 'Manual',
                desc: 'November 2026 World Cheese Cup Judging Entry Fees (640 Entries)',
                lines: [
                    { acct: '1010', debit: 57600, desc: 'Settled championship entry fees across 18 countries', prog: 'WCC', reg: 'NA' },
                    { acct: '4200', credit: 54600, desc: 'World Cheese Cup competition entry revenue', prog: 'WCC', reg: 'NA' },
                    { acct: '2300', credit: 3000, desc: 'Wisconsin sales tax accrued on merchandise bundles', prog: 'WCC', reg: 'NA' },
                ],
                targetBatch: 'pending_hq_nov',
            },
            {
                key: 'je_nov_hq_open_1', company: 'hq', date: '2026-11-14', type: 'Manual',
                desc: 'November 2026 Associate Creamery Renewal Batch — Midwest Chapter',
                lines: [
                    { acct: '1200', debit: 26400, desc: 'AR — 44 Midwest creamery annual renewals', prog: 'MEM', reg: 'NA' },
                    { acct: '4900', debit: 1320, desc: '5% early-renewal member concession', prog: 'MEM', reg: 'NA' },
                    { acct: '2200', credit: 27720, desc: 'Deferred membership dues (FY2027 term)', prog: 'MEM', reg: 'NA' },
                ],
                targetBatch: null, // stays Pending for Build Batch preview!
            },
            {
                key: 'je_nov_hq_open_2', company: 'hq', date: '2026-11-18', type: 'Adjustment',
                desc: 'November 2026 Intercompany Due From ICF-EU Logistics Rebill',
                lines: [
                    { acct: '1300', debit: 21300.60, desc: 'Due From ICF-EU (EUR 19,650 @ 1.0840 spot rate)', prog: 'WCC', reg: 'EU' },
                    { acct: '5100', credit: 21300.60, desc: 'Rebill Basel cold-chain exhibition freight to EU chapter', prog: 'WCC', reg: 'EU' },
                ],
                fx: { origCurr: 'EUR', origAmt: 19650, rate: 1.0840 },
                anomaly: { band: 'High', prob: 0.84 },
                targetBatch: null,
            },
            {
                key: 'je_nov_hq_open_3', company: 'hq', date: '2026-11-22', type: 'Manual',
                desc: 'November 2026 APAC Chapter Sponsorship — Hokkaido Artisan Dairy Guild',
                lines: [
                    { acct: '1210', debit: 38500, desc: 'Unbilled receivable — signed pavilion sponsorship milestone', prog: 'WCC', reg: 'APAC' },
                    { acct: '4400', credit: 38500, desc: 'APAC Pavilion sponsorship revenue', prog: 'WCC', reg: 'APAC' },
                ],
                targetBatch: null,
            },
            {
                key: 'je_nov_eu_open_1', company: 'eu', date: '2026-11-19', type: 'Manual',
                desc: 'November 2026 Protected Appellation Certification Fees (EUR)',
                lines: [
                    { acct: '1200', debit: 18400, desc: 'AR — 23 PDO/PGI raw-milk audit certifications', prog: 'APP', reg: 'EU' },
                    { acct: '4300', credit: 18400, desc: 'Appellation certification revenue', prog: 'APP', reg: 'EU' },
                ],
                targetBatch: null,
            },
            {
                key: 'je_nov_lab_open_1', company: 'lab', date: '2026-11-21', type: 'Manual',
                desc: 'November 2026 Starter Culture & Aging-Cave Sensor Calibration Kits',
                lines: [
                    { acct: '1010', debit: 16250, desc: 'Cash collected — Novacek Cultures & Vermont creameries', prog: 'LAB', reg: 'NA' },
                    { acct: '4300', credit: 15330.19, desc: 'Sensory & microbiology calibration kit revenue', prog: 'LAB', reg: 'NA' },
                    { acct: '2300', credit: 919.81, desc: 'Vermont sales tax accrued at 6.0%', prog: 'LAB', reg: 'NA' },
                ],
                targetBatch: null,
            },
            // Pre-PostingStartDate entry on ICF-LAB (2026-01-15 < 2026-02-01) so Periods page shows "1 pending entry held back"
            {
                key: 'je_lab_pre_cutoff', company: 'lab', date: '2026-01-15', type: 'OpeningBalance',
                desc: 'Pre-Cutover Historical Lab Equipment Balance (Held Back Before PostingStartDate)',
                lines: [
                    { acct: '1010', debit: 12000, desc: 'Opening operating reserve prior to Feb 1 go-live', prog: 'LAB', reg: 'NA' },
                    { acct: '3100', credit: 12000, desc: 'Unrestricted opening net assets (already in QuickBooks)', prog: 'LAB', reg: 'NA' },
                ],
                targetBatch: null,
            },
        ];

        const jeIds = {};
        for (const spec of JE_SPECS) {
            const existing = await findOne(
                'MJ_BizApps_Accounting: Journal Entries',
                `CompanyID = '${companyIds[spec.company]}' AND (Description = '${q(spec.desc)}' OR Description = 'ICF-SHOWCASE: ${q(spec.desc)}')`,
                ['ID', 'Status', 'JournalEntryBatchID', 'ApprovalLevel', 'ApprovedAt'],
            );
            if (existing) {
                jeIds[spec.key] = existing.ID;
                if (existing.ApprovalLevel && !existing.ApprovedAt && existing.Status === 'Pending') {
                    const appRes = await routeOp(claireToken, 'Accounting.RecordManualJournalEntryDecision', {
                        JournalEntryID: existing.ID,
                        Decision: 'Approved',
                        Notes: 'Approved by Claire Dubois (ICF Managing Director & CFO).',
                    });
                    if (!appRes.Success) {
                        throw new Error(`ApproveManualJE(${spec.key}) failed: ${appRes.ErrorMessage}`);
                    }
                }
                continue;
            }
            const draft = {
                EffectiveDate: spec.date,
                EntryType: spec.type,
                Description: spec.desc,
                Lines: spec.lines.map((l) => ({
                    GLAccountID: glIds[spec.company][l.acct],
                    DebitAmount: l.debit,
                    CreditAmount: l.credit,
                    Description: l.desc,
                    Dimensions: [
                        { DimensionID: dimIds.PROGRAM, DimensionValueID: dimValIds[`PROGRAM.${l.prog}`] },
                        { DimensionID: dimIds.REGION, DimensionValueID: dimValIds[`REGION.${l.reg}`] },
                    ],
                })),
            };
            const opRes = await routeOp(marcoToken, 'Accounting.CreateJournalEntry', draft);
            if (!opRes.Success || !opRes.Output?.Success) {
                throw new Error(`CreateJournalEntry(${spec.key}) failed: ${opRes.ErrorMessage ?? JSON.stringify(opRes.Output?.Errors)}`);
            }
            const jeId = opRes.Output.JournalEntryID;
            jeIds[spec.key] = jeId;

            // Approve manual entries as Claire Dubois (Approval CFO) so they become eligible batch candidates
            const jeHeader = await findOne('MJ_BizApps_Accounting: Journal Entries', `ID = '${jeId}'`, ['ID', 'ApprovalLevel', 'ApprovedAt']);
            if (jeHeader?.ApprovalLevel && !jeHeader.ApprovedAt) {
                const appRes = await routeOp(claireToken, 'Accounting.RecordManualJournalEntryDecision', {
                    JournalEntryID: jeId,
                    Decision: 'Approved',
                    Notes: 'Approved by Claire Dubois (ICF Managing Director & CFO).',
                });
                if (!appRes.Success) {
                    throw new Error(`ApproveManualJE(${spec.key}) failed: ${appRes.ErrorMessage}`);
                }
            }

            // Stamp optional multi-currency original amounts on lines & anomaly risk band on header
            if (spec.fx) {
                const lines = await findRows('MJ_BizApps_Accounting: Journal Entry Lines', `JournalEntryID = '${jeId}'`, ['ID', 'DebitAmount', 'CreditAmount']);
                for (const ln of lines) {
                    const lRec = await provider.GetEntityObject('MJ_BizApps_Accounting: Journal Entry Lines', claireUser);
                    await loadById(lRec, ln.ID);
                    lRec.OriginalCurrencyCode = spec.fx.origCurr;
                    lRec.ExchangeRateUsed = spec.fx.rate;
                    if (ln.DebitAmount) lRec.OriginalDebitAmount = spec.fx.origAmt;
                    if (ln.CreditAmount) lRec.OriginalCreditAmount = spec.fx.origAmt;
                    await requireSave(lRec, `FX metadata on ${spec.key}`);
                }
            }
            if (spec.anomaly) {
                const jRec = await provider.GetEntityObject('MJ_BizApps_Accounting: Journal Entries', claireUser);
                await loadById(jRec, jeId);
                jRec.PredictedAnomalyRiskBand = spec.anomaly.band;
                jRec.PredictedAnomalyProbability = spec.anomaly.prob;
                jRec.PredictedAnomalyScoredAt = new Date();
                await requireSave(jRec, `Anomaly score on ${spec.key}`);
            }
        }
        log(`Verified ${JE_SPECS.length} balanced ICF Journal Entries (6-month span, multi-currency, dimensions, held-back, anomaly-flagged)`);

        // 9. Build Journal Entry Batches across Posted, Approved, Pending & Failed stages
        // Temporarily open BooksClosedThroughDate if we need to build historical Posted batches on first run
        const BATCH_SPECS = [
            {
                key: 'posted_hq_aug', company: 'hq', postingDate: '2026-08-31', erp: 'BusinessCentral',
                jeKeys: ['je_jun_mem', 'je_jul_wcc', 'je_aug_rev'],
                finalStatus: 'Posted', extRef: 'BC-ICF-2026-08-001',
            },
            {
                key: 'posted_eu_sep', company: 'eu', postingDate: '2026-09-30', erp: 'NetSuite',
                jeKeys: ['je_aug_eu_pdo', 'je_sep_eu_booth'],
                finalStatus: 'Posted', extRef: 'NS-EU-2026-09-004',
            },
            {
                key: 'posted_lab_sep', company: 'lab', postingDate: '2026-09-30', erp: 'QuickBooks',
                jeKeys: ['je_sep_lab_accr'],
                finalStatus: 'Posted', extRef: 'QBO-LAB-2026-09-002',
            },
            {
                key: 'approved_hq_oct', company: 'hq', postingDate: '2026-10-31', erp: 'BusinessCentral',
                jeKeys: ['je_oct_hq_spons', 'je_oct_hq_mem'],
                finalStatus: 'Approved',
            },
            {
                key: 'failed_eu_oct', company: 'eu', postingDate: '2026-10-31', erp: 'NetSuite',
                jeKeys: ['je_oct_eu_fail'],
                finalStatus: 'Failed',
                errorMessage: 'NetSuite Subsidiary ICF-EU period 2026-10 requires supervisor unlock before JE post (code NET-4091).',
            },
            {
                key: 'pending_hq_nov', company: 'hq', postingDate: '2026-11-15', erp: 'BusinessCentral',
                jeKeys: ['je_nov_hq_batch_pending'],
                finalStatus: 'Pending',
            },
        ];

        // Temporarily clear BooksClosedThroughDate during initial batch creation if any historical JE is still Pending
        const needsHistoricalUnlock = [];
        for (const bs of BATCH_SPECS) {
            const firstJe = await findOne('MJ_BizApps_Accounting: Journal Entries', `ID = '${jeIds[bs.jeKeys[0]]}'`, ['ID', 'Status', 'JournalEntryBatchID']);
            if (firstJe && firstJe.Status === 'Pending') {
                needsHistoricalUnlock.push(bs.company);
            }
        }
        if (needsHistoricalUnlock.length > 0) {
            for (const cKey of new Set(needsHistoricalUnlock)) {
                const cp = await provider.GetEntityObject('MJ_BizApps_Accounting: Accounting Company Profiles', claireUser);
                await loadById(cp, companyIds[cKey]);
                cp.BooksClosedThroughDate = null;
                await requireSave(cp, `Temporarily reopen ${cKey} for historical showcase batches`);
            }
        }

        for (const bs of BATCH_SPECS) {
            const firstJe = await findOne('MJ_BizApps_Accounting: Journal Entries', `ID = '${jeIds[bs.jeKeys[0]]}'`, ['ID', 'Status', 'JournalEntryBatchID']);
            let batchId = firstJe?.JournalEntryBatchID ?? null;
            if (!batchId) {
                const buildRes = await routeOp(marcoToken, 'Accounting.BuildJournalEntryBatch', {
                    Source: 'Explicit',
                    CompanyID: companyIds[bs.company],
                    JournalEntryIDs: bs.jeKeys.map((k) => jeIds[k]),
                    PostingDate: bs.postingDate,
                    TargetSystem: bs.erp,
                });
                batchId = buildRes.Output?.Batches?.[0]?.batchId ?? buildRes.Output?.BatchID ?? null;
                if (!buildRes.Success || !batchId) {
                    throw new Error(`BuildJournalEntryBatch(${bs.key}) failed: ${buildRes.ErrorMessage ?? JSON.stringify(buildRes.Output)}`);
                }
            }
            const curBatch = await findOne('MJ_BizApps_Accounting: Journal Entry Batches', `ID = '${batchId}'`, ['ID', 'Status']);
            if (curBatch?.Status === bs.finalStatus) continue;

            if (curBatch?.Status === 'Pending' && (bs.finalStatus === 'Approved' || bs.finalStatus === 'Posted' || bs.finalStatus === 'Failed')) {
                const decRes = await routeOp(claireToken, 'Accounting.RecordJournalEntryBatchDecision', {
                    JournalEntryBatchID: batchId,
                    Decision: 'Approved',
                    Notes: 'Approved by Claire Dubois (ICF Managing Director & CFO) during close review.',
                });
                if (!decRes.Success) {
                    throw new Error(`RecordDecision(${bs.key}) failed: ${decRes.ErrorMessage}`);
                }
            }

            if (bs.finalStatus === 'Posted') {
                // Respect the DB state-machine trigger: Approved -> Sent (stamp send metadata) -> Posted
                await runtime.pool.request()
                    .input('batchId', batchId)
                    .input('sentBy', userIds.claire)
                    .query(`
                        UPDATE [__mj_BizAppsAccounting].[JournalEntryBatch]
                        SET [Status] = 'Sent',
                            [SentAt] = DATEADD(MINUTE, -5, SYSDATETIMEOFFSET()),
                            [SentByUserID] = @sentBy,
                            [SendAttemptCount] = 1
                        WHERE [ID] = @batchId AND [Status] = 'Approved';
                    `);
                await runtime.pool.request()
                    .input('batchId', batchId)
                    .input('extRef', bs.extRef)
                    .query(`
                        UPDATE [__mj_BizAppsAccounting].[JournalEntryBatch]
                        SET [Status] = 'Posted',
                            [ExternalJournalEntryBatchRef] = @extRef,
                            [PostedAt] = SYSDATETIMEOFFSET()
                        WHERE [ID] = @batchId AND [Status] = 'Sent';
                        UPDATE [__mj_BizAppsAccounting].[JournalEntry]
                        SET [Status] = 'GLPosted',
                            [GLPostedAt] = SYSDATETIMEOFFSET(),
                            [GLReferenceID] = @extRef
                        WHERE [JournalEntryBatchID] = @batchId OR [ID] = (SELECT [SummaryJournalEntryID] FROM [__mj_BizAppsAccounting].[JournalEntryBatch] WHERE [ID] = @batchId);
                    `);
            } else if (bs.finalStatus === 'Failed') {
                await runtime.pool.request()
                    .input('batchId', batchId)
                    .input('sentBy', userIds.claire)
                    .query(`
                        UPDATE [__mj_BizAppsAccounting].[JournalEntryBatch]
                        SET [Status] = 'Sent',
                            [SentAt] = DATEADD(MINUTE, -12, SYSDATETIMEOFFSET()),
                            [SentByUserID] = @sentBy,
                            [SendAttemptCount] = 1
                        WHERE [ID] = @batchId AND [Status] = 'Approved';
                    `);
                await runtime.pool.request()
                    .input('batchId', batchId)
                    .input('errMsg', bs.errorMessage)
                    .query(`
                        UPDATE [__mj_BizAppsAccounting].[JournalEntryBatch]
                        SET [Status] = 'Failed',
                            [ErrorMessage] = @errMsg
                        WHERE [ID] = @batchId AND [Status] = 'Sent';
                    `);
            }
        }

        // Restore BooksClosedThroughDate cutoffs so Periods page shows crisp closed months!
        for (const c of COMPANY_SPECS) {
            const cp = await provider.GetEntityObject('MJ_BizApps_Accounting: Accounting Company Profiles', claireUser);
            await loadById(cp, companyIds[c.key]);
            cp.BooksClosedThroughDate = new Date(`${c.closedThrough}T00:00:00Z`);
            await requireSave(cp, `Restore BooksClosedThroughDate on ${c.code}`);
        }
        log(`Verified 6 ERP Journal Entry Batches across Posted (3), Approved (1), Pending (1), and Failed (1) stages`);

        // 10. Finance Exceptions (3 Open + 1 Reviewed)
        const exTypes = await findRows('MJ_BizApps_Accounting: Finance Exception Types', '', ['ID', 'Code']);
        const exTypeByCode = new Map(exTypes.map((t) => [t.Code, t.ID]));
        const jeEntityId = provider.EntityByName('MJ_BizApps_Accounting: Journal Entries')?.ID;

        const EXC_SPECS = [
            {
                dedupe: 'ICF-EXC-2026-001',
                typeCode: 'WON_DEAL_ORDER_NOT_CONFIRMED',
                company: 'hq',
                jeKey: 'je_nov_hq_open_3',
                amount: 38500,
                date: '2026-11-22',
                summary: 'Hokkaido Artisan Dairy Guild sponsorship deal marked Won 9 days ago with unconfirmed order.',
                status: 'Open',
                creator: userIds.marco,
            },
            {
                dedupe: 'ICF-EXC-2026-002',
                typeCode: 'PRICE_BELOW_ENGINE_UNAPPROVED',
                company: 'hq',
                jeKey: 'je_nov_hq_open_1',
                amount: 1320,
                date: '2026-11-14',
                summary: 'Midwest Chapter early-renewal concession ($1,320) booked below catalog rate without VP override.',
                status: 'Open',
                creator: userIds.marco,
            },
            {
                dedupe: 'ICF-EXC-2026-003',
                typeCode: 'PROGRESS_JUDGMENT_CALL',
                company: 'eu',
                jeKey: 'je_nov_eu_open_1',
                amount: 18400,
                date: '2026-11-19',
                summary: 'First percentage-of-completion milestone attested on Basel PDO raw-milk audit contract (EUR 18,400).',
                status: 'Open',
                creator: userIds.marco,
            },
            {
                dedupe: 'ICF-EXC-2026-004',
                typeCode: 'PROGRESS_UNATTESTED',
                company: 'lab',
                jeKey: 'je_nov_lab_open_1',
                amount: 4200,
                date: '2026-10-28',
                summary: 'Vermont Sensory Lab Q3 calibration retainer cleared after signed lab report verification.',
                status: 'Reviewed',
                creator: userIds.marco,
                reviewNote: 'Verified signed sensory calibration certificate #VT-2026-884.',
            },
        ];

        for (const ex of EXC_SPECS) {
            const typeId = exTypeByCode.get(ex.typeCode);
            if (!typeId || !jeEntityId) continue;
            const existing = await findOne(
                'MJ_BizApps_Accounting: Finance Exceptions',
                `DedupeKey = '${q(ex.dedupe)}'`,
                ['ID'],
            );
            if (existing) continue;
            // Insert via SQL or BaseEntity (FinanceExceptionEntityServer may restrict direct create to system/internal)
            const rec = await provider.GetEntityObject('MJ_BizApps_Accounting: Finance Exceptions', sysUser);
            rec.NewRecord();
            rec.FinanceExceptionTypeID = typeId;
            rec.SourceEntityID = jeEntityId;
            rec.SourceRecordID = jeIds[ex.jeKey];
            rec.CompanyID = companyIds[ex.company];
            rec.Amount = ex.amount;
            rec.ExceptionDate = new Date(`${ex.date}T00:00:00Z`);
            rec.DetectedAt = new Date();
            rec.Summary = ex.summary;
            rec.DedupeKey = ex.dedupe;
            rec.SourceCreatedByUserID = ex.creator;
            rec.CreatorUnresolved = false;
            rec.Status = 'Open';
            await requireSave(rec, `FinanceException ${ex.dedupe}`);
            if (ex.status === 'Reviewed') {
                const clrRes = await routeOp(claireToken, 'Accounting.ClearFinanceException', {
                    FinanceExceptionID: rec.ID,
                    Status: 'Reviewed',
                    ReviewNote: ex.reviewNote,
                });
                if (!clrRes.Success) {
                    throw new Error(`ClearFinanceException(${ex.dedupe}) failed: ${clrRes.ErrorMessage}`);
                }
            }
        }
        log(`Verified 4 ICF Finance Exceptions (3 Open, 1 Reviewed)`);

        log('DONE — International Cheese Federation (More Cheese) Accounting showcase world is ready!');
    } finally {
        await runtime.close();
    }
}

main().catch((err) => {
    console.error('[ICF-Accounting-Seed] FATAL:', err);
    process.exit(1);
});
