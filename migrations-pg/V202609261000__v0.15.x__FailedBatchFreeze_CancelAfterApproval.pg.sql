-- ============================================================================
-- MemberJunction PostgreSQL Migration
-- Converted from SQL Server using TypeScript conversion pipeline
-- ============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Schema
--
-- The schema name is quoted so it keeps its case. `mj migrate --schema` (Skyway) and the Open App
-- installer create the schema quoted, and MJ quotes it in runtime SQL. Unquoted, PostgreSQL folds it
-- to __mj_bizappsaccounting, a different and empty schema.
--
-- DOWNSTREAM NOTE for the build engineer: a PostgreSQL database that was populated by an EARLIER
-- converter — one that emitted a quoted, case-preserved name — already holds that mixed-case
-- schema: for a target named MySchema_Name, the quoted "MySchema_Name". Re-converting against
-- that database creates a SECOND, empty schema myschema_name rather than reusing the existing
-- one, because IF NOT EXISTS compares the folded name and finds no match. The repo's own committed
-- migrations-pg files are unaffected (the only quoted CREATE SCHEMAs there are the four pg_dump
-- baselines, which this path does not produce), so this is an open-app / downstream concern, not
-- one for this repo's Flyway history.
CREATE SCHEMA IF NOT EXISTS "__mj_BizAppsAccounting";
SET search_path TO "__mj_BizAppsAccounting", public;

-- Ensure backslashes in string literals are treated literally (not as escape sequences)
SET standard_conforming_strings = on;

-- NOTE: Earlier converter versions made INTEGER to BOOLEAN cast implicit by
-- modifying the system catalog so SS-style INSERT INTO bool_col VALUES (1)
-- would work. That modification required pg_catalog write privileges, which
-- managed PG (RDS, Aurora, Cloud SQL, Azure) does not grant. As of v5.30 all
-- bulk INSERTs are emitted with native TRUE/FALSE values directly, so the
-- cast modification is no longer needed. Removed to support managed-PG
-- installs out of the box.


-- ===================== DDL: Tables, PKs, Indexes =====================

-- -----------------------------------------------------------------------------
-- 1. The cancel audit triple, the ERP-check attestation, and the seal
-- -----------------------------------------------------------------------------
-- ERPNotPostedConfirmedAt / ByUserID record when, and by whose cancel, a batch
-- which had been sent was established as NOT posted in the ERP, and
-- ERPNotPostedBasis records how: 'ERPLookup' when the ERP lookup found nothing
-- under the batch number, 'UserAttested' when the lookup could not settle it
-- and the canceller confirmed. A Failed batch may already be in the ERP (the
-- post can succeed with the response lost), and cancelling releases its
-- entries to be batched again under a new document number, so this is the
-- audit of that risk.
-- -----------------------------------------------------------------------------
ALTER TABLE "__mj_BizAppsAccounting"."JournalEntryBatch"
 ADD COLUMN IF NOT EXISTS "CancelReason"                   VARCHAR(500)    NULL,
 ADD COLUMN IF NOT EXISTS "CancelledAt"                    TIMESTAMPTZ   NULL,
 ADD COLUMN IF NOT EXISTS "CancelledByUserID"              UUID NULL,
 ADD COLUMN IF NOT EXISTS "ERPNotPostedConfirmedAt"        TIMESTAMPTZ   NULL,
 ADD COLUMN IF NOT EXISTS "ERPNotPostedConfirmedByUserID"  UUID NULL,
 ADD COLUMN IF NOT EXISTS "ERPNotPostedBasis"              VARCHAR(20)     NULL,
 ADD COLUMN IF NOT EXISTS "ApprovedContentHash"            VARCHAR(64)     NULL;

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_CompanyID" ON "__mj_BizAppsAccounting"."JournalEntryBatch" ("CompanyID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_SummaryJournalEntryID" ON "__mj_BizAppsAccounting"."JournalEntryBatch" ("SummaryJournalEntryID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_BatchedByUserID" ON "__mj_BizAppsAccounting"."JournalEntryBatch" ("BatchedByUserID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_ApprovedByUserID" ON "__mj_BizAppsAccounting"."JournalEntryBatch" ("ApprovedByUserID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_ApprovalTaskID" ON "__mj_BizAppsAccounting"."JournalEntryBatch" ("ApprovalTaskID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_ArchivedByUserID" ON "__mj_BizAppsAccounting"."JournalEntryBatch" ("ArchivedByUserID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_CancelledByUserID" ON "__mj_BizAppsAccounting"."JournalEntryBatch" ("CancelledByUserID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_ERPNotPostedConfirm_c6068293" ON "__mj_BizAppsAccounting"."JournalEntryBatch" ("ERPNotPostedConfirmedByUserID");


-- ===================== Views =====================

DO $do$
DECLARE
  v_target_schema CONSTANT TEXT := '__mj_BizAppsAccounting';
  v_target_name CONSTANT TEXT := 'vwJournalEntriesGenerated';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW "__mj_BizAppsAccounting"."vwJournalEntriesGenerated"
AS SELECT
    j.*,
    "MJCompany_CompanyID"."Name" AS "Company",
    "mjBizAppsAccountingJournalEntryType_EntryTypeID"."Name" AS "EntryType",
    "MJEntity_LinkedEntityID"."Name" AS "LinkedEntity",
    "mjBizAppsAccountingJournalEntry_ReversesJournalEntryID"."EntryNumber" AS "ReversesJournalEntry",
    "mjBizAppsAccountingJournalEntry_ReversedByJournalEntryID"."EntryNumber" AS "ReversedByJournalEntry",
    "mjBizAppsAccountingJournalEntryBatch_JournalEntryBatchID"."JournalEntryBatchNumber" AS "JournalEntryBatch",
    "MJFile_FileID"."Name" AS "File"
FROM
    "__mj_BizAppsAccounting"."JournalEntry" AS j
INNER JOIN
    ${mjSchema}."Company" AS "MJCompany_CompanyID"
  ON
    j."CompanyID" = "MJCompany_CompanyID"."ID"
INNER JOIN
    "__mj_BizAppsAccounting"."JournalEntryType" AS "mjBizAppsAccountingJournalEntryType_EntryTypeID"
  ON
    j."EntryTypeID" = "mjBizAppsAccountingJournalEntryType_EntryTypeID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."Entity" AS "MJEntity_LinkedEntityID"
  ON
    j."LinkedEntityID" = "MJEntity_LinkedEntityID"."ID"
LEFT OUTER JOIN
    "__mj_BizAppsAccounting"."JournalEntry" AS "mjBizAppsAccountingJournalEntry_ReversesJournalEntryID"
  ON
    j."ReversesJournalEntryID" = "mjBizAppsAccountingJournalEntry_ReversesJournalEntryID"."ID"
