-- ============================================================================
-- MemberJunction PostgreSQL Migration
-- Converted from SQL Server using TypeScript conversion pipeline
-- ============================================================================

-- Extensions
-- None required: UUID defaults use the built-in gen_random_uuid() (PostgreSQL 13+).

-- Schema
--
-- The schema name is emitted UNQUOTED, so PostgreSQL folds it to lowercase. That is deliberate and
-- self-consistent: everything downstream in a converted migration refers to it unquoted too, so
-- both definition and lookup land on the same folded name.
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
-- Migration: V202612171600__v7.2.x__JournalEntry_Voided_Status.sql
-- Description: golive #378 — a terminal `Voided` journal entry status, so an
--              entry that never left the subledger can be cancelled in place
--              instead of offset by a mirror entry.
-- =============================================================================
--
-- WHY
--
-- D15 staged a deferred line's recognition as real forward-dated entries and
-- never edited or deleted a staged entry: a return or cancellation wrote a
-- mirror entry for every month still to come. A one-year subscription returned
-- in its first month left eleven pairs that net to zero, each pair correct only
-- if both halves land in the same batch, and each one more line for finance to
-- review at month-end (golive #378, #474).
--
-- The rule now: an entry that is still Pending, in no batch, has reached
-- nothing outside this ledger, so it can be voided. A Batched or GL-posted
-- entry is still corrected only by a reversing entry.
--
-- WHAT CHANGES
--
-- JournalEntry.Status gains `Voided`: terminal, reached only from Pending, never
-- in a batch. Three nullable columns record who voided the entry, when and why,
-- the same audit triple a cancelled or archived batch carries. They are required
-- on a Voided entry and empty on every other.
--
-- A Voided entry is frozen: no column of it and none of its lines or line
-- dimensions may change, and it cannot be deleted, so the record of what was
-- staged and why it was voided survives. Every reader that sums or batches
-- entries selects Pending, Batched or GLPosted by name, so a Voided entry drops
-- out of batch builds, the ERP send and balances without a filter of its own;
-- CK_JournalEntry_VoidedHasNoBatch keeps one out of a batch at the database.
--
-- Existing rows are Pending, Batched or GLPosted with the new columns NULL, so
-- every constraint below holds on them as added.
--
-- DETERMINISTIC, NOT IDEMPOTENT: this runs once, in order, against a database
-- that has the prior migrations.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. The two constraints that name the status list
-- -----------------------------------------------------------------------------
-- Two statements, not one: T-SQL and PostgreSQL spell a multi-constraint DROP differently, and two
-- single drops convert as they are.
ALTER TABLE __mj_BizAppsAccounting."JournalEntry" DROP CONSTRAINT "CK_JournalEntry_Status";

ALTER TABLE __mj_BizAppsAccounting."JournalEntry" DROP CONSTRAINT "CK_JournalEntry_BatchedHasJournalEntryBatch";

-- -----------------------------------------------------------------------------
-- 2. The void audit triple and the widened status list, in one statement
-- -----------------------------------------------------------------------------
-- VoidReason is VARCHAR(1000), as JournalEntryBatch.CancelReason is. A Voided
-- entry needs all three; any other entry has none, so a void cannot be half
-- recorded and a live entry cannot carry a stale reason.
-- -----------------------------------------------------------------------------
ALTER TABLE __mj_BizAppsAccounting."JournalEntry"
 ADD COLUMN IF NOT EXISTS "VoidReason"      VARCHAR(1000)   NULL,
 ADD COLUMN IF NOT EXISTS "VoidedAt"        TIMESTAMPTZ   NULL,
 ADD COLUMN IF NOT EXISTS "VoidedByUserID"  UUID NULL
        CONSTRAINT "FK_JournalEntry_VoidedByUser" REFERENCES __mj."User"("ID"),
 ADD CONSTRAINT "CK_JournalEntry_Status"
        CHECK ("Status" IN ('Pending','Batched','GLPosted','Voided')) NOT VALID,
 ADD CONSTRAINT "CK_JournalEntry_BatchedHasJournalEntryBatch"
        CHECK ("Status" IN ('Pending','Voided') OR "JournalEntryBatchID" IS NOT NULL) NOT VALID,
 ADD CONSTRAINT "CK_JournalEntry_VoidedHasNoBatch"
        CHECK ("Status" <> 'Voided' OR "JournalEntryBatchID" IS NULL) NOT VALID,
 ADD CONSTRAINT "CK_JournalEntry_VoidAudit" CHECK (
        ("Status" = 'Voided'
            AND "VoidReason" IS NOT NULL
            AND LENGTH(TRIM("VoidReason")) > 0
            AND "VoidedAt" IS NOT NULL
            AND "VoidedByUserID" IS NOT NULL)
        OR
        ("Status" <> 'Voided'
            AND "VoidReason" IS NULL
            AND "VoidedAt" IS NULL
            AND "VoidedByUserID" IS NULL)
    ) NOT VALID;

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntry_CompanyID" ON __mj_bizappsaccounting."JournalEntry" ("CompanyID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntry_EntryTypeID" ON __mj_bizappsaccounting."JournalEntry" ("EntryTypeID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntry_LinkedEntityID" ON __mj_bizappsaccounting."JournalEntry" ("LinkedEntityID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntry_LinkedRecordID" ON __mj_bizappsaccounting."JournalEntry" ("LinkedRecordID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntry_ReversesJournalEntryID" ON __mj_bizappsaccounting."JournalEntry" ("ReversesJournalEntryID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntry_ReversedByJournalEntryID" ON __mj_bizappsaccounting."JournalEntry" ("ReversedByJournalEntryID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntry_JournalEntryBatchID" ON __mj_bizappsaccounting."JournalEntry" ("JournalEntryBatchID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntry_FileID" ON __mj_bizappsaccounting."JournalEntry" ("FileID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntry_ApprovalRequestedByUserID" ON __mj_bizappsaccounting."JournalEntry" ("ApprovalRequestedByUserID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntry_ApprovalTaskID" ON __mj_bizappsaccounting."JournalEntry" ("ApprovalTaskID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntry_ApprovedByUserID" ON __mj_bizappsaccounting."JournalEntry" ("ApprovedByUserID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntry_VoidedByUserID" ON __mj_bizappsaccounting."JournalEntry" ("VoidedByUserID");


-- Recreating vwJournalEntriesGenerated below expands j.*, so PostgreSQL's view will now return
-- JournalEntry.LinkedRecordUUID (added in V202612170000). Shorten its generated expression from
-- 338 characters to 178 (< EntityField.DefaultValue's 255-character limit, MJ#6511) before the
-- view is recreated, and register the field in EntityField below (issue #563).
ALTER TABLE __mj_bizappsaccounting."JournalEntry"
    ALTER COLUMN "LinkedRecordUUID" SET EXPRESSION AS (
        CASE
            WHEN "LinkedRecordID" ~* '^(id\|)?[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
                THEN right("LinkedRecordID", 36)::uuid
        END
    );

-- ===================== Views =====================

DO $do$
DECLARE
  v_target_schema CONSTANT TEXT := '__mj_bizappsaccounting';
  v_target_name CONSTANT TEXT := 'vwJournalEntriesGenerated';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW __mj_bizappsaccounting."vwJournalEntriesGenerated"
AS SELECT
    j.*,
    "MJCompany_CompanyID"."Name" AS "Company",
    "mjBizAppsAccountingJournalEntryType_EntryTypeID"."Name" AS "EntryType",
    "MJEntity_LinkedEntityID"."Name" AS "LinkedEntity",
    "mjBizAppsAccountingJournalEntry_ReversesJournalEntryID"."EntryNumber" AS "ReversesJournalEntry",
    "mjBizAppsAccountingJournalEntry_ReversedByJournalEntryID"."EntryNumber" AS "ReversedByJournalEntry",
    "mjBizAppsAccountingJournalEntryBatch_JournalEntryBatchID"."JournalEntryBatchNumber" AS "JournalEntryBatch",
    "MJFile_FileID"."Name" AS "File",
    "MJUser_ApprovalRequestedByUserID"."Name" AS "ApprovalRequestedByUser",
    "mjBizAppsTasksTask_ApprovalTaskID"."Name" AS "ApprovalTask",
    "MJUser_ApprovedByUserID"."Name" AS "ApprovedByUser",
    "MJUser_VoidedByUserID"."Name" AS "VoidedByUser"
FROM
    __mj_bizappsaccounting."JournalEntry" AS j
LEFT OUTER JOIN
    ${mjSchema}."Company" AS "MJCompany_CompanyID"
  ON
    j."CompanyID" = "MJCompany_CompanyID"."ID"
LEFT OUTER JOIN
    __mj_bizappsaccounting."JournalEntryType" AS "mjBizAppsAccountingJournalEntryType_EntryTypeID"
  ON
    j."EntryTypeID" = "mjBizAppsAccountingJournalEntryType_EntryTypeID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."Entity" AS "MJEntity_LinkedEntityID"
  ON
    j."LinkedEntityID" = "MJEntity_LinkedEntityID"."ID"
LEFT OUTER JOIN
    __mj_bizappsaccounting."JournalEntry" AS "mjBizAppsAccountingJournalEntry_ReversesJournalEntryID"
  ON
    j."ReversesJournalEntryID" = "mjBizAppsAccountingJournalEntry_ReversesJournalEntryID"."ID"
LEFT OUTER JOIN
    __mj_bizappsaccounting."JournalEntry" AS "mjBizAppsAccountingJournalEntry_ReversedByJournalEntryID"
  ON
    j."ReversedByJournalEntryID" = "mjBizAppsAccountingJournalEntry_ReversedByJournalEntryID"."ID"
LEFT OUTER JOIN
    __mj_bizappsaccounting."JournalEntryBatch" AS "mjBizAppsAccountingJournalEntryBatch_JournalEntryBatchID"
  ON
    j."JournalEntryBatchID" = "mjBizAppsAccountingJournalEntryBatch_JournalEntryBatchID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."File" AS "MJFile_FileID"
  ON
    j."FileID" = "MJFile_FileID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_ApprovalRequestedByUserID"
  ON
    j."ApprovalRequestedByUserID" = "MJUser_ApprovalRequestedByUserID"."ID"
LEFT OUTER JOIN
    __mj_BizAppsTasks."Task" AS "mjBizAppsTasksTask_ApprovalTaskID"
  ON
    j."ApprovalTaskID" = "mjBizAppsTasksTask_ApprovalTaskID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_ApprovedByUserID"
  ON
    j."ApprovedByUserID" = "MJUser_ApprovedByUserID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_VoidedByUserID"
  ON
    j."VoidedByUserID" = "MJUser_VoidedByUserID"."ID"$vsql$;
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

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spCreateJournalEntry'
             AND pronamespace = '__mj_bizappsaccounting'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."spCreateJournalEntry"(
    IN p_ID UUID DEFAULT NULL,
    IN p_EntryNumber VARCHAR(40) DEFAULT NULL,
    IN p_CompanyID UUID DEFAULT NULL,
    IN p_EffectiveDate DATE DEFAULT NULL,
    IN p_EntryTypeID UUID DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_Description_Clear BOOLEAN DEFAULT FALSE,
    IN p_Description TEXT DEFAULT NULL,
    IN p_LinkedEntityID_Clear BOOLEAN DEFAULT FALSE,
    IN p_LinkedEntityID UUID DEFAULT NULL,
    IN p_LinkedRecordID_Clear BOOLEAN DEFAULT FALSE,
    IN p_LinkedRecordID VARCHAR(400) DEFAULT NULL,
    IN p_ReversesJournalEntryID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ReversesJournalEntryID UUID DEFAULT NULL,
    IN p_ReversedByJournalEntryID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ReversedByJournalEntryID UUID DEFAULT NULL,
    IN p_JournalEntryBatchID_Clear BOOLEAN DEFAULT FALSE,
    IN p_JournalEntryBatchID UUID DEFAULT NULL,
    IN p_GLPostedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_GLPostedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_GLReferenceID_Clear BOOLEAN DEFAULT FALSE,
    IN p_GLReferenceID VARCHAR(100) DEFAULT NULL,
    IN p_FileID_Clear BOOLEAN DEFAULT FALSE,
    IN p_FileID UUID DEFAULT NULL,
    IN p_PredictedAnomalyProbability_Clear BOOLEAN DEFAULT FALSE,
    IN p_PredictedAnomalyProbability NUMERIC(5,4) DEFAULT NULL,
    IN p_PredictedAnomalyRiskBand_Clear BOOLEAN DEFAULT FALSE,
    IN p_PredictedAnomalyRiskBand VARCHAR(20) DEFAULT NULL,
    IN p_PredictedAnomalyScoredAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_PredictedAnomalyScoredAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ApprovalLevel_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovalLevel VARCHAR(20) DEFAULT NULL,
    IN p_ApprovalRequestedByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovalRequestedByUserID UUID DEFAULT NULL,
    IN p_ApprovalTaskID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovalTaskID UUID DEFAULT NULL,
    IN p_ApprovedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ApprovedByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovedByUserID UUID DEFAULT NULL,
    IN p_VoidReason_Clear BOOLEAN DEFAULT FALSE,
    IN p_VoidReason VARCHAR(1000) DEFAULT NULL,
    IN p_VoidedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_VoidedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_VoidedByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_VoidedByUserID UUID DEFAULT NULL
)
RETURNS SETOF __mj_bizappsaccounting."vwJournalEntries" AS
$$
DECLARE
    p___mj_InsertedID UUID := SELECT TOP (1) "ID" FROM p_InsertedRow;
BEGIN
IF p_ID IS NOT NULL THEN
        -- User provided a value, use it
        INSERT INTO __mj_bizappsaccounting."JournalEntry"
            (
                "ID",
                "EntryNumber",
                "CompanyID",
                "EffectiveDate",
                "EntryTypeID",
                "Status",
                "Description",
                "LinkedEntityID",
                "LinkedRecordID",
                "ReversesJournalEntryID",
                "ReversedByJournalEntryID",
                "JournalEntryBatchID",
                "GLPostedAt",
                "GLReferenceID",
                "FileID",
                "PredictedAnomalyProbability",
                "PredictedAnomalyRiskBand",
                "PredictedAnomalyScoredAt",
                "ApprovalLevel",
                "ApprovalRequestedByUserID",
                "ApprovalTaskID",
                "ApprovedAt",
                "ApprovedByUserID",
                "VoidReason",
                "VoidedAt",
                "VoidedByUserID"
            )
        VALUES
            (
                p_ID,
                p_EntryNumber,
                p_CompanyID,
                p_EffectiveDate,
                p_EntryTypeID,
                COALESCE(p_Status, 'Pending'),
                CASE WHEN p_Description_Clear = TRUE THEN NULL ELSE COALESCE(p_Description, NULL) END,
                CASE WHEN p_LinkedEntityID_Clear = TRUE THEN NULL ELSE COALESCE(p_LinkedEntityID, NULL) END,
                CASE WHEN p_LinkedRecordID_Clear = TRUE THEN NULL ELSE COALESCE(p_LinkedRecordID, NULL) END,
                CASE WHEN p_ReversesJournalEntryID_Clear = TRUE THEN NULL ELSE COALESCE(p_ReversesJournalEntryID, NULL) END,
                CASE WHEN p_ReversedByJournalEntryID_Clear = TRUE THEN NULL ELSE COALESCE(p_ReversedByJournalEntryID, NULL) END,
                CASE WHEN p_JournalEntryBatchID_Clear = TRUE THEN NULL ELSE COALESCE(p_JournalEntryBatchID, NULL) END,
                CASE WHEN p_GLPostedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_GLPostedAt, NULL) END,
                CASE WHEN p_GLReferenceID_Clear = TRUE THEN NULL ELSE COALESCE(p_GLReferenceID, NULL) END,
                CASE WHEN p_FileID_Clear = TRUE THEN NULL ELSE COALESCE(p_FileID, NULL) END,
                CASE WHEN p_PredictedAnomalyProbability_Clear = TRUE THEN NULL ELSE COALESCE(p_PredictedAnomalyProbability, NULL) END,
                CASE WHEN p_PredictedAnomalyRiskBand_Clear = TRUE THEN NULL ELSE COALESCE(p_PredictedAnomalyRiskBand, NULL) END,
                CASE WHEN p_PredictedAnomalyScoredAt_Clear = TRUE THEN NULL ELSE COALESCE(p_PredictedAnomalyScoredAt, NULL) END,
                CASE WHEN p_ApprovalLevel_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovalLevel, NULL) END,
                CASE WHEN p_ApprovalRequestedByUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovalRequestedByUserID, NULL) END,
                CASE WHEN p_ApprovalTaskID_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovalTaskID, NULL) END,
                CASE WHEN p_ApprovedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovedAt, NULL) END,
                CASE WHEN p_ApprovedByUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovedByUserID, NULL) END,
                CASE WHEN p_VoidReason_Clear = TRUE THEN NULL ELSE COALESCE(p_VoidReason, NULL) END,
                CASE WHEN p_VoidedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_VoidedAt, NULL) END,
                CASE WHEN p_VoidedByUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_VoidedByUserID, NULL) END
            );
    ELSE
        -- No value provided, let database use its default (e.g., gen_random_uuid())
        INSERT INTO __mj_bizappsaccounting."JournalEntry"
            (
                "EntryNumber",
                "CompanyID",
                "EffectiveDate",
                "EntryTypeID",
                "Status",
                "Description",
                "LinkedEntityID",
                "LinkedRecordID",
                "ReversesJournalEntryID",
                "ReversedByJournalEntryID",
                "JournalEntryBatchID",
                "GLPostedAt",
                "GLReferenceID",
                "FileID",
                "PredictedAnomalyProbability",
                "PredictedAnomalyRiskBand",
                "PredictedAnomalyScoredAt",
                "ApprovalLevel",
                "ApprovalRequestedByUserID",
                "ApprovalTaskID",
                "ApprovedAt",
                "ApprovedByUserID",
                "VoidReason",
                "VoidedAt",
                "VoidedByUserID"
            )
        VALUES
            (
                p_EntryNumber,
                p_CompanyID,
                p_EffectiveDate,
                p_EntryTypeID,
                COALESCE(p_Status, 'Pending'),
                CASE WHEN p_Description_Clear = TRUE THEN NULL ELSE COALESCE(p_Description, NULL) END,
                CASE WHEN p_LinkedEntityID_Clear = TRUE THEN NULL ELSE COALESCE(p_LinkedEntityID, NULL) END,
                CASE WHEN p_LinkedRecordID_Clear = TRUE THEN NULL ELSE COALESCE(p_LinkedRecordID, NULL) END,
                CASE WHEN p_ReversesJournalEntryID_Clear = TRUE THEN NULL ELSE COALESCE(p_ReversesJournalEntryID, NULL) END,
                CASE WHEN p_ReversedByJournalEntryID_Clear = TRUE THEN NULL ELSE COALESCE(p_ReversedByJournalEntryID, NULL) END,
                CASE WHEN p_JournalEntryBatchID_Clear = TRUE THEN NULL ELSE COALESCE(p_JournalEntryBatchID, NULL) END,
                CASE WHEN p_GLPostedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_GLPostedAt, NULL) END,
                CASE WHEN p_GLReferenceID_Clear = TRUE THEN NULL ELSE COALESCE(p_GLReferenceID, NULL) END,
                CASE WHEN p_FileID_Clear = TRUE THEN NULL ELSE COALESCE(p_FileID, NULL) END,
                CASE WHEN p_PredictedAnomalyProbability_Clear = TRUE THEN NULL ELSE COALESCE(p_PredictedAnomalyProbability, NULL) END,
                CASE WHEN p_PredictedAnomalyRiskBand_Clear = TRUE THEN NULL ELSE COALESCE(p_PredictedAnomalyRiskBand, NULL) END,
                CASE WHEN p_PredictedAnomalyScoredAt_Clear = TRUE THEN NULL ELSE COALESCE(p_PredictedAnomalyScoredAt, NULL) END,
                CASE WHEN p_ApprovalLevel_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovalLevel, NULL) END,
                CASE WHEN p_ApprovalRequestedByUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovalRequestedByUserID, NULL) END,
                CASE WHEN p_ApprovalTaskID_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovalTaskID, NULL) END,
                CASE WHEN p_ApprovedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovedAt, NULL) END,
                CASE WHEN p_ApprovedByUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovedByUserID, NULL) END,
                CASE WHEN p_VoidReason_Clear = TRUE THEN NULL ELSE COALESCE(p_VoidReason, NULL) END,
                CASE WHEN p_VoidedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_VoidedAt, NULL) END,
                CASE WHEN p_VoidedByUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_VoidedByUserID, NULL) END
            );
    END IF;
    -- return the new record from the base view, which might have some calculated fields
    
    RETURN QUERY SELECT * FROM __mj_bizappsaccounting."vwJournalEntries" WHERE "ID" = p___mj_InsertedID;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spUpdateJournalEntry'
             AND pronamespace = '__mj_bizappsaccounting'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."spUpdateJournalEntry"(
    IN p_ID UUID,
    IN p_EntryNumber VARCHAR(40) DEFAULT NULL,
    IN p_CompanyID UUID DEFAULT NULL,
    IN p_EffectiveDate DATE DEFAULT NULL,
    IN p_EntryTypeID UUID DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_Description_Clear BOOLEAN DEFAULT FALSE,
    IN p_Description TEXT DEFAULT NULL,
    IN p_LinkedEntityID_Clear BOOLEAN DEFAULT FALSE,
    IN p_LinkedEntityID UUID DEFAULT NULL,
    IN p_LinkedRecordID_Clear BOOLEAN DEFAULT FALSE,
    IN p_LinkedRecordID VARCHAR(400) DEFAULT NULL,
    IN p_ReversesJournalEntryID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ReversesJournalEntryID UUID DEFAULT NULL,
    IN p_ReversedByJournalEntryID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ReversedByJournalEntryID UUID DEFAULT NULL,
    IN p_JournalEntryBatchID_Clear BOOLEAN DEFAULT FALSE,
    IN p_JournalEntryBatchID UUID DEFAULT NULL,
    IN p_GLPostedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_GLPostedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_GLReferenceID_Clear BOOLEAN DEFAULT FALSE,
    IN p_GLReferenceID VARCHAR(100) DEFAULT NULL,
    IN p_FileID_Clear BOOLEAN DEFAULT FALSE,
    IN p_FileID UUID DEFAULT NULL,
    IN p_PredictedAnomalyProbability_Clear BOOLEAN DEFAULT FALSE,
    IN p_PredictedAnomalyProbability NUMERIC(5,4) DEFAULT NULL,
    IN p_PredictedAnomalyRiskBand_Clear BOOLEAN DEFAULT FALSE,
    IN p_PredictedAnomalyRiskBand VARCHAR(20) DEFAULT NULL,
    IN p_PredictedAnomalyScoredAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_PredictedAnomalyScoredAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ApprovalLevel_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovalLevel VARCHAR(20) DEFAULT NULL,
    IN p_ApprovalRequestedByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovalRequestedByUserID UUID DEFAULT NULL,
    IN p_ApprovalTaskID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovalTaskID UUID DEFAULT NULL,
    IN p_ApprovedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ApprovedByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovedByUserID UUID DEFAULT NULL,
    IN p_VoidReason_Clear BOOLEAN DEFAULT FALSE,
    IN p_VoidReason VARCHAR(1000) DEFAULT NULL,
    IN p_VoidedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_VoidedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_VoidedByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_VoidedByUserID UUID DEFAULT NULL
)
RETURNS SETOF __mj_bizappsaccounting."vwJournalEntries" AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
UPDATE
        __mj_bizappsaccounting."JournalEntry"
    SET
        "EntryNumber" = COALESCE(p_EntryNumber, "EntryNumber"),
        "CompanyID" = COALESCE(p_CompanyID, "CompanyID"),
        "EffectiveDate" = COALESCE(p_EffectiveDate, "EffectiveDate"),
        "EntryTypeID" = COALESCE(p_EntryTypeID, "EntryTypeID"),
        "Status" = COALESCE(p_Status, "Status"),
        "Description" = CASE WHEN p_Description_Clear = TRUE THEN NULL ELSE COALESCE(p_Description, "Description") END,
        "LinkedEntityID" = CASE WHEN p_LinkedEntityID_Clear = TRUE THEN NULL ELSE COALESCE(p_LinkedEntityID, "LinkedEntityID") END,
        "LinkedRecordID" = CASE WHEN p_LinkedRecordID_Clear = TRUE THEN NULL ELSE COALESCE(p_LinkedRecordID, "LinkedRecordID") END,
        "ReversesJournalEntryID" = CASE WHEN p_ReversesJournalEntryID_Clear = TRUE THEN NULL ELSE COALESCE(p_ReversesJournalEntryID, "ReversesJournalEntryID") END,
        "ReversedByJournalEntryID" = CASE WHEN p_ReversedByJournalEntryID_Clear = TRUE THEN NULL ELSE COALESCE(p_ReversedByJournalEntryID, "ReversedByJournalEntryID") END,
        "JournalEntryBatchID" = CASE WHEN p_JournalEntryBatchID_Clear = TRUE THEN NULL ELSE COALESCE(p_JournalEntryBatchID, "JournalEntryBatchID") END,
        "GLPostedAt" = CASE WHEN p_GLPostedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_GLPostedAt, "GLPostedAt") END,
        "GLReferenceID" = CASE WHEN p_GLReferenceID_Clear = TRUE THEN NULL ELSE COALESCE(p_GLReferenceID, "GLReferenceID") END,
        "FileID" = CASE WHEN p_FileID_Clear = TRUE THEN NULL ELSE COALESCE(p_FileID, "FileID") END,
        "PredictedAnomalyProbability" = CASE WHEN p_PredictedAnomalyProbability_Clear = TRUE THEN NULL ELSE COALESCE(p_PredictedAnomalyProbability, "PredictedAnomalyProbability") END,
        "PredictedAnomalyRiskBand" = CASE WHEN p_PredictedAnomalyRiskBand_Clear = TRUE THEN NULL ELSE COALESCE(p_PredictedAnomalyRiskBand, "PredictedAnomalyRiskBand") END,
        "PredictedAnomalyScoredAt" = CASE WHEN p_PredictedAnomalyScoredAt_Clear = TRUE THEN NULL ELSE COALESCE(p_PredictedAnomalyScoredAt, "PredictedAnomalyScoredAt") END,
        "ApprovalLevel" = CASE WHEN p_ApprovalLevel_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovalLevel, "ApprovalLevel") END,
        "ApprovalRequestedByUserID" = CASE WHEN p_ApprovalRequestedByUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovalRequestedByUserID, "ApprovalRequestedByUserID") END,
        "ApprovalTaskID" = CASE WHEN p_ApprovalTaskID_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovalTaskID, "ApprovalTaskID") END,
        "ApprovedAt" = CASE WHEN p_ApprovedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovedAt, "ApprovedAt") END,
        "ApprovedByUserID" = CASE WHEN p_ApprovedByUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovedByUserID, "ApprovedByUserID") END,
        "VoidReason" = CASE WHEN p_VoidReason_Clear = TRUE THEN NULL ELSE COALESCE(p_VoidReason, "VoidReason") END,
        "VoidedAt" = CASE WHEN p_VoidedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_VoidedAt, "VoidedAt") END,
        "VoidedByUserID" = CASE WHEN p_VoidedByUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_VoidedByUserID, "VoidedByUserID") END,
        "__mj_UpdatedAt" = NOW()
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN QUERY SELECT * FROM __mj_bizappsaccounting."vwJournalEntries" WHERE 1=0;
    ELSE
        RETURN QUERY SELECT * FROM __mj_bizappsaccounting."vwJournalEntries" WHERE "ID" = p_ID;
    END IF;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spDeleteJournalEntry'
             AND pronamespace = '__mj_bizappsaccounting'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."spDeleteJournalEntry"(
    IN p_ID UUID
)
RETURNS TABLE("_result_id" UUID) AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
DELETE FROM
        __mj_bizappsaccounting."JournalEntry"
    WHERE
        "ID" = p_ID;

    GET DIAGNOSTICS _v_row_count = ROW_COUNT;

    IF _v_row_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "_result_id";
    ELSE
        RETURN QUERY SELECT p_ID::UUID AS "_result_id";
    END IF;
