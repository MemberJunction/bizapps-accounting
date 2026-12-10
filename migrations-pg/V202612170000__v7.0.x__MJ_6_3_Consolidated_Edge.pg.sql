-- ============================================================================
-- MemberJunction PostgreSQL Migration — V202612170000__v7.0.x__MJ_6_3_Consolidated_Edge.sql
-- Description: Consolidated MJ 6.3 edge-only migration for BizApps Accounting (v7.0.x).
--
-- Consolidated source:
--   1. V202612081400__v6.3.x__RecordAccess_Slice7_Accounting.pg.sql
-- ============================================================================

-- ============================================================================
-- Section 1: Record Access & Hierarchy RLS Framework — Slice 7A: Accounting
-- Record Access & Hierarchy RLS Framework — Slice 7A: Accounting
-- ============================================================================
-- Scoped RecordGrant entities (13):
--   - MJ_BizApps_Accounting: Accounting Company Profiles (AccountingCompanyProfile)
--   - MJ_BizApps_Accounting: GL Accounts (GLAccount)
--   - MJ_BizApps_Accounting: Journal Entry Batches (JournalEntryBatch)
--   - MJ_BizApps_Accounting: Journal Entries (JournalEntry)
--   - MJ_BizApps_Accounting: Journal Entry Lines (JournalEntryLine)
--   - MJ_BizApps_Accounting: Tax Liabilities (TaxLiability)
--   - MJ_BizApps_Accounting: Company Tax Nexus (CompanyTaxNexus)
--   - MJ_BizApps_Accounting: GL Account Links (GLAccountLink)
--   - MJ_BizApps_Accounting: Intercompany Account Matches (IntercompanyAccountMatch)
--   - MJ_BizApps_Accounting: Intercompany Account Match Dimensions (IntercompanyAccountMatchDimension)
--   - MJ_BizApps_Accounting: Finance Exceptions (FinanceException)
--   - MJ_BizApps_Accounting: Journal Entry Line Dimensions (JournalEntryLineDimension)
--   - MJ_BizApps_Accounting: GL Account Link Dimensions (GLAccountLinkDimension)
-- Catalog entities (13, remain 'Catalog'):
--   Currency, CurrencySpotRate, Dimension, DimensionValue, TaxAuthority, TaxJurisdiction, TaxRate, JournalEntryType, GLAccountRole, FinanceExceptionType, AccountingEngineExtension, JournalEntrySequence, JournalEntryBatchSequence
-- Zero entities remain in 'LegacyRowFilter'.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS __mj_bizappsaccounting;
SET search_path TO __mj_bizappsaccounting, __mj, public;
SET standard_conforming_strings = on;

-- Generated stored UUID column for polymorphic (LinkedEntityID, LinkedRecordID) seek parity
ALTER TABLE __mj_bizappsaccounting."JournalEntry"
    ADD COLUMN IF NOT EXISTS "LinkedRecordUUID" UUID GENERATED ALWAYS AS (
        CASE
            WHEN "LinkedRecordID" ~* '^id\|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                THEN substring("LinkedRecordID" FROM 4 FOR 36)::uuid
            WHEN "LinkedRecordID" ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                THEN "LinkedRecordID"::uuid
            ELSE NULL
        END
    ) STORED;

CREATE INDEX IF NOT EXISTS "IDX_JournalEntry_LinkedEntity_RecordUUID"
    ON __mj_bizappsaccounting."JournalEntry" ("LinkedEntityID", "LinkedRecordUUID")
    WHERE "LinkedRecordUUID" IS NOT NULL;

-- Generated stored UUID column for polymorphic (SourceEntityID, SourceRecordID) seek parity
ALTER TABLE __mj_bizappsaccounting."FinanceException"
    ADD COLUMN IF NOT EXISTS "SourceRecordUUID" UUID GENERATED ALWAYS AS (
        CASE
            WHEN "SourceRecordID" ~* '^id\|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                THEN substring("SourceRecordID" FROM 4 FOR 36)::uuid
            WHEN "SourceRecordID" ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                THEN "SourceRecordID"::uuid
            ELSE NULL
        END
    ) STORED;

CREATE INDEX IF NOT EXISTS "IDX_FinanceException_SourceEntity_RecordUUID"
    ON __mj_bizappsaccounting."FinanceException" ("SourceEntityID", "SourceRecordUUID")
    WHERE "SourceRecordUUID" IS NOT NULL;

-- Generated stored UUID column for polymorphic (EntityID, RecordID) seek parity
ALTER TABLE __mj_bizappsaccounting."GLAccountLink"
    ADD COLUMN IF NOT EXISTS "RecordUUID" UUID GENERATED ALWAYS AS (
        CASE
            WHEN "RecordID" ~* '^id\|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                THEN substring("RecordID" FROM 4 FOR 36)::uuid
            WHEN "RecordID" ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                THEN "RecordID"::uuid
            ELSE NULL
        END
    ) STORED;

CREATE INDEX IF NOT EXISTS "IDX_GLAccountLink_Entity_RecordUUID"
    ON __mj_bizappsaccounting."GLAccountLink" ("EntityID", "RecordUUID")
    WHERE "RecordUUID" IS NOT NULL;

-- -----------------------------------------------------------------------------
-- Hierarchy Closure Triggers (MaintainClosure / Containment)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."trgAccountingCompanyProfile_Pare_839c45dc_HierarchyClosure_func"()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, "__mj", __mj_bizappsaccounting, pg_temp
AS $fn$
-- @mj-rls-closure-hash: 4eb1de3023c155fe3ff0774118eb7a2ed98f8728c9610593c1611fe490dddc55
DECLARE
    v_deleted_ids UUID[] := ARRAY[]::uuid[];
    v_inserted_ids UUID[] := ARRAY[]::uuid[];
    v_inserted_parents UUID[] := ARRAY[]::uuid[];
    v_moved_ids UUID[] := ARRAY[]::uuid[];
    v_moved_parents UUID[] := ARRAY[]::uuid[];
BEGIN
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        IF EXISTS (SELECT 1 FROM new_tbl AS n WHERE n."ID" = n."ParentAccountingCompanyID") THEN
            RAISE EXCEPTION 'Hierarchy cycle detected in MJ_BizApps_Accounting: Accounting Company Profiles (ParentAccountingCompanyID): a record cannot be its own ancestor.'
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        SELECT COALESCE(array_agg(o."ID"), ARRAY[]::uuid[])
        INTO v_deleted_ids
        FROM old_tbl AS o;
    ELSIF TG_OP = 'INSERT' THEN
        SELECT
            COALESCE(array_agg(n."ID"), ARRAY[]::uuid[]),
            COALESCE(array_agg(n."ParentAccountingCompanyID"), ARRAY[]::uuid[])
        INTO v_inserted_ids, v_inserted_parents
        FROM new_tbl AS n;
    ELSIF TG_OP = 'UPDATE' THEN
        IF NOT EXISTS (
            SELECT 1
            FROM new_tbl AS n
            INNER JOIN old_tbl AS o ON o."ID" = n."ID"
            WHERE (n."ParentAccountingCompanyID") IS DISTINCT FROM (o."ParentAccountingCompanyID")
        ) THEN
            RETURN NULL;
        END IF;

        SELECT COALESCE(array_agg(o."ID"), ARRAY[]::uuid[])
        INTO v_deleted_ids
        FROM old_tbl AS o
        WHERE NOT EXISTS (SELECT 1 FROM new_tbl AS n WHERE n."ID" = o."ID");

        SELECT
            COALESCE(array_agg(n."ID"), ARRAY[]::uuid[]),
            COALESCE(array_agg(n."ParentAccountingCompanyID"), ARRAY[]::uuid[])
        INTO v_inserted_ids, v_inserted_parents
        FROM new_tbl AS n
        WHERE NOT EXISTS (SELECT 1 FROM old_tbl AS o WHERE o."ID" = n."ID");

        SELECT
            COALESCE(array_agg(n."ID"), ARRAY[]::uuid[]),
            COALESCE(array_agg(n."ParentAccountingCompanyID"), ARRAY[]::uuid[])
        INTO v_moved_ids, v_moved_parents
        FROM new_tbl AS n
        INNER JOIN old_tbl AS o ON o."ID" = n."ID"
        WHERE (n."ParentAccountingCompanyID") IS DISTINCT FROM (o."ParentAccountingCompanyID");
    END IF;

    IF COALESCE(array_length(v_deleted_ids, 1), 0) = 0
       AND COALESCE(array_length(v_inserted_ids, 1), 0) = 0
       AND COALESCE(array_length(v_moved_ids, 1), 0) = 0 THEN
        RETURN NULL;
    END IF;

    PERFORM "__mj"."fn_mj_rls_apply_hierarchy_closure_delta"(
        '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid,
        'Containment',
        32,
        'MJ_BizApps_Accounting: Accounting Company Profiles (ParentAccountingCompanyID)',
        v_deleted_ids,
        v_inserted_ids,
        v_inserted_parents,
        v_moved_ids,
        v_moved_parents
    );

    RETURN NULL;
END;
$fn$;

COMMENT ON FUNCTION __mj_bizappsaccounting."trgAccountingCompanyProfile_Pare_839c45dc_HierarchyClosure_func"() IS '@mj-rls-closure-hash: 4eb1de3023c155fe3ff0774118eb7a2ed98f8728c9610593c1611fe490dddc55';

REVOKE ALL ON FUNCTION __mj_bizappsaccounting."trgAccountingCompanyProfile_Pare_839c45dc_HierarchyClosure_func"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "trgAccountingCompanyProfile_MaintainHierarchyClosure" ON __mj_bizappsaccounting."AccountingCompanyProfile";

DROP TRIGGER IF EXISTS "trgAccountingCompanyProfile_MaintainHierarchyClosure_ins" ON __mj_bizappsaccounting."AccountingCompanyProfile";

DROP TRIGGER IF EXISTS "trgAccountingCompanyProfile_MaintainHierarchyClosure_upd" ON __mj_bizappsaccounting."AccountingCompanyProfile";

DROP TRIGGER IF EXISTS "trgAccountingCompanyProfile_MaintainHierarchyClosure_del" ON __mj_bizappsaccounting."AccountingCompanyProfile";

DROP TRIGGER IF EXISTS "trgAccountingCompanyProfile_Pare_839c45dc_HierarchyClosure_ins" ON __mj_bizappsaccounting."AccountingCompanyProfile";

DROP TRIGGER IF EXISTS "trgAccountingCompanyProfile_Pare_839c45dc_HierarchyClosure_upd" ON __mj_bizappsaccounting."AccountingCompanyProfile";

DROP TRIGGER IF EXISTS "trgAccountingCompanyProfile_Pare_839c45dc_HierarchyClosure_del" ON __mj_bizappsaccounting."AccountingCompanyProfile";

CREATE TRIGGER "trgAccountingCompanyProfile_Pare_839c45dc_HierarchyClosure_ins"
AFTER INSERT ON __mj_bizappsaccounting."AccountingCompanyProfile"
REFERENCING NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgAccountingCompanyProfile_Pare_839c45dc_HierarchyClosure_func"();

CREATE TRIGGER "trgAccountingCompanyProfile_Pare_839c45dc_HierarchyClosure_upd"
AFTER UPDATE ON __mj_bizappsaccounting."AccountingCompanyProfile"
REFERENCING OLD TABLE AS old_tbl NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgAccountingCompanyProfile_Pare_839c45dc_HierarchyClosure_func"();

CREATE TRIGGER "trgAccountingCompanyProfile_Pare_839c45dc_HierarchyClosure_del"
AFTER DELETE ON __mj_bizappsaccounting."AccountingCompanyProfile"
REFERENCING OLD TABLE AS old_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgAccountingCompanyProfile_Pare_839c45dc_HierarchyClosure_func"();

DO $mj_rls_priv$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'mj_rls_bypass') THEN
        GRANT USAGE ON SCHEMA __mj_bizappsaccounting TO "mj_rls_bypass";
        GRANT SELECT ON __mj_bizappsaccounting."AccountingCompanyProfile" TO "mj_rls_bypass";
        IF pg_has_role(current_user, 'mj_rls_bypass', 'MEMBER') THEN
            ALTER FUNCTION __mj_bizappsaccounting."trgAccountingCompanyProfile_Pare_839c45dc_HierarchyClosure_func"() OWNER TO "mj_rls_bypass";
        END IF;
    END IF;
END $mj_rls_priv$;

