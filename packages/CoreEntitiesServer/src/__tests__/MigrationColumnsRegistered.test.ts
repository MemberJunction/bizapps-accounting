/**
 * @fileoverview Contract: a column a migration adds to an existing table must reach MJ's metadata and
 * this repo's generated code, on both database platforms.
 *
 * MJ reads and writes every entity through its base view (`SELECT *`). When the view returns a column
 * that has no `EntityField` row:
 *   - SQL Server saves fail. The provider declares `@ResultTable` from the entity's fields, and
 *     `INSERT INTO @ResultTable EXEC spCreate…/spUpdate…` receives every view column ("Column name or
 *     number of supplied values does not match table definition").
 *   - Loading a record throws `Field <X> does not exist on <Entity>` (`BaseEntity.SetMany`).
 * And when the field exists in metadata but not in the generated GraphQL type, a client save asks the
 * server for a field its schema does not have.
 *
 * Issue #563: V202612170000 added the persisted computed columns `GLAccountLink.RecordUUID`,
 * `JournalEntry.LinkedRecordUUID` and `FinanceException.SourceRecordUUID` by hand. CodeGen never ran
 * for them, so no migration registered them and no generated class carried them, and every
 * GLAccountLink create failed on v7.0.0. `mj migrate` / `mj app install` refresh the views after the
 * app's migrations (so the column appears) but never insert EntityField rows (CodeGen does that, and a
 * host never runs CodeGen). This test fails the build when a migration repeats that.
 *
 * PostgreSQL differs for those three columns: its views were never re-expanded, so they do not return
 * them, and registering them there would be wrong (see PG_NOT_IN_BASE_VIEW). The test holds PG to that
 * state instead: the day a PG migration recreates one of those views, it must register the field.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const ENTITY_SUBCLASSES = path.join(REPO_ROOT, 'packages/Entities/src/generated/entity_subclasses.ts');
const GRAPHQL_TYPES = path.join(REPO_ROOT, 'packages/Server/src/generated/generated.ts');

/** CodeGen's prefix for this schema's generated Zod schemas and GraphQL object types. */
const CLASS_PREFIX = 'mjBizAppsAccounting';

type Dialect = 'sqlserver' | 'postgresql';

interface MigrationFile {
  readonly name: string;
  readonly sql: string;
}

interface AddedColumn {
  readonly migration: string;
  readonly table: string;
  readonly column: string;
}

/** Migrations of one dialect in Flyway order (B baseline first, then V by version). */
function loadMigrations(dialect: Dialect): MigrationFile[] {
  const dir = path.join(REPO_ROOT, dialect === 'sqlserver' ? 'migrations' : 'migrations-pg');
  const names = fs
    .readdirSync(dir)
    .filter((n) => n.endsWith('.sql') && /^[BV]\d+__/.test(n))
    .sort((a, b) => flywayVersion(a).localeCompare(flywayVersion(b)) || a.localeCompare(b));
  if (names.length === 0) {
    throw new Error(`No migrations found in ${dir}`);
  }
  return names.map((name) => ({ name, sql: stripComments(fs.readFileSync(path.join(dir, name), 'utf8')) }));
}

function flywayVersion(fileName: string): string {
  const match = /^[BV](\d+)__/.exec(fileName);
  if (!match) {
    throw new Error(`Not a Flyway migration file name: ${fileName}`);
  }
  return match[1];
}

/** Strips block and `--` line comments so commented-out DDL is never counted. */
function stripComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '');
}

const IDENT = String.raw`(?:\[([^\]]+)\]|"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*))`;
/** This app's schema in any spelling; MJ core (`${mjSchema}`, `__mj`) tables are not ours to register. */
const APP_SCHEMA = String.raw`(?:\[?\$\{flyway:defaultSchema\}\]?|"?\$\{flyway:defaultSchema\}"?|\[?__mj_BizAppsAccounting\]?|"?__mj_bizappsaccounting"?)`;