END;
$$ LANGUAGE plpgsql;


-- ===================== Triggers =====================

-- NEEDS HAND AUTHORING: trigger — hand-written trigger in schema __mj_BizAppsAccounting
-- CREATE OR ALTER TRIGGER __mj_BizAppsAccounting.trg_JournalEntry_VoidRules
-- ON __mj_BizAppsAccounting.JournalEntry
-- AFTER INSERT, UPDATE, DELETE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
--
--     -- An entry is created Pending; Voided is reached only by voiding a Pending one.
--     IF EXISTS (SELECT 1 FROM inserted i WHERE i.Status = 'Voided' AND NOT EXISTS (SELECT 1 FROM deleted d WHERE d.ID = i.ID))
--     BEGIN
--         THROW 50050, 'A journal entry cannot be created Voided. Only a Pending entry in no batch can be voided.', 1;
--     END;
--
--     IF EXISTS (
--         SELECT 1
--         FROM inserted i
--         JOIN deleted d ON d.ID = i.ID
--         WHERE i.Status = 'Voided' AND d.Status NOT IN ('Pending','Voided')
--     )
--     BEGIN
--         THROW 50050, 'Only a Pending journal entry in no batch can be voided. A Batched or GL-posted entry has left the subledger and is corrected with a reversing entry.', 1;
--     END;
--
--     -- A Voided entry never changes again: not its status, not its audit, not its content. Every
--     -- column but the bookkeeping ones is compared, so trgUpdateJournalEntry's own __mj_UpdatedAt
--     -- stamp (a nested update of the same row) and a Predictive Studio score still go through.
--     IF EXISTS (
--         SELECT i.ID, i.EntryNumber, i.CompanyID, i.EffectiveDate, i.EntryTypeID, i.Status, i.Description,
--                i.LinkedEntityID, i.LinkedRecordID, i.ReversesJournalEntryID, i.ReversedByJournalEntryID,
--                i.JournalEntryBatchID, i.GLPostedAt, i.GLReferenceID, i.FileID, i.ApprovalLevel,
--                i.ApprovalRequestedByUserID, i.ApprovalTaskID, i.ApprovedAt, i.ApprovedByUserID,
--                i.VoidReason, i.VoidedAt, i.VoidedByUserID
--         FROM inserted i JOIN deleted d0 ON d0.ID = i.ID
--         WHERE d0.Status = 'Voided'
--         EXCEPT
--         SELECT d.ID, d.EntryNumber, d.CompanyID, d.EffectiveDate, d.EntryTypeID, d.Status, d.Description,
--                d.LinkedEntityID, d.LinkedRecordID, d.ReversesJournalEntryID, d.ReversedByJournalEntryID,
--                d.JournalEntryBatchID, d.GLPostedAt, d.GLReferenceID, d.FileID, d.ApprovalLevel,
--                d.ApprovalRequestedByUserID, d.ApprovalTaskID, d.ApprovedAt, d.ApprovedByUserID,
--                d.VoidReason, d.VoidedAt, d.VoidedByUserID
--         FROM deleted d
--         WHERE d.Status = 'Voided'
--     )
--     BEGIN
--         THROW 50051, 'A Voided journal entry cannot be changed. Voiding is final; book a new entry if the amount is still owed.', 1;
--     END;
--
--     IF NOT EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted WHERE Status = 'Voided')
--     BEGIN
--         THROW 50052, 'A Voided journal entry cannot be deleted: it is the record of what was staged and why it was voided.', 1;
--     END;
-- END;

