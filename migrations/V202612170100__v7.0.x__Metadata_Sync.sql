-- =============================================================================================
-- BizApps Accounting v7.0.x -- Metadata_Sync (MJ 6.3 / v7.0.0 release)
-- =============================================================================================
-- Ships all metadata changes since v1.1.0:
--   1. Application `Accounting` (DefaultForNewUser=0, DefaultSequence=540) +
--      Component `AccountingPeriodHealthWidget` (5A73B1F3-F003-412D-931C-130CE50E7C7D).
--   2. Disable schema application `__mj_BizAppsAccounting`.
--   3. Chief of Staff AI Skill `Accounting & Subledger` (FF33EF7B-22BB-4053-BFA3-60B503CA6DFB),
--      AIAgentSkill link to Chief of Staff, and AISkillAction links (Get Records / Get Record).
--   4. EntityField `ParentAccountingCompanyID` Hierarchy closure configuration.
--   5. EntityAccessPolicy (17 rows), RowLevelSecurityFilter (13 rows with PG PlatformVariants),
--      and UI EntityPermission ReadRLSFilterID bindings (13 entities).
--
-- All statements are idempotent and safe to re-run.
-- =============================================================================================

-- 1. Update Application 'Accounting' defaults
UPDATE [${mjSchema}].[Application]
SET [DefaultForNewUser] = 0,
    [DefaultSequence] = 540
WHERE [ID] = '08BC1CF8-7BBE-4798-A933-091BD87547BC';
GO

-- 2. Upsert Component 'AccountingPeriodHealthWidget'
IF EXISTS (SELECT 1 FROM [${mjSchema}].[Component] WHERE [ID] = '5A73B1F3-F003-412D-931C-130CE50E7C7D')
BEGIN
    UPDATE [${mjSchema}].[Component]
    SET [ApplicationID] = '08BC1CF8-7BBE-4798-A933-091BD87547BC',
        [Name] = N'AccountingPeriodHealthWidget',
        [Namespace] = N'Accounting/Widgets',
        [Version] = N'1.0.0',
        [Title] = N'Accounting Period Health',
        [Description] = N'Open and closing fiscal period health, books-closed cutoff status, and pending/posted ledger balances.',
        [Type] = N'Widget',
        [Status] = N'Published',
        [ApprovalStatus] = N'Approved',
        [ExecutionMode] = N'Compiled',
        [DriverClass] = N'AccountingPeriodHealthWidget',
        [Icon] = N'fa-solid fa-calendar-check',
        [Category] = N'Financials',
        [SupportedSurfaces] = N'home,dashboard,desktop-widget',
        [Specification] = N'{"name":"AccountingPeriodHealthWidget","namespace":"Accounting/Widgets","version":"1.0.0","title":"Accounting Period Health","description":"Open and closing fiscal period health, books-closed cutoff status, and pending/posted ledger balances.","type":"widget","driverClass":"AccountingPeriodHealthWidget","defaultColSpan":6,"supportedSurfaces":["home","dashboard","desktop-widget"]}'
    WHERE [ID] = '5A73B1F3-F003-412D-931C-130CE50E7C7D';
END
ELSE
BEGIN
    INSERT INTO [${mjSchema}].[Component] (
        [ID], [ApplicationID], [Name], [Namespace], [Version], [Title], [Description],
        [Type], [Status], [ApprovalStatus], [ExecutionMode], [DriverClass], [Icon],
        [Category], [SupportedSurfaces], [Specification]
    ) VALUES (
        '5A73B1F3-F003-412D-931C-130CE50E7C7D', '08BC1CF8-7BBE-4798-A933-091BD87547BC', N'AccountingPeriodHealthWidget', N'Accounting/Widgets', N'1.0.0', N'Accounting Period Health', N'Open and closing fiscal period health, books-closed cutoff status, and pending/posted ledger balances.',
        N'Widget', N'Published', N'Approved', N'Compiled', N'AccountingPeriodHealthWidget', N'fa-solid fa-calendar-check',
        N'Financials', N'home,dashboard,desktop-widget', N'{"name":"AccountingPeriodHealthWidget","namespace":"Accounting/Widgets","version":"1.0.0","title":"Accounting Period Health","description":"Open and closing fiscal period health, books-closed cutoff status, and pending/posted ledger balances.","type":"widget","driverClass":"AccountingPeriodHealthWidget","defaultColSpan":6,"supportedSurfaces":["home","dashboard","desktop-widget"]}'
    );
END
GO

-- 3. Disable schema application '__mj_BizAppsAccounting'
UPDATE [${mjSchema}].[Application]
SET [Status] = N'Disabled',
    [DefaultForNewUser] = 0
WHERE [Name] = N'__mj_BizAppsAccounting';
GO