/** Splits on commas that are not inside parentheses or string literals. */
function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inString = false;
  let current = '';
  for (const ch of text) {
    if (ch === "'") inString = !inString;
    if (!inString && ch === '(') depth++;
    if (!inString && ch === ')') depth--;
    if (!inString && depth === 0 && ch === ',') {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  parts.push(current);
  return parts;
}

/**
 * Columns added to one of this app's tables by `ALTER TABLE … ADD [COLUMN] <name> …`, every column of a
 * comma-separated list included. Skips constraints and MJ's own `__mj_*` timestamps (CodeGen owns those).
 */
function findAddedColumns(migrations: MigrationFile[]): AddedColumn[] {
  const alter = new RegExp(String.raw`ALTER\s+TABLE\s+${APP_SCHEMA}\s*\.\s*${IDENT}\s+ADD\s+`, 'gi');
  const columnName = new RegExp(String.raw`^\s*(?:ADD\s+)?(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?${IDENT}`, 'i');
  const added: AddedColumn[] = [];
  for (const m of migrations) {
    for (const match of m.sql.matchAll(alter)) {
      const table = match[1] ?? match[2] ?? match[3];
      const rest = m.sql.slice((match.index ?? 0) + match[0].length);
      const end = rest.search(/;|\n\s*GO\b/i);
      for (const segment of splitTopLevel(end === -1 ? rest : rest.slice(0, end))) {
        const col = columnName.exec(segment);
        if (!col) continue;
        const column = col[1] ?? col[2] ?? col[3];
        if (/^(CONSTRAINT|PRIMARY|FOREIGN|UNIQUE|CHECK|DEFAULT)$/i.test(column) || column.startsWith('__mj_')) {
          continue;
        }
        added.push({ migration: m.name, table, column });
      }
    }
  }
  return added;
}

/** True when a later migration drops the table or the column, so there is nothing left to register. */
function isDroppedLater(c: AddedColumn, migrations: MigrationFile[]): boolean {
  const after = migrations.slice(migrations.findIndex((m) => m.name === c.migration) + 1).map((m) => m.sql).join('\n');
  const q = (name: string) => String.raw`(?:\[${name}\]|"${name}"|\b${name}\b)`;
  const dropTable = new RegExp(String.raw`DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:\S+\.)?${q(c.table)}`, 'i');
  const dropColumn = new RegExp(String.raw`ALTER\s+TABLE\s+(?:\S+\.)?${q(c.table)}\s+DROP\s+COLUMN\s+(?:IF\s+EXISTS\s+)?${q(c.column)}`, 'i');
  return dropTable.test(after) || dropColumn.test(after);
}

interface InsertBlock {
  /** The statement text, up to its batch or statement end. */
  readonly text: string;
  /** The whole migration it is in, for the variable declarations the statement may use. */
  readonly migrationSql: string;
}

/** Every `INSERT INTO <mj>.EntityField` statement. */
function entityFieldInsertBlocks(migrations: MigrationFile[]): InsertBlock[] {
  const insert = /INSERT\s+INTO\s+(?:\[[^\]]+\]|"[^"]+"|\$\{[^}]+\}|\w+)\s*\.\s*(?:\[EntityField\]|"EntityField"|EntityField(?![A-Za-z0-9_]))/gi;
  const blocks: InsertBlock[] = [];
  for (const m of migrations) {
    for (const match of m.sql.matchAll(insert)) {
      const rest = m.sql.slice(match.index ?? 0);
      const end = rest.search(/\n\s*GO\b|\bEND\s*;|ON\s+CONFLICT\b|;\s*\n/i);
      blocks.push({ text: end === -1 ? rest : rest.slice(0, end), migrationSql: m.sql });
    }
  }
  return blocks;
}

interface EntityRef {
  /** Lower case. */
  readonly id: string;
  readonly name: string;
}

/**
 * The entity of each of this app's tables (keyed by lower-case table name), from CodeGen's
 * `INSERT INTO <mj>.Entity` rows, whose VALUES open with the entity ID and name and give the base table
 * just before the base view.
 */