-- NEEDS HAND AUTHORING: trigger — hand-written trigger in schema __mj_BizAppsAccounting
-- CREATE OR ALTER TRIGGER __mj_BizAppsAccounting.trg_JEL_VoidedFrozen
-- ON __mj_BizAppsAccounting.JournalEntryLine
-- AFTER INSERT, UPDATE, DELETE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
--     IF EXISTS (
--         SELECT 1
--         FROM __mj_BizAppsAccounting.JournalEntry je
--         WHERE je.Status = 'Voided'
--           AND je.ID IN (SELECT JournalEntryID FROM inserted UNION SELECT JournalEntryID FROM deleted)
--     )
--     BEGIN
--         THROW 50053, 'The lines of a Voided journal entry cannot be inserted, modified, or deleted.', 1;
--     END;
-- END;

-- NEEDS HAND AUTHORING: trigger — hand-written trigger in schema __mj_BizAppsAccounting
-- CREATE OR ALTER TRIGGER __mj_BizAppsAccounting.trg_JELD_VoidedFrozen
-- ON __mj_BizAppsAccounting.JournalEntryLineDimension
-- AFTER INSERT, UPDATE, DELETE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
--     IF EXISTS (
--         SELECT 1
--         FROM __mj_BizAppsAccounting.JournalEntryLine jel
--         JOIN __mj_BizAppsAccounting.JournalEntry je ON je.ID = jel.JournalEntryID
--         WHERE je.Status = 'Voided'
--           AND jel.ID IN (SELECT JournalEntryLineID FROM inserted UNION SELECT JournalEntryLineID FROM deleted)
--     )
--     BEGIN
--         THROW 50054, 'The line dimensions of a Voided journal entry cannot be inserted, modified, or deleted.', 1;
--     END;
-- END;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."trgUpdateJournalEntry_func"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trgUpdateJournalEntry" ON __mj_bizappsaccounting."JournalEntry";
CREATE TRIGGER "trgUpdateJournalEntry"
    BEFORE UPDATE ON __mj_bizappsaccounting."JournalEntry"
    FOR EACH ROW
    EXECUTE FUNCTION __mj_bizappsaccounting."trgUpdateJournalEntry_func"();


