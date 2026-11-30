-- ============================================================================
-- MemberJunction PostgreSQL Migration
-- Converted from SQL Server using TypeScript conversion pipeline
-- ============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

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

-- =============================================================================
-- Migration: V202611301600__v0.29.x__JournalEntry_Voided_Status.sql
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
ALTER TABLE "__mj_BizAppsAccounting"."JournalEntry" DROP CONSTRAINT "CK_JournalEntry_Status";

ALTER TABLE "__mj_BizAppsAccounting"."JournalEntry" DROP CONSTRAINT "CK_JournalEntry_BatchedHasJournalEntryBatch";

-- -----------------------------------------------------------------------------
-- 2. The void audit triple and the widened status list, in one statement
-- -----------------------------------------------------------------------------
-- VoidReason is VARCHAR(1000), as JournalEntryBatch.CancelReason is. A Voided
-- entry needs all three; any other entry has none, so a void cannot be half
-- recorded and a live entry cannot carry a stale reason.
-- -----------------------------------------------------------------------------
ALTER TABLE "__mj_BizAppsAccounting"."JournalEntry"
 ADD COLUMN IF NOT EXISTS "VoidReason"      VARCHAR(1000)   NULL,
 ADD COLUMN IF NOT EXISTS "VoidedAt"        TIMESTAMPTZ   NULL,
 ADD COLUMN IF NOT EXISTS "VoidedByUserID"  UUID NULL
        CONSTRAINT "FK_JournalEntry_VoidedBy" REFERENCES __mj."User"("ID"),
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

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntry_VoidedByUserID" ON "__mj_BizAppsAccounting"."JournalEntry" ("VoidedByUserID");


-- ===================== Helper Functions (fn*) =====================

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'fnJournalEntryReversesJournalEntryID_GetHierarchyMeta'
             AND pronamespace = '__mj_BizAppsAccounting'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION "__mj_BizAppsAccounting"."fnJournalEntryReversesJournalEntryID_GetHierarchyMeta"(
    p_RecordID UUID,
    p_ParentID UUID
)
RETURNS TABLE("RootID" UUID, "Depth" INTEGER, "Path" TEXT, "IsLeaf" BOOLEAN, "ChildCount" INTEGER) AS $$
WITH RECURSIVE CTE_Ancestors AS (
        SELECT
            "ID",
            "ReversesJournalEntryID",
            0 AS "Depth",
            CAST('/' || CAST("ID" AS VARCHAR(36)) || '/' AS TEXT) AS "Path"
        FROM
            "__mj_BizAppsAccounting"."JournalEntry"
        WHERE
            "ID" = p_RecordID

        UNION ALL

        SELECT
            p."ID",
            p."ReversesJournalEntryID",
            c."Depth" + 1 AS "Depth",
            CAST('/' || CAST(p."ID" AS VARCHAR(36)) || c."Path" AS TEXT) AS "Path"
        FROM
            "__mj_BizAppsAccounting"."JournalEntry" p
        INNER JOIN
            CTE_Ancestors c ON p."ID" = c."ReversesJournalEntryID"
        WHERE
            c."Depth" < 100
    )
    SELECT         a."ID" AS "RootID",
        a."Depth" AS "Depth",
        a."Path" AS "Path",
        CAST(CASE WHEN ch."ChildCount" > 0 THEN 0 ELSE 1 END AS BOOLEAN) AS "IsLeaf",
        ch."ChildCount" AS "ChildCount"
    FROM
        CTE_Ancestors a
    OUTER APPLY (
        SELECT COUNT(1) AS "ChildCount"
        FROM "__mj_BizAppsAccounting"."JournalEntry"
        WHERE "ReversesJournalEntryID" = p_RecordID
    ) ch
    WHERE
        a."ReversesJournalEntryID" IS NULL OR p_ParentID IS NULL
    ORDER BY
        a."Depth" DESC

LIMIT 1
$$ LANGUAGE sql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'fnJournalEntryReversesJournalEntryID_GetDescendants'
             AND pronamespace = '__mj_BizAppsAccounting'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION "__mj_BizAppsAccounting"."fnJournalEntryReversesJournalEntryID_GetDescendants"(
    p_RootID UUID,
    p_MaxDepth INTEGER = NULL
)
RETURNS TABLE("ID" UUID, "Depth" INTEGER, "Path" TEXT, "IsLeaf" BOOLEAN, "ChildCount" INTEGER) AS $$
WITH RECURSIVE CTE_Descendants AS (
        SELECT
            "ID",
            "ReversesJournalEntryID",
            0 AS "RelativeDepth",
            CAST('/' || CAST("ID" AS VARCHAR(36)) || '/' AS TEXT) AS "Path"
        FROM
            "__mj_BizAppsAccounting"."JournalEntry"
        WHERE
            "ID" = p_RootID

        UNION ALL

        SELECT
            c."ID",
            c."ReversesJournalEntryID",
            p."RelativeDepth" + 1 AS "RelativeDepth",
            CAST(p."Path" || CAST(c."ID" AS VARCHAR(36)) || '/' AS TEXT) AS "Path"
        FROM
            "__mj_BizAppsAccounting"."JournalEntry" c
        INNER JOIN
            CTE_Descendants p ON c."ReversesJournalEntryID" = p."ID"
        WHERE
            (p_MaxDepth IS NULL OR p."RelativeDepth" < p_MaxDepth)
            AND p."RelativeDepth" < 100
    )
    SELECT
        d."ID" AS "ID",
        d."RelativeDepth" AS "Depth",
        d."Path",
        CAST(CASE WHEN EXISTS (SELECT 1 FROM "__mj_BizAppsAccounting"."JournalEntry" WHERE "ReversesJournalEntryID" = d."ID") THEN 0 ELSE 1 END AS BOOLEAN) AS "IsLeaf",
        (SELECT COUNT(1) FROM "__mj_BizAppsAccounting"."JournalEntry" WHERE "ReversesJournalEntryID" = d."ID") AS "ChildCount"
    FROM
        CTE_Descendants d