-- 4. Upsert Chief of Staff AI Skill 'Accounting & Subledger' and links
DECLARE @SystemUserID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[User] WHERE [Name] = N'System');
IF @SystemUserID IS NOT NULL
BEGIN
    IF EXISTS (SELECT 1 FROM [${mjSchema}].[AISkill] WHERE [ID] = 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB')
    BEGIN
        UPDATE [${mjSchema}].[AISkill]
        SET [Name] = N'Accounting & Subledger',
            [Description] = N'Inspect AR subledger journal entries, GL accounts, dimensions, posting batches, open finance exceptions, tax liabilities, and accounting company close controls through RunView with per-user RLS scoping. Installed by the BizApps Accounting app.',
            [Instructions] = N'# Accounting & Subledger Skill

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
            [Status] = N'Active',
            [ActivationMode] = N'Auto',
            [Category] = N'Finance',
            [IconClass] = N'fa-solid fa-file-invoice-dollar'
        WHERE [ID] = 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB';
    END
    ELSE
    BEGIN
        INSERT INTO [${mjSchema}].[AISkill] (
            [ID], [Name], [Description], [Instructions], [Status], [ActivationMode], [Category], [IconClass], [CreatedByUserID]
        ) VALUES (
            'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB', N'Accounting & Subledger', N'Inspect AR subledger journal entries, GL accounts, dimensions, posting batches, open finance exceptions, tax liabilities, and accounting company close controls through RunView with per-user RLS scoping. Installed by the BizApps Accounting app.', N'# Accounting & Subledger Skill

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
            N'Active', N'Auto', N'Finance', N'fa-solid fa-file-invoice-dollar', @SystemUserID
        );
    END

    DECLARE @CosAgentID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[AIAgent] WHERE [Name] = N'Chief of Staff');
    IF @CosAgentID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[AIAgentSkill] WHERE [ID] = '39D8A7FC-A3C5-4725-9DC1-A50086EF6E89' OR ([AgentID] = @CosAgentID AND [SkillID] = 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB'))
            UPDATE [${mjSchema}].[AIAgentSkill] SET [Status] = N'Active' WHERE [ID] = '39D8A7FC-A3C5-4725-9DC1-A50086EF6E89' OR ([AgentID] = @CosAgentID AND [SkillID] = 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB');
        ELSE
            INSERT INTO [${mjSchema}].[AIAgentSkill] ([ID], [AgentID], [SkillID], [Status]) VALUES ('39D8A7FC-A3C5-4725-9DC1-A50086EF6E89', @CosAgentID, 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB', N'Active');
    END

    DECLARE @ActID_A1C03E10 UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Action] WHERE [Name] = N'Get Records');
    IF @ActID_A1C03E10 IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[AISkillAction] WHERE [ID] = 'A1C03E10-7D24-4B8F-91A2-4E6B8D3F0101' OR ([SkillID] = 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB' AND [ActionID] = @ActID_A1C03E10))
            UPDATE [${mjSchema}].[AISkillAction] SET [Role] = N'Tool', [ExposeToModel] = 1 WHERE [ID] = 'A1C03E10-7D24-4B8F-91A2-4E6B8D3F0101' OR ([SkillID] = 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB' AND [ActionID] = @ActID_A1C03E10);
        ELSE
            INSERT INTO [${mjSchema}].[AISkillAction] ([ID], [SkillID], [ActionID], [Role], [ExposeToModel]) VALUES ('A1C03E10-7D24-4B8F-91A2-4E6B8D3F0101', 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB', @ActID_A1C03E10, N'Tool', 1);
    END
    SET @ActID_A1C03E10 = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Action] WHERE [Name] = N'Get Record');
    IF @ActID_A1C03E10 IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[AISkillAction] WHERE [ID] = 'A1C03E10-7D24-4B8F-91A2-4E6B8D3F0102' OR ([SkillID] = 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB' AND [ActionID] = @ActID_A1C03E10))
            UPDATE [${mjSchema}].[AISkillAction] SET [Role] = N'Tool', [ExposeToModel] = 1 WHERE [ID] = 'A1C03E10-7D24-4B8F-91A2-4E6B8D3F0102' OR ([SkillID] = 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB' AND [ActionID] = @ActID_A1C03E10);
        ELSE
            INSERT INTO [${mjSchema}].[AISkillAction] ([ID], [SkillID], [ActionID], [Role], [ExposeToModel]) VALUES ('A1C03E10-7D24-4B8F-91A2-4E6B8D3F0102', 'FF33EF7B-22BB-4053-BFA3-60B503CA6DFB', @ActID_A1C03E10, N'Tool', 1);
    END
END
GO

-- 5. Set ParentAccountingCompanyID Hierarchy closure configuration
UPDATE ef
SET ef.[Configuration] = N'{"Hierarchy":{"IsHierarchy":true,"MaintainClosure":true,"ClosureInheritanceScope":"Containment","MaxClosureDepth":32}}'
FROM [${mjSchema}].[EntityField] AS ef
INNER JOIN [${mjSchema}].[Entity] AS e ON e.[ID] = ef.[EntityID]
WHERE e.[Name] = N'MJ_BizApps_Accounting: Accounting Company Profiles'
  AND ef.[Name] = N'ParentAccountingCompanyID';
GO

-- 6. Upsert EntityAccessPolicy (17 rows)
BEGIN
    DECLARE @EntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Accounting Company Profiles');
    DECLARE @SrcEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Accounting Company Profiles');
    IF @EntID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = 'AC34DC40-B8AF-54D2-8B30-2A822FA51276')
        BEGIN
            UPDATE [${mjSchema}].[EntityAccessPolicy]
            SET [EntityID] = @EntID, [Name] = N'Accounting Company Profiles - Company Isolation', [Description] = N'Accounting Company Profiles - Company Isolation (Company)',
                [PolicyKind] = N'Company', [SourceEntityID] = @SrcEntID, [TargetRecordField] = N'ID',
                [PrincipalSourceType] = N'Company', [PrincipalIDField] = N'ID',
                [ParentEntityField] = NULL, [ConditionRulesJSON] = NULL,
                [DefaultMaxVisibilityTier] = 1, [InheritUpHierarchy] = 0,
                [PropagatesToLinked] = 1, [CanRead] = 1,
                [CanUpdate] = 1, [CanDelete] = 0, [CanShare] = 0,
                [IsActive] = 1, [Sequence] = 10
            WHERE [ID] = 'AC34DC40-B8AF-54D2-8B30-2A822FA51276';
        END
        ELSE
        BEGIN
            INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
                [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
                [PrincipalSourceType], [PrincipalIDField], [ParentEntityField], [ConditionRulesJSON],
                [DefaultMaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare], [IsActive], [Sequence]
            ) VALUES (
                'AC34DC40-B8AF-54D2-8B30-2A822FA51276', @EntID, N'Accounting Company Profiles - Company Isolation', N'Accounting Company Profiles - Company Isolation (Company)', N'Company', @SrcEntID, N'ID',
                N'Company', N'ID', NULL, NULL,
                1, 0, 1, 1, 1, 0, 0, 1, 10
            );
        END
    END
END
GO
BEGIN
    DECLARE @EntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Accounting Company Profiles');
    DECLARE @SrcEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Accounting Company Profiles');
    IF @EntID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = 'AE55086E-65FB-5E9F-9B1D-AB87FA19F97C')
        BEGIN
            UPDATE [${mjSchema}].[EntityAccessPolicy]
            SET [EntityID] = @EntID, [Name] = N'Accounting Company Profiles - Approval CFO Owner', [Description] = N'Accounting Company Profiles - Approval CFO Owner (Owner)',
                [PolicyKind] = N'Owner', [SourceEntityID] = @SrcEntID, [TargetRecordField] = N'ID',
                [PrincipalSourceType] = N'User', [PrincipalIDField] = N'ApprovalCFOUserID',
                [ParentEntityField] = NULL, [ConditionRulesJSON] = NULL,
                [DefaultMaxVisibilityTier] = 0, [InheritUpHierarchy] = 1,
                [PropagatesToLinked] = 0, [CanRead] = 1,
                [CanUpdate] = 1, [CanDelete] = 0, [CanShare] = 0,
                [IsActive] = 1, [Sequence] = 20
            WHERE [ID] = 'AE55086E-65FB-5E9F-9B1D-AB87FA19F97C';
        END
        ELSE
        BEGIN
            INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
                [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
                [PrincipalSourceType], [PrincipalIDField], [ParentEntityField], [ConditionRulesJSON],
                [DefaultMaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare], [IsActive], [Sequence]
            ) VALUES (
                'AE55086E-65FB-5E9F-9B1D-AB87FA19F97C', @EntID, N'Accounting Company Profiles - Approval CFO Owner', N'Accounting Company Profiles - Approval CFO Owner (Owner)', N'Owner', @SrcEntID, N'ID',
                N'User', N'ApprovalCFOUserID', NULL, NULL,
                0, 1, 0, 1, 1, 0, 0, 1, 20
            );
        END
    END
END
GO
BEGIN
    DECLARE @EntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Accounting Company Profiles');
    DECLARE @SrcEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Accounting Company Profiles');
    IF @EntID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '7A3FEB3E-A8CE-5B4C-A981-AAB20D91E13F')
        BEGIN
            UPDATE [${mjSchema}].[EntityAccessPolicy]
            SET [EntityID] = @EntID, [Name] = N'Accounting Company Profiles - Parent Company Containment', [Description] = N'Accounting Company Profiles - Parent Company Containment (ParentInherit)',
                [PolicyKind] = N'ParentInherit', [SourceEntityID] = @SrcEntID, [TargetRecordField] = N'ID',
                [PrincipalSourceType] = NULL, [PrincipalIDField] = NULL,
                [ParentEntityField] = N'ParentAccountingCompanyID', [ConditionRulesJSON] = NULL,
                [DefaultMaxVisibilityTier] = 1, [InheritUpHierarchy] = 0,
                [PropagatesToLinked] = 0, [CanRead] = 1,
                [CanUpdate] = 0, [CanDelete] = 0, [CanShare] = 0,
                [IsActive] = 1, [Sequence] = 30
            WHERE [ID] = '7A3FEB3E-A8CE-5B4C-A981-AAB20D91E13F';
        END
        ELSE
        BEGIN
            INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
                [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
                [PrincipalSourceType], [PrincipalIDField], [ParentEntityField], [ConditionRulesJSON],
                [DefaultMaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare], [IsActive], [Sequence]
            ) VALUES (
                '7A3FEB3E-A8CE-5B4C-A981-AAB20D91E13F', @EntID, N'Accounting Company Profiles - Parent Company Containment', N'Accounting Company Profiles - Parent Company Containment (ParentInherit)', N'ParentInherit', @SrcEntID, N'ID',
                NULL, NULL, N'ParentAccountingCompanyID', NULL,
                1, 0, 0, 1, 0, 0, 0, 1, 30
            );
        END
    END
END
GO
BEGIN
    DECLARE @EntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: GL Accounts');
    DECLARE @SrcEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: GL Accounts');
    IF @EntID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '69469CE4-63B5-5DE9-988D-DFC3E5BE4D26')
        BEGIN
            UPDATE [${mjSchema}].[EntityAccessPolicy]
            SET [EntityID] = @EntID, [Name] = N'GL Accounts - Company Isolation', [Description] = N'GL Accounts - Company Isolation (Company)',
                [PolicyKind] = N'Company', [SourceEntityID] = @SrcEntID, [TargetRecordField] = N'ID',
                [PrincipalSourceType] = N'Company', [PrincipalIDField] = N'CompanyID',
                [ParentEntityField] = NULL, [ConditionRulesJSON] = NULL,
                [DefaultMaxVisibilityTier] = 1, [InheritUpHierarchy] = 0,
                [PropagatesToLinked] = 1, [CanRead] = 1,
                [CanUpdate] = 1, [CanDelete] = 0, [CanShare] = 0,
                [IsActive] = 1, [Sequence] = 10
            WHERE [ID] = '69469CE4-63B5-5DE9-988D-DFC3E5BE4D26';
        END
        ELSE
        BEGIN
            INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
                [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
                [PrincipalSourceType], [PrincipalIDField], [ParentEntityField], [ConditionRulesJSON],
                [DefaultMaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare], [IsActive], [Sequence]
            ) VALUES (
                '69469CE4-63B5-5DE9-988D-DFC3E5BE4D26', @EntID, N'GL Accounts - Company Isolation', N'GL Accounts - Company Isolation (Company)', N'Company', @SrcEntID, N'ID',
                N'Company', N'CompanyID', NULL, NULL,
                1, 0, 1, 1, 1, 0, 0, 1, 10
            );
        END
    END
