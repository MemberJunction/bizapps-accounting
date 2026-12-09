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


-- ===================== Data (INSERT/UPDATE/DELETE) =====================

UPDATE "__mj_BizAppsAccounting"."AccountingCompanyProfile"
SET "OperatingTimeZone" = NULL
WHERE "OperatingTimeZone" = 'UTC';


-- ===================== Comments =====================

COMMENT ON COLUMN "__mj_BizAppsAccounting"."AccountingCompanyProfile"."OperatingTimeZone" IS 'Optional IANA time-zone name (e.g. ''America/Chicago'') that overrides the business time zone (BizApps.BusinessTimeZone) for this company. Display only: timestamps are stored in UTC and "today" / cutoff calculations use the business time zone. Leave blank to inherit it.';


-- ===================== Other =====================

-- =============================================================================
-- Migration: V202609241900__v0.13.x__OperatingTimeZone_Inherit_Business_Zone.sql
-- Description: #158 — AccountingCompanyProfile.OperatingTimeZone is an optional override;
--              blank inherits the business time zone.
-- =============================================================================
--
-- The column description said period and rev-rec boundaries are evaluated in this zone. Neither
-- is true: periods were retired (the ERP owns them), and every "today" / cutoff calculation reads
-- BizApps.BusinessTimeZone through BusinessTimeZoneEngine. The only reader is the company header
-- panel, which shows this value when it is set and the business zone when it is blank.
--
-- BACKFILL. From 2026-06-28 until this release the entity server stamped 'UTC' on every new
-- profile, so the header showed UTC instead of the business zone for all of them. The stamp was
-- written before the first save, so the audit trail cannot tell a chosen UTC from the default;
-- every 'UTC' row is cleared. The field is display only, so no calculation changes. A company
-- that genuinely operates in UTC shows the business zone until the value is entered again.
