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

ALTER TABLE __mj_bizappsaccounting."GLAccountRole"
    ADD COLUMN IF NOT EXISTS "Cardinality" VARCHAR(10) NOT NULL DEFAULT 'One';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'CK_GLAccountRole_Cardinality'
          AND conrelid = '__mj_bizappsaccounting."GLAccountRole"'::regclass
    ) THEN
        ALTER TABLE __mj_bizappsaccounting."GLAccountRole"
        ADD CONSTRAINT "CK_GLAccountRole_Cardinality"
        CHECK ("Cardinality" IN ('One', 'Many'));
    END IF;
END $$;

COMMENT ON COLUMN __mj_bizappsaccounting."GLAccountRole"."Cardinality" IS
    'How many Active GLAccountLinks this role may resolve to for one record and company. One (default, every pre-existing role including Cash): the BA-D32 tie guard applies and ResolveLinkedAccount returns a single account, latest StartedAt winning among overlapping links. Many: the tie guard does not apply and ResolveLinkedAccount REFUSES the role rather than returning an arbitrary account — callers use ResolveLinkedAccounts and get every Active link whose window covers AsOf. Separating the two is what lets a company hold N bank accounts for a cash position without disturbing where payments post.';


-- ===================== Views =====================

DO $do$
DECLARE
  v_target_schema CONSTANT TEXT := '__mj_bizappsaccounting';
  v_target_name CONSTANT TEXT := 'vwGLAccountRoles';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW __mj_bizappsaccounting."vwGLAccountRoles"
AS SELECT
    g.*
FROM
    __mj_bizappsaccounting."GLAccountRole" AS g$vsql$;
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
  v_target_name CONSTANT TEXT := 'vwJournalEntries';
  vsql CONSTANT TEXT := $vsql$CREATE OR REPLACE VIEW __mj_bizappsaccounting."vwJournalEntries"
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
    __mj_bizappsaccounting."JournalEntry" AS j
INNER JOIN
    ${mjSchema}."Company" AS "MJCompany_CompanyID"
  ON
    j."CompanyID" = "MJCompany_CompanyID"."ID"
INNER JOIN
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


-- ===================== Stored Procedures (sp*) =====================

-- SKIPPED: procedure (auto-conversion not supported)
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spCreateGLAccountRole]
--     @ID UUID = NULL,
--     @Name VARCHAR(100),
--     @Description_Clear bit = 0,
--     @Description TEXT = NULL,
--     @...

-- SKIPPED: procedure (auto-conversion not supported)
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spUpdateGLAccountRole]
--     @ID UUID,
--     @Name VARCHAR(100) = NULL,
--     @Description_Clear bit = 0,
--     @Description TEXT = NULL,
--     @...

-- SKIPPED: procedure (auto-conversion not supported)
-- CREATE PROCEDURE [__mj_BizAppsAccounting].[spDeleteGLAccountRole]
--     @ID UUID
-- AS
-- BEGIN
--     SET NOCOUNT ON;
-- 
--     DELETE FROM
--         [__mj_BizAppsAccounting].[GLAccountRole]
--     WHERE
--     ...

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


-- ===================== Triggers =====================

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."trgUpdateGLAccountRole_func"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trgUpdateGLAccountRole" ON __mj_bizappsaccounting."GLAccountRole";
CREATE TRIGGER "trgUpdateGLAccountRole"
BEFORE UPDATE ON __mj_bizappsaccounting."GLAccountRole"
FOR EACH ROW
EXECUTE FUNCTION __mj_bizappsaccounting."trgUpdateGLAccountRole_func"();


-- ===================== Data (INSERT/UPDATE/DELETE) =====================

UPDATE __mj_bizappsaccounting."GLAccountRole"
    SET "Cardinality" = 'One'
    WHERE "Cardinality" IS NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM __mj_bizappsaccounting."GLAccountRole"
        WHERE "ID" = '069B34E1-90C5-4275-A79A-F9EF71BE472F' OR "Name" = 'BankAccount'
    ) THEN
        INSERT INTO __mj_bizappsaccounting."GLAccountRole"
        ("ID", "Name", "Description", "Status", "Sequence", "Cardinality")
        VALUES
        (
        '069B34E1-90C5-4275-A79A-F9EF71BE472F',
        'BankAccount',
        'Cash / bank GL account that counts toward the company''s cash position. Many per company, date-effective. NOT used for payment posting — that is role Cash, which stays singular. Read by FP&A to build CashBalance as the sum of a company''s Active BankAccount links at a point in time.',
        'Active',
        15,
        'Many'
        );
    END IF;
