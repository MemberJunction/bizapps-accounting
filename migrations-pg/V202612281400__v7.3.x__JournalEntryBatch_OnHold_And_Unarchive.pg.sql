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
CREATE SCHEMA IF NOT EXISTS __mj_BizAppsAccounting;
SET search_path TO __mj_BizAppsAccounting, public;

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
-- Migration: V202612281400__v7.3.x__JournalEntryBatch_OnHold_And_Unarchive.sql
-- Description: golive #567 — On Hold status for journal entry batches (with
--              hold audit triple HoldReason / HeldAt / HeldByUserID, posting
--              date edit on approve from On Hold, Approved -> On Hold) and
--              Unarchive (Archived -> Pending).
-- DETERMINISTIC, NOT IDEMPOTENT: runs once, after V202612211430.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Widen the status enum to include 'On Hold'
-- -----------------------------------------------------------------------------
ALTER TABLE __mj_BizAppsAccounting."JournalEntryBatch"
    DROP CONSTRAINT "CK_JournalEntryBatch_Status";

-- -----------------------------------------------------------------------------
-- 2. Hold audit triple — reason, who, when
-- -----------------------------------------------------------------------------
ALTER TABLE __mj_BizAppsAccounting."JournalEntryBatch"
 ADD COLUMN IF NOT EXISTS "HoldReason"    VARCHAR(1000)   NULL,
 ADD COLUMN IF NOT EXISTS "HeldAt"        TIMESTAMPTZ   NULL,
 ADD COLUMN IF NOT EXISTS "HeldByUserID"  UUID NULL;


-- ===================== Views =====================

DO $do$
DECLARE
  v_target_schema CONSTANT TEXT := '__mj_BizAppsAccounting';
  v_target_name CONSTANT TEXT := 'vwJournalEntryBatches';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW __mj_BizAppsAccounting."vwJournalEntryBatches"
AS SELECT
    j.*,
    "MJCompany_CompanyID"."Name" AS "Company",
    "mjBizAppsAccountingJournalEntry_SummaryJournalEntryID"."EntryNumber" AS "SummaryJournalEntry",
    "MJUser_BatchedByUserID"."Name" AS "BatchedByUser",
    "MJUser_ApprovedByUserID"."Name" AS "ApprovedByUser",
    "mjBizAppsTasksTask_ApprovalTaskID"."Name" AS "ApprovalTask",
    "MJUser_ArchivedByUserID"."Name" AS "ArchivedByUser",
    "MJUser_CancelledByUserID"."Name" AS "CancelledByUser",
    "MJUser_ERPNotPostedConfirmedByUserID"."Name" AS "ERPNotPostedConfirmedByUser",
    "MJUser_SentByUserID"."Name" AS "SentByUser",
    "MJUser_HeldByUserID"."Name" AS "HeldByUser"
FROM
    __mj_BizAppsAccounting."JournalEntryBatch" AS j
INNER JOIN
    ${mjSchema}."Company" AS "MJCompany_CompanyID"
  ON j."CompanyID" = "MJCompany_CompanyID"."ID"
LEFT OUTER JOIN
    __mj_BizAppsAccounting."JournalEntry" AS "mjBizAppsAccountingJournalEntry_SummaryJournalEntryID"
  ON j."SummaryJournalEntryID" = "mjBizAppsAccountingJournalEntry_SummaryJournalEntryID"."ID"
INNER JOIN
    ${mjSchema}."User" AS "MJUser_BatchedByUserID"
  ON j."BatchedByUserID" = "MJUser_BatchedByUserID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_ApprovedByUserID"
  ON j."ApprovedByUserID" = "MJUser_ApprovedByUserID"."ID"