END
GO
BEGIN
    DECLARE @EntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Journal Entry Batches');
    DECLARE @SrcEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Journal Entry Batches');
    IF @EntID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '69AF156A-C726-515A-8688-9002B04AA590')
        BEGIN
            UPDATE [${mjSchema}].[EntityAccessPolicy]
            SET [EntityID] = @EntID, [Name] = N'Journal Entry Batches - Company Isolation', [Description] = N'Journal Entry Batches - Company Isolation (Company)',
                [PolicyKind] = N'Company', [SourceEntityID] = @SrcEntID, [TargetRecordField] = N'ID',
                [PrincipalSourceType] = N'Company', [PrincipalIDField] = N'CompanyID',
                [ParentEntityField] = NULL, [ConditionRulesJSON] = NULL,
                [DefaultMaxVisibilityTier] = 1, [InheritUpHierarchy] = 0,
                [PropagatesToLinked] = 1, [CanRead] = 1,
                [CanUpdate] = 1, [CanDelete] = 0, [CanShare] = 0,
                [IsActive] = 1, [Sequence] = 10
            WHERE [ID] = '69AF156A-C726-515A-8688-9002B04AA590';
        END
        ELSE
        BEGIN
            INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
                [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
                [PrincipalSourceType], [PrincipalIDField], [ParentEntityField], [ConditionRulesJSON],
                [DefaultMaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare], [IsActive], [Sequence]
            ) VALUES (
                '69AF156A-C726-515A-8688-9002B04AA590', @EntID, N'Journal Entry Batches - Company Isolation', N'Journal Entry Batches - Company Isolation (Company)', N'Company', @SrcEntID, N'ID',
                N'Company', N'CompanyID', NULL, NULL,
                1, 0, 1, 1, 1, 0, 0, 1, 10
            );
        END
    END
END
GO
BEGIN
    DECLARE @EntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Journal Entries');
    DECLARE @SrcEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Journal Entries');
    IF @EntID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '3FD838A9-2F8E-5824-9980-6D2075FB24A3')
        BEGIN
            UPDATE [${mjSchema}].[EntityAccessPolicy]
            SET [EntityID] = @EntID, [Name] = N'Journal Entries - Company Isolation', [Description] = N'Journal Entries - Company Isolation (Company)',
                [PolicyKind] = N'Company', [SourceEntityID] = @SrcEntID, [TargetRecordField] = N'ID',
                [PrincipalSourceType] = N'Company', [PrincipalIDField] = N'CompanyID',
                [ParentEntityField] = NULL, [ConditionRulesJSON] = NULL,
                [DefaultMaxVisibilityTier] = 1, [InheritUpHierarchy] = 0,
                [PropagatesToLinked] = 1, [CanRead] = 1,
                [CanUpdate] = 1, [CanDelete] = 0, [CanShare] = 0,
                [IsActive] = 1, [Sequence] = 10
            WHERE [ID] = '3FD838A9-2F8E-5824-9980-6D2075FB24A3';
        END
        ELSE
        BEGIN
            INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
                [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
                [PrincipalSourceType], [PrincipalIDField], [ParentEntityField], [ConditionRulesJSON],
                [DefaultMaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare], [IsActive], [Sequence]
            ) VALUES (
                '3FD838A9-2F8E-5824-9980-6D2075FB24A3', @EntID, N'Journal Entries - Company Isolation', N'Journal Entries - Company Isolation (Company)', N'Company', @SrcEntID, N'ID',
                N'Company', N'CompanyID', NULL, NULL,
                1, 0, 1, 1, 1, 0, 0, 1, 10
            );
        END
    END
END
GO
BEGIN
    DECLARE @EntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Journal Entry Lines');
    DECLARE @SrcEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Journal Entries');
    IF @EntID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = 'CC16DAC9-659D-5D77-8FB6-1BE566F8E557')
        BEGIN
            UPDATE [${mjSchema}].[EntityAccessPolicy]
            SET [EntityID] = @EntID, [Name] = N'Journal Entry Lines - Inherit From Journal Entry', [Description] = N'Journal Entry Lines - Inherit From Journal Entry (ParentInherit)',
                [PolicyKind] = N'ParentInherit', [SourceEntityID] = @SrcEntID, [TargetRecordField] = N'ID',
                [PrincipalSourceType] = NULL, [PrincipalIDField] = NULL,
                [ParentEntityField] = N'JournalEntryID', [ConditionRulesJSON] = NULL,
                [DefaultMaxVisibilityTier] = 1, [InheritUpHierarchy] = 0,
                [PropagatesToLinked] = 0, [CanRead] = 1,
                [CanUpdate] = 1, [CanDelete] = 1, [CanShare] = 0,
                [IsActive] = 1, [Sequence] = 10
            WHERE [ID] = 'CC16DAC9-659D-5D77-8FB6-1BE566F8E557';
        END
        ELSE
        BEGIN
            INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
                [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
                [PrincipalSourceType], [PrincipalIDField], [ParentEntityField], [ConditionRulesJSON],
                [DefaultMaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare], [IsActive], [Sequence]
            ) VALUES (
                'CC16DAC9-659D-5D77-8FB6-1BE566F8E557', @EntID, N'Journal Entry Lines - Inherit From Journal Entry', N'Journal Entry Lines - Inherit From Journal Entry (ParentInherit)', N'ParentInherit', @SrcEntID, N'ID',
                NULL, NULL, N'JournalEntryID', NULL,
                1, 0, 0, 1, 1, 1, 0, 1, 10
            );
        END
    END
END
GO
BEGIN
    DECLARE @EntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Tax Liabilities');
    DECLARE @SrcEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Tax Liabilities');
    IF @EntID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '8E8F4EBC-5730-5CB1-8EC2-6A6FBDA019C7')
        BEGIN
            UPDATE [${mjSchema}].[EntityAccessPolicy]
            SET [EntityID] = @EntID, [Name] = N'Tax Liabilities - Company Isolation', [Description] = N'Tax Liabilities - Company Isolation (Company)',
                [PolicyKind] = N'Company', [SourceEntityID] = @SrcEntID, [TargetRecordField] = N'ID',
                [PrincipalSourceType] = N'Company', [PrincipalIDField] = N'CompanyID',
                [ParentEntityField] = NULL, [ConditionRulesJSON] = NULL,
                [DefaultMaxVisibilityTier] = 1, [InheritUpHierarchy] = 0,
                [PropagatesToLinked] = 0, [CanRead] = 1,
                [CanUpdate] = 1, [CanDelete] = 0, [CanShare] = 0,
                [IsActive] = 1, [Sequence] = 10
            WHERE [ID] = '8E8F4EBC-5730-5CB1-8EC2-6A6FBDA019C7';
        END
        ELSE
        BEGIN
            INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
                [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
                [PrincipalSourceType], [PrincipalIDField], [ParentEntityField], [ConditionRulesJSON],
                [DefaultMaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare], [IsActive], [Sequence]
            ) VALUES (
                '8E8F4EBC-5730-5CB1-8EC2-6A6FBDA019C7', @EntID, N'Tax Liabilities - Company Isolation', N'Tax Liabilities - Company Isolation (Company)', N'Company', @SrcEntID, N'ID',
                N'Company', N'CompanyID', NULL, NULL,
                1, 0, 0, 1, 1, 0, 0, 1, 10
            );
        END
    END
