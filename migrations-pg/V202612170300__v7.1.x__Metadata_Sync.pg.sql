-- ============================================================================
-- MemberJunction PostgreSQL Migration
-- Converted from SQL Server using TypeScript conversion pipeline
-- ============================================================================

-- Extensions
-- None required: UUID defaults use the built-in gen_random_uuid() (PostgreSQL 13+).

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


-- ===================== Data (INSERT/UPDATE/DELETE) =====================

-- =============================================================================================
-- BizApps Accounting v7.1.x -- Metadata_Sync
-- =============================================================================================
-- Ships the metadata changes since v7.0.0. Hand-written from the result of a logged `mj sync push`
-- against a throwaway database installed fresh from this repo's migrations (MJ core
-- v6.3.0-edge.4, then bizapps-common and bizapps-tasks v7.0.0, then accounting next), in the
-- by-name shape of the v7.0.x seed's section 5 rather than the push log's `spUpdate` calls keyed
-- by literal ID. No raw push log is committed; a push after this migration emits no change here:
--   1. JournalEntry `ReversesJournalEntryID` and `ReversedByJournalEntryID` are NOT hierarchies
--      (metadata/entities/.entity-field-hierarchy-configurations.json, added with #563). They are
--      reversal pointers, not trees; without this, MJ 6.3 CodeGen seeds them as hierarchies and
--      adds Root/Path/Depth/IsLeaf/ChildCount columns to vwJournalEntries.
--
-- NOT INCLUDED, as in 0.17, 0.20, 0.24, 0.25 and 0.26: metadata/scheduled-jobs (the push created
-- the three Active posting and dispatch jobs). The dispatch job sends Approved batches to the ERP,
-- so seeding it switches on ERP posting on every host. A host that wants a job creates it itself.
--
-- Fields are found by entity and name, so the update lands whatever IDs a host gave them. The
-- JSON is formatted exactly as `mj sync push` writes it, so a later push sees no difference.
-- Idempotent and safe to re-run.
-- =============================================================================================

-- 1. Opt JournalEntry's reversal pointers out of hierarchy generation
UPDATE ${mjSchema}."EntityField" AS ef
SET "Configuration" = '{
  "Hierarchy": {
    "IsHierarchy": false
  }
}'
FROM
	${mjSchema}."Entity" e
WHERE
	e."ID" = ef."EntityID"
	AND e."Name" = 'MJ_BizApps_Accounting: Journal Entries'
  AND ef."Name" IN ('ReversesJournalEntryID', 'ReversedByJournalEntryID');
