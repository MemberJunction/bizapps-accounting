-- ============================================================================
-- MemberJunction PostgreSQL Migration
-- Converted from SQL Server using TypeScript conversion pipeline
-- Hand-finished: added CRUD functions for FinanceException (spCreate/spUpdate with __mj_UpdatedAt/
-- spDelete), fixed spDeleteFinanceExceptionType (#variable_conflict use_column + ROW_COUNT check),
-- and normalized schema references to lowercase __mj_bizappsaccounting.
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
-- Migration: V202609291315__v0.17.x__Finance_Exceptions.sql
-- Description: golive #279 — a finance exception list: records that a finance
-- reviewer must look at before a month is closed.
-- =============================================================================
--
-- WHAT THIS IS
--
-- Detectors in consuming apps (orders, sales) find records whose financial
-- effect rests on a judgement nobody else has checked: a progress attestation
-- that recognises a large amount, a price below the engine result with no
-- approval, a won deal with no confirmed order. Each one raises a row here.
-- A reviewer who did not create the source record clears it as Reviewed (the
-- judgement stands) or Corrected (the data was fixed). A month is ready to
-- close for a company when it has no Open rows.
--
-- FinanceExceptionType is the catalog of kinds. Its Code is the stable key the
-- detectors raise against; Configuration carries the detector's thresholds, so
-- they can be tuned without a release. A detector reads its type through
-- Accounting.GetFinanceExceptionTypes and skips when the type is missing or
-- inactive — it never invents defaults.
--
-- FinanceException is the list itself. Rows are written only through
-- Accounting.RaiseFinanceExceptions, which is idempotent on
-- (FinanceExceptionTypeID, DedupeKey) — UQ_FinanceException_Type_DedupeKey is
-- the floor under that. Status moves only through
-- Accounting.ClearFinanceException (enforced by FinanceExceptionEntityServer):
-- Open -> Reviewed or Open -> Corrected, both terminal. CK_FinanceException_Review
-- keeps the review audit consistent with the status.
--
-- The rows seeding the five types ship as metadata (metadata/finance-exception-types),
-- not here.
--
-- DETERMINISTIC, NOT IDEMPOTENT: this runs once, in order, against a database
-- that has the prior migrations.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. FinanceExceptionType — the catalog of exception kinds
-- -----------------------------------------------------------------------------
CREATE TABLE __mj_bizappsaccounting."FinanceExceptionType" (
 "ID" UUID NOT NULL DEFAULT gen_random_uuid(),
 "Code" VARCHAR(60) NOT NULL,
 "Name" VARCHAR(100) NOT NULL,
 "Description" TEXT NULL,
 "OwningApp" VARCHAR(100) NOT NULL,
 "IsActive" BOOLEAN NOT NULL DEFAULT TRUE,
 "Configuration" TEXT NOT NULL DEFAULT '{}',
 CONSTRAINT "PK_FinanceExceptionType" PRIMARY KEY ("ID"),
 CONSTRAINT "UQ_FinanceExceptionType_Code" UNIQUE ("Code"),
 CONSTRAINT "CK_FinanceExceptionType_Code" CHECK (LENGTH(LTRIM(RTRIM("Code"))) > 0),
 CONSTRAINT "CK_FinanceExceptionType_Configuration" CHECK (("Configuration") IS JSON)
);

-- -----------------------------------------------------------------------------
-- 2. FinanceException — the review list
-- -----------------------------------------------------------------------------
-- SourceEntityID + SourceRecordID name the record that raised it (polymorphic,
-- same shape as JournalEntry.LinkedEntityID / LinkedRecordID). ExceptionDate is
-- the day the exception belongs to; its month is the close it blocks.
-- SourceCreatedByUserID is the person whose judgement is under review, so they
-- may not clear it. CreatorUnresolved = 1 means a creator exists but has no
-- linked login, so separation of duties cannot be checked.
-- -----------------------------------------------------------------------------
CREATE TABLE __mj_bizappsaccounting."FinanceException" (
 "ID" UUID NOT NULL DEFAULT gen_random_uuid(),
 "FinanceExceptionTypeID" UUID NOT NULL,
 "SourceEntityID" UUID NOT NULL,
 "SourceRecordID" VARCHAR(450) NOT NULL,
 "CompanyID" UUID NOT NULL,
 "Amount" DECIMAL(19,4) NULL,
 "ExceptionDate" DATE NOT NULL,
 "DetectedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 "Summary" VARCHAR(1000) NOT NULL,
 "DedupeKey" VARCHAR(400) NOT NULL,
 "SourceCreatedByUserID" UUID NULL,
 "CreatorUnresolved" BOOLEAN NOT NULL DEFAULT FALSE,
 "Status" VARCHAR(20) NOT NULL DEFAULT 'Open',
 "ReviewedByUserID" UUID NULL,
 "ReviewedAt" TIMESTAMPTZ NULL,
 "ReviewNote" TEXT NULL,
 CONSTRAINT "PK_FinanceException" PRIMARY KEY ("ID"),
 CONSTRAINT "FK_FinanceException_Type" FOREIGN KEY ("FinanceExceptionTypeID") REFERENCES __mj_bizappsaccounting."FinanceExceptionType"("ID"),
 CONSTRAINT "FK_FinanceException_SourceEntity" FOREIGN KEY ("SourceEntityID") REFERENCES ${mjSchema}."Entity"("ID"),
 CONSTRAINT "FK_FinanceException_Company" FOREIGN KEY ("CompanyID") REFERENCES ${mjSchema}."Company"("ID"),
 CONSTRAINT "FK_FinanceException_SourceCreatedBy" FOREIGN KEY ("SourceCreatedByUserID") REFERENCES ${mjSchema}."User"("ID"),
 CONSTRAINT "FK_FinanceException_ReviewedBy" FOREIGN KEY ("ReviewedByUserID") REFERENCES ${mjSchema}."User"("ID"),
 CONSTRAINT "UQ_FinanceException_Type_DedupeKey" UNIQUE ("FinanceExceptionTypeID", "DedupeKey"),
 CONSTRAINT "CK_FinanceException_Status" CHECK ("Status" IN ('Open','Reviewed','Corrected')),
 CONSTRAINT "CK_FinanceException_DedupeKey" CHECK (LENGTH(LTRIM(RTRIM("DedupeKey"))) > 0),
 CONSTRAINT "CK_FinanceException_Summary" CHECK (LENGTH(LTRIM(RTRIM("Summary"))) > 0),
 -- Open carries no review; a terminal row names who cleared it and when.
 CONSTRAINT "CK_FinanceException_Review" CHECK (
 ("Status" = 'Open' AND "ReviewedByUserID" IS NULL AND "ReviewedAt" IS NULL AND "ReviewNote" IS NULL)
 OR ("Status" IN ('Reviewed','Corrected') AND "ReviewedByUserID" IS NOT NULL AND "ReviewedAt" IS NOT NULL)
 )
);

ALTER TABLE __mj_bizappsaccounting."FinanceExceptionType"
 ADD COLUMN IF NOT EXISTS "__mj_CreatedAt" TIMESTAMPTZ NULL;

/* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsaccounting.FinanceExceptionType */
ALTER TABLE __mj_bizappsaccounting."FinanceExceptionType"
 ADD COLUMN IF NOT EXISTS "__mj_UpdatedAt" TIMESTAMPTZ NULL;

/* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsaccounting.FinanceException */
ALTER TABLE __mj_bizappsaccounting."FinanceException"
 ADD COLUMN IF NOT EXISTS "__mj_CreatedAt" TIMESTAMPTZ NULL;

/* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsaccounting.FinanceException */
ALTER TABLE __mj_bizappsaccounting."FinanceException"
 ADD COLUMN IF NOT EXISTS "__mj_UpdatedAt" TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_FinanceException_FinanceExceptionTypeID" ON __mj_bizappsaccounting."FinanceException" ("FinanceExceptionTypeID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_FinanceException_SourceEntityID" ON __mj_bizappsaccounting."FinanceException" ("SourceEntityID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_FinanceException_CompanyID" ON __mj_bizappsaccounting."FinanceException" ("CompanyID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_FinanceException_SourceCreatedByUserID" ON __mj_bizappsaccounting."FinanceException" ("SourceCreatedByUserID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_FinanceException_ReviewedByUserID" ON __mj_bizappsaccounting."FinanceException" ("ReviewedByUserID");


-- ===================== Views =====================

DO $do$
DECLARE
  v_target_schema CONSTANT TEXT := '__mj_bizappsaccounting';
  v_target_name CONSTANT TEXT := 'vwFinanceExceptionTypes';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW __mj_bizappsaccounting."vwFinanceExceptionTypes"
AS SELECT
    f.*
FROM
    __mj_bizappsaccounting."FinanceExceptionType" AS f$vsql$;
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
  v_target_schema CONSTANT TEXT := '__mj_bizappsaccounting';
  v_target_name CONSTANT TEXT := 'vwFinanceExceptions';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW __mj_bizappsaccounting."vwFinanceExceptions"
AS SELECT
    f.*,
    "mjBizAppsAccountingFinanceExceptionType_FinanceExceptionTypeID"."Name" AS "FinanceExceptionType",
    "MJEntity_SourceEntityID"."Name" AS "SourceEntity",
    "MJCompany_CompanyID"."Name" AS "Company",
    "MJUser_SourceCreatedByUserID"."Name" AS "SourceCreatedByUser",
    "MJUser_ReviewedByUserID"."Name" AS "ReviewedByUser"
FROM
    __mj_bizappsaccounting."FinanceException" AS f
INNER JOIN
    __mj_bizappsaccounting."FinanceExceptionType" AS "mjBizAppsAccountingFinanceExceptionType_FinanceExceptionTypeID"
  ON
    f."FinanceExceptionTypeID" = "mjBizAppsAccountingFinanceExceptionType_FinanceExceptionTypeID"."ID"
INNER JOIN
    ${mjSchema}."Entity" AS "MJEntity_SourceEntityID"
  ON
    f."SourceEntityID" = "MJEntity_SourceEntityID"."ID"
INNER JOIN
    ${mjSchema}."Company" AS "MJCompany_CompanyID"
  ON
    f."CompanyID" = "MJCompany_CompanyID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_SourceCreatedByUserID"
  ON
    f."SourceCreatedByUserID" = "MJUser_SourceCreatedByUserID"."ID"
LEFT OUTER JOIN
    ${mjSchema}."User" AS "MJUser_ReviewedByUserID"
  ON
    f."ReviewedByUserID" = "MJUser_ReviewedByUserID"."ID"$vsql$;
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
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spCreateFinanceExceptionType]
--     @ID UUID = NULL,
--     @Code VARCHAR(60),
--     @Name VARCHAR(100),
--     @Description_Clear bit = 0,
--     @Descript...