-- ===================== Data (INSERT/UPDATE/DELETE) =====================

-- Register JournalEntry.LinkedRecordUUID now that vwJournalEntriesGenerated above returns it on PG
-- (kept off generated forms, matching SQL Server's V202612170200).
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'd55a4f99-5336-408b-8a84-4571d7919c01' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'LinkedRecordUUID')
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
        "IncludeInGeneratedForm",
        "__mj_CreatedAt",
        "__mj_UpdatedAt"
        )
        VALUES
        (
        'd55a4f99-5336-408b-8a84-4571d7919c01',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'LinkedRecordUUID',
        'Linked Record UUID',
        'The UUID inside LinkedRecordID (a bare UUID or the ''ID|<uuid>'' composite-key form), computed and stored so lookups by (LinkedEntityID, LinkedRecordUUID) can use an index. NULL when LinkedRecordID holds no UUID. Read-only.',
        'UUID',
        16,
        0,
        0,
        TRUE,
        NULL,
        FALSE,
        FALSE,
        TRUE,
        TRUE,
        NULL,
        NULL,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        'Search',
        FALSE,
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'f5afd4cd-144a-43b4-abfa-27a27a3189ab' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'VoidReason')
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
        'f5afd4cd-144a-43b4-abfa-27a27a3189ab',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'VoidReason',
        'Void Reason',
        'Why this entry was voided instead of posted. Required when Status = Voided and empty otherwise (CK_JournalEntry_VoidAudit).',
        'nvarchar',
        2000,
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '5f28bba4-c789-4847-9511-84aa9744b16e' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'VoidedAt')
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
        '5f28bba4-c789-4847-9511-84aa9744b16e',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'VoidedAt',
        'Voided At',
        'When the entry was voided. Required when Status = Voided and empty otherwise.',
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '1ef03344-d857-4978-97df-41349355292c' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'VoidedByUserID')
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
        '1ef03344-d857-4978-97df-41349355292c',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'VoidedByUserID',
        'Voided By User ID',
        'User who voided the entry. Required when Status = Voided and empty otherwise.',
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
                                       ("ID", "EntityFieldID", "Sequence", "Value", "Code", "Source", "__mj_CreatedAt", "__mj_UpdatedAt")
                                    VALUES
                                       ('03a6b188-f4f0-4dad-9001-7b47a9c864fe', 'E5F8375D-12F9-4D6C-9502-080082D84921', 4, 'Voided', 'Voided', 'Check', NOW(), NOW());


