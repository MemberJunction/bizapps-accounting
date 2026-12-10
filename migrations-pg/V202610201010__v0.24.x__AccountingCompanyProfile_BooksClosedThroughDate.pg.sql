-- ============================================================================
-- MemberJunction PostgreSQL Migration
-- Converted from SQL Server using TypeScript conversion pipeline
-- Hand-finished: restored spCreateAccountingCompanyProfile / spUpdateAccountingCompanyProfile
-- after CASCADE view rebuild, and normalized schema references to lowercase __mj_bizappsaccounting.
-- ============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Schema
--
-- The schema name is emitted UNQUOTED in lowercase (__mj_bizappsaccounting), matching
-- Skyway's defaultSchema and other BizApps PostgreSQL schemas so DDL, views, functions,
-- grants, and migration history all live in the same lowercase schema. The converter emits it unquoted, so the
-- quotes are added after conversion (see migrations-pg/README.md).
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
-- Migration: V202610201010__v0.24.x__AccountingCompanyProfile_BooksClosedThroughDate.sql
-- Description: a per-company books-closed-through date. Finance sets it when a
--              month-end close finishes.
-- =============================================================================
--
-- WHY
--
-- The ledger has no record of which months finance has closed in the ERP. Code
-- that needed one inferred it from posted journal-entry batches, and once
-- batches are built daily every month looks closed from its first day. The ERP
-- still refuses a posting date it has closed, but only after a batch is sent,
-- so a correction dated into a closed month fails late and someone has to work
-- out why.
--
-- WHAT CHANGES
--
-- AccountingCompanyProfile.BooksClosedThroughDate (DATE, nullable): the last
-- day of the latest month finance has closed for this company. A date on or
-- before it is in a closed month. NULL means nothing is closed. Existing
-- profiles read NULL, so nothing changes until finance sets a date. Reopening a
-- month means moving the date back.
--
-- It is a date, not a period table: the ERP stays the owner of periods, and
-- this records only how far finance has closed them.
--
-- DETERMINISTIC, NOT IDEMPOTENT: this runs once, in order, against a database
-- that has the prior migrations.
-- =============================================================================

ALTER TABLE __mj_bizappsaccounting."AccountingCompanyProfile"
 ADD COLUMN IF NOT EXISTS "BooksClosedThroughDate" DATE NULL;

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_AccountingCompanyProfile_FunctionalCu_98e9c0ae" ON __mj_bizappsaccounting."AccountingCompanyProfile" ("FunctionalCurrencyCode");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_AccountingCompanyProfile_ReportingCurrencyCode" ON __mj_bizappsaccounting."AccountingCompanyProfile" ("ReportingCurrencyCode");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_AccountingCompanyProfile_ParentAccoun_010bb056" ON __mj_bizappsaccounting."AccountingCompanyProfile" ("ParentAccountingCompanyID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_AccountingCompanyProfile_ApprovalCFOUserID" ON __mj_bizappsaccounting."AccountingCompanyProfile" ("ApprovalCFOUserID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_AccountingCompanyProfile_ManualJourna_ac02941c" ON __mj_bizappsaccounting."AccountingCompanyProfile" ("ManualJournalEntryApproverRoleID");


