-- =============================================================================================
-- PostgreSQL counterpart of V202612211430__v7.2.x__Metadata_Sync.sql
-- =============================================================================================
-- Ships all metadata/ changes since v7.1.0:
--   1. 5 new Accounting compiled widgets (MJ: Components) from .bizapps-accounting-application.json.
--   2. Three PostgreSQL MJ: Query SQLs variants for Accounting stored queries (PR #582).
--
-- Fully idempotent: safe to run on fresh installs and upgrades from v7.1.x.
-- =============================================================================================

SET standard_conforming_strings = on;

-- 1. Accounting compiled widgets (MJ: Components)
DO $mj$
BEGIN
    IF EXISTS (SELECT 1 FROM ${mjSchema}."Application" WHERE "ID" = '08BC1CF8-7BBE-4798-A933-091BD87547BC') THEN
        INSERT INTO ${mjSchema}."Component" (
            "ID", "ApplicationID", "Name", "Namespace", "Version", "Title", "Description",
            "Type", "Status", "ApprovalStatus", "ExecutionMode", "DriverClass", "Icon",
            "Category", "SupportedSurfaces", "Specification"
        ) VALUES (
            '279BCC9A-65C9-4AC9-BC62-47BBD0FEFBB7', '08BC1CF8-7BBE-4798-A933-091BD87547BC', 'JournalEntryApprovalsQueueWidget', 'Accounting/Widgets', '1.0.0', 'Journal Entry Approvals', 'Pending manual and flagged journal entries awaiting review, ranked by anomaly risk and effective date.',
            'Widget', 'Published', 'Approved', 'Compiled', 'JournalEntryApprovalsQueueWidget', 'fa-solid fa-user-check',
            'Financials', 'home,dashboard,desktop-widget', '{"name":"JournalEntryApprovalsQueueWidget","namespace":"Accounting/Widgets","version":"1.0.0","title":"Journal Entry Approvals","description":"Pending manual and flagged journal entries awaiting review, ranked by anomaly risk and effective date.","type":"widget","driverClass":"JournalEntryApprovalsQueueWidget","defaultColSpan":6,"supportedSurfaces":["home","dashboard","desktop-widget"]}'
        ) ON CONFLICT ("ID") DO UPDATE SET
            "ApplicationID" = EXCLUDED."ApplicationID",
            "Name" = EXCLUDED."Name",
            "Namespace" = EXCLUDED."Namespace",
            "Version" = EXCLUDED."Version",
            "Title" = EXCLUDED."Title",
            "Description" = EXCLUDED."Description",
            "Type" = EXCLUDED."Type",
            "Status" = EXCLUDED."Status",
            "ApprovalStatus" = EXCLUDED."ApprovalStatus",
            "ExecutionMode" = EXCLUDED."ExecutionMode",
            "DriverClass" = EXCLUDED."DriverClass",
            "Icon" = EXCLUDED."Icon",
            "Category" = EXCLUDED."Category",
            "SupportedSurfaces" = EXCLUDED."SupportedSurfaces",
            "Specification" = EXCLUDED."Specification";

        INSERT INTO ${mjSchema}."Component" (
            "ID", "ApplicationID", "Name", "Namespace", "Version", "Title", "Description",
            "Type", "Status", "ApprovalStatus", "ExecutionMode", "DriverClass", "Icon",
            "Category", "SupportedSurfaces", "Specification"
        ) VALUES (
            'BF6ECC02-482F-4D04-B882-B8408BF8FF69', '08BC1CF8-7BBE-4798-A933-091BD87547BC', 'BatchDispatchStatusWidget', 'Accounting/Widgets', '1.0.0', 'Batch Dispatch Status', 'ERP batch dispatch pipeline counts, approved batches ready to send, and failed dispatch alerts.',
            'Widget', 'Published', 'Approved', 'Compiled', 'BatchDispatchStatusWidget', 'fa-solid fa-paper-plane',
            'Financials', 'home,dashboard,desktop-widget', '{"name":"BatchDispatchStatusWidget","namespace":"Accounting/Widgets","version":"1.0.0","title":"Batch Dispatch Status","description":"ERP batch dispatch pipeline counts, approved batches ready to send, and failed dispatch alerts.","type":"widget","driverClass":"BatchDispatchStatusWidget","defaultColSpan":6,"supportedSurfaces":["home","dashboard","desktop-widget"]}'
        ) ON CONFLICT ("ID") DO UPDATE SET
            "ApplicationID" = EXCLUDED."ApplicationID",
            "Name" = EXCLUDED."Name",
            "Namespace" = EXCLUDED."Namespace",
            "Version" = EXCLUDED."Version",
            "Title" = EXCLUDED."Title",
            "Description" = EXCLUDED."Description",
            "Type" = EXCLUDED."Type",
            "Status" = EXCLUDED."Status",
            "ApprovalStatus" = EXCLUDED."ApprovalStatus",
            "ExecutionMode" = EXCLUDED."ExecutionMode",
            "DriverClass" = EXCLUDED."DriverClass",
            "Icon" = EXCLUDED."Icon",
            "Category" = EXCLUDED."Category",
            "SupportedSurfaces" = EXCLUDED."SupportedSurfaces",
            "Specification" = EXCLUDED."Specification";

        INSERT INTO ${mjSchema}."Component" (
            "ID", "ApplicationID", "Name", "Namespace", "Version", "Title", "Description",
            "Type", "Status", "ApprovalStatus", "ExecutionMode", "DriverClass", "Icon",
            "Category", "SupportedSurfaces", "Specification"
        ) VALUES (
            'CDA12BE4-5DB1-4ABD-9DA2-E66D92BA8254', '08BC1CF8-7BBE-4798-A933-091BD87547BC', 'ChartOfAccountsSummaryWidget', 'Accounting/Widgets', '1.0.0', 'Chart of Accounts Summary', 'Active GL account counts, control accounts, and distribution across Asset, Liability, Equity, Revenue, and Expense.',
            'Widget', 'Published', 'Approved', 'Compiled', 'ChartOfAccountsSummaryWidget', 'fa-solid fa-sitemap',
            'Financials', 'home,dashboard,desktop-widget', '{"name":"ChartOfAccountsSummaryWidget","namespace":"Accounting/Widgets","version":"1.0.0","title":"Chart of Accounts Summary","description":"Active GL account counts, control accounts, and distribution across Asset, Liability, Equity, Revenue, and Expense.","type":"widget","driverClass":"ChartOfAccountsSummaryWidget","defaultColSpan":6,"supportedSurfaces":["home","dashboard","desktop-widget"]}'
        ) ON CONFLICT ("ID") DO UPDATE SET
            "ApplicationID" = EXCLUDED."ApplicationID",
            "Name" = EXCLUDED."Name",
            "Namespace" = EXCLUDED."Namespace",
            "Version" = EXCLUDED."Version",
            "Title" = EXCLUDED."Title",
            "Description" = EXCLUDED."Description",
            "Type" = EXCLUDED."Type",
            "Status" = EXCLUDED."Status",
            "ApprovalStatus" = EXCLUDED."ApprovalStatus",
            "ExecutionMode" = EXCLUDED."ExecutionMode",
            "DriverClass" = EXCLUDED."DriverClass",
            "Icon" = EXCLUDED."Icon",
            "Category" = EXCLUDED."Category",
            "SupportedSurfaces" = EXCLUDED."SupportedSurfaces",
            "Specification" = EXCLUDED."Specification";

        INSERT INTO ${mjSchema}."Component" (
            "ID", "ApplicationID", "Name", "Namespace", "Version", "Title", "Description",
            "Type", "Status", "ApprovalStatus", "ExecutionMode", "DriverClass", "Icon",
            "Category", "SupportedSurfaces", "Specification"
        ) VALUES (
            '21032C68-9609-44C8-A3C0-3681B315A814', '08BC1CF8-7BBE-4798-A933-091BD87547BC', 'RecentJournalEntryBatchesWidget', 'Accounting/Widgets', '1.0.0', 'Recent Journal Entry Batches', 'Latest journal entry batches with posting dates, entry counts, ERP targets, and debit/credit balance checks.',
            'Widget', 'Published', 'Approved', 'Compiled', 'RecentJournalEntryBatchesWidget', 'fa-solid fa-layer-group',
            'Financials', 'home,dashboard,desktop-widget', '{"name":"RecentJournalEntryBatchesWidget","namespace":"Accounting/Widgets","version":"1.0.0","title":"Recent Journal Entry Batches","description":"Latest journal entry batches with posting dates, entry counts, ERP targets, and debit/credit balance checks.","type":"widget","driverClass":"RecentJournalEntryBatchesWidget","defaultColSpan":6,"supportedSurfaces":["home","dashboard","desktop-widget"]}'
        ) ON CONFLICT ("ID") DO UPDATE SET
            "ApplicationID" = EXCLUDED."ApplicationID",
            "Name" = EXCLUDED."Name",
            "Namespace" = EXCLUDED."Namespace",
            "Version" = EXCLUDED."Version",
            "Title" = EXCLUDED."Title",
            "Description" = EXCLUDED."Description",
            "Type" = EXCLUDED."Type",
            "Status" = EXCLUDED."Status",
            "ApprovalStatus" = EXCLUDED."ApprovalStatus",
            "ExecutionMode" = EXCLUDED."ExecutionMode",
            "DriverClass" = EXCLUDED."DriverClass",
            "Icon" = EXCLUDED."Icon",
            "Category" = EXCLUDED."Category",
            "SupportedSurfaces" = EXCLUDED."SupportedSurfaces",
            "Specification" = EXCLUDED."Specification";

        INSERT INTO ${mjSchema}."Component" (
            "ID", "ApplicationID", "Name", "Namespace", "Version", "Title", "Description",
            "Type", "Status", "ApprovalStatus", "ExecutionMode", "DriverClass", "Icon",
            "Category", "SupportedSurfaces", "Specification"
        ) VALUES (
            '72DEBF11-E4E6-4160-A10E-9ED4B1733E3D', '08BC1CF8-7BBE-4798-A933-091BD87547BC', 'FinanceExceptionsQueueWidget', 'Accounting/Widgets', '1.0.0', 'Finance Exceptions', 'Open and reviewed finance exceptions with monetary exposure and click-through to resolve.',
            'Widget', 'Published', 'Approved', 'Compiled', 'FinanceExceptionsQueueWidget', 'fa-solid fa-triangle-exclamation',
            'Financials', 'home,dashboard,desktop-widget', '{"name":"FinanceExceptionsQueueWidget","namespace":"Accounting/Widgets","version":"1.0.0","title":"Finance Exceptions","description":"Open and reviewed finance exceptions with monetary exposure and click-through to resolve.","type":"widget","driverClass":"FinanceExceptionsQueueWidget","defaultColSpan":6,"supportedSurfaces":["home","dashboard","desktop-widget"]}'
        ) ON CONFLICT ("ID") DO UPDATE SET
            "ApplicationID" = EXCLUDED."ApplicationID",
            "Name" = EXCLUDED."Name",
            "Namespace" = EXCLUDED."Namespace",
            "Version" = EXCLUDED."Version",
            "Title" = EXCLUDED."Title",
            "Description" = EXCLUDED."Description",
            "Type" = EXCLUDED."Type",
            "Status" = EXCLUDED."Status",
            "ApprovalStatus" = EXCLUDED."ApprovalStatus",
            "ExecutionMode" = EXCLUDED."ExecutionMode",
            "DriverClass" = EXCLUDED."DriverClass",
            "Icon" = EXCLUDED."Icon",
            "Category" = EXCLUDED."Category",
            "SupportedSurfaces" = EXCLUDED."SupportedSurfaces",
            "Specification" = EXCLUDED."Specification";

    END IF;
END $mj$;

-- 2. PostgreSQL stored query variants (MJ: Query SQLs)
DO $mj$
DECLARE
    v_pg_dialect_id UUID;
BEGIN
    SELECT "ID" INTO v_pg_dialect_id FROM ${mjSchema}."SQLDialect" WHERE "PlatformKey" = 'postgresql' LIMIT 1;
    IF v_pg_dialect_id IS NOT NULL THEN
        -- Finance Exceptions Cleared
        IF EXISTS (SELECT 1 FROM ${mjSchema}."Query" WHERE "ID" = 'A4884796-443D-49BB-915B-B94DF79EEA0C') THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."QuerySQL" WHERE "ID" = '39DDD3EA-49E1-4F57-992C-5200443A76BE' OR ("QueryID" = 'A4884796-443D-49BB-915B-B94DF79EEA0C' AND "SQLDialectID" = v_pg_dialect_id)) THEN
                UPDATE ${mjSchema}."QuerySQL"
                SET "SQL" = '-- Every cleared finance exception, newest first: the monthly list of clearing decisions