LEFT OUTER JOIN
    ${mjSchema}_BizAppsTasks."Task" AS "mjBizAppsTasksTask_ApprovalTaskID"
  ON j."ApprovalTaskID" = "mjBizAppsTasksTask_ApprovalTaskID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_ArchivedByUserID"
  ON j."ArchivedByUserID" = "MJUser_ArchivedByUserID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_CancelledByUserID"
  ON j."CancelledByUserID" = "MJUser_CancelledByUserID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_ERPNotPostedConfirmedByUserID"
  ON j."ERPNotPostedConfirmedByUserID" = "MJUser_ERPNotPostedConfirmedByUserID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_SentByUserID"
  ON j."SentByUserID" = "MJUser_SentByUserID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_HeldByUserID"
  ON j."HeldByUserID" = "MJUser_HeldByUserID"."ID"$vsql$;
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
           WHERE proname = 'spCreateJournalEntryBatch'
             AND pronamespace = '__mj_BizAppsAccounting'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsAccounting."spCreateJournalEntryBatch"(
    IN p_ID UUID DEFAULT NULL,
    IN p_JournalEntryBatchNumber VARCHAR(40) DEFAULT NULL,
    IN p_CompanyID UUID DEFAULT NULL,
    IN p_PostingDate DATE DEFAULT NULL,
    IN p_SummaryJournalEntryID_Clear BOOLEAN DEFAULT FALSE,
    IN p_SummaryJournalEntryID UUID DEFAULT NULL,
    IN p_TargetSystem VARCHAR(50) DEFAULT NULL,
    IN p_BatchedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_BatchedByUserID UUID DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_TotalEntries INTEGER DEFAULT NULL,
    IN p_TotalDebits NUMERIC(18,2) DEFAULT NULL,
    IN p_TotalCredits NUMERIC(18,2) DEFAULT NULL,
    IN p_ExternalJournalEntryBatchRef_Clear BOOLEAN DEFAULT FALSE,
    IN p_ExternalJournalEntryBatchRef VARCHAR(100) DEFAULT NULL,
    IN p_ApprovedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ApprovedByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovedByUserID UUID DEFAULT NULL,
    IN p_SentAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_SentAt TIMESTAMPTZ DEFAULT NULL,
    IN p_PostedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_PostedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ErrorMessage_Clear BOOLEAN DEFAULT FALSE,
    IN p_ErrorMessage TEXT DEFAULT NULL,
    IN p_ApprovalTaskID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovalTaskID UUID DEFAULT NULL,
    IN p_ApprovalTaskRaisedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovalTaskRaisedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ArchiveReason_Clear BOOLEAN DEFAULT FALSE,
    IN p_ArchiveReason VARCHAR(500) DEFAULT NULL,
    IN p_ArchivedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_ArchivedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ArchivedByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ArchivedByUserID UUID DEFAULT NULL,
    IN p_CancelReason_Clear BOOLEAN DEFAULT FALSE,
    IN p_CancelReason VARCHAR(1000) DEFAULT NULL,
    IN p_CancelledAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_CancelledAt TIMESTAMPTZ DEFAULT NULL,
    IN p_CancelledByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_CancelledByUserID UUID DEFAULT NULL,
    IN p_ERPNotPostedConfirmedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_ERPNotPostedConfirmedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ERPNotPostedConfirmedByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ERPNotPostedConfirmedByUserID UUID DEFAULT NULL,
    IN p_ERPNotPostedBasis_Clear BOOLEAN DEFAULT FALSE,
    IN p_ERPNotPostedBasis VARCHAR(20) DEFAULT NULL,
    IN p_ApprovedContentHash_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovedContentHash VARCHAR(64) DEFAULT NULL,
    IN p_SentByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_SentByUserID UUID DEFAULT NULL,
    IN p_SendAttemptCount INTEGER DEFAULT NULL,
    IN p_SealMismatchDetectedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_SealMismatchDetectedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_HoldReason_Clear BOOLEAN DEFAULT FALSE,
    IN p_HoldReason VARCHAR(1000) DEFAULT NULL,
    IN p_HeldAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_HeldAt TIMESTAMPTZ DEFAULT NULL,
    IN p_HeldByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_HeldByUserID UUID DEFAULT NULL
)
RETURNS SETOF __mj_BizAppsAccounting."vwJournalEntryBatches" AS
$$
BEGIN
IF p_ID IS NOT NULL THEN
        INSERT INTO __mj_BizAppsAccounting."JournalEntryBatch"
        (
            "ID","JournalEntryBatchNumber","CompanyID","PostingDate","SummaryJournalEntryID","TargetSystem",
            "BatchedAt","BatchedByUserID","Status","TotalEntries","TotalDebits","TotalCredits",
            "ExternalJournalEntryBatchRef","ApprovedAt","ApprovedByUserID","SentAt","PostedAt","ErrorMessage",
            "ApprovalTaskID","ApprovalTaskRaisedAt","ArchiveReason","ArchivedAt","ArchivedByUserID",
            "CancelReason","CancelledAt","CancelledByUserID","ERPNotPostedConfirmedAt","ERPNotPostedConfirmedByUserID",
            "ERPNotPostedBasis","ApprovedContentHash","SentByUserID","SendAttemptCount","SealMismatchDetectedAt",
            "HoldReason","HeldAt","HeldByUserID"
        )
        VALUES
        (
            p_ID,p_JournalEntryBatchNumber,p_CompanyID,p_PostingDate,CASE WHEN p_SummaryJournalEntryID_Clear = TRUE THEN NULL ELSE p_SummaryJournalEntryID END,p_TargetSystem,
            COALESCE(p_BatchedAt, NOW()),p_BatchedByUserID,COALESCE(p_Status, 'Pending'),COALESCE(p_TotalEntries, 0),COALESCE(p_TotalDebits, 0),COALESCE(p_TotalCredits, 0),
            CASE WHEN p_ExternalJournalEntryBatchRef_Clear = TRUE THEN NULL ELSE p_ExternalJournalEntryBatchRef END,
            CASE WHEN p_ApprovedAt_Clear = TRUE THEN NULL ELSE p_ApprovedAt END,
            CASE WHEN p_ApprovedByUserID_Clear = TRUE THEN NULL ELSE p_ApprovedByUserID END,
            CASE WHEN p_SentAt_Clear = TRUE THEN NULL ELSE p_SentAt END,
            CASE WHEN p_PostedAt_Clear = TRUE THEN NULL ELSE p_PostedAt END,
            CASE WHEN p_ErrorMessage_Clear = TRUE THEN NULL ELSE p_ErrorMessage END,
            CASE WHEN p_ApprovalTaskID_Clear = TRUE THEN NULL ELSE p_ApprovalTaskID END,
            CASE WHEN p_ApprovalTaskRaisedAt_Clear = TRUE THEN NULL ELSE p_ApprovalTaskRaisedAt END,
            CASE WHEN p_ArchiveReason_Clear = TRUE THEN NULL ELSE p_ArchiveReason END,
            CASE WHEN p_ArchivedAt_Clear = TRUE THEN NULL ELSE p_ArchivedAt END,
            CASE WHEN p_ArchivedByUserID_Clear = TRUE THEN NULL ELSE p_ArchivedByUserID END,
            CASE WHEN p_CancelReason_Clear = TRUE THEN NULL ELSE p_CancelReason END,
            CASE WHEN p_CancelledAt_Clear = TRUE THEN NULL ELSE p_CancelledAt END,
            CASE WHEN p_CancelledByUserID_Clear = TRUE THEN NULL ELSE p_CancelledByUserID END,
            CASE WHEN p_ERPNotPostedConfirmedAt_Clear = TRUE THEN NULL ELSE p_ERPNotPostedConfirmedAt END,
            CASE WHEN p_ERPNotPostedConfirmedByUserID_Clear = TRUE THEN NULL ELSE p_ERPNotPostedConfirmedByUserID END,
            CASE WHEN p_ERPNotPostedBasis_Clear = TRUE THEN NULL ELSE p_ERPNotPostedBasis END,
            CASE WHEN p_ApprovedContentHash_Clear = TRUE THEN NULL ELSE p_ApprovedContentHash END,
            CASE WHEN p_SentByUserID_Clear = TRUE THEN NULL ELSE p_SentByUserID END,
            COALESCE(p_SendAttemptCount, 0),
            CASE WHEN p_SealMismatchDetectedAt_Clear = TRUE THEN NULL ELSE p_SealMismatchDetectedAt END,
            CASE WHEN p_HoldReason_Clear = TRUE THEN NULL ELSE p_HoldReason END,
            CASE WHEN p_HeldAt_Clear = TRUE THEN NULL ELSE p_HeldAt END,
            CASE WHEN p_HeldByUserID_Clear = TRUE THEN NULL ELSE p_HeldByUserID END
        );
    ELSE
        INSERT INTO __mj_BizAppsAccounting."JournalEntryBatch"
        (
            "JournalEntryBatchNumber","CompanyID","PostingDate","SummaryJournalEntryID","TargetSystem",
            "BatchedAt","BatchedByUserID","Status","TotalEntries","TotalDebits","TotalCredits",
            "ExternalJournalEntryBatchRef","ApprovedAt","ApprovedByUserID","SentAt","PostedAt","ErrorMessage",
            "ApprovalTaskID","ApprovalTaskRaisedAt","ArchiveReason","ArchivedAt","ArchivedByUserID",
            "CancelReason","CancelledAt","CancelledByUserID","ERPNotPostedConfirmedAt","ERPNotPostedConfirmedByUserID",
            "ERPNotPostedBasis","ApprovedContentHash","SentByUserID","SendAttemptCount","SealMismatchDetectedAt",
            "HoldReason","HeldAt","HeldByUserID"
        )
        VALUES
        (
            p_JournalEntryBatchNumber,p_CompanyID,p_PostingDate,CASE WHEN p_SummaryJournalEntryID_Clear = TRUE THEN NULL ELSE p_SummaryJournalEntryID END,p_TargetSystem,
            COALESCE(p_BatchedAt, NOW()),p_BatchedByUserID,COALESCE(p_Status, 'Pending'),COALESCE(p_TotalEntries, 0),COALESCE(p_TotalDebits, 0),COALESCE(p_TotalCredits, 0),
            CASE WHEN p_ExternalJournalEntryBatchRef_Clear = TRUE THEN NULL ELSE p_ExternalJournalEntryBatchRef END,
            CASE WHEN p_ApprovedAt_Clear = TRUE THEN NULL ELSE p_ApprovedAt END,
            CASE WHEN p_ApprovedByUserID_Clear = TRUE THEN NULL ELSE p_ApprovedByUserID END,
            CASE WHEN p_SentAt_Clear = TRUE THEN NULL ELSE p_SentAt END,
            CASE WHEN p_PostedAt_Clear = TRUE THEN NULL ELSE p_PostedAt END,
            CASE WHEN p_ErrorMessage_Clear = TRUE THEN NULL ELSE p_ErrorMessage END,
            CASE WHEN p_ApprovalTaskID_Clear = TRUE THEN NULL ELSE p_ApprovalTaskID END,
            CASE WHEN p_ApprovalTaskRaisedAt_Clear = TRUE THEN NULL ELSE p_ApprovalTaskRaisedAt END,
            CASE WHEN p_ArchiveReason_Clear = TRUE THEN NULL ELSE p_ArchiveReason END,
            CASE WHEN p_ArchivedAt_Clear = TRUE THEN NULL ELSE p_ArchivedAt END,
            CASE WHEN p_ArchivedByUserID_Clear = TRUE THEN NULL ELSE p_ArchivedByUserID END,
            CASE WHEN p_CancelReason_Clear = TRUE THEN NULL ELSE p_CancelReason END,
            CASE WHEN p_CancelledAt_Clear = TRUE THEN NULL ELSE p_CancelledAt END,
            CASE WHEN p_CancelledByUserID_Clear = TRUE THEN NULL ELSE p_CancelledByUserID END,
            CASE WHEN p_ERPNotPostedConfirmedAt_Clear = TRUE THEN NULL ELSE p_ERPNotPostedConfirmedAt END,
            CASE WHEN p_ERPNotPostedConfirmedByUserID_Clear = TRUE THEN NULL ELSE p_ERPNotPostedConfirmedByUserID END,
            CASE WHEN p_ERPNotPostedBasis_Clear = TRUE THEN NULL ELSE p_ERPNotPostedBasis END,
            CASE WHEN p_ApprovedContentHash_Clear = TRUE THEN NULL ELSE p_ApprovedContentHash END,
            CASE WHEN p_SentByUserID_Clear = TRUE THEN NULL ELSE p_SentByUserID END,
            COALESCE(p_SendAttemptCount, 0),
            CASE WHEN p_SealMismatchDetectedAt_Clear = TRUE THEN NULL ELSE p_SealMismatchDetectedAt END,
            CASE WHEN p_HoldReason_Clear = TRUE THEN NULL ELSE p_HoldReason END,
            CASE WHEN p_HeldAt_Clear = TRUE THEN NULL ELSE p_HeldAt END,
            CASE WHEN p_HeldByUserID_Clear = TRUE THEN NULL ELSE p_HeldByUserID END
        );
    END IF;
    RETURN QUERY SELECT * FROM __mj_BizAppsAccounting."vwJournalEntryBatches" WHERE "ID" = p_ID;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spUpdateJournalEntryBatch'
             AND pronamespace = '__mj_BizAppsAccounting'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION __mj_BizAppsAccounting."spUpdateJournalEntryBatch"(
    IN p_ID UUID,
    IN p_JournalEntryBatchNumber VARCHAR(40) DEFAULT NULL,
    IN p_CompanyID UUID DEFAULT NULL,
    IN p_PostingDate DATE DEFAULT NULL,
    IN p_SummaryJournalEntryID_Clear BOOLEAN DEFAULT FALSE,
    IN p_SummaryJournalEntryID UUID DEFAULT NULL,
    IN p_TargetSystem VARCHAR(50) DEFAULT NULL,
    IN p_BatchedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_BatchedByUserID UUID DEFAULT NULL,
    IN p_Status VARCHAR(20) DEFAULT NULL,
    IN p_TotalEntries INTEGER DEFAULT NULL,
    IN p_TotalDebits NUMERIC(18,2) DEFAULT NULL,
    IN p_TotalCredits NUMERIC(18,2) DEFAULT NULL,
    IN p_ExternalJournalEntryBatchRef_Clear BOOLEAN DEFAULT FALSE,
    IN p_ExternalJournalEntryBatchRef VARCHAR(100) DEFAULT NULL,
    IN p_ApprovedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ApprovedByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovedByUserID UUID DEFAULT NULL,
    IN p_SentAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_SentAt TIMESTAMPTZ DEFAULT NULL,
    IN p_PostedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_PostedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ErrorMessage_Clear BOOLEAN DEFAULT FALSE,
    IN p_ErrorMessage TEXT DEFAULT NULL,
    IN p_ApprovalTaskID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovalTaskID UUID DEFAULT NULL,
    IN p_ApprovalTaskRaisedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovalTaskRaisedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ArchiveReason_Clear BOOLEAN DEFAULT FALSE,
    IN p_ArchiveReason VARCHAR(500) DEFAULT NULL,
    IN p_ArchivedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_ArchivedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ArchivedByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ArchivedByUserID UUID DEFAULT NULL,
    IN p_CancelReason_Clear BOOLEAN DEFAULT FALSE,
    IN p_CancelReason VARCHAR(1000) DEFAULT NULL,
    IN p_CancelledAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_CancelledAt TIMESTAMPTZ DEFAULT NULL,
    IN p_CancelledByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_CancelledByUserID UUID DEFAULT NULL,
    IN p_ERPNotPostedConfirmedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_ERPNotPostedConfirmedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_ERPNotPostedConfirmedByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_ERPNotPostedConfirmedByUserID UUID DEFAULT NULL,
    IN p_ERPNotPostedBasis_Clear BOOLEAN DEFAULT FALSE,
    IN p_ERPNotPostedBasis VARCHAR(20) DEFAULT NULL,
    IN p_ApprovedContentHash_Clear BOOLEAN DEFAULT FALSE,
    IN p_ApprovedContentHash VARCHAR(64) DEFAULT NULL,
    IN p_SentByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_SentByUserID UUID DEFAULT NULL,
    IN p_SendAttemptCount INTEGER DEFAULT NULL,
    IN p_SealMismatchDetectedAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_SealMismatchDetectedAt TIMESTAMPTZ DEFAULT NULL,
    IN p_HoldReason_Clear BOOLEAN DEFAULT FALSE,
    IN p_HoldReason VARCHAR(1000) DEFAULT NULL,
    IN p_HeldAt_Clear BOOLEAN DEFAULT FALSE,
    IN p_HeldAt TIMESTAMPTZ DEFAULT NULL,
    IN p_HeldByUserID_Clear BOOLEAN DEFAULT FALSE,
    IN p_HeldByUserID UUID DEFAULT NULL
)
RETURNS SETOF __mj_BizAppsAccounting."vwJournalEntryBatches" AS
$$
BEGIN
UPDATE
        __mj_BizAppsAccounting."JournalEntryBatch"
    SET
        "JournalEntryBatchNumber" = COALESCE(p_JournalEntryBatchNumber, "JournalEntryBatchNumber"),
        "CompanyID" = COALESCE(p_CompanyID, "CompanyID"),
        "PostingDate" = COALESCE(p_PostingDate, "PostingDate"),
        "SummaryJournalEntryID" = CASE WHEN p_SummaryJournalEntryID_Clear = TRUE THEN NULL ELSE COALESCE(p_SummaryJournalEntryID, "SummaryJournalEntryID") END,
        "TargetSystem" = COALESCE(p_TargetSystem, "TargetSystem"),
        "BatchedAt" = COALESCE(p_BatchedAt, "BatchedAt"),
        "BatchedByUserID" = COALESCE(p_BatchedByUserID, "BatchedByUserID"),
        "Status" = COALESCE(p_Status, "Status"),
        "TotalEntries" = COALESCE(p_TotalEntries, "TotalEntries"),
        "TotalDebits" = COALESCE(p_TotalDebits, "TotalDebits"),
        "TotalCredits" = COALESCE(p_TotalCredits, "TotalCredits"),
        "ExternalJournalEntryBatchRef" = CASE WHEN p_ExternalJournalEntryBatchRef_Clear = TRUE THEN NULL ELSE COALESCE(p_ExternalJournalEntryBatchRef, "ExternalJournalEntryBatchRef") END,
        "ApprovedAt" = CASE WHEN p_ApprovedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovedAt, "ApprovedAt") END,
        "ApprovedByUserID" = CASE WHEN p_ApprovedByUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovedByUserID, "ApprovedByUserID") END,
        "SentAt" = CASE WHEN p_SentAt_Clear = TRUE THEN NULL ELSE COALESCE(p_SentAt, "SentAt") END,
        "PostedAt" = CASE WHEN p_PostedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_PostedAt, "PostedAt") END,
        "ErrorMessage" = CASE WHEN p_ErrorMessage_Clear = TRUE THEN NULL ELSE COALESCE(p_ErrorMessage, "ErrorMessage") END,
        "ApprovalTaskID" = CASE WHEN p_ApprovalTaskID_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovalTaskID, "ApprovalTaskID") END,
        "ApprovalTaskRaisedAt" = CASE WHEN p_ApprovalTaskRaisedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovalTaskRaisedAt, "ApprovalTaskRaisedAt") END,
        "ArchiveReason" = CASE WHEN p_ArchiveReason_Clear = TRUE THEN NULL ELSE COALESCE(p_ArchiveReason, "ArchiveReason") END,
        "ArchivedAt" = CASE WHEN p_ArchivedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_ArchivedAt, "ArchivedAt") END,
        "ArchivedByUserID" = CASE WHEN p_ArchivedByUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_ArchivedByUserID, "ArchivedByUserID") END,
        "CancelReason" = CASE WHEN p_CancelReason_Clear = TRUE THEN NULL ELSE COALESCE(p_CancelReason, "CancelReason") END,
        "CancelledAt" = CASE WHEN p_CancelledAt_Clear = TRUE THEN NULL ELSE COALESCE(p_CancelledAt, "CancelledAt") END,
        "CancelledByUserID" = CASE WHEN p_CancelledByUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_CancelledByUserID, "CancelledByUserID") END,
        "ERPNotPostedConfirmedAt" = CASE WHEN p_ERPNotPostedConfirmedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_ERPNotPostedConfirmedAt, "ERPNotPostedConfirmedAt") END,
        "ERPNotPostedConfirmedByUserID" = CASE WHEN p_ERPNotPostedConfirmedByUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_ERPNotPostedConfirmedByUserID, "ERPNotPostedConfirmedByUserID") END,
        "ERPNotPostedBasis" = CASE WHEN p_ERPNotPostedBasis_Clear = TRUE THEN NULL ELSE COALESCE(p_ERPNotPostedBasis, "ERPNotPostedBasis") END,
        "ApprovedContentHash" = CASE WHEN p_ApprovedContentHash_Clear = TRUE THEN NULL ELSE COALESCE(p_ApprovedContentHash, "ApprovedContentHash") END,
        "SentByUserID" = CASE WHEN p_SentByUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_SentByUserID, "SentByUserID") END,
        "SendAttemptCount" = COALESCE(p_SendAttemptCount, "SendAttemptCount"),
        "SealMismatchDetectedAt" = CASE WHEN p_SealMismatchDetectedAt_Clear = TRUE THEN NULL ELSE COALESCE(p_SealMismatchDetectedAt, "SealMismatchDetectedAt") END,
        "HoldReason" = CASE WHEN p_HoldReason_Clear = TRUE THEN NULL ELSE COALESCE(p_HoldReason, "HoldReason") END,
        "HeldAt" = CASE WHEN p_HeldAt_Clear = TRUE THEN NULL ELSE COALESCE(p_HeldAt, "HeldAt") END,
        "HeldByUserID" = CASE WHEN p_HeldByUserID_Clear = TRUE THEN NULL ELSE COALESCE(p_HeldByUserID, "HeldByUserID") END,
        "__mj_UpdatedAt" = NOW()
    WHERE
        "ID" = p_ID;

    IF NOT FOUND THEN
        RETURN;
    ELSE
        RETURN QUERY SELECT * FROM __mj_BizAppsAccounting."vwJournalEntryBatches" WHERE "ID" = p_ID;
    END IF;
