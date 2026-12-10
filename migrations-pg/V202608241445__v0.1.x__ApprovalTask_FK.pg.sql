-- ============================================================================
-- MemberJunction PostgreSQL Migration
-- Counterpart of V202608241445__v0.1.x__ApprovalTask_FK.sql
-- Hand-authored/normalized: idempotent FK guard and lowercase __mj_bizappsaccounting
-- / __mj_bizappstasks schema references for PostgreSQL 17.
-- ============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Schema
CREATE SCHEMA IF NOT EXISTS __mj_bizappsaccounting;
SET search_path TO __mj_bizappsaccounting, public;

SET standard_conforming_strings = on;

-- ===================== DDL: Foreign Keys =====================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'FK_JournalEntryBatch_ApprovalTask'
          AND conrelid = '__mj_bizappsaccounting."JournalEntryBatch"'::regclass
    ) THEN
        ALTER TABLE __mj_bizappsaccounting."JournalEntryBatch"
        ADD CONSTRAINT "FK_JournalEntryBatch_ApprovalTask"
        FOREIGN KEY ("ApprovalTaskID") REFERENCES __mj_BizAppsTasks."Task"("ID");
    END IF;
END $$;
