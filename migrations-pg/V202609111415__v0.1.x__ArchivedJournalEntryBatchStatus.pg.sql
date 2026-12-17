-- ============================================================================
-- MemberJunction PostgreSQL Migration
-- Converted from SQL Server using TypeScript conversion pipeline
-- Hand-finished: restored spCreateJournalEntryBatch / spUpdateJournalEntryBatch after CASCADE
-- view rebuild, and normalized schema references to lowercase __mj_bizappsaccounting.
-- ============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Schema
--
-- The schema name is emitted UNQUOTED in lowercase (__mj_bizappsaccounting), matching
-- Skyway's defaultSchema and other BizApps PostgreSQL schemas so DDL, views, functions,
-- grants, and migration history all live in the same lowercase schema.
--
-- DOWNSTREAM NOTE for the build engineer: a PostgreSQL database that was populated by an EARLIER
-- converter — one that emitted a quoted, case-preserved name — already holds that mixed-case
-- schema: for a target named MySchema_Name, the quoted "MySchema_Name". Re-converting against
-- that database creates a SECOND, empty schema myschema_name rather than reusing the existing
-- one, because IF NOT EXISTS compares the folded name and finds no match. The repo's own committed
-- migrations-pg files are unaffected (the only quoted CREATE SCHEMAs there are the four pg_dump
-- baselines, which this path does not produce), so this is an open-app / downstream concern, not
-- one for this repo's Flyway history.
CREATE SCHEMA IF NOT EXISTS __mj_bizappsaccounting;
SET search_path TO __mj_bizappsaccounting, public;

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