END;
$$ LANGUAGE plpgsql;


-- ===================== Triggers =====================

-- NEEDS HAND AUTHORING: trigger — hand-written trigger in schema __mj_BizAppsAccounting
-- -- -----------------------------------------------------------------------------
-- -- 3. Update trg_JournalEntryBatch_Immutability for On Hold and Unarchive
-- -- -----------------------------------------------------------------------------
-- CREATE OR ALTER TRIGGER [__mj_BizAppsAccounting].[trg_JournalEntryBatch_Immutability]
-- ON [__mj_BizAppsAccounting].[JournalEntryBatch]
-- AFTER INSERT, UPDATE, DELETE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
-- 
--     -- DELETE: a held, approved, sent, posted, failed, or archived batch is never deleted,
--     -- and neither is the record that an approved batch was cancelled.
--     IF NOT EXISTS (SELECT 1 FROM inserted) AND EXISTS (
--         SELECT 1 FROM deleted
--         WHERE Status IN ('On Hold','Approved','Sent','Posted','Failed','Archived')
--            OR (Status = 'Cancelled' AND ApprovedAt IS NOT NULL)
--     )
--     BEGIN
--         THROW 50008, 'JournalEntryBatch cannot be deleted once Status is On Hold, Approved, Sent, Posted, Failed, or Archived, or once it was cancelled after approval. Cancel it instead.', 1;
--     END;
-- 
--     -- STATUS: Posted and Cancelled are terminal. Pending is reachable only from On Hold (release)
--     -- or Archived (unarchive). On Hold is reachable from Pending or Approved. Approved is reachable
--     -- from Pending or On Hold. Archived and Cancelled are reachable from Pending, On Hold, Approved
--     -- or Failed (Cancelled only with SummaryJournalEntryID cleared). Posted and Failed are reachable
--     -- only from Sent.
--     IF EXISTS (
--         SELECT 1
--         FROM deleted d
--         JOIN inserted i ON i.ID = d.ID
--         WHERE i.Status <> d.Status
--           AND (
--             d.Status IN ('Posted','Cancelled')
--             OR (i.Status = 'Pending' AND d.Status NOT IN ('On Hold','Archived'))
--             OR (i.Status = 'On Hold' AND d.Status NOT IN ('Pending','Approved'))
--             OR (i.Status = 'Approved' AND d.Status NOT IN ('Pending','On Hold'))
--             OR (i.Status = 'Archived' AND d.Status NOT IN ('Pending','On Hold','Approved','Failed'))
--             OR (i.Status = 'Cancelled' AND d.Status NOT IN ('Pending','On Hold','Approved','Failed'))
--             OR (i.Status = 'Cancelled' AND i.SummaryJournalEntryID IS NOT NULL)
--             OR (i.Status IN ('Posted','Failed') AND d.Status <> 'Sent')
--           )
--     )
--     BEGIN
--         THROW 50031, 'JournalEntryBatch status change refused. Posted and Cancelled are terminal; Pending is reachable only from On Hold or Archived; On Hold is reachable only from Pending or Approved; Approved is reachable only from Pending or On Hold; Posted and Failed are reachable only from Sent; Archived and Cancelled are reachable only from Pending, On Hold, Approved or Failed (and Cancelled only with SummaryJournalEntryID cleared).', 1;
--     END;
-- 
--     -- AUDIT: Cancel audit and ERP check change only when cancelling; Archive audit changes only
--     -- when archiving or unarchiving (Archived -> Pending); Hold audit changes only when entering
--     -- or leaving On Hold; SentAt is never cleared once set.
--     IF EXISTS (
--         SELECT 1
--         FROM deleted d
--         JOIN inserted i ON i.ID = d.ID
--         WHERE (d.SentAt IS NOT NULL AND i.SentAt IS NULL)
--            OR (
--                NOT (i.Status = 'Cancelled' AND d.Status <> 'Cancelled')
--                AND (
--                    COALESCE(i.CancelReason,                  N'')                                    <> COALESCE(d.CancelReason,                  N'')                                    OR
--                    (CASE WHEN i.CancelledAt IS NULL AND d.CancelledAt IS NULL THEN 0 WHEN i.CancelledAt IS NULL OR d.CancelledAt IS NULL THEN 1 WHEN ABS(DATEDIFF_BIG(MICROSECOND, i.CancelledAt, d.CancelledAt)) >= 1000 THEN 1 ELSE 0 END) = 1 OR
--                    COALESCE(i.CancelledByUserID,             '00000000-0000-0000-0000-000000000000') <> COALESCE(d.CancelledByUserID,             '00000000-0000-0000-0000-000000000000') OR
--                    (CASE WHEN i.ERPNotPostedConfirmedAt IS NULL AND d.ERPNotPostedConfirmedAt IS NULL THEN 0 WHEN i.ERPNotPostedConfirmedAt IS NULL OR d.ERPNotPostedConfirmedAt IS NULL THEN 1 WHEN ABS(DATEDIFF_BIG(MICROSECOND, i.ERPNotPostedConfirmedAt, d.ERPNotPostedConfirmedAt)) >= 1000 THEN 1 ELSE 0 END) = 1 OR
--                    COALESCE(i.ERPNotPostedConfirmedByUserID, '00000000-0000-0000-0000-000000000000') <> COALESCE(d.ERPNotPostedConfirmedByUserID, '00000000-0000-0000-0000-000000000000') OR
--                    COALESCE(i.ERPNotPostedBasis,             N'')                                    <> COALESCE(d.ERPNotPostedBasis,             N'')
--                )
--            )
--            OR (
--                NOT (i.Status = 'Archived' AND d.Status <> 'Archived')
--                AND NOT (d.Status = 'Archived' AND i.Status = 'Pending')
--                AND (
--                    COALESCE(i.ArchiveReason,                 N'')                                    <> COALESCE(d.ArchiveReason,                 N'')                                    OR
--                    (CASE WHEN i.ArchivedAt IS NULL AND d.ArchivedAt IS NULL THEN 0 WHEN i.ArchivedAt IS NULL OR d.ArchivedAt IS NULL THEN 1 WHEN ABS(DATEDIFF_BIG(MICROSECOND, i.ArchivedAt, d.ArchivedAt)) >= 1000 THEN 1 ELSE 0 END) = 1 OR
--                    COALESCE(i.ArchivedByUserID,              '00000000-0000-0000-0000-000000000000') <> COALESCE(d.ArchivedByUserID,              '00000000-0000-0000-0000-000000000000')
--                )
--            )
--            OR (
--                NOT (i.Status = 'On Hold' AND d.Status <> 'On Hold')
--                AND NOT (d.Status = 'On Hold' AND i.Status <> 'On Hold')
--                AND (
--                    COALESCE(i.HoldReason,                    N'')                                    <> COALESCE(d.HoldReason,                    N'')                                    OR
--                    (CASE WHEN i.HeldAt IS NULL AND d.HeldAt IS NULL THEN 0 WHEN i.HeldAt IS NULL OR d.HeldAt IS NULL THEN 1 WHEN ABS(DATEDIFF_BIG(MICROSECOND, i.HeldAt, d.HeldAt)) >= 1000 THEN 1 ELSE 0 END) = 1 OR
--                    COALESCE(i.HeldByUserID,                  '00000000-0000-0000-0000-000000000000') <> COALESCE(d.HeldByUserID,                  '00000000-0000-0000-0000-000000000000')
--                )
--            )
--     )
--     BEGIN
--         THROW 50032, 'JournalEntryBatch audit refused. Cancel audit is written only when cancelling, Archive audit only when archiving or unarchiving, Hold audit only when placing or releasing a hold, and SentAt is never cleared once set.', 1;
--     END;
-- 
--     -- CONTENT: frozen from approval on (and on Archived / Cancelled). Putting an Approved batch
--     -- On Hold clears its approval stamp so it must be re-approved before dispatch. Unarchiving an
--     -- Archived batch back to Pending clears its archive audit and approval stamp (if any).
--     IF EXISTS (
--         SELECT 1
--         FROM deleted d
--         JOIN inserted i ON i.ID = d.ID
--         WHERE d.Status IN ('Approved','Sent','Posted','Failed','Archived','Cancelled')
--           AND (
--             i.JournalEntryBatchNumber          <> d.JournalEntryBatchNumber          OR
--             i.CompanyID            <> d.CompanyID            OR
--             i.PostingDate          <> d.PostingDate          OR
--             (
--                 COALESCE(i.SummaryJournalEntryID, '00000000-0000-0000-0000-000000000000') <> COALESCE(d.SummaryJournalEntryID, '00000000-0000-0000-0000-000000000000')
--                 AND NOT (
--                     d.Status IN ('Approved','Failed')
--                     AND i.Status = 'Cancelled'
--                     AND i.SummaryJournalEntryID IS NULL
--                 )
--             ) OR
--             COALESCE(i.ApprovalTaskID,        '00000000-0000-0000-0000-000000000000') <> COALESCE(d.ApprovalTaskID,        '00000000-0000-0000-0000-000000000000') OR
--             (
--                 (
--                     (CASE WHEN i.ApprovedAt IS NULL AND d.ApprovedAt IS NULL THEN 0 WHEN i.ApprovedAt IS NULL OR d.ApprovedAt IS NULL THEN 1 WHEN ABS(DATEDIFF_BIG(MICROSECOND, i.ApprovedAt, d.ApprovedAt)) >= 1000 THEN 1 ELSE 0 END) = 1 OR
--                     COALESCE(i.ApprovedByUserID,      '00000000-0000-0000-0000-000000000000') <> COALESCE(d.ApprovedByUserID,      '00000000-0000-0000-0000-000000000000') OR
--                     COALESCE(i.ApprovedContentHash,   N'')                                    <> COALESCE(d.ApprovedContentHash,   N'')
--                 )
--                 AND NOT (
--                     (d.Status = 'Approved' AND i.Status = 'On Hold' AND i.ApprovedAt IS NULL AND i.ApprovedByUserID IS NULL AND i.ApprovedContentHash IS NULL)
--                     OR (d.Status = 'Archived' AND i.Status = 'Pending' AND i.ApprovedAt IS NULL AND i.ApprovedByUserID IS NULL AND i.ApprovedContentHash IS NULL)
--                 )
--             ) OR
--             i.TargetSystem         <> d.TargetSystem         OR
--             i.BatchedAt            <> d.BatchedAt            OR
--             i.BatchedByUserID      <> d.BatchedByUserID      OR
--             i.TotalEntries         <> d.TotalEntries         OR
--             i.TotalDebits          <> d.TotalDebits          OR
--             i.TotalCredits         <> d.TotalCredits         OR
--             (
--                 d.Status = 'Cancelled'
--                 AND (
--                     COALESCE(i.CancelReason,                  N'')                                    <> COALESCE(d.CancelReason,                  N'')                                    OR
--                     (CASE WHEN i.CancelledAt IS NULL AND d.CancelledAt IS NULL THEN 0 WHEN i.CancelledAt IS NULL OR d.CancelledAt IS NULL THEN 1 WHEN ABS(DATEDIFF_BIG(MICROSECOND, i.CancelledAt, d.CancelledAt)) >= 1000 THEN 1 ELSE 0 END) = 1 OR
--                     COALESCE(i.CancelledByUserID,             '00000000-0000-0000-0000-000000000000') <> COALESCE(d.CancelledByUserID,             '00000000-0000-0000-0000-000000000000') OR
--                     (CASE WHEN i.ERPNotPostedConfirmedAt IS NULL AND d.ERPNotPostedConfirmedAt IS NULL THEN 0 WHEN i.ERPNotPostedConfirmedAt IS NULL OR d.ERPNotPostedConfirmedAt IS NULL THEN 1 WHEN ABS(DATEDIFF_BIG(MICROSECOND, i.ERPNotPostedConfirmedAt, d.ERPNotPostedConfirmedAt)) >= 1000 THEN 1 ELSE 0 END) = 1 OR
--                     COALESCE(i.ERPNotPostedConfirmedByUserID, '00000000-0000-0000-0000-000000000000') <> COALESCE(d.ERPNotPostedConfirmedByUserID, '00000000-0000-0000-0000-000000000000')
--                 )
--             )
--           )
--     )
--     BEGIN
--         THROW 50009, 'JournalEntryBatch is locked (Status=Approved/Sent/Posted/Failed/Archived/Cancelled). Only Status / PostedAt / ExternalJournalEntryBatchRef / ErrorMessage may evolve; approval stamps clear only when moving Approved -> On Hold or Archived -> Pending; the summary pointer clears only when cancelling.', 1;
--     END;
-- 
--     -- SEAL MISMATCH (#216)
--     IF EXISTS (
--         SELECT 1
--         FROM inserted i
--         LEFT JOIN deleted d ON d.ID = i.ID
--         WHERE (d.ID IS NULL AND i.SealMismatchDetectedAt IS NOT NULL)
--            OR (
--                d.SealMismatchDetectedAt IS NOT NULL
--                AND (i.SealMismatchDetectedAt IS NULL OR ABS(DATEDIFF_BIG(MICROSECOND, i.SealMismatchDetectedAt, d.SealMismatchDetectedAt)) >= 1000)
--            )
--            OR (
--                d.ID IS NOT NULL
--                AND d.SealMismatchDetectedAt IS NULL
--                AND i.SealMismatchDetectedAt IS NOT NULL
--                AND NOT (d.Status = 'Sent' AND i.Status = 'Posted' AND i.SendAttemptCount > 1)
--            )
--     )
--         THROW 50034, 'JournalEntryBatch SealMismatchDetectedAt refused. It is set only by the update that records a retried batch Posted (Sent -> Posted, SendAttemptCount above 1), and once set it is never changed or cleared.', 1;
-- END;

-- NEEDS HAND AUTHORING: trigger — hand-written trigger in schema __mj_BizAppsAccounting
-- -- -----------------------------------------------------------------------------
-- -- 4. Update trg_JournalEntry_Immutability so an On Hold batch's summary JE
-- --    EffectiveDate can be updated when approving from On Hold with a new PostingDate
-- -- -----------------------------------------------------------------------------
-- CREATE OR ALTER TRIGGER [__mj_BizAppsAccounting].[trg_JournalEntry_Immutability]
-- ON [__mj_BizAppsAccounting].[JournalEntry]
-- AFTER UPDATE, DELETE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
-- 
--     IF NOT EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted WHERE Status IN ('Batched','GLPosted'))
--     BEGIN
--         THROW 50003, 'JournalEntry cannot be deleted once Status is Batched or GLPosted. Use the reversal pattern (new Pending JE with ReversesJournalEntryID).', 1;
--     END;
-- 
--     IF EXISTS (
--         SELECT 1
--         FROM deleted d
--         JOIN inserted i ON i.ID = d.ID
--         WHERE d.Status IN ('Batched','GLPosted')
--           AND (
--             i.EntryNumber                 <> d.EntryNumber                 OR
--             i.CompanyID                   <> d.CompanyID                   OR
--             (
--                 i.EffectiveDate <> d.EffectiveDate
--                 AND NOT (
--                     d.Status = 'Batched'
--                     AND i.Status = 'Batched'
--                     AND EXISTS (
--                         SELECT 1 FROM [__mj_BizAppsAccounting].[JournalEntryBatch] b
--                         WHERE b.SummaryJournalEntryID = d.ID
--                           AND b.Status = 'On Hold'
--                     )
--                 )
--             ) OR
--             i.EntryTypeID                 <> d.EntryTypeID                 OR
--             COALESCE(CAST(i.Description AS NVARCHAR(MAX)),N'') <> COALESCE(CAST(d.Description AS NVARCHAR(MAX)),N'') OR
--             COALESCE(i.LinkedEntityID,           '00000000-0000-0000-0000-000000000000') <> COALESCE(d.LinkedEntityID,           '00000000-0000-0000-0000-000000000000') OR
--             COALESCE(i.LinkedRecordID,           N'')                                    <> COALESCE(d.LinkedRecordID,           N'')                                    OR
--             COALESCE(i.ReversesJournalEntryID,   '00000000-0000-0000-0000-000000000000') <> COALESCE(d.ReversesJournalEntryID,   '00000000-0000-0000-0000-000000000000') OR
--             COALESCE(i.FileID,                   '00000000-0000-0000-0000-000000000000') <> COALESCE(d.FileID,                   '00000000-0000-0000-0000-000000000000') OR
--             (
--                 COALESCE(i.JournalEntryBatchID, '00000000-0000-0000-0000-000000000000') <> COALESCE(d.JournalEntryBatchID, '00000000-0000-0000-0000-000000000000')
--                 AND NOT (
--                     d.Status = 'Batched'
--                     AND i.Status = 'Pending'
--                     AND i.JournalEntryBatchID IS NULL
--                     AND EXISTS (SELECT 1 FROM [__mj_BizAppsAccounting].[JournalEntryBatch] b WHERE b.ID = d.JournalEntryBatchID AND b.Status IN ('Pending','Cancelled'))
--                 )
--             )
--           )
--     )
--     BEGIN
--         THROW 50004, 'JournalEntry is locked (Status=Batched/GLPosted). Only GLPostedAt, GLReferenceID, ReversedByJournalEntryID, Status (Batched->GLPosted), the summary EffectiveDate while its batch is On Hold, and the reversible unlock (Batched->Pending + JournalEntryBatchID->NULL while the batch is Pending or Cancelled) may change.', 1;
--     END;
-- 
--     IF EXISTS (
--         SELECT 1
--         FROM deleted d
--         JOIN inserted i ON i.ID = d.ID
--         WHERE (d.Status = 'GLPosted' AND i.Status IN ('Pending','Batched'))
--            OR (
--                d.Status = 'Batched' AND i.Status = 'Pending'
--                AND NOT (
--                    i.JournalEntryBatchID IS NULL
--                    AND EXISTS (SELECT 1 FROM [__mj_BizAppsAccounting].[JournalEntryBatch] b WHERE b.ID = d.JournalEntryBatchID AND b.Status IN ('Pending','Cancelled'))
--                )
--            )
--     )
--     BEGIN
--         THROW 50005, 'JournalEntry Status cannot regress (only Pending->Batched, Batched->GLPosted, and the reversible Batched->Pending unlock of a Pending or Cancelled batch are allowed).', 1;
--     END;
-- END;