-- -----------------------------------------------------------------------------
-- Tier-1 EntityAccessPolicy Projection Triggers
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."trgAccountingCompanyProfile_ProjectEntityAccessPolicy_func"()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, "__mj", __mj_bizappsaccounting, pg_temp
AS $fn$
-- @mj-rls-policy-hash: 406e21a81df9a0b8e903924e343015637a19e36b6e7020ea9a670ea611aedc00
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid
          AND rag."SourceKind" IN ('Company', 'Owner')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (o."ID")::text FROM old_tbl AS o);
        RETURN NULL;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NOT EXISTS (
            SELECT 1 FROM new_tbl AS n INNER JOIN old_tbl AS o ON n."ID" = o."ID" WHERE n."ApprovalCFOUserID" IS DISTINCT FROM o."ApprovalCFOUserID" OR n."ID" IS DISTINCT FROM o."ID"
        ) THEN
            RETURN NULL;
        END IF;
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid
          AND rag."SourceKind" IN ('Company', 'Owner')
          AND rag."SourceRecordKey" IN (
              SELECT (o."ID")::text FROM old_tbl AS o
              UNION
              SELECT (n."ID")::text FROM new_tbl AS n
          );
    ELSE
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid
          AND rag."SourceKind" IN ('Company', 'Owner')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (n."ID")::text FROM new_tbl AS n);
    END IF;

    INSERT INTO "__mj"."RecordAccessGrant"
        ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
         "CanRead", "CanUpdate", "CanDelete", "CanShare",
         "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
         "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
    SELECT
        u."EntityID",
        u."RecordUUID",
        u."RecordKey",
        u."PrincipalType",
        u."PrincipalID",
        BOOL_OR(u."CanRead"),
        BOOL_OR(u."CanUpdate"),
        BOOL_OR(u."CanDelete"),
        BOOL_OR(u."CanShare"),
        CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
        BOOL_OR(u."InheritUpHierarchy"),
        BOOL_OR(u."PropagatesToLinked"),
        u."SourceKind",
        u."SourceEntityID",
        u."SourceRecordKey",
        MAX(u."ExpiresAt")
    FROM (
        SELECT
            '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid AS "EntityID",
            i."ID" AS "RecordUUID",
            (i."ID")::text::varchar(350) AS "RecordKey",
            'Company'::varchar(50) AS "PrincipalType",
            (i."ID")::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            TRUE AS "CanUpdate",
            FALSE AS "CanDelete",
            FALSE AS "CanShare",
            CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
            FALSE AS "InheritUpHierarchy",
            TRUE AS "PropagatesToLinked",
            'Company'::varchar(30) AS "SourceKind",
            '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."ID" IS NOT NULL
  AND char_length((i."ID")::text) > 0
  AND (i."ID")::uuid IS NOT NULL
        UNION ALL
        SELECT
            '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid AS "EntityID",
            i."ID" AS "RecordUUID",
            (i."ID")::text::varchar(350) AS "RecordKey",
            'User'::varchar(50) AS "PrincipalType",
            (i."ApprovalCFOUserID")::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            TRUE AS "CanUpdate",
            FALSE AS "CanDelete",
            FALSE AS "CanShare",
            CAST(0 AS SMALLINT) AS "MaxVisibilityTier",
            TRUE AS "InheritUpHierarchy",
            FALSE AS "PropagatesToLinked",
            'Owner'::varchar(30) AS "SourceKind",
            '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."ID" IS NOT NULL
  AND char_length((i."ID")::text) > 0
  AND (i."ApprovalCFOUserID")::uuid IS NOT NULL
    ) AS u
    GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

    RETURN NULL;
END;
$fn$;

COMMENT ON FUNCTION __mj_bizappsaccounting."trgAccountingCompanyProfile_ProjectEntityAccessPolicy_func"() IS '@mj-rls-policy-hash: 406e21a81df9a0b8e903924e343015637a19e36b6e7020ea9a670ea611aedc00';

REVOKE ALL ON FUNCTION __mj_bizappsaccounting."trgAccountingCompanyProfile_ProjectEntityAccessPolicy_func"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "trgAccountingCompanyProfile_ProjectEntityAccessPolicy_ins" ON __mj_bizappsaccounting."AccountingCompanyProfile";

DROP TRIGGER IF EXISTS "trgAccountingCompanyProfile_ProjectEntityAccessPolicy_upd" ON __mj_bizappsaccounting."AccountingCompanyProfile";

DROP TRIGGER IF EXISTS "trgAccountingCompanyProfile_ProjectEntityAccessPolicy_del" ON __mj_bizappsaccounting."AccountingCompanyProfile";

CREATE TRIGGER "trgAccountingCompanyProfile_ProjectEntityAccessPolicy_ins"
AFTER INSERT ON __mj_bizappsaccounting."AccountingCompanyProfile"
REFERENCING NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgAccountingCompanyProfile_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgAccountingCompanyProfile_ProjectEntityAccessPolicy_upd"
AFTER UPDATE ON __mj_bizappsaccounting."AccountingCompanyProfile"
REFERENCING OLD TABLE AS old_tbl NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgAccountingCompanyProfile_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgAccountingCompanyProfile_ProjectEntityAccessPolicy_del"
AFTER DELETE ON __mj_bizappsaccounting."AccountingCompanyProfile"
REFERENCING OLD TABLE AS old_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgAccountingCompanyProfile_ProjectEntityAccessPolicy_func"();

DO $mj_rls_priv$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'mj_rls_bypass') THEN
        GRANT USAGE ON SCHEMA __mj_bizappsaccounting TO "mj_rls_bypass";
        GRANT SELECT ON __mj_bizappsaccounting."AccountingCompanyProfile" TO "mj_rls_bypass";
        IF pg_has_role(current_user, 'mj_rls_bypass', 'MEMBER') THEN
            ALTER FUNCTION __mj_bizappsaccounting."trgAccountingCompanyProfile_ProjectEntityAccessPolicy_func"() OWNER TO "mj_rls_bypass";
        END IF;
    END IF;
END $mj_rls_priv$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."trgGLAccount_ProjectEntityAccessPolicy_func"()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, "__mj", __mj_bizappsaccounting, pg_temp
AS $fn$
-- @mj-rls-policy-hash: feae7d93d8778376532aa19988783f8508fd8cc3102997934dd68f140755897f
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '690BE4C8-C8F2-4067-B48B-57C0671B05A5'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (o."ID")::text FROM old_tbl AS o);
        RETURN NULL;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NOT EXISTS (
            SELECT 1 FROM new_tbl AS n INNER JOIN old_tbl AS o ON n."ID" = o."ID" WHERE n."CompanyID" IS DISTINCT FROM o."CompanyID" OR n."ID" IS DISTINCT FROM o."ID"
        ) THEN
            RETURN NULL;
        END IF;
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '690BE4C8-C8F2-4067-B48B-57C0671B05A5'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (
              SELECT (o."ID")::text FROM old_tbl AS o
              UNION
              SELECT (n."ID")::text FROM new_tbl AS n
          );
    ELSE
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '690BE4C8-C8F2-4067-B48B-57C0671B05A5'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (n."ID")::text FROM new_tbl AS n);
    END IF;

    INSERT INTO "__mj"."RecordAccessGrant"
        ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
         "CanRead", "CanUpdate", "CanDelete", "CanShare",
         "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
         "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
    SELECT
        u."EntityID",
        u."RecordUUID",
        u."RecordKey",
        u."PrincipalType",
        u."PrincipalID",
        BOOL_OR(u."CanRead"),
        BOOL_OR(u."CanUpdate"),
        BOOL_OR(u."CanDelete"),
        BOOL_OR(u."CanShare"),
        CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
        BOOL_OR(u."InheritUpHierarchy"),
        BOOL_OR(u."PropagatesToLinked"),
        u."SourceKind",
        u."SourceEntityID",
        u."SourceRecordKey",
        MAX(u."ExpiresAt")
    FROM (
        SELECT
            '690BE4C8-C8F2-4067-B48B-57C0671B05A5'::uuid AS "EntityID",
            i."ID" AS "RecordUUID",
            (i."ID")::text::varchar(350) AS "RecordKey",
            'Company'::varchar(50) AS "PrincipalType",
            (i."CompanyID")::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            TRUE AS "CanUpdate",
            FALSE AS "CanDelete",
            FALSE AS "CanShare",
            CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
            FALSE AS "InheritUpHierarchy",
            TRUE AS "PropagatesToLinked",
            'Company'::varchar(30) AS "SourceKind",
            '690BE4C8-C8F2-4067-B48B-57C0671B05A5'::uuid AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."ID" IS NOT NULL
  AND char_length((i."ID")::text) > 0
  AND (i."CompanyID")::uuid IS NOT NULL
    ) AS u
    GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

    RETURN NULL;
END;
$fn$;

COMMENT ON FUNCTION __mj_bizappsaccounting."trgGLAccount_ProjectEntityAccessPolicy_func"() IS '@mj-rls-policy-hash: feae7d93d8778376532aa19988783f8508fd8cc3102997934dd68f140755897f';

REVOKE ALL ON FUNCTION __mj_bizappsaccounting."trgGLAccount_ProjectEntityAccessPolicy_func"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "trgGLAccount_ProjectEntityAccessPolicy_ins" ON __mj_bizappsaccounting."GLAccount";

DROP TRIGGER IF EXISTS "trgGLAccount_ProjectEntityAccessPolicy_upd" ON __mj_bizappsaccounting."GLAccount";

DROP TRIGGER IF EXISTS "trgGLAccount_ProjectEntityAccessPolicy_del" ON __mj_bizappsaccounting."GLAccount";

CREATE TRIGGER "trgGLAccount_ProjectEntityAccessPolicy_ins"
AFTER INSERT ON __mj_bizappsaccounting."GLAccount"
REFERENCING NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgGLAccount_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgGLAccount_ProjectEntityAccessPolicy_upd"
AFTER UPDATE ON __mj_bizappsaccounting."GLAccount"
REFERENCING OLD TABLE AS old_tbl NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgGLAccount_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgGLAccount_ProjectEntityAccessPolicy_del"
AFTER DELETE ON __mj_bizappsaccounting."GLAccount"
REFERENCING OLD TABLE AS old_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgGLAccount_ProjectEntityAccessPolicy_func"();

DO $mj_rls_priv$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'mj_rls_bypass') THEN
        GRANT USAGE ON SCHEMA __mj_bizappsaccounting TO "mj_rls_bypass";
        GRANT SELECT ON __mj_bizappsaccounting."GLAccount" TO "mj_rls_bypass";
        IF pg_has_role(current_user, 'mj_rls_bypass', 'MEMBER') THEN
            ALTER FUNCTION __mj_bizappsaccounting."trgGLAccount_ProjectEntityAccessPolicy_func"() OWNER TO "mj_rls_bypass";
        END IF;
    END IF;
END $mj_rls_priv$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."trgJournalEntryBatch_ProjectEntityAccessPolicy_func"()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, "__mj", __mj_bizappsaccounting, pg_temp
AS $fn$
-- @mj-rls-policy-hash: 098cb2f9eee2d0c897f39d2fdf7c7bbf59c862a8d0f57647e7fd33feb03efe37
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (o."ID")::text FROM old_tbl AS o);
        RETURN NULL;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NOT EXISTS (
            SELECT 1 FROM new_tbl AS n INNER JOIN old_tbl AS o ON n."ID" = o."ID" WHERE n."CompanyID" IS DISTINCT FROM o."CompanyID" OR n."ID" IS DISTINCT FROM o."ID"
        ) THEN
            RETURN NULL;
        END IF;
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (
              SELECT (o."ID")::text FROM old_tbl AS o
              UNION
              SELECT (n."ID")::text FROM new_tbl AS n
          );
    ELSE
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (n."ID")::text FROM new_tbl AS n);
    END IF;

    INSERT INTO "__mj"."RecordAccessGrant"
        ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
         "CanRead", "CanUpdate", "CanDelete", "CanShare",
         "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
         "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
    SELECT
        u."EntityID",
        u."RecordUUID",
        u."RecordKey",
        u."PrincipalType",
        u."PrincipalID",
        BOOL_OR(u."CanRead"),
        BOOL_OR(u."CanUpdate"),
        BOOL_OR(u."CanDelete"),
        BOOL_OR(u."CanShare"),
        CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
        BOOL_OR(u."InheritUpHierarchy"),
        BOOL_OR(u."PropagatesToLinked"),
        u."SourceKind",
        u."SourceEntityID",
        u."SourceRecordKey",
        MAX(u."ExpiresAt")
    FROM (
        SELECT
            '87AD37E9-62F9-4F0E-A15B-F64ADF009112'::uuid AS "EntityID",
            i."ID" AS "RecordUUID",
            (i."ID")::text::varchar(350) AS "RecordKey",
            'Company'::varchar(50) AS "PrincipalType",
            (i."CompanyID")::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            TRUE AS "CanUpdate",
            FALSE AS "CanDelete",
            FALSE AS "CanShare",
            CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
            FALSE AS "InheritUpHierarchy",
            TRUE AS "PropagatesToLinked",
            'Company'::varchar(30) AS "SourceKind",
            '87AD37E9-62F9-4F0E-A15B-F64ADF009112'::uuid AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."ID" IS NOT NULL
  AND char_length((i."ID")::text) > 0
  AND (i."CompanyID")::uuid IS NOT NULL
    ) AS u
    GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

    RETURN NULL;
END;
$fn$;

COMMENT ON FUNCTION __mj_bizappsaccounting."trgJournalEntryBatch_ProjectEntityAccessPolicy_func"() IS '@mj-rls-policy-hash: 098cb2f9eee2d0c897f39d2fdf7c7bbf59c862a8d0f57647e7fd33feb03efe37';

