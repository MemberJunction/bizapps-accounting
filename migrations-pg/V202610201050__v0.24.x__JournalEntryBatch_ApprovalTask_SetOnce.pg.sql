-- ============================================================================
-- MemberJunction PostgreSQL Migration
-- Converted from SQL Server using TypeScript conversion pipeline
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

-- -----------------------------------------------------------------------------
-- 2. One batch per approval Task
-- -----------------------------------------------------------------------------
CREATE UNIQUE  INDEX IF NOT EXISTS UQ_JournalEntryBatch_ApprovalTaskID
    ON __mj_bizappsaccounting."JournalEntryBatch" ("ApprovalTaskID")
    WHERE "ApprovalTaskID" IS NOT NULL;


-- ===================== Triggers =====================

-- SKIPPED: trigger (auto-conversion not supported)
-- -- -----------------------------------------------------------------------------
-- 1. The approval Task pointer is set once
-- ------------------------------------------------------------------------


-- ===================== Other =====================

-- =============================================================================
-- CODEGEN OUTPUT — GENERATED CODE BELOW THIS LINE. DO NOT EDIT BY HAND.
-- =============================================================================

/* SQL text to update existing entities from schema */