-- ===================== Data (INSERT/UPDATE/DELETE) =====================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E01' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'HoldReason')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField"
        ("ID","EntityID","Sequence","Name","DisplayName","Description","Type","Length","Precision","Scale","AllowsNull","DefaultValue","AutoIncrement","AllowUpdateAPI","IsVirtual","IsComputed","RelatedEntityID","RelatedEntityFieldName","IsNameField","IncludeInUserSearchAPI","IncludeRelatedEntityNameFieldInBaseView","DefaultInView","IsPrimaryKey","IsUnique","RelatedEntityDisplayType","__mj_CreatedAt","__mj_UpdatedAt")
        VALUES
        ('2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E01','87AD37E9-62F9-4F0E-A15B-F64ADF009112',(SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),'HoldReason','Hold Reason','Why this batch was placed On Hold. Required when Status = On Hold (CK_JournalEntryBatch_HoldAudit).','nvarchar',2000,0,0,TRUE,NULL,FALSE,TRUE,FALSE,FALSE,NULL,NULL,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,'Search',NOW(),NOW());
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E02' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'HeldAt')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField"
        ("ID","EntityID","Sequence","Name","DisplayName","Description","Type","Length","Precision","Scale","AllowsNull","DefaultValue","AutoIncrement","AllowUpdateAPI","IsVirtual","IsComputed","RelatedEntityID","RelatedEntityFieldName","IsNameField","IncludeInUserSearchAPI","IncludeRelatedEntityNameFieldInBaseView","DefaultInView","IsPrimaryKey","IsUnique","RelatedEntityDisplayType","__mj_CreatedAt","__mj_UpdatedAt")
        VALUES
        ('2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E02','87AD37E9-62F9-4F0E-A15B-F64ADF009112',(SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),'HeldAt','Held At','UTC timestamp when this batch was placed On Hold. Required when Status = On Hold (CK_JournalEntryBatch_HoldAudit).','TIMESTAMPTZ',10,34,7,TRUE,NULL,FALSE,TRUE,FALSE,FALSE,NULL,NULL,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,'Search',NOW(),NOW());
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E03' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'HeldByUserID')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField"
        ("ID","EntityID","Sequence","Name","DisplayName","Description","Type","Length","Precision","Scale","AllowsNull","DefaultValue","AutoIncrement","AllowUpdateAPI","IsVirtual","IsComputed","RelatedEntityID","RelatedEntityFieldName","IsNameField","IncludeInUserSearchAPI","IncludeRelatedEntityNameFieldInBaseView","DefaultInView","IsPrimaryKey","IsUnique","RelatedEntityDisplayType","__mj_CreatedAt","__mj_UpdatedAt")
        VALUES
        ('2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E03','87AD37E9-62F9-4F0E-A15B-F64ADF009112',(SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),'HeldByUserID','Held By User','User who placed this batch On Hold. Required when Status = On Hold (CK_JournalEntryBatch_HoldAudit).','UUID',16,0,0,TRUE,NULL,FALSE,TRUE,FALSE,FALSE,'E1238F34-2837-EF11-86D4-6045BDEE16E6','ID',FALSE,FALSE,TRUE,FALSE,FALSE,FALSE,'Search',NOW(),NOW());
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E04' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'HeldByUser')
    ) THEN
        INSERT INTO ${mjSchema}."EntityField"
        ("ID","EntityID","Sequence","Name","DisplayName","Description","Type","Length","Precision","Scale","AllowsNull","DefaultValue","AutoIncrement","AllowUpdateAPI","IsVirtual","IsComputed","RelatedEntityID","RelatedEntityFieldName","IsNameField","IncludeInUserSearchAPI","IncludeRelatedEntityNameFieldInBaseView","DefaultInView","IsPrimaryKey","IsUnique","RelatedEntityDisplayType","__mj_CreatedAt","__mj_UpdatedAt")
        VALUES
        ('2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E04','87AD37E9-62F9-4F0E-A15B-F64ADF009112',(SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),'HeldByUser','Held By User',NULL,'nvarchar',200,0,0,TRUE,NULL,FALSE,FALSE,TRUE,FALSE,NULL,NULL,FALSE,FALSE,FALSE,FALSE,FALSE,FALSE,'Search',NOW(),NOW());
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityFieldValue" WHERE "EntityFieldID" = 'A8858845-79A8-45EC-A643-BEC1F49EADEE' AND "Value" = 'On Hold'
    ) THEN
        INSERT INTO ${mjSchema}."EntityFieldValue"
        ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES
        ('2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E05', 'A8858845-79A8-45EC-A643-BEC1F49EADEE', 8, 'On Hold', 'On Hold', NOW(), NOW());
    END IF;