LEFT OUTER JOIN
    "__mj_BizAppsAccounting"."JournalEntry" AS "mjBizAppsAccountingJournalEntry_ReversedByJournalEntryID"
  ON
    j."ReversedByJournalEntryID" = "mjBizAppsAccountingJournalEntry_ReversedByJournalEntryID"."ID"
LEFT OUTER JOIN
    "__mj_BizAppsAccounting"."JournalEntryBatch" AS "mjBizAppsAccountingJournalEntryBatch_JournalEntryBatchID"
  ON
    j."JournalEntryBatchID" = "mjBizAppsAccountingJournalEntryBatch_JournalEntryBatchID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."File" AS "MJFile_FileID"
  ON
    j."FileID" = "MJFile_FileID"."ID"$vsql$;
  v_target_oid OID;
  v_dep RECORD;
  v_captured JSONB[] := ARRAY[]::JSONB[];
  v_n INTEGER;
BEGIN
  EXECUTE vsql;
EXCEPTION WHEN invalid_table_definition THEN
  -- Column list changed; need CASCADE. Preserve dependent views first.
  SELECT c.oid INTO v_target_oid
  FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
  WHERE n.nspname = v_target_schema AND c.relname = v_target_name AND c.relkind = 'v';
  IF v_target_oid IS NOT NULL THEN
    FOR v_dep IN
      WITH RECURSIVE deps AS (
        SELECT c.oid, c.relname AS name, n.nspname AS schema, 1 AS depth
        FROM pg_rewrite r
        JOIN pg_depend d ON d.objid = r.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE d.refobjid = v_target_oid AND d.deptype = 'n'
          AND c.oid <> v_target_oid AND c.relkind = 'v'
        UNION
        SELECT c.oid, c.relname, n.nspname, p.depth + 1
        FROM deps p
        JOIN pg_rewrite r ON TRUE
        JOIN pg_depend d ON d.objid = r.oid AND d.refobjid = p.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE c.relkind = 'v' AND c.oid <> p.oid
      )
      SELECT oid, name, schema, MAX(depth) AS max_depth,
             pg_catalog.pg_get_viewdef(oid, true) AS viewdef
      FROM deps GROUP BY oid, name, schema
      ORDER BY MAX(depth) ASC
    LOOP
      v_captured := v_captured || jsonb_build_object(
        'schema', v_dep.schema, 'name', v_dep.name, 'def', v_dep.viewdef);
    END LOOP;
  END IF;
  EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', v_target_schema, v_target_name);
  EXECUTE vsql;
  IF v_captured IS NOT NULL AND array_length(v_captured, 1) > 0 THEN
    FOR v_n IN 1..array_length(v_captured, 1) LOOP
      BEGIN
        EXECUTE format('CREATE VIEW %I.%I AS %s',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', v_captured[v_n]->>'def');
      EXCEPTION WHEN others THEN
        RAISE WARNING 'Could not restore dependent view %.%: %',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', SQLERRM;
      END;
    END LOOP;
  END IF;
END;
$do$;

DO $do$
DECLARE
  v_target_schema CONSTANT TEXT := '__mj_BizAppsAccounting';
  v_target_name CONSTANT TEXT := 'vwJournalEntryBatches';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW "__mj_BizAppsAccounting"."vwJournalEntryBatches"
AS SELECT
    j.*,
    "MJCompany_CompanyID"."Name" AS "Company",
    "mjBizAppsAccountingJournalEntry_SummaryJournalEntryID"."EntryNumber" AS "SummaryJournalEntry",
    "MJUser_BatchedByUserID"."Name" AS "BatchedByUser",
    "MJUser_ApprovedByUserID"."Name" AS "ApprovedByUser",
    "mjBizAppsTasksTask_ApprovalTaskID"."Name" AS "ApprovalTask",
    "MJUser_ArchivedByUserID"."Name" AS "ArchivedByUser",
    "MJUser_CancelledByUserID"."Name" AS "CancelledByUser",
    "MJUser_ERPNotPostedConfirmedByUserID"."Name" AS "ERPNotPostedConfirmedByUser"
FROM
    "__mj_BizAppsAccounting"."JournalEntryBatch" AS j
INNER JOIN
    ${mjSchema}."Company" AS "MJCompany_CompanyID"
  ON
    j."CompanyID" = "MJCompany_CompanyID"."ID"
LEFT OUTER JOIN
    "__mj_BizAppsAccounting"."JournalEntry" AS "mjBizAppsAccountingJournalEntry_SummaryJournalEntryID"
  ON
    j."SummaryJournalEntryID" = "mjBizAppsAccountingJournalEntry_SummaryJournalEntryID"."ID"
INNER JOIN
    ${mjSchema}."User" AS "MJUser_BatchedByUserID"
  ON
    j."BatchedByUserID" = "MJUser_BatchedByUserID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_ApprovedByUserID"
  ON
    j."ApprovedByUserID" = "MJUser_ApprovedByUserID"."ID"
LEFT OUTER JOIN
    __mj_BizAppsTasks."Task" AS "mjBizAppsTasksTask_ApprovalTaskID"
  ON
    j."ApprovalTaskID" = "mjBizAppsTasksTask_ApprovalTaskID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_ArchivedByUserID"
  ON
    j."ArchivedByUserID" = "MJUser_ArchivedByUserID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_CancelledByUserID"
  ON
    j."CancelledByUserID" = "MJUser_CancelledByUserID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_ERPNotPostedConfirmedByUserID"
  ON
    j."ERPNotPostedConfirmedByUserID" = "MJUser_ERPNotPostedConfirmedByUserID"."ID"$vsql$;
  v_target_oid OID;
  v_dep RECORD;
  v_captured JSONB[] := ARRAY[]::JSONB[];
  v_n INTEGER;
BEGIN
  EXECUTE vsql;
EXCEPTION WHEN invalid_table_definition THEN
  -- Column list changed; need CASCADE. Preserve dependent views first.
  SELECT c.oid INTO v_target_oid
  FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid
  WHERE n.nspname = v_target_schema AND c.relname = v_target_name AND c.relkind = 'v';
  IF v_target_oid IS NOT NULL THEN
    FOR v_dep IN
      WITH RECURSIVE deps AS (
        SELECT c.oid, c.relname AS name, n.nspname AS schema, 1 AS depth
        FROM pg_rewrite r
        JOIN pg_depend d ON d.objid = r.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE d.refobjid = v_target_oid AND d.deptype = 'n'
          AND c.oid <> v_target_oid AND c.relkind = 'v'
        UNION
        SELECT c.oid, c.relname, n.nspname, p.depth + 1
        FROM deps p
        JOIN pg_rewrite r ON TRUE
        JOIN pg_depend d ON d.objid = r.oid AND d.refobjid = p.oid
        JOIN pg_class c ON c.oid = r.ev_class
        JOIN pg_namespace n ON c.relnamespace = n.oid
        WHERE c.relkind = 'v' AND c.oid <> p.oid
      )
      SELECT oid, name, schema, MAX(depth) AS max_depth,
             pg_catalog.pg_get_viewdef(oid, true) AS viewdef
      FROM deps GROUP BY oid, name, schema
      ORDER BY MAX(depth) ASC
    LOOP
      v_captured := v_captured || jsonb_build_object(
        'schema', v_dep.schema, 'name', v_dep.name, 'def', v_dep.viewdef);
    END LOOP;
  END IF;
  EXECUTE format('DROP VIEW IF EXISTS %I.%I CASCADE', v_target_schema, v_target_name);
  EXECUTE vsql;
  IF v_captured IS NOT NULL AND array_length(v_captured, 1) > 0 THEN
    FOR v_n IN 1..array_length(v_captured, 1) LOOP
      BEGIN
        EXECUTE format('CREATE VIEW %I.%I AS %s',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', v_captured[v_n]->>'def');
      EXCEPTION WHEN others THEN
        RAISE WARNING 'Could not restore dependent view %.%: %',
          v_captured[v_n]->>'schema', v_captured[v_n]->>'name', SQLERRM;
      END;
    END LOOP;
  END IF;
END;
$do$;


-- ===================== Stored Procedures (sp*) =====================

-- SKIPPED: procedure (auto-conversion not supported)
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spCreateJournalEntry]
--     @ID UUID = NULL,
--     @EntryNumber VARCHAR(40),
--     @CompanyID UUID,
--     @EffectiveDate date,
--     @EntryTyp...

-- SKIPPED: procedure (auto-conversion not supported)
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spUpdateJournalEntry]
--     @ID UUID,
--     @EntryNumber VARCHAR(40) = NULL,
--     @CompanyID UUID = NULL,
--     @EffectiveDate date = NULL,...