/* Create Entity Relationship: MJ: Users -> MJ_BizApps_Accounting: Journal Entries (One To Many via VoidedByUserID) */

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityRelationship" WHERE "ID" = '23e4ef3a-63aa-4097-9772-0280fbed72d4' OR ("EntityID" = 'E1238F34-2837-EF11-86D4-6045BDEE16E6' AND "RelatedEntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "RelatedEntityJoinField" = 'VoidedByUserID')
    ) THEN
        INSERT INTO ${mjSchema}."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('23e4ef3a-63aa-4097-9772-0280fbed72d4', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', 'VoidedByUserID', 'One To Many', TRUE, TRUE, 191, NOW(), NOW());
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'cab558de-d9f5-4876-a534-b21ab09e4b25' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'VoidedByUser')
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
        'cab558de-d9f5-4876-a534-b21ab09e4b25',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'VoidedByUser',
        'Voided By User',
        NULL,
        'nvarchar',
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

INSERT INTO ${mjSchema}."EntityIndex" ("ID", "EntityID", "Name", "IndexType", "NativeType", "IsUnique", "IsPrimaryKey", "IsClustered", "FilterDefinition", "HasExpressions", "Source", "Status", "Description") SELECT '183e13fe-1637-43cb-832c-7289bccc7554', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', 'IDX_AUTO_MJ_FKEY_JournalEntry_VoidedByUserID', 'BTree', 'NONCLUSTERED', FALSE, FALSE, FALSE, NULL, FALSE, 'CodeGen', 'Active', NULL WHERE NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityIndex" existing WHERE existing."EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND existing."Name" = 'IDX_AUTO_MJ_FKEY_JournalEntry_VoidedByUserID');