REVOKE ALL ON FUNCTION __mj_bizappsaccounting."trgJournalEntryBatch_ProjectEntityAccessPolicy_func"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "trgJournalEntryBatch_ProjectEntityAccessPolicy_ins" ON __mj_bizappsaccounting."JournalEntryBatch";

DROP TRIGGER IF EXISTS "trgJournalEntryBatch_ProjectEntityAccessPolicy_upd" ON __mj_bizappsaccounting."JournalEntryBatch";

DROP TRIGGER IF EXISTS "trgJournalEntryBatch_ProjectEntityAccessPolicy_del" ON __mj_bizappsaccounting."JournalEntryBatch";

CREATE TRIGGER "trgJournalEntryBatch_ProjectEntityAccessPolicy_ins"
AFTER INSERT ON __mj_bizappsaccounting."JournalEntryBatch"
REFERENCING NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgJournalEntryBatch_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgJournalEntryBatch_ProjectEntityAccessPolicy_upd"
AFTER UPDATE ON __mj_bizappsaccounting."JournalEntryBatch"
REFERENCING OLD TABLE AS old_tbl NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgJournalEntryBatch_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgJournalEntryBatch_ProjectEntityAccessPolicy_del"
AFTER DELETE ON __mj_bizappsaccounting."JournalEntryBatch"
REFERENCING OLD TABLE AS old_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgJournalEntryBatch_ProjectEntityAccessPolicy_func"();

DO $mj_rls_priv$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'mj_rls_bypass') THEN
        GRANT USAGE ON SCHEMA __mj_bizappsaccounting TO "mj_rls_bypass";
        GRANT SELECT ON __mj_bizappsaccounting."JournalEntryBatch" TO "mj_rls_bypass";
        IF pg_has_role(current_user, 'mj_rls_bypass', 'MEMBER') THEN
            ALTER FUNCTION __mj_bizappsaccounting."trgJournalEntryBatch_ProjectEntityAccessPolicy_func"() OWNER TO "mj_rls_bypass";
        END IF;
    END IF;
END $mj_rls_priv$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."trgJournalEntry_ProjectEntityAccessPolicy_func"()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, "__mj", __mj_bizappsaccounting, pg_temp
AS $fn$
-- @mj-rls-policy-hash: 565b63ea210d82a73019c82c494585e22ecab2e99d9db9b9b346c89d994118ea
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (o."ID")::text FROM old_tbl AS o);
        RETURN NULL;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NOT EXISTS (
            SELECT 1 FROM new_tbl AS n INNER JOIN old_tbl AS o ON n."ID" = o."ID" WHERE n."CompanyID" IS DISTINCT FROM o."CompanyID" OR n."ID" IS DISTINCT FROM o."ID"
        ) THEN
            RETURN NULL;
        END IF;
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (
              SELECT (o."ID")::text FROM old_tbl AS o
              UNION
              SELECT (n."ID")::text FROM new_tbl AS n
          );
    ELSE
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (n."ID")::text FROM new_tbl AS n);
    END IF;

    INSERT INTO "__mj"."RecordAccessGrant"
        ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
         "CanRead", "CanUpdate", "CanDelete", "CanShare",
         "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
         "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
    SELECT
        u."EntityID",
        u."RecordUUID",
        u."RecordKey",
        u."PrincipalType",
        u."PrincipalID",
        BOOL_OR(u."CanRead"),
        BOOL_OR(u."CanUpdate"),
        BOOL_OR(u."CanDelete"),
        BOOL_OR(u."CanShare"),
        CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
        BOOL_OR(u."InheritUpHierarchy"),
        BOOL_OR(u."PropagatesToLinked"),
        u."SourceKind",
        u."SourceEntityID",
        u."SourceRecordKey",
        MAX(u."ExpiresAt")
    FROM (
        SELECT
            'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'::uuid AS "EntityID",
            i."ID" AS "RecordUUID",
            (i."ID")::text::varchar(350) AS "RecordKey",
            'Company'::varchar(50) AS "PrincipalType",
            (i."CompanyID")::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            TRUE AS "CanUpdate",
            FALSE AS "CanDelete",
            FALSE AS "CanShare",
            CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
            FALSE AS "InheritUpHierarchy",
            TRUE AS "PropagatesToLinked",
            'Company'::varchar(30) AS "SourceKind",
            'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'::uuid AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."ID" IS NOT NULL
  AND char_length((i."ID")::text) > 0
  AND (i."CompanyID")::uuid IS NOT NULL
    ) AS u
    GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

    RETURN NULL;
END;
$fn$;

COMMENT ON FUNCTION __mj_bizappsaccounting."trgJournalEntry_ProjectEntityAccessPolicy_func"() IS '@mj-rls-policy-hash: 565b63ea210d82a73019c82c494585e22ecab2e99d9db9b9b346c89d994118ea';

REVOKE ALL ON FUNCTION __mj_bizappsaccounting."trgJournalEntry_ProjectEntityAccessPolicy_func"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "trgJournalEntry_ProjectEntityAccessPolicy_ins" ON __mj_bizappsaccounting."JournalEntry";

DROP TRIGGER IF EXISTS "trgJournalEntry_ProjectEntityAccessPolicy_upd" ON __mj_bizappsaccounting."JournalEntry";

DROP TRIGGER IF EXISTS "trgJournalEntry_ProjectEntityAccessPolicy_del" ON __mj_bizappsaccounting."JournalEntry";

CREATE TRIGGER "trgJournalEntry_ProjectEntityAccessPolicy_ins"
AFTER INSERT ON __mj_bizappsaccounting."JournalEntry"
REFERENCING NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgJournalEntry_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgJournalEntry_ProjectEntityAccessPolicy_upd"
AFTER UPDATE ON __mj_bizappsaccounting."JournalEntry"
REFERENCING OLD TABLE AS old_tbl NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgJournalEntry_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgJournalEntry_ProjectEntityAccessPolicy_del"
AFTER DELETE ON __mj_bizappsaccounting."JournalEntry"
REFERENCING OLD TABLE AS old_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgJournalEntry_ProjectEntityAccessPolicy_func"();

DO $mj_rls_priv$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'mj_rls_bypass') THEN
        GRANT USAGE ON SCHEMA __mj_bizappsaccounting TO "mj_rls_bypass";
        GRANT SELECT ON __mj_bizappsaccounting."JournalEntry" TO "mj_rls_bypass";
        IF pg_has_role(current_user, 'mj_rls_bypass', 'MEMBER') THEN
            ALTER FUNCTION __mj_bizappsaccounting."trgJournalEntry_ProjectEntityAccessPolicy_func"() OWNER TO "mj_rls_bypass";
        END IF;
    END IF;
END $mj_rls_priv$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."trgTaxLiability_ProjectEntityAccessPolicy_func"()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, "__mj", __mj_bizappsaccounting, pg_temp
AS $fn$
-- @mj-rls-policy-hash: 72cb4ad7fbeeee3b2caaea48a7f5d33765ec66147cdebc361541652bdaeea85f
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '225AD8BA-D5D8-4C9F-8FAF-55243A69518F'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (o."ID")::text FROM old_tbl AS o);
        RETURN NULL;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NOT EXISTS (
            SELECT 1 FROM new_tbl AS n INNER JOIN old_tbl AS o ON n."ID" = o."ID" WHERE n."CompanyID" IS DISTINCT FROM o."CompanyID" OR n."ID" IS DISTINCT FROM o."ID"
        ) THEN
            RETURN NULL;
        END IF;
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '225AD8BA-D5D8-4C9F-8FAF-55243A69518F'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (
              SELECT (o."ID")::text FROM old_tbl AS o
              UNION
              SELECT (n."ID")::text FROM new_tbl AS n
          );
    ELSE
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '225AD8BA-D5D8-4C9F-8FAF-55243A69518F'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (n."ID")::text FROM new_tbl AS n);
    END IF;

    INSERT INTO "__mj"."RecordAccessGrant"
        ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
         "CanRead", "CanUpdate", "CanDelete", "CanShare",
         "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
         "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
    SELECT
        u."EntityID",
        u."RecordUUID",
        u."RecordKey",
        u."PrincipalType",
        u."PrincipalID",
        BOOL_OR(u."CanRead"),
        BOOL_OR(u."CanUpdate"),
        BOOL_OR(u."CanDelete"),
        BOOL_OR(u."CanShare"),
        CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
        BOOL_OR(u."InheritUpHierarchy"),
        BOOL_OR(u."PropagatesToLinked"),
        u."SourceKind",
        u."SourceEntityID",
        u."SourceRecordKey",
        MAX(u."ExpiresAt")
    FROM (
        SELECT
            '225AD8BA-D5D8-4C9F-8FAF-55243A69518F'::uuid AS "EntityID",
            i."ID" AS "RecordUUID",
            (i."ID")::text::varchar(350) AS "RecordKey",
            'Company'::varchar(50) AS "PrincipalType",
            (i."CompanyID")::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            TRUE AS "CanUpdate",
            FALSE AS "CanDelete",
            FALSE AS "CanShare",
            CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
            FALSE AS "InheritUpHierarchy",
            FALSE AS "PropagatesToLinked",
            'Company'::varchar(30) AS "SourceKind",
            '225AD8BA-D5D8-4C9F-8FAF-55243A69518F'::uuid AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."ID" IS NOT NULL
  AND char_length((i."ID")::text) > 0
  AND (i."CompanyID")::uuid IS NOT NULL
    ) AS u
    GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

    RETURN NULL;
END;
$fn$;

COMMENT ON FUNCTION __mj_bizappsaccounting."trgTaxLiability_ProjectEntityAccessPolicy_func"() IS '@mj-rls-policy-hash: 72cb4ad7fbeeee3b2caaea48a7f5d33765ec66147cdebc361541652bdaeea85f';

REVOKE ALL ON FUNCTION __mj_bizappsaccounting."trgTaxLiability_ProjectEntityAccessPolicy_func"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "trgTaxLiability_ProjectEntityAccessPolicy_ins" ON __mj_bizappsaccounting."TaxLiability";

DROP TRIGGER IF EXISTS "trgTaxLiability_ProjectEntityAccessPolicy_upd" ON __mj_bizappsaccounting."TaxLiability";

DROP TRIGGER IF EXISTS "trgTaxLiability_ProjectEntityAccessPolicy_del" ON __mj_bizappsaccounting."TaxLiability";

CREATE TRIGGER "trgTaxLiability_ProjectEntityAccessPolicy_ins"
AFTER INSERT ON __mj_bizappsaccounting."TaxLiability"
REFERENCING NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgTaxLiability_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgTaxLiability_ProjectEntityAccessPolicy_upd"
AFTER UPDATE ON __mj_bizappsaccounting."TaxLiability"
REFERENCING OLD TABLE AS old_tbl NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgTaxLiability_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgTaxLiability_ProjectEntityAccessPolicy_del"
AFTER DELETE ON __mj_bizappsaccounting."TaxLiability"
REFERENCING OLD TABLE AS old_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgTaxLiability_ProjectEntityAccessPolicy_func"();

DO $mj_rls_priv$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'mj_rls_bypass') THEN
        GRANT USAGE ON SCHEMA __mj_bizappsaccounting TO "mj_rls_bypass";
        GRANT SELECT ON __mj_bizappsaccounting."TaxLiability" TO "mj_rls_bypass";
        IF pg_has_role(current_user, 'mj_rls_bypass', 'MEMBER') THEN
            ALTER FUNCTION __mj_bizappsaccounting."trgTaxLiability_ProjectEntityAccessPolicy_func"() OWNER TO "mj_rls_bypass";
        END IF;
    END IF;
END $mj_rls_priv$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."trgCompanyTaxNexus_ProjectEntityAccessPolicy_func"()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, "__mj", __mj_bizappsaccounting, pg_temp
AS $fn$
-- @mj-rls-policy-hash: e08c97c7010cb3e44617f677d262dddd40dafd81360acfabdbb36315f26aacd4
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '7441813D-B9A2-47FC-BFF8-784628B7C78F'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (o."ID")::text FROM old_tbl AS o);
        RETURN NULL;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NOT EXISTS (
            SELECT 1 FROM new_tbl AS n INNER JOIN old_tbl AS o ON n."ID" = o."ID" WHERE n."CompanyID" IS DISTINCT FROM o."CompanyID" OR n."ID" IS DISTINCT FROM o."ID"
        ) THEN
            RETURN NULL;
        END IF;
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '7441813D-B9A2-47FC-BFF8-784628B7C78F'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (
              SELECT (o."ID")::text FROM old_tbl AS o
              UNION
              SELECT (n."ID")::text FROM new_tbl AS n
          );
    ELSE
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '7441813D-B9A2-47FC-BFF8-784628B7C78F'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (n."ID")::text FROM new_tbl AS n);
    END IF;

    INSERT INTO "__mj"."RecordAccessGrant"
        ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
         "CanRead", "CanUpdate", "CanDelete", "CanShare",
         "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
         "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
    SELECT
        u."EntityID",
        u."RecordUUID",
        u."RecordKey",
        u."PrincipalType",
        u."PrincipalID",
        BOOL_OR(u."CanRead"),
        BOOL_OR(u."CanUpdate"),
        BOOL_OR(u."CanDelete"),
        BOOL_OR(u."CanShare"),
        CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
        BOOL_OR(u."InheritUpHierarchy"),
        BOOL_OR(u."PropagatesToLinked"),
        u."SourceKind",
        u."SourceEntityID",
        u."SourceRecordKey",
        MAX(u."ExpiresAt")
    FROM (
        SELECT
            '7441813D-B9A2-47FC-BFF8-784628B7C78F'::uuid AS "EntityID",
            i."ID" AS "RecordUUID",
            (i."ID")::text::varchar(350) AS "RecordKey",
            'Company'::varchar(50) AS "PrincipalType",
            (i."CompanyID")::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            TRUE AS "CanUpdate",
            FALSE AS "CanDelete",
            FALSE AS "CanShare",
            CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
            FALSE AS "InheritUpHierarchy",
            FALSE AS "PropagatesToLinked",
            'Company'::varchar(30) AS "SourceKind",
            '7441813D-B9A2-47FC-BFF8-784628B7C78F'::uuid AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."ID" IS NOT NULL
  AND char_length((i."ID")::text) > 0
  AND (i."CompanyID")::uuid IS NOT NULL
    ) AS u
    GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

    RETURN NULL;
