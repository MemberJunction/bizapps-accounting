-- ============================================================================
-- MemberJunction PostgreSQL Migration
-- Counterpart of V202608062100__v0.1.x__ACP_form_layout.sql
-- ============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Schema
CREATE SCHEMA IF NOT EXISTS "__mj_BizAppsAccounting";
SET search_path TO "__mj_BizAppsAccounting", public;

SET standard_conforming_strings = on;

-- Surface the two REQUIRED mirrored fields (Name, Description) in the leading
-- "Accounting Profile" section on AccountingCompanyProfile, and pin the choice.
DO $$
DECLARE
    v_entity_id UUID;
BEGIN
    SELECT "ID" INTO v_entity_id
    FROM ${mjSchema}."Entity"
    WHERE "Name" = 'MJ_BizApps_Accounting: Accounting Company Profiles';

    IF v_entity_id IS NULL THEN
        RAISE NOTICE 'V202608062100: AccountingCompanyProfile entity metadata not present (bare/rebuilt database) — skipping the form-layout pin.';
        RETURN;
    END IF;

    UPDATE ${mjSchema}."EntityField"
       SET "Category" = 'Accounting Profile',
           "AutoUpdateCategory" = FALSE
     WHERE "EntityID" = v_entity_id
       AND "Name" IN ('Name', 'Description');
END $$;