END $$;

UPDATE ${mjSchema}."EntityField"
         SET "Sequence" = "Sequence" + 100000
       WHERE "EntityID" = '9B8662E6-89AC-480E-89BD-3A64EBD7F611'
         AND "Sequence" < 100000;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '32d0346a-36e0-4157-a776-e428bb4b98c7' OR ("EntityID" = '9B8662E6-89AC-480E-89BD-3A64EBD7F611' AND "Name" = 'Cardinality')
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
        '32d0346a-36e0-4157-a776-e428bb4b98c7',
        '9B8662E6-89AC-480E-89BD-3A64EBD7F611', -- "Entity": "MJ_BizApps_Accounting": "GL" "Account" "Roles"
        8,
        'Cardinality',
        'Cardinality',
        'How many Active GLAccountLinks this role may resolve to for one record and company. One (default, every pre-existing role including Cash): the BA-D32 tie guard applies and ResolveLinkedAccount returns a single account, latest StartedAt winning among overlapping links. Many: the tie guard does not apply and ResolveLinkedAccount REFUSES the role rather than returning an arbitrary account — callers use ResolveLinkedAccounts and get every Active link whose window covers AsOf. Separating the two is what lets a company hold N bank accounts for a cash position without disturbing where payments post.',
        'TEXT',
        20,
        0,
        0,
        FALSE,
        'One',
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
                                       ('2a8b1640-cc60-436c-8b39-987e25d35af2', '32D0346A-36E0-4157-A776-E428BB4B98C7', 1, 'Many', 'Many', NOW(), NOW());

/* SQL text to insert entity field value with ID 39fd0a27-388e-463a-b729-11e7d482a172 */

INSERT INTO ${mjSchema}."EntityFieldValue"
                                       ("ID", "EntityFieldID", "Sequence", "Value", "Code", "__mj_CreatedAt", "__mj_UpdatedAt")
                                    VALUES
                                       ('39fd0a27-388e-463a-b729-11e7d482a172', '32D0346A-36E0-4157-A776-E428BB4B98C7', 2, 'One', 'One', NOW(), NOW());

/* SQL text to update ValueListType for entity field ID 32D0346A-36E0-4157-A776-E428BB4B98C7 */

UPDATE ${mjSchema}."EntityField" SET "ValueListType"='List' WHERE "ID"='32D0346A-36E0-4157-A776-E428BB4B98C7';

/* SQL text to sync schema info from database schemas */

UPDATE ${mjSchema}."EntityField"
               SET "DefaultInView" = TRUE
               WHERE "ID" = '32D0346A-36E0-4157-A776-E428BB4B98C7'
               AND "AutoUpdateDefaultInView" = TRUE;

/* Set categories for 8 fields */

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: GL Account Roles.ID

UPDATE ${mjSchema}."EntityField"
SET 
   "GeneratedFormSection" = 'Category',
   "ExtendedType" = NULL,
   "CodeType" = NULL
WHERE 
   "ID" = 'B852099A-CE90-40F1-8EDB-CE4D8F546F1F' AND "AutoUpdateCategory" = TRUE;

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: GL Account Roles.Name

UPDATE ${mjSchema}."EntityField"
SET 
   "GeneratedFormSection" = 'Category',
   "ExtendedType" = NULL,
   "CodeType" = NULL
WHERE 
   "ID" = '10DFBF09-841F-4D7D-AF73-3C48582BC521' AND "AutoUpdateCategory" = TRUE;

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: GL Account Roles.Description

UPDATE ${mjSchema}."EntityField"
SET 
   "GeneratedFormSection" = 'Category',
   "ExtendedType" = NULL,
   "CodeType" = NULL
WHERE 
   "ID" = '09E33C67-A998-4482-9A1E-CA2ED4B605EF' AND "AutoUpdateCategory" = TRUE;

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: GL Account Roles.Status

UPDATE ${mjSchema}."EntityField"
SET 
   "GeneratedFormSection" = 'Category',
   "ExtendedType" = NULL,
   "CodeType" = NULL
WHERE 
   "ID" = 'C1B34C98-EBDB-47F5-A83D-48160897DA71' AND "AutoUpdateCategory" = TRUE;

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: GL Account Roles.Sequence