-- SKIPPED: procedure (auto-conversion not supported)
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spUpdateFinanceExceptionType]
--     @ID UUID,
--     @Code VARCHAR(60) = NULL,
--     @Name VARCHAR(100) = NULL,
--     @Description_Clear bit = 0,
--     @D...

-- SKIPPED: procedure (auto-conversion not supported)
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spDeleteFinanceExceptionType]
--     @ID UUID
-- AS
-- BEGIN
--     SET NOCOUNT ON;
-- 
--     DELETE FROM
--         [__mj_BizAppsAccounting].[FinanceExceptionType]
-- ...

-- SKIPPED: procedure (auto-conversion not supported)
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spCreateFinanceException]
--     @ID UUID = NULL,
--     @FinanceExceptionTypeID UUID,
--     @SourceEntityID UUID,
--     @SourceRec...

-- SKIPPED: procedure (auto-conversion not supported)
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spUpdateFinanceException]
--     @ID UUID,
--     @FinanceExceptionTypeID UUID = NULL,
--     @SourceEntityID UUID = NULL,
--     @So...

-- SKIPPED: procedure (auto-conversion not supported)
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spDeleteFinanceException]
--     @ID UUID
-- AS
-- BEGIN
--     SET NOCOUNT ON;
-- 
--     DELETE FROM
--         [__mj_BizAppsAccounting].[FinanceException]
--     WHER...


-- ===================== Triggers =====================

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."trgUpdateFinanceExceptionType_func"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trgUpdateFinanceExceptionType" ON __mj_bizappsaccounting."FinanceExceptionType";
CREATE TRIGGER "trgUpdateFinanceExceptionType"
BEFORE UPDATE ON __mj_bizappsaccounting."FinanceExceptionType"
FOR EACH ROW
EXECUTE FUNCTION __mj_bizappsaccounting."trgUpdateFinanceExceptionType_func"();


-- ===================== Data (INSERT/UPDATE/DELETE) =====================

INSERT INTO ${mjSchema}."Entity" (
         "ID",
         "Name",
         "DisplayName",
         "Description",
         "NameSuffix",
         "BaseTable",
         "BaseView",
         "SchemaName",
         "IncludeInAPI",
         "AllowUserSearchAPI",
         "AllowCaching"
         , "TrackRecordChanges"
         , "AuditRecordAccess"
         , "AuditViewRuns"
         , "AllowAllRowsAPI"
         , "AllowCreateAPI"
         , "AllowUpdateAPI"
         , "AllowDeleteAPI"
         , "UserViewMaxRows"
         , "__mj_CreatedAt"
         , "__mj_UpdatedAt"
      )
      VALUES (
         '57fd0c9b-c308-41a4-988a-e4c378a9803d',
         'MJ_BizApps_Accounting: Finance Exception Types',
         'Finance Exception Types',
         'Catalog of finance exception kinds (golive #279). Each row is one detector''s rule: its stable Code, the app that raises it, whether it is active, and its thresholds in Configuration. Seeded by metadata; a type can be deactivated, or its Configuration changed, without a release.',
         NULL,
         'FinanceExceptionType',
         'vwFinanceExceptionTypes',
         '__mj_bizappsaccounting',
         TRUE,
         TRUE,
         FALSE
         , TRUE
         , FALSE
         , FALSE
         , FALSE
         , TRUE
         , TRUE
         , TRUE
         , 1000
         , NOW()
         , NOW()
      );

/* SQL generated to add new entity MJ_BizApps_Accounting: Finance Exception Types to application ID: 'E609083D-D3E2-44AD-9DF3-CB833BEF381D' */