-- =============================================================================
-- Migration: V202609111415__v0.1.x__ArchivedJournalEntryBatchStatus.sql
-- Description: golive #214 — a terminal `Archived` batch status for batches that
--              must never post to the ERP, with a required archive audit triple.
-- =============================================================================
--
-- WHY
--
-- Before this, a batch had exactly two terminal states and neither fits "close
-- this batch, it must never go to Business Central":
--
--   Posted     keeps the member entries locked, but is only reachable through a
--              SUCCESSFUL ERP send (sendJournalEntryBatch refuses anything that
--              is not Approved; markBatchPosted is its only writer).
--   Cancelled  makes no ERP call, but RELEASES the members — Cancel() runs
--              TearDownSummaryAndUnlock, which flips every Batched member back
--              to Pending and clears its JournalEntryBatchID, so the entries
--              return to the nightly/monthly candidate pool.
--
-- `Archived` is the missing third: no ERP call, members stay locked.
--
-- ENTRY LOCKING — WHY NOTHING ON JournalEntry CHANGES
--
-- The member entries stay at Status='Batched' and gain no new JE status. Two
-- existing mechanisms already make that a permanent lock:
--   * The candidate pool is `Status='Pending'` (JournalEntryBatchEngine's
--     pendingCandidateFilter, and the dashboards' own candidate list), so a
--     Batched entry is invisible to every build path already.
--   * trg_JournalEntry_Immutability only sanctions the Batched -> Pending
--     unlock while the OWNING BATCH is still Pending. It keys on that, not on
--     an enumerated list of terminal batch statuses — so the moment the batch
--     is Archived the database itself refuses to release the entries, exactly
--     as it does for Approved / Sent / Posted.
-- A matching terminal JE status would need its own CHECK value and its own
-- trigger branch and would buy nothing on top of that.
--
-- DETERMINISTIC, NOT IDEMPOTENT (release-process.md §CodeGen): this runs once,
-- in order, against a database that has the baseline.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Widen the status enum
-- -----------------------------------------------------------------------------
ALTER TABLE __mj_bizappsaccounting."JournalEntryBatch"
    DROP CONSTRAINT "CK_JournalEntryBatch_Status";

-- -----------------------------------------------------------------------------
-- 2. The archive audit triple — reason, who, when
-- -----------------------------------------------------------------------------
-- Mirrors ApprovedAt / ApprovedByUserID, and nullable for the same reason: the
-- columns are meaningless until the transition happens. The CHECK in §4 is what
-- makes them mandatory AT the transition.
-- -----------------------------------------------------------------------------
ALTER TABLE __mj_bizappsaccounting."JournalEntryBatch"
 ADD COLUMN IF NOT EXISTS "ArchiveReason"     VARCHAR(500)    NULL,
 ADD COLUMN IF NOT EXISTS "ArchivedAt"        TIMESTAMPTZ   NULL,
 ADD COLUMN IF NOT EXISTS "ArchivedByUserID"  UUID NULL;

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_CompanyID" ON __mj_bizappsaccounting."JournalEntryBatch" ("CompanyID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_SummaryJournalEntryID" ON __mj_bizappsaccounting."JournalEntryBatch" ("SummaryJournalEntryID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_BatchedByUserID" ON __mj_bizappsaccounting."JournalEntryBatch" ("BatchedByUserID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_ApprovedByUserID" ON __mj_bizappsaccounting."JournalEntryBatch" ("ApprovedByUserID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_ApprovalTaskID" ON __mj_bizappsaccounting."JournalEntryBatch" ("ApprovalTaskID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_ArchivedByUserID" ON __mj_bizappsaccounting."JournalEntryBatch" ("ArchivedByUserID");


-- ===================== Views =====================

DO $do$
DECLARE
  v_target_schema CONSTANT TEXT := '__mj_bizappsaccounting';
  v_target_name CONSTANT TEXT := 'vwJournalEntryBatches';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW __mj_bizappsaccounting."vwJournalEntryBatches"
AS SELECT
    j.*,
    "MJCompany_CompanyID"."Name" AS "Company",
    "mjBizAppsAccountingJournalEntry_SummaryJournalEntryID"."EntryNumber" AS "SummaryJournalEntry",
    "MJUser_BatchedByUserID"."Name" AS "BatchedByUser",
    "MJUser_ApprovedByUserID"."Name" AS "ApprovedByUser",
    "mjBizAppsTasksTask_ApprovalTaskID"."Name" AS "ApprovalTask",
    "MJUser_ArchivedByUserID"."Name" AS "ArchivedByUser"
FROM
    __mj_bizappsaccounting."JournalEntryBatch" AS j
INNER JOIN
    ${mjSchema}."Company" AS "MJCompany_CompanyID"
  ON
    j."CompanyID" = "MJCompany_CompanyID"."ID"
LEFT OUTER JOIN
    __mj_bizappsaccounting."JournalEntry" AS "mjBizAppsAccountingJournalEntry_SummaryJournalEntryID"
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
    j."ArchivedByUserID" = "MJUser_ArchivedByUserID"."ID"$vsql$;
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

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."trgUpdateJournalEntryBatch_func"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trgUpdateJournalEntryBatch" ON __mj_bizappsaccounting."JournalEntryBatch";
CREATE TRIGGER "trgUpdateJournalEntryBatch"
BEFORE UPDATE ON __mj_bizappsaccounting."JournalEntryBatch"
FOR EACH ROW
EXECUTE FUNCTION __mj_bizappsaccounting."trgUpdateJournalEntryBatch_func"();


-- ===================== Data (INSERT/UPDATE/DELETE) =====================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '88c4a711-fb72-43a4-9800-069f42d60a3e' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'ArchiveReason')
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
        '88c4a711-fb72-43a4-9800-069f42d60a3e',
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entry" "Batches"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField"
        WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),
        'ArchiveReason',
        'Archive Reason',
        'Why this batch was archived instead of posted. Required when Status = Archived (CK_JournalEntryBatch_ArchiveAudit).',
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '46b12172-b692-4e3e-9700-4838d439aa91' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'ArchivedAt')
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
        '46b12172-b692-4e3e-9700-4838d439aa91',
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entry" "Batches"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField"
        WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),
        'ArchivedAt',
        'Archived At',
        'When the batch was archived. Required when Status = Archived.',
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '0c7dd17f-a4ed-460e-91bf-07f8f643e56c' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'ArchivedByUserID')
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
        '0c7dd17f-a4ed-460e-91bf-07f8f643e56c',
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entry" "Batches"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField"
        WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),
        'ArchivedByUserID',
        'Archived By User ID',
        'User who archived the batch. Required when Status = Archived.',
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