-- ===================== Helper Functions (fn*) =====================

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."fnAccountingCompanyProfileParentAccountingCompanyID_GetHierarchyMeta"
(
    p_RecordID UUID,
    p_ParentID UUID
)
RETURNS TABLE("RootID" UUID, "Depth" INTEGER, "Path" TEXT, "IsLeaf" BOOLEAN, "ChildCount" INTEGER)
LANGUAGE sql
STABLE
AS $$
WITH RECURSIVE CTE_Ancestors AS (
        SELECT
            "ID",
            "ParentAccountingCompanyID",
            0 AS "Depth",
            CAST('/' || CAST("ID" AS VARCHAR(36)) || '/' AS TEXT) AS "Path"
        FROM
            __mj_bizappsaccounting."AccountingCompanyProfile"
        WHERE
            "ID" = p_RecordID

        UNION ALL

        SELECT
            p."ID",
            p."ParentAccountingCompanyID",
            c."Depth" + 1 AS "Depth",
            CAST('/' || CAST(p."ID" AS VARCHAR(36)) || c."Path" AS TEXT) AS "Path"
        FROM
            __mj_bizappsaccounting."AccountingCompanyProfile" p
        INNER JOIN
            CTE_Ancestors c ON p."ID" = c."ParentAccountingCompanyID"
        WHERE
            c."Depth" < 100
    )
    SELECT         a."ID" AS "RootID",
        (SELECT MAX("Depth") FROM CTE_Ancestors) AS "Depth",
        (SELECT "Path" FROM CTE_Ancestors ORDER BY "Depth" DESC
LIMIT 1) AS "Path",
        CAST(CASE WHEN EXISTS (SELECT 1 FROM __mj_bizappsaccounting."AccountingCompanyProfile" WHERE "ParentAccountingCompanyID" = p_RecordID) THEN 0 ELSE 1 END AS BOOLEAN) AS "IsLeaf",
        CAST((SELECT COUNT(1) FROM __mj_bizappsaccounting."AccountingCompanyProfile" WHERE "ParentAccountingCompanyID" = p_RecordID) AS INTEGER) AS "ChildCount"
    FROM
        CTE_Ancestors a
    WHERE
        a."ParentAccountingCompanyID" IS NULL OR p_ParentID IS NULL
    ORDER BY
        a."Depth" DESC

LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."fnAccountingCompanyProfileParentAccountingCompanyID_GetDescendants"
(
    p_RootID UUID,
    p_MaxDepth INTEGER DEFAULT NULL
)
RETURNS TABLE("ID" UUID, "Depth" INTEGER, "Path" TEXT, "IsLeaf" BOOLEAN, "ChildCount" INTEGER)
LANGUAGE sql
STABLE
AS $$
WITH RECURSIVE CTE_Descendants AS (
        SELECT
            "ID",
            "ParentAccountingCompanyID",
            0 AS "RelativeDepth",
            CAST('/' || CAST("ID" AS VARCHAR(36)) || '/' AS TEXT) AS "Path"
        FROM
            __mj_bizappsaccounting."AccountingCompanyProfile"
        WHERE
            "ID" = p_RootID

        UNION ALL

        SELECT
            c."ID",
            c."ParentAccountingCompanyID",
            p."RelativeDepth" + 1 AS "RelativeDepth",
            CAST(p."Path" || CAST(c."ID" AS VARCHAR(36)) || '/' AS TEXT) AS "Path"
        FROM
            __mj_bizappsaccounting."AccountingCompanyProfile" c
        INNER JOIN
            CTE_Descendants p ON c."ParentAccountingCompanyID" = p."ID"
        WHERE
            (p_MaxDepth IS NULL OR p."RelativeDepth" < p_MaxDepth)
            AND p."RelativeDepth" < 100
    )
    SELECT
        d."ID" AS "ID",
        d."RelativeDepth" AS "Depth",
        d."Path",
        CAST(CASE WHEN EXISTS (SELECT 1 FROM __mj_bizappsaccounting."AccountingCompanyProfile" WHERE "ParentAccountingCompanyID" = d."ID") THEN 0 ELSE 1 END AS BOOLEAN) AS "IsLeaf",
        CAST((SELECT COUNT(1) FROM __mj_bizappsaccounting."AccountingCompanyProfile" WHERE "ParentAccountingCompanyID" = d."ID") AS INTEGER) AS "ChildCount"
    FROM
        CTE_Descendants d;