$$ LANGUAGE sql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'fnJournalEntryReversesJournalEntryID_GetAncestors'
             AND pronamespace = '__mj_BizAppsAccounting'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION "__mj_BizAppsAccounting"."fnJournalEntryReversesJournalEntryID_GetAncestors"(
    p_RecordID UUID
)
RETURNS TABLE("ID" UUID, "LevelUp" INTEGER, "Path" TEXT) AS $$
WITH RECURSIVE CTE_Ancestors AS (
        SELECT
            "ID",
            "ReversesJournalEntryID",
            0 AS "LevelUp",
            CAST('/' || CAST("ID" AS VARCHAR(36)) || '/' AS TEXT) AS "Path"
        FROM
            "__mj_BizAppsAccounting"."JournalEntry"
        WHERE
            "ID" = p_RecordID

        UNION ALL

        SELECT
            p."ID",
            p."ReversesJournalEntryID",
            c."LevelUp" + 1 AS "LevelUp",
            CAST('/' || CAST(p."ID" AS VARCHAR(36)) || c."Path" AS TEXT) AS "Path"
        FROM
            "__mj_BizAppsAccounting"."JournalEntry" p
        INNER JOIN
            CTE_Ancestors c ON p."ID" = c."ReversesJournalEntryID"
        WHERE
            c."LevelUp" < 100
    )
    SELECT
        a."ID" AS "ID",
        a."LevelUp",
        a."Path"
    FROM
        CTE_Ancestors a
$$ LANGUAGE sql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'fnJournalEntryReversesJournalEntryID_GetRootID'
             AND pronamespace = '__mj_BizAppsAccounting'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION "__mj_BizAppsAccounting"."fnJournalEntryReversesJournalEntryID_GetRootID"(
    p_RecordID UUID,
    p_ParentID UUID
)
RETURNS TABLE("RootID" UUID) AS $$
WITH RECURSIVE CTE_RootParent AS (
        SELECT
            "ID",
            "ReversesJournalEntryID",
            "ID" AS "RootParentID",
            0 AS "Depth"
        FROM
            "__mj_BizAppsAccounting"."JournalEntry"
        WHERE
            "ID" = COALESCE(p_ParentID, p_RecordID)

        UNION ALL

        SELECT
            c."ID",
            c."ReversesJournalEntryID",
            c."ID" AS "RootParentID",
            p."Depth" + 1 AS "Depth"
        FROM
            "__mj_BizAppsAccounting"."JournalEntry" c
        INNER JOIN
            CTE_RootParent p ON c."ID" = p."ReversesJournalEntryID"
        WHERE
            p."Depth" < 100
    )
    SELECT         "RootParentID" AS RootID
    FROM
        CTE_RootParent
    WHERE
        "ReversesJournalEntryID" IS NULL
    ORDER BY
        "RootParentID"

LIMIT 1
$$ LANGUAGE sql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'fnJournalEntryReversedByJournalEntryID_GetHierarchyMeta'
             AND pronamespace = '__mj_BizAppsAccounting'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION "__mj_BizAppsAccounting"."fnJournalEntryReversedByJournalEntryID_GetHierarchyMeta"(
    p_RecordID UUID,
    p_ParentID UUID
)
RETURNS TABLE("RootID" UUID, "Depth" INTEGER, "Path" TEXT, "IsLeaf" BOOLEAN, "ChildCount" INTEGER) AS $$
WITH RECURSIVE CTE_Ancestors AS (
        SELECT
            "ID",
            "ReversedByJournalEntryID",
            0 AS "Depth",
            CAST('/' || CAST("ID" AS VARCHAR(36)) || '/' AS TEXT) AS "Path"
        FROM
            "__mj_BizAppsAccounting"."JournalEntry"
        WHERE
            "ID" = p_RecordID

        UNION ALL

        SELECT
            p."ID",
            p."ReversedByJournalEntryID",
            c."Depth" + 1 AS "Depth",
            CAST('/' || CAST(p."ID" AS VARCHAR(36)) || c."Path" AS TEXT) AS "Path"
        FROM
            "__mj_BizAppsAccounting"."JournalEntry" p
        INNER JOIN
            CTE_Ancestors c ON p."ID" = c."ReversedByJournalEntryID"
        WHERE
            c."Depth" < 100
    )
    SELECT         a."ID" AS "RootID",
        a."Depth" AS "Depth",
        a."Path" AS "Path",
        CAST(CASE WHEN ch."ChildCount" > 0 THEN 0 ELSE 1 END AS BOOLEAN) AS "IsLeaf",
        ch."ChildCount" AS "ChildCount"
    FROM
        CTE_Ancestors a
    OUTER APPLY (
        SELECT COUNT(1) AS "ChildCount"
        FROM "__mj_BizAppsAccounting"."JournalEntry"
        WHERE "ReversedByJournalEntryID" = p_RecordID
    ) ch
    WHERE
        a."ReversedByJournalEntryID" IS NULL OR p_ParentID IS NULL
    ORDER BY
        a."Depth" DESC

LIMIT 1
$$ LANGUAGE sql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'fnJournalEntryReversedByJournalEntryID_GetDescendants'
             AND pronamespace = '__mj_BizAppsAccounting'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION "__mj_BizAppsAccounting"."fnJournalEntryReversedByJournalEntryID_GetDescendants"(
    p_RootID UUID,
    p_MaxDepth INTEGER = NULL
)
RETURNS TABLE("ID" UUID, "Depth" INTEGER, "Path" TEXT, "IsLeaf" BOOLEAN, "ChildCount" INTEGER) AS $$
WITH RECURSIVE CTE_Descendants AS (
        SELECT
            "ID",
            "ReversedByJournalEntryID",
            0 AS "RelativeDepth",
            CAST('/' || CAST("ID" AS VARCHAR(36)) || '/' AS TEXT) AS "Path"
        FROM
            "__mj_BizAppsAccounting"."JournalEntry"
        WHERE
            "ID" = p_RootID

        UNION ALL

        SELECT
            c."ID",
            c."ReversedByJournalEntryID",
            p."RelativeDepth" + 1 AS "RelativeDepth",
            CAST(p."Path" || CAST(c."ID" AS VARCHAR(36)) || '/' AS TEXT) AS "Path"
        FROM
            "__mj_BizAppsAccounting"."JournalEntry" c
        INNER JOIN
            CTE_Descendants p ON c."ReversedByJournalEntryID" = p."ID"
        WHERE
            (p_MaxDepth IS NULL OR p."RelativeDepth" < p_MaxDepth)
            AND p."RelativeDepth" < 100
    )
    SELECT
        d."ID" AS "ID",
        d."RelativeDepth" AS "Depth",
        d."Path",
        CAST(CASE WHEN EXISTS (SELECT 1 FROM "__mj_BizAppsAccounting"."JournalEntry" WHERE "ReversedByJournalEntryID" = d."ID") THEN 0 ELSE 1 END AS BOOLEAN) AS "IsLeaf",
        (SELECT COUNT(1) FROM "__mj_BizAppsAccounting"."JournalEntry" WHERE "ReversedByJournalEntryID" = d."ID") AS "ChildCount"
    FROM
        CTE_Descendants d