INSERT INTO ${mjSchema}."ApplicationEntity"
                                       ("ApplicationID", "EntityID", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES
                                       ('E609083D-D3E2-44AD-9DF3-CB833BEF381D', '57fd0c9b-c308-41a4-988a-e4c378a9803d', (SELECT COALESCE(MAX("Sequence"),0)+1 FROM ${mjSchema}."ApplicationEntity" WHERE "ApplicationID" = 'E609083D-D3E2-44AD-9DF3-CB833BEF381D'), NOW(), NOW());

/* SQL generated to add new permission for entity MJ_BizApps_Accounting: Finance Exception Types for role UI */

INSERT INTO ${mjSchema}."EntityPermission"
                ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "__mj_CreatedAt", "__mj_UpdatedAt")
              SELECT CAST('57fd0c9b-c308-41a4-988a-e4c378a9803d' AS UUID), CAST('E0AFCCEC-6A37-EF11-86D4-000D3A4E707E' AS UUID), 'Allow', TRUE, FALSE, FALSE, FALSE, NOW(), NOW()
              WHERE NOT EXISTS (
                SELECT 1 FROM ${mjSchema}."EntityPermission"
                WHERE "EntityID" = CAST('57fd0c9b-c308-41a4-988a-e4c378a9803d' AS UUID) AND "RoleID" = CAST('E0AFCCEC-6A37-EF11-86D4-000D3A4E707E' AS UUID) AND "Type" = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Accounting: Finance Exception Types for role Developer */

INSERT INTO ${mjSchema}."EntityPermission"
                ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "__mj_CreatedAt", "__mj_UpdatedAt")
              SELECT CAST('57fd0c9b-c308-41a4-988a-e4c378a9803d' AS UUID), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS UUID), 'Allow', TRUE, TRUE, TRUE, TRUE, NOW(), NOW()
              WHERE NOT EXISTS (
                SELECT 1 FROM ${mjSchema}."EntityPermission"
                WHERE "EntityID" = CAST('57fd0c9b-c308-41a4-988a-e4c378a9803d' AS UUID) AND "RoleID" = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS UUID) AND "Type" = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Accounting: Finance Exception Types for role Integration */

INSERT INTO ${mjSchema}."EntityPermission"
                ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "__mj_CreatedAt", "__mj_UpdatedAt")
              SELECT CAST('57fd0c9b-c308-41a4-988a-e4c378a9803d' AS UUID), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS UUID), 'Allow', TRUE, TRUE, TRUE, TRUE, NOW(), NOW()
              WHERE NOT EXISTS (
                SELECT 1 FROM ${mjSchema}."EntityPermission"
                WHERE "EntityID" = CAST('57fd0c9b-c308-41a4-988a-e4c378a9803d' AS UUID) AND "RoleID" = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS UUID) AND "Type" = 'Allow'
              );

/* SQL generated to create new entity MJ_BizApps_Accounting: Finance Exceptions */

INSERT INTO ${mjSchema}."Entity" (
         "ID",
         "Name",
         "DisplayName",
         "Description",
         "NameSuffix",
         "BaseTable",
         "BaseView",
         "SchemaName",
         "IncludeInAPI",
         "AllowUserSearchAPI",
         "AllowCaching"
         , "TrackRecordChanges"
         , "AuditRecordAccess"
         , "AuditViewRuns"
         , "AllowAllRowsAPI"
         , "AllowCreateAPI"
         , "AllowUpdateAPI"
         , "AllowDeleteAPI"
         , "UserViewMaxRows"
         , "__mj_CreatedAt"
         , "__mj_UpdatedAt"
      )
      VALUES (
         '25d46762-4ea5-4fd5-a99f-f5870f72164c',
         'MJ_BizApps_Accounting: Finance Exceptions',
         'Finance Exceptions',
         'Records a finance reviewer must look at before a month is closed (golive #279). Raised by detectors in consuming apps through Accounting.RaiseFinanceExceptions, idempotent on (FinanceExceptionTypeID, DedupeKey). Cleared only through Accounting.ClearFinanceException, by a holder of MJ.BizApps.Accounting.FinanceExceptions.Clear who is not the source record''s creator. A company''s month is ready to close when it has no Open rows.',
         NULL,
         'FinanceException',
         'vwFinanceExceptions',
         '__mj_bizappsaccounting',
         TRUE,
         TRUE,
         FALSE
         , TRUE
         , FALSE
         , FALSE
         , FALSE
         , TRUE
         , TRUE
         , TRUE
         , 1000
         , NOW()
         , NOW()
      );

/* SQL generated to add new entity MJ_BizApps_Accounting: Finance Exceptions to application ID: 'E609083D-D3E2-44AD-9DF3-CB833BEF381D' */

INSERT INTO ${mjSchema}."ApplicationEntity"
                                       ("ApplicationID", "EntityID", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt") VALUES
                                       ('E609083D-D3E2-44AD-9DF3-CB833BEF381D', '25d46762-4ea5-4fd5-a99f-f5870f72164c', (SELECT COALESCE(MAX("Sequence"),0)+1 FROM ${mjSchema}."ApplicationEntity" WHERE "ApplicationID" = 'E609083D-D3E2-44AD-9DF3-CB833BEF381D'), NOW(), NOW());

/* SQL generated to add new permission for entity MJ_BizApps_Accounting: Finance Exceptions for role UI */

INSERT INTO ${mjSchema}."EntityPermission"
                ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "__mj_CreatedAt", "__mj_UpdatedAt")
              SELECT CAST('25d46762-4ea5-4fd5-a99f-f5870f72164c' AS UUID), CAST('E0AFCCEC-6A37-EF11-86D4-000D3A4E707E' AS UUID), 'Allow', TRUE, FALSE, FALSE, FALSE, NOW(), NOW()
              WHERE NOT EXISTS (
                SELECT 1 FROM ${mjSchema}."EntityPermission"
                WHERE "EntityID" = CAST('25d46762-4ea5-4fd5-a99f-f5870f72164c' AS UUID) AND "RoleID" = CAST('E0AFCCEC-6A37-EF11-86D4-000D3A4E707E' AS UUID) AND "Type" = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Accounting: Finance Exceptions for role Developer */

INSERT INTO ${mjSchema}."EntityPermission"
                ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "__mj_CreatedAt", "__mj_UpdatedAt")
              SELECT CAST('25d46762-4ea5-4fd5-a99f-f5870f72164c' AS UUID), CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS UUID), 'Allow', TRUE, TRUE, TRUE, TRUE, NOW(), NOW()
              WHERE NOT EXISTS (
                SELECT 1 FROM ${mjSchema}."EntityPermission"
                WHERE "EntityID" = CAST('25d46762-4ea5-4fd5-a99f-f5870f72164c' AS UUID) AND "RoleID" = CAST('DEAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS UUID) AND "Type" = 'Allow'
              );

/* SQL generated to add new permission for entity MJ_BizApps_Accounting: Finance Exceptions for role Integration */

INSERT INTO ${mjSchema}."EntityPermission"
                ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "__mj_CreatedAt", "__mj_UpdatedAt")
              SELECT CAST('25d46762-4ea5-4fd5-a99f-f5870f72164c' AS UUID), CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS UUID), 'Allow', TRUE, TRUE, TRUE, TRUE, NOW(), NOW()
              WHERE NOT EXISTS (
                SELECT 1 FROM ${mjSchema}."EntityPermission"
                WHERE "EntityID" = CAST('25d46762-4ea5-4fd5-a99f-f5870f72164c' AS UUID) AND "RoleID" = CAST('DFAFCCEC-6A37-EF11-86D4-000D3A4E707E' AS UUID) AND "Type" = 'Allow'
              );

/* SQL text to update existing entities from schema */

/* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsaccounting."FinanceExceptionType" */
UPDATE __mj_bizappsaccounting."FinanceExceptionType" SET "__mj_CreatedAt" = NOW() WHERE "__mj_CreatedAt" IS NULL;

/* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsaccounting.FinanceExceptionType */
ALTER TABLE __mj_bizappsaccounting."FinanceExceptionType" ALTER COLUMN "__mj_CreatedAt" SET NOT NULL;

ALTER TABLE __mj_bizappsaccounting."FinanceExceptionType"
  ALTER COLUMN "__mj_CreatedAt" SET DEFAULT NOW();

/* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsaccounting."FinanceExceptionType" */
UPDATE __mj_bizappsaccounting."FinanceExceptionType" SET "__mj_UpdatedAt" = NOW() WHERE "__mj_UpdatedAt" IS NULL;

/* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsaccounting.FinanceExceptionType */
ALTER TABLE __mj_bizappsaccounting."FinanceExceptionType" ALTER COLUMN "__mj_UpdatedAt" SET NOT NULL;

ALTER TABLE __mj_bizappsaccounting."FinanceExceptionType"
  ALTER COLUMN "__mj_UpdatedAt" SET DEFAULT NOW();

/* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsaccounting."FinanceException" */
UPDATE __mj_bizappsaccounting."FinanceException" SET "__mj_CreatedAt" = NOW() WHERE "__mj_CreatedAt" IS NULL;

/* SQL text to add special date field __mj_CreatedAt to entity __mj_bizappsaccounting.FinanceException */
ALTER TABLE __mj_bizappsaccounting."FinanceException" ALTER COLUMN "__mj_CreatedAt" SET NOT NULL;

ALTER TABLE __mj_bizappsaccounting."FinanceException"
  ALTER COLUMN "__mj_CreatedAt" SET DEFAULT NOW();

/* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsaccounting."FinanceException" */
UPDATE __mj_bizappsaccounting."FinanceException" SET "__mj_UpdatedAt" = NOW() WHERE "__mj_UpdatedAt" IS NULL;

/* SQL text to add special date field __mj_UpdatedAt to entity __mj_bizappsaccounting.FinanceException */
ALTER TABLE __mj_bizappsaccounting."FinanceException" ALTER COLUMN "__mj_UpdatedAt" SET NOT NULL;

