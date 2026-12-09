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
-- SKIPPED: trigger (T-SQL CREATE OR ALTER TRIGGER; see migrations-pg/README.md)
-- CREATE OR ALTER TRIGGER "__mj_BizAppsAccounting".trg_JournalEntry_BalancedOnLock
-- ON "__mj_BizAppsAccounting"."JournalEntry"
-- AFTER INSERT, UPDATE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
--     IF NOT UPDATE(Status) AND NOT EXISTS (SELECT 1 FROM inserted WHERE Status IN ('Batched','GLPosted'))
--         RETURN;

--     -- SKIPPED: SQL Server IF EXISTS check

--     -- (The former AM-4 per-company balance check is retired: JEs are
--     --  SINGLE-company (plan D3) — whole-entry balance + the company-match
--     --  trigger (4.5) make a per-company check redundant.)
-- END;

-- NOTE: unrecognized batch type (UNKNOWN) — passed through as-is
-- SKIPPED: trigger (T-SQL CREATE OR ALTER TRIGGER; see migrations-pg/README.md)
-- CREATE OR ALTER TRIGGER "__mj_BizAppsAccounting".trg_JEL_RecheckParentBalance
-- ON "__mj_BizAppsAccounting"."JournalEntryLine"
-- AFTER INSERT, UPDATE, DELETE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
--     DECLARE @AffectedJEs TABLE (JournalEntryID UUID PRIMARY KEY);
--     INSERT INTO @AffectedJEs (JournalEntryID)
--         SELECT DISTINCT JournalEntryID FROM inserted
--         UNION
--         SELECT DISTINCT JournalEntryID FROM deleted;

--     -- SKIPPED: SQL Server IF EXISTS check

-- END;

-- NOTE: unrecognized batch type (UNKNOWN) — passed through as-is
-- SKIPPED: trigger (T-SQL CREATE OR ALTER TRIGGER; see migrations-pg/README.md)
-- CREATE OR ALTER TRIGGER "__mj_BizAppsAccounting".trg_JournalEntry_Immutability
-- ON "__mj_BizAppsAccounting"."JournalEntry"
-- AFTER UPDATE, DELETE
-- AS
-- BEGIN
--     SET NOCOUNT ON;

--     -- DELETE: block if any deleted row was locked
--     IF NOT EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted WHERE Status IN ('Batched','GLPosted'))
--     BEGIN
--         THROW 50003, 'JournalEntry cannot be deleted once Status is Batched or GLPosted. Use the reversal pattern (new Pending JE with ReversesJournalEntryID).', 1;
--     END;

--     -- UPDATE: block changes to frozen fields when previous Status was locked.
--     -- Allowed on a locked row: GLPostedAt, GLReferenceID, ReversedByJournalEntryID,
--     -- Status Batched→GLPosted, and the reversible unlock (Status Batched→Pending +
--     -- JournalEntryBatchID→NULL while the owning batch is Pending or Cancelled).
--     -- SKIPPED: SQL Server IF EXISTS check

--     -- Disallow regressing Status backwards on a locked row. Batched→Pending is permitted ONLY as the
--     -- reversible unlock (JournalEntryBatchID cleared, owning batch Pending or Cancelled); GLPosted never regresses.
--     -- SKIPPED: SQL Server IF EXISTS check
-- END;

-- NOTE: unrecognized batch type (UNKNOWN) — passed through as-is
-- SKIPPED: trigger (T-SQL CREATE OR ALTER TRIGGER; see migrations-pg/README.md)
-- CREATE OR ALTER TRIGGER "__mj_BizAppsAccounting".trg_JEL_Immutability
-- ON "__mj_BizAppsAccounting"."JournalEntryLine"
-- AFTER INSERT, UPDATE, DELETE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
--     DECLARE @LockedJEs TABLE (JournalEntryID UUID PRIMARY KEY);
--     INSERT INTO @LockedJEs (JournalEntryID)
--         SELECT DISTINCT je."ID"
--           FROM "__mj_BizAppsAccounting"."JournalEntry" je
--          WHERE je."ID" IN (SELECT JournalEntryID FROM inserted UNION SELECT JournalEntryID FROM deleted)
--            AND je."Status" IN ('Batched','GLPosted');

--     -- SKIPPED: SQL Server IF EXISTS check
-- END;

