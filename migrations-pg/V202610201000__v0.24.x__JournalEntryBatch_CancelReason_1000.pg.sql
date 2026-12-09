-- ============================================================================
-- MemberJunction PostgreSQL Migration
-- PostgreSQL counterpart of migrations/V202610201000__v0.24.x__JournalEntryBatch_CancelReason_1000.sql
-- ============================================================================
--
-- CONVERTED, THEN ONE STATEMENT FIXED BY HAND. `mj sql-convert` turns
-- `ALTER COLUMN CancelReason NVARCHAR(1000) NULL` into `DROP NOT NULL` and loses
-- the new length (MemberJunction/MJ#5539). The ALTER below is written by hand as
-- `TYPE VARCHAR(1000)`; everything else is the converter's output. Re-convert
-- once MJ#5539 is fixed, and keep this file only if the output matches.
--

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Schema
--
-- The schema name is quoted so it keeps its case. `mj migrate --schema` (Skyway) and the Open App
-- installer create the schema quoted, and MJ quotes it in runtime SQL. Unquoted, PostgreSQL folds it
-- to __mj_bizappsaccounting, a different and empty schema. The converter emits it unquoted, so the
-- quotes are added after conversion (see migrations-pg/README.md).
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

-- Drop dependent view before altering column type; vwJournalEntryBatches is recreated immediately below.
DROP VIEW IF EXISTS "__mj_BizAppsAccounting"."vwJournalEntryBatches" CASCADE;

ALTER TABLE "__mj_BizAppsAccounting"."JournalEntryBatch"
    ALTER COLUMN "CancelReason" TYPE VARCHAR(1000);


-- ===================== Views =====================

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
    "MJUser_ERPNotPostedConfirmedByUserID"."Name" AS "ERPNotPostedConfirmedByUser",
    "MJUser_SentByUserID"."Name" AS "SentByUser"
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
    ${mjSchema}_BizAppsTasks."Task" AS "mjBizAppsTasksTask_ApprovalTaskID"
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
    j."ERPNotPostedConfirmedByUserID" = "MJUser_ERPNotPostedConfirmedByUserID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_SentByUserID"
  ON
    j."SentByUserID" = "MJUser_SentByUserID"."ID"$vsql$;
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

-- SKIPPED: trigger (auto-conversion not supported)
-- CREATE TRIGGER [__mj_BizAppsAccounting].trgUpdateJournalEntryBatch
-- ON "__mj_BizAppsAccounting"."JournalEntryBatch"
-- AFTER UPDATE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
--     UPDATE
--         "__mj_BizAppsAccounting"

-- ===================== Grants =====================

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
/* SQL text to update existing entity fields from schema */


-- ===================== Other =====================

-- =============================================================================
-- CODEGEN OUTPUT — GENERATED CODE BELOW THIS LINE. DO NOT EDIT BY HAND.
-- =============================================================================


/* SQL text to update existing entities from schema */

/* spUpdate Permissions for MJ_BizApps_Accounting: Journal Entry Batches */


-- ============================================================
-- Restore CRUD functions dropped by CASCADE view rebuild above
-- ============================================================

DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT p.oid::regprocedure AS sig
             FROM pg_proc p
             JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE p.proname = 'spCreateJournalEntryBatch'
               AND n.nspname = '__mj_BizAppsAccounting'
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_BizAppsAccounting"."spCreateJournalEntryBatch"(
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
    p_archivedbyuserid uuid DEFAULT NULL,
    p_cancelreason_clear BOOLEAN DEFAULT FALSE,
    p_cancelreason character varying(1000) DEFAULT NULL,
    p_cancelledat_clear BOOLEAN DEFAULT FALSE,
    p_cancelledat timestamp with time zone DEFAULT NULL,
    p_cancelledbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_cancelledbyuserid uuid DEFAULT NULL,
    p_erpnotpostedconfirmedat_clear BOOLEAN DEFAULT FALSE,
    p_erpnotpostedconfirmedat timestamp with time zone DEFAULT NULL,
    p_erpnotpostedconfirmedbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_erpnotpostedconfirmedbyuserid uuid DEFAULT NULL,
    p_erpnotpostedbasis_clear BOOLEAN DEFAULT FALSE,
    p_erpnotpostedbasis character varying(20) DEFAULT NULL,
    p_approvedcontenthash_clear BOOLEAN DEFAULT FALSE,
    p_approvedcontenthash character varying(64) DEFAULT NULL,
    p_sentbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_sentbyuserid uuid DEFAULT NULL,
    p_sendattemptcount integer DEFAULT NULL,
    p_sealmismatchdetectedat_clear BOOLEAN DEFAULT FALSE,
    p_sealmismatchdetectedat timestamp with time zone DEFAULT NULL
) RETURNS SETOF "__mj_BizAppsAccounting"."vwJournalEntryBatches" AS $$
DECLARE
    v_new_id UUID := COALESCE(p_id, gen_random_uuid());