-- SKIPPED: procedure (auto-conversion not supported)
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spDeleteJournalEntry]
--     @ID UUID
-- AS
-- BEGIN
--     SET NOCOUNT ON;
-- 
--     DELETE FROM
--         [__mj_BizAppsAccounting].[JournalEntry]
--     WHERE
--       ...

-- SKIPPED: procedure (auto-conversion not supported)
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spCreateJournalEntryBatch]
--     @ID UUID = NULL,
--     @JournalEntryBatchNumber VARCHAR(40),
--     @CompanyID UUID,
--     @PostingDate date...

-- SKIPPED: procedure (auto-conversion not supported)
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spUpdateJournalEntryBatch]
--     @ID UUID,
--     @JournalEntryBatchNumber VARCHAR(40) = NULL,
--     @CompanyID UUID = NULL,
--     @PostingDa...

-- SKIPPED: procedure (auto-conversion not supported)
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spDeleteJournalEntryBatch]
--     @ID UUID
-- AS
-- BEGIN
--     SET NOCOUNT ON;
-- 
--     DELETE FROM
--         [__mj_BizAppsAccounting].[JournalEntryBatch]
--     WH...


-- ===================== Triggers =====================

CREATE OR REPLACE FUNCTION "__mj_BizAppsAccounting"."trgUpdateJournalEntry_func"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trgUpdateJournalEntry" ON "__mj_BizAppsAccounting"."JournalEntry";
CREATE TRIGGER "trgUpdateJournalEntry"
BEFORE UPDATE ON "__mj_BizAppsAccounting"."JournalEntry"
FOR EACH ROW
EXECUTE FUNCTION "__mj_BizAppsAccounting"."trgUpdateJournalEntry_func"();