END;
$fn$;

COMMENT ON FUNCTION __mj_bizappsaccounting."trgCompanyTaxNexus_ProjectEntityAccessPolicy_func"() IS '@mj-rls-policy-hash: e08c97c7010cb3e44617f677d262dddd40dafd81360acfabdbb36315f26aacd4';

REVOKE ALL ON FUNCTION __mj_bizappsaccounting."trgCompanyTaxNexus_ProjectEntityAccessPolicy_func"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "trgCompanyTaxNexus_ProjectEntityAccessPolicy_ins" ON __mj_bizappsaccounting."CompanyTaxNexus";

DROP TRIGGER IF EXISTS "trgCompanyTaxNexus_ProjectEntityAccessPolicy_upd" ON __mj_bizappsaccounting."CompanyTaxNexus";

DROP TRIGGER IF EXISTS "trgCompanyTaxNexus_ProjectEntityAccessPolicy_del" ON __mj_bizappsaccounting."CompanyTaxNexus";

CREATE TRIGGER "trgCompanyTaxNexus_ProjectEntityAccessPolicy_ins"
AFTER INSERT ON __mj_bizappsaccounting."CompanyTaxNexus"
REFERENCING NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgCompanyTaxNexus_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgCompanyTaxNexus_ProjectEntityAccessPolicy_upd"
AFTER UPDATE ON __mj_bizappsaccounting."CompanyTaxNexus"
REFERENCING OLD TABLE AS old_tbl NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgCompanyTaxNexus_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgCompanyTaxNexus_ProjectEntityAccessPolicy_del"
AFTER DELETE ON __mj_bizappsaccounting."CompanyTaxNexus"
REFERENCING OLD TABLE AS old_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgCompanyTaxNexus_ProjectEntityAccessPolicy_func"();

DO $mj_rls_priv$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'mj_rls_bypass') THEN
        GRANT USAGE ON SCHEMA __mj_bizappsaccounting TO "mj_rls_bypass";
        GRANT SELECT ON __mj_bizappsaccounting."CompanyTaxNexus" TO "mj_rls_bypass";
        IF pg_has_role(current_user, 'mj_rls_bypass', 'MEMBER') THEN
            ALTER FUNCTION __mj_bizappsaccounting."trgCompanyTaxNexus_ProjectEntityAccessPolicy_func"() OWNER TO "mj_rls_bypass";
        END IF;
    END IF;
END $mj_rls_priv$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."trgIntercompanyAccountMatch_ProjectEntityAccessPolicy_func"()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, "__mj", __mj_bizappsaccounting, pg_temp
AS $fn$
-- @mj-rls-policy-hash: 2af29b28d2849e48e36494179ab94675b65e49bc50a2ef2af2adbe7be696837e
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (o."ID")::text FROM old_tbl AS o);
        RETURN NULL;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NOT EXISTS (
            SELECT 1 FROM new_tbl AS n INNER JOIN old_tbl AS o ON n."ID" = o."ID" WHERE n."ID" IS DISTINCT FROM o."ID" OR n."SourceCompanyID" IS DISTINCT FROM o."SourceCompanyID" OR n."TargetCompanyID" IS DISTINCT FROM o."TargetCompanyID"
        ) THEN
            RETURN NULL;
        END IF;
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (
              SELECT (o."ID")::text FROM old_tbl AS o
              UNION
              SELECT (n."ID")::text FROM new_tbl AS n
          );
    ELSE
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid
          AND rag."SourceKind" IN ('Company')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (n."ID")::text FROM new_tbl AS n);
    END IF;

    INSERT INTO "__mj"."RecordAccessGrant"
        ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
         "CanRead", "CanUpdate", "CanDelete", "CanShare",
         "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
         "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
    SELECT
        u."EntityID",
        u."RecordUUID",
        u."RecordKey",
        u."PrincipalType",
        u."PrincipalID",
        BOOL_OR(u."CanRead"),
        BOOL_OR(u."CanUpdate"),
        BOOL_OR(u."CanDelete"),
        BOOL_OR(u."CanShare"),
        CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
        BOOL_OR(u."InheritUpHierarchy"),
        BOOL_OR(u."PropagatesToLinked"),
        u."SourceKind",
        u."SourceEntityID",
        u."SourceRecordKey",
        MAX(u."ExpiresAt")
    FROM (
        SELECT
            '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid AS "EntityID",
            i."ID" AS "RecordUUID",
            (i."ID")::text::varchar(350) AS "RecordKey",
            'Company'::varchar(50) AS "PrincipalType",
            (i."SourceCompanyID")::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            TRUE AS "CanUpdate",
            FALSE AS "CanDelete",
            FALSE AS "CanShare",
            CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
            FALSE AS "InheritUpHierarchy",
            FALSE AS "PropagatesToLinked",
            'Company'::varchar(30) AS "SourceKind",
            '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."ID" IS NOT NULL
  AND char_length((i."ID")::text) > 0
  AND (i."SourceCompanyID")::uuid IS NOT NULL
        UNION ALL
        SELECT
            '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid AS "EntityID",
            i."ID" AS "RecordUUID",
            (i."ID")::text::varchar(350) AS "RecordKey",
            'Company'::varchar(50) AS "PrincipalType",
            (i."TargetCompanyID")::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            TRUE AS "CanUpdate",
            FALSE AS "CanDelete",
            FALSE AS "CanShare",
            CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
            FALSE AS "InheritUpHierarchy",
            FALSE AS "PropagatesToLinked",
            'Company'::varchar(30) AS "SourceKind",
            '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."ID" IS NOT NULL
  AND char_length((i."ID")::text) > 0
  AND (i."TargetCompanyID")::uuid IS NOT NULL
    ) AS u
    GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

    RETURN NULL;
END;
$fn$;

COMMENT ON FUNCTION __mj_bizappsaccounting."trgIntercompanyAccountMatch_ProjectEntityAccessPolicy_func"() IS '@mj-rls-policy-hash: 2af29b28d2849e48e36494179ab94675b65e49bc50a2ef2af2adbe7be696837e';

REVOKE ALL ON FUNCTION __mj_bizappsaccounting."trgIntercompanyAccountMatch_ProjectEntityAccessPolicy_func"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "trgIntercompanyAccountMatch_ProjectEntityAccessPolicy_ins" ON __mj_bizappsaccounting."IntercompanyAccountMatch";

DROP TRIGGER IF EXISTS "trgIntercompanyAccountMatch_ProjectEntityAccessPolicy_upd" ON __mj_bizappsaccounting."IntercompanyAccountMatch";

DROP TRIGGER IF EXISTS "trgIntercompanyAccountMatch_ProjectEntityAccessPolicy_del" ON __mj_bizappsaccounting."IntercompanyAccountMatch";

CREATE TRIGGER "trgIntercompanyAccountMatch_ProjectEntityAccessPolicy_ins"
AFTER INSERT ON __mj_bizappsaccounting."IntercompanyAccountMatch"
REFERENCING NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgIntercompanyAccountMatch_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgIntercompanyAccountMatch_ProjectEntityAccessPolicy_upd"
AFTER UPDATE ON __mj_bizappsaccounting."IntercompanyAccountMatch"
REFERENCING OLD TABLE AS old_tbl NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgIntercompanyAccountMatch_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgIntercompanyAccountMatch_ProjectEntityAccessPolicy_del"
AFTER DELETE ON __mj_bizappsaccounting."IntercompanyAccountMatch"
REFERENCING OLD TABLE AS old_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgIntercompanyAccountMatch_ProjectEntityAccessPolicy_func"();

DO $mj_rls_priv$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'mj_rls_bypass') THEN
        GRANT USAGE ON SCHEMA __mj_bizappsaccounting TO "mj_rls_bypass";
        GRANT SELECT ON __mj_bizappsaccounting."IntercompanyAccountMatch" TO "mj_rls_bypass";
        IF pg_has_role(current_user, 'mj_rls_bypass', 'MEMBER') THEN
            ALTER FUNCTION __mj_bizappsaccounting."trgIntercompanyAccountMatch_ProjectEntityAccessPolicy_func"() OWNER TO "mj_rls_bypass";
        END IF;
    END IF;
END $mj_rls_priv$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."trgFinanceException_ProjectEntityAccessPolicy_func"()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, "__mj", __mj_bizappsaccounting, pg_temp
AS $fn$
-- @mj-rls-policy-hash: 5865aa42e68b87db7ba4d302b7d10c5ef29002781bd3656639f03e6390b3806e
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid
          AND rag."SourceKind" IN ('Company', 'Owner')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (o."ID")::text FROM old_tbl AS o);
        RETURN NULL;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NOT EXISTS (
            SELECT 1 FROM new_tbl AS n INNER JOIN old_tbl AS o ON n."ID" = o."ID" WHERE n."CompanyID" IS DISTINCT FROM o."CompanyID" OR n."ID" IS DISTINCT FROM o."ID" OR n."SourceCreatedByUserID" IS DISTINCT FROM o."SourceCreatedByUserID"
        ) THEN
            RETURN NULL;
        END IF;
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid
          AND rag."SourceKind" IN ('Company', 'Owner')
          AND rag."SourceRecordKey" IN (
              SELECT (o."ID")::text FROM old_tbl AS o
              UNION
              SELECT (n."ID")::text FROM new_tbl AS n
          );
    ELSE
        DELETE FROM "__mj"."RecordAccessGrant" AS rag
        WHERE rag."SourceEntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid
          AND rag."SourceKind" IN ('Company', 'Owner')
          AND rag."SourceRecordKey" IN (SELECT DISTINCT (n."ID")::text FROM new_tbl AS n);
    END IF;

    INSERT INTO "__mj"."RecordAccessGrant"
        ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
         "CanRead", "CanUpdate", "CanDelete", "CanShare",
         "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
         "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
    SELECT
        u."EntityID",
        u."RecordUUID",
        u."RecordKey",
        u."PrincipalType",
        u."PrincipalID",
        BOOL_OR(u."CanRead"),
        BOOL_OR(u."CanUpdate"),
        BOOL_OR(u."CanDelete"),
        BOOL_OR(u."CanShare"),
        CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
        BOOL_OR(u."InheritUpHierarchy"),
        BOOL_OR(u."PropagatesToLinked"),
        u."SourceKind",
        u."SourceEntityID",
        u."SourceRecordKey",
        MAX(u."ExpiresAt")
    FROM (
        SELECT
            '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid AS "EntityID",
            i."ID" AS "RecordUUID",
            (i."ID")::text::varchar(350) AS "RecordKey",
            'Company'::varchar(50) AS "PrincipalType",
            (i."CompanyID")::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            TRUE AS "CanUpdate",
            FALSE AS "CanDelete",
            FALSE AS "CanShare",
            CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
            FALSE AS "InheritUpHierarchy",
            TRUE AS "PropagatesToLinked",
            'Company'::varchar(30) AS "SourceKind",
            '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."ID" IS NOT NULL
  AND char_length((i."ID")::text) > 0
  AND (i."CompanyID")::uuid IS NOT NULL
        UNION ALL
        SELECT
            '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid AS "EntityID",
            i."ID" AS "RecordUUID",
            (i."ID")::text::varchar(350) AS "RecordKey",
            'User'::varchar(50) AS "PrincipalType",
            (i."SourceCreatedByUserID")::uuid AS "PrincipalID",
            TRUE AS "CanRead",
            FALSE AS "CanUpdate",
            FALSE AS "CanDelete",
            FALSE AS "CanShare",
            CAST(0 AS SMALLINT) AS "MaxVisibilityTier",
            TRUE AS "InheritUpHierarchy",
            FALSE AS "PropagatesToLinked",
            'Owner'::varchar(30) AS "SourceKind",
            '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid AS "SourceEntityID",
            (i."ID")::text::varchar(250) AS "SourceRecordKey",
            NULL::timestamptz AS "ExpiresAt"
        FROM new_tbl AS i
        WHERE i."ID" IS NOT NULL
  AND char_length((i."ID")::text) > 0
  AND (i."SourceCreatedByUserID")::uuid IS NOT NULL
    ) AS u
    GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

    RETURN NULL;