END $$;


-- ===================== FK & CHECK Constraints =====================


-- Flush any pending deferred trigger events from prior DML so DDL below can proceed.
SET CONSTRAINTS ALL IMMEDIATE;

ALTER TABLE __mj_BizAppsAccounting."JournalEntryBatch"
 ADD CONSTRAINT "CK_JournalEntryBatch_Status"
    CHECK ("Status" IN ('Pending', 'On Hold', 'Approved', 'Sent', 'Posted', 'Failed', 'Cancelled', 'Archived')) NOT VALID;

ALTER TABLE __mj_BizAppsAccounting."JournalEntryBatch"
 ADD CONSTRAINT "FK_JournalEntryBatch_HeldBy"
    FOREIGN KEY ("HeldByUserID") REFERENCES ${mjSchema}."User"("ID") DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE __mj_BizAppsAccounting."JournalEntryBatch"
 ADD CONSTRAINT "CK_JournalEntryBatch_HoldAudit" CHECK (
        "Status" <> 'On Hold' OR (
            "HoldReason" IS NOT NULL
            AND LENGTH(LTRIM(RTRIM("HoldReason"))) > 0
            AND "HeldAt" IS NOT NULL
            AND "HeldByUserID" IS NOT NULL
        )
    ) NOT VALID;