$$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."fnAccountingCompanyProfileParentAccountingCompanyID_GetAncestors"
(
    p_RecordID UUID
)
RETURNS TABLE("ID" UUID, "LevelUp" INTEGER, "Path" TEXT)
LANGUAGE sql
STABLE
AS $$
WITH RECURSIVE CTE_Ancestors AS (
        SELECT
            "ID",
            "ParentAccountingCompanyID",
            0 AS "LevelUp",
            CAST('/' || CAST("ID" AS VARCHAR(36)) || '/' AS TEXT) AS "Path"
        FROM
            __mj_bizappsaccounting."AccountingCompanyProfile"
        WHERE
            "ID" = p_RecordID

        UNION ALL

        SELECT
            p."ID",
            p."ParentAccountingCompanyID",
            c."LevelUp" + 1 AS "LevelUp",
            CAST('/' || CAST(p."ID" AS VARCHAR(36)) || c."Path" AS TEXT) AS "Path"
        FROM
            __mj_bizappsaccounting."AccountingCompanyProfile" p
        INNER JOIN
            CTE_Ancestors c ON p."ID" = c."ParentAccountingCompanyID"
        WHERE
            c."LevelUp" < 100
    )
    SELECT
        a."ID" AS "ID",
        a."LevelUp",
        a."Path"
    FROM
        CTE_Ancestors a;
$$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."fnAccountingCompanyProfileParentAccountingCompanyID_GetRootID"
(
    p_RecordID UUID,
    p_ParentID UUID
)
RETURNS TABLE("RootID" UUID)
LANGUAGE sql
STABLE
AS $$
WITH RECURSIVE CTE_RootParent AS (
        SELECT
            "ID",
            "ParentAccountingCompanyID",
            "ID" AS "RootParentID",
            0 AS "Depth"
        FROM
            __mj_bizappsaccounting."AccountingCompanyProfile"
        WHERE
            "ID" = COALESCE(p_ParentID, p_RecordID)

        UNION ALL

        SELECT
            c."ID",
            c."ParentAccountingCompanyID",
            c."ID" AS "RootParentID",
            p."Depth" + 1 AS "Depth"
        FROM
            __mj_bizappsaccounting."AccountingCompanyProfile" c
        INNER JOIN
            CTE_RootParent p ON c."ID" = p."ParentAccountingCompanyID"
        WHERE
            p."Depth" < 100
    )
    SELECT         "RootParentID" AS "RootID"
    FROM
        CTE_RootParent
    WHERE
        "ParentAccountingCompanyID" IS NULL
    ORDER BY
        "RootParentID"

LIMIT 1;
$$;

-- ===================== Views =====================

DO $do$
DECLARE
  v_target_schema CONSTANT TEXT := '__mj_bizappsaccounting';
  v_target_name CONSTANT TEXT := 'vwAccountingCompanyProfiles';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW __mj_bizappsaccounting."vwAccountingCompanyProfiles"
AS SELECT
    a.*,
    ${mjSchema}_isa_p1."Name",
    ${mjSchema}_isa_p1."Description",
    ${mjSchema}_isa_p1."Website",
    ${mjSchema}_isa_p1."LogoURL",
    ${mjSchema}_isa_p1."Domain",
    "mjBizAppsAccountingCurrency_FunctionalCurrencyCode"."Name" AS "FunctionalCurrencyCode_Virtual",
    "mjBizAppsAccountingCurrency_ReportingCurrencyCode"."Name" AS "ReportingCurrencyCode_Virtual",
    "MJUser_ApprovalCFOUserID"."Name" AS "ApprovalCFOUser",
    "MJRole_ManualJournalEntryApproverRoleID"."Name" AS "ManualJournalEntryApproverRole",
    ${mjSchema}_rgc."Latitude" AS "${mjSchema}_Latitude",
    ${mjSchema}_rgc."Longitude" AS "${mjSchema}_Longitude",
    "hier_ParentAccountingCompanyID"."RootID" AS "RootParentAccountingCompanyID",
    "hier_ParentAccountingCompanyID"."Depth" AS "ParentAccountingCompanyIDDepth",
    "hier_ParentAccountingCompanyID"."Path" AS "ParentAccountingCompanyIDPath",
    "hier_ParentAccountingCompanyID"."IsLeaf" AS "ParentAccountingCompanyIDIsLeaf",
    "hier_ParentAccountingCompanyID"."ChildCount" AS "ParentAccountingCompanyIDChildCount"