END;
$fn$;

COMMENT ON FUNCTION __mj_bizappsaccounting."trgFinanceException_ProjectEntityAccessPolicy_func"() IS '@mj-rls-policy-hash: 5865aa42e68b87db7ba4d302b7d10c5ef29002781bd3656639f03e6390b3806e';

REVOKE ALL ON FUNCTION __mj_bizappsaccounting."trgFinanceException_ProjectEntityAccessPolicy_func"() FROM PUBLIC;

DROP TRIGGER IF EXISTS "trgFinanceException_ProjectEntityAccessPolicy_ins" ON __mj_bizappsaccounting."FinanceException";

DROP TRIGGER IF EXISTS "trgFinanceException_ProjectEntityAccessPolicy_upd" ON __mj_bizappsaccounting."FinanceException";

DROP TRIGGER IF EXISTS "trgFinanceException_ProjectEntityAccessPolicy_del" ON __mj_bizappsaccounting."FinanceException";

CREATE TRIGGER "trgFinanceException_ProjectEntityAccessPolicy_ins"
AFTER INSERT ON __mj_bizappsaccounting."FinanceException"
REFERENCING NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgFinanceException_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgFinanceException_ProjectEntityAccessPolicy_upd"
AFTER UPDATE ON __mj_bizappsaccounting."FinanceException"
REFERENCING OLD TABLE AS old_tbl NEW TABLE AS new_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgFinanceException_ProjectEntityAccessPolicy_func"();

CREATE TRIGGER "trgFinanceException_ProjectEntityAccessPolicy_del"
AFTER DELETE ON __mj_bizappsaccounting."FinanceException"
REFERENCING OLD TABLE AS old_tbl
FOR EACH STATEMENT
EXECUTE FUNCTION __mj_bizappsaccounting."trgFinanceException_ProjectEntityAccessPolicy_func"();

DO $mj_rls_priv$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'mj_rls_bypass') THEN
        GRANT USAGE ON SCHEMA __mj_bizappsaccounting TO "mj_rls_bypass";
        GRANT SELECT ON __mj_bizappsaccounting."FinanceException" TO "mj_rls_bypass";
        IF pg_has_role(current_user, 'mj_rls_bypass', 'MEMBER') THEN
            ALTER FUNCTION __mj_bizappsaccounting."trgFinanceException_ProjectEntityAccessPolicy_func"() OWNER TO "mj_rls_bypass";
        END IF;
    END IF;
END $mj_rls_priv$;

-- -----------------------------------------------------------------------------
-- Atomic Backfill-Before-Flip Transaction
-- -----------------------------------------------------------------------------
BEGIN;

-- Backfill RecordHierarchyClosure (Containment) for MJ_BizApps_Accounting: Accounting Company Profiles (ParentAccountingCompanyID)
DELETE FROM __mj."RecordHierarchyClosure"
WHERE "EntityID" = '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid AND "InheritanceScope" = 'Containment';

WITH RECURSIVE _hier AS (
    SELECT
        t."ID" AS ancestor_uuid,
        t."ID" AS descendant_uuid,
        0 AS depth,
        ARRAY[t."ID"] AS visited
    FROM __mj_bizappsaccounting."AccountingCompanyProfile" AS t
    UNION ALL
    SELECT
        p.ancestor_uuid,
        c."ID" AS descendant_uuid,
        p.depth + 1 AS depth,
        p.visited || c."ID"
    FROM _hier AS p
    INNER JOIN __mj_bizappsaccounting."AccountingCompanyProfile" AS c
        ON c."ParentAccountingCompanyID" = p.descendant_uuid
    WHERE p.depth < 32
      AND NOT (c."ID" = ANY(p.visited))
)
INSERT INTO __mj."RecordHierarchyClosure"
    ("EntityID", "AncestorUUID", "DescendantUUID", "AncestorKey", "DescendantKey", "Depth", "InheritanceScope")
SELECT
    '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid,
    ancestor_uuid,
    descendant_uuid,
    lower(ancestor_uuid::text),
    lower(descendant_uuid::text),
    MIN(depth),
    'Containment'
FROM _hier
GROUP BY ancestor_uuid, descendant_uuid;

-- Backfill RecordAccessGrant from MJ_BizApps_Accounting: Accounting Company Profiles
DELETE FROM __mj."RecordAccessGrant"
WHERE "SourceEntityID" = '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid AND "SourceKind" IN ('Company', 'Owner');

INSERT INTO __mj."RecordAccessGrant"
    ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
     "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
     "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
SELECT
    u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID",
    BOOL_OR(u."CanRead"), BOOL_OR(u."CanUpdate"), BOOL_OR(u."CanDelete"), BOOL_OR(u."CanShare"),
    CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
    BOOL_OR(u."InheritUpHierarchy"), BOOL_OR(u."PropagatesToLinked"),
    u."SourceKind", u."SourceEntityID", u."SourceRecordKey", MAX(u."ExpiresAt")
FROM (
    SELECT
        '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid AS "EntityID",
        src."ID" AS "RecordUUID",
        lower(src."ID"::text)::varchar(350) AS "RecordKey",
        'Company'::varchar(50) AS "PrincipalType",
        src."ID" AS "PrincipalID",
        TRUE AS "CanRead",
        TRUE AS "CanUpdate",
        FALSE AS "CanDelete",
        FALSE AS "CanShare",
        CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
        FALSE AS "InheritUpHierarchy",
        TRUE AS "PropagatesToLinked",
        'Company'::varchar(30) AS "SourceKind",
        '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid AS "SourceEntityID",
        lower(src."ID"::text)::varchar(250) AS "SourceRecordKey",
        NULL::timestamptz AS "ExpiresAt"
    FROM __mj_bizappsaccounting."AccountingCompanyProfile" AS src
    WHERE src."ID" IS NOT NULL AND src."ID" IS NOT NULL
    UNION ALL
    SELECT
        '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid AS "EntityID",
        src."ID" AS "RecordUUID",
        lower(src."ID"::text)::varchar(350) AS "RecordKey",
        'User'::varchar(50) AS "PrincipalType",
        src."ApprovalCFOUserID" AS "PrincipalID",
        TRUE AS "CanRead",
        TRUE AS "CanUpdate",
        FALSE AS "CanDelete",
        FALSE AS "CanShare",
        CAST(0 AS SMALLINT) AS "MaxVisibilityTier",
        TRUE AS "InheritUpHierarchy",
        FALSE AS "PropagatesToLinked",
        'Owner'::varchar(30) AS "SourceKind",
        '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid AS "SourceEntityID",
        lower(src."ID"::text)::varchar(250) AS "SourceRecordKey",
        NULL::timestamptz AS "ExpiresAt"
    FROM __mj_bizappsaccounting."AccountingCompanyProfile" AS src
    WHERE src."ID" IS NOT NULL AND src."ApprovalCFOUserID" IS NOT NULL
) AS u
GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

-- Backfill RecordAccessGrant from MJ_BizApps_Accounting: GL Accounts
DELETE FROM __mj."RecordAccessGrant"
WHERE "SourceEntityID" = '690BE4C8-C8F2-4067-B48B-57C0671B05A5'::uuid AND "SourceKind" IN ('Company');

INSERT INTO __mj."RecordAccessGrant"
    ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
     "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
     "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
SELECT
    u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID",
    BOOL_OR(u."CanRead"), BOOL_OR(u."CanUpdate"), BOOL_OR(u."CanDelete"), BOOL_OR(u."CanShare"),
    CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
    BOOL_OR(u."InheritUpHierarchy"), BOOL_OR(u."PropagatesToLinked"),
    u."SourceKind", u."SourceEntityID", u."SourceRecordKey", MAX(u."ExpiresAt")
FROM (
    SELECT
        '690BE4C8-C8F2-4067-B48B-57C0671B05A5'::uuid AS "EntityID",
        src."ID" AS "RecordUUID",
        lower(src."ID"::text)::varchar(350) AS "RecordKey",
        'Company'::varchar(50) AS "PrincipalType",
        src."CompanyID" AS "PrincipalID",
        TRUE AS "CanRead",
        TRUE AS "CanUpdate",
        FALSE AS "CanDelete",
        FALSE AS "CanShare",
        CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
        FALSE AS "InheritUpHierarchy",
        TRUE AS "PropagatesToLinked",
        'Company'::varchar(30) AS "SourceKind",
        '690BE4C8-C8F2-4067-B48B-57C0671B05A5'::uuid AS "SourceEntityID",
        lower(src."ID"::text)::varchar(250) AS "SourceRecordKey",
        NULL::timestamptz AS "ExpiresAt"
    FROM __mj_bizappsaccounting."GLAccount" AS src
    WHERE src."ID" IS NOT NULL AND src."CompanyID" IS NOT NULL
) AS u
GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

-- Backfill RecordAccessGrant from MJ_BizApps_Accounting: Journal Entry Batches
DELETE FROM __mj."RecordAccessGrant"
WHERE "SourceEntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'::uuid AND "SourceKind" IN ('Company');

INSERT INTO __mj."RecordAccessGrant"
    ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
     "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
     "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
SELECT
    u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID",
    BOOL_OR(u."CanRead"), BOOL_OR(u."CanUpdate"), BOOL_OR(u."CanDelete"), BOOL_OR(u."CanShare"),
    CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
    BOOL_OR(u."InheritUpHierarchy"), BOOL_OR(u."PropagatesToLinked"),
    u."SourceKind", u."SourceEntityID", u."SourceRecordKey", MAX(u."ExpiresAt")
FROM (
    SELECT
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112'::uuid AS "EntityID",
        src."ID" AS "RecordUUID",
        lower(src."ID"::text)::varchar(350) AS "RecordKey",
        'Company'::varchar(50) AS "PrincipalType",
        src."CompanyID" AS "PrincipalID",
        TRUE AS "CanRead",
        TRUE AS "CanUpdate",
        FALSE AS "CanDelete",
        FALSE AS "CanShare",
        CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
        FALSE AS "InheritUpHierarchy",
        TRUE AS "PropagatesToLinked",
        'Company'::varchar(30) AS "SourceKind",
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112'::uuid AS "SourceEntityID",
        lower(src."ID"::text)::varchar(250) AS "SourceRecordKey",
        NULL::timestamptz AS "ExpiresAt"
    FROM __mj_bizappsaccounting."JournalEntryBatch" AS src
    WHERE src."ID" IS NOT NULL AND src."CompanyID" IS NOT NULL
) AS u
GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

-- Backfill RecordAccessGrant from MJ_BizApps_Accounting: Journal Entries
DELETE FROM __mj."RecordAccessGrant"
WHERE "SourceEntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'::uuid AND "SourceKind" IN ('Company');

INSERT INTO __mj."RecordAccessGrant"
    ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
     "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
     "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
SELECT
    u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID",
    BOOL_OR(u."CanRead"), BOOL_OR(u."CanUpdate"), BOOL_OR(u."CanDelete"), BOOL_OR(u."CanShare"),
    CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
    BOOL_OR(u."InheritUpHierarchy"), BOOL_OR(u."PropagatesToLinked"),
    u."SourceKind", u."SourceEntityID", u."SourceRecordKey", MAX(u."ExpiresAt")
FROM (
    SELECT
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'::uuid AS "EntityID",
        src."ID" AS "RecordUUID",
        lower(src."ID"::text)::varchar(350) AS "RecordKey",
        'Company'::varchar(50) AS "PrincipalType",
        src."CompanyID" AS "PrincipalID",
        TRUE AS "CanRead",
        TRUE AS "CanUpdate",
        FALSE AS "CanDelete",
        FALSE AS "CanShare",
        CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
        FALSE AS "InheritUpHierarchy",
        TRUE AS "PropagatesToLinked",
        'Company'::varchar(30) AS "SourceKind",
        'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'::uuid AS "SourceEntityID",
        lower(src."ID"::text)::varchar(250) AS "SourceRecordKey",
        NULL::timestamptz AS "ExpiresAt"
    FROM __mj_bizappsaccounting."JournalEntry" AS src
    WHERE src."ID" IS NOT NULL AND src."CompanyID" IS NOT NULL
) AS u
GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

-- Backfill RecordAccessGrant from MJ_BizApps_Accounting: Tax Liabilities
DELETE FROM __mj."RecordAccessGrant"
WHERE "SourceEntityID" = '225AD8BA-D5D8-4C9F-8FAF-55243A69518F'::uuid AND "SourceKind" IN ('Company');

INSERT INTO __mj."RecordAccessGrant"
    ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
     "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
     "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
SELECT
    u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID",
    BOOL_OR(u."CanRead"), BOOL_OR(u."CanUpdate"), BOOL_OR(u."CanDelete"), BOOL_OR(u."CanShare"),
    CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
    BOOL_OR(u."InheritUpHierarchy"), BOOL_OR(u."PropagatesToLinked"),
    u."SourceKind", u."SourceEntityID", u."SourceRecordKey", MAX(u."ExpiresAt")