$$ LANGUAGE sql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'fnJournalEntryReversedByJournalEntryID_GetAncestors'
             AND pronamespace = '__mj_BizAppsAccounting'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION "__mj_BizAppsAccounting"."fnJournalEntryReversedByJournalEntryID_GetAncestors"(
    p_RecordID UUID
)
RETURNS TABLE("ID" UUID, "LevelUp" INTEGER, "Path" TEXT) AS $$
WITH RECURSIVE CTE_Ancestors AS (
        SELECT
            "ID",
            "ReversedByJournalEntryID",
            0 AS "LevelUp",
            CAST('/' || CAST("ID" AS VARCHAR(36)) || '/' AS TEXT) AS "Path"
        FROM
            "__mj_BizAppsAccounting"."JournalEntry"
        WHERE
            "ID" = p_RecordID

        UNION ALL

        SELECT
            p."ID",
            p."ReversedByJournalEntryID",
            c."LevelUp" + 1 AS "LevelUp",
            CAST('/' || CAST(p."ID" AS VARCHAR(36)) || c."Path" AS TEXT) AS "Path"
        FROM
            "__mj_BizAppsAccounting"."JournalEntry" p
        INNER JOIN
            CTE_Ancestors c ON p."ID" = c."ReversedByJournalEntryID"
        WHERE
            c."LevelUp" < 100
    )
    SELECT
        a."ID" AS "ID",
        a."LevelUp",
        a."Path"
    FROM
        CTE_Ancestors a
$$ LANGUAGE sql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'fnJournalEntryReversedByJournalEntryID_GetRootID'
             AND pronamespace = '__mj_BizAppsAccounting'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION "__mj_BizAppsAccounting"."fnJournalEntryReversedByJournalEntryID_GetRootID"(
    p_RecordID UUID,
    p_ParentID UUID
)
RETURNS TABLE("RootID" UUID) AS $$
WITH RECURSIVE CTE_RootParent AS (
        SELECT
            "ID",
            "ReversedByJournalEntryID",
            "ID" AS "RootParentID",
            0 AS "Depth"
        FROM
            "__mj_BizAppsAccounting"."JournalEntry"
        WHERE
            "ID" = COALESCE(p_ParentID, p_RecordID)

        UNION ALL

        SELECT
            c."ID",
            c."ReversedByJournalEntryID",
            c."ID" AS "RootParentID",
            p."Depth" + 1 AS "Depth"
        FROM
            "__mj_BizAppsAccounting"."JournalEntry" c
        INNER JOIN
            CTE_RootParent p ON c."ID" = p."ReversedByJournalEntryID"
        WHERE
            p."Depth" < 100
    )
    SELECT         "RootParentID" AS RootID
    FROM
        CTE_RootParent
    WHERE
        "ReversedByJournalEntryID" IS NULL
    ORDER BY
        "RootParentID"

LIMIT 1
$$ LANGUAGE sql;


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
    "MJFile_FileID"."Name" AS "File",
    "MJUser_ApprovalRequestedByUserID"."Name" AS "ApprovalRequestedByUser",
    "mjBizAppsTasksTask_ApprovalTaskID"."Name" AS "ApprovalTask",
    "MJUser_ApprovedByUserID"."Name" AS "ApprovedByUser",
    "MJUser_VoidedByUserID"."Name" AS "VoidedByUser",
    "hier_ReversesJournalEntryID"."RootID" AS "RootReversesJournalEntryID",
    "hier_ReversesJournalEntryID"."Depth" AS "ReversesJournalEntryIDDepth",
    "hier_ReversesJournalEntryID"."Path" AS "ReversesJournalEntryIDPath",
    "hier_ReversesJournalEntryID"."IsLeaf" AS "ReversesJournalEntryIDIsLeaf",
    "hier_ReversesJournalEntryID"."ChildCount" AS "ReversesJournalEntryIDChildCount",
    "hier_ReversedByJournalEntryID"."RootID" AS "RootReversedByJournalEntryID",
    "hier_ReversedByJournalEntryID"."Depth" AS "ReversedByJournalEntryIDDepth",
    "hier_ReversedByJournalEntryID"."Path" AS "ReversedByJournalEntryIDPath",
    "hier_ReversedByJournalEntryID"."IsLeaf" AS "ReversedByJournalEntryIDIsLeaf",
    "hier_ReversedByJournalEntryID"."ChildCount" AS "ReversedByJournalEntryIDChildCount"
FROM
    "__mj_BizAppsAccounting"."JournalEntry" AS j
LEFT OUTER JOIN
    ${mjSchema}."Company" AS "MJCompany_CompanyID"
  ON
    j."CompanyID" = "MJCompany_CompanyID"."ID"
LEFT OUTER JOIN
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
    j."VoidedByUserID" = "MJUser_VoidedByUserID"."ID"
LEFT JOIN LATERAL (SELECT * FROM "__mj_BizAppsAccounting"."fnJournalEntryReversesJournalEntryID_GetHierarchyMeta"(j."ID", j."ReversesJournalEntryID")) AS "hier_ReversesJournalEntryID"
    ON TRUE