-- (golive #320 §4). ReviewedMonth is the first day of the month the exception was cleared in,
-- in UTC; filter on it for one month''s list. SourceCreatedByUser names the source record''s
-- creator (the system user for a record a job created); CreatorUnresolved marks one whose
-- creator had no linked login.
SELECT
    DATE_TRUNC(''month'', fe."ReviewedAt" AT TIME ZONE ''UTC'')::date AS "ReviewedMonth",
    fe."CompanyID",
    fe."Company",
    fet."Code" AS "TypeCode",
    fe."FinanceExceptionType",
    fe."Status" AS "Outcome",
    fe."ReviewedAt",
    fe."ReviewedByUserID",
    fe."ReviewedByUser",
    fe."ReviewNote",
    fe."SourceCreatedByUserID",
    fe."SourceCreatedByUser",
    fe."CreatorUnresolved",
    fe."ExceptionDate",
    fe."Amount",
    fe."Summary",
    fe."SourceEntity",
    fe."SourceRecordID",
    fe."ID" AS "FinanceExceptionID"
FROM __mj_bizappsaccounting."vwFinanceExceptions" fe
INNER JOIN __mj_bizappsaccounting."FinanceExceptionType" fet
    ON fet."ID" = fe."FinanceExceptionTypeID"
WHERE fe."Status" <> ''Open''
ORDER BY
    fe."ReviewedAt" DESC;'
                WHERE "ID" = '39DDD3EA-49E1-4F57-992C-5200443A76BE' OR ("QueryID" = 'A4884796-443D-49BB-915B-B94DF79EEA0C' AND "SQLDialectID" = v_pg_dialect_id);
            ELSE
                INSERT INTO ${mjSchema}."QuerySQL" ("ID", "QueryID", "SQLDialectID", "SQL")
                VALUES ('39DDD3EA-49E1-4F57-992C-5200443A76BE', 'A4884796-443D-49BB-915B-B94DF79EEA0C', v_pg_dialect_id, '-- Every cleared finance exception, newest first: the monthly list of clearing decisions
-- (golive #320 §4). ReviewedMonth is the first day of the month the exception was cleared in,
-- in UTC; filter on it for one month''s list. SourceCreatedByUser names the source record''s
-- creator (the system user for a record a job created); CreatorUnresolved marks one whose
-- creator had no linked login.
SELECT
    DATE_TRUNC(''month'', fe."ReviewedAt" AT TIME ZONE ''UTC'')::date AS "ReviewedMonth",
    fe."CompanyID",
    fe."Company",
    fet."Code" AS "TypeCode",
    fe."FinanceExceptionType",
    fe."Status" AS "Outcome",
    fe."ReviewedAt",
    fe."ReviewedByUserID",
    fe."ReviewedByUser",
    fe."ReviewNote",
    fe."SourceCreatedByUserID",
    fe."SourceCreatedByUser",
    fe."CreatorUnresolved",
    fe."ExceptionDate",
    fe."Amount",
    fe."Summary",
    fe."SourceEntity",
    fe."SourceRecordID",
    fe."ID" AS "FinanceExceptionID"
FROM __mj_bizappsaccounting."vwFinanceExceptions" fe
INNER JOIN __mj_bizappsaccounting."FinanceExceptionType" fet
    ON fet."ID" = fe."FinanceExceptionTypeID"
WHERE fe."Status" <> ''Open''
ORDER BY
    fe."ReviewedAt" DESC;');
            END IF;
        END IF;
        -- Finance Exceptions Ready To Close
        IF EXISTS (SELECT 1 FROM ${mjSchema}."Query" WHERE "ID" = 'D9AC1C70-41B2-4CD4-8E12-35443312B0E3') THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."QuerySQL" WHERE "ID" = 'B9D05AAC-DA51-42F9-AB1F-F36F1BE296C7' OR ("QueryID" = 'D9AC1C70-41B2-4CD4-8E12-35443312B0E3' AND "SQLDialectID" = v_pg_dialect_id)) THEN
                UPDATE ${mjSchema}."QuerySQL"
                SET "SQL" = '-- Month-end readiness from the finance exception list.
-- One row per company and month (the first day of the ExceptionDate''s month) that has any
-- exception. A month is ready to close when it has no Open exceptions: IsReadyToClose = true,
-- or no row at all.
SELECT
    fe."CompanyID",
    fe."Company",
    DATE_TRUNC(''month'', fe."ExceptionDate")::date AS "ExceptionMonth",
    CAST(SUM(CASE WHEN fe."Status" = ''Open'' THEN 1 ELSE 0 END) AS INTEGER) AS "OpenCount",
    SUM(CASE WHEN fe."Status" = ''Open'' THEN COALESCE(fe."Amount", 0) ELSE 0 END) AS "OpenAmount",
    CAST(SUM(CASE WHEN fe."Status" <> ''Open'' THEN 1 ELSE 0 END) AS INTEGER) AS "ClearedCount",
    CASE WHEN SUM(CASE WHEN fe."Status" = ''Open'' THEN 1 ELSE 0 END) = 0 THEN TRUE ELSE FALSE END AS "IsReadyToClose"
FROM __mj_bizappsaccounting."vwFinanceExceptions" fe
GROUP BY
    fe."CompanyID",
    fe."Company",
    DATE_TRUNC(''month'', fe."ExceptionDate")::date
ORDER BY
    "ExceptionMonth" DESC,
    fe."Company";'
                WHERE "ID" = 'B9D05AAC-DA51-42F9-AB1F-F36F1BE296C7' OR ("QueryID" = 'D9AC1C70-41B2-4CD4-8E12-35443312B0E3' AND "SQLDialectID" = v_pg_dialect_id);
            ELSE
                INSERT INTO ${mjSchema}."QuerySQL" ("ID", "QueryID", "SQLDialectID", "SQL")
                VALUES ('B9D05AAC-DA51-42F9-AB1F-F36F1BE296C7', 'D9AC1C70-41B2-4CD4-8E12-35443312B0E3', v_pg_dialect_id, '-- Month-end readiness from the finance exception list.
-- One row per company and month (the first day of the ExceptionDate''s month) that has any
-- exception. A month is ready to close when it has no Open exceptions: IsReadyToClose = true,
-- or no row at all.
SELECT
    fe."CompanyID",
    fe."Company",
    DATE_TRUNC(''month'', fe."ExceptionDate")::date AS "ExceptionMonth",
    CAST(SUM(CASE WHEN fe."Status" = ''Open'' THEN 1 ELSE 0 END) AS INTEGER) AS "OpenCount",
    SUM(CASE WHEN fe."Status" = ''Open'' THEN COALESCE(fe."Amount", 0) ELSE 0 END) AS "OpenAmount",
    CAST(SUM(CASE WHEN fe."Status" <> ''Open'' THEN 1 ELSE 0 END) AS INTEGER) AS "ClearedCount",
    CASE WHEN SUM(CASE WHEN fe."Status" = ''Open'' THEN 1 ELSE 0 END) = 0 THEN TRUE ELSE FALSE END AS "IsReadyToClose"
FROM __mj_bizappsaccounting."vwFinanceExceptions" fe
GROUP BY
    fe."CompanyID",
    fe."Company",
    DATE_TRUNC(''month'', fe."ExceptionDate")::date
ORDER BY
    "ExceptionMonth" DESC,
    fe."Company";');
            END IF;
        END IF;
        -- Journal Entries Held Back By Posting Start Date
        IF EXISTS (SELECT 1 FROM ${mjSchema}."Query" WHERE "ID" = '5DF477D8-D037-4EF7-8A6A-AB3C0FB93B05') THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."QuerySQL" WHERE "ID" = '19758414-2467-4F88-B214-CE110A432A59' OR ("QueryID" = '5DF477D8-D037-4EF7-8A6A-AB3C0FB93B05' AND "SQLDialectID" = v_pg_dialect_id)) THEN
                UPDATE ${mjSchema}."QuerySQL"
                SET "SQL" = '-- Journal entries held back by their company''s PostingStartDate.
-- Every batch build, preview and sweep selects Pending, non-summary entries dated on or after the
-- company''s PostingStartDate, so the entries listed here never enter a batch. One row per entry
-- line, so finance can reconcile them by account against what was booked directly in the ERP.
-- An entry with no lines yet still appears once, with the line columns empty.
SELECT
    je."CompanyID",
    je."Company",
    acp."PostingStartDate",
    je."EntryNumber",
    je."EffectiveDate",
    je."EntryType",
    je."Description" AS "EntryDescription",
    jel."LineNumber",
    ga."Code" AS "GLAccountCode",
    ga."Name" AS "GLAccountName",
    jel."DebitAmount",
    jel."CreditAmount",
    jel."Description" AS "LineDescription",
    je."ID" AS "JournalEntryID"
FROM __mj_bizappsaccounting."vwJournalEntries" je
INNER JOIN __mj_bizappsaccounting."AccountingCompanyProfile" acp
    ON acp."ID" = je."CompanyID"
INNER JOIN __mj_bizappsaccounting."JournalEntryType" jet
    ON jet."ID" = je."EntryTypeID"
LEFT JOIN __mj_bizappsaccounting."JournalEntryLine" jel
    ON jel."JournalEntryID" = je."ID"
LEFT JOIN __mj_bizappsaccounting."GLAccount" ga
    ON ga."ID" = jel."GLAccountID"
WHERE je."Status" = ''Pending''
    AND jet."IsJournalEntryBatchSummary" = FALSE
    AND acp."PostingStartDate" IS NOT NULL
    AND je."EffectiveDate" < acp."PostingStartDate"
ORDER BY
    je."Company",
    je."EffectiveDate",
    je."EntryNumber",
    jel."LineNumber";'
                WHERE "ID" = '19758414-2467-4F88-B214-CE110A432A59' OR ("QueryID" = '5DF477D8-D037-4EF7-8A6A-AB3C0FB93B05' AND "SQLDialectID" = v_pg_dialect_id);
            ELSE
                INSERT INTO ${mjSchema}."QuerySQL" ("ID", "QueryID", "SQLDialectID", "SQL")
                VALUES ('19758414-2467-4F88-B214-CE110A432A59', '5DF477D8-D037-4EF7-8A6A-AB3C0FB93B05', v_pg_dialect_id, '-- Journal entries held back by their company''s PostingStartDate.
-- Every batch build, preview and sweep selects Pending, non-summary entries dated on or after the
-- company''s PostingStartDate, so the entries listed here never enter a batch. One row per entry
-- line, so finance can reconcile them by account against what was booked directly in the ERP.
-- An entry with no lines yet still appears once, with the line columns empty.
SELECT
    je."CompanyID",
    je."Company",
    acp."PostingStartDate",
    je."EntryNumber",
    je."EffectiveDate",
    je."EntryType",
    je."Description" AS "EntryDescription",
    jel."LineNumber",
    ga."Code" AS "GLAccountCode",
    ga."Name" AS "GLAccountName",
    jel."DebitAmount",
    jel."CreditAmount",
    jel."Description" AS "LineDescription",
    je."ID" AS "JournalEntryID"
FROM __mj_bizappsaccounting."vwJournalEntries" je
INNER JOIN __mj_bizappsaccounting."AccountingCompanyProfile" acp
    ON acp."ID" = je."CompanyID"
INNER JOIN __mj_bizappsaccounting."JournalEntryType" jet
    ON jet."ID" = je."EntryTypeID"
LEFT JOIN __mj_bizappsaccounting."JournalEntryLine" jel
    ON jel."JournalEntryID" = je."ID"
LEFT JOIN __mj_bizappsaccounting."GLAccount" ga
    ON ga."ID" = jel."GLAccountID"
WHERE je."Status" = ''Pending''
    AND jet."IsJournalEntryBatchSummary" = FALSE
    AND acp."PostingStartDate" IS NOT NULL
    AND je."EffectiveDate" < acp."PostingStartDate"
ORDER BY
    je."Company",
    je."EffectiveDate",
    je."EntryNumber",
    jel."LineNumber";');
            END IF;
        END IF;
    END IF;
END $mj$;