ALTER TABLE __mj_bizappsaccounting."FinanceException"
  ALTER COLUMN "__mj_UpdatedAt" SET DEFAULT NOW();

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '04e849de-d4dd-4d67-899c-bfde100d50e1' OR ("EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D' AND "Name" = 'ID')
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
        '04e849de-d4dd-4d67-899c-bfde100d50e1',
        '57FD0C9B-C308-41A4-988A-E4C378A9803D', -- "Entity": "MJ_BizApps_Accounting": "Finance" Exception "Types"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D'),
        'ID',
        'ID',
        NULL,
        'UUID',
        16,
        0,
        0,
        FALSE,
        'gen_random_uuid()',
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        NULL,
        NULL,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        TRUE,
        TRUE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'f6c8afef-968d-401f-8a34-9dc4bfa593c7' OR ("EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D' AND "Name" = 'Code')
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
        'f6c8afef-968d-401f-8a34-9dc4bfa593c7',
        '57FD0C9B-C308-41A4-988A-E4C378A9803D', -- "Entity": "MJ_BizApps_Accounting": "Finance" Exception "Types"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D'),
        'Code',
        'Code',
        'Stable machine code the detectors raise against (e.g. PROGRESS_JUDGMENT_CALL). Unique. Never rename: raising apps key on it.',
        'TEXT',
        120,
        0,
        0,
        FALSE,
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
        TRUE,
        FALSE,
        TRUE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '7d073b02-26d3-4c14-b300-cabbbe265cb0' OR ("EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D' AND "Name" = 'Name')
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
        '7d073b02-26d3-4c14-b300-cabbbe265cb0',
        '57FD0C9B-C308-41A4-988A-E4C378A9803D', -- "Entity": "MJ_BizApps_Accounting": "Finance" Exception "Types"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D'),
        'Name',
        'Name',
        'Display name for the exception kind.',
        'TEXT',
        200,
        0,
        0,
        FALSE,
        NULL,
        FALSE,
        TRUE,
        FALSE,
        FALSE,
        NULL,
        NULL,
        TRUE,
        TRUE,
        FALSE,
        TRUE,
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'ebca4141-bc0d-48d7-a81e-eaf9741612c3' OR ("EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D' AND "Name" = 'Description')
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
        'ebca4141-bc0d-48d7-a81e-eaf9741612c3',
        '57FD0C9B-C308-41A4-988A-E4C378A9803D', -- "Entity": "MJ_BizApps_Accounting": "Finance" Exception "Types"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D'),
        'Description',
        'Description',
        'What the detector looks for and why a reviewer should look at it.',
        'TEXT',
        -1,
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
        TRUE,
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '21b3a095-4fd5-4cfe-920f-86274dcd79f3' OR ("EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D' AND "Name" = 'OwningApp')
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
        '21b3a095-4fd5-4cfe-920f-86274dcd79f3',
        '57FD0C9B-C308-41A4-988A-E4C378A9803D', -- "Entity": "MJ_BizApps_Accounting": "Finance" Exception "Types"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D'),
        'OwningApp',
        'Owning App',
        'The app whose detector raises this kind (e.g. orders, sales). Informational; accounting does not run the detector.',
        'TEXT',
        200,
        0,
        0,
        FALSE,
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
        TRUE,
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '5598aff7-5740-4255-9b11-9d9a4f287536' OR ("EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D' AND "Name" = 'IsActive')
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
        '5598aff7-5740-4255-9b11-9d9a4f287536',
        '57FD0C9B-C308-41A4-988A-E4C378A9803D', -- "Entity": "MJ_BizApps_Accounting": "Finance" Exception "Types"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D'),
        'IsActive',
        'Is Active',
        'Whether the detector raises this kind. An inactive type is skipped by Accounting.RaiseFinanceExceptions and by the detector itself; existing rows stay on the list.',
        'BOOLEAN',
        1,
        1,
        0,
        FALSE,
        '(1)',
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '4a61dac3-bae8-4f53-a329-2a1dd54c47c7' OR ("EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D' AND "Name" = 'Configuration')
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
        '4a61dac3-bae8-4f53-a329-2a1dd54c47c7',
        '57FD0C9B-C308-41A4-988A-E4C378A9803D', -- "Entity": "MJ_BizApps_Accounting": "Finance" Exception "Types"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D'),
        'Configuration',
        'Configuration',
        'JSON object of the detector''s thresholds (e.g. {"MinDaysSinceClose":7}). Read by the detector through Accounting.GetFinanceExceptionTypes. Must be valid JSON.',
        'TEXT',
        -1,
        0,
        0,
        FALSE,
        '{}',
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '99482808-7995-4552-87c0-87bb50a2cfee' OR ("EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D' AND "Name" = '__mj_CreatedAt')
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
        '99482808-7995-4552-87c0-87bb50a2cfee',
        '57FD0C9B-C308-41A4-988A-E4C378A9803D', -- "Entity": "MJ_BizApps_Accounting": "Finance" Exception "Types"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D'),
        '__mj_CreatedAt',
        'Created At',
        NULL,
        'TIMESTAMPTZ',
        10,
        34,
        7,
        FALSE,
        'NOW()',
        FALSE,
        FALSE,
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '1690156a-57f1-4065-9cae-0730e82c4aed' OR ("EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D' AND "Name" = '__mj_UpdatedAt')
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
        '1690156a-57f1-4065-9cae-0730e82c4aed',
        '57FD0C9B-C308-41A4-988A-E4C378A9803D', -- "Entity": "MJ_BizApps_Accounting": "Finance" Exception "Types"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '57FD0C9B-C308-41A4-988A-E4C378A9803D'),
        '__mj_UpdatedAt',
        'Updated At',
        NULL,
        'TIMESTAMPTZ',
        10,
        34,
        7,
        FALSE,
        'NOW()',
        FALSE,
        FALSE,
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'a3815963-5a9d-4d97-8e07-840446503dcd' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'ID')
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
        'a3815963-5a9d-4d97-8e07-840446503dcd',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'ID',
        'ID',
        NULL,
        'UUID',
        16,
        0,
        0,
        FALSE,
        'gen_random_uuid()',
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        NULL,
        NULL,
        FALSE,
        FALSE,
        FALSE,
        FALSE,
        TRUE,
        TRUE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'f9b999eb-b563-44be-9a7d-742757703470' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'FinanceExceptionTypeID')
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
        'f9b999eb-b563-44be-9a7d-742757703470',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'FinanceExceptionTypeID',
        'Finance Exception Type ID',
        'The kind of exception.',
        'UUID',
        16,
        0,
        0,
        FALSE,
        NULL,
        FALSE,
        TRUE,
        FALSE,
        FALSE,
        '57FD0C9B-C308-41A4-988A-E4C378A9803D',
        'ID',
        FALSE,
        FALSE,
        TRUE,
        FALSE,
        FALSE,
        TRUE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '3492339b-1b92-4333-a26b-c363c426176f' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'SourceEntityID')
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
        '3492339b-1b92-4333-a26b-c363c426176f',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'SourceEntityID',
        'Source Entity ID',
        'MJ entity of the record that raised the exception. With SourceRecordID, names the source record.',
        'UUID',
        16,
        0,
        0,
        FALSE,
        NULL,
        FALSE,
        TRUE,
        FALSE,
        FALSE,
        'E0238F34-2837-EF11-86D4-6045BDEE16E6',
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '3a14a9e7-7d47-472c-89be-0529ff5e1c72' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'SourceRecordID')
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
        '3a14a9e7-7d47-472c-89be-0529ff5e1c72',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'SourceRecordID',
        'Source Record ID',
        'Primary key of the source record, in the entity named by SourceEntityID.',
        'TEXT',
        900,
        0,
        0,
        FALSE,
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
        TRUE,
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'eff056dc-206c-4763-87b9-998095b62412' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'CompanyID')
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
        'eff056dc-206c-4763-87b9-998095b62412',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'CompanyID',
        'Company ID',
        'The company whose books the exception affects. Ready-to-close is judged per company and month.',
        'UUID',
        16,
        0,
        0,
        FALSE,
        NULL,
        FALSE,
        TRUE,
        FALSE,
        FALSE,
        'D4238F34-2837-EF11-86D4-6045BDEE16E6',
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '030c4abd-b3fa-4df7-8da5-b3a58cbdf030' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'Amount')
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
        '030c4abd-b3fa-4df7-8da5-b3a58cbdf030',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'Amount',
        'Amount',
        'The amount at stake, in the source record''s currency. NULL when the detector cannot state one.',
        'decimal',
        9,
        19,
        4,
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'fc5ab177-33f8-463b-b7a1-7f96ccba63c9' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'ExceptionDate')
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
        'fc5ab177-33f8-463b-b7a1-7f96ccba63c9',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'ExceptionDate',
        'Exception Date',
        'The business day the exception belongs to. Its month is the close it blocks.',
        'date',
        3,
        10,
        0,
        FALSE,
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '5a05bd54-f1a3-489c-bafa-5d97795d0f35' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'DetectedAt')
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
        '5a05bd54-f1a3-489c-bafa-5d97795d0f35',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'DetectedAt',
        'Detected At',
        'When the exception was raised (UTC).',
        'TIMESTAMPTZ',
        10,
        34,
        7,
        FALSE,
        'NOW()',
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'd6db0d39-c95f-4a67-9611-95e4ac3cbe75' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'Summary')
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
        'd6db0d39-c95f-4a67-9611-95e4ac3cbe75',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'Summary',
        'Summary',
        'Plain description of what the detector found in the data.',
        'TEXT',
        2000,
        0,
        0,
        FALSE,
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'e271a3a0-5f9f-444c-b469-f821a74bc3a0' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'DedupeKey')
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
        'e271a3a0-5f9f-444c-b469-f821a74bc3a0',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'DedupeKey',
        'Dedupe Key',
        'The detector''s identity for this occurrence (e.g. the source record ID, or record ID and month). Unique per type: raising the same key again returns the existing row unchanged.',
        'TEXT',
        800,
        0,
        0,
        FALSE,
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
        TRUE,
        'Search',
        NOW(),
        NOW()
        );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'b97dcd2e-3201-4bcb-bdce-0a261c721b0c' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'SourceCreatedByUserID')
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
        'b97dcd2e-3201-4bcb-bdce-0a261c721b0c',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'SourceCreatedByUserID',
        'Source Created By User ID',
        'The login whose judgement is under review — the attester, booker or deal owner. This user may not clear the exception. NULL when there is none or it could not be resolved.',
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '65f4ac62-a691-4655-bdf7-e4a6d8528fb2' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'CreatorUnresolved')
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
        '65f4ac62-a691-4655-bdf7-e4a6d8528fb2',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'CreatorUnresolved',
        'Creator Unresolved',
        '1 = the source record has a creator who has no linked login, so separation of duties cannot be checked and the exception cannot be cleared until that is resolved.',
        'BOOLEAN',
        1,
        1,
        0,
        FALSE,
        '(0)',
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'b9c8e505-9f11-4641-9379-746ef6ea83a3' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'Status')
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
        'b9c8e505-9f11-4641-9379-746ef6ea83a3',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'Status',
        'Status',
        'Open until cleared. Reviewed: the judgement stands. Corrected: the data was fixed. Both are terminal and reachable only through Accounting.ClearFinanceException.',
        'TEXT',
        40,
        0,
        0,
        FALSE,
        'Open',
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'b3795610-5a42-4262-8688-b2e67fc16b0a' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'ReviewedByUserID')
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
        'b3795610-5a42-4262-8688-b2e67fc16b0a',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'ReviewedByUserID',
        'Reviewed By User ID',
        'Who cleared the exception. Required once Reviewed or Corrected; NULL while Open.',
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '33e9d11f-b5f6-4547-96d3-7a8258f828eb' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'ReviewedAt')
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
        '33e9d11f-b5f6-4547-96d3-7a8258f828eb',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'ReviewedAt',
        'Reviewed At',
        'When the exception was cleared (UTC). Required once Reviewed or Corrected; NULL while Open.',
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '59eff0e1-9b0a-4a17-80f6-3ed6e6347b66' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'ReviewNote')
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
        '59eff0e1-9b0a-4a17-80f6-3ed6e6347b66',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'ReviewNote',
        'Review Note',
        'The reviewer''s note on what they checked or changed. Required by Accounting.ClearFinanceException; NULL while Open.',
        'TEXT',
        -1,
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '31935c65-f0e6-4953-8f96-53c85a8ea24a' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = '__mj_CreatedAt')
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
        '31935c65-f0e6-4953-8f96-53c85a8ea24a',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        '__mj_CreatedAt',
        'Created At',
        NULL,
        'TIMESTAMPTZ',
        10,
        34,
        7,
        FALSE,
        'NOW()',
        FALSE,
        FALSE,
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '3fe960f1-d07e-4ff7-be76-5d83b2fbfa4c' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = '__mj_UpdatedAt')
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
        '3fe960f1-d07e-4ff7-be76-5d83b2fbfa4c',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        '__mj_UpdatedAt',
        'Updated At',
        NULL,
        'TIMESTAMPTZ',
        10,
        34,
        7,
        FALSE,
        'NOW()',
        FALSE,
        FALSE,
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
                                       ('ec8f6c02-d7f5-4d9a-9253-2230204ccd99', 'B9C8E505-9F11-4641-9379-746EF6EA83A3', 1, 'Corrected', 'Corrected', NOW(), NOW());

/* SQL text to insert entity field value with ID 3e4198fc-84c4-46f0-933f-90218c0b1d66 */

INSERT INTO ${mjSchema}."EntityFieldValue"
                                       ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt")
                                    VALUES
                                       ('3e4198fc-84c4-46f0-933f-90218c0b1d66', 'B9C8E505-9F11-4641-9379-746EF6EA83A3', 2, 'Open', 'Open', NOW(), NOW());

