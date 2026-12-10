-- ============================================================================
-- MemberJunction PostgreSQL Migration
-- Converted from SQL Server using TypeScript conversion pipeline
-- Hand-finished: restored spCreateJournalEntry / spUpdateJournalEntry after CASCADE
-- view rebuild, and normalized schema references to lowercase __mj_bizappsaccounting.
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


-- ===================== Views =====================

DO $do$
DECLARE
  v_target_schema CONSTANT TEXT := '__mj_bizappsaccounting';
  v_target_name CONSTANT TEXT := 'vwJournalEntries';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW __mj_bizappsaccounting."vwJournalEntries"
AS SELECT
    g.*,
    -- Engineered features for Predictive Studio anomaly detection modeling
    -- AnomalyOutcome heuristic: Reversals or unlinked ledger adjustments represent
    -- high-risk audit flags. These signals are withheld from the training feature
    -- set (TotalDebitAmount, LineCount, EffectiveMonth, EffectiveDayOfWeek, IsWeekend)
    -- to prevent target leakage.
    CASE
        WHEN g."ReversesJournalEntryID" IS NOT NULL
          OR g."ReversedByJournalEntryID" IS NOT NULL
          OR (g."LinkedRecordID" IS NULL AND g."LinkedEntityID" IS NULL)
        THEN 'Anomalous'
        ELSE 'Normal'
    END AS "AnomalyOutcome",
    COALESCE(agg."TotalDebitAmount", 0) AS "TotalDebitAmount",
    COALESCE(agg."LineCount", 0) AS "LineCount",
    EXTRACT(MONTH FROM g."EffectiveDate") AS "EffectiveMonth",
    -- 1 = Sunday through 7 = Saturday, matching the SQL Server view (#395). ISODOW is 1 = Monday
    -- through 7 = Sunday and is read from the DATE itself, so the session time zone plays no part.
    -- A TIMESTAMPTZ difference would not do: midnight in the session zone shifts by an hour across
    -- daylight-saving changes, and EXTRACT(DAY FROM interval) then drops a day. The converter emits that
    -- form for DATEDIFF(day, ...) (MemberJunction/MJ#5920), so these two lines are edited after conversion.
    EXTRACT(ISODOW FROM g."EffectiveDate") % 7 + 1 AS "EffectiveDayOfWeek",
    CASE WHEN EXTRACT(ISODOW FROM g."EffectiveDate") IN (6, 7) THEN 1 ELSE 0 END AS "IsWeekend",
    CASE WHEN g."LinkedRecordID" IS NOT NULL THEN 1 ELSE 0 END AS "HasLinkedRecord",
    CASE WHEN g."FileID" IS NOT NULL THEN 1 ELSE 0 END AS "HasFile"
FROM
    __mj_bizappsaccounting."vwJournalEntriesGenerated" AS g
LEFT OUTER JOIN (
    SELECT
        jel."JournalEntryID",
        SUM(jel."DebitAmount") AS "TotalDebitAmount",
        COUNT(*) AS "LineCount"
    FROM __mj_bizappsaccounting."JournalEntryLine" jel
    GROUP BY "jel"."JournalEntryID"
) AS "agg" ON agg."JournalEntryID" = g."ID"$vsql$;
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


-- ============================================================
-- Restore CRUD functions dropped by CASCADE view rebuild above
-- ============================================================

DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT p.oid::regprocedure AS sig
             FROM pg_proc p
             JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE p.proname = 'spCreateJournalEntry'
               AND n.nspname = '__mj_bizappsaccounting'
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."spCreateJournalEntry"(
    p_id uuid DEFAULT NULL,
    p_entrynumber character varying(40) DEFAULT NULL,
    p_companyid uuid DEFAULT NULL,
    p_effectivedate date DEFAULT NULL,
    p_entrytypeid uuid DEFAULT NULL,
    p_status character varying(20) DEFAULT NULL,
    p_description_clear BOOLEAN DEFAULT FALSE,
    p_description text DEFAULT NULL,
    p_linkedentityid_clear BOOLEAN DEFAULT FALSE,
    p_linkedentityid uuid DEFAULT NULL,
    p_linkedrecordid_clear BOOLEAN DEFAULT FALSE,
    p_linkedrecordid character varying(400) DEFAULT NULL,
    p_reversesjournalentryid_clear BOOLEAN DEFAULT FALSE,
    p_reversesjournalentryid uuid DEFAULT NULL,
    p_reversedbyjournalentryid_clear BOOLEAN DEFAULT FALSE,
    p_reversedbyjournalentryid uuid DEFAULT NULL,
    p_journalentrybatchid_clear BOOLEAN DEFAULT FALSE,
    p_journalentrybatchid uuid DEFAULT NULL,
    p_glpostedat_clear BOOLEAN DEFAULT FALSE,
    p_glpostedat timestamp with time zone DEFAULT NULL,
    p_glreferenceid_clear BOOLEAN DEFAULT FALSE,
    p_glreferenceid character varying(100) DEFAULT NULL,
    p_fileid_clear BOOLEAN DEFAULT FALSE,
    p_fileid uuid DEFAULT NULL,
    p_predictedanomalyprobability_clear BOOLEAN DEFAULT FALSE,
    p_predictedanomalyprobability numeric(5,4) DEFAULT NULL,
    p_predictedanomalyriskband_clear BOOLEAN DEFAULT FALSE,
    p_predictedanomalyriskband character varying(20) DEFAULT NULL,
    p_predictedanomalyscoredat_clear BOOLEAN DEFAULT FALSE,
    p_predictedanomalyscoredat timestamp with time zone DEFAULT NULL,
    p_approvallevel_clear BOOLEAN DEFAULT FALSE,
    p_approvallevel character varying(20) DEFAULT NULL,
    p_approvalrequestedbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_approvalrequestedbyuserid uuid DEFAULT NULL,
    p_approvaltaskid_clear BOOLEAN DEFAULT FALSE,
    p_approvaltaskid uuid DEFAULT NULL,
    p_approvedat_clear BOOLEAN DEFAULT FALSE,
    p_approvedat timestamp with time zone DEFAULT NULL,
    p_approvedbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_approvedbyuserid uuid DEFAULT NULL
) RETURNS SETOF __mj_bizappsaccounting."vwJournalEntries" AS $$
DECLARE
    v_new_id UUID := COALESCE(p_id, gen_random_uuid());
BEGIN
    INSERT INTO __mj_bizappsaccounting."JournalEntry" (
        "ID", "EntryNumber", "CompanyID", "EffectiveDate", "EntryTypeID", "Status", "Description", "LinkedEntityID", "LinkedRecordID", "ReversesJournalEntryID", "ReversedByJournalEntryID", "JournalEntryBatchID", "GLPostedAt", "GLReferenceID", "FileID", "PredictedAnomalyProbability", "PredictedAnomalyRiskBand", "PredictedAnomalyScoredAt", "ApprovalLevel", "ApprovalRequestedByUserID", "ApprovalTaskID", "ApprovedAt", "ApprovedByUserID"
    ) VALUES (
        v_new_id,
        p_entrynumber,
        p_companyid,
        p_effectivedate,
        p_entrytypeid,
        COALESCE(p_status, 'Pending'::character varying),
        CASE WHEN p_description_clear THEN NULL ELSE p_description END,
        CASE WHEN p_linkedentityid_clear THEN NULL ELSE p_linkedentityid END,
        CASE WHEN p_linkedrecordid_clear THEN NULL ELSE p_linkedrecordid END,
        CASE WHEN p_reversesjournalentryid_clear THEN NULL ELSE p_reversesjournalentryid END,
        CASE WHEN p_reversedbyjournalentryid_clear THEN NULL ELSE p_reversedbyjournalentryid END,
        CASE WHEN p_journalentrybatchid_clear THEN NULL ELSE p_journalentrybatchid END,
        CASE WHEN p_glpostedat_clear THEN NULL ELSE p_glpostedat END,
        CASE WHEN p_glreferenceid_clear THEN NULL ELSE p_glreferenceid END,
        CASE WHEN p_fileid_clear THEN NULL ELSE p_fileid END,
        CASE WHEN p_predictedanomalyprobability_clear THEN NULL ELSE p_predictedanomalyprobability END,
        CASE WHEN p_predictedanomalyriskband_clear THEN NULL ELSE p_predictedanomalyriskband END,
        CASE WHEN p_predictedanomalyscoredat_clear THEN NULL ELSE p_predictedanomalyscoredat END,
        CASE WHEN p_approvallevel_clear THEN NULL ELSE p_approvallevel END,
        CASE WHEN p_approvalrequestedbyuserid_clear THEN NULL ELSE p_approvalrequestedbyuserid END,
        CASE WHEN p_approvaltaskid_clear THEN NULL ELSE p_approvaltaskid END,
        CASE WHEN p_approvedat_clear THEN NULL ELSE p_approvedat END,
        CASE WHEN p_approvedbyuserid_clear THEN NULL ELSE p_approvedbyuserid END
    );

    RETURN QUERY
    SELECT * FROM __mj_bizappsaccounting."vwJournalEntries"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateJournalEntry" TO "cdp_Developer", "cdp_Integration";

DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT p.oid::regprocedure AS sig
             FROM pg_proc p
             JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE p.proname = 'spUpdateJournalEntry'
               AND n.nspname = '__mj_bizappsaccounting'
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."spUpdateJournalEntry"(
    p_id uuid,
    p_entrynumber character varying(40) DEFAULT NULL,
    p_companyid uuid DEFAULT NULL,
    p_effectivedate date DEFAULT NULL,
    p_entrytypeid uuid DEFAULT NULL,
    p_status character varying(20) DEFAULT NULL,
    p_description_clear BOOLEAN DEFAULT FALSE,
    p_description text DEFAULT NULL,
    p_linkedentityid_clear BOOLEAN DEFAULT FALSE,
    p_linkedentityid uuid DEFAULT NULL,
    p_linkedrecordid_clear BOOLEAN DEFAULT FALSE,
    p_linkedrecordid character varying(400) DEFAULT NULL,
    p_reversesjournalentryid_clear BOOLEAN DEFAULT FALSE,
    p_reversesjournalentryid uuid DEFAULT NULL,
    p_reversedbyjournalentryid_clear BOOLEAN DEFAULT FALSE,
    p_reversedbyjournalentryid uuid DEFAULT NULL,
    p_journalentrybatchid_clear BOOLEAN DEFAULT FALSE,
    p_journalentrybatchid uuid DEFAULT NULL,
    p_glpostedat_clear BOOLEAN DEFAULT FALSE,
    p_glpostedat timestamp with time zone DEFAULT NULL,
    p_glreferenceid_clear BOOLEAN DEFAULT FALSE,
    p_glreferenceid character varying(100) DEFAULT NULL,
    p_fileid_clear BOOLEAN DEFAULT FALSE,
    p_fileid uuid DEFAULT NULL,
    p_predictedanomalyprobability_clear BOOLEAN DEFAULT FALSE,
    p_predictedanomalyprobability numeric(5,4) DEFAULT NULL,
    p_predictedanomalyriskband_clear BOOLEAN DEFAULT FALSE,
    p_predictedanomalyriskband character varying(20) DEFAULT NULL,
    p_predictedanomalyscoredat_clear BOOLEAN DEFAULT FALSE,
    p_predictedanomalyscoredat timestamp with time zone DEFAULT NULL,
    p_approvallevel_clear BOOLEAN DEFAULT FALSE,
    p_approvallevel character varying(20) DEFAULT NULL,
    p_approvalrequestedbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_approvalrequestedbyuserid uuid DEFAULT NULL,
    p_approvaltaskid_clear BOOLEAN DEFAULT FALSE,
    p_approvaltaskid uuid DEFAULT NULL,
    p_approvedat_clear BOOLEAN DEFAULT FALSE,
    p_approvedat timestamp with time zone DEFAULT NULL,
    p_approvedbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_approvedbyuserid uuid DEFAULT NULL
) RETURNS SETOF __mj_bizappsaccounting."vwJournalEntries" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE __mj_bizappsaccounting."JournalEntry"
    SET
        "EntryNumber" = COALESCE(p_entrynumber, "EntryNumber"),
        "CompanyID" = COALESCE(p_companyid, "CompanyID"),
        "EffectiveDate" = COALESCE(p_effectivedate, "EffectiveDate"),
        "EntryTypeID" = COALESCE(p_entrytypeid, "EntryTypeID"),
        "Status" = COALESCE(p_status, "Status"),
        "Description" = CASE WHEN p_description_clear THEN NULL ELSE COALESCE(p_description, "Description") END,
        "LinkedEntityID" = CASE WHEN p_linkedentityid_clear THEN NULL ELSE COALESCE(p_linkedentityid, "LinkedEntityID") END,
        "LinkedRecordID" = CASE WHEN p_linkedrecordid_clear THEN NULL ELSE COALESCE(p_linkedrecordid, "LinkedRecordID") END,
        "ReversesJournalEntryID" = CASE WHEN p_reversesjournalentryid_clear THEN NULL ELSE COALESCE(p_reversesjournalentryid, "ReversesJournalEntryID") END,
        "ReversedByJournalEntryID" = CASE WHEN p_reversedbyjournalentryid_clear THEN NULL ELSE COALESCE(p_reversedbyjournalentryid, "ReversedByJournalEntryID") END,
        "JournalEntryBatchID" = CASE WHEN p_journalentrybatchid_clear THEN NULL ELSE COALESCE(p_journalentrybatchid, "JournalEntryBatchID") END,
        "GLPostedAt" = CASE WHEN p_glpostedat_clear THEN NULL ELSE COALESCE(p_glpostedat, "GLPostedAt") END,
        "GLReferenceID" = CASE WHEN p_glreferenceid_clear THEN NULL ELSE COALESCE(p_glreferenceid, "GLReferenceID") END,
        "FileID" = CASE WHEN p_fileid_clear THEN NULL ELSE COALESCE(p_fileid, "FileID") END,
        "PredictedAnomalyProbability" = CASE WHEN p_predictedanomalyprobability_clear THEN NULL ELSE COALESCE(p_predictedanomalyprobability, "PredictedAnomalyProbability") END,
        "PredictedAnomalyRiskBand" = CASE WHEN p_predictedanomalyriskband_clear THEN NULL ELSE COALESCE(p_predictedanomalyriskband, "PredictedAnomalyRiskBand") END,
        "PredictedAnomalyScoredAt" = CASE WHEN p_predictedanomalyscoredat_clear THEN NULL ELSE COALESCE(p_predictedanomalyscoredat, "PredictedAnomalyScoredAt") END,
        "ApprovalLevel" = CASE WHEN p_approvallevel_clear THEN NULL ELSE COALESCE(p_approvallevel, "ApprovalLevel") END,
        "ApprovalRequestedByUserID" = CASE WHEN p_approvalrequestedbyuserid_clear THEN NULL ELSE COALESCE(p_approvalrequestedbyuserid, "ApprovalRequestedByUserID") END,
        "ApprovalTaskID" = CASE WHEN p_approvaltaskid_clear THEN NULL ELSE COALESCE(p_approvaltaskid, "ApprovalTaskID") END,
        "ApprovedAt" = CASE WHEN p_approvedat_clear THEN NULL ELSE COALESCE(p_approvedat, "ApprovedAt") END,
        "ApprovedByUserID" = CASE WHEN p_approvedbyuserid_clear THEN NULL ELSE COALESCE(p_approvedbyuserid, "ApprovedByUserID") END
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;
    IF v_updated_count = 0 THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT * FROM __mj_bizappsaccounting."vwJournalEntries"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateJournalEntry" TO "cdp_Developer", "cdp_Integration";