END
GO
BEGIN
    DECLARE @EntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Company Tax Nexus');
    DECLARE @SrcEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Company Tax Nexus');
    IF @EntID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '02200ACD-245E-5B2D-AA51-A0C42957A992')
        BEGIN
            UPDATE [${mjSchema}].[EntityAccessPolicy]
            SET [EntityID] = @EntID, [Name] = N'Company Tax Nexus - Company Isolation', [Description] = N'Company Tax Nexus - Company Isolation (Company)',
                [PolicyKind] = N'Company', [SourceEntityID] = @SrcEntID, [TargetRecordField] = N'ID',
                [PrincipalSourceType] = N'Company', [PrincipalIDField] = N'CompanyID',
                [ParentEntityField] = NULL, [ConditionRulesJSON] = NULL,
                [DefaultMaxVisibilityTier] = 1, [InheritUpHierarchy] = 0,
                [PropagatesToLinked] = 0, [CanRead] = 1,
                [CanUpdate] = 1, [CanDelete] = 0, [CanShare] = 0,
                [IsActive] = 1, [Sequence] = 10
            WHERE [ID] = '02200ACD-245E-5B2D-AA51-A0C42957A992';
        END
        ELSE
        BEGIN
            INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
                [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
                [PrincipalSourceType], [PrincipalIDField], [ParentEntityField], [ConditionRulesJSON],
                [DefaultMaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare], [IsActive], [Sequence]
            ) VALUES (
                '02200ACD-245E-5B2D-AA51-A0C42957A992', @EntID, N'Company Tax Nexus - Company Isolation', N'Company Tax Nexus - Company Isolation (Company)', N'Company', @SrcEntID, N'ID',
                N'Company', N'CompanyID', NULL, NULL,
                1, 0, 0, 1, 1, 0, 0, 1, 10
            );
        END
    END
END
GO
BEGIN
    DECLARE @EntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: GL Account Links');
    DECLARE @SrcEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: GL Accounts');
    IF @EntID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = 'E59DD1EC-D551-5A86-96ED-C79003B67E04')
        BEGIN
            UPDATE [${mjSchema}].[EntityAccessPolicy]
            SET [EntityID] = @EntID, [Name] = N'GL Account Links - Inherit From GL Account', [Description] = N'GL Account Links - Inherit From GL Account (ParentInherit)',
                [PolicyKind] = N'ParentInherit', [SourceEntityID] = @SrcEntID, [TargetRecordField] = N'ID',
                [PrincipalSourceType] = NULL, [PrincipalIDField] = NULL,
                [ParentEntityField] = N'GLAccountID', [ConditionRulesJSON] = NULL,
                [DefaultMaxVisibilityTier] = 1, [InheritUpHierarchy] = 0,
                [PropagatesToLinked] = 0, [CanRead] = 1,
                [CanUpdate] = 1, [CanDelete] = 1, [CanShare] = 0,
                [IsActive] = 1, [Sequence] = 10
            WHERE [ID] = 'E59DD1EC-D551-5A86-96ED-C79003B67E04';
        END
        ELSE
        BEGIN
            INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
                [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
                [PrincipalSourceType], [PrincipalIDField], [ParentEntityField], [ConditionRulesJSON],
                [DefaultMaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare], [IsActive], [Sequence]
            ) VALUES (
                'E59DD1EC-D551-5A86-96ED-C79003B67E04', @EntID, N'GL Account Links - Inherit From GL Account', N'GL Account Links - Inherit From GL Account (ParentInherit)', N'ParentInherit', @SrcEntID, N'ID',
                NULL, NULL, N'GLAccountID', NULL,
                1, 0, 0, 1, 1, 1, 0, 1, 10
            );
        END
    END
END
GO
BEGIN
    DECLARE @EntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Intercompany Account Matches');
    DECLARE @SrcEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Intercompany Account Matches');
    IF @EntID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '604087A7-1D25-579F-90E6-103FC7886353')
        BEGIN
            UPDATE [${mjSchema}].[EntityAccessPolicy]
            SET [EntityID] = @EntID, [Name] = N'Intercompany Account Matches - Source Company Isolation', [Description] = N'Intercompany Account Matches - Source Company Isolation (Company)',
                [PolicyKind] = N'Company', [SourceEntityID] = @SrcEntID, [TargetRecordField] = N'ID',
                [PrincipalSourceType] = N'Company', [PrincipalIDField] = N'SourceCompanyID',
                [ParentEntityField] = NULL, [ConditionRulesJSON] = NULL,
                [DefaultMaxVisibilityTier] = 1, [InheritUpHierarchy] = 0,
                [PropagatesToLinked] = 0, [CanRead] = 1,
                [CanUpdate] = 1, [CanDelete] = 0, [CanShare] = 0,
                [IsActive] = 1, [Sequence] = 10
            WHERE [ID] = '604087A7-1D25-579F-90E6-103FC7886353';
        END
        ELSE
        BEGIN
            INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
                [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
                [PrincipalSourceType], [PrincipalIDField], [ParentEntityField], [ConditionRulesJSON],
                [DefaultMaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare], [IsActive], [Sequence]
            ) VALUES (
                '604087A7-1D25-579F-90E6-103FC7886353', @EntID, N'Intercompany Account Matches - Source Company Isolation', N'Intercompany Account Matches - Source Company Isolation (Company)', N'Company', @SrcEntID, N'ID',
                N'Company', N'SourceCompanyID', NULL, NULL,
                1, 0, 0, 1, 1, 0, 0, 1, 10
            );
        END
    END
END
GO
BEGIN
    DECLARE @EntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Intercompany Account Matches');
    DECLARE @SrcEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Intercompany Account Matches');
    IF @EntID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '4A86CBB2-5DE6-5848-A08F-F4C030BB5A3D')
        BEGIN
            UPDATE [${mjSchema}].[EntityAccessPolicy]
            SET [EntityID] = @EntID, [Name] = N'Intercompany Account Matches - Target Company Isolation', [Description] = N'Intercompany Account Matches - Target Company Isolation (Company)',
                [PolicyKind] = N'Company', [SourceEntityID] = @SrcEntID, [TargetRecordField] = N'ID',
                [PrincipalSourceType] = N'Company', [PrincipalIDField] = N'TargetCompanyID',
                [ParentEntityField] = NULL, [ConditionRulesJSON] = NULL,
                [DefaultMaxVisibilityTier] = 1, [InheritUpHierarchy] = 0,
                [PropagatesToLinked] = 0, [CanRead] = 1,
                [CanUpdate] = 1, [CanDelete] = 0, [CanShare] = 0,
                [IsActive] = 1, [Sequence] = 20
            WHERE [ID] = '4A86CBB2-5DE6-5848-A08F-F4C030BB5A3D';
        END
        ELSE
        BEGIN
            INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
                [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
                [PrincipalSourceType], [PrincipalIDField], [ParentEntityField], [ConditionRulesJSON],
                [DefaultMaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare], [IsActive], [Sequence]
            ) VALUES (
                '4A86CBB2-5DE6-5848-A08F-F4C030BB5A3D', @EntID, N'Intercompany Account Matches - Target Company Isolation', N'Intercompany Account Matches - Target Company Isolation (Company)', N'Company', @SrcEntID, N'ID',
                N'Company', N'TargetCompanyID', NULL, NULL,
                1, 0, 0, 1, 1, 0, 0, 1, 20
            );
        END
    END
