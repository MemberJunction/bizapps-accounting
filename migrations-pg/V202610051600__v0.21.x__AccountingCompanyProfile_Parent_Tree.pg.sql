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


-- ===================== Comments =====================

COMMENT ON COLUMN "__mj_BizAppsAccounting"."AccountingCompanyProfile"."ParentAccountingCompanyID" IS 'The company this profile sits under. A Division, Department or Branch keeps no books of its own: it uses the books of its legal entity, the first company up this chain whose EntityType is any other type. Any other type is its own legal entity and the parent records ownership only. Parents may nest; a cycle is refused (trigger trg_ACP_NoChains).';


-- ===================== Other =====================

-- NOTE: unrecognized batch type (UNKNOWN) — passed through as-is
-- SKIPPED: trigger (T-SQL CREATE OR ALTER TRIGGER; see migrations-pg/README.md)
-- CREATE OR ALTER TRIGGER "__mj_BizAppsAccounting".trg_ACP_NoChains
-- ON "__mj_BizAppsAccounting"."AccountingCompanyProfile"
-- AFTER INSERT, UPDATE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
--     IF NOT UPDATE(ParentAccountingCompanyID)
--         RETURN;

--     DECLARE @CycleFound BIT = 0;

--     -- Walk up from every saved row. Recursion stops at a root, at the starting
--     -- row (the cycle), or at depth 99, inside SQL Server's default MAXRECURSION
--     -- of 100. A tree deeper than 99 is not a company structure.
--     WITH Ancestors AS (
--         SELECT i."ID" AS StartID, i."ParentAccountingCompanyID" AS AncestorID, 1 AS Depth
--         FROM inserted i
--         WHERE i."ParentAccountingCompanyID" IS NOT NULL
--         UNION ALL
--         SELECT a."StartID", p."ParentAccountingCompanyID", a."Depth" + 1
--         FROM Ancestors a
--         JOIN "__mj_BizAppsAccounting"."AccountingCompanyProfile" p ON p."ID" = a."AncestorID"
--         WHERE p."ParentAccountingCompanyID" IS NOT NULL
--           AND a."AncestorID" <> a."StartID"
--           AND a."Depth" < 99
--     )
--     SELECT @CycleFound = 1
--     FROM Ancestors
--     WHERE AncestorID = StartID;

--     IF @CycleFound = 1
--     BEGIN
--         THROW 50010, 'AccountingCompanyProfile.ParentAccountingCompanyID cannot form a cycle: walking up the parents from this profile reaches it again.', 1;
--     END;
-- END;

-- =============================================================================
-- CODEGEN OUTPUT — GENERATED CODE BELOW THIS LINE. DO NOT EDIT BY HAND.
-- =============================================================================


/* SQL text to update existing entities from schema */
