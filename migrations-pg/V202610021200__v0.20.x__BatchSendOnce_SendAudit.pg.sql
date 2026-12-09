-- ============================================================================
-- MemberJunction PostgreSQL Migration
-- Converted from SQL Server using TypeScript conversion pipeline
-- ============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Schema
--
-- The schema name is quoted so it keeps its case. `mj migrate --schema` (Skyway) and the Open App
-- installer create the schema quoted, and MJ quotes it in runtime SQL. Unquoted, PostgreSQL folds it
-- to __mj_bizappsaccounting, a different and empty schema.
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
-- Migration: V202610021200__v0.20.x__BatchSendOnce_SendAudit.sql
-- Description: #184 — a batch can be sent only from Approved or Failed, one
--              send at a time, and every send records who made it and which
--              attempt it was.
-- =============================================================================
--
-- WHY
--
-- sendJournalEntryBatch reads the batch's Status, checks it is sendable, then
-- saves Status='Sent'. The generated spUpdate is a blind UPDATE ... WHERE ID=@ID,
-- so nothing ties that write to the status the send read. Two retries of one
-- Failed batch, started close together, both read Failed, both write Sent, and
-- both call the ERP: two journals.
--
-- The entity layer cannot catch this. The second writer's Status OldValue is
-- the Failed it loaded, so its Failed -> Sent looks legal to Validate(). The row
-- lock on the UPDATE is the only place the two sends meet, so the refusal lives
-- in a trigger, and it has to hold whatever the first send has reached by the
-- time the second one's UPDATE lands:
--
--   still Sent          the second UPDATE keeps the row Sent. Nothing keeps a
--                       batch Sent on purpose — every write to a Sent batch
--                       moves it to Posted or Failed — so a top-level UPDATE
--                       that leaves a Sent row Sent is refused. That includes
--                       one whose stamp matches the first send's exactly, the
--                       same millisecond from the same user.
--   Posted, or Failed   the second UPDATE writes the SendAttemptCount it
--   again               computed from its stale load, which the first send
--                       has already used. A send is valid only from Approved or
--                       Failed, and only as the count's next value, so it is
--                       refused. SendAttemptCount is the version token.
--
-- The losing save fails with 50030, and sendJournalEntryBatch throws
-- JournalEntryBatchSendRefusedError before it calls the ERP.
--
-- The send stamp — SentAt, SentByUserID, SendAttemptCount — changes only on a
-- valid send, so a Posted batch's count or sender cannot be edited afterwards.
-- SentAt is compared at millisecond precision: the entity writes JavaScript
-- dates, and an exact comparison misfires on a value SQL wrote with sub-ms digits.
--
-- The UPDATE that CodeGen's trgUpdateJournalEntryBatch makes to set
-- __mj_UpdatedAt fires this trigger again, with the row already Sent. It changes
-- nothing else, so it is let through by name. If that trigger does not exist
-- (between CodeGen's DROP and CREATE inside a migration), OBJECT_ID is NULL and
-- TRIGGER_NESTLEVEL(NULL, ...) counts every trigger on the stack, so the bypass
-- is skipped rather than evaluated against NULL.
--
-- FIRED FIRST. trg_JournalEntryBatch_Immutability also refuses Posted -> Sent
-- and Cancelled -> Sent, with ROLLBACK + THROW. SQL Server does not define the
-- order of AFTER triggers; if that one fires first, the caller gets 3915 in
-- place of 50030 and the refused send is not recognised as one. Section 4 sets
-- this trigger First for UPDATE. SQL Server drops that setting when this trigger
-- itself is altered or dropped and recreated, so any later migration that does
-- either must run sp_settriggerorder again. Recreating other triggers keeps it.
--
-- THROW with no ROLLBACK TRANSACTION first. The entity's save runs spUpdate
-- inside INSERT-EXEC, where a ROLLBACK is itself an error (3915) and the caller
-- would get that in place of the message below. A trigger runs with XACT_ABORT
-- on, so THROW alone rolls the update back.
--
-- A SEPARATE TRIGGER, not a branch of trg_JournalEntryBatch_Immutability: that
-- trigger is replaced wholesale (CREATE OR ALTER) by each migration that widens
-- its status lists. Keeping this rule in its own object means neither change can
-- silently drop the other.
--
-- SentByUserID and SendAttemptCount are the audit trail on the row itself. The
-- full history of each attempt (the ErrorMessage a later success clears, every
-- overwritten SentAt) is in ${mjSchema}.RecordChange: the entity tracks record changes.
--
-- SET-BASED UPDATES IN LATER MIGRATIONS: "nothing keeps a batch Sent" refuses
-- any top-level UPDATE of JournalEntryBatch that touches a Sent row, a backfill
-- included. Add WHERE Status <> 'Sent', or disable this trigger around it.
--
-- This runs once, in order, against a database that has every earlier migration.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Who sent it, and how many times
-- -----------------------------------------------------------------------------
ALTER TABLE "__mj_BizAppsAccounting"."JournalEntryBatch"
 ADD COLUMN IF NOT EXISTS "SentByUserID"      UUID NULL,
 ADD COLUMN IF NOT EXISTS "SendAttemptCount"  INTEGER              NOT NULL CONSTRAINT "DF_JournalEntryBatch_SendAttemptCount" DEFAULT 0,
 ADD CONSTRAINT "FK_JournalEntryBatch_SentBy" FOREIGN KEY ("SentByUserID") REFERENCES ${mjSchema}."User"("ID") DEFERRABLE INITIALLY DEFERRED,
 ADD CONSTRAINT "CK_JournalEntryBatch_SendAttemptCount" CHECK ("SendAttemptCount" >= 0);

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_CompanyID" ON "__mj_BizAppsAccounting"."JournalEntryBatch" ("CompanyID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_SummaryJournalEntryID" ON "__mj_BizAppsAccounting"."JournalEntryBatch" ("SummaryJournalEntryID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_BatchedByUserID" ON "__mj_BizAppsAccounting"."JournalEntryBatch" ("BatchedByUserID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_ApprovedByUserID" ON "__mj_BizAppsAccounting"."JournalEntryBatch" ("ApprovedByUserID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_ApprovalTaskID" ON "__mj_BizAppsAccounting"."JournalEntryBatch" ("ApprovalTaskID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_ArchivedByUserID" ON "__mj_BizAppsAccounting"."JournalEntryBatch" ("ArchivedByUserID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_CancelledByUserID" ON "__mj_BizAppsAccounting"."JournalEntryBatch" ("CancelledByUserID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_ERPNotPostedConfirm_c6068293" ON "__mj_BizAppsAccounting"."JournalEntryBatch" ("ERPNotPostedConfirmedByUserID");

CREATE INDEX IF NOT EXISTS "IDX_AUTO_MJ_FKEY_JournalEntryBatch_SentByUserID" ON "__mj_BizAppsAccounting"."JournalEntryBatch" ("SentByUserID");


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
    __mj_BizAppsTasks."Task" AS "mjBizAppsTasksTask_ApprovalTaskID"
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
-- -- -----------------------------------------------------------------------------
-- 3. One send at a time, from Approved or Failed, each the count's next value
-- -------------------------------------
CREATE OR REPLACE FUNCTION "__mj_BizAppsAccounting"."trgUpdateJournalEntryBatch_func"()
RETURNS TRIGGER AS $$
BEGIN
    NEW."__mj_UpdatedAt" = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trgUpdateJournalEntryBatch" ON "__mj_BizAppsAccounting"."JournalEntryBatch";
CREATE TRIGGER "trgUpdateJournalEntryBatch"
BEFORE UPDATE ON "__mj_BizAppsAccounting"."JournalEntryBatch"
FOR EACH ROW
EXECUTE FUNCTION "__mj_BizAppsAccounting"."trgUpdateJournalEntryBatch_func"();


-- ===================== Data (INSERT/UPDATE/DELETE) =====================

-- -----------------------------------------------------------------------------
-- 2. A batch that has been sent was sent at least once
-- -----------------------------------------------------------------------------
-- The true count for an existing batch is not recoverable from the row: a retry
-- overwrote SentAt. 1 is the floor, and it keeps a Posted batch from reading as
-- never sent. SentByUserID stays NULL — unknown, not asserted. Runs before the
-- trigger exists.
-- -----------------------------------------------------------------------------
UPDATE "__mj_BizAppsAccounting"."JournalEntryBatch"
SET "SendAttemptCount" = 1
WHERE "SentAt" IS NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '6581636b-749c-4cac-996c-c29561233bf9' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'SentByUserID')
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
        '6581636b-749c-4cac-996c-c29561233bf9',
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entry" "Batches"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),
        'SentByUserID',
        'Sent By User ID',
        'User whose dispatch last moved the batch into Sent. Stamped on every send; changes at no other time. NULL for batches sent before this column existed.',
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
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = '54a45f54-e6cf-4fe3-962c-93e9b12a316c' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'SendAttemptCount')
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
        '54a45f54-e6cf-4fe3-962c-93e9b12a316c',
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entry" "Batches"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),
        'SendAttemptCount',
        'Send Attempt Count',
        'Dispatch attempts that moved the batch into Sent, including a retry that finds the batch already in the ERP and a first send the pre-flight lookup refuses; neither calls the ERP. A retry refused before Sent is not counted. Each send must advance it by one (trg_JournalEntryBatch_SendOnce). Batches sent before this column existed read 1.',
        'INTEGER',
        4,
        10,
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
        SELECT 1 FROM ${mjSchema}."EntityRelationship" WHERE "ID" = '4d28ab5a-4887-4c31-8338-b9239355e9e1'
    ) THEN
        INSERT INTO ${mjSchema}."EntityRelationship" ("ID", "EntityID", "RelatedEntityID", "RelatedEntityJoinField", "Type", "BundleInAPI", "DisplayInForm", "Sequence", "__mj_CreatedAt", "__mj_UpdatedAt")
        VALUES ('4d28ab5a-4887-4c31-8338-b9239355e9e1', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', '87AD37E9-62F9-4F0E-A15B-F64ADF009112', 'SentByUserID', 'One To Many', TRUE, TRUE, 116, NOW(), NOW());
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."EntityField" WHERE "ID" = 'efc0dbfa-e37b-4e49-a417-4093baf42ec3' OR ("EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND "Name" = 'SentByUser')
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
        'efc0dbfa-e37b-4e49-a417-4093baf42ec3',
        '87AD37E9-62F9-4F0E-A15B-F64ADF009112', -- "Entity": "MJ_BizApps_Accounting": "Journal" "Entry" "Batches"
        (SELECT COALESCE(MAX("Sequence"), 0) + 1 FROM ${mjSchema}."EntityField" WHERE "EntityID" = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),
        'SentByUser',
        'Sent By User',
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

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Status and Lifecycle',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = '88C4A711-FB72-43A4-9800-069F42D60A3E';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entry Batches.ArchivedAt

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Status and Lifecycle',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = '46B12172-B692-4E3E-9700-4838D439AA91';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entry Batches.ArchivedByUserID

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Status and Lifecycle',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = '0C7DD17F-A4ED-460E-91BF-07F8F643E56C';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entry Batches.ArchivedByUser

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Status and Lifecycle',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = '7DBAEC1E-3101-4314-B8BF-25F0F2EF6EC6';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entry Batches.SentByUserID

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Approval and Dispatch',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = '6581636B-749C-4CAC-996C-C29561233BF9';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entry Batches.SendAttemptCount

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Approval and Dispatch',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = '54A45F54-E6CF-4FE3-962C-93E9B12A316C';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entry Batches.SentByUser

UPDATE ${mjSchema}."EntityField"
SET 
   "Category" = 'Approval and Dispatch',
   "GeneratedFormSection" = 'Category'
WHERE 
   "ID" = 'EFC0DBFA-E37B-4E49-A417-4093BAF42EC3';

/* Generated Validation Functions for MJ_BizApps_Accounting: Journal Entry Batches */
-- CHECK constraint for MJ_BizApps_Accounting: Journal Entry Batches: Field: SendAttemptCount was newly set or modified since the last generation of the validation function, the code was regenerated and updating the GeneratedCode table with the new generated validation function

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM ${mjSchema}."GeneratedCode" WHERE "CategoryID" = (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators') AND "LinkedEntityID" = 'DF238F34-2837-EF11-86D4-6045BDEE16E6' AND "LinkedRecordPrimaryKey" = '54A45F54-E6CF-4FE3-962C-93E9B12A316C'
    ) THEN
        INSERT INTO ${mjSchema}."GeneratedCode" ("ID", "CategoryID", "GeneratedByModelID", "GeneratedAt", "Language", "Status", "Source", "Code", "Description", "Name", "LinkedEntityID", "LinkedRecordPrimaryKey")
        VALUES ('034181c7-2967-4456-8228-992bdf860999', (SELECT "ID" FROM ${mjSchema}."vwGeneratedCodeCategories" WHERE "Name"='CodeGen: Validators'), 'C43229F6-4CC8-4838-9D04-03419A2DA191', NOW(), 'TypeScript', 'Approved', '([SendAttemptCount]>=(0))', 'public ValidateSendAttemptCountGreaterThanOrEqualToZero(result: ValidationResult) {
        if (this.SendAttemptCount != null && this.SendAttemptCount < 0) {
        result.Errors.push(new ValidationErrorInfo(
        "SendAttemptCount",
        "The send attempt count cannot be negative.",
        this.SendAttemptCount,
        ValidationErrorType.Failure
        ));
        }
        }', 'The number of send attempts must be zero or a positive number to ensure valid tracking of delivery attempts.', 'ValidateSendAttemptCountGreaterThanOrEqualToZero', 'DF238F34-2837-EF11-86D4-6045BDEE16E6', '54A45F54-E6CF-4FE3-962C-93E9B12A316C');
    END IF;
END $$;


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
/* SQL text to delete unneeded entity fields (1 scoped entities) */


-- ===================== Comments =====================

COMMENT ON COLUMN "__mj_BizAppsAccounting"."JournalEntryBatch"."SentAt" IS 'When the batch last entered Sent. A retry overwrites it; SendAttemptCount counts the sends, and ${mjSchema}.RecordChange keeps each earlier value.';

COMMENT ON COLUMN "__mj_BizAppsAccounting"."JournalEntryBatch"."SentByUserID" IS 'User whose dispatch last moved the batch into Sent. Stamped on every send; changes at no other time. NULL for batches sent before this column existed.';

COMMENT ON COLUMN "__mj_BizAppsAccounting"."JournalEntryBatch"."SendAttemptCount" IS 'Dispatch attempts that moved the batch into Sent, including a retry that finds the batch already in the ERP and a first send the pre-flight lookup refuses; neither calls the ERP. A retry refused before Sent is not counted. Each send must advance it by one (trg_JournalEntryBatch_SendOnce). Batches sent before this column existed read 1.';


-- ===================== Other =====================

-- =============================================================================
-- CODEGEN OUTPUT — GENERATED CODE BELOW THIS LINE. DO NOT EDIT BY HAND.
-- =============================================================================


/* SQL text to update existing entities from schema */

/* spUpdate Permissions for MJ_BizApps_Accounting: Journal Entry Batches */