FROM (
    SELECT
        '225AD8BA-D5D8-4C9F-8FAF-55243A69518F'::uuid AS "EntityID",
        src."ID" AS "RecordUUID",
        lower(src."ID"::text)::varchar(350) AS "RecordKey",
        'Company'::varchar(50) AS "PrincipalType",
        src."CompanyID" AS "PrincipalID",
        TRUE AS "CanRead",
        TRUE AS "CanUpdate",
        FALSE AS "CanDelete",
        FALSE AS "CanShare",
        CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
        FALSE AS "InheritUpHierarchy",
        FALSE AS "PropagatesToLinked",
        'Company'::varchar(30) AS "SourceKind",
        '225AD8BA-D5D8-4C9F-8FAF-55243A69518F'::uuid AS "SourceEntityID",
        lower(src."ID"::text)::varchar(250) AS "SourceRecordKey",
        NULL::timestamptz AS "ExpiresAt"
    FROM __mj_bizappsaccounting."TaxLiability" AS src
    WHERE src."ID" IS NOT NULL AND src."CompanyID" IS NOT NULL
) AS u
GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

-- Backfill RecordAccessGrant from MJ_BizApps_Accounting: Company Tax Nexus
DELETE FROM __mj."RecordAccessGrant"
WHERE "SourceEntityID" = '7441813D-B9A2-47FC-BFF8-784628B7C78F'::uuid AND "SourceKind" IN ('Company');

INSERT INTO __mj."RecordAccessGrant"
    ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
     "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
     "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
SELECT
    u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID",
    BOOL_OR(u."CanRead"), BOOL_OR(u."CanUpdate"), BOOL_OR(u."CanDelete"), BOOL_OR(u."CanShare"),
    CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
    BOOL_OR(u."InheritUpHierarchy"), BOOL_OR(u."PropagatesToLinked"),
    u."SourceKind", u."SourceEntityID", u."SourceRecordKey", MAX(u."ExpiresAt")
FROM (
    SELECT
        '7441813D-B9A2-47FC-BFF8-784628B7C78F'::uuid AS "EntityID",
        src."ID" AS "RecordUUID",
        lower(src."ID"::text)::varchar(350) AS "RecordKey",
        'Company'::varchar(50) AS "PrincipalType",
        src."CompanyID" AS "PrincipalID",
        TRUE AS "CanRead",
        TRUE AS "CanUpdate",
        FALSE AS "CanDelete",
        FALSE AS "CanShare",
        CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
        FALSE AS "InheritUpHierarchy",
        FALSE AS "PropagatesToLinked",
        'Company'::varchar(30) AS "SourceKind",
        '7441813D-B9A2-47FC-BFF8-784628B7C78F'::uuid AS "SourceEntityID",
        lower(src."ID"::text)::varchar(250) AS "SourceRecordKey",
        NULL::timestamptz AS "ExpiresAt"
    FROM __mj_bizappsaccounting."CompanyTaxNexus" AS src
    WHERE src."ID" IS NOT NULL AND src."CompanyID" IS NOT NULL
) AS u
GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

-- Backfill RecordAccessGrant from MJ_BizApps_Accounting: Intercompany Account Matches
DELETE FROM __mj."RecordAccessGrant"
WHERE "SourceEntityID" = '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid AND "SourceKind" IN ('Company');

INSERT INTO __mj."RecordAccessGrant"
    ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
     "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
     "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
SELECT
    u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID",
    BOOL_OR(u."CanRead"), BOOL_OR(u."CanUpdate"), BOOL_OR(u."CanDelete"), BOOL_OR(u."CanShare"),
    CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
    BOOL_OR(u."InheritUpHierarchy"), BOOL_OR(u."PropagatesToLinked"),
    u."SourceKind", u."SourceEntityID", u."SourceRecordKey", MAX(u."ExpiresAt")
FROM (
    SELECT
        '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid AS "EntityID",
        src."ID" AS "RecordUUID",
        lower(src."ID"::text)::varchar(350) AS "RecordKey",
        'Company'::varchar(50) AS "PrincipalType",
        src."SourceCompanyID" AS "PrincipalID",
        TRUE AS "CanRead",
        TRUE AS "CanUpdate",
        FALSE AS "CanDelete",
        FALSE AS "CanShare",
        CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
        FALSE AS "InheritUpHierarchy",
        FALSE AS "PropagatesToLinked",
        'Company'::varchar(30) AS "SourceKind",
        '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid AS "SourceEntityID",
        lower(src."ID"::text)::varchar(250) AS "SourceRecordKey",
        NULL::timestamptz AS "ExpiresAt"
    FROM __mj_bizappsaccounting."IntercompanyAccountMatch" AS src
    WHERE src."ID" IS NOT NULL AND src."SourceCompanyID" IS NOT NULL
    UNION ALL
    SELECT
        '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid AS "EntityID",
        src."ID" AS "RecordUUID",
        lower(src."ID"::text)::varchar(350) AS "RecordKey",
        'Company'::varchar(50) AS "PrincipalType",
        src."TargetCompanyID" AS "PrincipalID",
        TRUE AS "CanRead",
        TRUE AS "CanUpdate",
        FALSE AS "CanDelete",
        FALSE AS "CanShare",
        CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
        FALSE AS "InheritUpHierarchy",
        FALSE AS "PropagatesToLinked",
        'Company'::varchar(30) AS "SourceKind",
        '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid AS "SourceEntityID",
        lower(src."ID"::text)::varchar(250) AS "SourceRecordKey",
        NULL::timestamptz AS "ExpiresAt"
    FROM __mj_bizappsaccounting."IntercompanyAccountMatch" AS src
    WHERE src."ID" IS NOT NULL AND src."TargetCompanyID" IS NOT NULL
) AS u
GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

-- Backfill RecordAccessGrant from MJ_BizApps_Accounting: Finance Exceptions
DELETE FROM __mj."RecordAccessGrant"
WHERE "SourceEntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid AND "SourceKind" IN ('Company', 'Owner');

INSERT INTO __mj."RecordAccessGrant"
    ("EntityID", "RecordUUID", "RecordKey", "PrincipalType", "PrincipalID",
     "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "MaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked",
     "SourceKind", "SourceEntityID", "SourceRecordKey", "ExpiresAt")
SELECT
    u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID",
    BOOL_OR(u."CanRead"), BOOL_OR(u."CanUpdate"), BOOL_OR(u."CanDelete"), BOOL_OR(u."CanShare"),
    CAST(MAX(u."MaxVisibilityTier") AS SMALLINT),
    BOOL_OR(u."InheritUpHierarchy"), BOOL_OR(u."PropagatesToLinked"),
    u."SourceKind", u."SourceEntityID", u."SourceRecordKey", MAX(u."ExpiresAt")
FROM (
    SELECT
        '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid AS "EntityID",
        src."ID" AS "RecordUUID",
        lower(src."ID"::text)::varchar(350) AS "RecordKey",
        'Company'::varchar(50) AS "PrincipalType",
        src."CompanyID" AS "PrincipalID",
        TRUE AS "CanRead",
        TRUE AS "CanUpdate",
        FALSE AS "CanDelete",
        FALSE AS "CanShare",
        CAST(1 AS SMALLINT) AS "MaxVisibilityTier",
        FALSE AS "InheritUpHierarchy",
        TRUE AS "PropagatesToLinked",
        'Company'::varchar(30) AS "SourceKind",
        '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid AS "SourceEntityID",
        lower(src."ID"::text)::varchar(250) AS "SourceRecordKey",
        NULL::timestamptz AS "ExpiresAt"
    FROM __mj_bizappsaccounting."FinanceException" AS src
    WHERE src."ID" IS NOT NULL AND src."CompanyID" IS NOT NULL
    UNION ALL
    SELECT
        '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid AS "EntityID",
        src."ID" AS "RecordUUID",
        lower(src."ID"::text)::varchar(350) AS "RecordKey",
        'User'::varchar(50) AS "PrincipalType",
        src."SourceCreatedByUserID" AS "PrincipalID",
        TRUE AS "CanRead",
        FALSE AS "CanUpdate",
        FALSE AS "CanDelete",
        FALSE AS "CanShare",
        CAST(0 AS SMALLINT) AS "MaxVisibilityTier",
        TRUE AS "InheritUpHierarchy",
        FALSE AS "PropagatesToLinked",
        'Owner'::varchar(30) AS "SourceKind",
        '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid AS "SourceEntityID",
        lower(src."ID"::text)::varchar(250) AS "SourceRecordKey",
        NULL::timestamptz AS "ExpiresAt"
    FROM __mj_bizappsaccounting."FinanceException" AS src
    WHERE src."ID" IS NOT NULL AND src."SourceCreatedByUserID" IS NOT NULL
) AS u
GROUP BY u."EntityID", u."RecordUUID", u."RecordKey", u."PrincipalType", u."PrincipalID", u."SourceKind", u."SourceEntityID", u."SourceRecordKey";

-- Upsert declarative EntityAccessPolicy metadata
INSERT INTO __mj."EntityAccessPolicy"
    ("ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
     "PrincipalSourceType", "PrincipalIDField", "DefaultMaxVisibilityTier", "InheritUpHierarchy",
     "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence")
VALUES ('AC34DC40-B8AF-54D2-8B30-2A822FA51276'::uuid, '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid, 'Accounting Company Profiles - Company Isolation', 'Accounting Company Profiles - Company Isolation (Company)', 'Company', '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid, 'ID',
        'Company', 'ID', 1, FALSE,
        TRUE, TRUE, TRUE, FALSE, FALSE,
        NULL, NULL, TRUE, 10)
ON CONFLICT DO NOTHING;
INSERT INTO __mj."EntityAccessPolicy"
    ("ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
     "PrincipalSourceType", "PrincipalIDField", "DefaultMaxVisibilityTier", "InheritUpHierarchy",
     "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence")
VALUES ('AE55086E-65FB-5E9F-9B1D-AB87FA19F97C'::uuid, '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid, 'Accounting Company Profiles - Approval CFO Owner', 'Accounting Company Profiles - Approval CFO Owner (Owner)', 'Owner', '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid, 'ID',
        'User', 'ApprovalCFOUserID', 0, TRUE,
        FALSE, TRUE, TRUE, FALSE, FALSE,
        NULL, NULL, TRUE, 20)
ON CONFLICT DO NOTHING;
INSERT INTO __mj."EntityAccessPolicy"
    ("ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
     "PrincipalSourceType", "PrincipalIDField", "DefaultMaxVisibilityTier", "InheritUpHierarchy",
     "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence")
VALUES ('7A3FEB3E-A8CE-5B4C-A981-AAB20D91E13F'::uuid, '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid, 'Accounting Company Profiles - Parent Company Containment', 'Accounting Company Profiles - Parent Company Containment (ParentInherit)', 'ParentInherit', '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid, 'ID',
        NULL, NULL, 1, FALSE,
        FALSE, TRUE, FALSE, FALSE, FALSE,
        'ParentAccountingCompanyID', NULL, TRUE, 30)
ON CONFLICT DO NOTHING;
INSERT INTO __mj."EntityAccessPolicy"
    ("ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
     "PrincipalSourceType", "PrincipalIDField", "DefaultMaxVisibilityTier", "InheritUpHierarchy",
     "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence")
VALUES ('69469CE4-63B5-5DE9-988D-DFC3E5BE4D26'::uuid, '690BE4C8-C8F2-4067-B48B-57C0671B05A5'::uuid, 'GL Accounts - Company Isolation', 'GL Accounts - Company Isolation (Company)', 'Company', '690BE4C8-C8F2-4067-B48B-57C0671B05A5'::uuid, 'ID',
        'Company', 'CompanyID', 1, FALSE,
        TRUE, TRUE, TRUE, FALSE, FALSE,
        NULL, NULL, TRUE, 10)
ON CONFLICT DO NOTHING;
INSERT INTO __mj."EntityAccessPolicy"
    ("ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
     "PrincipalSourceType", "PrincipalIDField", "DefaultMaxVisibilityTier", "InheritUpHierarchy",
     "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence")
VALUES ('69AF156A-C726-515A-8688-9002B04AA590'::uuid, '87AD37E9-62F9-4F0E-A15B-F64ADF009112'::uuid, 'Journal Entry Batches - Company Isolation', 'Journal Entry Batches - Company Isolation (Company)', 'Company', '87AD37E9-62F9-4F0E-A15B-F64ADF009112'::uuid, 'ID',
        'Company', 'CompanyID', 1, FALSE,
        TRUE, TRUE, TRUE, FALSE, FALSE,
        NULL, NULL, TRUE, 10)
ON CONFLICT DO NOTHING;
INSERT INTO __mj."EntityAccessPolicy"
    ("ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
     "PrincipalSourceType", "PrincipalIDField", "DefaultMaxVisibilityTier", "InheritUpHierarchy",
     "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence")