INSERT INTO ${mjSchema}."EntityFieldValue"
                                       ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt")
                                    VALUES
                                       ('0525d7e7-2a2e-4ece-bfe5-68962bb67f3d', 'A8858845-79A8-45EC-A643-BEC1F49EADEE', 2, 'Archived', 'Archived', NOW(), NOW());

/* SQL text to update entity field value sequence */

UPDATE ${mjSchema}."EntityFieldValue" SET "Sequence"=3 WHERE "ID"='5ABF61BD-FFE6-4DA4-8662-DE067295FC71';

/* SQL text to update entity field value sequence */

UPDATE ${mjSchema}."EntityFieldValue" SET "Sequence"=4 WHERE "ID"='674DE37C-56C3-4797-9273-94C338344E6D';

/* SQL text to update entity field value sequence */

UPDATE ${mjSchema}."EntityFieldValue" SET "Sequence"=5 WHERE "ID"='F0E48A55-928B-4A3C-B1CE-BE359AF7EE3F';

/* SQL text to update entity field value sequence */

UPDATE ${mjSchema}."EntityFieldValue" SET "Sequence"=6 WHERE "ID"='63CD35CF-FA5C-4DE6-9B72-23E983B11024';

/* SQL text to update entity field value sequence */

UPDATE ${mjSchema}."EntityFieldValue" SET "Sequence"=7 WHERE "ID"='91012ADE-8C68-4DA2-A391-A18157CB2314';


/* Create Entity Relationship: MJ: Users -> MJ_BizApps_Accounting: Journal Entry Batches (One To Many via ArchivedByUserID) */

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityRelationship" WHERE "ID" = 'fc5cf26e-b9eb-4b9a-a273-dea8261e8d21'
    ) THEN
        INSERT INTO ${mjSchema}."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('fc5cf26e-b9eb-4b9a-a273-dea8261e8d21', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', '87AD37E9-62F9-4F0E-A15B-F64ADF009112', 'ArchivedByUserID', 'One To Many', TRUE, TRUE, 117, NOW(), NOW());
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '7dbaec1e-3101-4314-b8bf-25f0f2ef6ec6' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'ArchivedByUser')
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
        '7dbaec1e-3101-4314-b8bf-25f0f2ef6ec6',
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entry" "Batches"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField"
        WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),
        'ArchivedByUser',
        'Archived By User',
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


-- ===================== FK & CHECK Constraints =====================


-- Flush any pending deferred trigger events from prior DML so DDL below can proceed.
SET CONSTRAINTS ALL IMMEDIATE;

ALTER TABLE __mj_bizappsaccounting."JournalEntryBatch"
 ADD CONSTRAINT "CK_JournalEntryBatch_Status"
    CHECK ("Status" IN ('Pending','Approved','Sent','Posted','Failed','Cancelled','Archived')) NOT VALID;

-- -----------------------------------------------------------------------------
-- 3. FK on the who, matching FK_JournalEntryBatch_ApprovedBy
-- -----------------------------------------------------------------------------
ALTER TABLE __mj_bizappsaccounting."JournalEntryBatch"
 ADD CONSTRAINT "FK_JournalEntryBatch_ArchivedBy"
    FOREIGN KEY ("ArchivedByUserID") REFERENCES ${mjSchema}."User"("ID") DEFERRABLE INITIALLY DEFERRED;