/* SQL text to insert entity field value with ID 24daf346-9eb4-4e96-befc-0ef2aae18dc4 */

INSERT INTO ${mjSchema}."EntityFieldValue"
                                       ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt")
                                    VALUES
                                       ('24daf346-9eb4-4e96-befc-0ef2aae18dc4', 'B9C8E505-9F11-4641-9379-746EF6EA83A3', 3, 'Reviewed', 'Reviewed', NOW(), NOW());

/* SQL text to update ValueListType for entity field ID B9C8E505-9F11-4641-9379-746EF6EA83A3 */

UPDATE ${mjSchema}."EntityField" SET "ValueListType"='List' WHERE "ID"='B9C8E505-9F11-4641-9379-746EF6EA83A3';


/* Create Entity Relationship: MJ: Companies -> MJ_BizApps_Accounting: Finance Exceptions (One To Many via CompanyID) */

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityRelationship" WHERE "ID" = 'b13519e2-67b7-4849-9b22-1077fcd1a02c'
    ) THEN
        INSERT INTO ${mjSchema}."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('b13519e2-67b7-4849-9b22-1077fcd1a02c', 'D4238F34-2837-EF11-86D4-6045BDEE16E6', '25D46762-4EA5-4FD5-A99F-F5870F72164C', 'CompanyID', 'One To Many', TRUE, TRUE, 17, NOW(), NOW());
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityRelationship" WHERE "ID" = '4cea404a-7cc2-4e32-94ea-b896edd6df55'
    ) THEN
        INSERT INTO ${mjSchema}."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('4cea404a-7cc2-4e32-94ea-b896edd6df55', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', '25D46762-4EA5-4FD5-A99F-F5870F72164C', 'SourceEntityID', 'One To Many', TRUE, TRUE, 85, NOW(), NOW());
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityRelationship" WHERE "ID" = '314184d9-f072-4179-b36c-8aa5174cdaeb'
    ) THEN
        INSERT INTO ${mjSchema}."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('314184d9-f072-4179-b36c-8aa5174cdaeb', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', '25D46762-4EA5-4FD5-A99F-F5870F72164C', 'SourceCreatedByUserID', 'One To Many', TRUE, TRUE, 116, NOW(), NOW());
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityRelationship" WHERE "ID" = '5bd44afe-91ef-485b-86ad-9ab595b65619'
    ) THEN
        INSERT INTO ${mjSchema}."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('5bd44afe-91ef-485b-86ad-9ab595b65619', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', '25D46762-4EA5-4FD5-A99F-F5870F72164C', 'ReviewedByUserID', 'One To Many', TRUE, TRUE, 117, NOW(), NOW());
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityRelationship" WHERE "ID" = '45cec4a6-3cfc-4508-ade9-b50c68c2087b'
    ) THEN
        INSERT INTO ${mjSchema}."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('45cec4a6-3cfc-4508-ade9-b50c68c2087b', '57FD0C9B-C308-41A4-988A-E4C378A9803D', '25D46762-4EA5-4FD5-A99F-F5870F72164C', 'FinanceExceptionTypeID', 'One To Many', TRUE, TRUE, 1, NOW(), NOW());
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'a25ecc57-5b6d-449c-bf73-ce93d635e89f' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'FinanceExceptionType')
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
        'a25ecc57-5b6d-449c-bf73-ce93d635e89f',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'FinanceExceptionType',
        'Finance Exception Type',
        NULL,
        'TEXT',
        200,
        0,
        0,
        FALSE,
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '1cea1e60-0147-4bcf-94bc-389b83a78e21' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'SourceEntity')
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
        '1cea1e60-0147-4bcf-94bc-389b83a78e21',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'SourceEntity',
        'Source Entity',
        NULL,
        'TEXT',
        510,
        0,
        0,
        FALSE,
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'f5179ceb-585b-4ef7-aec0-de159322456c' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'Company')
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
        'f5179ceb-585b-4ef7-aec0-de159322456c',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'Company',
        'Company',
        NULL,
        'TEXT',
        100,
        0,
        0,
        FALSE,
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '8de52f2d-9111-4dd1-b275-d079dcd2b122' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'SourceCreatedByUser')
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
        '8de52f2d-9111-4dd1-b275-d079dcd2b122',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'SourceCreatedByUser',
        'Source Created By User',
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '710d67a5-5d51-43ad-94fc-f8a7a25eb5c1' OR ("EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND "Name" = 'ReviewedByUser')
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
        '710d67a5-5d51-43ad-94fc-f8a7a25eb5c1',
        '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- "Entity": "MJ_BizApps_Accounting": "Finance" "Exceptions"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
        'ReviewedByUser',
        'Reviewed By User',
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


-- ===================== Grants =====================

DO $$ BEGIN GRANT SELECT ON __mj_bizappsaccounting."vwFinanceExceptionTypes" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Base View Permissions SQL for MJ_BizApps_Accounting: Finance Exception Types */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Finance Exception Types
-- Item: Permissions for vwFinanceExceptionTypes
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------;

DO $$ BEGIN GRANT SELECT ON __mj_bizappsaccounting."vwFinanceExceptionTypes" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate SQL for MJ_BizApps_Accounting: Finance Exception Types */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Finance Exception Types
-- Item: spCreateFinanceExceptionType
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR FinanceExceptionType
------------------------------------------------------------;

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateFinanceExceptionType" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Accounting: Finance Exception Types */

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateFinanceExceptionType" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spUpdate SQL for MJ_BizApps_Accounting: Finance Exception Types */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Finance Exception Types
-- Item: spUpdateFinanceExceptionType
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR FinanceExceptionType
------------------------------------------------------------;

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateFinanceExceptionType" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateFinanceExceptionType" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete SQL for MJ_BizApps_Accounting: Finance Exception Types */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Finance Exception Types
-- Item: spDeleteFinanceExceptionType
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR FinanceExceptionType
------------------------------------------------------------;

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteFinanceExceptionType" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete Permissions for MJ_BizApps_Accounting: Finance Exception Types */

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteFinanceExceptionType" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Index for Foreign Keys for FinanceException */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Finance Exceptions
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key FinanceExceptionTypeID in table FinanceException;

DO $$ BEGIN GRANT SELECT ON __mj_bizappsaccounting."vwFinanceExceptions" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Base View Permissions SQL for MJ_BizApps_Accounting: Finance Exceptions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Finance Exceptions
-- Item: Permissions for vwFinanceExceptions
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------;

DO $$ BEGIN GRANT SELECT ON __mj_bizappsaccounting."vwFinanceExceptions" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate SQL for MJ_BizApps_Accounting: Finance Exceptions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Finance Exceptions
-- Item: spCreateFinanceException
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR FinanceException
------------------------------------------------------------;

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateFinanceException" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Accounting: Finance Exceptions */

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateFinanceException" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spUpdate SQL for MJ_BizApps_Accounting: Finance Exceptions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Finance Exceptions
-- Item: spUpdateFinanceException
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR FinanceException
------------------------------------------------------------;

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateFinanceException" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateFinanceException" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete SQL for MJ_BizApps_Accounting: Finance Exceptions */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Finance Exceptions
-- Item: spDeleteFinanceException
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR FinanceException
------------------------------------------------------------;

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteFinanceException" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete Permissions for MJ_BizApps_Accounting: Finance Exceptions */

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteFinanceException" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* SQL text to delete unneeded entity fields (2 scoped entities) */


-- ===================== Comments =====================

COMMENT ON TABLE __mj_bizappsaccounting."FinanceExceptionType" IS 'Catalog of finance exception kinds (golive #279). Each row is one detector''s rule: its stable Code, the app that raises it, whether it is active, and its thresholds in Configuration. Seeded by metadata; a type can be deactivated, or its Configuration changed, without a release.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceExceptionType"."Code" IS 'Stable machine code the detectors raise against (e.g. PROGRESS_JUDGMENT_CALL). Unique. Never rename: raising apps key on it.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceExceptionType"."Name" IS 'Display name for the exception kind.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceExceptionType"."Description" IS 'What the detector looks for and why a reviewer should look at it.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceExceptionType"."OwningApp" IS 'The app whose detector raises this kind (e.g. orders, sales). Informational; accounting does not run the detector.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceExceptionType"."IsActive" IS 'Whether the detector raises this kind. An inactive type is skipped by Accounting.RaiseFinanceExceptions and by the detector itself; existing rows stay on the list.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceExceptionType"."Configuration" IS 'JSON object of the detector''s thresholds (e.g. {"MinDaysSinceClose":7}). Read by the detector through Accounting.GetFinanceExceptionTypes. Must be valid JSON.';

COMMENT ON TABLE __mj_bizappsaccounting."FinanceException" IS 'Records a finance reviewer must look at before a month is closed (golive #279). Raised by detectors in consuming apps through Accounting.RaiseFinanceExceptions, idempotent on (FinanceExceptionTypeID, DedupeKey). Cleared only through Accounting.ClearFinanceException, by a holder of MJ.BizApps.Accounting.FinanceExceptions.Clear who is not the source record''s creator. A company''s month is ready to close when it has no Open rows.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceException"."FinanceExceptionTypeID" IS 'The kind of exception.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceException"."SourceEntityID" IS 'MJ entity of the record that raised the exception. With SourceRecordID, names the source record.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceException"."SourceRecordID" IS 'Primary key of the source record, in the entity named by SourceEntityID.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceException"."CompanyID" IS 'The company whose books the exception affects. Ready-to-close is judged per company and month.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceException"."Amount" IS 'The amount at stake, in the source record''s currency. NULL when the detector cannot state one.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceException"."ExceptionDate" IS 'The business day the exception belongs to. Its month is the close it blocks.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceException"."DetectedAt" IS 'When the exception was raised (UTC).';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceException"."Summary" IS 'Plain description of what the detector found in the data.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceException"."DedupeKey" IS 'The detector''s identity for this occurrence (e.g. the source record ID, or record ID and month). Unique per type: raising the same key again returns the existing row unchanged.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceException"."SourceCreatedByUserID" IS 'The login whose judgement is under review — the attester, booker or deal owner. This user may not clear the exception. NULL when there is none or it could not be resolved.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceException"."CreatorUnresolved" IS '1 = the source record has a creator who has no linked login, so separation of duties cannot be checked and the exception cannot be cleared until that is resolved.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceException"."Status" IS 'Open until cleared. Reviewed: the judgement stands. Corrected: the data was fixed. Both are terminal and reachable only through Accounting.ClearFinanceException.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceException"."ReviewedByUserID" IS 'Who cleared the exception. Required once Reviewed or Corrected; NULL while Open.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceException"."ReviewedAt" IS 'When the exception was cleared (UTC). Required once Reviewed or Corrected; NULL while Open.';

COMMENT ON COLUMN __mj_bizappsaccounting."FinanceException"."ReviewNote" IS 'The reviewer''s note on what they checked or changed. Required by Accounting.ClearFinanceException; NULL while Open.';


-- ===================== Other =====================

-- =============================================================================
-- CODEGEN OUTPUT — GENERATED CODE BELOW THIS LINE. DO NOT EDIT BY HAND.
-- =============================================================================


/* SQL generated to create new entity MJ_BizApps_Accounting: Finance Exception Types */

/* SQL text to insert 27 new entity field(s) */

/* spUpdate Permissions for MJ_BizApps_Accounting: Finance Exception Types */

/* spUpdate Permissions for MJ_BizApps_Accounting: Finance Exceptions */

-- =============================================================================
-- Native PG CRUD functions for FinanceExceptionType
-- =============================================================================
CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."spCreateFinanceExceptionType"(
    p_id UUID DEFAULT NULL,
    p_code varchar(60) DEFAULT NULL,
    p_name varchar(100) DEFAULT NULL,
    p_description_clear boolean DEFAULT false,
    p_description text DEFAULT NULL,
    p_owningapp varchar(100) DEFAULT NULL,
    p_isactive boolean DEFAULT NULL,
    p_configuration text DEFAULT NULL
) RETURNS SETOF __mj_bizappsaccounting."vwFinanceExceptionTypes" AS $$
DECLARE
    v_new_id UUID;
BEGIN
    v_new_id := COALESCE(p_id, gen_random_uuid());
    INSERT INTO __mj_bizappsaccounting."FinanceExceptionType"
        ("ID", "Code", "Name", "Description", "OwningApp", "IsActive", "Configuration")
    VALUES
        (
            v_new_id,
            p_code,
            p_name,
            CASE WHEN p_description_clear = true THEN NULL ELSE COALESCE(p_description, NULL) END,
            p_owningapp,
            COALESCE(p_isactive, true),
            COALESCE(p_configuration, '{}')
        );
    RETURN QUERY SELECT * FROM __mj_bizappsaccounting."vwFinanceExceptionTypes" WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."spUpdateFinanceExceptionType"(
    p_id UUID,
    p_code varchar(60) DEFAULT NULL,
    p_name varchar(100) DEFAULT NULL,
    p_description_clear boolean DEFAULT false,
    p_description text DEFAULT NULL,
    p_owningapp varchar(100) DEFAULT NULL,
    p_isactive boolean DEFAULT NULL,
    p_configuration text DEFAULT NULL
) RETURNS SETOF __mj_bizappsaccounting."vwFinanceExceptionTypes" AS $$
BEGIN
    UPDATE __mj_bizappsaccounting."FinanceExceptionType"
    SET
        "Code" = COALESCE(p_code, "Code"),
        "Name" = COALESCE(p_name, "Name"),
        "Description" = CASE WHEN p_description_clear = true THEN NULL ELSE COALESCE(p_description, "Description") END,
        "OwningApp" = COALESCE(p_owningapp, "OwningApp"),
        "IsActive" = COALESCE(p_isactive, "IsActive"),
        "Configuration" = COALESCE(p_configuration, "Configuration"),
        "__mj_UpdatedAt" = NOW()
    WHERE "ID" = p_id;
    RETURN QUERY SELECT * FROM __mj_bizappsaccounting."vwFinanceExceptionTypes" WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."spDeleteFinanceExceptionType"(
    p_id UUID
) RETURNS TABLE("ID" UUID) AS $$
#variable_conflict use_column
DECLARE
    v_affected_count INTEGER;
BEGIN
    DELETE FROM __mj_bizappsaccounting."FinanceExceptionType" WHERE "ID" = p_id;
    GET DIAGNOSTICS v_affected_count = ROW_COUNT;
    IF v_affected_count = 0 THEN
        RETURN QUERY SELECT NULL::UUID AS "ID";
    ELSE
        RETURN QUERY SELECT p_id AS "ID";
    END IF;
END;
$$ LANGUAGE plpgsql;

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateFinanceExceptionType" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateFinanceExceptionType" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteFinanceExceptionType" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;


-- ============================================================
-- Restore/create CRUD functions for PostgreSQL catalog parity
-- ============================================================

DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT p.oid::regprocedure AS sig
             FROM pg_proc p
             JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE p.proname = 'spCreateFinanceException'
               AND n.nspname = '__mj_bizappsaccounting'
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."spCreateFinanceException"(
    p_id uuid DEFAULT NULL,
    p_financeexceptiontypeid uuid DEFAULT NULL,
    p_sourceentityid uuid DEFAULT NULL,
    p_sourcerecordid character varying(450) DEFAULT NULL,
    p_companyid uuid DEFAULT NULL,
    p_amount_clear BOOLEAN DEFAULT FALSE,
    p_amount numeric(19,4) DEFAULT NULL,
    p_exceptiondate date DEFAULT NULL,
    p_detectedat timestamp with time zone DEFAULT NULL,
    p_summary character varying(1000) DEFAULT NULL,
    p_dedupekey character varying(400) DEFAULT NULL,
    p_sourcecreatedbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_sourcecreatedbyuserid uuid DEFAULT NULL,
    p_creatorunresolved boolean DEFAULT NULL,
    p_status character varying(20) DEFAULT NULL,
    p_reviewedbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_reviewedbyuserid uuid DEFAULT NULL,
    p_reviewedat_clear BOOLEAN DEFAULT FALSE,
    p_reviewedat timestamp with time zone DEFAULT NULL,
    p_reviewnote_clear BOOLEAN DEFAULT FALSE,
    p_reviewnote text DEFAULT NULL
) RETURNS SETOF __mj_bizappsaccounting."vwFinanceExceptions" AS $$
DECLARE
    v_new_id UUID := COALESCE(p_id, gen_random_uuid());
BEGIN
    INSERT INTO __mj_bizappsaccounting."FinanceException" (
        "ID", "FinanceExceptionTypeID", "SourceEntityID", "SourceRecordID", "CompanyID", "Amount", "ExceptionDate", "DetectedAt", "Summary", "DedupeKey", "SourceCreatedByUserID", "CreatorUnresolved", "Status", "ReviewedByUserID", "ReviewedAt", "ReviewNote"
    ) VALUES (
        v_new_id,
        p_financeexceptiontypeid,
        p_sourceentityid,
        p_sourcerecordid,
        p_companyid,
        CASE WHEN p_amount_clear THEN NULL ELSE p_amount END,
        p_exceptiondate,
        COALESCE(p_detectedat, now()),
        p_summary,
        p_dedupekey,
        CASE WHEN p_sourcecreatedbyuserid_clear THEN NULL ELSE p_sourcecreatedbyuserid END,
        COALESCE(p_creatorunresolved, false),
        COALESCE(p_status, 'Open'::character varying),
        CASE WHEN p_reviewedbyuserid_clear THEN NULL ELSE p_reviewedbyuserid END,
        CASE WHEN p_reviewedat_clear THEN NULL ELSE p_reviewedat END,
        CASE WHEN p_reviewnote_clear THEN NULL ELSE p_reviewnote END
    );

    RETURN QUERY
    SELECT * FROM __mj_bizappsaccounting."vwFinanceExceptions"
    WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateFinanceException" TO "cdp_Developer", "cdp_Integration";

DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT p.oid::regprocedure AS sig
             FROM pg_proc p
             JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE p.proname = 'spUpdateFinanceException'
               AND n.nspname = '__mj_bizappsaccounting'
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."spUpdateFinanceException"(
    p_id uuid,
    p_financeexceptiontypeid uuid DEFAULT NULL,
    p_sourceentityid uuid DEFAULT NULL,
    p_sourcerecordid character varying(450) DEFAULT NULL,
    p_companyid uuid DEFAULT NULL,
    p_amount_clear BOOLEAN DEFAULT FALSE,
    p_amount numeric(19,4) DEFAULT NULL,
    p_exceptiondate date DEFAULT NULL,
    p_detectedat timestamp with time zone DEFAULT NULL,
    p_summary character varying(1000) DEFAULT NULL,
    p_dedupekey character varying(400) DEFAULT NULL,
    p_sourcecreatedbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_sourcecreatedbyuserid uuid DEFAULT NULL,
    p_creatorunresolved boolean DEFAULT NULL,
    p_status character varying(20) DEFAULT NULL,
    p_reviewedbyuserid_clear BOOLEAN DEFAULT FALSE,
    p_reviewedbyuserid uuid DEFAULT NULL,
    p_reviewedat_clear BOOLEAN DEFAULT FALSE,
    p_reviewedat timestamp with time zone DEFAULT NULL,
    p_reviewnote_clear BOOLEAN DEFAULT FALSE,
    p_reviewnote text DEFAULT NULL
) RETURNS SETOF __mj_bizappsaccounting."vwFinanceExceptions" AS $$
DECLARE
    v_updated_count INTEGER;
BEGIN
    UPDATE __mj_bizappsaccounting."FinanceException"
    SET
        "FinanceExceptionTypeID" = COALESCE(p_financeexceptiontypeid, "FinanceExceptionTypeID"),
        "SourceEntityID" = COALESCE(p_sourceentityid, "SourceEntityID"),
        "SourceRecordID" = COALESCE(p_sourcerecordid, "SourceRecordID"),
        "CompanyID" = COALESCE(p_companyid, "CompanyID"),
        "Amount" = CASE WHEN p_amount_clear THEN NULL ELSE COALESCE(p_amount, "Amount") END,
        "ExceptionDate" = COALESCE(p_exceptiondate, "ExceptionDate"),
        "DetectedAt" = COALESCE(p_detectedat, "DetectedAt"),
        "Summary" = COALESCE(p_summary, "Summary"),
        "DedupeKey" = COALESCE(p_dedupekey, "DedupeKey"),
        "SourceCreatedByUserID" = CASE WHEN p_sourcecreatedbyuserid_clear THEN NULL ELSE COALESCE(p_sourcecreatedbyuserid, "SourceCreatedByUserID") END,
        "CreatorUnresolved" = COALESCE(p_creatorunresolved, "CreatorUnresolved"),
        "Status" = COALESCE(p_status, "Status"),
        "ReviewedByUserID" = CASE WHEN p_reviewedbyuserid_clear THEN NULL ELSE COALESCE(p_reviewedbyuserid, "ReviewedByUserID") END,
        "ReviewedAt" = CASE WHEN p_reviewedat_clear THEN NULL ELSE COALESCE(p_reviewedat, "ReviewedAt") END,
        "ReviewNote" = CASE WHEN p_reviewnote_clear THEN NULL ELSE COALESCE(p_reviewnote, "ReviewNote") END,
        "__mj_UpdatedAt" = NOW()
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_updated_count = ROW_COUNT;
    IF v_updated_count = 0 THEN
        RETURN;
    END IF;

    RETURN QUERY
    SELECT * FROM __mj_bizappsaccounting."vwFinanceExceptions"
    WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateFinanceException" TO "cdp_Developer", "cdp_Integration";

DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT p.oid::regprocedure AS sig
             FROM pg_proc p
             JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE p.proname = 'spDeleteFinanceException'
               AND n.nspname = '__mj_bizappsaccounting'
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."spDeleteFinanceException"(
    p_id uuid
) RETURNS TABLE("ID" uuid) AS $$
#variable_conflict use_column
DECLARE
    v_affected_count INTEGER;
BEGIN
    DELETE FROM __mj_bizappsaccounting."FinanceException"
    WHERE "ID" = p_id;

    GET DIAGNOSTICS v_affected_count = ROW_COUNT;
    IF v_affected_count = 0 THEN
        RETURN QUERY SELECT NULL::uuid AS "ID";
    ELSE
        RETURN QUERY SELECT p_id AS "ID";
    END IF;
END;
$$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteFinanceException" TO "cdp_Developer", "cdp_Integration";