VALUES ('3FD838A9-2F8E-5824-9980-6D2075FB24A3'::uuid, 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'::uuid, 'Journal Entries - Company Isolation', 'Journal Entries - Company Isolation (Company)', 'Company', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'::uuid, 'ID',
        'Company', 'CompanyID', 1, FALSE,
        TRUE, TRUE, TRUE, FALSE, FALSE,
        NULL, NULL, TRUE, 10)
ON CONFLICT DO NOTHING;
INSERT INTO __mj."EntityAccessPolicy"
    ("ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
     "PrincipalSourceType", "PrincipalIDField", "DefaultMaxVisibilityTier", "InheritUpHierarchy",
     "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence")
VALUES ('CC16DAC9-659D-5D77-8FB6-1BE566F8E557'::uuid, 'D70C29F6-F5A1-472C-B267-67CE7C2C2319'::uuid, 'Journal Entry Lines - Inherit From Journal Entry', 'Journal Entry Lines - Inherit From Journal Entry (ParentInherit)', 'ParentInherit', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'::uuid, 'ID',
        NULL, NULL, 1, FALSE,
        FALSE, TRUE, TRUE, TRUE, FALSE,
        'JournalEntryID', NULL, TRUE, 10)
ON CONFLICT DO NOTHING;
INSERT INTO __mj."EntityAccessPolicy"
    ("ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
     "PrincipalSourceType", "PrincipalIDField", "DefaultMaxVisibilityTier", "InheritUpHierarchy",
     "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence")
VALUES ('8E8F4EBC-5730-5CB1-8EC2-6A6FBDA019C7'::uuid, '225AD8BA-D5D8-4C9F-8FAF-55243A69518F'::uuid, 'Tax Liabilities - Company Isolation', 'Tax Liabilities - Company Isolation (Company)', 'Company', '225AD8BA-D5D8-4C9F-8FAF-55243A69518F'::uuid, 'ID',
        'Company', 'CompanyID', 1, FALSE,
        FALSE, TRUE, TRUE, FALSE, FALSE,
        NULL, NULL, TRUE, 10)
ON CONFLICT DO NOTHING;
INSERT INTO __mj."EntityAccessPolicy"
    ("ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
     "PrincipalSourceType", "PrincipalIDField", "DefaultMaxVisibilityTier", "InheritUpHierarchy",
     "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence")
VALUES ('02200ACD-245E-5B2D-AA51-A0C42957A992'::uuid, '7441813D-B9A2-47FC-BFF8-784628B7C78F'::uuid, 'Company Tax Nexus - Company Isolation', 'Company Tax Nexus - Company Isolation (Company)', 'Company', '7441813D-B9A2-47FC-BFF8-784628B7C78F'::uuid, 'ID',
        'Company', 'CompanyID', 1, FALSE,
        FALSE, TRUE, TRUE, FALSE, FALSE,
        NULL, NULL, TRUE, 10)
ON CONFLICT DO NOTHING;
INSERT INTO __mj."EntityAccessPolicy"
    ("ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
     "PrincipalSourceType", "PrincipalIDField", "DefaultMaxVisibilityTier", "InheritUpHierarchy",
     "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence")
VALUES ('E59DD1EC-D551-5A86-96ED-C79003B67E04'::uuid, 'ED8DE594-26FD-4834-9DE7-B955681AC228'::uuid, 'GL Account Links - Inherit From GL Account', 'GL Account Links - Inherit From GL Account (ParentInherit)', 'ParentInherit', '690BE4C8-C8F2-4067-B48B-57C0671B05A5'::uuid, 'ID',
        NULL, NULL, 1, FALSE,
        FALSE, TRUE, TRUE, TRUE, FALSE,
        'GLAccountID', NULL, TRUE, 10)
ON CONFLICT DO NOTHING;
INSERT INTO __mj."EntityAccessPolicy"
    ("ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
     "PrincipalSourceType", "PrincipalIDField", "DefaultMaxVisibilityTier", "InheritUpHierarchy",
     "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence")
VALUES ('604087A7-1D25-579F-90E6-103FC7886353'::uuid, '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid, 'Intercompany Account Matches - Source Company Isolation', 'Intercompany Account Matches - Source Company Isolation (Company)', 'Company', '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid, 'ID',
        'Company', 'SourceCompanyID', 1, FALSE,
        FALSE, TRUE, TRUE, FALSE, FALSE,
        NULL, NULL, TRUE, 10)
ON CONFLICT DO NOTHING;
INSERT INTO __mj."EntityAccessPolicy"
    ("ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
     "PrincipalSourceType", "PrincipalIDField", "DefaultMaxVisibilityTier", "InheritUpHierarchy",
     "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence")
VALUES ('4A86CBB2-5DE6-5848-A08F-F4C030BB5A3D'::uuid, '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid, 'Intercompany Account Matches - Target Company Isolation', 'Intercompany Account Matches - Target Company Isolation (Company)', 'Company', '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid, 'ID',
        'Company', 'TargetCompanyID', 1, FALSE,
        FALSE, TRUE, TRUE, FALSE, FALSE,
        NULL, NULL, TRUE, 20)
ON CONFLICT DO NOTHING;
INSERT INTO __mj."EntityAccessPolicy"
    ("ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
     "PrincipalSourceType", "PrincipalIDField", "DefaultMaxVisibilityTier", "InheritUpHierarchy",
     "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence")
VALUES ('001BC38B-7A34-5FB2-8F38-3F68406F90B0'::uuid, '0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7'::uuid, 'Intercompany Account Match Dimensions - Inherit From Match', 'Intercompany Account Match Dimensions - Inherit From Match (ParentInherit)', 'ParentInherit', '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid, 'ID',
        NULL, NULL, 1, FALSE,
        FALSE, TRUE, TRUE, TRUE, FALSE,
        'IntercompanyAccountMatchID', NULL, TRUE, 10)
ON CONFLICT DO NOTHING;
INSERT INTO __mj."EntityAccessPolicy"
    ("ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
     "PrincipalSourceType", "PrincipalIDField", "DefaultMaxVisibilityTier", "InheritUpHierarchy",
     "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence")
VALUES ('46E7D6EB-0414-5E33-BDD3-81A8FDF96E3F'::uuid, '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid, 'Finance Exceptions - Company Isolation', 'Finance Exceptions - Company Isolation (Company)', 'Company', '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid, 'ID',
        'Company', 'CompanyID', 1, FALSE,
        TRUE, TRUE, TRUE, FALSE, FALSE,
        NULL, NULL, TRUE, 10)
ON CONFLICT DO NOTHING;
INSERT INTO __mj."EntityAccessPolicy"
    ("ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
     "PrincipalSourceType", "PrincipalIDField", "DefaultMaxVisibilityTier", "InheritUpHierarchy",
     "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence")
VALUES ('B964A524-2C9D-5CA7-A366-5D890A90D225'::uuid, '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid, 'Finance Exceptions - Source Creator Owner', 'Finance Exceptions - Source Creator Owner (Owner)', 'Owner', '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid, 'ID',
        'User', 'SourceCreatedByUserID', 0, TRUE,
        FALSE, TRUE, FALSE, FALSE, FALSE,
        NULL, NULL, TRUE, 20)
ON CONFLICT DO NOTHING;
INSERT INTO __mj."EntityAccessPolicy"
    ("ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
     "PrincipalSourceType", "PrincipalIDField", "DefaultMaxVisibilityTier", "InheritUpHierarchy",
     "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence")
VALUES ('4DAD7D99-4712-5AC6-8E47-BF1149B62FD8'::uuid, 'B99CF741-55CC-411B-AB2E-CA70E05167CE'::uuid, 'Journal Entry Line Dimensions - Scope Via Journal Entry', 'Inherits multi-company access from JournalEntry via JournalEntryLineID.', 'CustomProjector', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'::uuid, 'ID',
        NULL, NULL, 1, FALSE,
        FALSE, TRUE, TRUE, FALSE, FALSE,
        NULL, NULL, TRUE, 10)
ON CONFLICT DO NOTHING;
INSERT INTO __mj."EntityAccessPolicy"
    ("ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
     "PrincipalSourceType", "PrincipalIDField", "DefaultMaxVisibilityTier", "InheritUpHierarchy",
     "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare",
     "ParentEntityField", "ConditionRulesJSON", "IsActive", "Sequence")
VALUES ('308A4C7E-F9B1-5913-B0F6-B8B3FEED20DB'::uuid, '0F2F95C9-933E-4E2F-8110-6AF0157FE4D9'::uuid, 'GL Account Link Dimensions - Scope Via GL Account', 'Inherits multi-company access from GLAccount via GLAccountLinkID.', 'CustomProjector', '690BE4C8-C8F2-4067-B48B-57C0671B05A5'::uuid, 'ID',
        NULL, NULL, 1, FALSE,
        FALSE, TRUE, TRUE, FALSE, FALSE,
        NULL, NULL, TRUE, 10)
ON CONFLICT DO NOTHING;

-- Upsert Native RowLevelSecurityFilter records and bind EntityPermission.ReadRLSFilterID
INSERT INTO __mj."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('554AB075-9EAA-56D7-93D1-1DF1B9B4A72D'::uuid, 'Record Access: Accounting Company Profiles - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Accounting Company Profiles.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     [ID] IN (
        SELECT [rhc_p].[DescendantUUID]
        FROM [__mj].[RecordHierarchyClosure] AS [rhc_p]
        INNER JOIN [__mj].[RecordAccessGrant] AS [rag]
            ON [rag].[EntityID] = [rhc_p].[EntityID]
           AND [rag].[RecordUUID] = [rhc_p].[AncestorUUID]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rhc_p].[EntityID] = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''
          AND [rhc_p].[InheritanceScope] = N''Containment''
          AND [rhc_p].[Depth] > 0
          AND [rag].[CanRead] = 1
          AND [uep].[UserID] = ''{{UserID}}''
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rhc_p].[DescendantUUID]
        FROM [__mj].[RecordHierarchyClosure] AS [rhc_p]
        INNER JOIN [__mj].[RecordAccessGrant] AS [rag_b]
            ON [rag_b].[EntityID] = [rhc_p].[EntityID]
           AND [rag_b].[RecordUUID] = [rhc_p].[AncestorUUID]
        WHERE [rhc_p].[EntityID] = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''
          AND [rhc_p].[InheritanceScope] = N''Containment''
          AND [rhc_p].[Depth] > 0
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     \"ID\" IN (\n        SELECT rhc_p.\"DescendantUUID\"\n        FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n            ON rag.\"EntityID\" = rhc_p.\"EntityID\"\n           AND rag.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rhc_p.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rhc_p.\"InheritanceScope\" = ''Containment''\n          AND rhc_p.\"Depth\" > 0\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rhc_p.\"DescendantUUID\"\n        FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n            ON rag_b.\"EntityID\" = rhc_p.\"EntityID\"\n           AND rag_b.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n        WHERE rhc_p.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rhc_p.\"InheritanceScope\" = ''Containment''\n          AND rhc_p.\"Depth\" > 0\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";
UPDATE __mj."EntityPermission"
SET "ReadRLSFilterID" = '554AB075-9EAA-56D7-93D1-1DF1B9B4A72D'::uuid
WHERE "EntityID" = '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid
  AND "RoleID" NOT IN (
      SELECT "ID" FROM __mj."Role"
      WHERE "Name" IN ('Developer', 'Integration', 'System', 'Administrator')
  )
  AND ("Type" IS NULL OR "Type" = 'Allow');

INSERT INTO __mj."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('044BB41A-EA20-5152-8768-8592CAA7CC8F'::uuid, 'Record Access: GL Accounts - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: GL Accounts.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";
UPDATE __mj."EntityPermission"
SET "ReadRLSFilterID" = '044BB41A-EA20-5152-8768-8592CAA7CC8F'::uuid
WHERE "EntityID" = '690BE4C8-C8F2-4067-B48B-57C0671B05A5'::uuid
  AND "RoleID" NOT IN (
      SELECT "ID" FROM __mj."Role"
      WHERE "Name" IN ('Developer', 'Integration', 'System', 'Administrator')
  )
  AND ("Type" IS NULL OR "Type" = 'Allow');

INSERT INTO __mj."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('97D9F105-02A7-5720-A583-0219773412C5'::uuid, 'Record Access: Journal Entry Batches - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entry Batches.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''87AD37E9-62F9-4F0E-A15B-F64ADF009112''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''87AD37E9-62F9-4F0E-A15B-F64ADF009112''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''87AD37E9-62F9-4F0E-A15B-F64ADF009112''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''87AD37E9-62F9-4F0E-A15B-F64ADF009112''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";
UPDATE __mj."EntityPermission"
SET "ReadRLSFilterID" = '97D9F105-02A7-5720-A583-0219773412C5'::uuid
WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'::uuid
  AND "RoleID" NOT IN (
      SELECT "ID" FROM __mj."Role"
      WHERE "Name" IN ('Developer', 'Integration', 'System', 'Administrator')
  )
  AND ("Type" IS NULL OR "Type" = 'Allow');