UPDATE ${mjSchema}."EntityField"
SET 
   "GeneratedFormSection" = 'Category',
   "ExtendedType" = NULL,
   "CodeType" = NULL
WHERE 
   "ID" = 'CAF68C16-B0FA-426B-A318-794E04B1D87F' AND "AutoUpdateCategory" = TRUE;

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: GL Account Roles.Cardinality

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Role Configuration',
   "GeneratedFormSection" = 'Category',
   "ExtendedType" = NULL,
   "CodeType" = NULL
WHERE 
   "ID" = '32D0346A-36E0-4157-A776-E428BB4B98C7' AND "AutoUpdateCategory" = TRUE;

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: GL Account Roles.__mj_CreatedAt

UPDATE ${mjSchema}."EntityField"
SET 
   "GeneratedFormSection" = 'Category',
   "ExtendedType" = NULL,
   "CodeType" = NULL
WHERE 
   "ID" = 'F1EBCCA6-2B2B-4605-BEB5-FFE782E4E98C' AND "AutoUpdateCategory" = TRUE;

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: GL Account Roles.__mj_UpdatedAt

UPDATE ${mjSchema}."EntityField"
SET 
   "GeneratedFormSection" = 'Category',
   "ExtendedType" = NULL,
   "CodeType" = NULL
WHERE 
   "ID" = 'C1605A04-9BFA-4D18-BBA7-BEBF099C4868' AND "AutoUpdateCategory" = TRUE;

/* Generated Validation Functions for MJ_BizApps_Accounting: Accounting Company Profiles */
-- CHECK constraint for MJ_BizApps_Accounting: Accounting Company Profiles: Field: FiscalYearStartMonth was newly set or modified since the last generation of the validation function, the code was regenerated and updating the GeneratedCode table with the new generated validation function