INSERT INTO ${mjSchema}."EntityIndexField" ("ID", "EntityIndexID", "EntityFieldID", "Expression", "Sequence", "Role", "SortDirection") SELECT 'aeb812a5-5592-49ad-a6b6-8a62828da7ee', ei."ID", '1EF03344-D857-4978-97DF-41349355292C', NULL, 1, 'Key', 'ASC' FROM ${mjSchema}."EntityIndex" ei WHERE ei."EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND ei."Name" = 'IDX_AUTO_MJ_FKEY_JournalEntry_VoidedByUserID' AND ei."Status" = 'Active' AND NOT EXISTS (SELECT 1 FROM ${mjSchema}."EntityIndexField" existingField WHERE existingField."EntityIndexID" = ei."ID" AND existingField."Sequence" = 1);

/* Refresh custom base views for modified entities so schema changes are picked up */


-- ===================== Grants =====================

DO $$
BEGIN
    IF to_regclass('__mj_bizappsaccounting."vwJournalEntries"') IS NOT NULL THEN
        REVOKE SELECT ON __mj_bizappsaccounting."vwJournalEntries" FROM "cdp_Developer"
DO $$ BEGIN REVOKE SELECT ON __mj_bizappsaccounting."vwJournalEntries" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_bizappsaccounting."vwJournalEntries" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_bizappsaccounting."vwJournalEntries" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
    END IF;
