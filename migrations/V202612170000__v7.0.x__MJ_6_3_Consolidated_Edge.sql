-- =============================================================================
-- Migration: V202612170000__v7.0.x__MJ_6_3_Consolidated_Edge.sql
-- Description: Consolidated MJ 6.3 edge-only migration for BizApps Accounting (v7.0.x).
--
-- Distills the MJ 6.3 edge-only migration into a single migration stamped
-- +1 week after the latest 6.2-line migration (V202612092330__v1.1.x__Metadata_Sync.sql)
-- so that:
--   1. Hosts upgrading from 6.2 (v1.x) to 6.3 (v7.0.x) apply this single migration
--      strictly in order (outOfOrder = false).
--   2. A 7-day timestamp band (202612092331..202612162359) remains open for any
--      emergency lts/6.2 security migration.
--
-- Consolidated source:
--   1. V202612081400__v6.3.x__RecordAccess_Slice7_Accounting.sql
-- =============================================================================

-- =============================================================================
-- Record Access & Hierarchy RLS Framework — Slice 7A: Accounting (__mj_BizAppsAccounting)
-- =============================================================================
-- Scoped RecordGrant entities (13):
--   - MJ_BizApps_Accounting: Accounting Company Profiles (AccountingCompanyProfile)
--   - MJ_BizApps_Accounting: GL Accounts (GLAccount)
--   - MJ_BizApps_Accounting: Journal Entry Batches (JournalEntryBatch)
--   - MJ_BizApps_Accounting: Journal Entries (JournalEntry)
--   - MJ_BizApps_Accounting: Journal Entry Lines (JournalEntryLine)
--   - MJ_BizApps_Accounting: Tax Liabilities (TaxLiability)
--   - MJ_BizApps_Accounting: Company Tax Nexus (CompanyTaxNexus)
--   - MJ_BizApps_Accounting: GL Account Links (GLAccountLink)
--   - MJ_BizApps_Accounting: Intercompany Account Matches (IntercompanyAccountMatch)
--   - MJ_BizApps_Accounting: Intercompany Account Match Dimensions (IntercompanyAccountMatchDimension)
--   - MJ_BizApps_Accounting: Finance Exceptions (FinanceException)
--   - MJ_BizApps_Accounting: Journal Entry Line Dimensions (JournalEntryLineDimension)
--   - MJ_BizApps_Accounting: GL Account Link Dimensions (GLAccountLinkDimension)
-- Catalog entities (13, remain 'Catalog'):
--   Currency, CurrencySpotRate, Dimension, DimensionValue, TaxAuthority, TaxJurisdiction, TaxRate, JournalEntryType, GLAccountRole, FinanceExceptionType, AccountingEngineExtension, JournalEntrySequence, JournalEntryBatchSequence
-- Zero entities remain in 'LegacyRowFilter'.
-- =============================================================================

SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO

-- Persisted computed UUID column for polymorphic (LinkedEntityID, LinkedRecordID) seek parity
IF COL_LENGTH(N'[${flyway:defaultSchema}].[JournalEntry]', N'LinkedRecordUUID') IS NULL
BEGIN
    ALTER TABLE [${flyway:defaultSchema}].[JournalEntry]
        ADD [LinkedRecordUUID] AS TRY_CONVERT(
            UNIQUEIDENTIFIER,
            CASE
                WHEN [LinkedRecordID] LIKE N'ID|%' THEN SUBSTRING([LinkedRecordID], 4, 36)
                ELSE [LinkedRecordID]
            END
        ) PERSISTED;
END;
GO
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes AS ix
    INNER JOIN sys.objects AS o ON o.object_id = ix.object_id
    INNER JOIN sys.schemas AS s ON s.schema_id = o.schema_id
    WHERE s.name = N'${flyway:defaultSchema}'
      AND o.name = N'JournalEntry'
      AND ix.name = N'IDX_JournalEntry_LinkedEntity_RecordUUID'
)
BEGIN
    CREATE NONCLUSTERED INDEX [IDX_JournalEntry_LinkedEntity_RecordUUID]
        ON [${flyway:defaultSchema}].[JournalEntry] ([LinkedEntityID], [LinkedRecordUUID])
        WHERE [LinkedRecordUUID] IS NOT NULL;
END;
GO

-- Persisted computed UUID column for polymorphic (SourceEntityID, SourceRecordID) seek parity
IF COL_LENGTH(N'[${flyway:defaultSchema}].[FinanceException]', N'SourceRecordUUID') IS NULL
BEGIN
    ALTER TABLE [${flyway:defaultSchema}].[FinanceException]
        ADD [SourceRecordUUID] AS TRY_CONVERT(
            UNIQUEIDENTIFIER,
            CASE
                WHEN [SourceRecordID] LIKE N'ID|%' THEN SUBSTRING([SourceRecordID], 4, 36)
                ELSE [SourceRecordID]
            END
        ) PERSISTED;
END;
GO
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes AS ix
    INNER JOIN sys.objects AS o ON o.object_id = ix.object_id
    INNER JOIN sys.schemas AS s ON s.schema_id = o.schema_id
    WHERE s.name = N'${flyway:defaultSchema}'
      AND o.name = N'FinanceException'
      AND ix.name = N'IDX_FinanceException_SourceEntity_RecordUUID'
)
BEGIN
    CREATE NONCLUSTERED INDEX [IDX_FinanceException_SourceEntity_RecordUUID]
        ON [${flyway:defaultSchema}].[FinanceException] ([SourceEntityID], [SourceRecordUUID])
        WHERE [SourceRecordUUID] IS NOT NULL;
END;
GO

-- Persisted computed UUID column for polymorphic (EntityID, RecordID) seek parity
IF COL_LENGTH(N'[${flyway:defaultSchema}].[GLAccountLink]', N'RecordUUID') IS NULL
BEGIN
    ALTER TABLE [${flyway:defaultSchema}].[GLAccountLink]
        ADD [RecordUUID] AS TRY_CONVERT(
            UNIQUEIDENTIFIER,
            CASE
                WHEN [RecordID] LIKE N'ID|%' THEN SUBSTRING([RecordID], 4, 36)
                ELSE [RecordID]
            END
        ) PERSISTED;
END;
GO
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes AS ix
    INNER JOIN sys.objects AS o ON o.object_id = ix.object_id
    INNER JOIN sys.schemas AS s ON s.schema_id = o.schema_id
    WHERE s.name = N'${flyway:defaultSchema}'
      AND o.name = N'GLAccountLink'
      AND ix.name = N'IDX_GLAccountLink_Entity_RecordUUID'
)
BEGIN
    CREATE NONCLUSTERED INDEX [IDX_GLAccountLink_Entity_RecordUUID]
        ON [${flyway:defaultSchema}].[GLAccountLink] ([EntityID], [RecordUUID])
        WHERE [RecordUUID] IS NOT NULL;
END;
GO

