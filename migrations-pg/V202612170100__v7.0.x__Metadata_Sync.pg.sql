-- =============================================================================================
-- PostgreSQL counterpart of V202612170100__v7.0.x__Metadata_Sync.sql
-- =============================================================================================
-- Ships all metadata changes since v1.1.0:
--   1. Application `Accounting` (DefaultForNewUser=FALSE, DefaultSequence=540) +
--      Component `AccountingPeriodHealthWidget` (5A73B1F3-F003-412D-931C-130CE50E7C7D).
--   2. Disable schema application `__mj_BizAppsAccounting`.
--   3. Chief of Staff AI Skill `Accounting & Subledger` (FF33EF7B-22BB-4053-BFA3-60B503CA6DFB),
--      AIAgentSkill link to Chief of Staff, and AISkillAction links (Get Records / Get Record).
--   4. EntityField `ParentAccountingCompanyID` Hierarchy closure configuration.
--   5. EntityAccessPolicy (17 rows), RowLevelSecurityFilter (13 rows with lowercase PG PlatformVariants),
--      and UI EntityPermission ReadRLSFilterID bindings (13 entities).
--
-- All statements are idempotent and safe to re-run.
-- =============================================================================================

-- 1. Update Application 'Accounting' defaults
UPDATE ${mjSchema}."Application"
SET "DefaultForNewUser" = FALSE,
    "DefaultSequence" = 540
WHERE "ID" = '08BC1CF8-7BBE-4798-A933-091BD87547BC';