LEFT JOIN LATERAL (SELECT * FROM "__mj_BizAppsAccounting"."fnJournalEntryReversedByJournalEntryID_GetHierarchyMeta"(j."ID", j."ReversedByJournalEntryID")) AS "hier_ReversedByJournalEntryID"
    ON TRUE$vsql$;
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
             AND pronamespace = '__mj_BizAppsAccounting'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION "__mj_BizAppsAccounting"."spCreateJournalEntry"(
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
RETURNS SETOF "__mj_BizAppsAccounting"."vwJournalEntries" AS
$$
BEGIN
IF p_ID IS NOT NULL THEN
        -- User provided a value, use it
        INSERT INTO "__mj_BizAppsAccounting"."JournalEntry"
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
        INSERT INTO "__mj_BizAppsAccounting"."JournalEntry"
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
    RETURN QUERY SELECT * FROM "__mj_BizAppsAccounting"."vwJournalEntries" WHERE "ID" = p_ID;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spUpdateJournalEntry'
             AND pronamespace = '__mj_BizAppsAccounting'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION "__mj_BizAppsAccounting"."spUpdateJournalEntry"(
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
RETURNS SETOF "__mj_BizAppsAccounting"."vwJournalEntries" AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
UPDATE
        "__mj_BizAppsAccounting"."JournalEntry"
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
        RETURN QUERY SELECT * FROM "__mj_BizAppsAccounting"."vwJournalEntries" WHERE 1=0;
    ELSE
        RETURN QUERY SELECT * FROM "__mj_BizAppsAccounting"."vwJournalEntries" WHERE "ID" = p_ID;
    END IF;
END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE r record;
BEGIN
  FOR r IN SELECT oid::regprocedure AS sig FROM pg_proc
           WHERE proname = 'spDeleteJournalEntry'
             AND pronamespace = '__mj_BizAppsAccounting'::regnamespace
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE';
  END LOOP;
END $$;
CREATE OR REPLACE FUNCTION "__mj_BizAppsAccounting"."spDeleteJournalEntry"(
    IN p_ID UUID
)
RETURNS TABLE("_result_id" UUID) AS
$$
DECLARE
    _v_row_count INTEGER;
BEGIN
DELETE FROM
        "__mj_BizAppsAccounting"."JournalEntry"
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

CREATE OR REPLACE FUNCTION "__mj_BizAppsAccounting"."trg_JournalEntry_VoidRules_func"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_JournalEntry_VoidRules" ON "__mj_BizAppsAccounting"."JournalEntry";
CREATE TRIGGER "trg_JournalEntry_VoidRules"
    BEFORE UPDATE ON "__mj_BizAppsAccounting"."JournalEntry"
    FOR EACH ROW
    EXECUTE FUNCTION "__mj_BizAppsAccounting"."trg_JournalEntry_VoidRules_func"();

-- NEEDS HAND AUTHORING: trigger — hand-written trigger in schema "__mj_BizAppsAccounting"
-- CREATE OR ALTER TRIGGER "__mj_BizAppsAccounting".trg_JEL_VoidedFrozen
-- ON "__mj_BizAppsAccounting".JournalEntryLine
-- AFTER INSERT, UPDATE, DELETE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
--     IF EXISTS (
--         SELECT 1
--         FROM "__mj_BizAppsAccounting".JournalEntry je
--         WHERE je.Status = 'Voided'
--           AND je.ID IN (SELECT JournalEntryID FROM inserted UNION SELECT JournalEntryID FROM deleted)
--     )
--     BEGIN
--         THROW 50043, 'The lines of a Voided journal entry cannot be inserted, modified, or deleted.', 1;
--     END;
-- END;

-- NEEDS HAND AUTHORING: trigger — hand-written trigger in schema "__mj_BizAppsAccounting"
-- CREATE OR ALTER TRIGGER "__mj_BizAppsAccounting".trg_JELD_VoidedFrozen
-- ON "__mj_BizAppsAccounting".JournalEntryLineDimension
-- AFTER INSERT, UPDATE, DELETE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
--     IF EXISTS (
--         SELECT 1
--         FROM "__mj_BizAppsAccounting".JournalEntryLine jel
--         JOIN "__mj_BizAppsAccounting".JournalEntry je ON je.ID = jel.JournalEntryID
--         WHERE je.Status = 'Voided'
--           AND jel.ID IN (SELECT JournalEntryLineID FROM inserted UNION SELECT JournalEntryLineID FROM deleted)
--     )
--     BEGIN
--         THROW 50044, 'The line dimensions of a Voided journal entry cannot be inserted, modified, or deleted.', 1;
--     END;
-- END;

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

UPDATE ${mjSchema}."EntityField"
                         SET "Configuration" = '{"Hierarchy":{"IsHierarchy":true}}'
                         WHERE "ID" = '1942E506-B262-4583-BBD9-51B18A56A743' AND ("Configuration" IS NULL OR "Configuration" = '');

/* Seed Hierarchy.IsHierarchy on legacy self-referencing FK MJ_BizApps_Accounting: Journal Entries.ReversesJournalEntryID */

UPDATE ${mjSchema}."EntityField"
                         SET "Configuration" = '{"Hierarchy":{"IsHierarchy":true}}'
                         WHERE "ID" = 'AB87731D-1323-4D32-8C24-87AB12084818' AND ("Configuration" IS NULL OR "Configuration" = '');

/* SQL text to insert 3 new entity field(s) */

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '947eef0f-b00c-49b8-9b16-0c88689f0621' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'VoidReason')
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
        '947eef0f-b00c-49b8-9b16-0c88689f0621',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'VoidReason',
        'Void Reason',
        'Why this entry was voided instead of posted. Required when Status = Voided and empty otherwise (CK_JournalEntry_VoidAudit).',
        'TEXT',
        2000,
        0,
        0,
        1,
        NULL,
        0,
        1,
        0,
        0,
        NULL,
        NULL,
        0,
        0,
        0,
        0,
        0,
        0,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '8a93750e-873c-413d-8bce-1666efdf5fbe' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'VoidedAt')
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
        '8a93750e-873c-413d-8bce-1666efdf5fbe',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'VoidedAt',
        'Voided At',
        'When the entry was voided. Required when Status = Voided and empty otherwise.',
        'TIMESTAMPTZ',
        10,
        34,
        7,
        1,
        NULL,
        0,
        1,
        0,
        0,
        NULL,
        NULL,
        0,
        0,
        0,
        0,
        0,
        0,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'eff3b012-a3ea-4e3b-8181-0d6e1b8e50e8' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'VoidedByUserID')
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
        'eff3b012-a3ea-4e3b-8181-0d6e1b8e50e8',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'VoidedByUserID',
        'Voided By User ID',
        'User who voided the entry. Required when Status = Voided and empty otherwise.',
        'UUID',
        16,
        0,
        0,
        1,
        NULL,
        0,
        1,
        0,
        0,
        'E1238F34-2837-EF11-86D4-6045BDEE16E6',
        'ID',
        0,
        0,
        1,
        0,
        0,
        0,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