END $$;

DO $$
BEGIN
    IF to_regclass('__mj_bizappsaccounting."vwJournalEntries"') IS NOT NULL THEN
        REVOKE SELECT ON __mj_bizappsaccounting."vwJournalEntries" FROM "cdp_Developer"
DO $$ BEGIN REVOKE SELECT ON __mj_bizappsaccounting."vwJournalEntries" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_bizappsaccounting."vwJournalEntries" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_bizappsaccounting."vwJournalEntries" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
    END IF;
END $$;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateJournalEntry" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateJournalEntry" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateJournalEntry" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Accounting: Journal Entries */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateJournalEntry" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateJournalEntry" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateJournalEntry" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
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

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateJournalEntry" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateJournalEntry" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateJournalEntry" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateJournalEntry" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateJournalEntry" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateJournalEntry" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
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

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteJournalEntry" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteJournalEntry" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteJournalEntry" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete Permissions for MJ_BizApps_Accounting: Journal Entries */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteJournalEntry" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteJournalEntry" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteJournalEntry" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* SQL text to insert 1 new entity field(s) */


-- ===================== Comments =====================

COMMENT ON COLUMN __mj_BizAppsAccounting."JournalEntry"."Status" IS 'Lifecycle state: Pending | Batched | GLPosted | Voided (BA-D6). Locked after Batched; only GLPosted transition and GL-roundtrip fields may change. Voided is terminal and reached only from Pending in no batch: the entry never reaches a batch, the ERP or a balance, and it and its lines are frozen.';