-- 2. Upsert Component 'AccountingPeriodHealthWidget'
INSERT INTO ${mjSchema}."Component" (
    "ID", "ApplicationID", "Name", "Namespace", "Version", "Title", "Description",
    "Type", "Status", "ApprovalStatus", "ExecutionMode", "DriverClass", "Icon",
    "Category", "SupportedSurfaces", "Specification"
) VALUES (
    '5A73B1F3-F003-412D-931C-130CE50E7C7D', '08BC1CF8-7BBE-4798-A933-091BD87547BC', 'AccountingPeriodHealthWidget', 'Accounting/Widgets', '1.0.0', 'Accounting Period Health', 'Open and closing fiscal period health, books-closed cutoff status, and pending/posted ledger balances.',
    'Widget', 'Published', 'Approved', 'Compiled', 'AccountingPeriodHealthWidget', 'fa-solid fa-calendar-check',
    'Financials', 'home,dashboard,desktop-widget', '{"name":"AccountingPeriodHealthWidget","namespace":"Accounting/Widgets","version":"1.0.0","title":"Accounting Period Health","description":"Open and closing fiscal period health, books-closed cutoff status, and pending/posted ledger balances.","type":"widget","driverClass":"AccountingPeriodHealthWidget","defaultColSpan":6,"supportedSurfaces":["home","dashboard","desktop-widget"]}'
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

-- 3. Disable schema application '__mj_BizAppsAccounting'
UPDATE ${mjSchema}."Application"
SET "Status" = 'Disabled',
    "DefaultForNewUser" = FALSE
WHERE "Name" = '__mj_BizAppsAccounting';

-- 4. Upsert Chief of Staff AI Skill 'Accounting & Subledger' and links
DO $mj$
DECLARE
    v_system_user_id UUID;
    v_cos_agent_id UUID;
    v_action_id UUID;
BEGIN
    SELECT "ID" INTO v_system_user_id FROM ${mjSchema}."User" WHERE "Name" = 'System' LIMIT 1;
    IF v_system_user_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."AISkill" (
            "ID", "Name", "Description", "Instructions", "Status", "ActivationMode", "Category", "IconClass", "CreatedByUserID"
        ) VALUES (
            'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB', 'Accounting & Subledger', 'Inspect AR subledger journal entries, GL accounts, dimensions, posting batches, open finance exceptions, tax liabilities, and accounting company close controls through RunView with per-user RLS scoping. Installed by the BizApps Accounting app.', '# Accounting & Subledger Skill

**BizApps Accounting** is installed in this environment. It is the AR subsidiary ledger of record and balanced journal-entry primitive (GL accounts, dimensions, multi-currency journal entries, ERP posting batches, tax liabilities, and finance exceptions). It is **not** a standalone general ledger — approved journal-entry batches post outward to the company''s ERP (Business Central, QuickBooks, NetSuite, Sage, Xero).

Use this skill whenever the user asks about pending or posted journal entries, GL batch readiness, ERP dispatch failures, open finance exceptions, chart of accounts / dimensions, close cutoff dates (`BooksClosedThroughDate`), tax liabilities, or anomaly-flagged entries.

## Core Data Access & RLS Rules

- **Always read through `RunView` — never raw SQL.** Row-Level Security (RLS) and entity permissions enforce which companies (`CompanyID`) and financial entities the calling user is authorized to inspect.
- **Fast read path for Chief of Staff briefings:** Invoke the **`Get Records`** tool (bound to this skill) directly with `EntityName`, `ExtraFilter`, and `OrderBy` against `MJ_BizApps_Accounting: Accounting Company Profiles`, `MJ_BizApps_Accounting: Finance Exceptions`, `MJ_BizApps_Accounting: Journal Entry Batches`, `MJ_BizApps_Accounting: Journal Entries`, `MJ_BizApps_Accounting: Journal Entry Lines`, `MJ_BizApps_Accounting: GL Accounts`, and `MJ_BizApps_Accounting: Tax Liabilities` to answer finance questions immediately without delegating to SQL query builders or pausing for confirmation.
- **Keep financial writes under explicit operator approval:** Do not autonomously post, approve, or dispatch batches to an external ERP (`Build Journal Entry Batches`, `Dispatch Approved Journal Entry Batches`, `Run ERP Sync`). Summarize what is pending or failed and direct the user to approve/dispatch through Accounting or confirm explicitly if an authorized operator requests action.
- **Check `BooksClosedThroughDate` and `PostingStartDate`** on `MJ_BizApps_Accounting: Accounting Company Profiles` whenever explaining why an entry is held back or requires a period adjustment.
- **Multi-currency accuracy:** `DebitAmount` / `CreditAmount` on `MJ_BizApps_Accounting: Journal Entry Lines` are in the company''s `FunctionalCurrencyCode`; original transaction amounts live in `OriginalCurrencyCode`, `OriginalDebitAmount`, `OriginalCreditAmount`, and `ExchangeRateUsed`.

## Main Entities & Key Fields

| Entity | Purpose | Key Fields & Statuses |
| --- | --- | --- |
| `MJ_BizApps_Accounting: Accounting Company Profiles` | Legal/operating entity accounting settings and close controls | `CompanyCode`, `EntityType`, `FunctionalCurrencyCode`, `ReportingCurrencyCode`, `FiscalYearStartMonth`, `PostingStartDate`, `BooksClosedThroughDate`, `ApprovalCFOUserID`, `ManualJournalEntryApprovalThreshold`, `IsActive` |
| `MJ_BizApps_Accounting: GL Accounts` | Chart of accounts per company (synced from ERP or seeded) | `CompanyID`, `Code`, `Name`, `AccountType` (`''Asset''` \| `''Liability''` \| `''Equity''` \| `''Revenue''` \| `''Expense''`), `ParentGLAccountID`, `IsControlAccount`, `ExternalSystem`, `ExternalAccountID`, `IsActive` |
| `MJ_BizApps_Accounting: GL Account Roles` & `MJ_BizApps_Accounting: GL Account Links` | Role-based mappings from business records (products, banks, companies) to GL accounts | `GLAccountID`, `GLAccountRoleID`, `EntityID`, `RecordID`, `Status` (`''Active''` \| `''Pending''` \| `''Disabled''`) |
| `MJ_BizApps_Accounting: Journal Entries` | Balanced subledger journal entries (order/payment/rev-rec/manual) | `EntryNumber`, `CompanyID`, `EffectiveDate`, `EntryTypeID`, `Status` (`''Pending''` \| `''Batched''` \| `''GLPosted''`), `Description`, `LinkedEntityID`, `LinkedRecordID`, `JournalEntryBatchID`, `ReversesJournalEntryID`, `GLPostedAt`, `PredictedAnomalyRiskBand` (`''Low''` \| `''Medium''` \| `''High''` \| `''Critical''`), `ApprovalLevel` (`''Standard''` \| `''CFO''`) |
| `MJ_BizApps_Accounting: Journal Entry Lines` | Debit/credit lines belonging to a journal entry (with optional `Journal Entry Line Dimensions`) | `JournalEntryID`, `LineNumber`, `GLAccountID`, `DebitAmount`, `CreditAmount`, `OriginalCurrencyCode`, `OriginalDebitAmount`, `OriginalCreditAmount`, `ExchangeRateUsed`, `Description` |
| `MJ_BizApps_Accounting: Journal Entry Batches` | Single-company netted GL posting batches queued for ERP dispatch | `JournalEntryBatchNumber`, `CompanyID`, `PostingDate`, `TargetSystem` (`''BusinessCentral''` \| `''QuickBooks''` \| `''NetSuite''` \| `''Sage''` \| `''Xero''` \| `''Other''`), `Status` (`''Pending''` \| `''Approved''` \| `''Sent''` \| `''Posted''` \| `''Failed''` \| `''Cancelled''` \| `''Archived''`), `TotalEntries`, `TotalDebits`, `TotalCredits`, `ApprovedAt`, `SentAt`, `PostedAt`, `ErrorMessage`, `ApprovalTaskID` |
| `MJ_BizApps_Accounting: Dimensions` & `MJ_BizApps_Accounting: Dimension Values` | Analytical dimensions (department, class, location, project) | `Code`, `Name`, `DimensionID`, `ParentDimensionValueID`, `EffectiveFrom`, `EffectiveTo`, `IsActive` |
| `MJ_BizApps_Accounting: Finance Exceptions` | Actionable accounting/billing exceptions surfaced for finance review | `FinanceExceptionTypeID`, `CompanyID`, `SourceEntityID`, `SourceRecordID`, `Amount`, `ExceptionDate`, `Summary`, `Status` (`''Open''` \| `''Reviewed''` \| `''Corrected''`), `ReviewedByUserID`, `ReviewedAt`, `ReviewNote` |
| `MJ_BizApps_Accounting: Tax Liabilities` | Accrued vs remitted sales/indirect tax obligations per jurisdiction | `CompanyID`, `TaxAuthorityID`, `TaxJurisdictionID`, `AccruedAmount`, `RemittedAmount`, `Status` (`''Open''` \| `''Filed''` \| `''PartiallyPaid''` \| `''Paid''`), `DueDate`, `FilingFrequency` |
| `MJ_BizApps_Accounting: Currencies` & `MJ_BizApps_Accounting: Currency Spot Rates` | Supported currencies and FX spot rates | `Code`, `Name`, `Symbol`, `DecimalPlaces`, `IsActive` |

## Common Chief of Staff Workflows

1. **"What needs finance attention today?" / Close readiness check**
   - Query `MJ_BizApps_Accounting: Finance Exceptions` where `Status = ''Open''` ordered by `ExceptionDate ASC` (group by `Company` and `FinanceExceptionType`).
   - Query `MJ_BizApps_Accounting: Journal Entry Batches` where `Status IN (''Pending'', ''Approved'', ''Failed'')` to highlight batches awaiting approval, queued for ERP dispatch, or stuck with `ErrorMessage`.
   - Query `MJ_BizApps_Accounting: Journal Entries` where `PredictedAnomalyRiskBand IN (''High'', ''Critical'')` and `Status != ''GLPosted''` to surface flagged entries before close.
2. **"Why hasn''t entry X posted to the ERP yet?"**
   - Read the `MJ_BizApps_Accounting: Journal Entries` row and its `CompanyID`''s `Accounting Company Profiles` (`PostingStartDate`, `BooksClosedThroughDate`), plus its linked `Journal Entry Batch` (`Status`, `ApprovalTaskID`, `ErrorMessage`).
3. **"What tax liabilities are coming due?"**
   - Query `MJ_BizApps_Accounting: Tax Liabilities` where `Status IN (''Open'', ''PartiallyPaid'', ''Filed'')` ordered by `DueDate ASC`, reporting `AccruedAmount`, `RemittedAmount`, and remaining balance (`AccruedAmount - RemittedAmount`).
4. **"Break down journal entry X by GL account and dimensions"**
   - Query `MJ_BizApps_Accounting: Journal Entry Lines` filtered by `JournalEntryID` (and `MJ_BizApps_Accounting: Journal Entry Line Dimensions` when dimensions are requested), confirming debits equal credits and citing functional vs original currency.
',
            'Active', 'Auto', 'Finance', 'fa-solid fa-file-invoice-dollar', v_system_user_id
        ) ON CONFLICT ("ID") DO UPDATE SET
            "Name" = EXCLUDED."Name",
            "Description" = EXCLUDED."Description",
            "Instructions" = EXCLUDED."Instructions",
            "Status" = EXCLUDED."Status",
            "ActivationMode" = EXCLUDED."ActivationMode",
            "Category" = EXCLUDED."Category",
            "IconClass" = EXCLUDED."IconClass";

        SELECT "ID" INTO v_cos_agent_id FROM ${mjSchema}."AIAgent" WHERE "Name" = 'Chief of Staff' LIMIT 1;
        IF v_cos_agent_id IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."AIAgentSkill" WHERE "ID" = '39D8A7FC-A3C5-4725-9DC1-A50086EF6E89' OR ("AgentID" = v_cos_agent_id AND "SkillID" = 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB')) THEN
                UPDATE ${mjSchema}."AIAgentSkill" SET "Status" = 'Active' WHERE "ID" = '39D8A7FC-A3C5-4725-9DC1-A50086EF6E89' OR ("AgentID" = v_cos_agent_id AND "SkillID" = 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB');
            ELSE
                INSERT INTO ${mjSchema}."AIAgentSkill" ("ID", "AgentID", "SkillID", "Status") VALUES ('39D8A7FC-A3C5-4725-9DC1-A50086EF6E89', v_cos_agent_id, 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB', 'Active');
            END IF;
        END IF;

        SELECT "ID" INTO v_action_id FROM ${mjSchema}."Action" WHERE "Name" = 'Get Records' LIMIT 1;
        IF v_action_id IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."AISkillAction" WHERE "ID" = 'A1C03E10-7D24-4B8F-91A2-4E6B8D3F0101' OR ("SkillID" = 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB' AND "ActionID" = v_action_id)) THEN
                UPDATE ${mjSchema}."AISkillAction" SET "Role" = 'Tool', "ExposeToModel" = TRUE WHERE "ID" = 'A1C03E10-7D24-4B8F-91A2-4E6B8D3F0101' OR ("SkillID" = 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB' AND "ActionID" = v_action_id);
            ELSE
                INSERT INTO ${mjSchema}."AISkillAction" ("ID", "SkillID", "ActionID", "Role", "ExposeToModel") VALUES ('A1C03E10-7D24-4B8F-91A2-4E6B8D3F0101', 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB', v_action_id, 'Tool', TRUE);
            END IF;
        END IF;

        SELECT "ID" INTO v_action_id FROM ${mjSchema}."Action" WHERE "Name" = 'Get Record' LIMIT 1;
        IF v_action_id IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."AISkillAction" WHERE "ID" = 'A1C03E10-7D24-4B8F-91A2-4E6B8D3F0102' OR ("SkillID" = 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB' AND "ActionID" = v_action_id)) THEN
                UPDATE ${mjSchema}."AISkillAction" SET "Role" = 'Tool', "ExposeToModel" = TRUE WHERE "ID" = 'A1C03E10-7D24-4B8F-91A2-4E6B8D3F0102' OR ("SkillID" = 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB' AND "ActionID" = v_action_id);
            ELSE
                INSERT INTO ${mjSchema}."AISkillAction" ("ID", "SkillID", "ActionID", "Role", "ExposeToModel") VALUES ('A1C03E10-7D24-4B8F-91A2-4E6B8D3F0102', 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB', v_action_id, 'Tool', TRUE);
            END IF;
        END IF;
    END IF;
END $mj$;

-- 5. Set ParentAccountingCompanyID Hierarchy closure configuration
UPDATE ${mjSchema}."EntityField" AS ef
SET "Configuration" = '{"Hierarchy":{"IsHierarchy":true,"MaintainClosure":true,"ClosureInheritanceScope":"Containment","MaxClosureDepth":32}}'
FROM ${mjSchema}."Entity" AS e
WHERE e."ID" = ef."EntityID"
  AND e."Name" = 'MJ_BizApps_Accounting: Accounting Company Profiles'
  AND ef."Name" = 'ParentAccountingCompanyID';

-- 6. Upsert EntityAccessPolicy (17 rows)
DO $mj$
DECLARE
    v_ent_id UUID;
    v_src_ent_id UUID;
BEGIN
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Accounting Company Profiles' LIMIT 1;
    SELECT "ID" INTO v_src_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Accounting Company Profiles' LIMIT 1;
    IF v_ent_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."EntityAccessPolicy" (
            "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
            "PrincipalSourceType", "PrincipalIDField", "ParentEntityField", "ConditionRulesJSON",
            "DefaultMaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare", "IsActive", "Sequence"
        ) VALUES (
            'AC34DC40-B8AF-54D2-8B30-2A822FA51276', v_ent_id, 'Accounting Company Profiles - Company Isolation', 'Accounting Company Profiles - Company Isolation (Company)', 'Company', v_src_ent_id, 'ID',
            'Company', 'ID', NULL, NULL,
            1, FALSE, TRUE, TRUE, TRUE, FALSE, FALSE, TRUE, 10
        ) ON CONFLICT ("ID") DO UPDATE SET
            "EntityID" = EXCLUDED."EntityID", "Name" = EXCLUDED."Name", "Description" = EXCLUDED."Description",
            "PolicyKind" = EXCLUDED."PolicyKind", "SourceEntityID" = EXCLUDED."SourceEntityID", "TargetRecordField" = EXCLUDED."TargetRecordField",
            "PrincipalSourceType" = EXCLUDED."PrincipalSourceType", "PrincipalIDField" = EXCLUDED."PrincipalIDField",
            "ParentEntityField" = EXCLUDED."ParentEntityField", "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
            "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier", "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
            "PropagatesToLinked" = EXCLUDED."PropagatesToLinked", "CanRead" = EXCLUDED."CanRead",
            "CanUpdate" = EXCLUDED."CanUpdate", "CanDelete" = EXCLUDED."CanDelete", "CanShare" = EXCLUDED."CanShare",
            "IsActive" = EXCLUDED."IsActive", "Sequence" = EXCLUDED."Sequence";
    END IF;
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Accounting Company Profiles' LIMIT 1;
    SELECT "ID" INTO v_src_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Accounting Company Profiles' LIMIT 1;
    IF v_ent_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."EntityAccessPolicy" (
            "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
            "PrincipalSourceType", "PrincipalIDField", "ParentEntityField", "ConditionRulesJSON",
            "DefaultMaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare", "IsActive", "Sequence"
        ) VALUES (
            'AE55086E-65FB-5E9F-9B1D-AB87FA19F97C', v_ent_id, 'Accounting Company Profiles - Approval CFO Owner', 'Accounting Company Profiles - Approval CFO Owner (Owner)', 'Owner', v_src_ent_id, 'ID',
            'User', 'ApprovalCFOUserID', NULL, NULL,
            0, TRUE, FALSE, TRUE, TRUE, FALSE, FALSE, TRUE, 20
        ) ON CONFLICT ("ID") DO UPDATE SET
            "EntityID" = EXCLUDED."EntityID", "Name" = EXCLUDED."Name", "Description" = EXCLUDED."Description",
            "PolicyKind" = EXCLUDED."PolicyKind", "SourceEntityID" = EXCLUDED."SourceEntityID", "TargetRecordField" = EXCLUDED."TargetRecordField",
            "PrincipalSourceType" = EXCLUDED."PrincipalSourceType", "PrincipalIDField" = EXCLUDED."PrincipalIDField",
            "ParentEntityField" = EXCLUDED."ParentEntityField", "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
            "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier", "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
            "PropagatesToLinked" = EXCLUDED."PropagatesToLinked", "CanRead" = EXCLUDED."CanRead",
            "CanUpdate" = EXCLUDED."CanUpdate", "CanDelete" = EXCLUDED."CanDelete", "CanShare" = EXCLUDED."CanShare",
            "IsActive" = EXCLUDED."IsActive", "Sequence" = EXCLUDED."Sequence";
    END IF;
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Accounting Company Profiles' LIMIT 1;
    SELECT "ID" INTO v_src_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Accounting Company Profiles' LIMIT 1;
    IF v_ent_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."EntityAccessPolicy" (
            "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
            "PrincipalSourceType", "PrincipalIDField", "ParentEntityField", "ConditionRulesJSON",
            "DefaultMaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare", "IsActive", "Sequence"
        ) VALUES (
            '7A3FEB3E-A8CE-5B4C-A981-AAB20D91E13F', v_ent_id, 'Accounting Company Profiles - Parent Company Containment', 'Accounting Company Profiles - Parent Company Containment (ParentInherit)', 'ParentInherit', v_src_ent_id, 'ID',
            NULL, NULL, 'ParentAccountingCompanyID', NULL,
            1, FALSE, FALSE, TRUE, FALSE, FALSE, FALSE, TRUE, 30
        ) ON CONFLICT ("ID") DO UPDATE SET
            "EntityID" = EXCLUDED."EntityID", "Name" = EXCLUDED."Name", "Description" = EXCLUDED."Description",
            "PolicyKind" = EXCLUDED."PolicyKind", "SourceEntityID" = EXCLUDED."SourceEntityID", "TargetRecordField" = EXCLUDED."TargetRecordField",
            "PrincipalSourceType" = EXCLUDED."PrincipalSourceType", "PrincipalIDField" = EXCLUDED."PrincipalIDField",
            "ParentEntityField" = EXCLUDED."ParentEntityField", "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
            "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier", "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
            "PropagatesToLinked" = EXCLUDED."PropagatesToLinked", "CanRead" = EXCLUDED."CanRead",
            "CanUpdate" = EXCLUDED."CanUpdate", "CanDelete" = EXCLUDED."CanDelete", "CanShare" = EXCLUDED."CanShare",
            "IsActive" = EXCLUDED."IsActive", "Sequence" = EXCLUDED."Sequence";
    END IF;
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: GL Accounts' LIMIT 1;
    SELECT "ID" INTO v_src_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: GL Accounts' LIMIT 1;
    IF v_ent_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."EntityAccessPolicy" (
            "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
            "PrincipalSourceType", "PrincipalIDField", "ParentEntityField", "ConditionRulesJSON",
            "DefaultMaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare", "IsActive", "Sequence"
        ) VALUES (
            '69469CE4-63B5-5DE9-988D-DFC3E5BE4D26', v_ent_id, 'GL Accounts - Company Isolation', 'GL Accounts - Company Isolation (Company)', 'Company', v_src_ent_id, 'ID',
            'Company', 'CompanyID', NULL, NULL,
            1, FALSE, TRUE, TRUE, TRUE, FALSE, FALSE, TRUE, 10
        ) ON CONFLICT ("ID") DO UPDATE SET
            "EntityID" = EXCLUDED."EntityID", "Name" = EXCLUDED."Name", "Description" = EXCLUDED."Description",
            "PolicyKind" = EXCLUDED."PolicyKind", "SourceEntityID" = EXCLUDED."SourceEntityID", "TargetRecordField" = EXCLUDED."TargetRecordField",
            "PrincipalSourceType" = EXCLUDED."PrincipalSourceType", "PrincipalIDField" = EXCLUDED."PrincipalIDField",
            "ParentEntityField" = EXCLUDED."ParentEntityField", "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
            "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier", "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
            "PropagatesToLinked" = EXCLUDED."PropagatesToLinked", "CanRead" = EXCLUDED."CanRead",
            "CanUpdate" = EXCLUDED."CanUpdate", "CanDelete" = EXCLUDED."CanDelete", "CanShare" = EXCLUDED."CanShare",
            "IsActive" = EXCLUDED."IsActive", "Sequence" = EXCLUDED."Sequence";
    END IF;
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Journal Entry Batches' LIMIT 1;
    SELECT "ID" INTO v_src_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Journal Entry Batches' LIMIT 1;
    IF v_ent_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."EntityAccessPolicy" (
            "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
            "PrincipalSourceType", "PrincipalIDField", "ParentEntityField", "ConditionRulesJSON",
            "DefaultMaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare", "IsActive", "Sequence"
        ) VALUES (
            '69AF156A-C726-515A-8688-9002B04AA590', v_ent_id, 'Journal Entry Batches - Company Isolation', 'Journal Entry Batches - Company Isolation (Company)', 'Company', v_src_ent_id, 'ID',
            'Company', 'CompanyID', NULL, NULL,
            1, FALSE, TRUE, TRUE, TRUE, FALSE, FALSE, TRUE, 10
        ) ON CONFLICT ("ID") DO UPDATE SET
            "EntityID" = EXCLUDED."EntityID", "Name" = EXCLUDED."Name", "Description" = EXCLUDED."Description",
            "PolicyKind" = EXCLUDED."PolicyKind", "SourceEntityID" = EXCLUDED."SourceEntityID", "TargetRecordField" = EXCLUDED."TargetRecordField",
            "PrincipalSourceType" = EXCLUDED."PrincipalSourceType", "PrincipalIDField" = EXCLUDED."PrincipalIDField",
            "ParentEntityField" = EXCLUDED."ParentEntityField", "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
            "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier", "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
            "PropagatesToLinked" = EXCLUDED."PropagatesToLinked", "CanRead" = EXCLUDED."CanRead",
            "CanUpdate" = EXCLUDED."CanUpdate", "CanDelete" = EXCLUDED."CanDelete", "CanShare" = EXCLUDED."CanShare",
            "IsActive" = EXCLUDED."IsActive", "Sequence" = EXCLUDED."Sequence";
    END IF;
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Journal Entries' LIMIT 1;
    SELECT "ID" INTO v_src_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Journal Entries' LIMIT 1;
    IF v_ent_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."EntityAccessPolicy" (
            "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
            "PrincipalSourceType", "PrincipalIDField", "ParentEntityField", "ConditionRulesJSON",
            "DefaultMaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare", "IsActive", "Sequence"
        ) VALUES (
            '3FD838A9-2F8E-5824-9980-6D2075FB24A3', v_ent_id, 'Journal Entries - Company Isolation', 'Journal Entries - Company Isolation (Company)', 'Company', v_src_ent_id, 'ID',
            'Company', 'CompanyID', NULL, NULL,
            1, FALSE, TRUE, TRUE, TRUE, FALSE, FALSE, TRUE, 10
        ) ON CONFLICT ("ID") DO UPDATE SET
            "EntityID" = EXCLUDED."EntityID", "Name" = EXCLUDED."Name", "Description" = EXCLUDED."Description",
            "PolicyKind" = EXCLUDED."PolicyKind", "SourceEntityID" = EXCLUDED."SourceEntityID", "TargetRecordField" = EXCLUDED."TargetRecordField",
            "PrincipalSourceType" = EXCLUDED."PrincipalSourceType", "PrincipalIDField" = EXCLUDED."PrincipalIDField",
            "ParentEntityField" = EXCLUDED."ParentEntityField", "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
            "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier", "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
            "PropagatesToLinked" = EXCLUDED."PropagatesToLinked", "CanRead" = EXCLUDED."CanRead",
            "CanUpdate" = EXCLUDED."CanUpdate", "CanDelete" = EXCLUDED."CanDelete", "CanShare" = EXCLUDED."CanShare",
            "IsActive" = EXCLUDED."IsActive", "Sequence" = EXCLUDED."Sequence";
    END IF;
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Journal Entry Lines' LIMIT 1;
    SELECT "ID" INTO v_src_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Journal Entries' LIMIT 1;
    IF v_ent_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."EntityAccessPolicy" (
            "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
            "PrincipalSourceType", "PrincipalIDField", "ParentEntityField", "ConditionRulesJSON",
            "DefaultMaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare", "IsActive", "Sequence"
        ) VALUES (
            'CC16DAC9-659D-5D77-8FB6-1BE566F8E557', v_ent_id, 'Journal Entry Lines - Inherit From Journal Entry', 'Journal Entry Lines - Inherit From Journal Entry (ParentInherit)', 'ParentInherit', v_src_ent_id, 'ID',
            NULL, NULL, 'JournalEntryID', NULL,
            1, FALSE, FALSE, TRUE, TRUE, TRUE, FALSE, TRUE, 10
        ) ON CONFLICT ("ID") DO UPDATE SET
            "EntityID" = EXCLUDED."EntityID", "Name" = EXCLUDED."Name", "Description" = EXCLUDED."Description",
            "PolicyKind" = EXCLUDED."PolicyKind", "SourceEntityID" = EXCLUDED."SourceEntityID", "TargetRecordField" = EXCLUDED."TargetRecordField",
            "PrincipalSourceType" = EXCLUDED."PrincipalSourceType", "PrincipalIDField" = EXCLUDED."PrincipalIDField",
            "ParentEntityField" = EXCLUDED."ParentEntityField", "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
            "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier", "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
            "PropagatesToLinked" = EXCLUDED."PropagatesToLinked", "CanRead" = EXCLUDED."CanRead",
            "CanUpdate" = EXCLUDED."CanUpdate", "CanDelete" = EXCLUDED."CanDelete", "CanShare" = EXCLUDED."CanShare",
            "IsActive" = EXCLUDED."IsActive", "Sequence" = EXCLUDED."Sequence";
    END IF;
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Tax Liabilities' LIMIT 1;
    SELECT "ID" INTO v_src_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Tax Liabilities' LIMIT 1;
    IF v_ent_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."EntityAccessPolicy" (
            "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
            "PrincipalSourceType", "PrincipalIDField", "ParentEntityField", "ConditionRulesJSON",
            "DefaultMaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare", "IsActive", "Sequence"
        ) VALUES (
            '8E8F4EBC-5730-5CB1-8EC2-6A6FBDA019C7', v_ent_id, 'Tax Liabilities - Company Isolation', 'Tax Liabilities - Company Isolation (Company)', 'Company', v_src_ent_id, 'ID',
            'Company', 'CompanyID', NULL, NULL,
            1, FALSE, FALSE, TRUE, TRUE, FALSE, FALSE, TRUE, 10
        ) ON CONFLICT ("ID") DO UPDATE SET
            "EntityID" = EXCLUDED."EntityID", "Name" = EXCLUDED."Name", "Description" = EXCLUDED."Description",
            "PolicyKind" = EXCLUDED."PolicyKind", "SourceEntityID" = EXCLUDED."SourceEntityID", "TargetRecordField" = EXCLUDED."TargetRecordField",
            "PrincipalSourceType" = EXCLUDED."PrincipalSourceType", "PrincipalIDField" = EXCLUDED."PrincipalIDField",
            "ParentEntityField" = EXCLUDED."ParentEntityField", "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
            "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier", "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
            "PropagatesToLinked" = EXCLUDED."PropagatesToLinked", "CanRead" = EXCLUDED."CanRead",
            "CanUpdate" = EXCLUDED."CanUpdate", "CanDelete" = EXCLUDED."CanDelete", "CanShare" = EXCLUDED."CanShare",
            "IsActive" = EXCLUDED."IsActive", "Sequence" = EXCLUDED."Sequence";
    END IF;
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Company Tax Nexus' LIMIT 1;
    SELECT "ID" INTO v_src_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Company Tax Nexus' LIMIT 1;
    IF v_ent_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."EntityAccessPolicy" (
            "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
            "PrincipalSourceType", "PrincipalIDField", "ParentEntityField", "ConditionRulesJSON",
            "DefaultMaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare", "IsActive", "Sequence"
        ) VALUES (
            '02200ACD-245E-5B2D-AA51-A0C42957A992', v_ent_id, 'Company Tax Nexus - Company Isolation', 'Company Tax Nexus - Company Isolation (Company)', 'Company', v_src_ent_id, 'ID',
            'Company', 'CompanyID', NULL, NULL,
            1, FALSE, FALSE, TRUE, TRUE, FALSE, FALSE, TRUE, 10
        ) ON CONFLICT ("ID") DO UPDATE SET
            "EntityID" = EXCLUDED."EntityID", "Name" = EXCLUDED."Name", "Description" = EXCLUDED."Description",
            "PolicyKind" = EXCLUDED."PolicyKind", "SourceEntityID" = EXCLUDED."SourceEntityID", "TargetRecordField" = EXCLUDED."TargetRecordField",
            "PrincipalSourceType" = EXCLUDED."PrincipalSourceType", "PrincipalIDField" = EXCLUDED."PrincipalIDField",
            "ParentEntityField" = EXCLUDED."ParentEntityField", "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
            "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier", "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
            "PropagatesToLinked" = EXCLUDED."PropagatesToLinked", "CanRead" = EXCLUDED."CanRead",
            "CanUpdate" = EXCLUDED."CanUpdate", "CanDelete" = EXCLUDED."CanDelete", "CanShare" = EXCLUDED."CanShare",
            "IsActive" = EXCLUDED."IsActive", "Sequence" = EXCLUDED."Sequence";
    END IF;
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: GL Account Links' LIMIT 1;
    SELECT "ID" INTO v_src_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: GL Accounts' LIMIT 1;
    IF v_ent_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."EntityAccessPolicy" (
            "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
            "PrincipalSourceType", "PrincipalIDField", "ParentEntityField", "ConditionRulesJSON",
            "DefaultMaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare", "IsActive", "Sequence"
        ) VALUES (
            'E59DD1EC-D551-5A86-96ED-C79003B67E04', v_ent_id, 'GL Account Links - Inherit From GL Account', 'GL Account Links - Inherit From GL Account (ParentInherit)', 'ParentInherit', v_src_ent_id, 'ID',
            NULL, NULL, 'GLAccountID', NULL,
            1, FALSE, FALSE, TRUE, TRUE, TRUE, FALSE, TRUE, 10
        ) ON CONFLICT ("ID") DO UPDATE SET
            "EntityID" = EXCLUDED."EntityID", "Name" = EXCLUDED."Name", "Description" = EXCLUDED."Description",
            "PolicyKind" = EXCLUDED."PolicyKind", "SourceEntityID" = EXCLUDED."SourceEntityID", "TargetRecordField" = EXCLUDED."TargetRecordField",
            "PrincipalSourceType" = EXCLUDED."PrincipalSourceType", "PrincipalIDField" = EXCLUDED."PrincipalIDField",
            "ParentEntityField" = EXCLUDED."ParentEntityField", "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
            "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier", "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
            "PropagatesToLinked" = EXCLUDED."PropagatesToLinked", "CanRead" = EXCLUDED."CanRead",
            "CanUpdate" = EXCLUDED."CanUpdate", "CanDelete" = EXCLUDED."CanDelete", "CanShare" = EXCLUDED."CanShare",
            "IsActive" = EXCLUDED."IsActive", "Sequence" = EXCLUDED."Sequence";
    END IF;
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Intercompany Account Matches' LIMIT 1;
    SELECT "ID" INTO v_src_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Intercompany Account Matches' LIMIT 1;
    IF v_ent_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."EntityAccessPolicy" (
            "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
            "PrincipalSourceType", "PrincipalIDField", "ParentEntityField", "ConditionRulesJSON",
            "DefaultMaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare", "IsActive", "Sequence"
        ) VALUES (
            '604087A7-1D25-579F-90E6-103FC7886353', v_ent_id, 'Intercompany Account Matches - Source Company Isolation', 'Intercompany Account Matches - Source Company Isolation (Company)', 'Company', v_src_ent_id, 'ID',
            'Company', 'SourceCompanyID', NULL, NULL,
            1, FALSE, FALSE, TRUE, TRUE, FALSE, FALSE, TRUE, 10
        ) ON CONFLICT ("ID") DO UPDATE SET
            "EntityID" = EXCLUDED."EntityID", "Name" = EXCLUDED."Name", "Description" = EXCLUDED."Description",
            "PolicyKind" = EXCLUDED."PolicyKind", "SourceEntityID" = EXCLUDED."SourceEntityID", "TargetRecordField" = EXCLUDED."TargetRecordField",
            "PrincipalSourceType" = EXCLUDED."PrincipalSourceType", "PrincipalIDField" = EXCLUDED."PrincipalIDField",
            "ParentEntityField" = EXCLUDED."ParentEntityField", "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
            "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier", "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
            "PropagatesToLinked" = EXCLUDED."PropagatesToLinked", "CanRead" = EXCLUDED."CanRead",
            "CanUpdate" = EXCLUDED."CanUpdate", "CanDelete" = EXCLUDED."CanDelete", "CanShare" = EXCLUDED."CanShare",
            "IsActive" = EXCLUDED."IsActive", "Sequence" = EXCLUDED."Sequence";
    END IF;
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Intercompany Account Matches' LIMIT 1;
    SELECT "ID" INTO v_src_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Intercompany Account Matches' LIMIT 1;
    IF v_ent_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."EntityAccessPolicy" (
            "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
            "PrincipalSourceType", "PrincipalIDField", "ParentEntityField", "ConditionRulesJSON",
            "DefaultMaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare", "IsActive", "Sequence"
        ) VALUES (
            '4A86CBB2-5DE6-5848-A08F-F4C030BB5A3D', v_ent_id, 'Intercompany Account Matches - Target Company Isolation', 'Intercompany Account Matches - Target Company Isolation (Company)', 'Company', v_src_ent_id, 'ID',
            'Company', 'TargetCompanyID', NULL, NULL,
            1, FALSE, FALSE, TRUE, TRUE, FALSE, FALSE, TRUE, 20
        ) ON CONFLICT ("ID") DO UPDATE SET
            "EntityID" = EXCLUDED."EntityID", "Name" = EXCLUDED."Name", "Description" = EXCLUDED."Description",
            "PolicyKind" = EXCLUDED."PolicyKind", "SourceEntityID" = EXCLUDED."SourceEntityID", "TargetRecordField" = EXCLUDED."TargetRecordField",
            "PrincipalSourceType" = EXCLUDED."PrincipalSourceType", "PrincipalIDField" = EXCLUDED."PrincipalIDField",
            "ParentEntityField" = EXCLUDED."ParentEntityField", "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
            "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier", "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
            "PropagatesToLinked" = EXCLUDED."PropagatesToLinked", "CanRead" = EXCLUDED."CanRead",
            "CanUpdate" = EXCLUDED."CanUpdate", "CanDelete" = EXCLUDED."CanDelete", "CanShare" = EXCLUDED."CanShare",
            "IsActive" = EXCLUDED."IsActive", "Sequence" = EXCLUDED."Sequence";
    END IF;
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Intercompany Account Match Dimensions' LIMIT 1;
    SELECT "ID" INTO v_src_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Intercompany Account Matches' LIMIT 1;
    IF v_ent_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."EntityAccessPolicy" (
            "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
            "PrincipalSourceType", "PrincipalIDField", "ParentEntityField", "ConditionRulesJSON",
            "DefaultMaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare", "IsActive", "Sequence"
        ) VALUES (
            '001BC38B-7A34-5FB2-8F38-3F68406F90B0', v_ent_id, 'Intercompany Account Match Dimensions - Inherit From Match', 'Intercompany Account Match Dimensions - Inherit From Match (ParentInherit)', 'ParentInherit', v_src_ent_id, 'ID',
            NULL, NULL, 'IntercompanyAccountMatchID', NULL,
            1, FALSE, FALSE, TRUE, TRUE, TRUE, FALSE, TRUE, 10
        ) ON CONFLICT ("ID") DO UPDATE SET
            "EntityID" = EXCLUDED."EntityID", "Name" = EXCLUDED."Name", "Description" = EXCLUDED."Description",
            "PolicyKind" = EXCLUDED."PolicyKind", "SourceEntityID" = EXCLUDED."SourceEntityID", "TargetRecordField" = EXCLUDED."TargetRecordField",
            "PrincipalSourceType" = EXCLUDED."PrincipalSourceType", "PrincipalIDField" = EXCLUDED."PrincipalIDField",
            "ParentEntityField" = EXCLUDED."ParentEntityField", "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
            "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier", "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
            "PropagatesToLinked" = EXCLUDED."PropagatesToLinked", "CanRead" = EXCLUDED."CanRead",
            "CanUpdate" = EXCLUDED."CanUpdate", "CanDelete" = EXCLUDED."CanDelete", "CanShare" = EXCLUDED."CanShare",
            "IsActive" = EXCLUDED."IsActive", "Sequence" = EXCLUDED."Sequence";
    END IF;
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Finance Exceptions' LIMIT 1;
    SELECT "ID" INTO v_src_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Finance Exceptions' LIMIT 1;
    IF v_ent_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."EntityAccessPolicy" (
            "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
            "PrincipalSourceType", "PrincipalIDField", "ParentEntityField", "ConditionRulesJSON",
            "DefaultMaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare", "IsActive", "Sequence"
        ) VALUES (
            '46E7D6EB-0414-5E33-BDD3-81A8FDF96E3F', v_ent_id, 'Finance Exceptions - Company Isolation', 'Finance Exceptions - Company Isolation (Company)', 'Company', v_src_ent_id, 'ID',
            'Company', 'CompanyID', NULL, NULL,
            1, FALSE, TRUE, TRUE, TRUE, FALSE, FALSE, TRUE, 10
        ) ON CONFLICT ("ID") DO UPDATE SET
            "EntityID" = EXCLUDED."EntityID", "Name" = EXCLUDED."Name", "Description" = EXCLUDED."Description",
            "PolicyKind" = EXCLUDED."PolicyKind", "SourceEntityID" = EXCLUDED."SourceEntityID", "TargetRecordField" = EXCLUDED."TargetRecordField",
            "PrincipalSourceType" = EXCLUDED."PrincipalSourceType", "PrincipalIDField" = EXCLUDED."PrincipalIDField",
            "ParentEntityField" = EXCLUDED."ParentEntityField", "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
            "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier", "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
            "PropagatesToLinked" = EXCLUDED."PropagatesToLinked", "CanRead" = EXCLUDED."CanRead",
            "CanUpdate" = EXCLUDED."CanUpdate", "CanDelete" = EXCLUDED."CanDelete", "CanShare" = EXCLUDED."CanShare",
            "IsActive" = EXCLUDED."IsActive", "Sequence" = EXCLUDED."Sequence";
    END IF;
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Finance Exceptions' LIMIT 1;
    SELECT "ID" INTO v_src_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Finance Exceptions' LIMIT 1;
    IF v_ent_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."EntityAccessPolicy" (
            "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
            "PrincipalSourceType", "PrincipalIDField", "ParentEntityField", "ConditionRulesJSON",
            "DefaultMaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare", "IsActive", "Sequence"
        ) VALUES (
            'B964A524-2C9D-5CA7-A366-5D890A90D225', v_ent_id, 'Finance Exceptions - Source Creator Owner', 'Finance Exceptions - Source Creator Owner (Owner)', 'Owner', v_src_ent_id, 'ID',
            'User', 'SourceCreatedByUserID', NULL, NULL,
            0, TRUE, FALSE, TRUE, FALSE, FALSE, FALSE, TRUE, 20
        ) ON CONFLICT ("ID") DO UPDATE SET
            "EntityID" = EXCLUDED."EntityID", "Name" = EXCLUDED."Name", "Description" = EXCLUDED."Description",
            "PolicyKind" = EXCLUDED."PolicyKind", "SourceEntityID" = EXCLUDED."SourceEntityID", "TargetRecordField" = EXCLUDED."TargetRecordField",
            "PrincipalSourceType" = EXCLUDED."PrincipalSourceType", "PrincipalIDField" = EXCLUDED."PrincipalIDField",
            "ParentEntityField" = EXCLUDED."ParentEntityField", "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
            "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier", "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
            "PropagatesToLinked" = EXCLUDED."PropagatesToLinked", "CanRead" = EXCLUDED."CanRead",
            "CanUpdate" = EXCLUDED."CanUpdate", "CanDelete" = EXCLUDED."CanDelete", "CanShare" = EXCLUDED."CanShare",
            "IsActive" = EXCLUDED."IsActive", "Sequence" = EXCLUDED."Sequence";
    END IF;
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Journal Entry Line Dimensions' LIMIT 1;
    SELECT "ID" INTO v_src_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Journal Entries' LIMIT 1;
    IF v_ent_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."EntityAccessPolicy" (
            "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
            "PrincipalSourceType", "PrincipalIDField", "ParentEntityField", "ConditionRulesJSON",
            "DefaultMaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare", "IsActive", "Sequence"
        ) VALUES (
            '4DAD7D99-4712-5AC6-8E47-BF1149B62FD8', v_ent_id, 'Journal Entry Line Dimensions - Scope Via Journal Entry', 'Inherits multi-company access from JournalEntry via JournalEntryLineID.', 'CustomProjector', v_src_ent_id, 'ID',
            NULL, NULL, NULL, NULL,
            1, FALSE, FALSE, TRUE, TRUE, FALSE, FALSE, TRUE, 10
        ) ON CONFLICT ("ID") DO UPDATE SET
            "EntityID" = EXCLUDED."EntityID", "Name" = EXCLUDED."Name", "Description" = EXCLUDED."Description",
            "PolicyKind" = EXCLUDED."PolicyKind", "SourceEntityID" = EXCLUDED."SourceEntityID", "TargetRecordField" = EXCLUDED."TargetRecordField",
            "PrincipalSourceType" = EXCLUDED."PrincipalSourceType", "PrincipalIDField" = EXCLUDED."PrincipalIDField",
            "ParentEntityField" = EXCLUDED."ParentEntityField", "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
            "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier", "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
            "PropagatesToLinked" = EXCLUDED."PropagatesToLinked", "CanRead" = EXCLUDED."CanRead",
            "CanUpdate" = EXCLUDED."CanUpdate", "CanDelete" = EXCLUDED."CanDelete", "CanShare" = EXCLUDED."CanShare",
            "IsActive" = EXCLUDED."IsActive", "Sequence" = EXCLUDED."Sequence";
    END IF;
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: GL Account Link Dimensions' LIMIT 1;
    SELECT "ID" INTO v_src_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: GL Accounts' LIMIT 1;
    IF v_ent_id IS NOT NULL THEN
        INSERT INTO ${mjSchema}."EntityAccessPolicy" (
            "ID", "EntityID", "Name", "Description", "PolicyKind", "SourceEntityID", "TargetRecordField",
            "PrincipalSourceType", "PrincipalIDField", "ParentEntityField", "ConditionRulesJSON",
            "DefaultMaxVisibilityTier", "InheritUpHierarchy", "PropagatesToLinked", "CanRead", "CanUpdate", "CanDelete", "CanShare", "IsActive", "Sequence"
        ) VALUES (
            '308A4C7E-F9B1-5913-B0F6-B8B3FEED20DB', v_ent_id, 'GL Account Link Dimensions - Scope Via GL Account', 'Inherits multi-company access from GLAccount via GLAccountLinkID.', 'CustomProjector', v_src_ent_id, 'ID',
            NULL, NULL, NULL, NULL,
            1, FALSE, FALSE, TRUE, TRUE, FALSE, FALSE, TRUE, 10
        ) ON CONFLICT ("ID") DO UPDATE SET
            "EntityID" = EXCLUDED."EntityID", "Name" = EXCLUDED."Name", "Description" = EXCLUDED."Description",
            "PolicyKind" = EXCLUDED."PolicyKind", "SourceEntityID" = EXCLUDED."SourceEntityID", "TargetRecordField" = EXCLUDED."TargetRecordField",
            "PrincipalSourceType" = EXCLUDED."PrincipalSourceType", "PrincipalIDField" = EXCLUDED."PrincipalIDField",
            "ParentEntityField" = EXCLUDED."ParentEntityField", "ConditionRulesJSON" = EXCLUDED."ConditionRulesJSON",
            "DefaultMaxVisibilityTier" = EXCLUDED."DefaultMaxVisibilityTier", "InheritUpHierarchy" = EXCLUDED."InheritUpHierarchy",
            "PropagatesToLinked" = EXCLUDED."PropagatesToLinked", "CanRead" = EXCLUDED."CanRead",
            "CanUpdate" = EXCLUDED."CanUpdate", "CanDelete" = EXCLUDED."CanDelete", "CanShare" = EXCLUDED."CanShare",
            "IsActive" = EXCLUDED."IsActive", "Sequence" = EXCLUDED."Sequence";
    END IF;
END $mj$;

-- 7. Upsert RowLevelSecurityFilter (13 rows with PlatformVariants)
INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('554AB075-9EAA-56D7-93D1-1DF1B9B4A72D', 'Record Access: Accounting Company Profiles - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Accounting Company Profiles.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     [ID] IN (
        SELECT [rhc_p].[DescendantUUID]
        FROM [__mj].[RecordHierarchyClosure] AS [rhc_p]
        INNER JOIN [__mj].[RecordAccessGrant] AS [rag]
            ON [rag].[EntityID] = [rhc_p].[EntityID]
           AND [rag].[RecordUUID] = [rhc_p].[AncestorUUID]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rhc_p].[EntityID] = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''
          AND [rhc_p].[InheritanceScope] = N''Containment''
          AND [rhc_p].[Depth] > 0
          AND [rag].[CanRead] = 1
          AND [uep].[UserID] = ''{{UserID}}''
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rhc_p].[DescendantUUID]
        FROM [__mj].[RecordHierarchyClosure] AS [rhc_p]
        INNER JOIN [__mj].[RecordAccessGrant] AS [rag_b]
            ON [rag_b].[EntityID] = [rhc_p].[EntityID]
           AND [rag_b].[RecordUUID] = [rhc_p].[AncestorUUID]
        WHERE [rhc_p].[EntityID] = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''
          AND [rhc_p].[InheritanceScope] = N''Containment''
          AND [rhc_p].[Depth] > 0
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     \"ID\" IN (\n        SELECT rhc_p.\"DescendantUUID\"\n        FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n            ON rag.\"EntityID\" = rhc_p.\"EntityID\"\n           AND rag.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rhc_p.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rhc_p.\"InheritanceScope\" = ''Containment''\n          AND rhc_p.\"Depth\" > 0\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rhc_p.\"DescendantUUID\"\n        FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n            ON rag_b.\"EntityID\" = rhc_p.\"EntityID\"\n           AND rag_b.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n        WHERE rhc_p.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rhc_p.\"InheritanceScope\" = ''Containment''\n          AND rhc_p.\"Depth\" > 0\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";

INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('044BB41A-EA20-5152-8768-8592CAA7CC8F', 'Record Access: GL Accounts - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: GL Accounts.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";

INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('97D9F105-02A7-5720-A583-0219773412C5', 'Record Access: Journal Entry Batches - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entry Batches.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''87AD37E9-62F9-4F0E-A15B-F64ADF009112''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''87AD37E9-62F9-4F0E-A15B-F64ADF009112''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''87AD37E9-62F9-4F0E-A15B-F64ADF009112''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''87AD37E9-62F9-4F0E-A15B-F64ADF009112''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";

INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('F595081E-3264-52A7-BE7E-58F93F410855', 'Record Access: Journal Entries - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entries.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";

INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('761A86D6-B406-5E64-B03F-11303D50D9E4', 'Record Access: Journal Entry Lines - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entry Lines.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''D70C29F6-F5A1-472C-B267-67CE7C2C2319''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''D70C29F6-F5A1-472C-B267-67CE7C2C2319''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [JournalEntryID] IS NOT NULL
        AND     [JournalEntryID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [JournalEntryID] IS NOT NULL
        AND     [JournalEntryID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''D70C29F6-F5A1-472C-B267-67CE7C2C2319''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''D70C29F6-F5A1-472C-B267-67CE7C2C2319''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"JournalEntryID\" IS NOT NULL\n        AND     \"JournalEntryID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"JournalEntryID\" IS NOT NULL\n        AND     \"JournalEntryID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";

INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('E6D8CC89-FD51-5B72-B78F-2149B0FA4582', 'Record Access: Tax Liabilities - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Tax Liabilities.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''225AD8BA-D5D8-4C9F-8FAF-55243A69518F''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''225AD8BA-D5D8-4C9F-8FAF-55243A69518F''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''225AD8BA-D5D8-4C9F-8FAF-55243A69518F''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''225AD8BA-D5D8-4C9F-8FAF-55243A69518F''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";

INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('A23B622A-EE36-5195-A3F7-C21CD163929F', 'Record Access: Company Tax Nexus - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Company Tax Nexus.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''7441813D-B9A2-47FC-BFF8-784628B7C78F''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''7441813D-B9A2-47FC-BFF8-784628B7C78F''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''7441813D-B9A2-47FC-BFF8-784628B7C78F''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''7441813D-B9A2-47FC-BFF8-784628B7C78F''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";

INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('F450038D-8E3C-5B60-8AAB-D71EEF67714B', 'Record Access: GL Account Links - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: GL Account Links.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''ED8DE594-26FD-4834-9DE7-B955681AC228''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''ED8DE594-26FD-4834-9DE7-B955681AC228''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [GLAccountID] IS NOT NULL
        AND     [GLAccountID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [GLAccountID] IS NOT NULL
        AND     [GLAccountID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''ED8DE594-26FD-4834-9DE7-B955681AC228''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''ED8DE594-26FD-4834-9DE7-B955681AC228''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"GLAccountID\" IS NOT NULL\n        AND     \"GLAccountID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"GLAccountID\" IS NOT NULL\n        AND     \"GLAccountID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";

INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('8C3D4DB9-5746-59B7-9FB6-87728FD3C577', 'Record Access: Intercompany Account Matches - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Intercompany Account Matches.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";

INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('C6837064-9E42-526A-AC6D-A2FFB052083D', 'Record Access: Intercompany Account Match Dimensions - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Intercompany Account Match Dimensions.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
    OR     (
        [IntercompanyAccountMatchID] IS NOT NULL
        AND     [IntercompanyAccountMatchID] IN (
            SELECT [rag].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag]
            INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
                ON [uep].[PrincipalType] = [rag].[PrincipalType]
               AND [uep].[PrincipalID] = [rag].[PrincipalID]
            WHERE [rag].[EntityID] = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''
              AND [rag].[RecordUUID] IS NOT NULL
              AND [uep].[UserID] = ''{{UserID}}''
              AND [rag].[CanRead] = 1
              AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
              AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
              AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
        )
    )
    OR     (
        [IntercompanyAccountMatchID] IS NOT NULL
        AND     [IntercompanyAccountMatchID] IN (
            SELECT [rag_b].[RecordUUID]
            FROM [__mj].[RecordAccessGrant] AS [rag_b]
            WHERE [rag_b].[EntityID] = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''
              AND [rag_b].[RecordUUID] IS NOT NULL
              AND [rag_b].[CanRead] = 1
              AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
              AND (
                  [rag_b].[PrincipalType] = N''Public''
                  OR (
                      [rag_b].[PrincipalType] = N''Everyone''
                      AND EXISTS (
                          SELECT 1
                          FROM [__mj].[User] AS [eu]
                          WHERE [eu].[ID] = ''{{UserID}}''
                            AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                            AND ''{{IsAnonymous}}'' <> ''1''
                      )
                  )
              )
        )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"IntercompanyAccountMatchID\" IS NOT NULL\n        AND     \"IntercompanyAccountMatchID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"IntercompanyAccountMatchID\" IS NOT NULL\n        AND     \"IntercompanyAccountMatchID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";

INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('5FC225A4-A66D-528C-B42A-8C6D2A85D68A', 'Record Access: Finance Exceptions - Readable Rows', 'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Finance Exceptions.', '(
    [ID] IN (
        SELECT [rag].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [rag].[EntityID] = ''25D46762-4EA5-4FD5-A99F-F5870F72164C''
          AND [rag].[RecordUUID] IS NOT NULL
          AND [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR     [ID] IN (
        SELECT [rag_b].[RecordUUID]
        FROM [__mj].[RecordAccessGrant] AS [rag_b]
        WHERE [rag_b].[EntityID] = ''25D46762-4EA5-4FD5-A99F-F5870F72164C''
          AND [rag_b].[RecordUUID] IS NOT NULL
          AND [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''25D46762-4EA5-4FD5-A99F-F5870F72164C''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''25D46762-4EA5-4FD5-A99F-F5870F72164C''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";

INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('E8FDCD5B-4113-5AF2-AA28-07E1101944A8', 'Record Access: Journal Entry Line Dimensions - Readable Rows', 'Native acyclic RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entry Line Dimensions via MJ_BizApps_Accounting: Journal Entries.', '(
    [JournalEntryLineID] IN (
        SELECT [j0].[ID]
        FROM [__mj_BizAppsAccounting].[JournalEntryLine] AS [j0]
        INNER JOIN [__mj].[RecordAccessGrant] AS [rag]
            ON [rag].[EntityID] = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''
           AND [rag].[RecordUUID] = [j0].[JournalEntryID]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR [JournalEntryLineID] IN (
        SELECT [j0].[ID]
        FROM [__mj_BizAppsAccounting].[JournalEntryLine] AS [j0]
        INNER JOIN [__mj].[RecordAccessGrant] AS [rag_b]
            ON [rag_b].[EntityID] = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''
           AND [rag_b].[RecordUUID] = [j0].[JournalEntryID]
        WHERE [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"JournalEntryLineID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_bizappsaccounting\".\"JournalEntryLine\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n            ON rag.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n           AND rag.\"RecordUUID\" = j0.\"JournalEntryID\"\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR \"JournalEntryLineID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_bizappsaccounting\".\"JournalEntryLine\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n            ON rag_b.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n           AND rag_b.\"RecordUUID\" = j0.\"JournalEntryID\"\n        WHERE rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";

INSERT INTO ${mjSchema}."RowLevelSecurityFilter" ("ID", "Name", "Description", "FilterText", "PlatformVariants")
VALUES ('89503886-87CB-5F69-965D-60AD42EA51E4', 'Record Access: GL Account Link Dimensions - Readable Rows', 'Native acyclic RecordAccessGrant read filter for MJ_BizApps_Accounting: GL Account Link Dimensions via MJ_BizApps_Accounting: GL Accounts.', '(
    [GLAccountLinkID] IN (
        SELECT [j0].[ID]
        FROM [__mj_BizAppsAccounting].[GLAccountLink] AS [j0]
        INNER JOIN [__mj].[RecordAccessGrant] AS [rag]
            ON [rag].[EntityID] = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''
           AND [rag].[RecordUUID] = [j0].[GLAccountID]
        INNER JOIN [__mj].[vwUserEffectivePrincipals] AS [uep]
            ON [uep].[PrincipalType] = [rag].[PrincipalType]
           AND [uep].[PrincipalID] = [rag].[PrincipalID]
        WHERE [uep].[UserID] = ''{{UserID}}''
          AND [rag].[CanRead] = 1
          AND [uep].[MaxVisibilityTier] <= [rag].[MaxVisibilityTier]
          AND ([rag].[InheritUpHierarchy] = 1 OR [uep].[ViaHierarchy] = 0)
          AND ([rag].[ExpiresAt] IS NULL OR [rag].[ExpiresAt] > GETUTCDATE())
    )
    OR [GLAccountLinkID] IN (
        SELECT [j0].[ID]
        FROM [__mj_BizAppsAccounting].[GLAccountLink] AS [j0]
        INNER JOIN [__mj].[RecordAccessGrant] AS [rag_b]
            ON [rag_b].[EntityID] = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''
           AND [rag_b].[RecordUUID] = [j0].[GLAccountID]
        WHERE [rag_b].[CanRead] = 1
          AND ([rag_b].[ExpiresAt] IS NULL OR [rag_b].[ExpiresAt] > GETUTCDATE())
          AND (
              [rag_b].[PrincipalType] = N''Public''
              OR (
                  [rag_b].[PrincipalType] = N''Everyone''
                  AND EXISTS (
                      SELECT 1
                      FROM [__mj].[User] AS [eu]
                      WHERE [eu].[ID] = ''{{UserID}}''
                        AND [eu].[ID] <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''
                        AND ''{{IsAnonymous}}'' <> ''1''
                  )
              )
          )
    )
)', '{"FilterText":{"postgresql":"(\n    \"GLAccountLinkID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_bizappsaccounting\".\"GLAccountLink\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n            ON rag.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n           AND rag.\"RecordUUID\" = j0.\"GLAccountID\"\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR \"GLAccountLinkID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_bizappsaccounting\".\"GLAccountLink\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n            ON rag_b.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n           AND rag_b.\"RecordUUID\" = j0.\"GLAccountID\"\n        WHERE rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}')
ON CONFLICT ("ID") DO UPDATE SET
    "Name" = EXCLUDED."Name",
    "Description" = EXCLUDED."Description",
    "FilterText" = EXCLUDED."FilterText",
    "PlatformVariants" = EXCLUDED."PlatformVariants";

-- 8. Bind UI Role EntityPermission.ReadRLSFilterID (13 entities)
DO $mj$
DECLARE
    v_ent_id UUID;
    v_role_id UUID;
    v_rls_id UUID;
BEGIN
    SELECT "ID" INTO v_role_id FROM ${mjSchema}."Role" WHERE "Name" = 'UI' LIMIT 1;
    IF v_role_id IS NOT NULL THEN
        SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Accounting Company Profiles' LIMIT 1;
        SELECT "ID" INTO v_rls_id FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "Name" = 'Record Access: Accounting Company Profiles - Readable Rows' LIMIT 1;
        IF v_ent_id IS NOT NULL AND v_rls_id IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."EntityPermission" WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow') THEN
                UPDATE ${mjSchema}."EntityPermission" SET "ReadRLSFilterID" = v_rls_id WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow';
            ELSE
                INSERT INTO ${mjSchema}."EntityPermission" ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "ReadRLSFilterID")
                VALUES (v_ent_id, v_role_id, 'Allow', TRUE, FALSE, FALSE, FALSE, v_rls_id);
            END IF;
        END IF;
        SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: GL Accounts' LIMIT 1;
        SELECT "ID" INTO v_rls_id FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "Name" = 'Record Access: GL Accounts - Readable Rows' LIMIT 1;
        IF v_ent_id IS NOT NULL AND v_rls_id IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."EntityPermission" WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow') THEN
                UPDATE ${mjSchema}."EntityPermission" SET "ReadRLSFilterID" = v_rls_id WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow';
            ELSE
                INSERT INTO ${mjSchema}."EntityPermission" ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "ReadRLSFilterID")
                VALUES (v_ent_id, v_role_id, 'Allow', TRUE, FALSE, FALSE, FALSE, v_rls_id);
            END IF;
        END IF;
        SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Journal Entry Batches' LIMIT 1;
        SELECT "ID" INTO v_rls_id FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "Name" = 'Record Access: Journal Entry Batches - Readable Rows' LIMIT 1;
        IF v_ent_id IS NOT NULL AND v_rls_id IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."EntityPermission" WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow') THEN
                UPDATE ${mjSchema}."EntityPermission" SET "ReadRLSFilterID" = v_rls_id WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow';
            ELSE
                INSERT INTO ${mjSchema}."EntityPermission" ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "ReadRLSFilterID")
                VALUES (v_ent_id, v_role_id, 'Allow', TRUE, FALSE, FALSE, FALSE, v_rls_id);
            END IF;
        END IF;
        SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Journal Entries' LIMIT 1;
        SELECT "ID" INTO v_rls_id FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "Name" = 'Record Access: Journal Entries - Readable Rows' LIMIT 1;
        IF v_ent_id IS NOT NULL AND v_rls_id IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."EntityPermission" WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow') THEN
                UPDATE ${mjSchema}."EntityPermission" SET "ReadRLSFilterID" = v_rls_id WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow';
            ELSE
                INSERT INTO ${mjSchema}."EntityPermission" ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "ReadRLSFilterID")
                VALUES (v_ent_id, v_role_id, 'Allow', TRUE, FALSE, FALSE, FALSE, v_rls_id);
            END IF;
        END IF;
        SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Journal Entry Lines' LIMIT 1;
        SELECT "ID" INTO v_rls_id FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "Name" = 'Record Access: Journal Entry Lines - Readable Rows' LIMIT 1;
        IF v_ent_id IS NOT NULL AND v_rls_id IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."EntityPermission" WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow') THEN
                UPDATE ${mjSchema}."EntityPermission" SET "ReadRLSFilterID" = v_rls_id WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow';
            ELSE
                INSERT INTO ${mjSchema}."EntityPermission" ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "ReadRLSFilterID")
                VALUES (v_ent_id, v_role_id, 'Allow', TRUE, FALSE, FALSE, FALSE, v_rls_id);
            END IF;
        END IF;
        SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Tax Liabilities' LIMIT 1;
        SELECT "ID" INTO v_rls_id FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "Name" = 'Record Access: Tax Liabilities - Readable Rows' LIMIT 1;
        IF v_ent_id IS NOT NULL AND v_rls_id IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."EntityPermission" WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow') THEN
                UPDATE ${mjSchema}."EntityPermission" SET "ReadRLSFilterID" = v_rls_id WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow';
            ELSE
                INSERT INTO ${mjSchema}."EntityPermission" ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "ReadRLSFilterID")
                VALUES (v_ent_id, v_role_id, 'Allow', TRUE, FALSE, FALSE, FALSE, v_rls_id);
            END IF;
        END IF;
        SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Company Tax Nexus' LIMIT 1;
        SELECT "ID" INTO v_rls_id FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "Name" = 'Record Access: Company Tax Nexus - Readable Rows' LIMIT 1;
        IF v_ent_id IS NOT NULL AND v_rls_id IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."EntityPermission" WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow') THEN
                UPDATE ${mjSchema}."EntityPermission" SET "ReadRLSFilterID" = v_rls_id WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow';
            ELSE
                INSERT INTO ${mjSchema}."EntityPermission" ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "ReadRLSFilterID")
                VALUES (v_ent_id, v_role_id, 'Allow', TRUE, FALSE, FALSE, FALSE, v_rls_id);
            END IF;
        END IF;
        SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: GL Account Links' LIMIT 1;
        SELECT "ID" INTO v_rls_id FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "Name" = 'Record Access: GL Account Links - Readable Rows' LIMIT 1;
        IF v_ent_id IS NOT NULL AND v_rls_id IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."EntityPermission" WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow') THEN
                UPDATE ${mjSchema}."EntityPermission" SET "ReadRLSFilterID" = v_rls_id WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow';
            ELSE
                INSERT INTO ${mjSchema}."EntityPermission" ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "ReadRLSFilterID")
                VALUES (v_ent_id, v_role_id, 'Allow', TRUE, FALSE, FALSE, FALSE, v_rls_id);
            END IF;
        END IF;
        SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Intercompany Account Matches' LIMIT 1;
        SELECT "ID" INTO v_rls_id FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "Name" = 'Record Access: Intercompany Account Matches - Readable Rows' LIMIT 1;
        IF v_ent_id IS NOT NULL AND v_rls_id IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."EntityPermission" WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow') THEN
                UPDATE ${mjSchema}."EntityPermission" SET "ReadRLSFilterID" = v_rls_id WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow';
            ELSE
                INSERT INTO ${mjSchema}."EntityPermission" ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "ReadRLSFilterID")
                VALUES (v_ent_id, v_role_id, 'Allow', TRUE, FALSE, FALSE, FALSE, v_rls_id);
            END IF;
        END IF;
        SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Intercompany Account Match Dimensions' LIMIT 1;
        SELECT "ID" INTO v_rls_id FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "Name" = 'Record Access: Intercompany Account Match Dimensions - Readable Rows' LIMIT 1;
        IF v_ent_id IS NOT NULL AND v_rls_id IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."EntityPermission" WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow') THEN
                UPDATE ${mjSchema}."EntityPermission" SET "ReadRLSFilterID" = v_rls_id WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow';
            ELSE
                INSERT INTO ${mjSchema}."EntityPermission" ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "ReadRLSFilterID")
                VALUES (v_ent_id, v_role_id, 'Allow', TRUE, FALSE, FALSE, FALSE, v_rls_id);
            END IF;
        END IF;
        SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Finance Exceptions' LIMIT 1;
        SELECT "ID" INTO v_rls_id FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "Name" = 'Record Access: Finance Exceptions - Readable Rows' LIMIT 1;
        IF v_ent_id IS NOT NULL AND v_rls_id IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."EntityPermission" WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow') THEN
                UPDATE ${mjSchema}."EntityPermission" SET "ReadRLSFilterID" = v_rls_id WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow';
            ELSE
                INSERT INTO ${mjSchema}."EntityPermission" ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "ReadRLSFilterID")
                VALUES (v_ent_id, v_role_id, 'Allow', TRUE, FALSE, FALSE, FALSE, v_rls_id);
            END IF;
        END IF;
        SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Journal Entry Line Dimensions' LIMIT 1;
        SELECT "ID" INTO v_rls_id FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "Name" = 'Record Access: Journal Entry Line Dimensions - Readable Rows' LIMIT 1;
        IF v_ent_id IS NOT NULL AND v_rls_id IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."EntityPermission" WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow') THEN
                UPDATE ${mjSchema}."EntityPermission" SET "ReadRLSFilterID" = v_rls_id WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow';
            ELSE
                INSERT INTO ${mjSchema}."EntityPermission" ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "ReadRLSFilterID")
                VALUES (v_ent_id, v_role_id, 'Allow', TRUE, FALSE, FALSE, FALSE, v_rls_id);
            END IF;
        END IF;
        SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: GL Account Link Dimensions' LIMIT 1;
        SELECT "ID" INTO v_rls_id FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "Name" = 'Record Access: GL Account Link Dimensions - Readable Rows' LIMIT 1;
        IF v_ent_id IS NOT NULL AND v_rls_id IS NOT NULL THEN
            IF EXISTS (SELECT 1 FROM ${mjSchema}."EntityPermission" WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow') THEN
                UPDATE ${mjSchema}."EntityPermission" SET "ReadRLSFilterID" = v_rls_id WHERE "EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow';
            ELSE
                INSERT INTO ${mjSchema}."EntityPermission" ("EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "ReadRLSFilterID")
                VALUES (v_ent_id, v_role_id, 'Allow', TRUE, FALSE, FALSE, FALSE, v_rls_id);
            END IF;
        END IF;
    END IF;
END $mj$;

-- Bind Finance role ReadRLSFilterID on MJ_BizApps_Accounting: Finance Exceptions (metadata/entity-permissions/.entity-permissions.json)
DO $mj$
DECLARE
    v_ent_id UUID;
    v_role_id UUID;
    v_rls_id UUID;
BEGIN
    SELECT "ID" INTO v_ent_id FROM ${mjSchema}."Entity" WHERE "Name" = 'MJ_BizApps_Accounting: Finance Exceptions' LIMIT 1;
    SELECT "ID" INTO v_role_id FROM ${mjSchema}."Role" WHERE "Name" = 'Finance' LIMIT 1;
    SELECT "ID" INTO v_rls_id FROM ${mjSchema}."RowLevelSecurityFilter" WHERE "Name" = 'Record Access: Finance Exceptions - Readable Rows' LIMIT 1;
    IF v_ent_id IS NOT NULL AND v_role_id IS NOT NULL AND v_rls_id IS NOT NULL THEN
        IF EXISTS (SELECT 1 FROM ${mjSchema}."EntityPermission" WHERE "ID" = '6D95DAAB-5D05-4003-B67F-26F92A72565F' OR ("EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow')) THEN
            UPDATE ${mjSchema}."EntityPermission" SET "ReadRLSFilterID" = v_rls_id WHERE "ID" = '6D95DAAB-5D05-4003-B67F-26F92A72565F' OR ("EntityID" = v_ent_id AND "RoleID" = v_role_id AND "Type" = 'Allow');
        ELSE
            INSERT INTO ${mjSchema}."EntityPermission" ("ID", "EntityID", "RoleID", "Type", "CanRead", "CanCreate", "CanUpdate", "CanDelete", "ReadRLSFilterID")
            VALUES ('6D95DAAB-5D05-4003-B67F-26F92A72565F', v_ent_id, v_role_id, 'Allow', TRUE, FALSE, FALSE, FALSE, v_rls_id);
        END IF;
    END IF;
END $mj$;