-- ===================== Data (INSERT/UPDATE/DELETE) =====================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '6406f392-3f92-4aca-8074-ac724d9bc84e' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'CancelReason')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField"
        (
        "ID",
        "EntityID",
        "Sequence",
        "Name",
        "DisplayName",
        "Description",
        "Type",
        "Length",
        "Precision",
        "Scale",
        "AllowsNull",
        "DefaultValue",
        "AutoIncrement",
        "AllowUpdateAPI",
        "IsVirtual",
        "IsComputed",
        "RelatedEntityID",
        "RelatedEntityFieldName",
        "IsNameField",
        "IncludeInUserSearchAPI",
        "IncludeRelatedEntityNameFieldInBaseView",
        "DefaultInView",
        "IsPrimaryKey",
        "IsUnique",
        "RelatedEntityDisplayType",
        "__mj_CreatedAt",
        "__mj_UpdatedAt"
        )
        VALUES
        (
        '6406f392-3f92-4aca-8074-ac724d9bc84e',
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entry" "Batches"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),
        'CancelReason',
        'Cancel Reason',
        'Why this batch was cancelled. Required when an approved batch is cancelled (CK_JournalEntryBatch_CancelAudit); optional when a Pending batch is. Frozen once Cancelled.',
        'TEXT',
        1000,
        0,
        0,
        TRUE,
        NULL,
        FALSE,
        TRUE,
        FALSE,
        FALSE,
        NULL,
        NULL,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '64374970-4ebc-4c98-bf06-d0ab0ff77e1a' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'CancelledAt')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField"
        (
        "ID",
        "EntityID",
        "Sequence",
        "Name",
        "DisplayName",
        "Description",
        "Type",
        "Length",
        "Precision",
        "Scale",
        "AllowsNull",
        "DefaultValue",
        "AutoIncrement",
        "AllowUpdateAPI",
        "IsVirtual",
        "IsComputed",
        "RelatedEntityID",
        "RelatedEntityFieldName",
        "IsNameField",
        "IncludeInUserSearchAPI",
        "IncludeRelatedEntityNameFieldInBaseView",
        "DefaultInView",
        "IsPrimaryKey",
        "IsUnique",
        "RelatedEntityDisplayType",
        "__mj_CreatedAt",
        "__mj_UpdatedAt"
        )
        VALUES
        (
        '64374970-4ebc-4c98-bf06-d0ab0ff77e1a',
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entry" "Batches"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),
        'CancelledAt',
        'Cancelled At',
        'When the batch was cancelled. Required when an approved batch is cancelled.',
        'TIMESTAMPTZ',
        10,
        34,
        7,
        TRUE,
        NULL,
        FALSE,
        TRUE,
        FALSE,
        FALSE,
        NULL,
        NULL,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '16b22107-5fa2-4b82-8036-f46c7538c6e2' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'CancelledByUserID')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField"
        (
        "ID",
        "EntityID",
        "Sequence",
        "Name",
        "DisplayName",
        "Description",
        "Type",
        "Length",
        "Precision",
        "Scale",
        "AllowsNull",
        "DefaultValue",
        "AutoIncrement",
        "AllowUpdateAPI",
        "IsVirtual",
        "IsComputed",
        "RelatedEntityID",
        "RelatedEntityFieldName",
        "IsNameField",
        "IncludeInUserSearchAPI",
        "IncludeRelatedEntityNameFieldInBaseView",
        "DefaultInView",
        "IsPrimaryKey",
        "IsUnique",
        "RelatedEntityDisplayType",
        "__mj_CreatedAt",
        "__mj_UpdatedAt"
        )
        VALUES
        (
        '16b22107-5fa2-4b82-8036-f46c7538c6e2',
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entry" "Batches"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),
        'CancelledByUserID',
        'Cancelled By User ID',
        'User who cancelled the batch. Required when an approved batch is cancelled.',
        'UUID',
        16,
        0,
        0,
        TRUE,
        NULL,
        FALSE,
        TRUE,
        FALSE,
        FALSE,
        'E1238F34-2837-EF11-86D4-6045BDEE16E6',
        'ID',
        FALSE,
        FALSE,
        TRUE,
        FALSE,
        FALSE,
        FALSE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '027161e2-d4b6-456b-b1b0-fba348a47418' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'ERPNotPostedConfirmedAt')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField"
        (
        "ID",
        "EntityID",
        "Sequence",
        "Name",
        "DisplayName",
        "Description",
        "Type",
        "Length",
        "Precision",
        "Scale",
        "AllowsNull",
        "DefaultValue",
        "AutoIncrement",
        "AllowUpdateAPI",
        "IsVirtual",
        "IsComputed",
        "RelatedEntityID",
        "RelatedEntityFieldName",
        "IsNameField",
        "IncludeInUserSearchAPI",
        "IncludeRelatedEntityNameFieldInBaseView",
        "DefaultInView",
        "IsPrimaryKey",
        "IsUnique",
        "RelatedEntityDisplayType",
        "__mj_CreatedAt",
        "__mj_UpdatedAt"
        )
        VALUES
        (
        '027161e2-d4b6-456b-b1b0-fba348a47418',
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entry" "Batches"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),
        'ERPNotPostedConfirmedAt',
        'ERP Not Posted Confirmed At',
        'When this batch was established as NOT posted in the ERP before it was cancelled — by the ERP lookup finding nothing under its number, or by the canceller''s attestation when the lookup could not settle it (see ERPNotPostedBasis). Required when a batch that had been sent is cancelled (CK_JournalEntryBatch_CancelERPCheck): a Failed batch may already be in the ERP, and cancelling releases its entries to be batched again.',
        'TIMESTAMPTZ',
        10,
        34,
        7,
        TRUE,
        NULL,
        FALSE,
        TRUE,
        FALSE,
        FALSE,
        NULL,
        NULL,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '128683a4-8f4f-441c-b1bb-9f959fc48d8c' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'ERPNotPostedConfirmedByUserID')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField"
        (
        "ID",
        "EntityID",
        "Sequence",
        "Name",
        "DisplayName",
        "Description",
        "Type",
        "Length",
        "Precision",
        "Scale",
        "AllowsNull",
        "DefaultValue",
        "AutoIncrement",
        "AllowUpdateAPI",
        "IsVirtual",
        "IsComputed",
        "RelatedEntityID",
        "RelatedEntityFieldName",
        "IsNameField",
        "IncludeInUserSearchAPI",
        "IncludeRelatedEntityNameFieldInBaseView",
        "DefaultInView",
        "IsPrimaryKey",
        "IsUnique",
        "RelatedEntityDisplayType",
        "__mj_CreatedAt",
        "__mj_UpdatedAt"
        )
        VALUES
        (
        '128683a4-8f4f-441c-b1bb-9f959fc48d8c',
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entry" "Batches"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),
        'ERPNotPostedConfirmedByUserID',
        'ERP Not Posted Confirmed By User ID',
        'User whose cancel established this batch as NOT posted in the ERP — accountable for the cancel whether the ERP lookup or their own attestation settled it (see ERPNotPostedBasis). Required with ERPNotPostedConfirmedAt.',
        'UUID',
        16,
        0,
        0,
        TRUE,
        NULL,
        FALSE,
        TRUE,
        FALSE,
        FALSE,
        'E1238F34-2837-EF11-86D4-6045BDEE16E6',
        'ID',
        FALSE,
        FALSE,
        TRUE,
        FALSE,
        FALSE,
        FALSE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '000637f6-2791-4465-9c75-0ee90d9481c0' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'ERPNotPostedBasis')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField"
        (
        "ID",
        "EntityID",
        "Sequence",
        "Name",
        "DisplayName",
        "Description",
        "Type",
        "Length",
        "Precision",
        "Scale",
        "AllowsNull",
        "DefaultValue",
        "AutoIncrement",
        "AllowUpdateAPI",
        "IsVirtual",
        "IsComputed",
        "RelatedEntityID",
        "RelatedEntityFieldName",
        "IsNameField",
        "IncludeInUserSearchAPI",
        "IncludeRelatedEntityNameFieldInBaseView",
        "DefaultInView",
        "IsPrimaryKey",
        "IsUnique",
        "RelatedEntityDisplayType",
        "__mj_CreatedAt",
        "__mj_UpdatedAt"
        )
        VALUES
        (
        '000637f6-2791-4465-9c75-0ee90d9481c0',
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entry" "Batches"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),
        'ERPNotPostedBasis',
        'ERP Not Posted Basis',
        'How this batch was established as NOT posted in the ERP before it was cancelled: ERPLookup (the ERP lookup found nothing under its number) or UserAttested (the lookup could not settle it and the canceller confirmed). Required with ERPNotPostedConfirmedAt (CK_JournalEntryBatch_CancelERPCheck).',
        'TEXT',
        40,
        0,
        0,
        TRUE,
        NULL,
        FALSE,
        TRUE,
        FALSE,
        FALSE,
        NULL,
        NULL,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '2d7ec068-5665-4f0c-a205-2ec00f1a9b16' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'ApprovedContentHash')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField"
        (
        "ID",
        "EntityID",
        "Sequence",
        "Name",
        "DisplayName",
        "Description",
        "Type",
        "Length",
        "Precision",
        "Scale",
        "AllowsNull",
        "DefaultValue",
        "AutoIncrement",
        "AllowUpdateAPI",
        "IsVirtual",
        "IsComputed",
        "RelatedEntityID",
        "RelatedEntityFieldName",
        "IsNameField",
        "IncludeInUserSearchAPI",
        "IncludeRelatedEntityNameFieldInBaseView",
        "DefaultInView",
        "IsPrimaryKey",
        "IsUnique",
        "RelatedEntityDisplayType",
        "__mj_CreatedAt",
        "__mj_UpdatedAt"
        )
        VALUES
        (
        '2d7ec068-5665-4f0c-a205-2ec00f1a9b16',
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entry" "Batches"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),
        'ApprovedContentHash',
        'Approved Content Hash',
        'SHA-256 of the approved content (batch header, summary entry and lines, member set), written at approval and frozen by trg_JournalEntryBatch_Immutability. Dispatch recomputes and compares it. NULL on batches approved before the seal existed.',
        'TEXT',
        128,
        0,
        0,
        TRUE,
        NULL,
        FALSE,
        TRUE,
        FALSE,
        FALSE,
        NULL,
        NULL,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

INSERT INTO ${mjSchema}."EntityFieldValue"
                                       ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt")
                                    VALUES
                                       ('908fc4ee-e821-4f39-b1f8-d7b201b9a5b1', '000637F6-2791-4465-9C75-0EE90D9481C0', 1, 'ERPLookup', 'ERPLookup', NOW(), NOW());

/* SQL text to insert entity field value with ID 5a723566-21c1-4449-a5fc-dc2a9e90bf8b */

INSERT INTO ${mjSchema}."EntityFieldValue"
                                       ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt")
                                    VALUES
                                       ('5a723566-21c1-4449-a5fc-dc2a9e90bf8b', '000637F6-2791-4465-9C75-0EE90D9481C0', 2, 'UserAttested', 'UserAttested', NOW(), NOW());

/* SQL text to update ValueListType for entity field ID 000637F6-2791-4465-9C75-0EE90D9481C0 */

UPDATE ${mjSchema}."EntityField" SET "ValueListType"='List' WHERE "ID"='000637F6-2791-4465-9C75-0EE90D9481C0';


/* Create Entity Relationship: MJ: Users -> MJ_BizApps_Accounting: Journal Entry Batches (One To Many via CancelledByUserID) */

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityRelationship" WHERE "ID" = '3ef6396f-782f-40fc-9886-f9360fbd9721'
    ) THEN
        INSERT INTO ${mjSchema}."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('3ef6396f-782f-40fc-9886-f9360fbd9721', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', '87AD37E9-62F9-4F0E-A15B-F64ADF009112', 'CancelledByUserID', 'One To Many', TRUE, TRUE, 114, NOW(), NOW());
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityRelationship" WHERE "ID" = 'da2a1682-fec8-4df4-8d05-32a8e2e14ceb'
    ) THEN
        INSERT INTO ${mjSchema}."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('da2a1682-fec8-4df4-8d05-32a8e2e14ceb', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', '87AD37E9-62F9-4F0E-A15B-F64ADF009112', 'ERPNotPostedConfirmedByUserID', 'One To Many', TRUE, TRUE, 115, NOW(), NOW());
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '8623a34a-250c-4f0b-9970-dd96a5f4c81a' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'CancelledByUser')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField"
        (
        "ID",
        "EntityID",
        "Sequence",
        "Name",
        "DisplayName",
        "Description",
        "Type",
        "Length",
        "Precision",
        "Scale",
        "AllowsNull",
        "DefaultValue",
        "AutoIncrement",
        "AllowUpdateAPI",
        "IsVirtual",
        "IsComputed",
        "RelatedEntityID",
        "RelatedEntityFieldName",
        "IsNameField",
        "IncludeInUserSearchAPI",
        "IncludeRelatedEntityNameFieldInBaseView",
        "DefaultInView",
        "IsPrimaryKey",
        "IsUnique",
        "RelatedEntityDisplayType",
        "__mj_CreatedAt",
        "__mj_UpdatedAt"
        )
        VALUES
        (
        '8623a34a-250c-4f0b-9970-dd96a5f4c81a',
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entry" "Batches"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),
        'CancelledByUser',
        'Cancelled By User',
        NULL,
        'TEXT',
        200,
        0,
        0,
        TRUE,
        NULL,
        FALSE,
        FALSE,
        TRUE,
        FALSE,
        NULL,
        NULL,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '30613c2a-0afb-4806-8d94-dfdbe739af61' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'ERPNotPostedConfirmedByUser')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField"
        (
        "ID",
        "EntityID",
        "Sequence",
        "Name",
        "DisplayName",
        "Description",
        "Type",
        "Length",
        "Precision",
        "Scale",
        "AllowsNull",
        "DefaultValue",
        "AutoIncrement",
        "AllowUpdateAPI",
        "IsVirtual",
        "IsComputed",
        "RelatedEntityID",
        "RelatedEntityFieldName",
        "IsNameField",
        "IncludeInUserSearchAPI",
        "IncludeRelatedEntityNameFieldInBaseView",
        "DefaultInView",
        "IsPrimaryKey",
        "IsUnique",
        "RelatedEntityDisplayType",
        "__mj_CreatedAt",
        "__mj_UpdatedAt"
        )
        VALUES
        (
        '30613c2a-0afb-4806-8d94-dfdbe739af61',
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entry" "Batches"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),
        'ERPNotPostedConfirmedByUser',
        'ERP Not Posted Confirmed By User',
        NULL,
        'TEXT',
        200,
        0,
        0,
        TRUE,
        NULL,
        FALSE,
        FALSE,
        TRUE,
        FALSE,
        NULL,
        NULL,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Status and Lifecycle',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = '6406F392-3F92-4ACA-8074-AC724D9BC84E';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entry Batches.CancelledAt

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Status and Lifecycle',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = '64374970-4EBC-4C98-BF06-D0AB0FF77E1A';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entry Batches.CancelledByUserID

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Status and Lifecycle',
   "GeneratedFormSection" = 'Category',
   "DisplayName" = 'Cancelled By User'
WHERE 
   "ID" = '16B22107-5FA2-4B82-8036-F46C7538C6E2';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entry Batches.CancelledByUser

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Status and Lifecycle',
   "GeneratedFormSection" = 'Category',
   "DisplayName" = 'Cancelled By User Name'
WHERE 
   "ID" = '8623A34A-250C-4F0B-9970-DD96A5F4C81A';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entry Batches.ERPNotPostedConfirmedAt

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Approval and Dispatch',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = '027161E2-D4B6-456B-B1B0-FBA348A47418';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entry Batches.ERPNotPostedConfirmedByUserID

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Approval and Dispatch',
   "GeneratedFormSection" = 'Category',
   "DisplayName" = 'ERP Not Posted Confirmed By User'
WHERE 
   "ID" = '128683A4-8F4F-441C-B1BB-9F959FC48D8C';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entry Batches.ERPNotPostedConfirmedByUser

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Approval and Dispatch',
   "GeneratedFormSection" = 'Category',
   "DisplayName" = 'ERP Not Posted Confirmed By User Name'
WHERE 
   "ID" = '30613C2A-0AFB-4806-8D94-DFDBE739AF61';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entry Batches.ERPNotPostedBasis

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Approval and Dispatch',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = '000637F6-2791-4465-9C75-0EE90D9481C0';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entry Batches.ApprovedContentHash

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Approval and Dispatch',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = '2D7EC068-5665-4F0C-A205-2EC00F1A9B16';

/* Generated Validation Functions for MJ_BizApps_Accounting: Journal Entry Batches */
-- CHECK constraint for MJ_BizApps_Accounting: Journal Entry Batches @ Table Level was newly set or modified since the last generation of the validation function, the code was regenerated and updating the GeneratedCode table with the new generated validation function

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."GeneratedCode" WHERE "CategoryID" = (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators') AND "LinkedEntityID" = 'E0238F34-2837-EF11-86D4-6045BDEE16E6' AND "LinkedRecordPrimaryKey" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'
    ) THEN
        INSERT INTO ${mjSchema}."GeneratedCode" ("ID", "CategoryID", "GeneratedByModelID", "GeneratedAt", "Language", "Status", "Source", "Code", "Description", "Name", "LinkedEntityID", "LinkedRecordPrimaryKey")
        VALUES ('b2bc943c-829f-430b-a9ec-5c30af729a60', (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators'), 'C43229F6-4CC8-4838-9D04-03419A2DA191', NOW(), 'TypeScript', 'Approved', '([Status]<>''Cancelled'' OR [ApprovedAt] IS NULL OR [CancelReason] IS NOT NULL AND LENGTH(ltrim(rtrim([CancelReason])))>(0) AND [CancelledAt] IS NOT NULL AND [CancelledByUserID] IS NOT NULL)', 'public ValidateCancellationDetailsForApprovedBatch(result: ValidationResult) {
        if (this.Status === ''Cancelled'' && this.ApprovedAt != null) {
        const hasCancelReason = this.CancelReason != null && this.CancelReason.trim().length > 0;
        const hasCancelledAt = this.CancelledAt != null;
        const hasCancelledBy = this.CancelledByUserID != null;
        
        if (!hasCancelReason) {
        result.Errors.push(new ValidationErrorInfo(
        "CancelReason",
        "A cancellation reason is required when cancelling an approved batch.",
        this.CancelReason,
        ValidationErrorType.Failure
        ));
        }
        if (!hasCancelledAt) {
        result.Errors.push(new ValidationErrorInfo(
        "CancelledAt",
        "Cancellation date is required when cancelling an approved batch.",
        this.CancelledAt,
        ValidationErrorType.Failure
        ));
        }
        if (!hasCancelledBy) {
        result.Errors.push(new ValidationErrorInfo(
        "CancelledByUserID",
        "The user who cancelled the batch must be specified when cancelling an approved batch.",
        this.CancelledByUserID,
        ValidationErrorType.Failure
        ));
        }
        }
        }', 'If an approved journal entry batch is cancelled, a cancellation reason, cancellation date, and the user who cancelled it must all be provided.', 'ValidateCancellationDetailsForApprovedBatch', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', '87AD37E9-62F9-4F0E-A15B-F64ADF009112');
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."GeneratedCode" WHERE "CategoryID" = (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators') AND "LinkedEntityID" = 'E0238F34-2837-EF11-86D4-6045BDEE16E6' AND "LinkedRecordPrimaryKey" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'
    ) THEN
        INSERT INTO ${mjSchema}."GeneratedCode" ("ID", "CategoryID", "GeneratedByModelID", "GeneratedAt", "Language", "Status", "Source", "Code", "Description", "Name", "LinkedEntityID", "LinkedRecordPrimaryKey")
        VALUES ('0b581d3e-db71-4e9f-987d-79a5ec16cdc6', (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators'), 'C43229F6-4CC8-4838-9D04-03419A2DA191', NOW(), 'TypeScript', 'Approved', '([Status]<>''Cancelled'' OR [SentAt] IS NULL OR [ERPNotPostedConfirmedAt] IS NOT NULL AND [ERPNotPostedConfirmedByUserID] IS NOT NULL AND [ERPNotPostedBasis] IS NOT NULL)', 'public ValidateERPNotPostedConfirmationForCancelledSentBatches(result: ValidationResult) {
        if (this.Status === ''Cancelled'' && this.SentAt != null) {
        if (this.ERPNotPostedConfirmedAt == null || this.ERPNotPostedConfirmedByUserID == null || this.ERPNotPostedBasis == null) {
        result.Errors.push(new ValidationErrorInfo(
        ''Status'',
        ''If a sent journal entry batch is cancelled, the ERP non-posting confirmation date, user, and basis must all be provided.'',
        this.Status,
        ValidationErrorType.Failure
        ));
        }
        }
        }', 'If a journal entry batch has already been sent and is subsequently cancelled, the ERP non-posting confirmation details (date, user, and basis) must be provided to ensure proper audit tracking.', 'ValidateERPNotPostedConfirmationForCancelledSentBatches', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', '87AD37E9-62F9-4F0E-A15B-F64ADF009112');
    END IF;
END $$;


-- ===================== FK & CHECK Constraints =====================


-- Flush any pending deferred trigger events from prior DML so DDL below can proceed.
SET CONSTRAINTS ALL IMMEDIATE;

ALTER TABLE "__mj_BizAppsAccounting"."JournalEntryBatch"
 ADD CONSTRAINT "FK_JournalEntryBatch_CancelledBy"
    FOREIGN KEY ("CancelledByUserID") REFERENCES ${mjSchema}."User"("ID") DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE "__mj_BizAppsAccounting"."JournalEntryBatch"
 ADD CONSTRAINT "FK_JournalEntryBatch_ERPNotPostedConfirmedBy"
    FOREIGN KEY ("ERPNotPostedConfirmedByUserID") REFERENCES ${mjSchema}."User"("ID") DEFERRABLE INITIALLY DEFERRED;

-- -----------------------------------------------------------------------------
-- 2. What a cancelled batch must carry
-- -----------------------------------------------------------------------------
-- CancelAudit: once approved, a cancel says why, who and when. Scoped to rows
-- with ApprovedAt set, because a Pending cancel (a CFO rejection, an empty
-- regenerate) still does not need a reason.
-- CancelERPCheck: once sent, a cancel carries the ERP check — when, by whose
-- cancel, and on what basis.
-- The pre-check in §0 proves no existing row violates either.
-- -----------------------------------------------------------------------------
ALTER TABLE "__mj_BizAppsAccounting"."JournalEntryBatch"
 ADD CONSTRAINT "CK_JournalEntryBatch_CancelAudit" CHECK (
        "Status" <> 'Cancelled' OR "ApprovedAt" IS NULL OR (
            "CancelReason" IS NOT NULL
            AND LENGTH(LTRIM(RTRIM("CancelReason"))) > 0
            AND "CancelledAt" IS NOT NULL
            AND "CancelledByUserID" IS NOT NULL
        )
    ) NOT VALID;

ALTER TABLE "__mj_BizAppsAccounting"."JournalEntryBatch"
 ADD CONSTRAINT "CK_JournalEntryBatch_CancelERPCheck" CHECK (
        "Status" <> 'Cancelled' OR "SentAt" IS NULL OR (
            "ERPNotPostedConfirmedAt" IS NOT NULL
            AND "ERPNotPostedConfirmedByUserID" IS NOT NULL
            AND "ERPNotPostedBasis" IS NOT NULL
        )
    ) NOT VALID;

ALTER TABLE "__mj_BizAppsAccounting"."JournalEntryBatch"
 ADD CONSTRAINT "CK_JournalEntryBatch_ERPNotPostedBasis"
    CHECK ("ERPNotPostedBasis" IS NULL OR "ERPNotPostedBasis" IN ('ERPLookup','UserAttested')) NOT VALID;


-- ===================== Grants =====================

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spCreateJournalEntry" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spCreateJournalEntry" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spCreateJournalEntry" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Accounting: Journal Entries */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spCreateJournalEntry" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spCreateJournalEntry" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spCreateJournalEntry" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spUpdate SQL for MJ_BizApps_Accounting: Journal Entries */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: spUpdateJournalEntry
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR JournalEntry
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spUpdateJournalEntry" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spUpdateJournalEntry" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spUpdateJournalEntry" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spUpdateJournalEntry" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spUpdateJournalEntry" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spUpdateJournalEntry" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete SQL for MJ_BizApps_Accounting: Journal Entries */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: spDeleteJournalEntry
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR JournalEntry
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spDeleteJournalEntry" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spDeleteJournalEntry" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spDeleteJournalEntry" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete Permissions for MJ_BizApps_Accounting: Journal Entries */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spDeleteJournalEntry" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spDeleteJournalEntry" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spDeleteJournalEntry" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* SQL text to update entity field related entity name field map for entity field ID 128683A4-8F4F-441C-B1BB-9F959FC48D8C */

DO $$ BEGIN REVOKE SELECT ON "__mj_BizAppsAccounting"."vwJournalEntryBatches" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON "__mj_BizAppsAccounting"."vwJournalEntryBatches" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON "__mj_BizAppsAccounting"."vwJournalEntryBatches" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON "__mj_BizAppsAccounting"."vwJournalEntryBatches" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Base View Permissions SQL for MJ_BizApps_Accounting: Journal Entry Batches */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entry Batches
-- Item: Permissions for vwJournalEntryBatches
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------;

DO $$ BEGIN REVOKE SELECT ON "__mj_BizAppsAccounting"."vwJournalEntryBatches" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON "__mj_BizAppsAccounting"."vwJournalEntryBatches" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON "__mj_BizAppsAccounting"."vwJournalEntryBatches" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON "__mj_BizAppsAccounting"."vwJournalEntryBatches" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate SQL for MJ_BizApps_Accounting: Journal Entry Batches */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entry Batches
-- Item: spCreateJournalEntryBatch
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR JournalEntryBatch
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spCreateJournalEntryBatch" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spCreateJournalEntryBatch" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spCreateJournalEntryBatch" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Accounting: Journal Entry Batches */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spCreateJournalEntryBatch" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spCreateJournalEntryBatch" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spCreateJournalEntryBatch" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spUpdate SQL for MJ_BizApps_Accounting: Journal Entry Batches */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entry Batches
-- Item: spUpdateJournalEntryBatch
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR JournalEntryBatch
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spUpdateJournalEntryBatch" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spUpdateJournalEntryBatch" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spUpdateJournalEntryBatch" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spUpdateJournalEntryBatch" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spUpdateJournalEntryBatch" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spUpdateJournalEntryBatch" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete SQL for MJ_BizApps_Accounting: Journal Entry Batches */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entry Batches
-- Item: spDeleteJournalEntryBatch
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR JournalEntryBatch
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spDeleteJournalEntryBatch" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spDeleteJournalEntryBatch" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spDeleteJournalEntryBatch" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete Permissions for MJ_BizApps_Accounting: Journal Entry Batches */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spDeleteJournalEntryBatch" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spDeleteJournalEntryBatch" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spDeleteJournalEntryBatch" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* SQL text to delete unneeded entity fields (1 scoped entities) */


-- ===================== Comments =====================

COMMENT ON COLUMN "__mj_BizAppsAccounting"."JournalEntryBatch"."Status" IS 'Lifecycle: Pending | Approved | Sent | Posted | Failed | Cancelled | Archived. Pending is mutable/deletable; Approved locks content (human sign-off); Posted = the ERP confirmed posting; Failed is retried under the original approval and stays content-locked; Cancelled is terminal from Pending, Approved or Failed and RELEASES the member entries back to the candidate pool; Archived is terminal from Pending, Approved or Failed, makes no ERP call and KEEPS the member entries locked (trg_JournalEntryBatch_Immutability).';

COMMENT ON COLUMN "__mj_BizAppsAccounting"."JournalEntryBatch"."CancelReason" IS 'Why this batch was cancelled. Required when an approved batch is cancelled (CK_JournalEntryBatch_CancelAudit); optional when a Pending batch is. Frozen once Cancelled.';

COMMENT ON COLUMN "__mj_BizAppsAccounting"."JournalEntryBatch"."CancelledAt" IS 'When the batch was cancelled. Required when an approved batch is cancelled.';

COMMENT ON COLUMN "__mj_BizAppsAccounting"."JournalEntryBatch"."CancelledByUserID" IS 'User who cancelled the batch. Required when an approved batch is cancelled.';

COMMENT ON COLUMN "__mj_BizAppsAccounting"."JournalEntryBatch"."ERPNotPostedConfirmedAt" IS 'When this batch was established as NOT posted in the ERP before it was cancelled — by the ERP lookup finding nothing under its number, or by the canceller''s attestation when the lookup could not settle it (see ERPNotPostedBasis). Required when a batch that had been sent is cancelled (CK_JournalEntryBatch_CancelERPCheck): a Failed batch may already be in the ERP, and cancelling releases its entries to be batched again.';

COMMENT ON COLUMN "__mj_BizAppsAccounting"."JournalEntryBatch"."ERPNotPostedConfirmedByUserID" IS 'User whose cancel established this batch as NOT posted in the ERP — accountable for the cancel whether the ERP lookup or their own attestation settled it (see ERPNotPostedBasis). Required with ERPNotPostedConfirmedAt.';

COMMENT ON COLUMN "__mj_BizAppsAccounting"."JournalEntryBatch"."ERPNotPostedBasis" IS 'How this batch was established as NOT posted in the ERP before it was cancelled: ERPLookup (the ERP lookup found nothing under its number) or UserAttested (the lookup could not settle it and the canceller confirmed). Required with ERPNotPostedConfirmedAt (CK_JournalEntryBatch_CancelERPCheck).';

COMMENT ON COLUMN "__mj_BizAppsAccounting"."JournalEntryBatch"."ApprovedContentHash" IS 'SHA-256 of the approved content (batch header, summary entry and lines, member set), written at approval and frozen by trg_JournalEntryBatch_Immutability. Dispatch recomputes and compares it. NULL on batches approved before the seal existed.';


-- ===================== Other =====================

-- NOTE: unrecognized batch type (UNKNOWN) — passed through as-is
-- -----------------------------------------------------------------------------
-- 3. Batch immutability: freeze Failed and Cancelled, police the status door
-- -----------------------------------------------------------------------------
-- SKIPPED: trigger (T-SQL CREATE OR ALTER TRIGGER; see migrations-pg/README.md)
-- CREATE OR ALTER TRIGGER "__mj_BizAppsAccounting".trg_JournalEntryBatch_Immutability
-- ON "__mj_BizAppsAccounting"."JournalEntryBatch"
-- AFTER UPDATE, DELETE
-- AS
-- BEGIN
--     SET NOCOUNT ON;

--     -- DELETE: an approved batch is never deleted, and neither is the record that one was cancelled.
--     IF NOT EXISTS (SELECT 1 FROM inserted) AND EXISTS (
--         SELECT 1 FROM deleted
--         WHERE Status IN ('Approved','Sent','Posted','Failed','Archived')
--            OR (Status = 'Cancelled' AND ApprovedAt IS NOT NULL)
--     )
--     BEGIN
--         ROLLBACK TRANSACTION;
--         THROW 50008, 'JournalEntryBatch cannot be deleted once Status is Approved, Sent, Posted, Failed, or Archived, or once it was cancelled after approval. Cancel it instead.', 1;
--     END;

--     -- STATUS: Cancelled releases entries, so only Pending / Approved / Failed may reach it, an
--     -- Approved or Failed batch reaches it only with its summary pointer cleared in the same update,
--     -- and the terminal statuses never change again. Nothing moves back to Pending (a Pending batch's
--     -- members can be released by any journal entry save), only a Pending batch is approved, and a
--     -- Sent batch is not archived (it may still be posting in the ERP).
--     -- Pending -> Sent / Posted / Failed is refused by the entity only (tracked separately).
--     -- SKIPPED: SQL Server IF EXISTS check

--     -- AUDIT: the cancel audit and the ERP check are written only by the update that cancels the
--     -- batch, so no other save can stamp a "not posted in the ERP" record on it; and SentAt, once set,
--     -- is never cleared, because it is the evidence CK_JournalEntryBatch_CancelERPCheck keys on. A
--     -- retry re-stamps SentAt with a new time, which is allowed.
--     -- SKIPPED: SQL Server IF EXISTS check

--     -- CONTENT: frozen from approval on, Failed and Cancelled included. The timestamps this migration
--     -- freezes compare at millisecond precision: every entity save writes each column back through a
--     -- JavaScript Date, so a value written by SQL with sub-millisecond digits would otherwise read as
--     -- changed on the next ordinary save.
--     -- SKIPPED: SQL Server IF EXISTS check
-- END;

-- NOTE: unrecognized batch type (UNKNOWN) — passed through as-is
-- -----------------------------------------------------------------------------
-- 4. Release a Cancelled batch's entries, as a Pending batch's already are
-- -----------------------------------------------------------------------------
-- Body is the baseline trigger verbatim, with the owning-batch test in branch
-- (B) and in the regression check widened from Pending to Pending / Cancelled.
-- A Pending batch still tears down before it changes status (regenerate relies
-- on that); an Approved or Failed batch marks itself Cancelled first, and only
-- then may its entries go back to the candidate pool.
-- -----------------------------------------------------------------------------
-- SKIPPED: trigger (T-SQL CREATE OR ALTER TRIGGER; see migrations-pg/README.md)
-- CREATE OR ALTER TRIGGER "__mj_BizAppsAccounting".trg_JournalEntry_Immutability
-- ON "__mj_BizAppsAccounting"."JournalEntry"
-- AFTER UPDATE, DELETE
-- AS
-- BEGIN
--     SET NOCOUNT ON;

--     -- DELETE: block if any deleted row was locked
--     IF NOT EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted WHERE Status IN ('Batched','GLPosted'))
--     BEGIN
--         ROLLBACK TRANSACTION;
--         THROW 50003, 'JournalEntry cannot be deleted once Status is Batched or GLPosted. Use the reversal pattern (new Pending JE with ReversesJournalEntryID).', 1;
--     END;

--     -- UPDATE: block changes to frozen fields when previous Status was locked.
--     -- Allowed on a locked row: GLPostedAt, GLReferenceID, ReversedByJournalEntryID,
--     -- Status Batched→GLPosted, and the reversible unlock (Status Batched→Pending +
--     -- JournalEntryBatchID→NULL while the owning batch is Pending or Cancelled).
--     -- SKIPPED: SQL Server IF EXISTS check

--     -- Disallow regressing Status backwards on a locked row. Batched→Pending is permitted ONLY as the
--     -- reversible unlock (JournalEntryBatchID cleared, owning batch Pending or Cancelled); GLPosted never regresses.
--     -- SKIPPED: SQL Server IF EXISTS check
-- END;

-- =============================================================================
-- CODEGEN OUTPUT — GENERATED CODE BELOW THIS LINE. DO NOT EDIT BY HAND.
-- =============================================================================


/* SQL text to update existing entities from schema */

/* spUpdate Permissions for MJ_BizApps_Accounting: Journal Entries */

/* spUpdate Permissions for MJ_BizApps_Accounting: Journal Entry Batches */