END
GO
BEGIN
    DECLARE @EntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Intercompany Account Match Dimensions');
    DECLARE @SrcEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Intercompany Account Matches');
    IF @EntID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '001BC38B-7A34-5FB2-8F38-3F68406F90B0')
        BEGIN
            UPDATE [${mjSchema}].[EntityAccessPolicy]
            SET [EntityID] = @EntID, [Name] = N'Intercompany Account Match Dimensions - Inherit From Match', [Description] = N'Intercompany Account Match Dimensions - Inherit From Match (ParentInherit)',
                [PolicyKind] = N'ParentInherit', [SourceEntityID] = @SrcEntID, [TargetRecordField] = N'ID',
                [PrincipalSourceType] = NULL, [PrincipalIDField] = NULL,
                [ParentEntityField] = N'IntercompanyAccountMatchID', [ConditionRulesJSON] = NULL,
                [DefaultMaxVisibilityTier] = 1, [InheritUpHierarchy] = 0,
                [PropagatesToLinked] = 0, [CanRead] = 1,
                [CanUpdate] = 1, [CanDelete] = 1, [CanShare] = 0,
                [IsActive] = 1, [Sequence] = 10
            WHERE [ID] = '001BC38B-7A34-5FB2-8F38-3F68406F90B0';
        END
        ELSE
        BEGIN
            INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
                [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
                [PrincipalSourceType], [PrincipalIDField], [ParentEntityField], [ConditionRulesJSON],
                [DefaultMaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare], [IsActive], [Sequence]
            ) VALUES (
                '001BC38B-7A34-5FB2-8F38-3F68406F90B0', @EntID, N'Intercompany Account Match Dimensions - Inherit From Match', N'Intercompany Account Match Dimensions - Inherit From Match (ParentInherit)', N'ParentInherit', @SrcEntID, N'ID',
                NULL, NULL, N'IntercompanyAccountMatchID', NULL,
                1, 0, 0, 1, 1, 1, 0, 1, 10
            );
        END
    END
END
GO
BEGIN
    DECLARE @EntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Finance Exceptions');
    DECLARE @SrcEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Finance Exceptions');
    IF @EntID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '46E7D6EB-0414-5E33-BDD3-81A8FDF96E3F')
        BEGIN
            UPDATE [${mjSchema}].[EntityAccessPolicy]
            SET [EntityID] = @EntID, [Name] = N'Finance Exceptions - Company Isolation', [Description] = N'Finance Exceptions - Company Isolation (Company)',
                [PolicyKind] = N'Company', [SourceEntityID] = @SrcEntID, [TargetRecordField] = N'ID',
                [PrincipalSourceType] = N'Company', [PrincipalIDField] = N'CompanyID',
                [ParentEntityField] = NULL, [ConditionRulesJSON] = NULL,
                [DefaultMaxVisibilityTier] = 1, [InheritUpHierarchy] = 0,
                [PropagatesToLinked] = 1, [CanRead] = 1,
                [CanUpdate] = 1, [CanDelete] = 0, [CanShare] = 0,
                [IsActive] = 1, [Sequence] = 10
            WHERE [ID] = '46E7D6EB-0414-5E33-BDD3-81A8FDF96E3F';
        END
        ELSE
        BEGIN
            INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
                [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
                [PrincipalSourceType], [PrincipalIDField], [ParentEntityField], [ConditionRulesJSON],
                [DefaultMaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare], [IsActive], [Sequence]
            ) VALUES (
                '46E7D6EB-0414-5E33-BDD3-81A8FDF96E3F', @EntID, N'Finance Exceptions - Company Isolation', N'Finance Exceptions - Company Isolation (Company)', N'Company', @SrcEntID, N'ID',
                N'Company', N'CompanyID', NULL, NULL,
                1, 0, 1, 1, 1, 0, 0, 1, 10
            );
        END
    END
END
GO
BEGIN
    DECLARE @EntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Finance Exceptions');
    DECLARE @SrcEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Finance Exceptions');
    IF @EntID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = 'B964A524-2C9D-5CA7-A366-5D890A90D225')
        BEGIN
            UPDATE [${mjSchema}].[EntityAccessPolicy]
            SET [EntityID] = @EntID, [Name] = N'Finance Exceptions - Source Creator Owner', [Description] = N'Finance Exceptions - Source Creator Owner (Owner)',
                [PolicyKind] = N'Owner', [SourceEntityID] = @SrcEntID, [TargetRecordField] = N'ID',
                [PrincipalSourceType] = N'User', [PrincipalIDField] = N'SourceCreatedByUserID',
                [ParentEntityField] = NULL, [ConditionRulesJSON] = NULL,
                [DefaultMaxVisibilityTier] = 0, [InheritUpHierarchy] = 1,
                [PropagatesToLinked] = 0, [CanRead] = 1,
                [CanUpdate] = 0, [CanDelete] = 0, [CanShare] = 0,
                [IsActive] = 1, [Sequence] = 20
            WHERE [ID] = 'B964A524-2C9D-5CA7-A366-5D890A90D225';
        END
        ELSE
        BEGIN
            INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
                [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
                [PrincipalSourceType], [PrincipalIDField], [ParentEntityField], [ConditionRulesJSON],
                [DefaultMaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare], [IsActive], [Sequence]
            ) VALUES (
                'B964A524-2C9D-5CA7-A366-5D890A90D225', @EntID, N'Finance Exceptions - Source Creator Owner', N'Finance Exceptions - Source Creator Owner (Owner)', N'Owner', @SrcEntID, N'ID',
                N'User', N'SourceCreatedByUserID', NULL, NULL,
                0, 1, 0, 1, 0, 0, 0, 1, 20
            );
        END
    END
END
GO
BEGIN
    DECLARE @EntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Journal Entry Line Dimensions');
    DECLARE @SrcEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Journal Entries');
    IF @EntID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '4DAD7D99-4712-5AC6-8E47-BF1149B62FD8')
        BEGIN
            UPDATE [${mjSchema}].[EntityAccessPolicy]
            SET [EntityID] = @EntID, [Name] = N'Journal Entry Line Dimensions - Scope Via Journal Entry', [Description] = N'Inherits multi-company access from JournalEntry via JournalEntryLineID.',
                [PolicyKind] = N'CustomProjector', [SourceEntityID] = @SrcEntID, [TargetRecordField] = N'ID',
                [PrincipalSourceType] = NULL, [PrincipalIDField] = NULL,
                [ParentEntityField] = NULL, [ConditionRulesJSON] = NULL,
                [DefaultMaxVisibilityTier] = 1, [InheritUpHierarchy] = 0,
                [PropagatesToLinked] = 0, [CanRead] = 1,
                [CanUpdate] = 1, [CanDelete] = 0, [CanShare] = 0,
                [IsActive] = 1, [Sequence] = 10
            WHERE [ID] = '4DAD7D99-4712-5AC6-8E47-BF1149B62FD8';
        END
        ELSE
        BEGIN
            INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
                [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
                [PrincipalSourceType], [PrincipalIDField], [ParentEntityField], [ConditionRulesJSON],
                [DefaultMaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare], [IsActive], [Sequence]
            ) VALUES (
                '4DAD7D99-4712-5AC6-8E47-BF1149B62FD8', @EntID, N'Journal Entry Line Dimensions - Scope Via Journal Entry', N'Inherits multi-company access from JournalEntry via JournalEntryLineID.', N'CustomProjector', @SrcEntID, N'ID',
                NULL, NULL, NULL, NULL,
                1, 0, 0, 1, 1, 0, 0, 1, 10
            );
        END
    END
