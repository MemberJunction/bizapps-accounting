#!/usr/bin/env node
/**
 * Guard PostgreSQL parity for stored queries and SQL filter metadata.
 *
 * Checks:
 *  1. Every stored query JSON under metadata/queries/ referencing `@file:SQL/<stem>.sql`
 *     has a matching `metadata/queries/SQL/<stem>.pg.sql` file and a `postgresql` entry
 *     in `relatedEntities["MJ: Query SQLs"]`.
 *  2. No orphaned `.pg.sql` files exist in `metadata/queries/SQL/` without a matching
 *     T-SQL file and query JSON reference.
 *  3. `.pg.sql` files contain no T-SQLisms (bracketed identifiers, `N'...'`, `ISNULL(`,
 *     `DATEFROMPARTS(`, `GETDATE(`, `GETUTCDATE(`, `DATEADD(`, `DATEDIFF(`, `SELECT TOP`,
 *     `AS BIT`, `NVARCHAR`, `YEAR(`/`MONTH(`/`DAY(`, mixed-case `__mj_BizApps*` schemas,
 *     or `NOLOCK`) outside SQL comments/string literals, and preserve Nunjucks variables.
 *  4. Every metadata record under `metadata/row-level-security-filters/` or
 *     `metadata/record-processes/` whose SQL filter text contains T-SQL `[...]` brackets
 *     provides a non-empty `postgresql` variant in `PlatformVariants`.
 *
 * Usage:
 *   node ./.github/scripts/check-pg-query-parity.mjs [repo-root]
 *   node ./.github/scripts/check-pg-query-parity.mjs --self-test
 */
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PG_DIALECT_LOOKUP = '@lookup:MJ: SQL Dialects.PlatformKey=postgresql';
const UUID_RE = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/;

/**
 * Strip SQL comments (`-- ...` and `/* ... *\/`) while preserving string literals.
 * Optionally replaces single-quoted string contents with empty quotes so regexes
 * checking SQL tokens do not match words inside string literals.
 */