-- -----------------------------------------------------------------------------
-- Hierarchy Closure Triggers (MaintainClosure / Containment)
-- -----------------------------------------------------------------------------
GRANT SELECT ON [${flyway:defaultSchema}].[AccountingCompanyProfile] TO [mj_rls_trigger_exec];
GO
DROP TRIGGER IF EXISTS [${flyway:defaultSchema}].[trgAccountingCompanyProfile_MaintainHierarchyClosure];
GO
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER TRIGGER [${flyway:defaultSchema}].[trgAccountingCompanyProfile_ParentAccountingCompanyID_HierarchyClosure]
ON [${flyway:defaultSchema}].[AccountingCompanyProfile]
WITH EXECUTE AS N'mj_rls_trigger_exec'
AFTER INSERT, UPDATE, DELETE
AS
-- @mj-rls-closure-hash: ae0c2d4c120b8f56f858cf84353a65227502ba25f8986793e696bbd161fb2672
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    IF EXISTS (SELECT 1 FROM inserted AS i WHERE i.[ID] = i.[ParentAccountingCompanyID])
        THROW 50001, N'Hierarchy cycle detected in MJ_BizApps_Accounting: Accounting Company Profiles (ParentAccountingCompanyID): a record cannot be its own ancestor.', 1;

    DECLARE @IsUpdate BIT = CASE WHEN EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted) THEN 1 ELSE 0 END;

    IF @IsUpdate = 1
    BEGIN
        IF NOT (UPDATE([ParentAccountingCompanyID]))
            RETURN;
    END;

    DECLARE @LockRes INT;
    EXEC @LockRes = sp_getapplock
        @Resource = N'MJ_RHC:3E551198-AB66-478E-BEB6-C34EDBE242EC:Containment',
        @LockMode = 'Exclusive',
        @LockOwner = 'Transaction',
        @LockTimeout = 30000;
    IF @LockRes < 0
        THROW 50002, N'Failed to acquire hierarchy closure lock for MJ_BizApps_Accounting: Accounting Company Profiles (ParentAccountingCompanyID).', 1;

    IF @IsUpdate = 1
    BEGIN
        IF NOT EXISTS (
            SELECT 1
            FROM inserted AS i
            INNER JOIN deleted AS d ON i.[ID] = d.[ID]
            CROSS APPLY (SELECT (i.[ParentAccountingCompanyID]) AS NewEff, (d.[ParentAccountingCompanyID]) AS OldEff) AS eff
            WHERE eff.NewEff <> eff.OldEff
               OR (eff.NewEff IS NULL AND eff.OldEff IS NOT NULL)
               OR (eff.NewEff IS NOT NULL AND eff.OldEff IS NULL)
        )
            RETURN;
    END;

    DECLARE @DeletedIds TABLE (ID UNIQUEIDENTIFIER NOT NULL PRIMARY KEY);
    DECLARE @InsertedIds TABLE (ID UNIQUEIDENTIFIER NOT NULL PRIMARY KEY, NewParentID UNIQUEIDENTIFIER NULL);
    DECLARE @MovedIds TABLE (ID UNIQUEIDENTIFIER NOT NULL PRIMARY KEY, NewParentID UNIQUEIDENTIFIER NULL);
    DECLARE @Reattach TABLE (ChildID UNIQUEIDENTIFIER NOT NULL PRIMARY KEY, NewParentID UNIQUEIDENTIFIER NOT NULL);

    INSERT INTO @DeletedIds (ID)
    SELECT d.[ID]
    FROM deleted AS d
    WHERE NOT EXISTS (SELECT 1 FROM inserted AS i WHERE i.[ID] = d.[ID]);

    INSERT INTO @InsertedIds (ID, NewParentID)
    SELECT i.[ID], i.[ParentAccountingCompanyID]
    FROM inserted AS i
    WHERE NOT EXISTS (SELECT 1 FROM deleted AS d WHERE d.[ID] = i.[ID]);

    INSERT INTO @MovedIds (ID, NewParentID)
    SELECT i.[ID], eff.NewEff
    FROM inserted AS i
    INNER JOIN deleted AS d ON i.[ID] = d.[ID]
    CROSS APPLY (SELECT (i.[ParentAccountingCompanyID]) AS NewEff, (d.[ParentAccountingCompanyID]) AS OldEff) AS eff
    WHERE eff.NewEff <> eff.OldEff
       OR (eff.NewEff IS NULL AND eff.OldEff IS NOT NULL)
       OR (eff.NewEff IS NOT NULL AND eff.OldEff IS NULL);

    INSERT INTO @Reattach (ChildID, NewParentID)
    SELECT [ID], [NewParentID] FROM @InsertedIds WHERE [NewParentID] IS NOT NULL
    UNION ALL
    SELECT [ID], [NewParentID] FROM @MovedIds WHERE [NewParentID] IS NOT NULL;

    IF EXISTS (SELECT 1 FROM @Reattach WHERE ChildID = NewParentID)
        THROW 50001, N'Hierarchy cycle detected in MJ_BizApps_Accounting: Accounting Company Profiles (ParentAccountingCompanyID): a record cannot be its own ancestor.', 1;

    IF EXISTS (SELECT 1 FROM @DeletedIds)
    BEGIN
        DELETE rhc
        FROM [${mjSchema}].[RecordHierarchyClosure] AS rhc
        WHERE rhc.[EntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC'
          AND rhc.[InheritanceScope] = N'Containment'
          AND (
              EXISTS (SELECT 1 FROM @DeletedIds AS del WHERE del.ID = rhc.[AncestorUUID])
              OR EXISTS (SELECT 1 FROM @DeletedIds AS del WHERE del.ID = rhc.[DescendantUUID])
          );
    END;

    IF EXISTS (SELECT 1 FROM @MovedIds)
    BEGIN
        DELETE rhc
        FROM [${mjSchema}].[RecordHierarchyClosure] AS rhc
        WHERE rhc.[EntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC'
          AND rhc.[InheritanceScope] = N'Containment'
          AND rhc.[Depth] > 0
          AND EXISTS (
              SELECT 1
              FROM @MovedIds AS m
              INNER JOIN [${mjSchema}].[RecordHierarchyClosure] AS up
                  ON up.[EntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC'
                 AND up.[InheritanceScope] = N'Containment'
                 AND up.[DescendantUUID] = m.ID
                 AND up.[AncestorUUID] = rhc.[AncestorUUID]
                 AND up.[Depth] > 0
              INNER JOIN [${mjSchema}].[RecordHierarchyClosure] AS dn
                  ON dn.[EntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC'
                 AND dn.[InheritanceScope] = N'Containment'
                 AND dn.[AncestorUUID] = m.ID
                 AND dn.[DescendantUUID] = rhc.[DescendantUUID]
          );
    END;

    IF EXISTS (SELECT 1 FROM @InsertedIds)
    BEGIN
        INSERT INTO [${mjSchema}].[RecordHierarchyClosure]
            ([EntityID], [AncestorUUID], [DescendantUUID], [AncestorKey], [DescendantKey], [Depth], [InheritanceScope])
        SELECT
            '3E551198-AB66-478E-BEB6-C34EDBE242EC',
            ins.ID,
            ins.ID,
            LOWER(CONVERT(NVARCHAR(36), ins.ID)),
            LOWER(CONVERT(NVARCHAR(36), ins.ID)),
            0,
            N'Containment'
        FROM @InsertedIds AS ins
        WHERE NOT EXISTS (
            SELECT 1 FROM [${mjSchema}].[RecordHierarchyClosure] AS ex
            WHERE ex.[EntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC'
              AND ex.[InheritanceScope] = N'Containment'
              AND ex.[AncestorKey] = LOWER(CONVERT(NVARCHAR(36), ins.ID))
              AND ex.[DescendantKey] = LOWER(CONVERT(NVARCHAR(36), ins.ID))
        );
    END;

    DECLARE @Wave TABLE (ChildID UNIQUEIDENTIFIER NOT NULL PRIMARY KEY, NewParentID UNIQUEIDENTIFIER NOT NULL);

    WHILE EXISTS (SELECT 1 FROM @Reattach)
    BEGIN
        DELETE FROM @Wave;

        INSERT INTO @Wave (ChildID, NewParentID)
        SELECT r.ChildID, r.NewParentID
        FROM @Reattach AS r
        WHERE NOT EXISTS (
            SELECT 1 FROM @Reattach AS r2 WHERE r2.ChildID = r.NewParentID
        );

        IF NOT EXISTS (SELECT 1 FROM @Wave)
            THROW 50001, N'Hierarchy cycle detected in MJ_BizApps_Accounting: Accounting Company Profiles (ParentAccountingCompanyID): cyclic parent chain.', 1;

        IF EXISTS (
            SELECT 1
            FROM @Wave AS w
            INNER JOIN [${mjSchema}].[RecordHierarchyClosure] AS ex
                ON ex.[EntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC'
               AND ex.[InheritanceScope] = N'Containment'
               AND ex.[AncestorUUID] = w.ChildID
               AND ex.[DescendantUUID] = w.NewParentID
        )
            THROW 50001, N'Hierarchy cycle detected in MJ_BizApps_Accounting: Accounting Company Profiles (ParentAccountingCompanyID): target parent is within subtree.', 1;

        IF EXISTS (
            SELECT 1
            FROM @Wave AS w
            INNER JOIN [${mjSchema}].[RecordHierarchyClosure] AS anc
                ON anc.[EntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC'
               AND anc.[InheritanceScope] = N'Containment'
               AND anc.[DescendantUUID] = w.NewParentID
            INNER JOIN [${mjSchema}].[RecordHierarchyClosure] AS dsc
                ON dsc.[EntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC'
               AND dsc.[InheritanceScope] = N'Containment'
               AND dsc.[AncestorUUID] = w.ChildID
            WHERE anc.[Depth] + 1 + dsc.[Depth] > 32
        )
            THROW 50001, N'Hierarchy maximum depth (32) exceeded in MJ_BizApps_Accounting: Accounting Company Profiles (ParentAccountingCompanyID).', 1;

        INSERT INTO [${mjSchema}].[RecordHierarchyClosure]
            ([EntityID], [AncestorUUID], [DescendantUUID], [AncestorKey], [DescendantKey], [Depth], [InheritanceScope])
        SELECT
            '3E551198-AB66-478E-BEB6-C34EDBE242EC',
            anc.[AncestorUUID],
            dsc.[DescendantUUID],
            anc.[AncestorKey],
            dsc.[DescendantKey],
            MIN(anc.[Depth] + 1 + dsc.[Depth]),
            N'Containment'
        FROM @Wave AS w
        INNER JOIN [${mjSchema}].[RecordHierarchyClosure] AS anc
            ON anc.[EntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC'
           AND anc.[InheritanceScope] = N'Containment'
           AND anc.[DescendantUUID] = w.NewParentID
        INNER JOIN [${mjSchema}].[RecordHierarchyClosure] AS dsc
            ON dsc.[EntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC'
           AND dsc.[InheritanceScope] = N'Containment'
           AND dsc.[AncestorUUID] = w.ChildID
        WHERE NOT EXISTS (
            SELECT 1 FROM [${mjSchema}].[RecordHierarchyClosure] AS ex
            WHERE ex.[EntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC'
              AND ex.[InheritanceScope] = N'Containment'
              AND ex.[AncestorKey] = anc.[AncestorKey]
              AND ex.[DescendantKey] = dsc.[DescendantKey]
        )
        GROUP BY anc.[AncestorUUID], dsc.[DescendantUUID], anc.[AncestorKey], dsc.[DescendantKey];

        DELETE r
        FROM @Reattach AS r
        INNER JOIN @Wave AS w ON w.ChildID = r.ChildID;
    END;
END;
GO

-- -----------------------------------------------------------------------------
-- Tier-1 EntityAccessPolicy Projection Triggers
-- -----------------------------------------------------------------------------
GRANT SELECT ON [${flyway:defaultSchema}].[AccountingCompanyProfile] TO [mj_rls_trigger_exec];
GO
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER TRIGGER [${flyway:defaultSchema}].[trgAccountingCompanyProfile_ProjectEntityAccessPolicy]
ON [${flyway:defaultSchema}].[AccountingCompanyProfile]
WITH EXECUTE AS N'mj_rls_trigger_exec'
AFTER INSERT, UPDATE, DELETE
AS
-- @mj-rls-policy-hash: 42699215c8e01b2511fc43b9b0d25568f844120b98acf6ae965650e0dbc19c0f
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
    BEGIN
        IF NOT (UPDATE([ApprovalCFOUserID]) OR UPDATE([ID]))
            RETURN;
    END;

    DECLARE @AffectedKeys TABLE (SourceKey NVARCHAR(250) NOT NULL PRIMARY KEY);

    INSERT INTO @AffectedKeys (SourceKey)
    SELECT DISTINCT LOWER(CONVERT(NVARCHAR(36), src.[ID]))
    FROM (
        SELECT [ID] FROM deleted
        UNION ALL
        SELECT [ID] FROM inserted
    ) AS src;

    DELETE rag
    FROM [${mjSchema}].[RecordAccessGrant] AS rag
    INNER JOIN @AffectedKeys AS ak
        ON rag.[SourceRecordKey] = ak.SourceKey
    WHERE rag.[SourceEntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC'
      AND rag.[SourceKind] IN (N'Company', N'Owner');

    IF EXISTS (SELECT 1 FROM inserted)
    BEGIN
        INSERT INTO [${mjSchema}].[RecordAccessGrant]
            ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
             [CanRead], [CanUpdate], [CanDelete], [CanShare],
             [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
             [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
        SELECT
            u.[EntityID],
            u.[RecordUUID],
            u.[RecordKey],
            u.[PrincipalType],
            u.[PrincipalID],
            CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
            CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
            CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
            u.[SourceKind],
            u.[SourceEntityID],
            u.[SourceRecordKey],
            MAX(u.[ExpiresAt])
        FROM (
            SELECT
                CAST('3E551198-AB66-478E-BEB6-C34EDBE242EC' AS UNIQUEIDENTIFIER) AS [EntityID],
                i.[ID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [RecordKey],
                CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
                TRY_CONVERT(UNIQUEIDENTIFIER, i.[ID]) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(1 AS BIT) AS [CanUpdate],
                CAST(0 AS BIT) AS [CanDelete],
                CAST(0 AS BIT) AS [CanShare],
                CAST(1 AS TINYINT) AS [MaxVisibilityTier],
                CAST(0 AS BIT) AS [InheritUpHierarchy],
                CAST(1 AS BIT) AS [PropagatesToLinked],
                CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
                CAST('3E551198-AB66-478E-BEB6-C34EDBE242EC' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[ID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[ID]))) > 0
  AND TRY_CONVERT(UNIQUEIDENTIFIER, i.[ID]) IS NOT NULL
            UNION ALL
            SELECT
                CAST('3E551198-AB66-478E-BEB6-C34EDBE242EC' AS UNIQUEIDENTIFIER) AS [EntityID],
                i.[ID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [RecordKey],
                CAST(N'User' AS NVARCHAR(50)) AS [PrincipalType],
                TRY_CONVERT(UNIQUEIDENTIFIER, i.[ApprovalCFOUserID]) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(1 AS BIT) AS [CanUpdate],
                CAST(0 AS BIT) AS [CanDelete],
                CAST(0 AS BIT) AS [CanShare],
                CAST(0 AS TINYINT) AS [MaxVisibilityTier],
                CAST(1 AS BIT) AS [InheritUpHierarchy],
                CAST(0 AS BIT) AS [PropagatesToLinked],
                CAST(N'Owner' AS NVARCHAR(30)) AS [SourceKind],
                CAST('3E551198-AB66-478E-BEB6-C34EDBE242EC' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[ID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[ID]))) > 0
  AND TRY_CONVERT(UNIQUEIDENTIFIER, i.[ApprovalCFOUserID]) IS NOT NULL
        ) AS u
        GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];
    END;
END;
GO

GRANT SELECT ON [${flyway:defaultSchema}].[GLAccount] TO [mj_rls_trigger_exec];
GO
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER TRIGGER [${flyway:defaultSchema}].[trgGLAccount_ProjectEntityAccessPolicy]
ON [${flyway:defaultSchema}].[GLAccount]
WITH EXECUTE AS N'mj_rls_trigger_exec'
AFTER INSERT, UPDATE, DELETE
AS
-- @mj-rls-policy-hash: ce6272fc5751e683eb88c42eb0bf3ed220b680482d7e7f5b9cdfac495d24e105
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
    BEGIN
        IF NOT (UPDATE([CompanyID]) OR UPDATE([ID]))
            RETURN;
    END;

    DECLARE @AffectedKeys TABLE (SourceKey NVARCHAR(250) NOT NULL PRIMARY KEY);

    INSERT INTO @AffectedKeys (SourceKey)
    SELECT DISTINCT LOWER(CONVERT(NVARCHAR(36), src.[ID]))
    FROM (
        SELECT [ID] FROM deleted
        UNION ALL
        SELECT [ID] FROM inserted
    ) AS src;

    DELETE rag
    FROM [${mjSchema}].[RecordAccessGrant] AS rag
    INNER JOIN @AffectedKeys AS ak
        ON rag.[SourceRecordKey] = ak.SourceKey
    WHERE rag.[SourceEntityID] = '690BE4C8-C8F2-4067-B48B-57C0671B05A5'
      AND rag.[SourceKind] IN (N'Company');

    IF EXISTS (SELECT 1 FROM inserted)
    BEGIN
        INSERT INTO [${mjSchema}].[RecordAccessGrant]
            ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
             [CanRead], [CanUpdate], [CanDelete], [CanShare],
             [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
             [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
        SELECT
            u.[EntityID],
            u.[RecordUUID],
            u.[RecordKey],
            u.[PrincipalType],
            u.[PrincipalID],
            CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
            CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
            CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
            u.[SourceKind],
            u.[SourceEntityID],
            u.[SourceRecordKey],
            MAX(u.[ExpiresAt])
        FROM (
            SELECT
                CAST('690BE4C8-C8F2-4067-B48B-57C0671B05A5' AS UNIQUEIDENTIFIER) AS [EntityID],
                i.[ID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [RecordKey],
                CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
                TRY_CONVERT(UNIQUEIDENTIFIER, i.[CompanyID]) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(1 AS BIT) AS [CanUpdate],
                CAST(0 AS BIT) AS [CanDelete],
                CAST(0 AS BIT) AS [CanShare],
                CAST(1 AS TINYINT) AS [MaxVisibilityTier],
                CAST(0 AS BIT) AS [InheritUpHierarchy],
                CAST(1 AS BIT) AS [PropagatesToLinked],
                CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
                CAST('690BE4C8-C8F2-4067-B48B-57C0671B05A5' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[ID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[ID]))) > 0
  AND TRY_CONVERT(UNIQUEIDENTIFIER, i.[CompanyID]) IS NOT NULL
        ) AS u
        GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];
    END;
END;
GO

GRANT SELECT ON [${flyway:defaultSchema}].[JournalEntryBatch] TO [mj_rls_trigger_exec];
GO
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER TRIGGER [${flyway:defaultSchema}].[trgJournalEntryBatch_ProjectEntityAccessPolicy]
ON [${flyway:defaultSchema}].[JournalEntryBatch]
WITH EXECUTE AS N'mj_rls_trigger_exec'
AFTER INSERT, UPDATE, DELETE
AS
-- @mj-rls-policy-hash: 1a681456db85dceec3ed15c54526d0de965658557b466447d8924e02a5250b86
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
    BEGIN
        IF NOT (UPDATE([CompanyID]) OR UPDATE([ID]))
            RETURN;
    END;

    DECLARE @AffectedKeys TABLE (SourceKey NVARCHAR(250) NOT NULL PRIMARY KEY);

    INSERT INTO @AffectedKeys (SourceKey)
    SELECT DISTINCT LOWER(CONVERT(NVARCHAR(36), src.[ID]))
    FROM (
        SELECT [ID] FROM deleted
        UNION ALL
        SELECT [ID] FROM inserted
    ) AS src;

    DELETE rag
    FROM [${mjSchema}].[RecordAccessGrant] AS rag
    INNER JOIN @AffectedKeys AS ak
        ON rag.[SourceRecordKey] = ak.SourceKey
    WHERE rag.[SourceEntityID] = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'
      AND rag.[SourceKind] IN (N'Company');

    IF EXISTS (SELECT 1 FROM inserted)
    BEGIN
        INSERT INTO [${mjSchema}].[RecordAccessGrant]
            ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
             [CanRead], [CanUpdate], [CanDelete], [CanShare],
             [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
             [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
        SELECT
            u.[EntityID],
            u.[RecordUUID],
            u.[RecordKey],
            u.[PrincipalType],
            u.[PrincipalID],
            CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
            CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
            CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
            u.[SourceKind],
            u.[SourceEntityID],
            u.[SourceRecordKey],
            MAX(u.[ExpiresAt])
        FROM (
            SELECT
                CAST('87AD37E9-62F9-4F0E-A15B-F64ADF009112' AS UNIQUEIDENTIFIER) AS [EntityID],
                i.[ID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [RecordKey],
                CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
                TRY_CONVERT(UNIQUEIDENTIFIER, i.[CompanyID]) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(1 AS BIT) AS [CanUpdate],
                CAST(0 AS BIT) AS [CanDelete],
                CAST(0 AS BIT) AS [CanShare],
                CAST(1 AS TINYINT) AS [MaxVisibilityTier],
                CAST(0 AS BIT) AS [InheritUpHierarchy],
                CAST(1 AS BIT) AS [PropagatesToLinked],
                CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
                CAST('87AD37E9-62F9-4F0E-A15B-F64ADF009112' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[ID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[ID]))) > 0
  AND TRY_CONVERT(UNIQUEIDENTIFIER, i.[CompanyID]) IS NOT NULL
        ) AS u
        GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];
    END;
END;
GO

GRANT SELECT ON [${flyway:defaultSchema}].[JournalEntry] TO [mj_rls_trigger_exec];
GO
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER TRIGGER [${flyway:defaultSchema}].[trgJournalEntry_ProjectEntityAccessPolicy]
ON [${flyway:defaultSchema}].[JournalEntry]
WITH EXECUTE AS N'mj_rls_trigger_exec'
AFTER INSERT, UPDATE, DELETE
AS
-- @mj-rls-policy-hash: 2c97305d75025f06c40a0d501099e3a26395197eeb6348790f606a01db9e187c
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
    BEGIN
        IF NOT (UPDATE([CompanyID]) OR UPDATE([ID]))
            RETURN;
    END;

    DECLARE @AffectedKeys TABLE (SourceKey NVARCHAR(250) NOT NULL PRIMARY KEY);

    INSERT INTO @AffectedKeys (SourceKey)
    SELECT DISTINCT LOWER(CONVERT(NVARCHAR(36), src.[ID]))
    FROM (
        SELECT [ID] FROM deleted
        UNION ALL
        SELECT [ID] FROM inserted
    ) AS src;

    DELETE rag
    FROM [${mjSchema}].[RecordAccessGrant] AS rag
    INNER JOIN @AffectedKeys AS ak
        ON rag.[SourceRecordKey] = ak.SourceKey
    WHERE rag.[SourceEntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'
      AND rag.[SourceKind] IN (N'Company');

    IF EXISTS (SELECT 1 FROM inserted)
    BEGIN
        INSERT INTO [${mjSchema}].[RecordAccessGrant]
            ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
             [CanRead], [CanUpdate], [CanDelete], [CanShare],
             [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
             [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
        SELECT
            u.[EntityID],
            u.[RecordUUID],
            u.[RecordKey],
            u.[PrincipalType],
            u.[PrincipalID],
            CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
            CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
            CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
            u.[SourceKind],
            u.[SourceEntityID],
            u.[SourceRecordKey],
            MAX(u.[ExpiresAt])
        FROM (
            SELECT
                CAST('C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AS UNIQUEIDENTIFIER) AS [EntityID],
                i.[ID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [RecordKey],
                CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
                TRY_CONVERT(UNIQUEIDENTIFIER, i.[CompanyID]) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(1 AS BIT) AS [CanUpdate],
                CAST(0 AS BIT) AS [CanDelete],
                CAST(0 AS BIT) AS [CanShare],
                CAST(1 AS TINYINT) AS [MaxVisibilityTier],
                CAST(0 AS BIT) AS [InheritUpHierarchy],
                CAST(1 AS BIT) AS [PropagatesToLinked],
                CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
                CAST('C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[ID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[ID]))) > 0
  AND TRY_CONVERT(UNIQUEIDENTIFIER, i.[CompanyID]) IS NOT NULL
        ) AS u
        GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];
    END;
END;
GO

GRANT SELECT ON [${flyway:defaultSchema}].[TaxLiability] TO [mj_rls_trigger_exec];
GO
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER TRIGGER [${flyway:defaultSchema}].[trgTaxLiability_ProjectEntityAccessPolicy]
ON [${flyway:defaultSchema}].[TaxLiability]
WITH EXECUTE AS N'mj_rls_trigger_exec'
AFTER INSERT, UPDATE, DELETE
AS
-- @mj-rls-policy-hash: 773c161d58424849ab500974db053d2562efb2433107792cc36f6a2630f38950
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
    BEGIN
        IF NOT (UPDATE([CompanyID]) OR UPDATE([ID]))
            RETURN;
    END;

    DECLARE @AffectedKeys TABLE (SourceKey NVARCHAR(250) NOT NULL PRIMARY KEY);

    INSERT INTO @AffectedKeys (SourceKey)
    SELECT DISTINCT LOWER(CONVERT(NVARCHAR(36), src.[ID]))
    FROM (
        SELECT [ID] FROM deleted
        UNION ALL
        SELECT [ID] FROM inserted
    ) AS src;

    DELETE rag
    FROM [${mjSchema}].[RecordAccessGrant] AS rag
    INNER JOIN @AffectedKeys AS ak
        ON rag.[SourceRecordKey] = ak.SourceKey
    WHERE rag.[SourceEntityID] = '225AD8BA-D5D8-4C9F-8FAF-55243A69518F'
      AND rag.[SourceKind] IN (N'Company');

    IF EXISTS (SELECT 1 FROM inserted)
    BEGIN
        INSERT INTO [${mjSchema}].[RecordAccessGrant]
            ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
             [CanRead], [CanUpdate], [CanDelete], [CanShare],
             [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
             [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
        SELECT
            u.[EntityID],
            u.[RecordUUID],
            u.[RecordKey],
            u.[PrincipalType],
            u.[PrincipalID],
            CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
            CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
            CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
            u.[SourceKind],
            u.[SourceEntityID],
            u.[SourceRecordKey],
            MAX(u.[ExpiresAt])
        FROM (
            SELECT
                CAST('225AD8BA-D5D8-4C9F-8FAF-55243A69518F' AS UNIQUEIDENTIFIER) AS [EntityID],
                i.[ID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [RecordKey],
                CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
                TRY_CONVERT(UNIQUEIDENTIFIER, i.[CompanyID]) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(1 AS BIT) AS [CanUpdate],
                CAST(0 AS BIT) AS [CanDelete],
                CAST(0 AS BIT) AS [CanShare],
                CAST(1 AS TINYINT) AS [MaxVisibilityTier],
                CAST(0 AS BIT) AS [InheritUpHierarchy],
                CAST(0 AS BIT) AS [PropagatesToLinked],
                CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
                CAST('225AD8BA-D5D8-4C9F-8FAF-55243A69518F' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[ID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[ID]))) > 0
  AND TRY_CONVERT(UNIQUEIDENTIFIER, i.[CompanyID]) IS NOT NULL
        ) AS u
        GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];
    END;
END;
GO

GRANT SELECT ON [${flyway:defaultSchema}].[CompanyTaxNexus] TO [mj_rls_trigger_exec];
GO
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER TRIGGER [${flyway:defaultSchema}].[trgCompanyTaxNexus_ProjectEntityAccessPolicy]
ON [${flyway:defaultSchema}].[CompanyTaxNexus]
WITH EXECUTE AS N'mj_rls_trigger_exec'
AFTER INSERT, UPDATE, DELETE
AS
-- @mj-rls-policy-hash: 9510bc307fe07f7fccf1208cfa3c52e2e5db10003fcce771e00bf0a7569af0b8
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
    BEGIN
        IF NOT (UPDATE([CompanyID]) OR UPDATE([ID]))
            RETURN;
    END;

    DECLARE @AffectedKeys TABLE (SourceKey NVARCHAR(250) NOT NULL PRIMARY KEY);

    INSERT INTO @AffectedKeys (SourceKey)
    SELECT DISTINCT LOWER(CONVERT(NVARCHAR(36), src.[ID]))
    FROM (
        SELECT [ID] FROM deleted
        UNION ALL
        SELECT [ID] FROM inserted
    ) AS src;

    DELETE rag
    FROM [${mjSchema}].[RecordAccessGrant] AS rag
    INNER JOIN @AffectedKeys AS ak
        ON rag.[SourceRecordKey] = ak.SourceKey
    WHERE rag.[SourceEntityID] = '7441813D-B9A2-47FC-BFF8-784628B7C78F'
      AND rag.[SourceKind] IN (N'Company');

    IF EXISTS (SELECT 1 FROM inserted)
    BEGIN
        INSERT INTO [${mjSchema}].[RecordAccessGrant]
            ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
             [CanRead], [CanUpdate], [CanDelete], [CanShare],
             [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
             [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
        SELECT
            u.[EntityID],
            u.[RecordUUID],
            u.[RecordKey],
            u.[PrincipalType],
            u.[PrincipalID],
            CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
            CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
            CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
            u.[SourceKind],
            u.[SourceEntityID],
            u.[SourceRecordKey],
            MAX(u.[ExpiresAt])
        FROM (
            SELECT
                CAST('7441813D-B9A2-47FC-BFF8-784628B7C78F' AS UNIQUEIDENTIFIER) AS [EntityID],
                i.[ID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [RecordKey],
                CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
                TRY_CONVERT(UNIQUEIDENTIFIER, i.[CompanyID]) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(1 AS BIT) AS [CanUpdate],
                CAST(0 AS BIT) AS [CanDelete],
                CAST(0 AS BIT) AS [CanShare],
                CAST(1 AS TINYINT) AS [MaxVisibilityTier],
                CAST(0 AS BIT) AS [InheritUpHierarchy],
                CAST(0 AS BIT) AS [PropagatesToLinked],
                CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
                CAST('7441813D-B9A2-47FC-BFF8-784628B7C78F' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[ID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[ID]))) > 0
  AND TRY_CONVERT(UNIQUEIDENTIFIER, i.[CompanyID]) IS NOT NULL
        ) AS u
        GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];
    END;
END;
GO

GRANT SELECT ON [${flyway:defaultSchema}].[IntercompanyAccountMatch] TO [mj_rls_trigger_exec];
GO
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER TRIGGER [${flyway:defaultSchema}].[trgIntercompanyAccountMatch_ProjectEntityAccessPolicy]
ON [${flyway:defaultSchema}].[IntercompanyAccountMatch]
WITH EXECUTE AS N'mj_rls_trigger_exec'
AFTER INSERT, UPDATE, DELETE
AS
-- @mj-rls-policy-hash: fc6c74dbe3bb8af62135b44016c79e564d481d34d5095bac897c58779ec2ec81
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
    BEGIN
        IF NOT (UPDATE([ID]) OR UPDATE([SourceCompanyID]) OR UPDATE([TargetCompanyID]))
            RETURN;
    END;

    DECLARE @AffectedKeys TABLE (SourceKey NVARCHAR(250) NOT NULL PRIMARY KEY);

    INSERT INTO @AffectedKeys (SourceKey)
    SELECT DISTINCT LOWER(CONVERT(NVARCHAR(36), src.[ID]))
    FROM (
        SELECT [ID] FROM deleted
        UNION ALL
        SELECT [ID] FROM inserted
    ) AS src;

    DELETE rag
    FROM [${mjSchema}].[RecordAccessGrant] AS rag
    INNER JOIN @AffectedKeys AS ak
        ON rag.[SourceRecordKey] = ak.SourceKey
    WHERE rag.[SourceEntityID] = '0227DA4A-D978-462C-AEFC-5BAE640103EA'
      AND rag.[SourceKind] IN (N'Company');

    IF EXISTS (SELECT 1 FROM inserted)
    BEGIN
        INSERT INTO [${mjSchema}].[RecordAccessGrant]
            ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
             [CanRead], [CanUpdate], [CanDelete], [CanShare],
             [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
             [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
        SELECT
            u.[EntityID],
            u.[RecordUUID],
            u.[RecordKey],
            u.[PrincipalType],
            u.[PrincipalID],
            CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
            CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
            CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
            u.[SourceKind],
            u.[SourceEntityID],
            u.[SourceRecordKey],
            MAX(u.[ExpiresAt])
        FROM (
            SELECT
                CAST('0227DA4A-D978-462C-AEFC-5BAE640103EA' AS UNIQUEIDENTIFIER) AS [EntityID],
                i.[ID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [RecordKey],
                CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
                TRY_CONVERT(UNIQUEIDENTIFIER, i.[SourceCompanyID]) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(1 AS BIT) AS [CanUpdate],
                CAST(0 AS BIT) AS [CanDelete],
                CAST(0 AS BIT) AS [CanShare],
                CAST(1 AS TINYINT) AS [MaxVisibilityTier],
                CAST(0 AS BIT) AS [InheritUpHierarchy],
                CAST(0 AS BIT) AS [PropagatesToLinked],
                CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
                CAST('0227DA4A-D978-462C-AEFC-5BAE640103EA' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[ID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[ID]))) > 0
  AND TRY_CONVERT(UNIQUEIDENTIFIER, i.[SourceCompanyID]) IS NOT NULL
            UNION ALL
            SELECT
                CAST('0227DA4A-D978-462C-AEFC-5BAE640103EA' AS UNIQUEIDENTIFIER) AS [EntityID],
                i.[ID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [RecordKey],
                CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
                TRY_CONVERT(UNIQUEIDENTIFIER, i.[TargetCompanyID]) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(1 AS BIT) AS [CanUpdate],
                CAST(0 AS BIT) AS [CanDelete],
                CAST(0 AS BIT) AS [CanShare],
                CAST(1 AS TINYINT) AS [MaxVisibilityTier],
                CAST(0 AS BIT) AS [InheritUpHierarchy],
                CAST(0 AS BIT) AS [PropagatesToLinked],
                CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
                CAST('0227DA4A-D978-462C-AEFC-5BAE640103EA' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[ID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[ID]))) > 0
  AND TRY_CONVERT(UNIQUEIDENTIFIER, i.[TargetCompanyID]) IS NOT NULL
        ) AS u
        GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];
    END;
END;
GO

GRANT SELECT ON [${flyway:defaultSchema}].[FinanceException] TO [mj_rls_trigger_exec];
GO
SET ANSI_NULLS ON;
GO
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER TRIGGER [${flyway:defaultSchema}].[trgFinanceException_ProjectEntityAccessPolicy]
ON [${flyway:defaultSchema}].[FinanceException]
WITH EXECUTE AS N'mj_rls_trigger_exec'
AFTER INSERT, UPDATE, DELETE
AS
-- @mj-rls-policy-hash: e4d8a6aba516cc7805a8f8cfc0acf8ba5cd5429ae1376ff00e11a1f30810d3b8
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    IF EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted)
    BEGIN
        IF NOT (UPDATE([CompanyID]) OR UPDATE([ID]) OR UPDATE([SourceCreatedByUserID]))
            RETURN;
    END;

    DECLARE @AffectedKeys TABLE (SourceKey NVARCHAR(250) NOT NULL PRIMARY KEY);

    INSERT INTO @AffectedKeys (SourceKey)
    SELECT DISTINCT LOWER(CONVERT(NVARCHAR(36), src.[ID]))
    FROM (
        SELECT [ID] FROM deleted
        UNION ALL
        SELECT [ID] FROM inserted
    ) AS src;

    DELETE rag
    FROM [${mjSchema}].[RecordAccessGrant] AS rag
    INNER JOIN @AffectedKeys AS ak
        ON rag.[SourceRecordKey] = ak.SourceKey
    WHERE rag.[SourceEntityID] = '25D46762-4EA5-4FD5-A99F-F5870F72164C'
      AND rag.[SourceKind] IN (N'Company', N'Owner');

    IF EXISTS (SELECT 1 FROM inserted)
    BEGIN
        INSERT INTO [${mjSchema}].[RecordAccessGrant]
            ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
             [CanRead], [CanUpdate], [CanDelete], [CanShare],
             [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
             [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
        SELECT
            u.[EntityID],
            u.[RecordUUID],
            u.[RecordKey],
            u.[PrincipalType],
            u.[PrincipalID],
            CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
            CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
            CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
            CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
            u.[SourceKind],
            u.[SourceEntityID],
            u.[SourceRecordKey],
            MAX(u.[ExpiresAt])
        FROM (
            SELECT
                CAST('25D46762-4EA5-4FD5-A99F-F5870F72164C' AS UNIQUEIDENTIFIER) AS [EntityID],
                i.[ID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [RecordKey],
                CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
                TRY_CONVERT(UNIQUEIDENTIFIER, i.[CompanyID]) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(1 AS BIT) AS [CanUpdate],
                CAST(0 AS BIT) AS [CanDelete],
                CAST(0 AS BIT) AS [CanShare],
                CAST(1 AS TINYINT) AS [MaxVisibilityTier],
                CAST(0 AS BIT) AS [InheritUpHierarchy],
                CAST(1 AS BIT) AS [PropagatesToLinked],
                CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
                CAST('25D46762-4EA5-4FD5-A99F-F5870F72164C' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[ID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[ID]))) > 0
  AND TRY_CONVERT(UNIQUEIDENTIFIER, i.[CompanyID]) IS NOT NULL
            UNION ALL
            SELECT
                CAST('25D46762-4EA5-4FD5-A99F-F5870F72164C' AS UNIQUEIDENTIFIER) AS [EntityID],
                i.[ID] AS [RecordUUID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [RecordKey],
                CAST(N'User' AS NVARCHAR(50)) AS [PrincipalType],
                TRY_CONVERT(UNIQUEIDENTIFIER, i.[SourceCreatedByUserID]) AS [PrincipalID],
                CAST(1 AS BIT) AS [CanRead],
                CAST(0 AS BIT) AS [CanUpdate],
                CAST(0 AS BIT) AS [CanDelete],
                CAST(0 AS BIT) AS [CanShare],
                CAST(0 AS TINYINT) AS [MaxVisibilityTier],
                CAST(1 AS BIT) AS [InheritUpHierarchy],
                CAST(0 AS BIT) AS [PropagatesToLinked],
                CAST(N'Owner' AS NVARCHAR(30)) AS [SourceKind],
                CAST('25D46762-4EA5-4FD5-A99F-F5870F72164C' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
                LOWER(CONVERT(NVARCHAR(36), i.[ID])) AS [SourceRecordKey],
                CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
            FROM inserted AS i
            WHERE i.[ID] IS NOT NULL
  AND DATALENGTH(LOWER(CONVERT(NVARCHAR(36), i.[ID]))) > 0
  AND TRY_CONVERT(UNIQUEIDENTIFIER, i.[SourceCreatedByUserID]) IS NOT NULL
        ) AS u
        GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];
    END;
END;
GO

-- -----------------------------------------------------------------------------
-- Atomic Backfill-Before-Flip Transaction
-- -----------------------------------------------------------------------------
SET XACT_ABORT ON;
BEGIN TRANSACTION;


-- Backfill RecordHierarchyClosure (Containment) for MJ_BizApps_Accounting: Accounting Company Profiles (ParentAccountingCompanyID)
DELETE FROM [${mjSchema}].[RecordHierarchyClosure]
WHERE [EntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC' AND [InheritanceScope] = N'Containment';

;WITH _hier AS (
    SELECT
        t.[ID] AS AncestorUUID,
        t.[ID] AS DescendantUUID,
        0 AS Depth,
        CAST(N',' + LOWER(CONVERT(NVARCHAR(36), t.[ID])) + N',' AS NVARCHAR(MAX)) AS VisitedPath
    FROM [${flyway:defaultSchema}].[AccountingCompanyProfile] AS t
    UNION ALL
    SELECT
        p.AncestorUUID,
        c.[ID] AS DescendantUUID,
        p.Depth + 1 AS Depth,
        p.VisitedPath + LOWER(CONVERT(NVARCHAR(36), c.[ID])) + N','
    FROM _hier AS p
    INNER JOIN [${flyway:defaultSchema}].[AccountingCompanyProfile] AS c
        ON c.[ParentAccountingCompanyID] = p.DescendantUUID
    WHERE p.Depth < 32
      AND CHARINDEX(N',' + LOWER(CONVERT(NVARCHAR(36), c.[ID])) + N',', p.VisitedPath) = 0
)
INSERT INTO [${mjSchema}].[RecordHierarchyClosure]
    ([EntityID], [AncestorUUID], [DescendantUUID], [AncestorKey], [DescendantKey], [Depth], [InheritanceScope])
SELECT
    '3E551198-AB66-478E-BEB6-C34EDBE242EC',
    AncestorUUID,
    DescendantUUID,
    LOWER(CONVERT(NVARCHAR(36), AncestorUUID)),
    LOWER(CONVERT(NVARCHAR(36), DescendantUUID)),
    MIN(Depth),
    N'Containment'
FROM _hier
GROUP BY AncestorUUID, DescendantUUID
OPTION (MAXRECURSION 33);

-- Backfill RecordAccessGrant from MJ_BizApps_Accounting: Accounting Company Profiles
DELETE FROM [${mjSchema}].[RecordAccessGrant]
WHERE [SourceEntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC' AND [SourceKind] IN (N'Company', N'Owner');

INSERT INTO [${mjSchema}].[RecordAccessGrant]
    ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
     [CanRead], [CanUpdate], [CanDelete], [CanShare],
     [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
     [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
SELECT
    u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID],
    CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
    CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
    CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
    u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey], MAX(u.[ExpiresAt])
FROM (
    SELECT
        CAST('3E551198-AB66-478E-BEB6-C34EDBE242EC' AS UNIQUEIDENTIFIER) AS [EntityID],
        src.[ID] AS [RecordUUID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [RecordKey],
        CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
        src.[ID] AS [PrincipalID],
        CAST(1 AS BIT) AS [CanRead],
        CAST(1 AS BIT) AS [CanUpdate],
        CAST(0 AS BIT) AS [CanDelete],
        CAST(0 AS BIT) AS [CanShare],
        CAST(1 AS TINYINT) AS [MaxVisibilityTier],
        CAST(0 AS BIT) AS [InheritUpHierarchy],
        CAST(1 AS BIT) AS [PropagatesToLinked],
        CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
        CAST('3E551198-AB66-478E-BEB6-C34EDBE242EC' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [SourceRecordKey],
        CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
    FROM [${flyway:defaultSchema}].[AccountingCompanyProfile] AS src
    WHERE src.[ID] IS NOT NULL AND src.[ID] IS NOT NULL
    UNION ALL
    SELECT
        CAST('3E551198-AB66-478E-BEB6-C34EDBE242EC' AS UNIQUEIDENTIFIER) AS [EntityID],
        src.[ID] AS [RecordUUID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [RecordKey],
        CAST(N'User' AS NVARCHAR(50)) AS [PrincipalType],
        src.[ApprovalCFOUserID] AS [PrincipalID],
        CAST(1 AS BIT) AS [CanRead],
        CAST(1 AS BIT) AS [CanUpdate],
        CAST(0 AS BIT) AS [CanDelete],
        CAST(0 AS BIT) AS [CanShare],
        CAST(0 AS TINYINT) AS [MaxVisibilityTier],
        CAST(1 AS BIT) AS [InheritUpHierarchy],
        CAST(0 AS BIT) AS [PropagatesToLinked],
        CAST(N'Owner' AS NVARCHAR(30)) AS [SourceKind],
        CAST('3E551198-AB66-478E-BEB6-C34EDBE242EC' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [SourceRecordKey],
        CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
    FROM [${flyway:defaultSchema}].[AccountingCompanyProfile] AS src
    WHERE src.[ID] IS NOT NULL AND src.[ApprovalCFOUserID] IS NOT NULL
) AS u
GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];

-- Backfill RecordAccessGrant from MJ_BizApps_Accounting: GL Accounts
DELETE FROM [${mjSchema}].[RecordAccessGrant]
WHERE [SourceEntityID] = '690BE4C8-C8F2-4067-B48B-57C0671B05A5' AND [SourceKind] IN (N'Company');

INSERT INTO [${mjSchema}].[RecordAccessGrant]
    ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
     [CanRead], [CanUpdate], [CanDelete], [CanShare],
     [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
     [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
SELECT
    u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID],
    CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
    CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
    CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
    u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey], MAX(u.[ExpiresAt])
FROM (
    SELECT
        CAST('690BE4C8-C8F2-4067-B48B-57C0671B05A5' AS UNIQUEIDENTIFIER) AS [EntityID],
        src.[ID] AS [RecordUUID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [RecordKey],
        CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
        src.[CompanyID] AS [PrincipalID],
        CAST(1 AS BIT) AS [CanRead],
        CAST(1 AS BIT) AS [CanUpdate],
        CAST(0 AS BIT) AS [CanDelete],
        CAST(0 AS BIT) AS [CanShare],
        CAST(1 AS TINYINT) AS [MaxVisibilityTier],
        CAST(0 AS BIT) AS [InheritUpHierarchy],
        CAST(1 AS BIT) AS [PropagatesToLinked],
        CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
        CAST('690BE4C8-C8F2-4067-B48B-57C0671B05A5' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [SourceRecordKey],
        CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
    FROM [${flyway:defaultSchema}].[GLAccount] AS src
    WHERE src.[ID] IS NOT NULL AND src.[CompanyID] IS NOT NULL
) AS u
GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];

-- Backfill RecordAccessGrant from MJ_BizApps_Accounting: Journal Entry Batches
DELETE FROM [${mjSchema}].[RecordAccessGrant]
WHERE [SourceEntityID] = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND [SourceKind] IN (N'Company');

INSERT INTO [${mjSchema}].[RecordAccessGrant]
    ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
     [CanRead], [CanUpdate], [CanDelete], [CanShare],
     [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
     [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
SELECT
    u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID],
    CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
    CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
    CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
    u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey], MAX(u.[ExpiresAt])
FROM (
    SELECT
        CAST('87AD37E9-62F9-4F0E-A15B-F64ADF009112' AS UNIQUEIDENTIFIER) AS [EntityID],
        src.[ID] AS [RecordUUID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [RecordKey],
        CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
        src.[CompanyID] AS [PrincipalID],
        CAST(1 AS BIT) AS [CanRead],
        CAST(1 AS BIT) AS [CanUpdate],
        CAST(0 AS BIT) AS [CanDelete],
        CAST(0 AS BIT) AS [CanShare],
        CAST(1 AS TINYINT) AS [MaxVisibilityTier],
        CAST(0 AS BIT) AS [InheritUpHierarchy],
        CAST(1 AS BIT) AS [PropagatesToLinked],
        CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
        CAST('87AD37E9-62F9-4F0E-A15B-F64ADF009112' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [SourceRecordKey],
        CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
    FROM [${flyway:defaultSchema}].[JournalEntryBatch] AS src
    WHERE src.[ID] IS NOT NULL AND src.[CompanyID] IS NOT NULL
) AS u
GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];

-- Backfill RecordAccessGrant from MJ_BizApps_Accounting: Journal Entries
DELETE FROM [${mjSchema}].[RecordAccessGrant]
WHERE [SourceEntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND [SourceKind] IN (N'Company');

INSERT INTO [${mjSchema}].[RecordAccessGrant]
    ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
     [CanRead], [CanUpdate], [CanDelete], [CanShare],
     [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
     [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
SELECT
    u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID],
    CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
    CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
    CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
    u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey], MAX(u.[ExpiresAt])
FROM (
    SELECT
        CAST('C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AS UNIQUEIDENTIFIER) AS [EntityID],
        src.[ID] AS [RecordUUID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [RecordKey],
        CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
        src.[CompanyID] AS [PrincipalID],
        CAST(1 AS BIT) AS [CanRead],
        CAST(1 AS BIT) AS [CanUpdate],
        CAST(0 AS BIT) AS [CanDelete],
        CAST(0 AS BIT) AS [CanShare],
        CAST(1 AS TINYINT) AS [MaxVisibilityTier],
        CAST(0 AS BIT) AS [InheritUpHierarchy],
        CAST(1 AS BIT) AS [PropagatesToLinked],
        CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
        CAST('C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [SourceRecordKey],
        CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
    FROM [${flyway:defaultSchema}].[JournalEntry] AS src
    WHERE src.[ID] IS NOT NULL AND src.[CompanyID] IS NOT NULL
) AS u
GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];

-- Backfill RecordAccessGrant from MJ_BizApps_Accounting: Tax Liabilities
DELETE FROM [${mjSchema}].[RecordAccessGrant]
WHERE [SourceEntityID] = '225AD8BA-D5D8-4C9F-8FAF-55243A69518F' AND [SourceKind] IN (N'Company');

INSERT INTO [${mjSchema}].[RecordAccessGrant]
    ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
     [CanRead], [CanUpdate], [CanDelete], [CanShare],
     [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
     [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
SELECT
    u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID],
    CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
    CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
    CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
    u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey], MAX(u.[ExpiresAt])
FROM (
    SELECT
        CAST('225AD8BA-D5D8-4C9F-8FAF-55243A69518F' AS UNIQUEIDENTIFIER) AS [EntityID],
        src.[ID] AS [RecordUUID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [RecordKey],
        CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
        src.[CompanyID] AS [PrincipalID],
        CAST(1 AS BIT) AS [CanRead],
        CAST(1 AS BIT) AS [CanUpdate],
        CAST(0 AS BIT) AS [CanDelete],
        CAST(0 AS BIT) AS [CanShare],
        CAST(1 AS TINYINT) AS [MaxVisibilityTier],
        CAST(0 AS BIT) AS [InheritUpHierarchy],
        CAST(0 AS BIT) AS [PropagatesToLinked],
        CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
        CAST('225AD8BA-D5D8-4C9F-8FAF-55243A69518F' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [SourceRecordKey],
        CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
    FROM [${flyway:defaultSchema}].[TaxLiability] AS src
    WHERE src.[ID] IS NOT NULL AND src.[CompanyID] IS NOT NULL
) AS u
GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];

-- Backfill RecordAccessGrant from MJ_BizApps_Accounting: Company Tax Nexus
DELETE FROM [${mjSchema}].[RecordAccessGrant]
WHERE [SourceEntityID] = '7441813D-B9A2-47FC-BFF8-784628B7C78F' AND [SourceKind] IN (N'Company');

INSERT INTO [${mjSchema}].[RecordAccessGrant]
    ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
     [CanRead], [CanUpdate], [CanDelete], [CanShare],
     [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
     [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
SELECT
    u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID],
    CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
    CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
    CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
    u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey], MAX(u.[ExpiresAt])
FROM (
    SELECT
        CAST('7441813D-B9A2-47FC-BFF8-784628B7C78F' AS UNIQUEIDENTIFIER) AS [EntityID],
        src.[ID] AS [RecordUUID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [RecordKey],
        CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
        src.[CompanyID] AS [PrincipalID],
        CAST(1 AS BIT) AS [CanRead],
        CAST(1 AS BIT) AS [CanUpdate],
        CAST(0 AS BIT) AS [CanDelete],
        CAST(0 AS BIT) AS [CanShare],
        CAST(1 AS TINYINT) AS [MaxVisibilityTier],
        CAST(0 AS BIT) AS [InheritUpHierarchy],
        CAST(0 AS BIT) AS [PropagatesToLinked],
        CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
        CAST('7441813D-B9A2-47FC-BFF8-784628B7C78F' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [SourceRecordKey],
        CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
    FROM [${flyway:defaultSchema}].[CompanyTaxNexus] AS src
    WHERE src.[ID] IS NOT NULL AND src.[CompanyID] IS NOT NULL
) AS u
GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];

-- Backfill RecordAccessGrant from MJ_BizApps_Accounting: Intercompany Account Matches
DELETE FROM [${mjSchema}].[RecordAccessGrant]
WHERE [SourceEntityID] = '0227DA4A-D978-462C-AEFC-5BAE640103EA' AND [SourceKind] IN (N'Company');

INSERT INTO [${mjSchema}].[RecordAccessGrant]
    ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
     [CanRead], [CanUpdate], [CanDelete], [CanShare],
     [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
     [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
SELECT
    u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID],
    CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
    CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
    CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
    u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey], MAX(u.[ExpiresAt])
FROM (
    SELECT
        CAST('0227DA4A-D978-462C-AEFC-5BAE640103EA' AS UNIQUEIDENTIFIER) AS [EntityID],
        src.[ID] AS [RecordUUID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [RecordKey],
        CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
        src.[SourceCompanyID] AS [PrincipalID],
        CAST(1 AS BIT) AS [CanRead],
        CAST(1 AS BIT) AS [CanUpdate],
        CAST(0 AS BIT) AS [CanDelete],
        CAST(0 AS BIT) AS [CanShare],
        CAST(1 AS TINYINT) AS [MaxVisibilityTier],
        CAST(0 AS BIT) AS [InheritUpHierarchy],
        CAST(0 AS BIT) AS [PropagatesToLinked],
        CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
        CAST('0227DA4A-D978-462C-AEFC-5BAE640103EA' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [SourceRecordKey],
        CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
    FROM [${flyway:defaultSchema}].[IntercompanyAccountMatch] AS src
    WHERE src.[ID] IS NOT NULL AND src.[SourceCompanyID] IS NOT NULL
    UNION ALL
    SELECT
        CAST('0227DA4A-D978-462C-AEFC-5BAE640103EA' AS UNIQUEIDENTIFIER) AS [EntityID],
        src.[ID] AS [RecordUUID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [RecordKey],
        CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
        src.[TargetCompanyID] AS [PrincipalID],
        CAST(1 AS BIT) AS [CanRead],
        CAST(1 AS BIT) AS [CanUpdate],
        CAST(0 AS BIT) AS [CanDelete],
        CAST(0 AS BIT) AS [CanShare],
        CAST(1 AS TINYINT) AS [MaxVisibilityTier],
        CAST(0 AS BIT) AS [InheritUpHierarchy],
        CAST(0 AS BIT) AS [PropagatesToLinked],
        CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
        CAST('0227DA4A-D978-462C-AEFC-5BAE640103EA' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [SourceRecordKey],
        CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
    FROM [${flyway:defaultSchema}].[IntercompanyAccountMatch] AS src
    WHERE src.[ID] IS NOT NULL AND src.[TargetCompanyID] IS NOT NULL
) AS u
GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];

-- Backfill RecordAccessGrant from MJ_BizApps_Accounting: Finance Exceptions
DELETE FROM [${mjSchema}].[RecordAccessGrant]
WHERE [SourceEntityID] = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND [SourceKind] IN (N'Company', N'Owner');

INSERT INTO [${mjSchema}].[RecordAccessGrant]
    ([EntityID], [RecordUUID], [RecordKey], [PrincipalType], [PrincipalID],
     [CanRead], [CanUpdate], [CanDelete], [CanShare],
     [MaxVisibilityTier], [InheritUpHierarchy], [PropagatesToLinked],
     [SourceKind], [SourceEntityID], [SourceRecordKey], [ExpiresAt])
SELECT
    u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID],
    CAST(MAX(CAST(u.[CanRead] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanUpdate] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanDelete] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[CanShare] AS TINYINT)) AS BIT),
    CAST(MAX(u.[MaxVisibilityTier]) AS TINYINT),
    CAST(MAX(CAST(u.[InheritUpHierarchy] AS TINYINT)) AS BIT),
    CAST(MAX(CAST(u.[PropagatesToLinked] AS TINYINT)) AS BIT),
    u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey], MAX(u.[ExpiresAt])
FROM (
    SELECT
        CAST('25D46762-4EA5-4FD5-A99F-F5870F72164C' AS UNIQUEIDENTIFIER) AS [EntityID],
        src.[ID] AS [RecordUUID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [RecordKey],
        CAST(N'Company' AS NVARCHAR(50)) AS [PrincipalType],
        src.[CompanyID] AS [PrincipalID],
        CAST(1 AS BIT) AS [CanRead],
        CAST(1 AS BIT) AS [CanUpdate],
        CAST(0 AS BIT) AS [CanDelete],
        CAST(0 AS BIT) AS [CanShare],
        CAST(1 AS TINYINT) AS [MaxVisibilityTier],
        CAST(0 AS BIT) AS [InheritUpHierarchy],
        CAST(1 AS BIT) AS [PropagatesToLinked],
        CAST(N'Company' AS NVARCHAR(30)) AS [SourceKind],
        CAST('25D46762-4EA5-4FD5-A99F-F5870F72164C' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [SourceRecordKey],
        CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
    FROM [${flyway:defaultSchema}].[FinanceException] AS src
    WHERE src.[ID] IS NOT NULL AND src.[CompanyID] IS NOT NULL
    UNION ALL
    SELECT
        CAST('25D46762-4EA5-4FD5-A99F-F5870F72164C' AS UNIQUEIDENTIFIER) AS [EntityID],
        src.[ID] AS [RecordUUID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [RecordKey],
        CAST(N'User' AS NVARCHAR(50)) AS [PrincipalType],
        src.[SourceCreatedByUserID] AS [PrincipalID],
        CAST(1 AS BIT) AS [CanRead],
        CAST(0 AS BIT) AS [CanUpdate],
        CAST(0 AS BIT) AS [CanDelete],
        CAST(0 AS BIT) AS [CanShare],
        CAST(0 AS TINYINT) AS [MaxVisibilityTier],
        CAST(1 AS BIT) AS [InheritUpHierarchy],
        CAST(0 AS BIT) AS [PropagatesToLinked],
        CAST(N'Owner' AS NVARCHAR(30)) AS [SourceKind],
        CAST('25D46762-4EA5-4FD5-A99F-F5870F72164C' AS UNIQUEIDENTIFIER) AS [SourceEntityID],
        LOWER(CONVERT(NVARCHAR(36), src.[ID])) AS [SourceRecordKey],
        CAST(NULL AS DATETIMEOFFSET(7)) AS [ExpiresAt]
    FROM [${flyway:defaultSchema}].[FinanceException] AS src
    WHERE src.[ID] IS NOT NULL AND src.[SourceCreatedByUserID] IS NOT NULL
) AS u
GROUP BY u.[EntityID], u.[RecordUUID], u.[RecordKey], u.[PrincipalType], u.[PrincipalID], u.[SourceKind], u.[SourceEntityID], u.[SourceRecordKey];

-- Upsert declarative EntityAccessPolicy metadata
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = 'AC34DC40-B8AF-54D2-8B30-2A822FA51276' OR ([EntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC' AND [Name] = N'Accounting Company Profiles - Company Isolation'))
    INSERT INTO [${mjSchema}].[EntityAccessPolicy]
        ([ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
         [PrincipalSourceType], [PrincipalIDField], [DefaultMaxVisibilityTier], [InheritUpHierarchy],
         [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
         [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence])
    VALUES ('AC34DC40-B8AF-54D2-8B30-2A822FA51276', '3E551198-AB66-478E-BEB6-C34EDBE242EC', N'Accounting Company Profiles - Company Isolation', N'Accounting Company Profiles - Company Isolation (Company)', N'Company', '3E551198-AB66-478E-BEB6-C34EDBE242EC', N'ID',
            N'Company', N'ID', 1, 0,
            1, 1, 1, 0, 0,
            NULL, NULL, 1, 10);
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = 'AE55086E-65FB-5E9F-9B1D-AB87FA19F97C' OR ([EntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC' AND [Name] = N'Accounting Company Profiles - Approval CFO Owner'))
    INSERT INTO [${mjSchema}].[EntityAccessPolicy]
        ([ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
         [PrincipalSourceType], [PrincipalIDField], [DefaultMaxVisibilityTier], [InheritUpHierarchy],
         [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
         [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence])
    VALUES ('AE55086E-65FB-5E9F-9B1D-AB87FA19F97C', '3E551198-AB66-478E-BEB6-C34EDBE242EC', N'Accounting Company Profiles - Approval CFO Owner', N'Accounting Company Profiles - Approval CFO Owner (Owner)', N'Owner', '3E551198-AB66-478E-BEB6-C34EDBE242EC', N'ID',
            N'User', N'ApprovalCFOUserID', 0, 1,
            0, 1, 1, 0, 0,
            NULL, NULL, 1, 20);
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '7A3FEB3E-A8CE-5B4C-A981-AAB20D91E13F' OR ([EntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC' AND [Name] = N'Accounting Company Profiles - Parent Company Containment'))
    INSERT INTO [${mjSchema}].[EntityAccessPolicy]
        ([ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
         [PrincipalSourceType], [PrincipalIDField], [DefaultMaxVisibilityTier], [InheritUpHierarchy],
         [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
         [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence])
    VALUES ('7A3FEB3E-A8CE-5B4C-A981-AAB20D91E13F', '3E551198-AB66-478E-BEB6-C34EDBE242EC', N'Accounting Company Profiles - Parent Company Containment', N'Accounting Company Profiles - Parent Company Containment (ParentInherit)', N'ParentInherit', '3E551198-AB66-478E-BEB6-C34EDBE242EC', N'ID',
            NULL, NULL, 1, 0,
            0, 1, 0, 0, 0,
            N'ParentAccountingCompanyID', NULL, 1, 30);
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '69469CE4-63B5-5DE9-988D-DFC3E5BE4D26' OR ([EntityID] = '690BE4C8-C8F2-4067-B48B-57C0671B05A5' AND [Name] = N'GL Accounts - Company Isolation'))
    INSERT INTO [${mjSchema}].[EntityAccessPolicy]
        ([ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
         [PrincipalSourceType], [PrincipalIDField], [DefaultMaxVisibilityTier], [InheritUpHierarchy],
         [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
         [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence])
    VALUES ('69469CE4-63B5-5DE9-988D-DFC3E5BE4D26', '690BE4C8-C8F2-4067-B48B-57C0671B05A5', N'GL Accounts - Company Isolation', N'GL Accounts - Company Isolation (Company)', N'Company', '690BE4C8-C8F2-4067-B48B-57C0671B05A5', N'ID',
            N'Company', N'CompanyID', 1, 0,
            1, 1, 1, 0, 0,
            NULL, NULL, 1, 10);
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '69AF156A-C726-515A-8688-9002B04AA590' OR ([EntityID] = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND [Name] = N'Journal Entry Batches - Company Isolation'))
    INSERT INTO [${mjSchema}].[EntityAccessPolicy]
        ([ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
         [PrincipalSourceType], [PrincipalIDField], [DefaultMaxVisibilityTier], [InheritUpHierarchy],
         [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
         [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence])
    VALUES ('69AF156A-C726-515A-8688-9002B04AA590', '87AD37E9-62F9-4F0E-A15B-F64ADF009112', N'Journal Entry Batches - Company Isolation', N'Journal Entry Batches - Company Isolation (Company)', N'Company', '87AD37E9-62F9-4F0E-A15B-F64ADF009112', N'ID',
            N'Company', N'CompanyID', 1, 0,
            1, 1, 1, 0, 0,
            NULL, NULL, 1, 10);
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '3FD838A9-2F8E-5824-9980-6D2075FB24A3' OR ([EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND [Name] = N'Journal Entries - Company Isolation'))
    INSERT INTO [${mjSchema}].[EntityAccessPolicy]
        ([ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
         [PrincipalSourceType], [PrincipalIDField], [DefaultMaxVisibilityTier], [InheritUpHierarchy],
         [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
         [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence])
    VALUES ('3FD838A9-2F8E-5824-9980-6D2075FB24A3', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', N'Journal Entries - Company Isolation', N'Journal Entries - Company Isolation (Company)', N'Company', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', N'ID',
            N'Company', N'CompanyID', 1, 0,
            1, 1, 1, 0, 0,
            NULL, NULL, 1, 10);
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = 'CC16DAC9-659D-5D77-8FB6-1BE566F8E557' OR ([EntityID] = 'D70C29F6-F5A1-472C-B267-67CE7C2C2319' AND [Name] = N'Journal Entry Lines - Inherit From Journal Entry'))
    INSERT INTO [${mjSchema}].[EntityAccessPolicy]
        ([ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
         [PrincipalSourceType], [PrincipalIDField], [DefaultMaxVisibilityTier], [InheritUpHierarchy],
         [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
         [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence])
    VALUES ('CC16DAC9-659D-5D77-8FB6-1BE566F8E557', 'D70C29F6-F5A1-472C-B267-67CE7C2C2319', N'Journal Entry Lines - Inherit From Journal Entry', N'Journal Entry Lines - Inherit From Journal Entry (ParentInherit)', N'ParentInherit', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', N'ID',
            NULL, NULL, 1, 0,
            0, 1, 1, 1, 0,
            N'JournalEntryID', NULL, 1, 10);
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '8E8F4EBC-5730-5CB1-8EC2-6A6FBDA019C7' OR ([EntityID] = '225AD8BA-D5D8-4C9F-8FAF-55243A69518F' AND [Name] = N'Tax Liabilities - Company Isolation'))
    INSERT INTO [${mjSchema}].[EntityAccessPolicy]
        ([ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
         [PrincipalSourceType], [PrincipalIDField], [DefaultMaxVisibilityTier], [InheritUpHierarchy],
         [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
         [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence])
    VALUES ('8E8F4EBC-5730-5CB1-8EC2-6A6FBDA019C7', '225AD8BA-D5D8-4C9F-8FAF-55243A69518F', N'Tax Liabilities - Company Isolation', N'Tax Liabilities - Company Isolation (Company)', N'Company', '225AD8BA-D5D8-4C9F-8FAF-55243A69518F', N'ID',
            N'Company', N'CompanyID', 1, 0,
            0, 1, 1, 0, 0,
            NULL, NULL, 1, 10);
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '02200ACD-245E-5B2D-AA51-A0C42957A992' OR ([EntityID] = '7441813D-B9A2-47FC-BFF8-784628B7C78F' AND [Name] = N'Company Tax Nexus - Company Isolation'))
    INSERT INTO [${mjSchema}].[EntityAccessPolicy]
        ([ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
         [PrincipalSourceType], [PrincipalIDField], [DefaultMaxVisibilityTier], [InheritUpHierarchy],
         [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
         [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence])
    VALUES ('02200ACD-245E-5B2D-AA51-A0C42957A992', '7441813D-B9A2-47FC-BFF8-784628B7C78F', N'Company Tax Nexus - Company Isolation', N'Company Tax Nexus - Company Isolation (Company)', N'Company', '7441813D-B9A2-47FC-BFF8-784628B7C78F', N'ID',
            N'Company', N'CompanyID', 1, 0,
            0, 1, 1, 0, 0,
            NULL, NULL, 1, 10);
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = 'E59DD1EC-D551-5A86-96ED-C79003B67E04' OR ([EntityID] = 'ED8DE594-26FD-4834-9DE7-B955681AC228' AND [Name] = N'GL Account Links - Inherit From GL Account'))
    INSERT INTO [${mjSchema}].[EntityAccessPolicy]
        ([ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
         [PrincipalSourceType], [PrincipalIDField], [DefaultMaxVisibilityTier], [InheritUpHierarchy],
         [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
         [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence])
    VALUES ('E59DD1EC-D551-5A86-96ED-C79003B67E04', 'ED8DE594-26FD-4834-9DE7-B955681AC228', N'GL Account Links - Inherit From GL Account', N'GL Account Links - Inherit From GL Account (ParentInherit)', N'ParentInherit', '690BE4C8-C8F2-4067-B48B-57C0671B05A5', N'ID',
            NULL, NULL, 1, 0,
            0, 1, 1, 1, 0,
            N'GLAccountID', NULL, 1, 10);
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '604087A7-1D25-579F-90E6-103FC7886353' OR ([EntityID] = '0227DA4A-D978-462C-AEFC-5BAE640103EA' AND [Name] = N'Intercompany Account Matches - Source Company Isolation'))
    INSERT INTO [${mjSchema}].[EntityAccessPolicy]
        ([ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
         [PrincipalSourceType], [PrincipalIDField], [DefaultMaxVisibilityTier], [InheritUpHierarchy],
         [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
         [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence])
    VALUES ('604087A7-1D25-579F-90E6-103FC7886353', '0227DA4A-D978-462C-AEFC-5BAE640103EA', N'Intercompany Account Matches - Source Company Isolation', N'Intercompany Account Matches - Source Company Isolation (Company)', N'Company', '0227DA4A-D978-462C-AEFC-5BAE640103EA', N'ID',
            N'Company', N'SourceCompanyID', 1, 0,
            0, 1, 1, 0, 0,
            NULL, NULL, 1, 10);
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '4A86CBB2-5DE6-5848-A08F-F4C030BB5A3D' OR ([EntityID] = '0227DA4A-D978-462C-AEFC-5BAE640103EA' AND [Name] = N'Intercompany Account Matches - Target Company Isolation'))
    INSERT INTO [${mjSchema}].[EntityAccessPolicy]
        ([ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
         [PrincipalSourceType], [PrincipalIDField], [DefaultMaxVisibilityTier], [InheritUpHierarchy],
         [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
         [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence])
    VALUES ('4A86CBB2-5DE6-5848-A08F-F4C030BB5A3D', '0227DA4A-D978-462C-AEFC-5BAE640103EA', N'Intercompany Account Matches - Target Company Isolation', N'Intercompany Account Matches - Target Company Isolation (Company)', N'Company', '0227DA4A-D978-462C-AEFC-5BAE640103EA', N'ID',
            N'Company', N'TargetCompanyID', 1, 0,
            0, 1, 1, 0, 0,
            NULL, NULL, 1, 20);
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '001BC38B-7A34-5FB2-8F38-3F68406F90B0' OR ([EntityID] = '0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7' AND [Name] = N'Intercompany Account Match Dimensions - Inherit From Match'))
    INSERT INTO [${mjSchema}].[EntityAccessPolicy]
        ([ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
         [PrincipalSourceType], [PrincipalIDField], [DefaultMaxVisibilityTier], [InheritUpHierarchy],
         [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
         [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence])
    VALUES ('001BC38B-7A34-5FB2-8F38-3F68406F90B0', '0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7', N'Intercompany Account Match Dimensions - Inherit From Match', N'Intercompany Account Match Dimensions - Inherit From Match (ParentInherit)', N'ParentInherit', '0227DA4A-D978-462C-AEFC-5BAE640103EA', N'ID',
            NULL, NULL, 1, 0,
            0, 1, 1, 1, 0,
            N'IntercompanyAccountMatchID', NULL, 1, 10);
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '46E7D6EB-0414-5E33-BDD3-81A8FDF96E3F' OR ([EntityID] = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND [Name] = N'Finance Exceptions - Company Isolation'))
    INSERT INTO [${mjSchema}].[EntityAccessPolicy]
        ([ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
         [PrincipalSourceType], [PrincipalIDField], [DefaultMaxVisibilityTier], [InheritUpHierarchy],
         [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
         [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence])
    VALUES ('46E7D6EB-0414-5E33-BDD3-81A8FDF96E3F', '25D46762-4EA5-4FD5-A99F-F5870F72164C', N'Finance Exceptions - Company Isolation', N'Finance Exceptions - Company Isolation (Company)', N'Company', '25D46762-4EA5-4FD5-A99F-F5870F72164C', N'ID',
            N'Company', N'CompanyID', 1, 0,
            1, 1, 1, 0, 0,
            NULL, NULL, 1, 10);
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = 'B964A524-2C9D-5CA7-A366-5D890A90D225' OR ([EntityID] = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND [Name] = N'Finance Exceptions - Source Creator Owner'))
    INSERT INTO [${mjSchema}].[EntityAccessPolicy]
        ([ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
         [PrincipalSourceType], [PrincipalIDField], [DefaultMaxVisibilityTier], [InheritUpHierarchy],
         [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
         [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence])
    VALUES ('B964A524-2C9D-5CA7-A366-5D890A90D225', '25D46762-4EA5-4FD5-A99F-F5870F72164C', N'Finance Exceptions - Source Creator Owner', N'Finance Exceptions - Source Creator Owner (Owner)', N'Owner', '25D46762-4EA5-4FD5-A99F-F5870F72164C', N'ID',
            N'User', N'SourceCreatedByUserID', 0, 1,
            0, 1, 0, 0, 0,
            NULL, NULL, 1, 20);
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '4DAD7D99-4712-5AC6-8E47-BF1149B62FD8' OR ([EntityID] = 'B99CF741-55CC-411B-AB2E-CA70E05167CE' AND [Name] = N'Journal Entry Line Dimensions - Scope Via Journal Entry'))
    INSERT INTO [${mjSchema}].[EntityAccessPolicy]
        ([ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
         [PrincipalSourceType], [PrincipalIDField], [DefaultMaxVisibilityTier], [InheritUpHierarchy],
         [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
         [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence])
    VALUES ('4DAD7D99-4712-5AC6-8E47-BF1149B62FD8', 'B99CF741-55CC-411B-AB2E-CA70E05167CE', N'Journal Entry Line Dimensions - Scope Via Journal Entry', N'Inherits multi-company access from JournalEntry via JournalEntryLineID.', N'CustomProjector', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', N'ID',
            NULL, NULL, 1, 0,
            0, 1, 1, 0, 0,
            NULL, NULL, 1, 10);
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityAccessPolicy] WHERE [ID] = '308A4C7E-F9B1-5913-B0F6-B8B3FEED20DB' OR ([EntityID] = '0F2F95C9-933E-4E2F-8110-6AF0157FE4D9' AND [Name] = N'GL Account Link Dimensions - Scope Via GL Account'))
    INSERT INTO [${mjSchema}].[EntityAccessPolicy]
        ([ID], [EntityID], [Name], [Description], [PolicyKind], [SourceEntityID], [TargetRecordField],
         [PrincipalSourceType], [PrincipalIDField], [DefaultMaxVisibilityTier], [InheritUpHierarchy],
         [PropagatesToLinked], [CanRead], [CanUpdate], [CanDelete], [CanShare],
         [ParentEntityField], [ConditionRulesJSON], [IsActive], [Sequence])
    VALUES ('308A4C7E-F9B1-5913-B0F6-B8B3FEED20DB', '0F2F95C9-933E-4E2F-8110-6AF0157FE4D9', N'GL Account Link Dimensions - Scope Via GL Account', N'Inherits multi-company access from GLAccount via GLAccountLinkID.', N'CustomProjector', '690BE4C8-C8F2-4067-B48B-57C0671B05A5', N'ID',
            NULL, NULL, 1, 0,
            0, 1, 1, 0, 0,
            NULL, NULL, 1, 10);

-- Upsert Native RowLevelSecurityFilter records and bind EntityPermission.ReadRLSFilterID
IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '554AB075-9EAA-56D7-93D1-1DF1B9B4A72D')
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Accounting Company Profiles - Readable Rows', [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Accounting Company Profiles.',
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
)', [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     \"ID\" IN (\n        SELECT rhc_p.\"DescendantUUID\"\n        FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n            ON rag.\"EntityID\" = rhc_p.\"EntityID\"\n           AND rag.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rhc_p.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rhc_p.\"InheritanceScope\" = ''Containment''\n          AND rhc_p.\"Depth\" > 0\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rhc_p.\"DescendantUUID\"\n        FROM \"__mj\".\"RecordHierarchyClosure\" AS rhc_p\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n            ON rag_b.\"EntityID\" = rhc_p.\"EntityID\"\n           AND rag_b.\"RecordUUID\" = rhc_p.\"AncestorUUID\"\n        WHERE rhc_p.\"EntityID\" = ''3E551198-AB66-478E-BEB6-C34EDBE242EC''\n          AND rhc_p.\"InheritanceScope\" = ''Containment''\n          AND rhc_p.\"Depth\" > 0\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '554AB075-9EAA-56D7-93D1-1DF1B9B4A72D';
ELSE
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
UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = '554AB075-9EAA-56D7-93D1-1DF1B9B4A72D'
WHERE [EntityID] = '3E551198-AB66-478E-BEB6-C34EDBE242EC'
  AND [RoleID] NOT IN (
      SELECT [ID] FROM [${mjSchema}].[Role]
      WHERE [Name] IN (N'Developer', N'Integration', N'System', N'Administrator')
  )
  AND ([Type] IS NULL OR [Type] = N'Allow');

IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '044BB41A-EA20-5152-8768-8592CAA7CC8F')
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: GL Accounts - Readable Rows', [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: GL Accounts.',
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
)', [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '044BB41A-EA20-5152-8768-8592CAA7CC8F';
ELSE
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
UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = '044BB41A-EA20-5152-8768-8592CAA7CC8F'
WHERE [EntityID] = '690BE4C8-C8F2-4067-B48B-57C0671B05A5'
  AND [RoleID] NOT IN (
      SELECT [ID] FROM [${mjSchema}].[Role]
      WHERE [Name] IN (N'Developer', N'Integration', N'System', N'Administrator')
  )
  AND ([Type] IS NULL OR [Type] = N'Allow');

IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '97D9F105-02A7-5720-A583-0219773412C5')
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Journal Entry Batches - Readable Rows', [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entry Batches.',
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
)', [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''87AD37E9-62F9-4F0E-A15B-F64ADF009112''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''87AD37E9-62F9-4F0E-A15B-F64ADF009112''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '97D9F105-02A7-5720-A583-0219773412C5';
ELSE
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
UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = '97D9F105-02A7-5720-A583-0219773412C5'
WHERE [EntityID] = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'
  AND [RoleID] NOT IN (
      SELECT [ID] FROM [${mjSchema}].[Role]
      WHERE [Name] IN (N'Developer', N'Integration', N'System', N'Administrator')
  )
  AND ([Type] IS NULL OR [Type] = N'Allow');

IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'F595081E-3264-52A7-BE7E-58F93F410855')
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Journal Entries - Readable Rows', [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entries.',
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
)', [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'F595081E-3264-52A7-BE7E-58F93F410855';
ELSE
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
UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = 'F595081E-3264-52A7-BE7E-58F93F410855'
WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'
  AND [RoleID] NOT IN (
      SELECT [ID] FROM [${mjSchema}].[Role]
      WHERE [Name] IN (N'Developer', N'Integration', N'System', N'Administrator')
  )
  AND ([Type] IS NULL OR [Type] = N'Allow');

IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '761A86D6-B406-5E64-B03F-11303D50D9E4')
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Journal Entry Lines - Readable Rows', [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entry Lines.',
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
)', [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''D70C29F6-F5A1-472C-B267-67CE7C2C2319''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''D70C29F6-F5A1-472C-B267-67CE7C2C2319''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"JournalEntryID\" IS NOT NULL\n        AND     \"JournalEntryID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"JournalEntryID\" IS NOT NULL\n        AND     \"JournalEntryID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '761A86D6-B406-5E64-B03F-11303D50D9E4';
ELSE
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
UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = '761A86D6-B406-5E64-B03F-11303D50D9E4'
WHERE [EntityID] = 'D70C29F6-F5A1-472C-B267-67CE7C2C2319'
  AND [RoleID] NOT IN (
      SELECT [ID] FROM [${mjSchema}].[Role]
      WHERE [Name] IN (N'Developer', N'Integration', N'System', N'Administrator')
  )
  AND ([Type] IS NULL OR [Type] = N'Allow');

IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'E6D8CC89-FD51-5B72-B78F-2149B0FA4582')
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Tax Liabilities - Readable Rows', [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Tax Liabilities.',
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
)', [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''225AD8BA-D5D8-4C9F-8FAF-55243A69518F''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''225AD8BA-D5D8-4C9F-8FAF-55243A69518F''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'E6D8CC89-FD51-5B72-B78F-2149B0FA4582';
ELSE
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
UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = 'E6D8CC89-FD51-5B72-B78F-2149B0FA4582'
WHERE [EntityID] = '225AD8BA-D5D8-4C9F-8FAF-55243A69518F'
  AND [RoleID] NOT IN (
      SELECT [ID] FROM [${mjSchema}].[Role]
      WHERE [Name] IN (N'Developer', N'Integration', N'System', N'Administrator')
  )
  AND ([Type] IS NULL OR [Type] = N'Allow');

IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'A23B622A-EE36-5195-A3F7-C21CD163929F')
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Company Tax Nexus - Readable Rows', [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Company Tax Nexus.',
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
)', [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''7441813D-B9A2-47FC-BFF8-784628B7C78F''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''7441813D-B9A2-47FC-BFF8-784628B7C78F''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'A23B622A-EE36-5195-A3F7-C21CD163929F';
ELSE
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
UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = 'A23B622A-EE36-5195-A3F7-C21CD163929F'
WHERE [EntityID] = '7441813D-B9A2-47FC-BFF8-784628B7C78F'
  AND [RoleID] NOT IN (
      SELECT [ID] FROM [${mjSchema}].[Role]
      WHERE [Name] IN (N'Developer', N'Integration', N'System', N'Administrator')
  )
  AND ([Type] IS NULL OR [Type] = N'Allow');

IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'F450038D-8E3C-5B60-8AAB-D71EEF67714B')
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: GL Account Links - Readable Rows', [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: GL Account Links.',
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
)', [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''ED8DE594-26FD-4834-9DE7-B955681AC228''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''ED8DE594-26FD-4834-9DE7-B955681AC228''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"GLAccountID\" IS NOT NULL\n        AND     \"GLAccountID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"GLAccountID\" IS NOT NULL\n        AND     \"GLAccountID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'F450038D-8E3C-5B60-8AAB-D71EEF67714B';
ELSE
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
UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = 'F450038D-8E3C-5B60-8AAB-D71EEF67714B'
WHERE [EntityID] = 'ED8DE594-26FD-4834-9DE7-B955681AC228'
  AND [RoleID] NOT IN (
      SELECT [ID] FROM [${mjSchema}].[Role]
      WHERE [Name] IN (N'Developer', N'Integration', N'System', N'Administrator')
  )
  AND ([Type] IS NULL OR [Type] = N'Allow');

IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '8C3D4DB9-5746-59B7-9FB6-87728FD3C577')
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Intercompany Account Matches - Readable Rows', [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Intercompany Account Matches.',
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
)', [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '8C3D4DB9-5746-59B7-9FB6-87728FD3C577';
ELSE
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
UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = '8C3D4DB9-5746-59B7-9FB6-87728FD3C577'
WHERE [EntityID] = '0227DA4A-D978-462C-AEFC-5BAE640103EA'
  AND [RoleID] NOT IN (
      SELECT [ID] FROM [${mjSchema}].[Role]
      WHERE [Name] IN (N'Developer', N'Integration', N'System', N'Administrator')
  )
  AND ([Type] IS NULL OR [Type] = N'Allow');

IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'C6837064-9E42-526A-AC6D-A2FFB052083D')
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Intercompany Account Match Dimensions - Readable Rows', [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Intercompany Account Match Dimensions.',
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
)', [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n    OR     (\n        \"IntercompanyAccountMatchID\" IS NOT NULL\n        AND     \"IntercompanyAccountMatchID\" IN (\n            SELECT rag.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag\n            INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n                ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n               AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n            WHERE rag.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n              AND rag.\"RecordUUID\" IS NOT NULL\n              AND uep.\"UserID\" = ''{{UserID}}''\n              AND rag.\"CanRead\" = TRUE\n              AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n              AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n              AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n        )\n    )\n    OR     (\n        \"IntercompanyAccountMatchID\" IS NOT NULL\n        AND     \"IntercompanyAccountMatchID\" IN (\n            SELECT rag_b.\"RecordUUID\"\n            FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n            WHERE rag_b.\"EntityID\" = ''0227DA4A-D978-462C-AEFC-5BAE640103EA''\n              AND rag_b.\"RecordUUID\" IS NOT NULL\n              AND rag_b.\"CanRead\" = TRUE\n              AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n              AND (\n                  rag_b.\"PrincipalType\" = ''Public''\n                  OR (\n                      rag_b.\"PrincipalType\" = ''Everyone''\n                      AND EXISTS (\n                          SELECT 1\n                          FROM \"__mj\".\"User\" AS eu\n                          WHERE eu.\"ID\" = ''{{UserID}}''\n                            AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                            AND ''{{IsAnonymous}}'' <> ''1''\n                      )\n                  )\n              )\n        )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'C6837064-9E42-526A-AC6D-A2FFB052083D';
ELSE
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
UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = 'C6837064-9E42-526A-AC6D-A2FFB052083D'
WHERE [EntityID] = '0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7'
  AND [RoleID] NOT IN (
      SELECT [ID] FROM [${mjSchema}].[Role]
      WHERE [Name] IN (N'Developer', N'Integration', N'System', N'Administrator')
  )
  AND ([Type] IS NULL OR [Type] = N'Allow');

IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '5FC225A4-A66D-528C-B42A-8C6D2A85D68A')
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Finance Exceptions - Readable Rows', [Description] = N'Native RecordAccessGrant read filter for MJ_BizApps_Accounting: Finance Exceptions.',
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
)', [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"ID\" IN (\n        SELECT rag.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE rag.\"EntityID\" = ''25D46762-4EA5-4FD5-A99F-F5870F72164C''\n          AND rag.\"RecordUUID\" IS NOT NULL\n          AND uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR     \"ID\" IN (\n        SELECT rag_b.\"RecordUUID\"\n        FROM \"__mj\".\"RecordAccessGrant\" AS rag_b\n        WHERE rag_b.\"EntityID\" = ''25D46762-4EA5-4FD5-A99F-F5870F72164C''\n          AND rag_b.\"RecordUUID\" IS NOT NULL\n          AND rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '5FC225A4-A66D-528C-B42A-8C6D2A85D68A';
ELSE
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
UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = '5FC225A4-A66D-528C-B42A-8C6D2A85D68A'
WHERE [EntityID] = '25D46762-4EA5-4FD5-A99F-F5870F72164C'
  AND [RoleID] NOT IN (
      SELECT [ID] FROM [${mjSchema}].[Role]
      WHERE [Name] IN (N'Developer', N'Integration', N'System', N'Administrator')
  )
  AND ([Type] IS NULL OR [Type] = N'Allow');

IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = 'E8FDCD5B-4113-5AF2-AA28-07E1101944A8')
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: Journal Entry Line Dimensions - Readable Rows', [Description] = N'Native acyclic RecordAccessGrant read filter for MJ_BizApps_Accounting: Journal Entry Line Dimensions via MJ_BizApps_Accounting: Journal Entries.',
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
)', [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"JournalEntryLineID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_BizAppsAccounting\".\"JournalEntryLine\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n            ON rag.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n           AND rag.\"RecordUUID\" = j0.\"JournalEntryID\"\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR \"JournalEntryLineID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_BizAppsAccounting\".\"JournalEntryLine\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n            ON rag_b.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n           AND rag_b.\"RecordUUID\" = j0.\"JournalEntryID\"\n        WHERE rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = 'E8FDCD5B-4113-5AF2-AA28-07E1101944A8';
ELSE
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
)', N'{"FilterText":{"postgresql":"(\n    \"JournalEntryLineID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_BizAppsAccounting\".\"JournalEntryLine\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n            ON rag.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n           AND rag.\"RecordUUID\" = j0.\"JournalEntryID\"\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR \"JournalEntryLineID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_BizAppsAccounting\".\"JournalEntryLine\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n            ON rag_b.\"EntityID\" = ''C040A1FC-16CE-49CB-B0E2-4F233BD0D762''\n           AND rag_b.\"RecordUUID\" = j0.\"JournalEntryID\"\n        WHERE rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = 'E8FDCD5B-4113-5AF2-AA28-07E1101944A8'
WHERE [EntityID] = 'B99CF741-55CC-411B-AB2E-CA70E05167CE'
  AND [RoleID] NOT IN (
      SELECT [ID] FROM [${mjSchema}].[Role]
      WHERE [Name] IN (N'Developer', N'Integration', N'System', N'Administrator')
  )
  AND ([Type] IS NULL OR [Type] = N'Allow');

IF EXISTS (SELECT 1 FROM [${mjSchema}].[RowLevelSecurityFilter] WHERE [ID] = '89503886-87CB-5F69-965D-60AD42EA51E4')
    UPDATE [${mjSchema}].[RowLevelSecurityFilter]
    SET [Name] = N'Record Access: GL Account Link Dimensions - Readable Rows', [Description] = N'Native acyclic RecordAccessGrant read filter for MJ_BizApps_Accounting: GL Account Link Dimensions via MJ_BizApps_Accounting: GL Accounts.',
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
)', [PlatformVariants] = N'{"FilterText":{"postgresql":"(\n    \"GLAccountLinkID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_BizAppsAccounting\".\"GLAccountLink\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n            ON rag.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n           AND rag.\"RecordUUID\" = j0.\"GLAccountID\"\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR \"GLAccountLinkID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_BizAppsAccounting\".\"GLAccountLink\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n            ON rag_b.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n           AND rag_b.\"RecordUUID\" = j0.\"GLAccountID\"\n        WHERE rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}'
    WHERE [ID] = '89503886-87CB-5F69-965D-60AD42EA51E4';
ELSE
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
)', N'{"FilterText":{"postgresql":"(\n    \"GLAccountLinkID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_BizAppsAccounting\".\"GLAccountLink\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag\n            ON rag.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n           AND rag.\"RecordUUID\" = j0.\"GLAccountID\"\n        INNER JOIN \"__mj\".\"vwUserEffectivePrincipals\" AS uep\n            ON uep.\"PrincipalType\" = rag.\"PrincipalType\"\n           AND uep.\"PrincipalID\" = rag.\"PrincipalID\"\n        WHERE uep.\"UserID\" = ''{{UserID}}''\n          AND rag.\"CanRead\" = TRUE\n          AND uep.\"MaxVisibilityTier\" <= rag.\"MaxVisibilityTier\"\n          AND (rag.\"InheritUpHierarchy\" = TRUE OR uep.\"ViaHierarchy\" = FALSE)\n          AND (rag.\"ExpiresAt\" IS NULL OR rag.\"ExpiresAt\" > NOW())\n    )\n    OR \"GLAccountLinkID\" IN (\n        SELECT j0.\"ID\"\n        FROM \"__mj_BizAppsAccounting\".\"GLAccountLink\" AS j0\n        INNER JOIN \"__mj\".\"RecordAccessGrant\" AS rag_b\n            ON rag_b.\"EntityID\" = ''690BE4C8-C8F2-4067-B48B-57C0671B05A5''\n           AND rag_b.\"RecordUUID\" = j0.\"GLAccountID\"\n        WHERE rag_b.\"CanRead\" = TRUE\n          AND (rag_b.\"ExpiresAt\" IS NULL OR rag_b.\"ExpiresAt\" > NOW())\n          AND (\n              rag_b.\"PrincipalType\" = ''Public''\n              OR (\n                  rag_b.\"PrincipalType\" = ''Everyone''\n                  AND EXISTS (\n                      SELECT 1\n                      FROM \"__mj\".\"User\" AS eu\n                      WHERE eu.\"ID\" = ''{{UserID}}''\n                        AND eu.\"ID\" <> ''273910DF-28F1-45C1-A8F8-6E9AD8E5F008''\n                        AND ''{{IsAnonymous}}'' <> ''1''\n                  )\n              )\n          )\n    )\n)"},"_meta":{"translatedBy":"generator","sourceDialect":"sqlserver","verified":true}}');
UPDATE [${mjSchema}].[EntityPermission]
SET [ReadRLSFilterID] = '89503886-87CB-5F69-965D-60AD42EA51E4'
WHERE [EntityID] = '0F2F95C9-933E-4E2F-8110-6AF0157FE4D9'
  AND [RoleID] NOT IN (
      SELECT [ID] FROM [${mjSchema}].[Role]
      WHERE [Name] IN (N'Developer', N'Integration', N'System', N'Administrator')
  )
  AND ([Type] IS NULL OR [Type] = N'Allow');

-- Atomic Flip: RecordAccessModel = 'RecordGrant' (strictly after backfill in same transaction)
UPDATE [${mjSchema}].[Entity]
SET [RecordAccessModel] = N'RecordGrant'
WHERE [ID] IN (
    '3E551198-AB66-478E-BEB6-C34EDBE242EC',
    '690BE4C8-C8F2-4067-B48B-57C0671B05A5',
    '87AD37E9-62F9-4F0E-A15B-F64ADF009112',
    'C040A1FC-16CE-49CB-B0E2-4F233BD0D762',
    'D70C29F6-F5A1-472C-B267-67CE7C2C2319',
    '225AD8BA-D5D8-4C9F-8FAF-55243A69518F',
    '7441813D-B9A2-47FC-BFF8-784628B7C78F',
    'ED8DE594-26FD-4834-9DE7-B955681AC228',
    '0227DA4A-D978-462C-AEFC-5BAE640103EA',
    '0C1699A8-C1DF-49A0-AD5E-90BCE53A1FF7',
    '25D46762-4EA5-4FD5-A99F-F5870F72164C',
    'B99CF741-55CC-411B-AB2E-CA70E05167CE',
    '0F2F95C9-933E-4E2F-8110-6AF0157FE4D9'
);

UPDATE [${mjSchema}].[Entity]
SET [HasContainmentClosure] = 1
WHERE [ID] IN ('3E551198-AB66-478E-BEB6-C34EDBE242EC');

COMMIT TRANSACTION;
GO