END
GO
BEGIN
    DECLARE @EntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: GL Account Link Dimensions');
    DECLARE @SrcEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: GL Accounts');
    IF @EntID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '308A4C7E-F9B1-5913-B0F6-B8B3FEED20DB')
        BEGIN
            UPDATE [${mjSchema}].[EntityAccessPolicy]
            SET [EntityID] = @EntID, [Name] = N'GL Account Link Dimensions - Scope Via GL Account', [Description] = N'Inherits multi-company access from GLAccount via GLAccountLinkID.',
                [PolicyKind] = N'CustomProjector', [SourceEntityID] = @SrcEntID, [TargetRecordField] = N'ID',
                [PrincipalSourceType] = NULL, [PrincipalIDField] = NULL,
                [ParentEntityField] = NULL, [ConditionRulesJSON] = NULL,
                [DefaultMaxVisibilityTier] = 1, [InheritUpHierarchy] = 0,
                [PropagatesToLinked] = 0, [CanRead] = 1,
                [CanUpdate] = 1, [CanDelete] = 0, [CanShare] = 0,
                [IsActive] = 1, [Sequence] = 10
            WHERE [ID] = '308A4C7E-F9B1-5913-B0F6-B8B3FEED20DB';
        END
        ELSE
        BEGIN
            INSERT INTO [${mjSchema}].[EntityAccessPolicy] (
                [ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
                [PrincipalSourceType], [PrincipalIDField], [ParentEntityField], [ConditionRulesJSON],
                [DefaultMaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare], [IsActive], [Sequence]
            ) VALUES (
                '308A4C7E-F9B1-5913-B0F6-B8B3FEED20DB', @EntID, N'GL Account Link Dimensions - Scope Via GL Account', N'Inherits multi-company access from GLAccount via GLAccountLinkID.', N'CustomProjector', @SrcEntID, N'ID',
                NULL, NULL, NULL, NULL,
                1, 0, 0, 1, 1, 0, 0, 1, 10
            );
        END
    END
END
GO

-- 7. Upsert RowLevelSecurityFilter (13 rows with PlatformVariants)
IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '554AB075-9EAA-56D7-93D1-1DF1B9B4A72D')
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Accounting Company Profiles - Readable Rows',
        [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Accounting Company Profiles.',
        [FilterText] = N'(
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
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     \"ID\" IN (\n        SELECT rhc_p.\"DescendantUUID\"\n        FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n            ON rag.\"EntityID\" = rhc_p.\"EntityID\"\n           AND rag.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rhc_p.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rhc_p.\"InheritanceScope\" = ''Containment''\n          AND rhc_p.\"Depth\" > 0\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rhc_p.\"DescendantUUID\"\n        FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n            ON rag_b.\"EntityID\" = rhc_p.\"EntityID\"\n           AND rag_b.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n        WHERE rhc_p.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rhc_p.\"InheritanceScope\" = ''Containment''\n          AND rhc_p.\"Depth\" > 0\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '554AB075-9EAA-56D7-93D1-1DF1B9B4A72D';
END
ELSE
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('554AB075-9EAA-56D7-93D1-1DF1B9B4A72D', N'Record Access: Accounting Company Profiles - Readable Rows', N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Accounting Company Profiles.', N'(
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
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     \"ID\" IN (\n        SELECT rhc_p.\"DescendantUUID\"\n        FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n            ON rag.\"EntityID\" = rhc_p.\"EntityID\"\n           AND rag.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rhc_p.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rhc_p.\"InheritanceScope\" = ''Containment''\n          AND rhc_p.\"Depth\" > 0\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rhc_p.\"DescendantUUID\"\n        FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n            ON rag_b.\"EntityID\" = rhc_p.\"EntityID\"\n           AND rag_b.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n        WHERE rhc_p.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rhc_p.\"InheritanceScope\" = ''Containment''\n          AND rhc_p.\"Depth\" > 0\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
GO
IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '044BB41A-EA20-5152-8768-8592CAA7CC8F')
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: GL Accounts - Readable Rows',
        [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: GL Accounts.',
        [FilterText] = N'(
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
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '044BB41A-EA20-5152-8768-8592CAA7CC8F';
END
ELSE
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('044BB41A-EA20-5152-8768-8592CAA7CC8F', N'Record Access: GL Accounts - Readable Rows', N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: GL Accounts.', N'(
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
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
GO
IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '97D9F105-02A7-5720-A583-0219773412C5')
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Journal Entry Batches - Readable Rows',
        [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entry Batches.',
        [FilterText] = N'(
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
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''87AD37E9-62F9-4F0E-A15B-F64ADF009112''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''87AD37E9-62F9-4F0E-A15B-F64ADF009112''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '97D9F105-02A7-5720-A583-0219773412C5';
END
ELSE
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('97D9F105-02A7-5720-A583-0219773412C5', N'Record Access: Journal Entry Batches - Readable Rows', N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entry Batches.', N'(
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
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''87AD37E9-62F9-4F0E-A15B-F64ADF009112''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''87AD37E9-62F9-4F0E-A15B-F64ADF009112''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
GO
IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'F595081E-3264-52A7-BE7E-58F93F410855')
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Journal Entries - Readable Rows',
        [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entries.',
        [FilterText] = N'(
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
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'F595081E-3264-52A7-BE7E-58F93F410855';
END
ELSE
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('F595081E-3264-52A7-BE7E-58F93F410855', N'Record Access: Journal Entries - Readable Rows', N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entries.', N'(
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
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
GO
IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '761A86D6-B406-5E64-B03F-11303D50D9E4')
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Journal Entry Lines - Readable Rows',
        [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entry Lines.',
        [FilterText] = N'(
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
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''D70C29F6-F5A1-472C-B267-67CE7C2C2319''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''D70C29F6-F5A1-472C-B267-67CE7C2C2319''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"JournalEntryID\" IS NOT NULL\n        AND     \"JournalEntryID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"JournalEntryID\" IS NOT NULL\n        AND     \"JournalEntryID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '761A86D6-B406-5E64-B03F-11303D50D9E4';
END
ELSE
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('761A86D6-B406-5E64-B03F-11303D50D9E4', N'Record Access: Journal Entry Lines - Readable Rows', N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entry Lines.', N'(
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
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''D70C29F6-F5A1-472C-B267-67CE7C2C2319''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''D70C29F6-F5A1-472C-B267-67CE7C2C2319''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"JournalEntryID\" IS NOT NULL\n        AND     \"JournalEntryID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"JournalEntryID\" IS NOT NULL\n        AND     \"JournalEntryID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
GO
IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'E6D8CC89-FD51-5B72-B78F-2149B0FA4582')
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Tax Liabilities - Readable Rows',
        [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Tax Liabilities.',
        [FilterText] = N'(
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
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''225AD8BA-D5D8-4C9F-8FAF-55243A69518F''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''225AD8BA-D5D8-4C9F-8FAF-55243A69518F''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'E6D8CC89-FD51-5B72-B78F-2149B0FA4582';
END
ELSE
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('E6D8CC89-FD51-5B72-B78F-2149B0FA4582', N'Record Access: Tax Liabilities - Readable Rows', N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Tax Liabilities.', N'(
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
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''225AD8BA-D5D8-4C9F-8FAF-55243A69518F''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''225AD8BA-D5D8-4C9F-8FAF-55243A69518F''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
GO
IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'A23B622A-EE36-5195-A3F7-C21CD163929F')
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Company Tax Nexus - Readable Rows',
        [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Company Tax Nexus.',
        [FilterText] = N'(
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
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''7441813D-B9A2-47FC-BFF8-784628B7C78F''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''7441813D-B9A2-47FC-BFF8-784628B7C78F''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'A23B622A-EE36-5195-A3F7-C21CD163929F';
END
ELSE
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('A23B622A-EE36-5195-A3F7-C21CD163929F', N'Record Access: Company Tax Nexus - Readable Rows', N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Company Tax Nexus.', N'(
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
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''7441813D-B9A2-47FC-BFF8-784628B7C78F''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''7441813D-B9A2-47FC-BFF8-784628B7C78F''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
GO
IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'F450038D-8E3C-5B60-8AAB-D71EEF67714B')
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: GL Account Links - Readable Rows',
        [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: GL Account Links.',
        [FilterText] = N'(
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
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''ED8DE594-26FD-4834-9DE7-B955681AC228''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''ED8DE594-26FD-4834-9DE7-B955681AC228''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"GLAccountID\" IS NOT NULL\n        AND     \"GLAccountID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"GLAccountID\" IS NOT NULL\n        AND     \"GLAccountID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'F450038D-8E3C-5B60-8AAB-D71EEF67714B';
END
ELSE
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('F450038D-8E3C-5B60-8AAB-D71EEF67714B', N'Record Access: GL Account Links - Readable Rows', N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: GL Account Links.', N'(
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
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''ED8DE594-26FD-4834-9DE7-B955681AC228''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''ED8DE594-26FD-4834-9DE7-B955681AC228''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"GLAccountID\" IS NOT NULL\n        AND     \"GLAccountID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"GLAccountID\" IS NOT NULL\n        AND     \"GLAccountID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
GO
IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '8C3D4DB9-5746-59B7-9FB6-87728FD3C577')
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Intercompany Account Matches - Readable Rows',
        [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Intercompany Account Matches.',
        [FilterText] = N'(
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
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '8C3D4DB9-5746-59B7-9FB6-87728FD3C577';
END
ELSE
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('8C3D4DB9-5746-59B7-9FB6-87728FD3C577', N'Record Access: Intercompany Account Matches - Readable Rows', N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Intercompany Account Matches.', N'(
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
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
GO
IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'C6837064-9E42-526A-AC6D-A2FFB052083D')
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Intercompany Account Match Dimensions - Readable Rows',
        [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Intercompany Account Match Dimensions.',
        [FilterText] = N'(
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
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"IntercompanyAccountMatchID\" IS NOT NULL\n        AND     \"IntercompanyAccountMatchID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"IntercompanyAccountMatchID\" IS NOT NULL\n        AND     \"IntercompanyAccountMatchID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'C6837064-9E42-526A-AC6D-A2FFB052083D';
END
ELSE
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('C6837064-9E42-526A-AC6D-A2FFB052083D', N'Record Access: Intercompany Account Match Dimensions - Readable Rows', N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Intercompany Account Match Dimensions.', N'(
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
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"IntercompanyAccountMatchID\" IS NOT NULL\n        AND     \"IntercompanyAccountMatchID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"IntercompanyAccountMatchID\" IS NOT NULL\n        AND     \"IntercompanyAccountMatchID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
GO
IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '5FC225A4-A66D-528C-B42A-8C6D2A85D68A')
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Finance Exceptions - Readable Rows',
        [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Finance Exceptions.',
        [FilterText] = N'(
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
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''25D46762-4EA5-4FD5-A99F-F5870F72164C''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''25D46762-4EA5-4FD5-A99F-F5870F72164C''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '5FC225A4-A66D-528C-B42A-8C6D2A85D68A';
END
ELSE
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('5FC225A4-A66D-528C-B42A-8C6D2A85D68A', N'Record Access: Finance Exceptions - Readable Rows', N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Finance Exceptions.', N'(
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
)', N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''25D46762-4EA5-4FD5-A99F-F5870F72164C''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''25D46762-4EA5-4FD5-A99F-F5870F72164C''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
GO
IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'E8FDCD5B-4113-5AF2-AA28-07E1101944A8')
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Journal Entry Line Dimensions - Readable Rows',
        [Description] = N'Native acyclic RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entry Line Dimensions via MJ_BizApps_Accounting: Journal Entries.',
        [FilterText] = N'(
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
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"JournalEntryLineID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_bizappsaccounting\".\"JournalEntryLine\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n            ON rag.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n           AND rag.\"RecordUUID\" = j0.\"JournalEntryID\"\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR \"JournalEntryLineID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_bizappsaccounting\".\"JournalEntryLine\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n            ON rag_b.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n           AND rag_b.\"RecordUUID\" = j0.\"JournalEntryID\"\n        WHERE rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'E8FDCD5B-4113-5AF2-AA28-07E1101944A8';
END
ELSE
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('E8FDCD5B-4113-5AF2-AA28-07E1101944A8', N'Record Access: Journal Entry Line Dimensions - Readable Rows', N'Native acyclic RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entry Line Dimensions via MJ_BizApps_Accounting: Journal Entries.', N'(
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
)', N'{"FilterText":{"postgresql":"(\n    \"JournalEntryLineID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_bizappsaccounting\".\"JournalEntryLine\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n            ON rag.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n           AND rag.\"RecordUUID\" = j0.\"JournalEntryID\"\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR \"JournalEntryLineID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_bizappsaccounting\".\"JournalEntryLine\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n            ON rag_b.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n           AND rag_b.\"RecordUUID\" = j0.\"JournalEntryID\"\n        WHERE rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
GO
IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '89503886-87CB-5F69-965D-60AD42EA51E4')
BEGIN
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: GL Account Link Dimensions - Readable Rows',
        [Description] = N'Native acyclic RecordAccessGrant read filter for MJ_BizApps_Accounting: GL Account Link Dimensions via MJ_BizApps_Accounting: GL Accounts.',
        [FilterText] = N'(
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
)',
        [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"GLAccountLinkID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_bizappsaccounting\".\"GLAccountLink\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n            ON rag.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n           AND rag.\"RecordUUID\" = j0.\"GLAccountID\"\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR \"GLAccountLinkID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_bizappsaccounting\".\"GLAccountLink\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n            ON rag_b.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n           AND rag_b.\"RecordUUID\" = j0.\"GLAccountID\"\n        WHERE rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '89503886-87CB-5F69-965D-60AD42EA51E4';
END
ELSE
BEGIN
    INSERT INTO [${mjSchema}].[RowLevelSecurityFilter] ([ID], [Name], [Description], [FilterText], [PlatformVariants])
    VALUES ('89503886-87CB-5F69-965D-60AD42EA51E4', N'Record Access: GL Account Link Dimensions - Readable Rows', N'Native acyclic RecordAccessGrant read filter for MJ_BizApps_Accounting: GL Account Link Dimensions via MJ_BizApps_Accounting: GL Accounts.', N'(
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
)', N'{"FilterText":{"postgresql":"(\n    \"GLAccountLinkID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_bizappsaccounting\".\"GLAccountLink\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n            ON rag.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n           AND rag.\"RecordUUID\" = j0.\"GLAccountID\"\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR \"GLAccountLinkID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_bizappsaccounting\".\"GLAccountLink\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n            ON rag_b.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n           AND rag_b.\"RecordUUID\" = j0.\"GLAccountID\"\n        WHERE rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
END
GO

-- 8. Bind UI Role EntityPermission.ReadRLSFilterID (13 entities)
BEGIN
    DECLARE @PEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Accounting Company Profiles');
    DECLARE @PRoleID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Role] WHERE [Name] = N'UI');
    DECLARE @PRlsID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [Name] = N'Record Access: Accounting Company Profiles - Readable Rows');
    IF @PEntID IS NOT NULL AND @PRoleID IS NOT NULL AND @PRlsID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityPermission] WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow')
            UPDATE [${mjSchema}].[EntityPermission] SET [ReadRLSFilterID] = @PRlsID WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow';
        ELSE
            INSERT INTO [${mjSchema}].[EntityPermission] ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [ReadRLSFilterID])
            VALUES (@PEntID, @PRoleID, N'Allow', 1, 0, 0, 0, @PRlsID);
    END
END
GO
BEGIN
    DECLARE @PEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: GL Accounts');
    DECLARE @PRoleID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Role] WHERE [Name] = N'UI');
    DECLARE @PRlsID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [Name] = N'Record Access: GL Accounts - Readable Rows');
    IF @PEntID IS NOT NULL AND @PRoleID IS NOT NULL AND @PRlsID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityPermission] WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow')
            UPDATE [${mjSchema}].[EntityPermission] SET [ReadRLSFilterID] = @PRlsID WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow';
        ELSE
            INSERT INTO [${mjSchema}].[EntityPermission] ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [ReadRLSFilterID])
            VALUES (@PEntID, @PRoleID, N'Allow', 1, 0, 0, 0, @PRlsID);
    END
END
GO
BEGIN
    DECLARE @PEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Journal Entry Batches');
    DECLARE @PRoleID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Role] WHERE [Name] = N'UI');
    DECLARE @PRlsID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [Name] = N'Record Access: Journal Entry Batches - Readable Rows');
    IF @PEntID IS NOT NULL AND @PRoleID IS NOT NULL AND @PRlsID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityPermission] WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow')
            UPDATE [${mjSchema}].[EntityPermission] SET [ReadRLSFilterID] = @PRlsID WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow';
        ELSE
            INSERT INTO [${mjSchema}].[EntityPermission] ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [ReadRLSFilterID])
            VALUES (@PEntID, @PRoleID, N'Allow', 1, 0, 0, 0, @PRlsID);
    END
END
GO
BEGIN
    DECLARE @PEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Journal Entries');
    DECLARE @PRoleID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Role] WHERE [Name] = N'UI');
    DECLARE @PRlsID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [Name] = N'Record Access: Journal Entries - Readable Rows');
    IF @PEntID IS NOT NULL AND @PRoleID IS NOT NULL AND @PRlsID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityPermission] WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow')
            UPDATE [${mjSchema}].[EntityPermission] SET [ReadRLSFilterID] = @PRlsID WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow';
        ELSE
            INSERT INTO [${mjSchema}].[EntityPermission] ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [ReadRLSFilterID])
            VALUES (@PEntID, @PRoleID, N'Allow', 1, 0, 0, 0, @PRlsID);
    END
END
GO
BEGIN
    DECLARE @PEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Journal Entry Lines');
    DECLARE @PRoleID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Role] WHERE [Name] = N'UI');
    DECLARE @PRlsID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [Name] = N'Record Access: Journal Entry Lines - Readable Rows');
    IF @PEntID IS NOT NULL AND @PRoleID IS NOT NULL AND @PRlsID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityPermission] WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow')
            UPDATE [${mjSchema}].[EntityPermission] SET [ReadRLSFilterID] = @PRlsID WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow';
        ELSE
            INSERT INTO [${mjSchema}].[EntityPermission] ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [ReadRLSFilterID])
            VALUES (@PEntID, @PRoleID, N'Allow', 1, 0, 0, 0, @PRlsID);
    END