export function stripSqlCommentsAndStrings(sql, { stripStrings = true } = {}) {
  let out = '';
  let i = 0;
  const len = sql.length;

  while (i < len) {
    const ch = sql[i];
    const next = sql[i + 1];

    // Line comment
    if (ch === '-' && next === '-') {
      i += 2;
      while (i < len && sql[i] !== '\n') i++;
      if (i < len) out += '\n';
      i++;
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(sql[i] === '*' && sql[i + 1] === '/')) {
        if (sql[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      out += ' ';
      continue;
    }

    // Single-quoted string literal (preserve leading N before quote for T-SQL detection)
    if (ch === "'") {
      out += "'";
      i++;
      while (i < len) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          if (!stripStrings) out += "''";
          i += 2;
        } else if (sql[i] === "'") {
          out += "'";
          i++;
          break;
        } else {
          if (!stripStrings) out += sql[i];
          else if (sql[i] === '\n') out += '\n';
          i++;
        }
      }
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

const TSQL_PATTERNS = [
  { name: 'bracketed identifier', re: /\[[A-Za-z_][A-Za-z0-9_]*\]/ },
  { name: "T-SQL national string literal (N'...')", re: /(?<![A-Za-z0-9_])N'/ },
  { name: 'ISNULL()', re: /\bISNULL\s*\(/i },
  { name: 'DATEFROMPARTS()', re: /\bDATEFROMPARTS\s*\(/i },
  { name: 'GETUTCDATE()', re: /\bGETUTCDATE\s*\(/i },
  { name: 'GETDATE()', re: /\bGETDATE\s*\(/i },
  { name: 'DATEADD()', re: /\bDATEADD\s*\(/i },
  { name: 'DATEDIFF()', re: /\bDATEDIFF\s*\(/i },
  { name: 'T-SQL YEAR()/MONTH()/DAY()', re: /(?<!\.)\b(?:YEAR|MONTH|DAY)\s*\(/i },
  { name: 'SELECT TOP', re: /\bSELECT\s+(?:DISTINCT\s+)?TOP\s*(?:\(|\d)/i },
  { name: 'AS BIT cast', re: /\bAS\s+BIT\b/i },
  { name: 'NVARCHAR type', re: /\bNVARCHAR\b/i },
  { name: 'UNIQUEIDENTIFIER type', re: /\bUNIQUEIDENTIFIER\b/i },
  { name: 'DATETIME2/DATETIMEOFFSET type', re: /\bDATETIME(?:2|OFFSET)\b/i },
  { name: 'NOLOCK hint', re: /\bNOLOCK\b/i },
  { name: 'mixed-case BizApps schema qualifier', re: /"?__mj_BizApps[A-Za-z]+"?/ },
];

/** Return list of T-SQLism descriptions found in a PostgreSQL SQL string. */
export function findTsqlisms(pgSql) {
  const cleaned = stripSqlCommentsAndStrings(pgSql, { stripStrings: true });
  const hits = [];
  for (const { name, re } of TSQL_PATTERNS) {
    if (re.test(cleaned)) {
      hits.push(name);
    }
  }
  return hits;
}

/** Extract unique Nunjucks variable names (`{{ varName ... }}`) from SQL text. */
export function extractNunjucksVars(sql) {
  const vars = new Set();
  for (const match of sql.matchAll(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)/g)) {
    vars.add(match[1]);
  }
  return [...vars].sort();
}

function readJsonRecords(filePath, errors) {
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(filePath, 'utf8'));
  } catch (err) {
    errors.push(`${filePath}: invalid JSON (${err.message})`);
    return [];
  }
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === 'object') return [parsed];
  return [];
}

function listMetadataJsonFiles(dir) {
  if (!existsSync(dir)) return [];
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.mj-sync.json' || entry.name === '.backups') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listMetadataJsonFiles(full));
    } else if (entry.name.endsWith('.json')) {
      results.push(full);
    }
  }
  return results.sort();
}

/**
 * Validate PostgreSQL parity for stored queries and filter metadata under `rootDir`.
 * Returns `{ errors: string[], stats: { queriesChecked, pgFilesChecked, filterRecordsChecked } }`.
 */
export function checkPgQueryParity(rootDir) {
  const errors = [];
  const stats = { queriesChecked: 0, pgFilesChecked: 0, filterRecordsChecked: 0 };

  const queriesDir = path.join(rootDir, 'metadata', 'queries');
  const sqlDir = path.join(queriesDir, 'SQL');

  const referencedPgFiles = new Set();
  const seenQuerySqlIds = new Set();

  // 1. Validate query JSON files & their PG SQL counterparts
  if (existsSync(queriesDir)) {
    const queryJsonFiles = listMetadataJsonFiles(queriesDir);
    for (const jsonPath of queryJsonFiles) {
      const relJson = path.relative(rootDir, jsonPath);
      const records = readJsonRecords(jsonPath, errors);

      for (const rec of records) {
        const fields = rec?.fields;
        if (!fields || typeof fields.SQL !== 'string') continue;

        const fileRefMatch = /^@file:(SQL\/(.+?)\.sql)$/.exec(fields.SQL.trim());
        if (!fileRefMatch) continue;

        stats.queriesChecked++;
        const queryName = fields.Name || relJson;
        const tsqlRel = fileRefMatch[1];
        const stem = fileRefMatch[2];
        const expectedPgRef = `@file:SQL/${stem}.pg.sql`;
        const tsqlAbs = path.join(queriesDir, tsqlRel);
        const pgAbs = path.join(sqlDir, `${stem}.pg.sql`);

        if (!existsSync(tsqlAbs)) {
          errors.push(`${relJson} (${queryName}): referenced T-SQL file missing: metadata/queries/${tsqlRel}`);
        }

        if (!existsSync(pgAbs)) {
          errors.push(`${relJson} (${queryName}): missing PostgreSQL query file metadata/queries/SQL/${stem}.pg.sql`);
        }

        // Check relatedEntities["MJ: Query SQLs"]
        const querySqls = rec?.relatedEntities?.['MJ: Query SQLs'];
        if (!Array.isArray(querySqls) || querySqls.length === 0) {
          errors.push(
            `${relJson} (${queryName}): missing relatedEntities["MJ: Query SQLs"] entry for postgresql dialect`
          );
          continue;
        }

        const pgEntries = querySqls.filter(
          (entry) => entry?.fields?.SQLDialectID === PG_DIALECT_LOOKUP
        );

        if (pgEntries.length === 0) {
          errors.push(
            `${relJson} (${queryName}): relatedEntities["MJ: Query SQLs"] has no entry with SQLDialectID "${PG_DIALECT_LOOKUP}"`
          );
          continue;
        }

        if (pgEntries.length > 1) {
          errors.push(
            `${relJson} (${queryName}): duplicate postgresql entries in relatedEntities["MJ: Query SQLs"]`
          );
        }

        const pgEntry = pgEntries[0];
        if (pgEntry.fields?.QueryID !== '@parent:ID') {
          errors.push(
            `${relJson} (${queryName}): postgresql MJ: Query SQLs entry must set QueryID to "@parent:ID"`
          );
        }

        if (pgEntry.fields?.SQL !== expectedPgRef) {
          errors.push(
            `${relJson} (${queryName}): postgresql MJ: Query SQLs entry SQL should be "${expectedPgRef}", got "${pgEntry.fields?.SQL ?? ''}"`
          );
        } else {
          referencedPgFiles.add(`${stem}.pg.sql`);
        }

        const pkId = pgEntry.primaryKey?.ID;
        if (typeof pkId !== 'string' || !UUID_RE.test(pkId)) {
          errors.push(
            `${relJson} (${queryName}): postgresql MJ: Query SQLs entry must have a valid UUID in primaryKey.ID`
          );
        } else {
          const upper = pkId.toUpperCase();
          if (seenQuerySqlIds.has(upper)) {
            errors.push(`${relJson} (${queryName}): duplicate MJ: Query SQLs primaryKey.ID ${pkId}`);
          }
          seenQuerySqlIds.add(upper);
        }

        // Compare Nunjucks parameters if both SQL files exist
        if (existsSync(tsqlAbs) && existsSync(pgAbs)) {
          const tsqlVars = extractNunjucksVars(readFileSync(tsqlAbs, 'utf8'));
          const pgVars = extractNunjucksVars(readFileSync(pgAbs, 'utf8'));
          if (JSON.stringify(tsqlVars) !== JSON.stringify(pgVars)) {
            errors.push(
              `${relJson} (${queryName}): Nunjucks template variables differ between .sql (${JSON.stringify(tsqlVars)}) and .pg.sql (${JSON.stringify(pgVars)})`
            );
          }
        }
      }
    }
  }

  // 2. Scan metadata/queries/SQL/ for missing .pg.sql, orphaned .pg.sql, and T-SQLisms
  if (existsSync(sqlDir)) {
    const sqlFiles = readdirSync(sqlDir).sort();
    const tsqlStems = new Set();
    const pgFiles = [];

    for (const file of sqlFiles) {
      if (file.endsWith('.pg.sql')) {
        pgFiles.push(file);
      } else if (file.endsWith('.sql')) {
        tsqlStems.add(file.slice(0, -'.sql'.length));
      }
    }

    for (const stem of tsqlStems) {
      const pgName = `${stem}.pg.sql`;
      if (!pgFiles.includes(pgName)) {
        const msg = `metadata/queries/SQL/${stem}.sql has no matching ${pgName}`;
        if (!errors.some((e) => e.includes(`metadata/queries/SQL/${pgName}`))) {
          errors.push(msg);
        }
      }
    }

    for (const pgFile of pgFiles) {
      stats.pgFilesChecked++;
      const stem = pgFile.slice(0, -'.pg.sql'.length);
      if (!tsqlStems.has(stem)) {
        errors.push(`metadata/queries/SQL/${pgFile}: orphaned .pg.sql file (no matching ${stem}.sql)`);
      } else if (!referencedPgFiles.has(pgFile)) {
        errors.push(
          `metadata/queries/SQL/${pgFile}: orphaned .pg.sql file (not wired via relatedEntities["MJ: Query SQLs"] in metadata/queries/)`
        );
      }

      const content = readFileSync(path.join(sqlDir, pgFile), 'utf8');
      const tsqlisms = findTsqlisms(content);
      if (tsqlisms.length > 0) {
        errors.push(
          `metadata/queries/SQL/${pgFile}: contains T-SQLism(s): ${tsqlisms.join(', ')}`
        );
      }
    }
  }

  // 3. Scan RLS filters and record processes for unguarded [bracketed] SQL without PG PlatformVariants
  const filterDirs = [
    path.join(rootDir, 'metadata', 'row-level-security-filters'),
    path.join(rootDir, 'metadata', 'record-processes'),
  ];
  const candidateFilterFields = ['FilterText', 'Filter', 'Condition', 'WhereClause', 'SQL'];

  for (const dir of filterDirs) {
    if (!existsSync(dir)) continue;
    for (const jsonPath of listMetadataJsonFiles(dir)) {
      const relJson = path.relative(rootDir, jsonPath);
      const records = readJsonRecords(jsonPath, errors);

      for (const rec of records) {
        const fields = rec?.fields;
        if (!fields || typeof fields !== 'object') continue;
        stats.filterRecordsChecked++;

        const recName = fields.Name || rec?.primaryKey?.ID || relJson;
        let variants = null;
        let variantsParseError = null;
        if (typeof fields.PlatformVariants === 'string' && fields.PlatformVariants.trim().length > 0) {
          try {
            variants = JSON.parse(fields.PlatformVariants);
          } catch (err) {
            variantsParseError = err.message;
          }
        } else if (fields.PlatformVariants && typeof fields.PlatformVariants === 'object') {
          variants = fields.PlatformVariants;
        }

        for (const fieldName of candidateFilterFields) {
          const val = fields[fieldName];
          if (typeof val !== 'string' || !val.trim()) continue;
          const cleaned = stripSqlCommentsAndStrings(val, { stripStrings: true });
          if (!/\[[A-Za-z_][A-Za-z0-9_]*\]/.test(cleaned)) continue;

          if (variantsParseError) {
            errors.push(`${relJson} (${recName}): invalid PlatformVariants JSON (${variantsParseError})`);
            continue;
          }

          const pgVariant = variants?.[fieldName]?.postgresql;
          if (typeof pgVariant !== 'string' || pgVariant.trim().length === 0) {
            errors.push(
              `${relJson} (${recName}): ${fieldName} uses T-SQL bracketed identifiers without a PlatformVariants.${fieldName}.postgresql variant`
            );
          } else {
            const pgHits = findTsqlisms(pgVariant);
            if (pgHits.length > 0) {
              errors.push(
                `${relJson} (${recName}): PlatformVariants.${fieldName}.postgresql contains T-SQLism(s): ${pgHits.join(', ')}`
              );
            }
          }
        }
      }
    }
  }

  return { errors, stats };
}

function writeFixtureFile(root, relPath, content) {
  const full = path.join(root, relPath);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, content, 'utf8');
}

function makeQueryRecord({ stem, includePgRelated = true, pgSqlRef = `@file:SQL/${stem}.pg.sql` }) {
  const rec = {
    fields: {
      Name: `Query ${stem}`,
      SQL: `@file:SQL/${stem}.sql`,
    },
    relatedEntities: {},
    primaryKey: { ID: '11111111-1111-4111-8111-111111111111' },
  };
  if (includePgRelated) {
    rec.relatedEntities['MJ: Query SQLs'] = [
      {
        fields: {
          QueryID: '@parent:ID',
          SQLDialectID: PG_DIALECT_LOOKUP,
          SQL: pgSqlRef,
        },
        primaryKey: { ID: '22222222-2222-4222-8222-222222222222' },
      },
    ];
  }
  return JSON.stringify([rec], null, 2);
}

function runSelfTest() {
  const assertCase = (name, setup, expectPass, expectedSubstrings = []) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pg-query-parity-test-'));
    try {
      setup(dir);
      const { errors } = checkPgQueryParity(dir);
      if (expectPass && errors.length > 0) {
        throw new Error(`Case "${name}" expected pass, but got errors:\n  ${errors.join('\n  ')}`);
      }
      if (!expectPass && errors.length === 0) {
        throw new Error(`Case "${name}" expected failure, but passed with 0 errors`);
      }
      for (const sub of expectedSubstrings) {
        if (!errors.some((e) => e.includes(sub))) {
          throw new Error(
            `Case "${name}" expected error containing "${sub}", got:\n  ${errors.join('\n  ')}`
          );
        }
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  // 1. Clean passing fixture (query + .pg.sql + MJ: Query SQLs + guarded RLS filter)
  assertCase(
    'valid query and guarded RLS filter',
    (dir) => {
      writeFixtureFile(dir, 'metadata/queries/.sample.json', makeQueryRecord({ stem: 'sample' }));
      writeFixtureFile(
        dir,
        'metadata/queries/SQL/sample.sql',
        "SELECT fe.ID FROM [__mj_BizAppsAccounting].vwFinanceExceptions fe WHERE fe.Status <> N'Open';"
      );
      writeFixtureFile(
        dir,
        'metadata/queries/SQL/sample.pg.sql',
        '-- Comments mentioning DATEFROMPARTS( or [__mj_BizAppsAccounting] are ignored\nSELECT fe."ID" FROM __mj_bizappsaccounting."vwFinanceExceptions" fe WHERE fe."Status" <> \'Open\';'
      );
      writeFixtureFile(
        dir,
        'metadata/row-level-security-filters/.rls.json',
        JSON.stringify([
          {
            fields: {
              Name: 'Guarded RLS',
              FilterText: '[ID] IN (SELECT [ID] FROM [__mj].[RecordAccessGrant] WHERE [ExpiresAt] > GETUTCDATE())',
              PlatformVariants: JSON.stringify({
                FilterText: {
                  postgresql: '"ID" IN (SELECT "ID" FROM "__mj"."RecordAccessGrant" WHERE "ExpiresAt" > NOW())',
                },
              }),
            },
          },
        ])
      );
    },
    true
  );

  // 2. Missing .pg.sql
  assertCase(
    'missing .pg.sql',
    (dir) => {
      writeFixtureFile(dir, 'metadata/queries/.sample.json', makeQueryRecord({ stem: 'sample' }));
      writeFixtureFile(dir, 'metadata/queries/SQL/sample.sql', 'SELECT 1;');
    },
    false,
    ['missing PostgreSQL query file metadata/queries/SQL/sample.pg.sql']
  );

  // 3. Missing MJ: Query SQLs postgresql entry
  assertCase(
    'missing MJ: Query SQLs postgresql entry',
    (dir) => {
      writeFixtureFile(
        dir,
        'metadata/queries/.sample.json',
        makeQueryRecord({ stem: 'sample', includePgRelated: false })
      );
      writeFixtureFile(dir, 'metadata/queries/SQL/sample.sql', 'SELECT 1;');
      writeFixtureFile(dir, 'metadata/queries/SQL/sample.pg.sql', 'SELECT 1;');
    },
    false,
    ['missing relatedEntities["MJ: Query SQLs"]']
  );

  // 4. Orphaned .pg.sql
  assertCase(
    'orphaned .pg.sql',
    (dir) => {
      writeFixtureFile(dir, 'metadata/queries/SQL/orphan.pg.sql', 'SELECT 1;');
    },
    false,
    ['orphaned .pg.sql file']
  );

  // 5. T-SQLisms in .pg.sql
  assertCase(
    'T-SQLisms in .pg.sql',
    (dir) => {
      writeFixtureFile(dir, 'metadata/queries/.bad.json', makeQueryRecord({ stem: 'bad' }));
      writeFixtureFile(dir, 'metadata/queries/SQL/bad.sql', 'SELECT 1;');
      writeFixtureFile(
        dir,
        'metadata/queries/SQL/bad.pg.sql',
        "SELECT TOP 5 DATEFROMPARTS(YEAR(a), MONTH(a), 1), ISNULL(b, 0), CAST(1 AS BIT) FROM [__mj_BizAppsAccounting].Foo WHERE c = N'Open';"
      );
    },
    false,
    [
      'bracketed identifier',
      "T-SQL national string literal (N'...')",
      'ISNULL()',
      'DATEFROMPARTS()',
      'SELECT TOP',
      'AS BIT cast',
      'mixed-case BizApps schema qualifier',
    ]
  );

  // 6. Unguarded [schema] brackets in RLS filter without PG PlatformVariants
  assertCase(
    'unguarded RLS filter without PlatformVariants',
    (dir) => {
      writeFixtureFile(
        dir,
        'metadata/row-level-security-filters/.unguarded.json',
        JSON.stringify([
          {
            fields: {
              Name: 'Unguarded RLS',
              FilterText: '[ID] IN (SELECT [ID] FROM [__mj].[RecordAccessGrant])',
            },
          },
        ])
      );
    },
    false,
    ['PlatformVariants.FilterText.postgresql']
  );

  // 7. Unguarded [schema] brackets in record-processes without PG PlatformVariants
  assertCase(
    'unguarded record-process filter without PlatformVariants',
    (dir) => {
      writeFixtureFile(
        dir,
        'metadata/record-processes/.unguarded.json',
        JSON.stringify([
          {
            fields: {
              Name: 'Unguarded Process',
              FilterText: 'EXISTS (SELECT 1 FROM [__mj_BizAppsAccounting].[JournalEntry])',
            },
          },
        ])
      );
    },
    false,
    ['PlatformVariants.FilterText.postgresql']
  );

  console.log('check-pg-query-parity self-test passed (7/7 cases)');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  if (process.argv[2] === '--self-test') {
    try {
      runSelfTest();
    } catch (err) {
      console.error(`check-pg-query-parity self-test FAILED: ${err.message}`);
      process.exit(1);
    }
  } else {
    const rootDir = path.resolve(process.argv[2] ?? process.cwd());
    const { errors, stats } = checkPgQueryParity(rootDir);
    if (errors.length > 0) {
      console.error(`PostgreSQL query/filter parity check failed with ${errors.length} error(s):`);
      for (const err of errors) {
        console.error(`  - ${err}`);
      }
      process.exit(1);
    }
    console.log(
      `PostgreSQL query/filter parity check passed (${stats.queriesChecked} queries, ${stats.pgFilesChecked} .pg.sql files, ${stats.filterRecordsChecked} filter records).`
    );
  }
}