-- -----------------------------------------------------------------------------
-- 4. The audit triple is REQUIRED once Status='Archived'
-- -----------------------------------------------------------------------------
-- #214 calls the reason required, and a required field belongs in a constraint.
-- This is deliberately STRONGER than the Approved pair, which is enforced by the
-- entity only (JournalEntryBatchEntityServer.Validate) and has no DB CHECK. Flag
-- for review: the alternative is symmetry — drop this and rely on the entity.
-- No existing row is Archived, so it is safe to add unconditionally.
-- -----------------------------------------------------------------------------
ALTER TABLE __mj_bizappsaccounting."JournalEntryBatch"
 ADD CONSTRAINT "CK_JournalEntryBatch_ArchiveAudit" CHECK (
        "Status" <> 'Archived' OR (
            "ArchiveReason" IS NOT NULL
            AND LENGTH(LTRIM(RTRIM("ArchiveReason"))) > 0
            AND "ArchivedAt" IS NOT NULL
            AND "ArchivedByUserID" IS NOT NULL
        )
    ) NOT VALID;


-- ===================== Grants =====================

DO $$ BEGIN GRANT SELECT ON __mj_bizappsaccounting."vwJournalEntryBatches" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Base View Permissions SQL for MJ_BizApps_Accounting: Journal Entry Batches */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entry Batches
-- Item: Permissions for vwJournalEntryBatches
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------;

DO $$ BEGIN GRANT SELECT ON __mj_bizappsaccounting."vwJournalEntryBatches" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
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

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateJournalEntryBatch" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Accounting: Journal Entry Batches */

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateJournalEntryBatch" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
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

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateJournalEntryBatch" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateJournalEntryBatch" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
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

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteJournalEntryBatch" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete Permissions for MJ_BizApps_Accounting: Journal Entry Batches */

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteJournalEntryBatch" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* SQL text to delete unneeded entity fields (1 scoped entities) */


-- ===================== Comments =====================

COMMENT ON COLUMN __mj_bizappsaccounting."JournalEntryBatch"."Status" IS 'Lifecycle: Pending | Approved | Sent | Posted | Failed | Cancelled | Archived. Pending is mutable/deletable; Approved locks content (human sign-off); Posted = the ERP confirmed posting; Failed triggers retry + escalation; Cancelled is terminal from Pending and RELEASES the member entries back to the candidate pool; Archived is terminal from Pending, Approved or Failed, makes no ERP call and KEEPS the member entries locked (trg_JournalEntryBatch_Immutability).';

COMMENT ON COLUMN __mj_bizappsaccounting."JournalEntryBatch"."ArchiveReason" IS 'Why this batch was archived instead of posted. Required when Status = Archived (CK_JournalEntryBatch_ArchiveAudit).';

COMMENT ON COLUMN __mj_bizappsaccounting."JournalEntryBatch"."ArchivedAt" IS 'When the batch was archived. Required when Status = Archived.';

COMMENT ON COLUMN __mj_bizappsaccounting."JournalEntryBatch"."ArchivedByUserID" IS 'User who archived the batch. Required when Status = Archived.';


-- ===================== Other =====================

-- NOTE: unrecognized batch type (UNKNOWN) — passed through as-is
-- -----------------------------------------------------------------------------
-- 5. Freeze an Archived batch, exactly as Approved / Sent / Posted are frozen
-- -----------------------------------------------------------------------------
-- Body is the baseline trigger verbatim with 'Archived' added to both status
-- lists. Without this an Archived batch is deletable and its Status editable by
-- direct SQL back to 'Pending' — which re-opens trg_JournalEntry_Immutability's
-- unlock door and releases the members. That is precisely the lock this ticket
-- exists to make permanent.
-- -----------------------------------------------------------------------------
-- SKIPPED: trigger (T-SQL CREATE OR ALTER TRIGGER; see migrations-pg/README.md)
-- CREATE OR ALTER TRIGGER __mj_bizappsaccounting.trg_JournalEntryBatch_Immutability
-- ON __mj_bizappsaccounting."JournalEntryBatch"
-- AFTER UPDATE, DELETE
-- AS
-- BEGIN
--     SET NOCOUNT ON;