-- NOTE: unrecognized batch type (UNKNOWN) — passed through as-is
-- SKIPPED: trigger (T-SQL CREATE OR ALTER TRIGGER; see migrations-pg/README.md)
-- CREATE OR ALTER TRIGGER "__mj_BizAppsAccounting".trg_JEL_CompanyMatch
-- ON "__mj_BizAppsAccounting"."JournalEntryLine"
-- AFTER INSERT, UPDATE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
--     -- SKIPPED: SQL Server IF EXISTS check
-- END;

-- NOTE: unrecognized batch type (UNKNOWN) — passed through as-is
-- SKIPPED: trigger (T-SQL CREATE OR ALTER TRIGGER; see migrations-pg/README.md)
-- CREATE OR ALTER TRIGGER "__mj_BizAppsAccounting".trg_JE_CompanyMatch
-- ON "__mj_BizAppsAccounting"."JournalEntry"
-- AFTER UPDATE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
--     IF UPDATE(CompanyID) AND EXISTS (
--         SELECT 1
--         FROM inserted i
--         JOIN "__mj_BizAppsAccounting"."JournalEntryLine" jel ON jel."JournalEntryID" = i."ID"
--         JOIN "__mj_BizAppsAccounting"."GLAccount" gl ON gl."ID" = jel."GLAccountID"
--         WHERE gl."CompanyID" <> i."CompanyID"
--     )
--     BEGIN
--         THROW 50022, 'JournalEntry.CompanyID cannot change to a company that does not own every line''s GLAccount (single-company JE, plan D3).', 1;
--     END;
-- END;

-- NOTE: unrecognized batch type (UNKNOWN) — passed through as-is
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
--     -- Sent batch is not archived (it may still be posting in the ERP).
--     -- Pending -> Sent / Posted / Failed is refused by the entity only (tracked separately).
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

-- NOTE: unrecognized batch type (UNKNOWN) — passed through as-is
-- SKIPPED: trigger (T-SQL CREATE OR ALTER TRIGGER; see migrations-pg/README.md)
-- CREATE OR ALTER TRIGGER "__mj_BizAppsAccounting".trg_JournalEntryBatch_SummaryCoherence
-- ON "__mj_BizAppsAccounting"."JournalEntryBatch"
-- AFTER INSERT, UPDATE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
--     -- SKIPPED: SQL Server IF EXISTS check
-- END;

-- NOTE: unrecognized batch type (UNKNOWN) — passed through as-is
-- SKIPPED: trigger (T-SQL CREATE OR ALTER TRIGGER; see migrations-pg/README.md)
-- CREATE OR ALTER TRIGGER "__mj_BizAppsAccounting".trg_ACP_NoChains
-- ON "__mj_BizAppsAccounting"."AccountingCompanyProfile"
-- AFTER INSERT, UPDATE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
--     -- SKIPPED: SQL Server IF EXISTS check
-- END;

-- NOTE: unrecognized batch type (UNKNOWN) — passed through as-is
-- SKIPPED: trigger (T-SQL CREATE OR ALTER TRIGGER; see migrations-pg/README.md)
-- CREATE OR ALTER TRIGGER "__mj_BizAppsAccounting".trg_JE_ReversalConsistency
-- ON "__mj_BizAppsAccounting"."JournalEntry"
-- AFTER INSERT, UPDATE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
--     -- SKIPPED: SQL Server IF EXISTS check
-- END;

-- NOTE: unrecognized batch type (UNKNOWN) — passed through as-is
-- SKIPPED: trigger (T-SQL CREATE OR ALTER TRIGGER; see migrations-pg/README.md)
-- CREATE OR ALTER TRIGGER "__mj_BizAppsAccounting".trg_IAM_AccountIntegrity
-- ON "__mj_BizAppsAccounting"."IntercompanyAccountMatch"
-- AFTER INSERT, UPDATE
-- AS
-- BEGIN
--     SET NOCOUNT ON;

--     -- SKIPPED: SQL Server IF EXISTS check

--     -- SKIPPED: SQL Server IF EXISTS check

--     -- SKIPPED: SQL Server IF EXISTS check
-- END;

-- NOTE: unrecognized batch type (UNKNOWN) — passed through as-is
-- SKIPPED: trigger (T-SQL CREATE OR ALTER TRIGGER; see migrations-pg/README.md)
-- CREATE OR ALTER TRIGGER "__mj_BizAppsAccounting".trg_IAMD_DimensionValueBelongs
-- ON "__mj_BizAppsAccounting"."IntercompanyAccountMatchDimension"
-- AFTER INSERT, UPDATE
-- AS
-- BEGIN
--     SET NOCOUNT ON;
--     -- SKIPPED: SQL Server IF EXISTS check
-- END;