-- ===================== Grants =====================

DO $$ BEGIN GRANT SELECT ON __mj_BizAppsAccounting."vwJournalEntryBatches" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsAccounting."spCreateJournalEntryBatch" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_BizAppsAccounting."spUpdateJournalEntryBatch" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
-- ===================== Comments =====================

COMMENT ON COLUMN __mj_BizAppsAccounting."JournalEntryBatch"."Status" IS 'Lifecycle: Pending | On Hold | Approved | Sent | Posted | Failed | Cancelled | Archived. On Hold keeps entries locked and skips dispatch/automated approval until released or approved (with posting date confirmation). Archived can be unarchived back to Pending with a reason.';

COMMENT ON COLUMN __mj_BizAppsAccounting."JournalEntryBatch"."HoldReason" IS 'Why this batch was placed On Hold. Required when Status = On Hold (CK_JournalEntryBatch_HoldAudit).';

COMMENT ON COLUMN __mj_BizAppsAccounting."JournalEntryBatch"."HeldAt" IS 'UTC timestamp when this batch was placed On Hold. Required when Status = On Hold (CK_JournalEntryBatch_HoldAudit).';

COMMENT ON COLUMN __mj_BizAppsAccounting."JournalEntryBatch"."HeldByUserID" IS 'User who placed this batch On Hold. Required when Status = On Hold (CK_JournalEntryBatch_HoldAudit).';