END
GO
BEGIN
    DECLARE @PEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Tax Liabilities');
    DECLARE @PRoleID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Role] WHERE [Name] = N'UI');
    DECLARE @PRlsID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [Name] = N'Record Access: Tax Liabilities - Readable Rows');
    IF @PEntID IS NOT NULL AND @PRoleID IS NOT NULL AND @PRlsID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityPermission] WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow')
            UPDATE [${mjSchema}].[EntityPermission] SET [ReadRLSFilterID] = @PRlsID WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow';
        ELSE
            INSERT INTO [${mjSchema}].[EntityPermission] ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [ReadRLSFilterID])
            VALUES (@PEntID, @PRoleID, N'Allow', 1, 0, 0, 0, @PRlsID);
    END
END
GO
BEGIN
    DECLARE @PEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Company Tax Nexus');
    DECLARE @PRoleID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Role] WHERE [Name] = N'UI');
    DECLARE @PRlsID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [Name] = N'Record Access: Company Tax Nexus - Readable Rows');
    IF @PEntID IS NOT NULL AND @PRoleID IS NOT NULL AND @PRlsID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityPermission] WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow')
            UPDATE [${mjSchema}].[EntityPermission] SET [ReadRLSFilterID] = @PRlsID WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow';
        ELSE
            INSERT INTO [${mjSchema}].[EntityPermission] ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [ReadRLSFilterID])
            VALUES (@PEntID, @PRoleID, N'Allow', 1, 0, 0, 0, @PRlsID);
    END
