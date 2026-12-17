-- #############################################################################
-- DO NOT RE-CONVERT THIS FILE. It is hand-written on purpose. Converting its
-- T-SQL twin (mj sql-convert, or deleting this and running mj migrate convert)
-- registers the three *RecordUUID fields on PostgreSQL, which MJ's refresh
-- deletes, or which fail every later refresh (MJ#6511); see below.
-- MigrationColumnsRegistered.test.ts fails the build if any PG migration
-- registers them.
-- #############################################################################
-- =============================================================================
-- Migration: V202612170200__v7.1.x__RecordUUID_EntityFields.pg.sql  [PostgreSQL]
-- Counterpart of the T-SQL migration of the same name (#563). Hand-written:
-- its T-SQL twin is CodeGen output for SQL Server state that PostgreSQL does
-- not have, so converting it would be wrong (see below).
-- DETERMINISTIC, NOT IDEMPOTENT: runs once, after V202612170100.
-- =============================================================================
--
-- WHY THIS REGISTERS NOTHING ON POSTGRESQL
--
-- On SQL Server the three generated *RecordUUID columns reached the base views
-- (spRecompileAllViews re-expands `g.*`), so they needed EntityField rows.
-- On PostgreSQL they do not reach the views:
--   * A PG view's `g.*` is expanded once, when the view is created. The base
--     views were created before V202612170000 added the columns, and no later
--     PG migration recreates them.
--   * MJ's PG metadata refresh only rebinds LAYERED outer views
--     (spRebindLayeredOuterViewsInSchema); vwJournalEntriesGenerated, the inner
--     view under vwJournalEntries, is a plain view and keeps its old columns.
-- Measured on a database built from migrations (MJ 6.3.0-edge.4, PG 17):
-- vwGLAccountLinks, vwJournalEntries and vwFinanceExceptions return exactly
-- their entities' 14, 43 and 23 fields, none of them a *RecordUUID column.
--
-- Registering the fields here would not stick, and would be harmful:
--   * MJ's refresh (spDeleteUnneededEntityFields) deletes an EntityField whose
--     column its base view does not return (verified: a registered
--     GLAccountLink.RecordUUID was deleted by it).
--   * These generated expressions are 314-338 characters. The
--     vwSQLColumnsAndEntityFields that migrations leave on PG reports a
--     generated column's expression as its DefaultValue, and EntityField.
--     DefaultValue is VARCHAR(255), so a registered field would make the
--     refresh after every `mj migrate` fail (MJ#6511; its fix ships only when
--     CodeGen rebuilds that view, which a host never does).
--
-- If a later PG migration recreates one of these views, the column WILL appear
-- in it, and that migration must register the field and shorten the expression
-- first. MigrationColumnsRegistered.test.ts fails the build until it does.
--
-- WHAT THIS DOES
--
-- Gives each column the same description as its SQL Server twin, so the
-- database documents it on both platforms.
-- =============================================================================

COMMENT ON COLUMN __mj_bizappsaccounting."GLAccountLink"."RecordUUID" IS
    'The UUID inside RecordID (a bare UUID or the ''ID|<uuid>'' composite-key form), computed and stored so lookups by (EntityID, RecordUUID) can use an index. NULL when RecordID holds no UUID. Read-only.';

COMMENT ON COLUMN __mj_bizappsaccounting."JournalEntry"."LinkedRecordUUID" IS
    'The UUID inside LinkedRecordID (a bare UUID or the ''ID|<uuid>'' composite-key form), computed and stored so lookups by (LinkedEntityID, LinkedRecordUUID) can use an index. NULL when LinkedRecordID holds no UUID. Read-only.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceException"."SourceRecordUUID" IS
    'The UUID inside SourceRecordID (a bare UUID or the ''ID|<uuid>'' composite-key form), computed and stored so lookups by (SourceEntityID, SourceRecordUUID) can use an index. NULL when SourceRecordID holds no UUID. Read-only.';