function entitiesByTable(migrations: MigrationFile[]): Map<string, EntityRef> {
  const insert = /INSERT\s+INTO\s+(?:\[[^\]]+\]|"[^"]+"|\$\{[^}]+\}|\w+)\s*\.\s*(?:\[Entity\]|"Entity"|Entity(?![A-Za-z0-9_]))\s*\(/gi;
  const entities = new Map<string, EntityRef>();
  for (const m of migrations) {
    for (const match of m.sql.matchAll(insert)) {
      const rest = m.sql.slice(match.index ?? 0);
      const end = rest.search(/\n\s*GO\b|;\s*\n/i);
      const block = end === -1 ? rest : rest.slice(0, end);
      const head = /VALUES\s*\(\s*'([0-9A-Fa-f-]{36})'\s*,\s*'([^']+)'/i.exec(block);
      const table = /'([A-Za-z_][A-Za-z0-9_]*)',\s*'vw[A-Za-z0-9_]*'/.exec(block);
      if (head && table) entities.set(table[1].toLowerCase(), { id: head[1].toLowerCase(), name: head[2] });
    }
  }
  return entities;
}

/**
 * True when an EntityField insert names the column and targets the column's own entity: by its ID
 * literal, by its name (PG resolves the ID with a subquery), or through a variable its migration
 * declares from either (`DECLARE @JournalEntryEntityID UNIQUEIDENTIFIER = (SELECT … WHERE [Name] = …)`).
 */