--     IF NOT EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted WHERE Status IN ('Approved','Sent','Posted','Archived'))
--     BEGIN
--         ROLLBACK TRANSACTION;
--         THROW 50008, 'JournalEntryBatch cannot be deleted once Status is Approved, Sent, Posted, or Archived. Cancel it instead.', 1;
--     END;

--     -- SKIPPED: SQL Server IF EXISTS check
-- END;

-- =============================================================================
-- CODEGEN OUTPUT — GENERATED CODE BELOW THIS LINE. DO NOT EDIT BY HAND.
-- =============================================================================


/* SQL text to update existing entities from schema */

/* spUpdate Permissions for MJ_BizApps_Accounting: Journal Entry Batches */


-- ============================================================
-- Restore/create CRUD functions for PostgreSQL catalog parity
-- ============================================================

DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT p.oid::regprocedure AS sig
             FROM pg_proc p
             JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE p.proname = 'spCreateJournalEntryBatch'
               AND n.nspname = '__mj_bizappsaccounting'
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."spCreateJournalEntryBatch"(
    p_id uuid DEFAULT NULL,
    p_journalentrybatchnumber character varying(40) DEFAULT NULL,
    p_companyid uuid DEFAULT NULL,
    p_postingdate date DEFAULT NULL,
    p_summaryjournalentryid_clear BOOLEAN DEFAULT FALSE,
    p_summaryjournalentryid uuid DEFAULT NULL,
    p_targetsystem character varying(50) DEFAULT NULL,
    p_batchedat timestamp with time zone DEFAULT NULL,
    p_batchedbyuserid uuid DEFAULT NULL,
    p_status character varying(20) DEFAULT NULL,
    p_totalentries integer DEFAULT NULL,
    p_totaldebits numeric(18,2) DEFAULT NULL,
    p_totalcredits numeric(18,2) DEFAULT NULL,
    p_externaljournalentrybatchref_clear BOOLEAN DEFAULT FALSE,
    p_externaljournalentrybatchref character varying(100) DEFAULT NULL,
    p_approvedat_clear BOOLEAN DEFAULT FALSE,
    p_approvedat timestamp with time zone DEFAULT NULL,
    p_approvedbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_approvedbyuserid uuid DEFAULT NULL,
    p_sentat_clear BOOLEAN DEFAULT FALSE,
    p_sentat timestamp with time zone DEFAULT NULL,
    p_postedat_clear BOOLEAN DEFAULT FALSE,
    p_postedat timestamp with time zone DEFAULT NULL,
    p_errormessage_clear BOOLEAN DEFAULT FALSE,
    p_errormessage text DEFAULT NULL,
    p_approvaltaskid_clear BOOLEAN DEFAULT FALSE,
    p_approvaltaskid uuid DEFAULT NULL,
    p_approvaltaskraisedat_clear BOOLEAN DEFAULT FALSE,
    p_approvaltaskraisedat timestamp with time zone DEFAULT NULL,
    p_archivereason_clear BOOLEAN DEFAULT FALSE,
    p_archivereason character varying(500) DEFAULT NULL,
    p_archivedat_clear BOOLEAN DEFAULT FALSE,
    p_archivedat timestamp with time zone DEFAULT NULL,
    p_archivedbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_archivedbyuserid uuid DEFAULT NULL
) RETURNS SETOF __mj_bizappsaccounting."vwJournalEntryBatches" AS $$
DECLARE
    v_new_id UUID := COALESCE(p_id, gen_random_uuid());