BEGIN
    INSERT INTO "__mj_BizAppsAccounting"."JournalEntryBatch" (
        "ID", "JournalEntryBatchNumber", "CompanyID", "PostingDate", "SummaryJournalEntryID", "TargetSystem", "BatchedAt", "BatchedByUserID", "Status", "TotalEntries", "TotalDebits", "TotalCredits", "ExternalJournalEntryBatchRef", "ApprovedAt", "ApprovedByUserID", "SentAt", "PostedAt", "ErrorMessage", "ApprovalTaskID", "ApprovalTaskRaisedAt", "ArchiveReason", "ArchivedAt", "ArchivedByUserID", "CancelReason", "CancelledAt", "CancelledByUserID", "ERPNotPostedConfirmedAt", "ERPNotPostedConfirmedByUserID", "ERPNotPostedBasis", "ApprovedContentHash", "SentByUserID", "SendAttemptCount", "SealMismatchDetectedAt"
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
        CASE WHEN p_archivedbyuserid_clear THEN NULL ELSE p_archivedbyuserid END,
        CASE WHEN p_cancelreason_clear THEN NULL ELSE p_cancelreason END,
        CASE WHEN p_cancelledat_clear THEN NULL ELSE p_cancelledat END,
        CASE WHEN p_cancelledbyuserid_clear THEN NULL ELSE p_cancelledbyuserid END,
        CASE WHEN p_erpnotpostedconfirmedat_clear THEN NULL ELSE p_erpnotpostedconfirmedat END,
        CASE WHEN p_erpnotpostedconfirmedbyuserid_clear THEN NULL ELSE p_erpnotpostedconfirmedbyuserid END,
        CASE WHEN p_erpnotpostedbasis_clear THEN NULL ELSE p_erpnotpostedbasis END,
        CASE WHEN p_approvedcontenthash_clear THEN NULL ELSE p_approvedcontenthash END,
        CASE WHEN p_sentbyuserid_clear THEN NULL ELSE p_sentbyuserid END,
        COALESCE(p_sendattemptcount, 0),
        CASE WHEN p_sealmismatchdetectedat_clear THEN NULL ELSE p_sealmismatchdetectedat END
    );

    RETURN QUERY
    SELECT * FROM "__mj_BizAppsAccounting"."vwJournalEntryBatches"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spCreateJournalEntryBatch" TO "cdp_Developer", "cdp_Integration";

DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT p.oid::regprocedure AS sig
             FROM pg_proc p
             JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE p.proname = 'spUpdateJournalEntryBatch'
               AND n.nspname = '__mj_BizAppsAccounting'
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION "__mj_BizAppsAccounting"."spUpdateJournalEntryBatch"(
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
    p_archivedbyuserid uuid DEFAULT NULL,
    p_cancelreason_clear BOOLEAN DEFAULT FALSE,
    p_cancelreason character varying(1000) DEFAULT NULL,
    p_cancelledat_clear BOOLEAN DEFAULT FALSE,
    p_cancelledat timestamp with time zone DEFAULT NULL,
    p_cancelledbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_cancelledbyuserid uuid DEFAULT NULL,
    p_erpnotpostedconfirmedat_clear BOOLEAN DEFAULT FALSE,
    p_erpnotpostedconfirmedat timestamp with time zone DEFAULT NULL,
    p_erpnotpostedconfirmedbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_erpnotpostedconfirmedbyuserid uuid DEFAULT NULL,
    p_erpnotpostedbasis_clear BOOLEAN DEFAULT FALSE,
    p_erpnotpostedbasis character varying(20) DEFAULT NULL,
    p_approvedcontenthash_clear BOOLEAN DEFAULT FALSE,
    p_approvedcontenthash character varying(64) DEFAULT NULL,
    p_sentbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_sentbyuserid uuid DEFAULT NULL,
    p_sendattemptcount integer DEFAULT NULL,
    p_sealmismatchdetectedat_clear BOOLEAN DEFAULT FALSE,
    p_sealmismatchdetectedat timestamp with time zone DEFAULT NULL
) RETURNS SETOF "__mj_BizAppsAccounting"."vwJournalEntryBatches" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE "__mj_BizAppsAccounting"."JournalEntryBatch"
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
        "ArchivedByUserID" = CASE WHEN p_archivedbyuserid_clear THEN NULL ELSE COALESCE(p_archivedbyuserid, "ArchivedByUserID") END,
        "CancelReason" = CASE WHEN p_cancelreason_clear THEN NULL ELSE COALESCE(p_cancelreason, "CancelReason") END,
        "CancelledAt" = CASE WHEN p_cancelledat_clear THEN NULL ELSE COALESCE(p_cancelledat, "CancelledAt") END,
        "CancelledByUserID" = CASE WHEN p_cancelledbyuserid_clear THEN NULL ELSE COALESCE(p_cancelledbyuserid, "CancelledByUserID") END,
        "ERPNotPostedConfirmedAt" = CASE WHEN p_erpnotpostedconfirmedat_clear THEN NULL ELSE COALESCE(p_erpnotpostedconfirmedat, "ERPNotPostedConfirmedAt") END,
        "ERPNotPostedConfirmedByUserID" = CASE WHEN p_erpnotpostedconfirmedbyuserid_clear THEN NULL ELSE COALESCE(p_erpnotpostedconfirmedbyuserid, "ERPNotPostedConfirmedByUserID") END,
        "ERPNotPostedBasis" = CASE WHEN p_erpnotpostedbasis_clear THEN NULL ELSE COALESCE(p_erpnotpostedbasis, "ERPNotPostedBasis") END,
        "ApprovedContentHash" = CASE WHEN p_approvedcontenthash_clear THEN NULL ELSE COALESCE(p_approvedcontenthash, "ApprovedContentHash") END,
        "SentByUserID" = CASE WHEN p_sentbyuserid_clear THEN NULL ELSE COALESCE(p_sentbyuserid, "SentByUserID") END,
        "SendAttemptCount" = COALESCE(p_sendattemptcount, "SendAttemptCount"),
        "SealMismatchDetectedAt" = CASE WHEN p_sealmismatchdetectedat_clear THEN NULL ELSE COALESCE(p_sealmismatchdetectedat, "SealMismatchDetectedAt") END
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;
    IF v_updated_count = 0 THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT * FROM "__mj_BizAppsAccounting"."vwJournalEntryBatches"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION "__mj_BizAppsAccounting"."spUpdateJournalEntryBatch" TO "cdp_Developer", "cdp_Integration";