INSERT INTO ${mjSchema}."GeneratedCode" ("CategoryID", "GeneratedByModelID", "GeneratedAt", "Language", "Status", "Source", "Code", "Description", "Name", "LinkedEntityID", "LinkedRecordPrimaryKey")
                      VALUES ((SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators'), 'C43229F6-4CC8-4838-9D04-03419A2DA191', NOW(), 'TypeScript', 'Approved', '([FiscalYearStartMonth]>=(1) AND [FiscalYearStartMonth]<=(12))', 'public ValidateFiscalYearStartMonthRange(result: ValidationResult) {
	if (this.FiscalYearStartMonth != null && (this.FiscalYearStartMonth < 1 || this.FiscalYearStartMonth > 12)) {
		result.Errors.push(new ValidationErrorInfo(
			"FiscalYearStartMonth",
			"Fiscal year start month must be a valid calendar month between 1 and 12.",
			this.FiscalYearStartMonth,
			ValidationErrorType.Failure
		));
	}
}', 'The fiscal year start month must be a valid calendar month between 1 (January) and 12 (December).', 'ValidateFiscalYearStartMonthRange', 'DF238F34-2837-EF11-86D4-6045BDEE16E6', '25D07118-5DE8-45DC-9432-CE751F43E346');

            -- CHECK constraint for MJ_BizApps_Accounting: Accounting Company Profiles @ Table Level was newly set or modified since the last generation of the validation function, the code was regenerated and updating the GeneratedCode table with the new generated validation function;

INSERT INTO ${mjSchema}."GeneratedCode" ("CategoryID", "GeneratedByModelID", "GeneratedAt", "Language", "Status", "Source", "Code", "Description", "Name", "LinkedEntityID", "LinkedRecordPrimaryKey")
                      VALUES ((SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators'), 'C43229F6-4CC8-4838-9D04-03419A2DA191', NOW(), 'TypeScript', 'Approved', '([ParentAccountingCompanyID] IS NULL OR [ParentAccountingCompanyID]<>[ID])', 'public ValidateParentAccountingCompanyIDNotSelfReferencing(result: ValidationResult) {
	if (this.ParentAccountingCompanyID != null && this.ParentAccountingCompanyID === this.ID) {
		result.Errors.push(new ValidationErrorInfo(
			"ParentAccountingCompanyID",
			"A company cannot be its own parent company.",
			this.ParentAccountingCompanyID,
			ValidationErrorType.Failure
		));
	}
}', 'A company cannot be set as its own parent company. This prevents circular parent-child relationships in the accounting company hierarchy.', 'ValidateParentAccountingCompanyIDNotSelfReferencing', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', '3E551198-AB66-478E-BEB6-C34EDBE242EC');

/* Generated Validation Functions for MJ_BizApps_Accounting: Journal Entry Batch Sequences */
-- CHECK constraint for MJ_BizApps_Accounting: Journal Entry Batch Sequences: Field: ID was newly set or modified since the last generation of the validation function, the code was regenerated and updating the GeneratedCode table with the new generated validation function

INSERT INTO ${mjSchema}."GeneratedCode" ("CategoryID", "GeneratedByModelID", "GeneratedAt", "Language", "Status", "Source", "Code", "Description", "Name", "LinkedEntityID", "LinkedRecordPrimaryKey")
                      VALUES ((SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators'), 'C43229F6-4CC8-4838-9D04-03419A2DA191', NOW(), 'TypeScript', 'Approved', '([ID]=TRUE)', 'public ValidateIdEqualsOne(result: ValidationResult) {
	if (this.ID !== 1) {
		result.Errors.push(new ValidationErrorInfo(
			"ID",
			"The ID must be exactly 1 to maintain a single-row configuration.",
			this.ID,
			ValidationErrorType.Failure
		));
	}
}', 'The ID of this record must be exactly 1. This ensures that only a single configuration or sequence record exists in the system.', 'ValidateIdEqualsOne', 'DF238F34-2837-EF11-86D4-6045BDEE16E6', 'D4B655BA-1A60-49D0-B6EB-72ED2A45D5A1');

/* Generated Validation Functions for MJ_BizApps_Accounting: Tax Rates */
-- CHECK constraint for MJ_BizApps_Accounting: Tax Rates: Field: Rate was newly set or modified since the last generation of the validation function, the code was regenerated and updating the GeneratedCode table with the new generated validation function

INSERT INTO ${mjSchema}."GeneratedCode" ("CategoryID", "GeneratedByModelID", "GeneratedAt", "Language", "Status", "Source", "Code", "Description", "Name", "LinkedEntityID", "LinkedRecordPrimaryKey")
                      VALUES ((SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators'), 'C43229F6-4CC8-4838-9D04-03419A2DA191', NOW(), 'TypeScript', 'Approved', '([Rate]>=(0) AND [Rate]<=(1))', 'public ValidateRateRange(result: ValidationResult) {
	if (this.Rate != null && (this.Rate < 0 || this.Rate > 1)) {
		result.Errors.push(new ValidationErrorInfo(
			"Rate",
			"The tax rate must be a value between 0 and 1 (inclusive).",
			this.Rate,
			ValidationErrorType.Failure
		));
	}
}', 'The tax rate must be a decimal value between 0 and 1 (inclusive), representing a percentage from 0% to 100%.', 'ValidateRateRange', 'DF238F34-2837-EF11-86D4-6045BDEE16E6', '7671750E-58A5-4C12-99B7-66FDC3009003');


-- ===================== Grants =====================

DO $$ BEGIN GRANT SELECT ON __mj_bizappsaccounting."vwGLAccountRoles" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Base View Permissions SQL for MJ_BizApps_Accounting: GL Account Roles */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: GL Account Roles
-- Item: Permissions for vwGLAccountRoles
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------;

DO $$ BEGIN GRANT SELECT ON __mj_bizappsaccounting."vwGLAccountRoles" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate SQL for MJ_BizApps_Accounting: GL Account Roles */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: GL Account Roles
-- Item: spCreateGLAccountRole
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR GLAccountRole
------------------------------------------------------------;

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateGLAccountRole" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Accounting: GL Account Roles */

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateGLAccountRole" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spUpdate SQL for MJ_BizApps_Accounting: GL Account Roles */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: GL Account Roles
-- Item: spUpdateGLAccountRole
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR GLAccountRole
------------------------------------------------------------;

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateGLAccountRole" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateGLAccountRole" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete SQL for MJ_BizApps_Accounting: GL Account Roles */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: GL Account Roles
-- Item: spDeleteGLAccountRole
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR GLAccountRole
------------------------------------------------------------;

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteGLAccountRole" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete Permissions for MJ_BizApps_Accounting: GL Account Roles */

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteGLAccountRole" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Base View SQL for MJ_BizApps_Accounting: Journal Entries */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: vwJournalEntries
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Accounting: Journal Entries
-----               SCHEMA:      __mj_bizappsaccounting
-----               BASE TABLE:  JournalEntry
-----               PRIMARY KEY: ID
------------------------------------------------------------;

DO $$ BEGIN GRANT SELECT ON __mj_bizappsaccounting."vwJournalEntries" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* Base View Permissions SQL for MJ_BizApps_Accounting: Journal Entries */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: Permissions for vwJournalEntries
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------;

DO $$ BEGIN GRANT SELECT ON __mj_bizappsaccounting."vwJournalEntries" TO "cdp_UI", "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate SQL for MJ_BizApps_Accounting: Journal Entries */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: spCreateJournalEntry
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR JournalEntry
------------------------------------------------------------;

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateJournalEntry" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spCreate Permissions for MJ_BizApps_Accounting: Journal Entries */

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

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateJournalEntry" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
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

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteJournalEntry" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* spDelete Permissions for MJ_BizApps_Accounting: Journal Entries */

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spDeleteJournalEntry" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;
/* SQL text to delete unneeded entity fields (1 scoped entities) */


-- ===================== Other =====================

-- =============================================================================
-- Migration: V202608271852__v0.1.x__GLAccountRole_Cardinality.sql
-- Description: BA-D34 — GLAccountRole.Cardinality (One | Many) + the BankAccount role
-- =============================================================================
--
-- Design: plans/fpna-cash-bank-accounts.md · Decision BA-D34
-- Companion: bizapps-fpna#3 (CashBalance reads what this migration enables)
--
-- WHY
--
-- FP&A opening cash is a rollup of EVERY bank / cash GL account a company holds,
-- not the single account Orders posts a receipt into. Those are two different
-- questions and they need two roles with different cardinality:
--
--   "Where does a receipt POST?"      -> Cash         One    Orders / payments
--   "What IS cash, for a position?"   -> BankAccount  Many   FP&A CashBalance
--
-- A company with operating, payroll and money-market accounts cannot hang all
-- three on Cash without either breaking the BA-D32 tie guard or making payment
-- capture pick an arbitrary bank. A guessed single bank still balances, which is
-- exactly the invisibility BA-D27 / BA-D28 exist to prevent.
--
-- NO BEHAVIOR CHANGE FOR ORDERS. Every existing role is backfilled to 'One', so
-- the tie guard and ResolveLinkedAccount behave exactly as before. 'Many' is
-- opt-in and today only BankAccount uses it.
--
-- WHAT THIS MIGRATION DOES *NOT* DO — the engine work is a separate commit:
--   * GLAccountLinkEntityServer.checkNoAmbiguousTie must return early when the
--     role's Cardinality = 'Many' (the tie guard is meaningless for a Many role).
--   * AccountingEngineBase.ResolveLinkedAccount must raise a typed error
--     (ROLE_NOT_SINGULAR) for a Many role rather than return an arbitrary row.
--   * ResolveLinkedAccounts(role, record, asOf, forCompanyID) -> GLAccount[].
--   * An integration check: a company with two BankAccount links and one Cash
--     link — Cash resolves to the settlement account, BankAccount resolves to
--     both, posting still uses Cash.
-- Until those land, the column is inert: nothing reads Cardinality, and the tie
-- guard would still (wrongly) fire on a second BankAccount link. Adding the
-- column first is deliberate — it lets the engine work compile against a real
-- schema instead of shipping both halves in one unreviewable change.
--
-- IDEMPOTENT. Safe to re-run and safe on a database that already carries data.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Cardinality column
-- -----------------------------------------------------------------------------
-- NOT NULL with a default, so existing rows are backfilled to 'One' by the ADD
-- itself. The explicit UPDATE below covers a database where the column was added
-- without the default by some earlier hand-repair.
-- -----------------------------------------------------------------------------
-- (Cardinality column already added via ADD COLUMN IF NOT EXISTS above)

-- =============================================================================
-- CODEGEN OUTPUT — GENERATED CODE BELOW THIS LINE. DO NOT EDIT BY HAND.
-- Captured 2026-08-27 from CodeGen after BA-D34 (GLAccountRole.Cardinality + BankAccount).
-- =============================================================================

/* SQL text to update existing entities from schema */

/* spUpdate Permissions for MJ_BizApps_Accounting: GL Account Roles */

/* spUpdate Permissions for MJ_BizApps_Accounting: Journal Entries */


-- Native PG spCreateGLAccountRole updated with Cardinality column
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spCreateGLAccountRole'
               AND pronamespace = (SELECT oid FROM pg_namespace WHERE nspname = '__mj_bizappsaccounting')
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."spCreateGLAccountRole"(
    p_id UUID DEFAULT NULL,
    p_name varchar(100) DEFAULT NULL,
    p_description_clear boolean DEFAULT false,
    p_description text DEFAULT NULL,
    p_status varchar(20) DEFAULT NULL,
    p_sequence integer DEFAULT NULL,
    p_cardinality varchar(10) DEFAULT NULL
) RETURNS SETOF __mj_bizappsaccounting."vwGLAccountRoles" AS $$
DECLARE
    v_new_id UUID;
BEGIN
    v_new_id := COALESCE(p_id, gen_random_uuid());
    INSERT INTO __mj_bizappsaccounting."GLAccountRole"
        ("ID", "Name", "Description", "Status", "Sequence", "Cardinality")
    VALUES
        (
            v_new_id,
            p_name,
            CASE WHEN p_description_clear = true THEN NULL ELSE COALESCE(p_description, NULL) END,
            COALESCE(p_status, 'Active'),
            COALESCE(p_sequence, 0),
            COALESCE(p_cardinality, 'One')
        );
    RETURN QUERY SELECT * FROM __mj_bizappsaccounting."vwGLAccountRoles" WHERE "ID" = v_new_id;
END;
$$ LANGUAGE plpgsql;

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spCreateGLAccountRole" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;

-- Native PG spUpdateGLAccountRole updated with Cardinality column
DO $do$
DECLARE r RECORD;
BEGIN
    FOR r IN SELECT oid::regprocedure AS sig
             FROM pg_proc
             WHERE proname = 'spUpdateGLAccountRole'
               AND pronamespace = (SELECT oid FROM pg_namespace WHERE nspname = '__mj_bizappsaccounting')
    LOOP
        EXECUTE 'DROP FUNCTION ' || r.sig::text;
    END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION __mj_bizappsaccounting."spUpdateGLAccountRole"(
    p_id UUID,
    p_name varchar(100) DEFAULT NULL,
    p_description_clear boolean DEFAULT false,
    p_description text DEFAULT NULL,
    p_status varchar(20) DEFAULT NULL,
    p_sequence integer DEFAULT NULL,
    p_cardinality varchar(10) DEFAULT NULL
) RETURNS SETOF __mj_bizappsaccounting."vwGLAccountRoles" AS $$
BEGIN
    UPDATE __mj_bizappsaccounting."GLAccountRole"
    SET
        "Name" = COALESCE(p_name, "Name"),
        "Description" = CASE WHEN p_description_clear = true THEN NULL ELSE COALESCE(p_description, "Description") END,
        "Status" = COALESCE(p_status, "Status"),
        "Sequence" = COALESCE(p_sequence, "Sequence"),
        "Cardinality" = COALESCE(p_cardinality, "Cardinality"),
        "__mj_UpdatedAt" = NOW()
    WHERE "ID" = p_id;
    RETURN QUERY SELECT * FROM __mj_bizappsaccounting."vwGLAccountRoles" WHERE "ID" = p_id;
END;
$$ LANGUAGE plpgsql;

DO $$ BEGIN GRANT EXECUTE ON FUNCTION __mj_bizappsaccounting."spUpdateGLAccountRole" TO "cdp_Developer", "cdp_Integration"; EXCEPTION WHEN others THEN NULL; END $$;


-- ============================================================
-- Restore/create CRUD functions for PostgreSQL catalog parity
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
    p_fileid uuid DEFAULT NULL
) RETURNS SETOF __mj_bizappsaccounting."vwJournalEntries" AS $$
DECLARE
    v_new_id UUID := COALESCE(p_id, gen_random_uuid());
BEGIN
    INSERT INTO __mj_bizappsaccounting."JournalEntry" (
        "ID", "EntryNumber", "CompanyID", "EffectiveDate", "EntryTypeID", "Status", "Description", "LinkedEntityID", "LinkedRecordID", "ReversesJournalEntryID", "ReversedByJournalEntryID", "JournalEntryBatchID", "GLPostedAt", "GLReferenceID", "FileID"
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
        CASE WHEN p_fileid_clear THEN NULL ELSE p_fileid END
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
    p_fileid uuid DEFAULT NULL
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
        "FileID" = CASE WHEN p_fileid_clear THEN NULL ELSE COALESCE(p_fileid, "FileID") END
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