END
GO
BEGIN
    DECLARE @PEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: GL Account Links');
    DECLARE @PRoleID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Role] WHERE [Name] = N'UI');
    DECLARE @PRlsID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [Name] = N'Record Access: GL Account Links - Readable Rows');
    IF @PEntID IS NOT NULL AND @PRoleID IS NOT NULL AND @PRlsID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityPermission] WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow')
            UPDATE [${mjSchema}].[EntityPermission] SET [ReadRLSFilterID] = @PRlsID WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow';
        ELSE
            INSERT INTO [${mjSchema}].[EntityPermission] ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [ReadRLSFilterID])
            VALUES (@PEntID, @PRoleID, N'Allow', 1, 0, 0, 0, @PRlsID);
    END
END
GO
BEGIN
    DECLARE @PEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Intercompany Account Matches');
    DECLARE @PRoleID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Role] WHERE [Name] = N'UI');
    DECLARE @PRlsID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [Name] = N'Record Access: Intercompany Account Matches - Readable Rows');
    IF @PEntID IS NOT NULL AND @PRoleID IS NOT NULL AND @PRlsID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityPermission] WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow')
            UPDATE [${mjSchema}].[EntityPermission] SET [ReadRLSFilterID] = @PRlsID WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow';
        ELSE
            INSERT INTO [${mjSchema}].[EntityPermission] ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [ReadRLSFilterID])
            VALUES (@PEntID, @PRoleID, N'Allow', 1, 0, 0, 0, @PRlsID);
    END
END
GO
BEGIN
    DECLARE @PEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Intercompany Account Match Dimensions');
    DECLARE @PRoleID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Role] WHERE [Name] = N'UI');
    DECLARE @PRlsID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [Name] = N'Record Access: Intercompany Account Match Dimensions - Readable Rows');
    IF @PEntID IS NOT NULL AND @PRoleID IS NOT NULL AND @PRlsID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityPermission] WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow')
            UPDATE [${mjSchema}].[EntityPermission] SET [ReadRLSFilterID] = @PRlsID WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow';
        ELSE
            INSERT INTO [${mjSchema}].[EntityPermission] ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [ReadRLSFilterID])
            VALUES (@PEntID, @PRoleID, N'Allow', 1, 0, 0, 0, @PRlsID);
    END
END
GO
BEGIN
    DECLARE @PEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Finance Exceptions');
    DECLARE @PRoleID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Role] WHERE [Name] = N'UI');
    DECLARE @PRlsID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [Name] = N'Record Access: Finance Exceptions - Readable Rows');
    IF @PEntID IS NOT NULL AND @PRoleID IS NOT NULL AND @PRlsID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityPermission] WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow')
            UPDATE [${mjSchema}].[EntityPermission] SET [ReadRLSFilterID] = @PRlsID WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow';
        ELSE
            INSERT INTO [${mjSchema}].[EntityPermission] ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [ReadRLSFilterID])
            VALUES (@PEntID, @PRoleID, N'Allow', 1, 0, 0, 0, @PRlsID);
    END
END
GO
BEGIN
    DECLARE @PEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Journal Entry Line Dimensions');
    DECLARE @PRoleID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Role] WHERE [Name] = N'UI');
    DECLARE @PRlsID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [Name] = N'Record Access: Journal Entry Line Dimensions - Readable Rows');
    IF @PEntID IS NOT NULL AND @PRoleID IS NOT NULL AND @PRlsID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityPermission] WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow')
            UPDATE [${mjSchema}].[EntityPermission] SET [ReadRLSFilterID] = @PRlsID WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow';
        ELSE
            INSERT INTO [${mjSchema}].[EntityPermission] ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [ReadRLSFilterID])
            VALUES (@PEntID, @PRoleID, N'Allow', 1, 0, 0, 0, @PRlsID);
    END
END
GO
BEGIN
    DECLARE @PEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: GL Account Link Dimensions');
    DECLARE @PRoleID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Role] WHERE [Name] = N'UI');
    DECLARE @PRlsID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [Name] = N'Record Access: GL Account Link Dimensions - Readable Rows');
    IF @PEntID IS NOT NULL AND @PRoleID IS NOT NULL AND @PRlsID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityPermission] WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow')
            UPDATE [${mjSchema}].[EntityPermission] SET [ReadRLSFilterID] = @PRlsID WHERE [EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow';
        ELSE
            INSERT INTO [${mjSchema}].[EntityPermission] ([EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [ReadRLSFilterID])
            VALUES (@PEntID, @PRoleID, N'Allow', 1, 0, 0, 0, @PRlsID);
    END
END
GO

-- Bind Finance role ReadRLSFilterID on MJ_BizApps_Accounting: Finance Exceptions (metadata/entity-permissions/.entity-permissions.json)
BEGIN
    DECLARE @PEntID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Entity] WHERE [Name] = N'MJ_BizApps_Accounting: Finance Exceptions');
    DECLARE @PRoleID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[Role] WHERE [Name] = N'Finance');
    DECLARE @PRlsID UNIQUEIDENTIFIER = (SELECT TOP 1 [ID] FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [Name] = N'Record Access: Finance Exceptions - Readable Rows');
    IF @PEntID IS NOT NULL AND @PRoleID IS NOT NULL AND @PRlsID IS NOT NULL
    BEGIN
        IF EXISTS (SELECT 1 FROM [${mjSchema}].[EntityPermission] WHERE [ID] = '6D95DAAB-5D05-4003-B67F-26F92A72565F' OR ([EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow'))
            UPDATE [${mjSchema}].[EntityPermission] SET [ReadRLSFilterID] = @PRlsID WHERE [ID] = '6D95DAAB-5D05-4003-B67F-26F92A72565F' OR ([EntityID] = @PEntID AND [RoleID] = @PRoleID AND [Type] = N'Allow');
        ELSE
            INSERT INTO [${mjSchema}].[EntityPermission] ([ID], [EntityID], [RoleID], [Type], [CanRead], [CanCreate], [CanUpdate], [CanDelete], [ReadRLSFilterID])
            VALUES ('6D95DAAB-5D05-4003-B67F-26F92A72565F', @PEntID, @PRoleID, N'Allow', 1, 0, 0, 0, @PRlsID);
    END
END
GO