FROM
    __mj_bizappsaccounting."AccountingCompanyProfile" AS a
INNER JOIN
    ${mjSchema}."Company" AS ${mjSchema}_isa_p1
  ON
    a."ID" = ${mjSchema}_isa_p1."ID"
INNER JOIN
    __mj_bizappsaccounting."Currency" AS "mjBizAppsAccountingCurrency_FunctionalCurrencyCode"
  ON
    a."FunctionalCurrencyCode" = "mjBizAppsAccountingCurrency_FunctionalCurrencyCode"."Code"
LEFT OUTER JOIN
    __mj_bizappsaccounting."Currency" AS "mjBizAppsAccountingCurrency_ReportingCurrencyCode"
  ON
    a."ReportingCurrencyCode" = "mjBizAppsAccountingCurrency_ReportingCurrencyCode"."Code"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_ApprovalCFOUserID"
  ON
    a."ApprovalCFOUserID" = "MJUser_ApprovalCFOUserID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."Role" AS "MJRole_ManualJournalEntryApproverRoleID"
  ON
    a."ManualJournalEntryApproverRoleID" = "MJRole_ManualJournalEntryApproverRoleID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."vwRecordGeoCodes" AS ${mjSchema}_rgc
  ON
    ${mjSchema}_rgc."EntityID" = '3E551198-AB66-478E-BEB6-C34EDBE242EC'
    AND ${mjSchema}_rgc."RecordID" = CAST(a."ID" AS VARCHAR(450))
    AND ${mjSchema}_rgc."LocationType" = 'Primary'
LEFT JOIN LATERAL (SELECT * FROM __mj_bizappsaccounting."fnAccountingCompanyProfileParentAccountingCompanyID_GetHierarchyMeta"(a."ID", a."ParentAccountingCompanyID")) AS "hier_ParentAccountingCompanyID"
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

-- SKIPPED: procedure (auto-conversion not supported)
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spCreateAccountingCompanyProfile]
--     @ID UUID = NULL,
--     @EntityType VARCHAR(30) = NULL,
--     @LegalStructureType_Clear bit = 0,
--     @LegalStru...

-- SKIPPED: procedure (auto-conversion not supported)
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spUpdateAccountingCompanyProfile]
--     @ID UUID,
--     @EntityType VARCHAR(30) = NULL,
--     @LegalStructureType_Clear bit = 0,
--     @LegalStructureTy...

