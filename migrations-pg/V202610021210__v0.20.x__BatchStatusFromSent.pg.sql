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


-- ===================== Other =====================

-- NOTE: unrecognized batch type (UNKNOWN) — passed through as-is
-- =============================================================================
-- Migration: V202610021210__v0.20.x__BatchStatusFromSent.sql
-- Description: #221 — Posted and Failed are reachable only from Sent, so the
--              database refuses every status move the batch entity refuses.
-- =============================================================================
--
-- WHY
--
-- trg_JournalEntryBatch_Immutability (50031) refused most illegal status moves,
-- but a raw UPDATE could still take a Pending or Approved batch straight to
-- Posted or Failed, recording a batch as posted, or failed and retryable,
-- without it ever being sent; and take a Failed batch to Posted without the
-- retry that looks it up in the ERP. JournalEntryBatchEntityServer's LEGAL_TRANSITIONS
-- refuses these, so only direct SQL could reach them.
--
-- WHAT CHANGES
--
-- One condition is added to the 50031 status check: a batch becomes Posted or
-- Failed only from Sent. The rest of the trigger is unchanged from
-- V202609261000, except that the 50009 message now says the send stamp changes
-- only on a send (50030).
--
-- -> Sent is not repeated here. trg_JournalEntryBatch_SendOnce (V202610021200,
-- 50030) already refuses it from anything but Approved or Failed, and fires
-- first. Altering this trigger does not reset SendOnce's First order: SQL
-- Server drops that attribute only when the ordered trigger itself is altered.
--
-- Together the two triggers now enforce the whole of LEGAL_TRANSITIONS:
--   Pending  -> Approved | Cancelled | Archived
--   Approved -> Sent | Cancelled | Archived
--   Sent     -> Posted | Failed
--   Failed   -> Sent | Cancelled | Archived
--   Posted, Cancelled, Archived: terminal
--
-- Every engine write already follows these edges: the send saves Sent before
-- it records Posted or Failed, and recordDispatchFailure marks only a Sent
-- batch Failed. The trigger checks only the update in flight, so existing rows
-- need no pre-check.
--
-- No schema or metadata change, so CodeGen has nothing to emit.
--
-- DETERMINISTIC, NOT IDEMPOTENT: this runs once, in order, against a database
-- that has the prior migrations.
-- =============================================================================


-- SKIPPED: trigger (T-SQL CREATE OR ALTER TRIGGER; see migrations-pg/README.md)
-- CREATE OR ALTER TRIGGER "__mj_BizAppsAccounting".trg_JournalEntryBatch_Immutability
-- ON "__mj_BizAppsAccounting"."JournalEntryBatch"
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

--     -- STATUS: Cancelled releases entries, so only Pending / Approved / Failed may reach it, an
--     -- Approved or Failed batch reaches it only with its summary pointer cleared in the same update,
--     -- and the terminal statuses never change again. Nothing moves back to Pending (a Pending batch's
--     -- members can be released by any journal entry save), only a Pending batch is approved, and a
--     -- Sent batch is not archived (it may still be posting in the ERP). Posted and Failed are the
--     -- outcomes of a send, so only a Sent batch reaches them; -> Sent is policed by
--     -- trg_JournalEntryBatch_SendOnce (50030).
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
