-- ============================================================================
-- MemberJunction PostgreSQL Migration
-- Converted from SQL Server using TypeScript conversion pipeline
-- Hand-finished: normalized schema references to lowercase __mj_bizappsaccounting
-- and adapted trigger/function syntax for PostgreSQL 17.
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


-- ===================== Other =====================

-- NOTE: unrecognized batch type (UNKNOWN) — passed through as-is
-- =============================================================================
-- Migration: V202610021220__v0.20.x__PendingCancelTeardownGate.sql
-- Description: #213 — a Pending batch reaches Cancelled only with its summary
--              pointer cleared, as an Approved or Failed batch already must.
-- =============================================================================
--
-- WHY
--
-- A Pending batch could be set to Cancelled by an ordinary save (the generic
-- form or the GraphQL update). That skips JournalEntryBatchEntityServer.Cancel's
-- teardown: the summary journal entry is not deleted, and the member entries
-- stay Batched under a Cancelled batch, where trg_JournalEntry_Immutability
-- then lets any journal entry save release them. V202609261000 closed this for
-- Approved and Failed batches; the Pending edge predates it.
--
-- WHAT CHANGES
--
-- trg_JournalEntryBatch_Immutability's status rule (50031) now refuses a move to
-- Cancelled from ANY status while SummaryJournalEntryID is still set. The
-- sanctioned paths both clear it first:
--   * Cancel() clears the pointer in the update that marks the batch Cancelled,
--     then releases the members and deletes the summary.
--   * regenerateJournalEntryBatch's empty cancel runs TearDownSummaryAndUnlock
--     (pointer cleared, members released, summary deleted) and only then marks
--     the batch Cancelled.
--
-- The trigger cannot require "no Batched members" instead: Cancel() marks the
-- batch Cancelled BEFORE releasing its members, because the release is what
-- trg_JournalEntry_Immutability sanctions only once the batch is Cancelled.
-- A save that clears the pointer itself is still accepted here, as it is from
-- Approved or Failed; the entity (JournalEntryBatchEntityServer.Validate) is
-- what refuses a cancel that did not come through Cancel().
--
-- Only the 50031 condition, its comment and its message differ from the body
-- V202610021210 (BatchStatusFromSent) left; everything else is that body
-- verbatim, so its Posted/Failed-only-from-Sent rule is kept. Existing rows are
-- not re-checked: the rule applies to status changes from now on.
--
-- DETERMINISTIC, NOT IDEMPOTENT: this runs once, in order, against a database
-- that has the prior migrations.
-- =============================================================================


-- SKIPPED: trigger (T-SQL CREATE OR ALTER TRIGGER; see migrations-pg/README.md)
-- CREATE OR ALTER TRIGGER __mj_bizappsaccounting.trg_JournalEntryBatch_Immutability
-- ON __mj_bizappsaccounting."JournalEntryBatch"
-- AFTER UPDATE, DELETE
-- AS
-- BEGIN
--     SET NOCOUNT ON;

--     -- DELETE: an approved batch is never deleted, and neither is the record that one was cancelled.
--     IF NOT EXISTS (SELECT 1 FROM inserted) AND EXISTS (
--         SELECT 1 FROM deleted
--         WHERE Status IN ('Approved','Sent','Posted','Failed','Archived')
--            OR (Status = 'Cancelled' AND ApprovedAt IS NOT NULL)
--     )
--     BEGIN
--         THROW 50008, 'JournalEntryBatch cannot be deleted once Status is Approved, Sent, Posted, Failed, or Archived, or once it was cancelled after approval. Cancel it instead.', 1;
--     END;

--     -- STATUS: Cancelled releases entries, so only Pending / Approved / Failed may reach it, a batch
--     -- reaches it only with its summary pointer cleared (by the same update, or by regenerate's
--     -- teardown before it), and the terminal statuses never change again. Nothing moves back to
--     -- Pending (a Pending batch's members can be released by any journal entry save), only a Pending
--     -- batch is approved, and a Sent batch is not archived (it may still be posting in the ERP).
--     -- Posted and Failed are the outcomes of a send, so only a Sent batch reaches them; -> Sent is
--     -- policed by trg_JournalEntryBatch_SendOnce (50030).
--     -- SKIPPED: SQL Server IF EXISTS check

--     -- AUDIT: the cancel audit and the ERP check are written only by the update that cancels the
--     -- batch, so no other save can stamp a "not posted in the ERP" record on it; and SentAt, once set,
--     -- is never cleared, because it is the evidence CK_JournalEntryBatch_CancelERPCheck keys on. A
--     -- retry re-stamps SentAt with a new time, which is allowed.
--     -- SKIPPED: SQL Server IF EXISTS check

--     -- CONTENT: frozen from approval on, Failed and Cancelled included. The timestamps this migration
--     -- freezes compare at millisecond precision: every entity save writes each column back through a
--     -- JavaScript Date, so a value written by SQL with sub-millisecond digits would otherwise read as
--     -- changed on the next ordinary save.
--     -- SKIPPED: SQL Server IF EXISTS check
-- END;