INSERT INTO __mj."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('F595081E-3264-52A7-BE7E-58F93F410855'::uuid, 'Record Access: Journal Entries - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entries.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";
UPDATE __mj."EntityPermission"
SET "ReadRLSFilterID" = 'F595081E-3264-52A7-BE7E-58F93F410855'::uuid
WHERE "EntityID" = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'::uuid
  AND "RoleID" NOT IN (
      SELECT "ID" FROM __mj."Role"
      WHERE "Name" IN ('Developer', 'Integration', 'System', 'Administrator')
  )
  AND ("Type" IS NULL OR "Type" = 'Allow');

INSERT INTO __mj."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('761A86D6-B406-5E64-B03F-11303D50D9E4'::uuid, 'Record Access: Journal Entry Lines - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entry Lines.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''D70C29F6-F5A1-472C-B267-67CE7C2C2319''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''D70C29F6-F5A1-472C-B267-67CE7C2C2319''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [JournalEntryID] IS NOT NULL
        AND     [JournalEntryID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [JournalEntryID] IS NOT NULL
        AND     [JournalEntryID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''D70C29F6-F5A1-472C-B267-67CE7C2C2319''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''D70C29F6-F5A1-472C-B267-67CE7C2C2319''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"JournalEntryID\" IS NOT NULL\n        AND     \"JournalEntryID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"JournalEntryID\" IS NOT NULL\n        AND     \"JournalEntryID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";
UPDATE __mj."EntityPermission"
SET "ReadRLSFilterID" = '761A86D6-B406-5E64-B03F-11303D50D9E4'::uuid
WHERE "EntityID" = 'D70C29F6-F5A1-472C-B267-67CE7C2C2319'::uuid
  AND "RoleID" NOT IN (
      SELECT "ID" FROM __mj."Role"
      WHERE "Name" IN ('Developer', 'Integration', 'System', 'Administrator')
  )
  AND ("Type" IS NULL OR "Type" = 'Allow');

INSERT INTO __mj."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('E6D8CC89-FD51-5B72-B78F-2149B0FA4582'::uuid, 'Record Access: Tax Liabilities - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Tax Liabilities.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''225AD8BA-D5D8-4C9F-8FAF-55243A69518F''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''225AD8BA-D5D8-4C9F-8FAF-55243A69518F''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''225AD8BA-D5D8-4C9F-8FAF-55243A69518F''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''225AD8BA-D5D8-4C9F-8FAF-55243A69518F''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";
UPDATE __mj."EntityPermission"
SET "ReadRLSFilterID" = 'E6D8CC89-FD51-5B72-B78F-2149B0FA4582'::uuid
WHERE "EntityID" = '225AD8BA-D5D8-4C9F-8FAF-55243A69518F'::uuid
  AND "RoleID" NOT IN (
      SELECT "ID" FROM __mj."Role"
      WHERE "Name" IN ('Developer', 'Integration', 'System', 'Administrator')
  )
  AND ("Type" IS NULL OR "Type" = 'Allow');

INSERT INTO __mj."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('A23B622A-EE36-5195-A3F7-C21CD163929F'::uuid, 'Record Access: Company Tax Nexus - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Company Tax Nexus.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''7441813D-B9A2-47FC-BFF8-784628B7C78F''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''7441813D-B9A2-47FC-BFF8-784628B7C78F''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''7441813D-B9A2-47FC-BFF8-784628B7C78F''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''7441813D-B9A2-47FC-BFF8-784628B7C78F''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";
UPDATE __mj."EntityPermission"
SET "ReadRLSFilterID" = 'A23B622A-EE36-5195-A3F7-C21CD163929F'::uuid
WHERE "EntityID" = '7441813D-B9A2-47FC-BFF8-784628B7C78F'::uuid
  AND "RoleID" NOT IN (
      SELECT "ID" FROM __mj."Role"
      WHERE "Name" IN ('Developer', 'Integration', 'System', 'Administrator')
  )
  AND ("Type" IS NULL OR "Type" = 'Allow');

INSERT INTO __mj."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('F450038D-8E3C-5B60-8AAB-D71EEF67714B'::uuid, 'Record Access: GL Account Links - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: GL Account Links.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''ED8DE594-26FD-4834-9DE7-B955681AC228''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''ED8DE594-26FD-4834-9DE7-B955681AC228''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [GLAccountID] IS NOT NULL
        AND     [GLAccountID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [GLAccountID] IS NOT NULL
        AND     [GLAccountID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''ED8DE594-26FD-4834-9DE7-B955681AC228''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''ED8DE594-26FD-4834-9DE7-B955681AC228''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"GLAccountID\" IS NOT NULL\n        AND     \"GLAccountID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"GLAccountID\" IS NOT NULL\n        AND     \"GLAccountID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";
UPDATE __mj."EntityPermission"
SET "ReadRLSFilterID" = 'F450038D-8E3C-5B60-8AAB-D71EEF67714B'::uuid
WHERE "EntityID" = 'ED8DE594-26FD-4834-9DE7-B955681AC228'::uuid
  AND "RoleID" NOT IN (
      SELECT "ID" FROM __mj."Role"
      WHERE "Name" IN ('Developer', 'Integration', 'System', 'Administrator')
  )
  AND ("Type" IS NULL OR "Type" = 'Allow');

INSERT INTO __mj."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('8C3D4DB9-5746-59B7-9FB6-87728FD3C577'::uuid, 'Record Access: Intercompany Account Matches - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Intercompany Account Matches.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";
UPDATE __mj."EntityPermission"
SET "ReadRLSFilterID" = '8C3D4DB9-5746-59B7-9FB6-87728FD3C577'::uuid
WHERE "EntityID" = '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid
  AND "RoleID" NOT IN (
      SELECT "ID" FROM __mj."Role"
      WHERE "Name" IN ('Developer', 'Integration', 'System', 'Administrator')
  )
  AND ("Type" IS NULL OR "Type" = 'Allow');

INSERT INTO __mj."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('C6837064-9E42-526A-AC6D-A2FFB052083D'::uuid, 'Record Access: Intercompany Account Match Dimensions - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Intercompany Account Match Dimensions.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [IntercompanyAccountMatchID] IS NOT NULL
        AND     [IntercompanyAccountMatchID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [IntercompanyAccountMatchID] IS NOT NULL
        AND     [IntercompanyAccountMatchID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"IntercompanyAccountMatchID\" IS NOT NULL\n        AND     \"IntercompanyAccountMatchID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"IntercompanyAccountMatchID\" IS NOT NULL\n        AND     \"IntercompanyAccountMatchID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";
UPDATE __mj."EntityPermission"
SET "ReadRLSFilterID" = 'C6837064-9E42-526A-AC6D-A2FFB052083D'::uuid
WHERE "EntityID" = '0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7'::uuid
  AND "RoleID" NOT IN (
      SELECT "ID" FROM __mj."Role"
      WHERE "Name" IN ('Developer', 'Integration', 'System', 'Administrator')
  )
  AND ("Type" IS NULL OR "Type" = 'Allow');

INSERT INTO __mj."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('5FC225A4-A66D-528C-B42A-8C6D2A85D68A'::uuid, 'Record Access: Finance Exceptions - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Finance Exceptions.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''25D46762-4EA5-4FD5-A99F-F5870F72164C''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''25D46762-4EA5-4FD5-A99F-F5870F72164C''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''25D46762-4EA5-4FD5-A99F-F5870F72164C''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''25D46762-4EA5-4FD5-A99F-F5870F72164C''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";
UPDATE __mj."EntityPermission"
SET "ReadRLSFilterID" = '5FC225A4-A66D-528C-B42A-8C6D2A85D68A'::uuid
WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid
  AND "RoleID" NOT IN (
      SELECT "ID" FROM __mj."Role"
      WHERE "Name" IN ('Developer', 'Integration', 'System', 'Administrator')
  )
  AND ("Type" IS NULL OR "Type" = 'Allow');

INSERT INTO __mj."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('E8FDCD5B-4113-5AF2-AA28-07E1101944A8'::uuid, 'Record Access: Journal Entry Line Dimensions - Readable Rows', 'Native acyclic RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entry Line Dimensions via MJ_BizApps_Accounting: Journal Entries.', '(
    [JournalEntryLineID] IN (
        SELECT [j0].[ID]
        FROM [__mj_BizAppsAccounting].[JournalEntryLine] AS [j0]
        INNER JOIN [__mj].[RecordAccessGrant] AS [rag]
            ON [rag].[EntityID] = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''
           AND [rag].[RecordUUID] = [j0].[JournalEntryID]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR [JournalEntryLineID] IN (
        SELECT [j0].[ID]
        FROM [__mj_BizAppsAccounting].[JournalEntryLine] AS [j0]
        INNER JOIN [__mj].[RecordAccessGrant] AS [rag_b]
            ON [rag_b].[EntityID] = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''
           AND [rag_b].[RecordUUID] = [j0].[JournalEntryID]
        WHERE [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"JournalEntryLineID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_bizappsaccounting\".\"JournalEntryLine\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n            ON rag.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n           AND rag.\"RecordUUID\" = j0.\"JournalEntryID\"\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR \"JournalEntryLineID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_bizappsaccounting\".\"JournalEntryLine\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n            ON rag_b.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n           AND rag_b.\"RecordUUID\" = j0.\"JournalEntryID\"\n        WHERE rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";
UPDATE __mj."EntityPermission"
SET "ReadRLSFilterID" = 'E8FDCD5B-4113-5AF2-AA28-07E1101944A8'::uuid
WHERE "EntityID" = 'B99CF741-55CC-411B-AB2E-CA70E05167CE'::uuid
  AND "RoleID" NOT IN (
      SELECT "ID" FROM __mj."Role"
      WHERE "Name" IN ('Developer', 'Integration', 'System', 'Administrator')
  )
  AND ("Type" IS NULL OR "Type" = 'Allow');

INSERT INTO __mj."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('89503886-87CB-5F69-965D-60AD42EA51E4'::uuid, 'Record Access: GL Account Link Dimensions - Readable Rows', 'Native acyclic RecordAccessGrant read filter for MJ_BizApps_Accounting: GL Account Link Dimensions via MJ_BizApps_Accounting: GL Accounts.', '(
    [GLAccountLinkID] IN (
        SELECT [j0].[ID]
        FROM [__mj_BizAppsAccounting].[GLAccountLink] AS [j0]
        INNER JOIN [__mj].[RecordAccessGrant] AS [rag]
            ON [rag].[EntityID] = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''
           AND [rag].[RecordUUID] = [j0].[GLAccountID]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR [GLAccountLinkID] IN (
        SELECT [j0].[ID]
        FROM [__mj_BizAppsAccounting].[GLAccountLink] AS [j0]
        INNER JOIN [__mj].[RecordAccessGrant] AS [rag_b]
            ON [rag_b].[EntityID] = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''
           AND [rag_b].[RecordUUID] = [j0].[GLAccountID]
        WHERE [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"GLAccountLinkID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_bizappsaccounting\".\"GLAccountLink\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n            ON rag.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n           AND rag.\"RecordUUID\" = j0.\"GLAccountID\"\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR \"GLAccountLinkID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_bizappsaccounting\".\"GLAccountLink\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n            ON rag_b.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n           AND rag_b.\"RecordUUID\" = j0.\"GLAccountID\"\n        WHERE rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";
UPDATE __mj."EntityPermission"
SET "ReadRLSFilterID" = '89503886-87CB-5F69-965D-60AD42EA51E4'::uuid
WHERE "EntityID" = '0F2F95C9-933E-4E2F-8110-6AF0157FE4D9'::uuid
  AND "RoleID" NOT IN (
      SELECT "ID" FROM __mj."Role"
      WHERE "Name" IN ('Developer', 'Integration', 'System', 'Administrator')
  )
  AND ("Type" IS NULL OR "Type" = 'Allow');

-- Atomic Flip: RecordAccessModel = 'RecordGrant' (strictly after backfill in same transaction)
UPDATE __mj."Entity"
SET "RecordAccessModel" = 'RecordGrant'
WHERE "ID" IN (
    '3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid,
    '690BE4C8-C8F2-4067-B48B-57C0671B05A5'::uuid,
    '87AD37E9-62F9-4F0E-A15B-F64ADF009112'::uuid,
    'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'::uuid,
    'D70C29F6-F5A1-472C-B267-67CE7C2C2319'::uuid,
    '225AD8BA-D5D8-4C9F-8FAF-55243A69518F'::uuid,
    '7441813D-B9A2-47FC-BFF8-784628B7C78F'::uuid,
    'ED8DE594-26FD-4834-9DE7-B955681AC228'::uuid,
    '0227DA4A-D978-462C-AEFC-5BAE640103EA'::uuid,
    '0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7'::uuid,
    '25D46762-4EA5-4FD5-A99F-F5870F72164C'::uuid,
    'B99CF741-55CC-411B-AB2E-CA70E05167CE'::uuid,
    '0F2F95C9-933E-4E2F-8110-6AF0157FE4D9'::uuid
);

UPDATE __mj."Entity"
SET "HasContainmentClosure" = TRUE
WHERE "ID" IN ('3E551198-AB66-478E-BEB6-C34EDBE242EC'::uuid);

COMMIT;