-- SKIPPED: procedure (auto-conversion not supported)
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spDeleteAccountingCompanyProfile]
--     @ID UUID
-- AS
-- BEGIN
--     SET NOCOUNT ON;
-- 
--     DELETE FROM
--         [__mj_BizAppsAccounting].[AccountingCompanyP...


-- ===================== Triggers =====================

-- SKIPPED: trigger (auto-conversion not supported)
-- CREATE TRIGGER [__mj_BizAppsAccounting].trgUpdateAccountingCompanyProfile
-- ON __mj_bizappsaccounting."AccountingCompanyProfile"
-- AFTER UPDATE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
--     UPDATE
--         [__mj_BizA

-- ===================== Data (INSERT/UPDATE/DELETE) =====================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '7db17bfa-5d46-44c5-b162-565731e35b5d' OR ("EntityID" = '3E551198-AB66-478E-BEB6-C34EDBE242EC' AND "Name" = 'BooksClosedThroughDate')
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
        '7db17bfa-5d46-44c5-b162-565731e35b5d',
        '3E551198-AB66-478E-BEB6-C34EDBE242EC', -- "Entity": "MJ_BizApps_Accounting": "Accounting" "Company" "Profiles"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '3E551198-AB66-478E-BEB6-C34EDBE242EC'),
        'BooksClosedThroughDate',
        'Books Closed Through Date',
        'The last day of the latest month finance has closed for this company. A journal entry batch, progress measurement or correction dated on or before it is in a closed month. NULL means nothing is closed. Set by finance when a close finishes; moving it back reopens a month.',
        'date',
        3,
        10,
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


-- ===================== Grants =====================

DO $$ BEGIN REVOKE SELECT ON __mj_bizappsaccounting."vwAccountingCompanyProfiles" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_bizappsaccounting."vwAccountingCompanyProfiles" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_bizappsaccounting."vwAccountingCompanyProfiles" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_bizappsaccounting."vwAccountingCompanyProfiles" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Base View Permissions SQL for MJ_BizApps_Accounting: Accounting Company Profiles */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Accounting Company Profiles
-- Item: Permissions for vwAccountingCompanyProfiles
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------;

DO $$ BEGIN REVOKE SELECT ON __mj_bizappsaccounting."vwAccountingCompanyProfiles" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_bizappsaccounting."vwAccountingCompanyProfiles" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE SELECT ON __mj_bizappsaccounting."vwAccountingCompanyProfiles" FROM "cdp_UI"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT SELECT ON __mj_bizappsaccounting."vwAccountingCompanyProfiles" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate SQL for MJ_BizApps_Accounting: Accounting Company Profiles */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Accounting Company Profiles
-- Item: spCreateAccountingCompanyProfile
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR AccountingCompanyProfile
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateAccountingCompanyProfile" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateAccountingCompanyProfile" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateAccountingCompanyProfile" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Accounting: Accounting Company Profiles */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateAccountingCompanyProfile" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateAccountingCompanyProfile" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateAccountingCompanyProfile" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spUpdate SQL for MJ_BizApps_Accounting: Accounting Company Profiles */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Accounting Company Profiles
-- Item: spUpdateAccountingCompanyProfile
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR AccountingCompanyProfile
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateAccountingCompanyProfile" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateAccountingCompanyProfile" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateAccountingCompanyProfile" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateAccountingCompanyProfile" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateAccountingCompanyProfile" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateAccountingCompanyProfile" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete SQL for MJ_BizApps_Accounting: Accounting Company Profiles */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Accounting Company Profiles
-- Item: spDeleteAccountingCompanyProfile
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR AccountingCompanyProfile
------------------------------------------------------------;

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteAccountingCompanyProfile" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteAccountingCompanyProfile" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteAccountingCompanyProfile" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete Permissions for MJ_BizApps_Accounting: Accounting Company Profiles */

DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteAccountingCompanyProfile" FROM "cdp_Developer"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN REVOKE EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteAccountingCompanyProfile" FROM "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteAccountingCompanyProfile" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* SQL text to update existing entity fields from schema (1 scoped entities) */


-- ===================== Comments =====================

COMMENT ON COLUMN __mj_bizappsaccounting."AccountingCompanyProfile"."BooksClosedThroughDate" IS 'The last day of the latest month finance has closed for this company. A journal entry batch, progress measurement or correction dated on or before it is in a closed month. NULL means nothing is closed. Set by finance when a close finishes; moving it back reopens a month.';


-- ===================== Other =====================

-- =============================================================================
-- CODEGEN OUTPUT — GENERATED CODE BELOW THIS LINE. DO NOT EDIT BY HAND.
-- =============================================================================

/* SQL text to update existing entities from schema */

/* spUpdate Permissions for MJ_BizApps_Accounting: Accounting Company Profiles */


-- ============================================================
-- Restore CRUD functions dropped by CASCADE view rebuild above
-- ============================================================

DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT p.oid::regprocedure AS sig
             FROM pg_proc p
             JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE p.proname = 'spCreateAccountingCompanyProfile'
               AND n.nspname = '__mj_bizappsaccounting'
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."spCreateAccountingCompanyProfile"(
    p_id uuid DEFAULT NULL,
    p_entitytype character varying(30) DEFAULT NULL,
    p_legalstructuretype_clear BOOLEAN DEFAULT FALSE,
    p_legalstructuretype character varying(30) DEFAULT NULL,
    p_incorporationdate_clear BOOLEAN DEFAULT FALSE,
    p_incorporationdate date DEFAULT NULL,
    p_jurisdictioncountry_clear BOOLEAN DEFAULT FALSE,
    p_jurisdictioncountry character(2) DEFAULT NULL,
    p_jurisdictionregion_clear BOOLEAN DEFAULT FALSE,
    p_jurisdictionregion character varying(50) DEFAULT NULL,
    p_federaltaxid_clear BOOLEAN DEFAULT FALSE,
    p_federaltaxid character varying(40) DEFAULT NULL,
    p_operatingtimezone_clear BOOLEAN DEFAULT FALSE,
    p_operatingtimezone character varying(60) DEFAULT NULL,
    p_companycode character varying(20) DEFAULT NULL,
    p_functionalcurrencycode character(3) DEFAULT NULL,
    p_reportingcurrencycode_clear BOOLEAN DEFAULT FALSE,
    p_reportingcurrencycode character(3) DEFAULT NULL,
    p_fiscalyearstartmonth smallint DEFAULT NULL,
    p_fiscalyearstartday smallint DEFAULT NULL,
    p_parentaccountingcompanyid_clear BOOLEAN DEFAULT FALSE,
    p_parentaccountingcompanyid uuid DEFAULT NULL,
    p_approvalcfouserid_clear BOOLEAN DEFAULT FALSE,
    p_approvalcfouserid uuid DEFAULT NULL,
    p_isactive boolean DEFAULT NULL,
    p_postingstartdate_clear BOOLEAN DEFAULT FALSE,
    p_postingstartdate date DEFAULT NULL,
    p_manualjournalentryapprovalthreshold_clear BOOLEAN DEFAULT FALSE,
    p_manualjournalentryapprovalthreshold numeric(19,4) DEFAULT NULL,
    p_manualjournalentryapproverroleid_clear BOOLEAN DEFAULT FALSE,
    p_manualjournalentryapproverroleid uuid DEFAULT NULL,
    p_booksclosedthroughdate_clear BOOLEAN DEFAULT FALSE,
    p_booksclosedthroughdate date DEFAULT NULL
) RETURNS SETOF __mj_bizappsaccounting."vwAccountingCompanyProfiles" AS $$
DECLARE
    v_new_id UUID := COALESCE(p_id, gen_random_uuid());
BEGIN
    INSERT INTO __mj_bizappsaccounting."AccountingCompanyProfile" (
        "ID", "EntityType", "LegalStructureType", "IncorporationDate", "JurisdictionCountry", "JurisdictionRegion", "FederalTaxID", "OperatingTimeZone", "CompanyCode", "FunctionalCurrencyCode", "ReportingCurrencyCode", "FiscalYearStartMonth", "FiscalYearStartDay", "ParentAccountingCompanyID", "ApprovalCFOUserID", "IsActive", "PostingStartDate", "ManualJournalEntryApprovalThreshold", "ManualJournalEntryApproverRoleID", "BooksClosedThroughDate"
    ) VALUES (
        v_new_id,
        COALESCE(p_entitytype, 'Subsidiary'::character varying),
        CASE WHEN p_legalstructuretype_clear THEN NULL ELSE p_legalstructuretype END,
        CASE WHEN p_incorporationdate_clear THEN NULL ELSE p_incorporationdate END,
        CASE WHEN p_jurisdictioncountry_clear THEN NULL ELSE p_jurisdictioncountry END,
        CASE WHEN p_jurisdictionregion_clear THEN NULL ELSE p_jurisdictionregion END,
        CASE WHEN p_federaltaxid_clear THEN NULL ELSE p_federaltaxid END,
        CASE WHEN p_operatingtimezone_clear THEN NULL ELSE p_operatingtimezone END,
        p_companycode,
        p_functionalcurrencycode,
        CASE WHEN p_reportingcurrencycode_clear THEN NULL ELSE p_reportingcurrencycode END,
        COALESCE(p_fiscalyearstartmonth, 1),
        COALESCE(p_fiscalyearstartday, 1),
        CASE WHEN p_parentaccountingcompanyid_clear THEN NULL ELSE p_parentaccountingcompanyid END,
        CASE WHEN p_approvalcfouserid_clear THEN NULL ELSE p_approvalcfouserid END,
        COALESCE(p_isactive, true),
        CASE WHEN p_postingstartdate_clear THEN NULL ELSE p_postingstartdate END,
        CASE WHEN p_manualjournalentryapprovalthreshold_clear THEN NULL ELSE p_manualjournalentryapprovalthreshold END,
        CASE WHEN p_manualjournalentryapproverroleid_clear THEN NULL ELSE p_manualjournalentryapproverroleid END,
        CASE WHEN p_booksclosedthroughdate_clear THEN NULL ELSE p_booksclosedthroughdate END
    );

    RETURN QUERY
    SELECT * FROM __mj_bizappsaccounting."vwAccountingCompanyProfiles"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateAccountingCompanyProfile" TO "cdp_Developer", "cdp_Integration";

DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT p.oid::regprocedure AS sig
             FROM pg_proc p
             JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE p.proname = 'spUpdateAccountingCompanyProfile'
               AND n.nspname = '__mj_bizappsaccounting'
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."spUpdateAccountingCompanyProfile"(
    p_id uuid,
    p_entitytype character varying(30) DEFAULT NULL,
    p_legalstructuretype_clear BOOLEAN DEFAULT FALSE,
    p_legalstructuretype character varying(30) DEFAULT NULL,
    p_incorporationdate_clear BOOLEAN DEFAULT FALSE,
    p_incorporationdate date DEFAULT NULL,
    p_jurisdictioncountry_clear BOOLEAN DEFAULT FALSE,
    p_jurisdictioncountry character(2) DEFAULT NULL,
    p_jurisdictionregion_clear BOOLEAN DEFAULT FALSE,
    p_jurisdictionregion character varying(50) DEFAULT NULL,
    p_federaltaxid_clear BOOLEAN DEFAULT FALSE,
    p_federaltaxid character varying(40) DEFAULT NULL,
    p_operatingtimezone_clear BOOLEAN DEFAULT FALSE,
    p_operatingtimezone character varying(60) DEFAULT NULL,
    p_companycode character varying(20) DEFAULT NULL,
    p_functionalcurrencycode character(3) DEFAULT NULL,
    p_reportingcurrencycode_clear BOOLEAN DEFAULT FALSE,
    p_reportingcurrencycode character(3) DEFAULT NULL,
    p_fiscalyearstartmonth smallint DEFAULT NULL,
    p_fiscalyearstartday smallint DEFAULT NULL,
    p_parentaccountingcompanyid_clear BOOLEAN DEFAULT FALSE,
    p_parentaccountingcompanyid uuid DEFAULT NULL,
    p_approvalcfouserid_clear BOOLEAN DEFAULT FALSE,
    p_approvalcfouserid uuid DEFAULT NULL,
    p_isactive boolean DEFAULT NULL,
    p_postingstartdate_clear BOOLEAN DEFAULT FALSE,
    p_postingstartdate date DEFAULT NULL,
    p_manualjournalentryapprovalthreshold_clear BOOLEAN DEFAULT FALSE,
    p_manualjournalentryapprovalthreshold numeric(19,4) DEFAULT NULL,
    p_manualjournalentryapproverroleid_clear BOOLEAN DEFAULT FALSE,
    p_manualjournalentryapproverroleid uuid DEFAULT NULL,
    p_booksclosedthroughdate_clear BOOLEAN DEFAULT FALSE,
    p_booksclosedthroughdate date DEFAULT NULL
) RETURNS SETOF __mj_bizappsaccounting."vwAccountingCompanyProfiles" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE __mj_bizappsaccounting."AccountingCompanyProfile"
    SET
        "EntityType" = COALESCE(p_entitytype, "EntityType"),
        "LegalStructureType" = CASE WHEN p_legalstructuretype_clear THEN NULL ELSE COALESCE(p_legalstructuretype, "LegalStructureType") END,
        "IncorporationDate" = CASE WHEN p_incorporationdate_clear THEN NULL ELSE COALESCE(p_incorporationdate, "IncorporationDate") END,
        "JurisdictionCountry" = CASE WHEN p_jurisdictioncountry_clear THEN NULL ELSE COALESCE(p_jurisdictioncountry, "JurisdictionCountry") END,
        "JurisdictionRegion" = CASE WHEN p_jurisdictionregion_clear THEN NULL ELSE COALESCE(p_jurisdictionregion, "JurisdictionRegion") END,
        "FederalTaxID" = CASE WHEN p_federaltaxid_clear THEN NULL ELSE COALESCE(p_federaltaxid, "FederalTaxID") END,
        "OperatingTimeZone" = CASE WHEN p_operatingtimezone_clear THEN NULL ELSE COALESCE(p_operatingtimezone, "OperatingTimeZone") END,
        "CompanyCode" = COALESCE(p_companycode, "CompanyCode"),
        "FunctionalCurrencyCode" = COALESCE(p_functionalcurrencycode, "FunctionalCurrencyCode"),
        "ReportingCurrencyCode" = CASE WHEN p_reportingcurrencycode_clear THEN NULL ELSE COALESCE(p_reportingcurrencycode, "ReportingCurrencyCode") END,
        "FiscalYearStartMonth" = COALESCE(p_fiscalyearstartmonth, "FiscalYearStartMonth"),
        "FiscalYearStartDay" = COALESCE(p_fiscalyearstartday, "FiscalYearStartDay"),
        "ParentAccountingCompanyID" = CASE WHEN p_parentaccountingcompanyid_clear THEN NULL ELSE COALESCE(p_parentaccountingcompanyid, "ParentAccountingCompanyID") END,
        "ApprovalCFOUserID" = CASE WHEN p_approvalcfouserid_clear THEN NULL ELSE COALESCE(p_approvalcfouserid, "ApprovalCFOUserID") END,
        "IsActive" = COALESCE(p_isactive, "IsActive"),
        "PostingStartDate" = CASE WHEN p_postingstartdate_clear THEN NULL ELSE COALESCE(p_postingstartdate, "PostingStartDate") END,
        "ManualJournalEntryApprovalThreshold" = CASE WHEN p_manualjournalentryapprovalthreshold_clear THEN NULL ELSE COALESCE(p_manualjournalentryapprovalthreshold, "ManualJournalEntryApprovalThreshold") END,
        "ManualJournalEntryApproverRoleID" = CASE WHEN p_manualjournalentryapproverroleid_clear THEN NULL ELSE COALESCE(p_manualjournalentryapproverroleid, "ManualJournalEntryApproverRoleID") END,
        "BooksClosedThroughDate" = CASE WHEN p_booksclosedthroughdate_clear THEN NULL ELSE COALESCE(p_booksclosedthroughdate, "BooksClosedThroughDate") END
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;
    IF v_updated_count = 0 THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT * FROM __mj_bizappsaccounting."vwAccountingCompanyProfiles"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateAccountingCompanyProfile" TO "cdp_Developer", "cdp_Integration";