INSERT INTO ${mjSchema}."EntityFieldValue"
                                       ("ID", "EntityFieldID", "Sequence", "Value", "Code", "Source", "__mj_CreatedAt", "__mj_UpdatedAt")
                                    VALUES
                                       ('3e88733b-a0df-4576-9f87-373de22d27e2', 'E5F8375D-12F9-4D6C-9502-080082D84921', 4, 'Voided', 'Voided', 'Check', NOW(), NOW());

UPDATE ${mjSchema}."EntityFieldValue" SET "Source"='Check' WHERE "ID"='58BD0017-C07F-4B0E-9726-A0D02234711A';

UPDATE ${mjSchema}."EntityFieldValue" SET "Source"='Check' WHERE "ID"='3F8A28CB-7DAD-4EBF-897D-1E1C8FE3481B';

UPDATE ${mjSchema}."EntityFieldValue" SET "Source"='Check' WHERE "ID"='8F9BC35C-B913-4366-B8F6-1348480315B5';

/* Create Entity Relationship: MJ: Users -> MJ_BizApps_Accounting: Journal Entries (One To Many via VoidedByUserID) */

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityRelationship" WHERE "ID" = '91f06041-9fe2-4d3c-b70f-9b4a80f97511' OR ("EntityID" = 'E1238F34-2837-EF11-86D4-6045BDEE16E6' AND "RelatedEntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "RelatedEntityJoinField" = 'VoidedByUserID')
    ) THEN
        INSERT INTO ${mjSchema}."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('91f06041-9fe2-4d3c-b70f-9b4a80f97511', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', 'VoidedByUserID', 'One To Many', 1, 1, 152, NOW(), NOW());
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '8eaad3b1-a522-454d-bf46-8d82a606caea' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'VoidedByUser')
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
        '8eaad3b1-a522-454d-bf46-8d82a606caea',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'VoidedByUser',
        'Voided By User',
        NULL,
        'TEXT',
        200,
        0,
        0,
        1,
        NULL,
        0,
        0,
        1,
        0,
        NULL,
        NULL,
        0,
        0,
        0,
        0,
        0,
        0,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'ae57f7be-7dd1-4a86-9706-692bfcd1c487' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'RootReversesJournalEntryID')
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
        'ae57f7be-7dd1-4a86-9706-692bfcd1c487',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'RootReversesJournalEntryID',
        'Root Reverses Journal Entry ID',
        NULL,
        'UUID',
        16,
        0,
        0,
        1,
        NULL,
        0,
        0,
        1,
        0,
        NULL,
        NULL,
        0,
        0,
        0,
        0,
        0,
        0,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '80daa42f-119d-41f8-a22f-4347d4406378' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'ReversesJournalEntryIDDepth')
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
        '80daa42f-119d-41f8-a22f-4347d4406378',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'ReversesJournalEntryIDDepth',
        'Reverses Journal Entry ID Depth',
        NULL,
        'INTEGER',
        4,
        10,
        0,
        1,
        NULL,
        0,
        0,
        1,
        0,
        NULL,
        NULL,
        0,
        0,
        0,
        0,
        0,
        0,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '3802eb83-9386-4fd0-a2d9-c272a72df9af' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'ReversesJournalEntryIDPath')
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
        '3802eb83-9386-4fd0-a2d9-c272a72df9af',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'ReversesJournalEntryIDPath',
        'Reverses Journal Entry ID Path',
        NULL,
        'TEXT',
        -1,
        0,
        0,
        1,
        NULL,
        0,
        0,
        1,
        0,
        NULL,
        NULL,
        0,
        0,
        0,
        0,
        0,
        0,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'c4c735b5-ba8b-44aa-91e0-64d4ddd2d335' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'ReversesJournalEntryIDIsLeaf')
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
        'c4c735b5-ba8b-44aa-91e0-64d4ddd2d335',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'ReversesJournalEntryIDIsLeaf',
        'Reverses Journal Entry ID Is Leaf',
        NULL,
        'BOOLEAN',
        1,
        1,
        0,
        1,
        NULL,
        0,
        0,
        1,
        0,
        NULL,
        NULL,
        0,
        0,
        0,
        0,
        0,
        0,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '4b71d115-8aea-4464-bca2-6339ad745480' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'ReversesJournalEntryIDChildCount')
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
        '4b71d115-8aea-4464-bca2-6339ad745480',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'ReversesJournalEntryIDChildCount',
        'Reverses Journal Entry ID Child Count',
        NULL,
        'INTEGER',
        4,
        10,
        0,
        1,
        NULL,
        0,
        0,
        1,
        0,
        NULL,
        NULL,
        0,
        0,
        0,
        0,
        0,
        0,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '01d56853-35ee-4ca9-aacf-86b489a89663' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'RootReversedByJournalEntryID')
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
        '01d56853-35ee-4ca9-aacf-86b489a89663',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'RootReversedByJournalEntryID',
        'Root Reversed By Journal Entry ID',
        NULL,
        'UUID',
        16,
        0,
        0,
        1,
        NULL,
        0,
        0,
        1,
        0,
        NULL,
        NULL,
        0,
        0,
        0,
        0,
        0,
        0,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'e10c95b4-c69b-445e-9712-4ee400310382' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'ReversedByJournalEntryIDDepth')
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
        'e10c95b4-c69b-445e-9712-4ee400310382',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'ReversedByJournalEntryIDDepth',
        'Reversed By Journal Entry ID Depth',
        NULL,
        'INTEGER',
        4,
        10,
        0,
        1,
        NULL,
        0,
        0,
        1,
        0,
        NULL,
        NULL,
        0,
        0,
        0,
        0,
        0,
        0,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '3e7df1af-1401-4828-aff9-2ee908456e68' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'ReversedByJournalEntryIDPath')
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
        '3e7df1af-1401-4828-aff9-2ee908456e68',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'ReversedByJournalEntryIDPath',
        'Reversed By Journal Entry ID Path',
        NULL,
        'TEXT',
        -1,
        0,
        0,
        1,
        NULL,
        0,
        0,
        1,
        0,
        NULL,
        NULL,
        0,
        0,
        0,
        0,
        0,
        0,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '17a4905e-51df-4f72-8bfd-1c5817f79c4b' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'ReversedByJournalEntryIDIsLeaf')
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
        '17a4905e-51df-4f72-8bfd-1c5817f79c4b',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'ReversedByJournalEntryIDIsLeaf',
        'Reversed By Journal Entry ID Is Leaf',
        NULL,
        'BOOLEAN',
        1,
        1,
        0,
        1,
        NULL,
        0,
        0,
        1,
        0,
        NULL,
        NULL,
        0,
        0,
        0,
        0,
        0,
        0,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '10759c1e-c7e1-4445-a4be-ae02ce9eb79f' OR ("EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'ReversedByJournalEntryIDChildCount')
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
        '10759c1e-c7e1-4445-a4be-ae02ce9eb79f',
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entries"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
        'ReversedByJournalEntryIDChildCount',
        'Reversed By Journal Entry ID Child Count',
        NULL,
        'INTEGER',
        4,
        10,
        0,
        1,
        NULL,
        0,
        0,
        1,
        0,
        NULL,
        NULL,
        0,
        0,
        0,
        0,
        0,
        0,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Void Information',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = '947EEF0F-B00C-49B8-9B16-0C88689F0621';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.VoidedAt

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Void Information',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = '8A93750E-873C-413D-8BCE-1666EFDF5FBE';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.VoidedByUserID

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Void Information',
   "GeneratedFormSection" = 'Category',
   "DisplayName" = 'Voided By User'
WHERE 
   "ID" = 'EFF3B012-A3EA-4E3B-8181-0D6E1B8E50E8';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ApprovalRequestedByUser

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Approval',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = 'FCD8C833-8CBA-4A3A-814D-F9B678C9CD05';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ApprovalTask

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Approval',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = 'DA9DD1EB-2FA2-4F99-801D-91775F8B1F12';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ApprovedByUser

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Approval',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = '2EDE0581-5BE1-4235-9D74-4EC4811BC9F2';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.VoidedByUser

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Void Information',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = '8EAAD3B1-A522-454D-BF46-8D82A606CAEA';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.RootReversesJournalEntryID

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Reversal Tracking',
   "GeneratedFormSection" = 'Category',
   "DisplayName" = 'Root Reverses Journal Entry'
WHERE 
   "ID" = 'AE57F7BE-7DD1-4A86-9706-692BFCD1C487';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ReversesJournalEntryIDDepth

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Reversal Tracking',
   "GeneratedFormSection" = 'Category',
   "DisplayName" = 'Reverses Journal Entry Depth'
WHERE 
   "ID" = '80DAA42F-119D-41F8-A22F-4347D4406378';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ReversesJournalEntryIDPath

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Reversal Tracking',
   "GeneratedFormSection" = 'Category',
   "DisplayName" = 'Reverses Journal Entry Path'
WHERE 
   "ID" = '3802EB83-9386-4FD0-A2D9-C272A72DF9AF';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ReversesJournalEntryIDIsLeaf

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Reversal Tracking',
   "GeneratedFormSection" = 'Category',
   "DisplayName" = 'Reverses Journal Entry Is Leaf'
WHERE 
   "ID" = 'C4C735B5-BA8B-44AA-91E0-64D4DDD2D335';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ReversesJournalEntryIDChildCount

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Reversal Tracking',
   "GeneratedFormSection" = 'Category',
   "DisplayName" = 'Reverses Journal Entry Child Count'
WHERE 
   "ID" = '4B71D115-8AEA-4464-BCA2-6339AD745480';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.RootReversedByJournalEntryID

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Reversal Tracking',
   "GeneratedFormSection" = 'Category',
   "DisplayName" = 'Root Reversed By Journal Entry'
WHERE 
   "ID" = '01D56853-35EE-4CA9-AACF-86B489A89663';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ReversedByJournalEntryIDDepth

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Reversal Tracking',
   "GeneratedFormSection" = 'Category',
   "DisplayName" = 'Reversed By Journal Entry Depth'
WHERE 
   "ID" = 'E10C95B4-C69B-445E-9712-4EE400310382';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ReversedByJournalEntryIDPath

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Reversal Tracking',
   "GeneratedFormSection" = 'Category',
   "DisplayName" = 'Reversed By Journal Entry Path'
WHERE 
   "ID" = '3E7DF1AF-1401-4828-AFF9-2EE908456E68';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ReversedByJournalEntryIDIsLeaf

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Reversal Tracking',
   "GeneratedFormSection" = 'Category',
   "DisplayName" = 'Reversed By Journal Entry Is Leaf'
WHERE 
   "ID" = '17A4905E-51DF-4F72-8BFD-1C5817F79C4B';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ReversedByJournalEntryIDChildCount

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Reversal Tracking',
   "GeneratedFormSection" = 'Category',
   "DisplayName" = 'Reversed By Journal Entry Child Count'
WHERE 
   "ID" = '10759C1E-C7E1-4445-A4BE-AE02CE9EB79F';

/* Update FieldCategoryInfo setting for entity */

UPDATE ${mjSchema}."EntitySetting"
                  SET "Value" = '{
  "Anomaly Detection": {
    "description": "Predictive analytics and risk assessment data for journal entry validation",
    "icon": "fa fa-exclamation-triangle"
  },
  "Attachments": {
    "description": "Supporting documentation and files",
    "icon": "fa fa-paperclip"
  },
  "Classification": {
    "description": "Categorization and lifecycle status of the journal entry",
    "icon": "fa fa-tags"
  },
  "Entry Details": {
    "description": "Primary details including company, date, and description",
    "icon": "fa fa-info-circle"
  },
  "GL Integration": {
    "description": "Synchronization status and references to the General Ledger",
    "icon": "fa fa-sync"
  },
  "Reversal Tracking": {
    "description": "Audit trail for journal entry reversals",
    "icon": "fa fa-undo"
  },
  "Source Integration": {
    "description": "Links to the originating business application records",
    "icon": "fa fa-link"
  },
  "System Metadata": {
    "description": "System-managed audit and tracking fields",
    "icon": "fa fa-cog"
  },
  "Void Information": {
    "description": "Details regarding the voiding and cancellation of the journal entry",
    "icon": "fa fa-ban"
  }
}', "__mj_UpdatedAt" = NOW()
                  WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'FieldCategoryInfo';