function isRegistered(c: AddedColumn, blocks: InsertBlock[], entities: Map<string, EntityRef>): boolean {
  const entity = entities.get(c.table.toLowerCase());
  if (!entity) return false;
  const literal = new RegExp(String.raw`N?'${c.column}'`);
  const namesEntity = (sql: string): boolean => sql.toLowerCase().includes(`'${entity.id}'`) || sql.includes(`'${entity.name}'`);
  const targetsEntity = (b: InsertBlock): boolean =>
    namesEntity(b.text) ||
    [...b.migrationSql.matchAll(/DECLARE\s+@(\w+)\s+UNIQUEIDENTIFIER\s*=\s*(\([^;]*?\)|'[^']*')/gi)].some(
      (d) => namesEntity(d[2]) && new RegExp(String.raw`@${d[1]}\b`).test(b.text),
    );
  return blocks.some((b) => literal.test(b.text) && targetsEntity(b));
}

/** The body of `<opener> { … }` / `<opener>({ … })` in a generated file, or undefined when absent. */
function classBody(source: string, opener: string): string | undefined {
  const start = source.indexOf(opener);
  if (start === -1) return undefined;
  const next = source.slice(start + opener.length).search(/\nexport (?:const|class) /);
  return next === -1 ? source.slice(start) : source.slice(start, start + opener.length + next);
}

function liveAddedColumns(dialect: Dialect): AddedColumn[] {
  const migrations = loadMigrations(dialect);
  return findAddedColumns(migrations).filter((c) => !isDroppedLater(c, migrations));
}

const RECORD_UUID_COLUMNS = ['RecordUUID', 'LinkedRecordUUID', 'SourceRecordUUID'];

/**
 * The base views that return each #563 column once they are refreshed or recreated, inner view first
 * (vwJournalEntries is layered on vwJournalEntriesGenerated).
 */
const RECORD_UUID_VIEWS: Readonly<Record<string, readonly string[]>> = {
  'GLAccountLink.RecordUUID': ['vwGLAccountLinks'],
  'JournalEntry.LinkedRecordUUID': ['vwJournalEntriesGenerated', 'vwJournalEntries'],
  'FinanceException.SourceRecordUUID': ['vwFinanceExceptions'],
};

/**
 * PostgreSQL only: #563 columns whose PG base views have not yet been recreated, so they are not
 * returned and must NOT be registered (MJ's refresh deletes such a field, and their 314-338 char
 * generated expressions overflow EntityField.DefaultValue). See
 * V202612170200__v7.1.x__RecordUUID_EntityFields.pg.sql.
 *
 * `JournalEntry.LinkedRecordUUID` left this set in V202612171600 (golive #378), which recreated
 * `vwJournalEntriesGenerated`, shortened its generated expression to 178 characters, and registered
 * the field. The remaining exemptions hold only while no later PG migration recreates their views.
 */
const PG_NOT_IN_BASE_VIEW = new Set([
  'GLAccountLink.RecordUUID',
  'FinanceException.SourceRecordUUID',
]);

const key = (c: AddedColumn): string => `${c.table}.${c.column}`;

/** Migrations after the one that added the column, comments stripped, joined. */
function sqlAfter(c: AddedColumn, migrations: MigrationFile[]): string {
  return migrations
    .slice(migrations.findIndex((m) => m.name === c.migration) + 1)
    .map((m) => m.sql)
    .join('\n');
}

/** `CREATE [OR REPLACE|OR ALTER] VIEW` of the named view in any quoting, or a SQL Server `sp_refreshview` of it. */
function refreshesOrRecreates(view: string, sql: string): boolean {
  const name = String.raw`(?:\[${view}\]|"${view}"|\b${view}\b)`;
  const create = new RegExp(String.raw`CREATE\s+(?:OR\s+(?:REPLACE|ALTER)\s+)?VIEW\s+(?:\S+\.)?${name}`, 'i');
  const refresh = new RegExp(String.raw`sp_refreshview\s+N?'[^']*${name}[^']*'`, 'i');
  return create.test(sql) || refresh.test(sql);
}

describe('every column a migration adds is registered and generated (issue #563)', () => {
  for (const dialect of ['sqlserver', 'postgresql'] as const) {
    it(`${dialect}: each ALTER TABLE … ADD column its base view returns has an EntityField row in a migration`, () => {
      const migrations = loadMigrations(dialect);
      const blocks = entityFieldInsertBlocks(migrations);
      const entities = entitiesByTable(migrations);
      const added = liveAddedColumns(dialect);
      // Guard against a parser regression that would make this test pass vacuously.
      expect(added.map((c) => c.column)).toEqual(expect.arrayContaining([...RECORD_UUID_COLUMNS, 'ExternalBankAccountNumber']));
      expect([...entities.keys()]).toEqual(expect.arrayContaining(['glaccount', 'glaccountlink', 'journalentry', 'financeexception']));

      const missing = added
        .filter((c) => !(dialect === 'postgresql' && PG_NOT_IN_BASE_VIEW.has(key(c))))
        .filter((c) => !isRegistered(c, blocks, entities))
        .map((c) => `${key(c)} (added in ${c.migration})`);
      expect(missing, 'a base-view column with no EntityField row breaks every load and save of its entity').toEqual([]);
    });
  }

  it('sqlserver: the #563 views are refreshed after their columns are added', () => {
    // SQL Server binds `g.*` when a view is created. The views must be refreshed (or recreated) after the
    // column is added, or whether they return it depends on the host's history, not on the migrations.
    const migrations = loadMigrations('sqlserver');
    const added = liveAddedColumns('sqlserver').filter((c) => key(c) in RECORD_UUID_VIEWS);
    expect(added).toHaveLength(3);
    const stale = added.flatMap((c) =>
      RECORD_UUID_VIEWS[key(c)].filter((v) => !refreshesOrRecreates(v, sqlAfter(c, migrations))).map((v) => `${v} (for ${key(c)})`),
    );
    expect(stale).toEqual([]);
  });

  it('postgresql: no later migration recreates a view that would start returning an unregistered #563 column', () => {
    const migrations = loadMigrations('postgresql');
    const exempt = liveAddedColumns('postgresql').filter((c) => PG_NOT_IN_BASE_VIEW.has(key(c)));
    expect(exempt).toHaveLength(2);
    const recreated = exempt.flatMap((c) =>
      RECORD_UUID_VIEWS[key(c)].filter((v) => refreshesOrRecreates(v, sqlAfter(c, migrations))).map((v) => `${v} (for ${key(c)})`),
    );
    expect(recreated, 'register the field (with an expression under 255 characters) in the migration that recreates the view').toEqual([]);
  });

  it('each added column is a field of its generated entity class and GraphQL type', () => {
    const entities = fs.readFileSync(ENTITY_SUBCLASSES, 'utf8');
    const graphql = fs.readFileSync(GRAPHQL_TYPES, 'utf8');
    const added = [...liveAddedColumns('sqlserver'), ...liveAddedColumns('postgresql')];
    const problems = new Set<string>();
    for (const c of added) {
      // Generated code is shared by both platforms; the PG-only exemption does not apply to it.
      const schema = classBody(entities, `export const ${CLASS_PREFIX}${c.table}Schema = z.object(`);
      const type = classBody(graphql, `export class ${CLASS_PREFIX}${c.table}_ {`);
      if (!schema || !new RegExp(String.raw`\n\s*${c.column}:`).test(schema)) {
        problems.add(`${c.table}.${c.column}: missing from ${CLASS_PREFIX}${c.table}Schema (entity_subclasses.ts)`);
      }
      if (!type || !new RegExp(String.raw`\n\s*${c.column}\??:`).test(type)) {
        problems.add(`${c.table}.${c.column}: missing from GraphQL type ${CLASS_PREFIX}${c.table}_ (generated.ts)`);
      }
    }
    expect([...problems], 'run CodeGen against a database built from migrations and commit its output').toEqual([]);
  });
});

/**
 * Review findings on PR #574 (the #563 fix). Each guards a way the fix could be undone or not reach a
 * host, so the next migration cannot repeat it.
 */
describe('the #563 fix stays safe on every platform and host', () => {
  /** The `UPDATE … EntityField … SET … IncludeInGeneratedForm …` statements of the SQL Server migrations. */
  function formFlagUpdates(migrations: MigrationFile[]): string[] {
    const updates: string[] = [];
    for (const m of migrations) {
      for (const stmt of stripComments(m.sql).split(/;\s*\n|\n\s*GO\b/i)) {
        if (/\bUPDATE\b/i.test(stmt) && /EntityField/i.test(stmt) && /IncludeInGeneratedForm/i.test(stmt)) updates.push(stmt);
      }
    }
    return updates;
  }

  it('postgresql: no migration registers an exempt #563 column (a converted copy of the T-SQL twin would)', () => {
    // The PG twin is hand-written: converting the T-SQL file emits these inserts, which MJ's PG
    // refresh would delete (the views do not return the columns) or which would overflow
    // EntityField.DefaultValue (MJ#6511) once a view does.
    const migrations = loadMigrations('postgresql');
    const blocks = entityFieldInsertBlocks(migrations);
    const entities = entitiesByTable(migrations);
    const exempt = liveAddedColumns('postgresql').filter((c) => PG_NOT_IN_BASE_VIEW.has(key(c)));
    expect(exempt).toHaveLength(2);
    const registered = exempt.filter((c) => isRegistered(c, blocks, entities)).map(key);
    expect(registered, 'keep migrations-pg/*RecordUUID_EntityFields.pg.sql hand-written; do not re-convert it').toEqual([]);
  });

  it('sqlserver: the form-flag update finds each #563 field by its entity and name, not by a field ID', () => {
    // A database that already registered a field under another ID skips CodeGen's insert (it matches
    // by entity and name too); an update keyed by the inserted ID would then change nothing there.
    const migrations = loadMigrations('sqlserver');
    const entities = entitiesByTable(migrations);
    const updates = formFlagUpdates(migrations);
    const unmatched = liveAddedColumns('sqlserver')
      .filter((c) => key(c) in RECORD_UUID_VIEWS)
      .filter((c) => {
        const entity = entities.get(c.table.toLowerCase());
        return !updates.some((u) => entity !== undefined && u.toLowerCase().includes(`'${entity.id}'`) && new RegExp(String.raw`Name\]?\s*=\s*N?'${c.column}'`, 'i').test(u));
      })
      .map(key);
    expect(unmatched).toEqual([]);
  });

  it('sqlserver: from the #563 fix on, hand-written SQL and the CodeGen banner are 50+ blank lines apart', () => {
    // MJ's migration layout: hand-written SQL, at least 50 blank lines, the CodeGen banner, CodeGen output.
    const FIRST = '202612170200';
    const dir = path.join(REPO_ROOT, 'migrations');
    const tooClose = loadMigrations('sqlserver')
      .filter((m) => (/^V(\d{12})__/.exec(m.name)?.[1] ?? '') >= FIRST)
      .filter((m) => {
        // Raw text: loadMigrations strips comments, and the banner is a comment.
        const lines = fs.readFileSync(path.join(dir, m.name), 'utf8').split('\n');
        const banner = lines.findIndex((l) => /^--\s*CODEGEN OUTPUT/i.test(l));
        if (banner === -1) return false;
        let i = banner - 1;
        while (i >= 0 && /^--\s*=+\s*$/.test(lines[i])) i--;
        let blanks = 0;
        while (i >= 0 && lines[i].trim() === '') { blanks++; i--; }
        return blanks < 50;
      })
      .map((m) => m.name);
    expect(tooClose).toEqual([]);
  });
});