BEGIN
    INSERT INTO __mj_bizappsaccounting."JournalEntryBatch" (
        "ID", "JournalEntryBatchNumber", "CompanyID", "PostingDate", "SummaryJournalEntryID", "TargetSystem", "BatchedAt", "BatchedByUserID", "Status", "TotalEntries", "TotalDebits", "TotalCredits", "ExternalJournalEntryBatchRef", "ApprovedAt", "ApprovedByUserID", "SentAt", "PostedAt", "ErrorMessage", "ApprovalTaskID", "ApprovalTaskRaisedAt", "ArchiveReason", "ArchivedAt", "ArchivedByUserID"
    ) VALUES (
        v_new_id,
        p_journalentrybatchnumber,
        p_companyid,
        p_postingdate,
        CASE WHEN p_summaryjournalentryid_clear THEN NULL ELSE p_summaryjournalentryid END,
        p_targetsystem,
        COALESCE(p_batchedat, now()),
        p_batchedbyuserid,
        COALESCE(p_status, 'Pending'::character varying),
        COALESCE(p_totalentries, 0),
        COALESCE(p_totaldebits, 0),
        COALESCE(p_totalcredits, 0),
        CASE WHEN p_externaljournalentrybatchref_clear THEN NULL ELSE p_externaljournalentrybatchref END,
        CASE WHEN p_approvedat_clear THEN NULL ELSE p_approvedat END,
        CASE WHEN p_approvedbyuserid_clear THEN NULL ELSE p_approvedbyuserid END,
        CASE WHEN p_sentat_clear THEN NULL ELSE p_sentat END,
        CASE WHEN p_postedat_clear THEN NULL ELSE p_postedat END,
        CASE WHEN p_errormessage_clear THEN NULL ELSE p_errormessage END,
        CASE WHEN p_approvaltaskid_clear THEN NULL ELSE p_approvaltaskid END,
        CASE WHEN p_approvaltaskraisedat_clear THEN NULL ELSE p_approvaltaskraisedat END,
        CASE WHEN p_archivereason_clear THEN NULL ELSE p_archivereason END,
        CASE WHEN p_archivedat_clear THEN NULL ELSE p_archivedat END,
        CASE WHEN p_archivedbyuserid_clear THEN NULL ELSE p_archivedbyuserid END
    );

    RETURN QUERY
    SELECT * FROM __mj_bizappsaccounting."vwJournalEntryBatches"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateJournalEntryBatch" TO "cdp_Developer", "cdp_Integration";

DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT p.oid::regprocedure AS sig
             FROM pg_proc p
             JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE p.proname = 'spUpdateJournalEntryBatch'
               AND n.nspname = '__mj_bizappsaccounting'
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."spUpdateJournalEntryBatch"(
    p_id uuid,
    p_journalentrybatchnumber character varying(40) DEFAULT NULL,
    p_companyid uuid DEFAULT NULL,
    p_postingdate date DEFAULT NULL,
    p_summaryjournalentryid_clear BOOLEAN DEFAULT FALSE,
    p_summaryjournalentryid uuid DEFAULT NULL,
    p_targetsystem character varying(50) DEFAULT NULL,
    p_batchedat timestamp with time zone DEFAULT NULL,
    p_batchedbyuserid uuid DEFAULT NULL,
    p_status character varying(20) DEFAULT NULL,
    p_totalentries integer DEFAULT NULL,
    p_totaldebits numeric(18,2) DEFAULT NULL,
    p_totalcredits numeric(18,2) DEFAULT NULL,
    p_externaljournalentrybatchref_clear BOOLEAN DEFAULT FALSE,
    p_externaljournalentrybatchref character varying(100) DEFAULT NULL,
    p_approvedat_clear BOOLEAN DEFAULT FALSE,
    p_approvedat timestamp with time zone DEFAULT NULL,
    p_approvedbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_approvedbyuserid uuid DEFAULT NULL,
    p_sentat_clear BOOLEAN DEFAULT FALSE,
    p_sentat timestamp with time zone DEFAULT NULL,
    p_postedat_clear BOOLEAN DEFAULT FALSE,
    p_postedat timestamp with time zone DEFAULT NULL,
    p_errormessage_clear BOOLEAN DEFAULT FALSE,
    p_errormessage text DEFAULT NULL,
    p_approvaltaskid_clear BOOLEAN DEFAULT FALSE,
    p_approvaltaskid uuid DEFAULT NULL,
    p_approvaltaskraisedat_clear BOOLEAN DEFAULT FALSE,
    p_approvaltaskraisedat timestamp with time zone DEFAULT NULL,
    p_archivereason_clear BOOLEAN DEFAULT FALSE,
    p_archivereason character varying(500) DEFAULT NULL,
    p_archivedat_clear BOOLEAN DEFAULT FALSE,
    p_archivedat timestamp with time zone DEFAULT NULL,
    p_archivedbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_archivedbyuserid uuid DEFAULT NULL
) RETURNS SETOF __mj_bizappsaccounting."vwJournalEntryBatches" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE __mj_bizappsaccounting."JournalEntryBatch"
    SET
        "JournalEntryBatchNumber" = COALESCE(p_journalentrybatchnumber, "JournalEntryBatchNumber"),
        "CompanyID" = COALESCE(p_companyid, "CompanyID"),
        "PostingDate" = COALESCE(p_postingdate, "PostingDate"),
        "SummaryJournalEntryID" = CASE WHEN p_summaryjournalentryid_clear THEN NULL ELSE COALESCE(p_summaryjournalentryid, "SummaryJournalEntryID") END,
        "TargetSystem" = COALESCE(p_targetsystem, "TargetSystem"),
        "BatchedAt" = COALESCE(p_batchedat, "BatchedAt"),
        "BatchedByUserID" = COALESCE(p_batchedbyuserid, "BatchedByUserID"),
        "Status" = COALESCE(p_status, "Status"),
        "TotalEntries" = COALESCE(p_totalentries, "TotalEntries"),
        "TotalDebits" = COALESCE(p_totaldebits, "TotalDebits"),
        "TotalCredits" = COALESCE(p_totalcredits, "TotalCredits"),
        "ExternalJournalEntryBatchRef" = CASE WHEN p_externaljournalentrybatchref_clear THEN NULL ELSE COALESCE(p_externaljournalentrybatchref, "ExternalJournalEntryBatchRef") END,
        "ApprovedAt" = CASE WHEN p_approvedat_clear THEN NULL ELSE COALESCE(p_approvedat, "ApprovedAt") END,
        "ApprovedByUserID" = CASE WHEN p_approvedbyuserid_clear THEN NULL ELSE COALESCE(p_approvedbyuserid, "ApprovedByUserID") END,
        "SentAt" = CASE WHEN p_sentat_clear THEN NULL ELSE COALESCE(p_sentat, "SentAt") END,
        "PostedAt" = CASE WHEN p_postedat_clear THEN NULL ELSE COALESCE(p_postedat, "PostedAt") END,
        "ErrorMessage" = CASE WHEN p_errormessage_clear THEN NULL ELSE COALESCE(p_errormessage, "ErrorMessage") END,
        "ApprovalTaskID" = CASE WHEN p_approvaltaskid_clear THEN NULL ELSE COALESCE(p_approvaltaskid, "ApprovalTaskID") END,
        "ApprovalTaskRaisedAt" = CASE WHEN p_approvaltaskraisedat_clear THEN NULL ELSE COALESCE(p_approvaltaskraisedat, "ApprovalTaskRaisedAt") END,
        "ArchiveReason" = CASE WHEN p_archivereason_clear THEN NULL ELSE COALESCE(p_archivereason, "ArchiveReason") END,
        "ArchivedAt" = CASE WHEN p_archivedat_clear THEN NULL ELSE COALESCE(p_archivedat, "ArchivedAt") END,
        "ArchivedByUserID" = CASE WHEN p_archivedbyuserid_clear THEN NULL ELSE COALESCE(p_archivedbyuserid, "ArchivedByUserID") END
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;
    IF v_updated_count = 0 THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT * FROM __mj_bizappsaccounting."vwJournalEntryBatches"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateJournalEntryBatch" TO "cdp_Developer", "cdp_Integration";