/* Update FieldCategoryIcons setting (legacy) */

UPDATE ${mjSchema}."EntitySetting"
                  SET "Value" = '{
  "Anomaly Detection": "fa fa-exclamation-triangle",
  "Attachments": "fa fa-paperclip",
  "Classification": "fa fa-tags",
  "Entry Details": "fa fa-info-circle",
  "GL Integration": "fa fa-sync",
  "Reversal Tracking": "fa fa-undo",
  "Source Integration": "fa fa-link",
  "System Metadata": "fa fa-cog",
  "Void Information": "fa fa-ban"
}', "__mj_UpdatedAt" = NOW()
                  WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'FieldCategoryIcons';

/* Refresh custom base views for modified entities so schema changes are picked up */

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."GeneratedCode" WHERE "CategoryID" = (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators') AND "LinkedEntityID" = 'E0238F34-2837-EF11-86D4-6045BDEE16E6' AND "LinkedRecordPrimaryKey" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'ValidateApprovalLevelAndRequestedByUserID'
    ) THEN
        INSERT INTO ${mjSchema}."GeneratedCode" ("ID", "CategoryID", "GeneratedByModelID", "GeneratedAt", "Language", "Status", "Source", "Code", "Description", "Name", "LinkedEntityID", "LinkedRecordPrimaryKey")
        VALUES ('169fbadb-ac53-4324-9467-a95fe179124d', (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators'), '4B500A24-0259-4EFF-9E34-24E9F5EC9DAB', NOW(), 'TypeScript', 'Approved', '([ApprovalLevel] IS NULL AND [ApprovalRequestedByUserID] IS NULL OR [ApprovalLevel] IS NOT NULL AND [ApprovalRequestedByUserID] IS NOT NULL)', 'public ValidateApprovalLevelAndRequestedByUserID(result: ValidationResult): void {
        const hasApprovalLevel = this.ApprovalLevel != null && this.ApprovalLevel.trim().length > 0;
        const hasApprovalRequestedByUserID = this.ApprovalRequestedByUserID != null;
        
        if (hasApprovalLevel !== hasApprovalRequestedByUserID) {
        result.Errors.push(new ValidationErrorInfo(
        "ApprovalLevel",
        "Approval Level and Approval Requested By User must both be set or both be empty.",
        this.ApprovalLevel,
        ValidationErrorType.Failure
        ));
        }
        }', 'Approval level and the user requesting approval must either both be provided or both be left blank.', 'ValidateApprovalLevelAndRequestedByUserID', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762');
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."GeneratedCode" WHERE "CategoryID" = (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators') AND "LinkedEntityID" = 'E0238F34-2837-EF11-86D4-6045BDEE16E6' AND "LinkedRecordPrimaryKey" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'ValidateApprovalStatus'
    ) THEN
        INSERT INTO ${mjSchema}."GeneratedCode" ("ID", "CategoryID", "GeneratedByModelID", "GeneratedAt", "Language", "Status", "Source", "Code", "Description", "Name", "LinkedEntityID", "LinkedRecordPrimaryKey")
        VALUES ('57a112c3-ac47-4eda-b101-a4ef7c0ce962', (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators'), '4B500A24-0259-4EFF-9E34-24E9F5EC9DAB', NOW(), 'TypeScript', 'Approved', '([ApprovedAt] IS NULL AND [ApprovedByUserID] IS NULL OR [ApprovedAt] IS NOT NULL AND [ApprovedByUserID] IS NOT NULL AND [ApprovalLevel] IS NOT NULL)', 'public ValidateApprovalStatus(result: ValidationResult) {
        const isUnapproved = this.ApprovedAt == null && this.ApprovedByUserID == null;
        const isFullyApproved = this.ApprovedAt != null && this.ApprovedByUserID != null && this.ApprovalLevel != null && this.ApprovalLevel.trim().length > 0;
        
        if (!isUnapproved && !isFullyApproved) {
        result.Errors.push(new ValidationErrorInfo(
        "ApprovedAt",
        "Approval information must either be completely blank or fully populated with approval date, approver, and approval level.",
        this.ApprovedAt,
        ValidationErrorType.Failure
        ));
        }
        }', 'An entry must either have no approval details (both approval date and approver are empty) or be fully approved with an approval date, approver, and approval level all provided.', 'ValidateApprovalStatus', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762');
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."GeneratedCode" WHERE "CategoryID" = (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators') AND "LinkedEntityID" = 'E0238F34-2837-EF11-86D4-6045BDEE16E6' AND "LinkedRecordPrimaryKey" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'ValidateApprovedAtRequiredWhenApprovalLevelAndBatchSet'
    ) THEN
        INSERT INTO ${mjSchema}."GeneratedCode" ("ID", "CategoryID", "GeneratedByModelID", "GeneratedAt", "Language", "Status", "Source", "Code", "Description", "Name", "LinkedEntityID", "LinkedRecordPrimaryKey")
        VALUES ('58cac3b9-316f-4e04-896d-0c88ffb2c8fe', (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators'), '4B500A24-0259-4EFF-9E34-24E9F5EC9DAB', NOW(), 'TypeScript', 'Approved', '([ApprovalLevel] IS NULL OR [ApprovedAt] IS NOT NULL OR [JournalEntryBatchID] IS NULL)', 'public ValidateApprovedAtRequiredWhenApprovalLevelAndBatchSet(result: ValidationResult) {
        if (this.ApprovalLevel != null && this.JournalEntryBatchID != null && this.ApprovedAt == null) {
        result.Errors.push(new ValidationErrorInfo(
        "ApprovedAt",
        "An approval date is required for batched journal entries that have an approval level assigned.",
        this.ApprovedAt,
        ValidationErrorType.Failure
        ));
        }
        }', 'Journal entries that are assigned to a batch and have an approval level specified must have an approval date recorded.', 'ValidateApprovedAtRequiredWhenApprovalLevelAndBatchSet', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762');
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."GeneratedCode" WHERE "CategoryID" = (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators') AND "LinkedEntityID" = 'E0238F34-2837-EF11-86D4-6045BDEE16E6' AND "LinkedRecordPrimaryKey" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'ValidateStatusOrJournalEntryBatchIDRequired'
    ) THEN
        INSERT INTO ${mjSchema}."GeneratedCode" ("ID", "CategoryID", "GeneratedByModelID", "GeneratedAt", "Language", "Status", "Source", "Code", "Description", "Name", "LinkedEntityID", "LinkedRecordPrimaryKey")
        VALUES ('6c931a59-5138-4afa-93aa-0c7954617072', (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators'), '4B500A24-0259-4EFF-9E34-24E9F5EC9DAB', NOW(), 'TypeScript', 'Approved', '([Status]=''Voided'' OR [Status]=''Pending'' OR [JournalEntryBatchID] IS NOT NULL)', 'public ValidateStatusOrJournalEntryBatchIDRequired(result: ValidationResult): void {
        if (this.Status !== ''Voided'' && this.Status !== ''Pending'' && this.JournalEntryBatchID == null) {
        result.Errors.push(new ValidationErrorInfo(
        "JournalEntryBatchID",
        "A Journal Entry Batch must be assigned unless the status is ''Pending'' or ''Voided''.",
        this.JournalEntryBatchID,
        ValidationErrorType.Failure
        ));
        }
        }', 'Journal entries must belong to a journal entry batch unless their status is Pending or Voided.', 'ValidateStatusOrJournalEntryBatchIDRequired', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762');
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."GeneratedCode" WHERE "CategoryID" = (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators') AND "LinkedEntityID" = 'E0238F34-2837-EF11-86D4-6045BDEE16E6' AND "LinkedRecordPrimaryKey" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'ValidateStatusVoidDetails'
    ) THEN
        INSERT INTO ${mjSchema}."GeneratedCode" ("ID", "CategoryID", "GeneratedByModelID", "GeneratedAt", "Language", "Status", "Source", "Code", "Description", "Name", "LinkedEntityID", "LinkedRecordPrimaryKey")
        VALUES ('8202f69f-1f68-4cee-9717-8b724d8cd077', (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators'), '4B500A24-0259-4EFF-9E34-24E9F5EC9DAB', NOW(), 'TypeScript', 'Approved', '([Status]=''Voided'' AND [VoidReason] IS NOT NULL AND LENGTH(Trim([VoidReason]))>(0) AND [VoidedAt] IS NOT NULL AND [VoidedByUserID] IS NOT NULL OR [Status]<>''Voided'' AND [VoidReason] IS NULL AND [VoidedAt] IS NULL AND [VoidedByUserID] IS NULL)', 'public ValidateStatusVoidDetails(result: ValidationResult): void {
        const isVoided = this.Status === ''Voided'';
        if (isVoided) {
        const hasReason = this.VoidReason != null && this.VoidReason.trim().length > 0;
        const hasVoidedAt = this.VoidedAt != null;
        const hasVoidedByUser = this.VoidedByUserID != null;
        if (!hasReason || !hasVoidedAt || !hasVoidedByUser) {
        result.Errors.push(new ValidationErrorInfo(
        ''Status'',
        ''When status is Voided, VoidReason, VoidedAt, and VoidedByUserID are all required.'',
        this.Status,
        ValidationErrorType.Failure
        ));
        }
        } else {
        const hasReason = this.VoidReason != null;
        const hasVoidedAt = this.VoidedAt != null;
        const hasVoidedByUser = this.VoidedByUserID != null;
        if (hasReason || hasVoidedAt || hasVoidedByUser) {
        result.Errors.push(new ValidationErrorInfo(
        ''Status'',
        ''When status is not Voided, VoidReason, VoidedAt, and VoidedByUserID must be empty.'',
        this.Status,
        ValidationErrorType.Failure
        ));
        }
        }
        }', 'Voided records must have a void reason, voided timestamp, and the user who voided them specified. When the status is not voided, all void details must be empty.', 'ValidateStatusVoidDetails', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762');
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."GeneratedCode" WHERE "CategoryID" = (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators') AND "LinkedEntityID" = 'E0238F34-2837-EF11-86D4-6045BDEE16E6' AND "LinkedRecordPrimaryKey" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND "Name" = 'ValidateStatusVoidedJournalEntryBatch'
    ) THEN
        INSERT INTO ${mjSchema}."GeneratedCode" ("ID", "CategoryID", "GeneratedByModelID", "GeneratedAt", "Language", "Status", "Source", "Code", "Description", "Name", "LinkedEntityID", "LinkedRecordPrimaryKey")
        VALUES ('0e97f7c2-8edc-451f-8483-34f30e5cf88b', (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators'), '4B500A24-0259-4EFF-9E34-24E9F5EC9DAB', NOW(), 'TypeScript', 'Approved', '([Status]<>''Voided'' OR [JournalEntryBatchID] IS NULL)', 'public ValidateStatusVoidedJournalEntryBatch(result: ValidationResult): void {
        if (this.Status === ''Voided'' && this.JournalEntryBatchID != null) {
        result.Errors.push(new ValidationErrorInfo(
        "JournalEntryBatchID",
        "A voided journal entry cannot be associated with a journal entry batch.",
        this.JournalEntryBatchID,
        ValidationErrorType.Failure
        ));
        }
        }', 'Voided journal entries cannot be assigned to a journal entry batch.', 'ValidateStatusVoidedJournalEntryBatch', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762');
    END IF;
END $$;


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
/* SQL text to insert 11 new entity field(s) */


-- ===================== Comments =====================

COMMENT ON COLUMN "__mj_BizAppsAccounting"."JournalEntry"."Status" IS 'Lifecycle state: Pending | Batched | GLPosted | Voided (BA-D6). Locked after Batched; only GLPosted transition and GL-roundtrip fields may change. Voided is terminal and reached only from Pending in no batch: the entry never reaches a batch, the ERP or a balance, and it and its lines are frozen.';

COMMENT ON COLUMN "__mj_BizAppsAccounting"."JournalEntry"."VoidReason" IS 'Why this entry was voided instead of posted. Required when Status = Voided and empty otherwise (CK_JournalEntry_VoidAudit).';

COMMENT ON COLUMN "__mj_BizAppsAccounting"."JournalEntry"."VoidedAt" IS 'When the entry was voided. Required when Status = Voided and empty otherwise.';

COMMENT ON COLUMN "__mj_BizAppsAccounting"."JournalEntry"."VoidedByUserID" IS 'User who voided the entry. Required when Status = Voided and empty otherwise.';


-- ===================== Other =====================

-- =============================================================================
-- CODEGEN OUTPUT — GENERATED CODE BELOW THIS LINE. DO NOT EDIT BY HAND.
-- =============================================================================

/* Seed Hierarchy.IsHierarchy on legacy self-referencing FK MJ_BizApps_Accounting: Journal Entries.ReversedByJournalEntryID */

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