COMMENT ON COLUMN __mj_BizAppsAccounting."JournalEntry"."VoidReason" IS 'Why this entry was voided instead of posted. Required when Status = Voided and empty otherwise (CK_JournalEntry_VoidAudit).';

COMMENT ON COLUMN __mj_BizAppsAccounting."JournalEntry"."VoidedAt" IS 'When the entry was voided. Required when Status = Voided and empty otherwise.';

COMMENT ON COLUMN __mj_BizAppsAccounting."JournalEntry"."VoidedByUserID" IS 'User who voided the entry. Required when Status = Voided and empty otherwise.';


-- ===================== Other =====================

-- =============================================================================
-- CODEGEN OUTPUT — GENERATED CODE BELOW THIS LINE. DO NOT EDIT BY HAND.
-- =============================================================================

/* SQL text to insert 3 new entity field(s) */

-- WARNING: sp_refreshview '__mj_bizappsaccounting.vwJournalEntriesGenerated' has no PostgreSQL equivalent; rebuild the view with CREATE OR REPLACE VIEW so it carries the new columns

/* Base View Permissions SQL for MJ_BizApps_Accounting: Journal Entries */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: Permissions for vwJournalEntries
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

/* spUpdate Permissions for MJ_BizApps_Accounting: Journal Entries */

-- WARNING: sp_refreshview '__mj_bizappsaccounting.vwJournalEntriesGenerated' has no PostgreSQL equivalent; rebuild the view with CREATE OR REPLACE VIEW so it carries the new columns

-- Assign the void fields to the "Void Information" form section (matches metadata/entity-fields/.form-categories.json)
UPDATE ${mjSchema}."EntityField"
SET "Category" = 'Void Information',
    "GeneratedFormSection" = 'Category'
WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'
  AND "Name" IN ('VoidReason', 'VoidedAt', 'VoidedByUserID', 'VoidedByUser');
