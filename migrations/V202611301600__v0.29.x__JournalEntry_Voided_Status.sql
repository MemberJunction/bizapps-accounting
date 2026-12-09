-- =============================================================================
-- Migration: V202611301600__v0.29.x__JournalEntry_Voided_Status.sql
-- Description: golive #378 — a terminal `Voided` journal entry status, so an
--              entry that never left the subledger can be cancelled in place
--              instead of offset by a mirror entry.
-- =============================================================================
--
-- WHY
--
-- D15 staged a deferred line's recognition as real forward-dated entries and
-- never edited or deleted a staged entry: a return or cancellation wrote a
-- mirror entry for every month still to come. A one-year subscription returned
-- in its first month left eleven pairs that net to zero, each pair correct only
-- if both halves land in the same batch, and each one more line for finance to
-- review at month-end (golive #378, #474).
--
-- The rule now: an entry that is still Pending, in no batch, has reached
-- nothing outside this ledger, so it can be voided. A Batched or GL-posted
-- entry is still corrected only by a reversing entry.
--
-- WHAT CHANGES
--
-- JournalEntry.Status gains `Voided`: terminal, reached only from Pending, never
-- in a batch. Three nullable columns record who voided the entry, when and why,
-- the same audit triple a cancelled or archived batch carries. They are required
-- on a Voided entry and empty on every other.
--
-- A Voided entry is frozen: no column of it and none of its lines or line
-- dimensions may change, and it cannot be deleted, so the record of what was
-- staged and why it was voided survives. Every reader that sums or batches
-- entries selects Pending, Batched or GLPosted by name, so a Voided entry drops
-- out of batch builds, the ERP send and balances without a filter of its own;
-- CK_JournalEntry_VoidedHasNoBatch keeps one out of a batch at the database.
--
-- Existing rows are Pending, Batched or GLPosted with the new columns NULL, so
-- every constraint below holds on them as added.
--
-- DETERMINISTIC, NOT IDEMPOTENT: this runs once, in order, against a database
-- that has the prior migrations.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. The two constraints that name the status list
-- -----------------------------------------------------------------------------
-- Two statements, not one: T-SQL and PostgreSQL spell a multi-constraint DROP differently, and two
-- single drops convert as they are.
ALTER TABLE __mj_BizAppsAccounting.JournalEntry DROP CONSTRAINT CK_JournalEntry_Status;
GO

ALTER TABLE __mj_BizAppsAccounting.JournalEntry DROP CONSTRAINT CK_JournalEntry_BatchedHasJournalEntryBatch;
GO


-- -----------------------------------------------------------------------------
-- 2. The void audit triple and the widened status list, in one statement
-- -----------------------------------------------------------------------------
-- VoidReason is NVARCHAR(1000), as JournalEntryBatch.CancelReason is. A Voided
-- entry needs all three; any other entry has none, so a void cannot be half
-- recorded and a live entry cannot carry a stale reason.
-- -----------------------------------------------------------------------------
ALTER TABLE __mj_BizAppsAccounting.JournalEntry ADD
    VoidReason      NVARCHAR(1000)   NULL,
    VoidedAt        DATETIMEOFFSET   NULL,
    VoidedByUserID  UNIQUEIDENTIFIER NULL
        CONSTRAINT FK_JournalEntry_VoidedBy FOREIGN KEY REFERENCES __mj.[User](ID),
    CONSTRAINT CK_JournalEntry_Status
        CHECK (Status IN ('Pending','Batched','GLPosted','Voided')),
    CONSTRAINT CK_JournalEntry_BatchedHasJournalEntryBatch
        CHECK (Status IN ('Pending','Voided') OR JournalEntryBatchID IS NOT NULL),
    CONSTRAINT CK_JournalEntry_VoidedHasNoBatch
        CHECK (Status <> 'Voided' OR JournalEntryBatchID IS NULL),
    CONSTRAINT CK_JournalEntry_VoidAudit CHECK (
        (Status = 'Voided'
            AND VoidReason IS NOT NULL
            AND LEN(TRIM(VoidReason)) > 0
            AND VoidedAt IS NOT NULL
            AND VoidedByUserID IS NOT NULL)
        OR
        (Status <> 'Voided'
            AND VoidReason IS NULL
            AND VoidedAt IS NULL
            AND VoidedByUserID IS NULL)
    );
GO


-- -----------------------------------------------------------------------------
-- 3. Only Pending → Voided, and a Voided entry is frozen
-- -----------------------------------------------------------------------------
-- trg_JournalEntry_Immutability refuses a locked entry's content changes but
-- not its move to a status it does not know, so Batched or GLPosted → Voided is
-- refused here. A new trigger rather than a fourth re-creation of that one: the
-- rules are about one status, and the existing trigger stays as reviewed.
-- THROW only, never ROLLBACK first (V202610011000).
-- -----------------------------------------------------------------------------
CREATE OR ALTER TRIGGER __mj_BizAppsAccounting.trg_JournalEntry_VoidRules
ON __mj_BizAppsAccounting.JournalEntry
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;

    -- An entry is created Pending; Voided is reached only by voiding a Pending one.
    IF EXISTS (SELECT 1 FROM inserted i WHERE i.Status = 'Voided' AND NOT EXISTS (SELECT 1 FROM deleted d WHERE d.ID = i.ID))
    BEGIN
        THROW 50040, 'A journal entry cannot be created Voided. Only a Pending entry in no batch can be voided.', 1;
    END;

    IF EXISTS (
        SELECT 1
        FROM inserted i
        JOIN deleted d ON d.ID = i.ID
        WHERE i.Status = 'Voided' AND d.Status NOT IN ('Pending','Voided')
    )
    BEGIN
        THROW 50040, 'Only a Pending journal entry in no batch can be voided. A Batched or GL-posted entry has left the subledger and is corrected with a reversing entry.', 1;
    END;

    -- A Voided entry never changes again: not its status, not its audit, not its content. Every
    -- column but the bookkeeping ones is compared, so trgUpdateJournalEntry's own __mj_UpdatedAt
    -- stamp (a nested update of the same row) and a Predictive Studio score still go through.
    IF EXISTS (
        SELECT i.ID, i.EntryNumber, i.CompanyID, i.EffectiveDate, i.EntryTypeID, i.Status, i.Description,
               i.LinkedEntityID, i.LinkedRecordID, i.ReversesJournalEntryID, i.ReversedByJournalEntryID,
               i.JournalEntryBatchID, i.GLPostedAt, i.GLReferenceID, i.FileID, i.ApprovalLevel,
               i.ApprovalRequestedByUserID, i.ApprovalTaskID, i.ApprovedAt, i.ApprovedByUserID,
               i.VoidReason, i.VoidedAt, i.VoidedByUserID
        FROM inserted i JOIN deleted d0 ON d0.ID = i.ID
        WHERE d0.Status = 'Voided'
        EXCEPT
        SELECT d.ID, d.EntryNumber, d.CompanyID, d.EffectiveDate, d.EntryTypeID, d.Status, d.Description,
               d.LinkedEntityID, d.LinkedRecordID, d.ReversesJournalEntryID, d.ReversedByJournalEntryID,
               d.JournalEntryBatchID, d.GLPostedAt, d.GLReferenceID, d.FileID, d.ApprovalLevel,
               d.ApprovalRequestedByUserID, d.ApprovalTaskID, d.ApprovedAt, d.ApprovedByUserID,
               d.VoidReason, d.VoidedAt, d.VoidedByUserID
        FROM deleted d
        WHERE d.Status = 'Voided'
    )
    BEGIN
        THROW 50041, 'A Voided journal entry cannot be changed. Voiding is final; book a new entry if the amount is still owed.', 1;
    END;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted WHERE Status = 'Voided')
    BEGIN
        THROW 50042, 'A Voided journal entry cannot be deleted: it is the record of what was staged and why it was voided.', 1;
    END;
END;
GO

CREATE OR ALTER TRIGGER __mj_BizAppsAccounting.trg_JEL_VoidedFrozen
ON __mj_BizAppsAccounting.JournalEntryLine
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM __mj_BizAppsAccounting.JournalEntry je
        WHERE je.Status = 'Voided'
          AND je.ID IN (SELECT JournalEntryID FROM inserted UNION SELECT JournalEntryID FROM deleted)
    )
    BEGIN
        THROW 50043, 'The lines of a Voided journal entry cannot be inserted, modified, or deleted.', 1;
    END;
END;
GO

CREATE OR ALTER TRIGGER __mj_BizAppsAccounting.trg_JELD_VoidedFrozen
ON __mj_BizAppsAccounting.JournalEntryLineDimension
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
        FROM __mj_BizAppsAccounting.JournalEntryLine jel
        JOIN __mj_BizAppsAccounting.JournalEntry je ON je.ID = jel.JournalEntryID
        WHERE je.Status = 'Voided'
          AND jel.ID IN (SELECT JournalEntryLineID FROM inserted UNION SELECT JournalEntryLineID FROM deleted)
    )
    BEGIN
        THROW 50044, 'The line dimensions of a Voided journal entry cannot be inserted, modified, or deleted.', 1;
    END;
END;
GO


-- -----------------------------------------------------------------------------
-- 4. Column descriptions — CodeGen carries these into EntityField.Description
-- -----------------------------------------------------------------------------
EXEC sp_updateextendedproperty @name = N'MS_Description',
    @value = N'Lifecycle state: Pending | Batched | GLPosted | Voided (BA-D6). Locked after Batched; only GLPosted transition and GL-roundtrip fields may change. Voided is terminal and reached only from Pending in no batch: the entry never reaches a batch, the ERP or a balance, and it and its lines are frozen.',
    @level0type = N'SCHEMA', @level0name = N'__mj_BizAppsAccounting', @level1type = N'TABLE', @level1name = N'JournalEntry', @level2type = N'COLUMN', @level2name = N'Status';
GO

EXEC sp_addextendedproperty @name = N'MS_Description',
    @value = N'Why this entry was voided instead of posted. Required when Status = Voided and empty otherwise (CK_JournalEntry_VoidAudit).',
    @level0type = N'SCHEMA', @level0name = N'__mj_BizAppsAccounting', @level1type = N'TABLE', @level1name = N'JournalEntry', @level2type = N'COLUMN', @level2name = N'VoidReason';
GO

EXEC sp_addextendedproperty @name = N'MS_Description',
    @value = N'When the entry was voided. Required when Status = Voided and empty otherwise.',
    @level0type = N'SCHEMA', @level0name = N'__mj_BizAppsAccounting', @level1type = N'TABLE', @level1name = N'JournalEntry', @level2type = N'COLUMN', @level2name = N'VoidedAt';
GO

EXEC sp_addextendedproperty @name = N'MS_Description',
    @value = N'User who voided the entry. Required when Status = Voided and empty otherwise.',
    @level0type = N'SCHEMA', @level0name = N'__mj_BizAppsAccounting', @level1type = N'TABLE', @level1name = N'JournalEntry', @level2type = N'COLUMN', @level2name = N'VoidedByUserID';
GO

















































-- =============================================================================
-- CODEGEN OUTPUT — GENERATED CODE BELOW THIS LINE. DO NOT EDIT BY HAND.
-- =============================================================================

/* Seed Hierarchy.IsHierarchy on legacy self-referencing FK MJ_BizApps_Accounting: Journal Entries.ReversedByJournalEntryID */
UPDATE [${mjSchema}].[EntityField]
                         SET [Configuration] = '{"Hierarchy":{"IsHierarchy":true}}'
                         WHERE [ID] = '1942E506-B262-4583-BBD9-51B18A56A743' AND ([Configuration] IS NULL OR [Configuration] = '');

/* Seed Hierarchy.IsHierarchy on legacy self-referencing FK MJ_BizApps_Accounting: Journal Entries.ReversesJournalEntryID */
UPDATE [${mjSchema}].[EntityField]
                         SET [Configuration] = '{"Hierarchy":{"IsHierarchy":true}}'
                         WHERE [ID] = 'AB87731D-1323-4D32-8C24-87AB12084818' AND ([Configuration] IS NULL OR [Configuration] = '');

/* SQL text to insert 3 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '947eef0f-b00c-49b8-9b16-0c88689f0621' OR (EntityID = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND Name = 'VoidReason')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '947eef0f-b00c-49b8-9b16-0c88689f0621',
            'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- Entity: MJ_BizApps_Accounting: Journal Entries
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
            'VoidReason',
            'Void Reason',
            'Why this entry was voided instead of posted. Required when Status = Voided and empty otherwise (CK_JournalEntry_VoidAudit).',
            'nvarchar',
            2000,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '8a93750e-873c-413d-8bce-1666efdf5fbe' OR (EntityID = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND Name = 'VoidedAt')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '8a93750e-873c-413d-8bce-1666efdf5fbe',
            'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- Entity: MJ_BizApps_Accounting: Journal Entries
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
            'VoidedAt',
            'Voided At',
            'When the entry was voided. Required when Status = Voided and empty otherwise.',
            'datetimeoffset',
            10,
            34,
            7,
            1,
            NULL,
            0,
            1,
            0,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'eff3b012-a3ea-4e3b-8181-0d6e1b8e50e8' OR (EntityID = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND Name = 'VoidedByUserID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'eff3b012-a3ea-4e3b-8181-0d6e1b8e50e8',
            'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- Entity: MJ_BizApps_Accounting: Journal Entries
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
            'VoidedByUserID',
            'Voided By User ID',
            'User who voided the entry. Required when Status = Voided and empty otherwise.',
            'uniqueidentifier',
            16,
            0,
            0,
            1,
            NULL,
            0,
            1,
            0,
            0,
            'E1238F34-2837-EF11-86D4-6045BDEE16E6',
            'ID',
            0,
            0,
            1,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

/* SQL text to sync 4 entity field value row(s) for entity field ID E5F8375D-12F9-4D6C-9502-080082D84921 */
INSERT INTO [${mjSchema}].[EntityFieldValue]
                                       ([ID], [EntityFieldID], [Sequence], [Value], [Code], [Source], [__mj_CreatedAt], [__mj_UpdatedAt])
                                    VALUES
                                       ('3e88733b-a0df-4576-9f87-373de22d27e2', 'E5F8375D-12F9-4D6C-9502-080082D84921', 4, 'Voided', 'Voided', 'Check', GETUTCDATE(), GETUTCDATE());
UPDATE [${mjSchema}].[EntityFieldValue] SET [Source]='Check' WHERE ID='58BD0017-C07F-4B0E-9726-A0D02234711A';
UPDATE [${mjSchema}].[EntityFieldValue] SET [Source]='Check' WHERE ID='3F8A28CB-7DAD-4EBF-897D-1E1C8FE3481B';
UPDATE [${mjSchema}].[EntityFieldValue] SET [Source]='Check' WHERE ID='8F9BC35C-B913-4366-B8F6-1348480315B5';

/* Create Entity Relationship: MJ: Users -> MJ_BizApps_Accounting: Journal Entries (One To Many via VoidedByUserID) */
   IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[EntityRelationship] WHERE [ID] = '91f06041-9fe2-4d3c-b70f-9b4a80f97511' OR ([EntityID] = 'E1238F34-2837-EF11-86D4-6045BDEE16E6' AND [RelatedEntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND [RelatedEntityJoinField] = 'VoidedByUserID')
   )
   BEGIN
      INSERT INTO [${mjSchema}].[EntityRelationship] ([ID], [EntityID], [RelatedEntityID], [RelatedEntityJoinField], [Type], [BundleInAPI], [DisplayInForm], [Sequence], [__mj_CreatedAt], [__mj_UpdatedAt])
                    VALUES ('91f06041-9fe2-4d3c-b70f-9b4a80f97511', 'E1238F34-2837-EF11-86D4-6045BDEE16E6', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', 'VoidedByUserID', 'One To Many', 1, 1, 152, GETUTCDATE(), GETUTCDATE())
   END;

/* SQL text to update entity field related entity name field map for entity field ID EFF3B012-A3EA-4E3B-8181-0D6E1B8E50E8 */
EXEC [${mjSchema}].[spUpdateEntityFieldRelatedEntityNameFieldMap] @EntityFieldID='EFF3B012-A3EA-4E3B-8181-0D6E1B8E50E8', @RelatedEntityNameFieldMap='VoidedByUser';

/* Index for Foreign Keys for JournalEntry */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: Index for Foreign Keys
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
-- Index for foreign key VoidedByUserID in table JournalEntry
-- Skipped when the index exists or another unfiltered index already leads with the column.
IF NOT EXISTS (
    SELECT 1
    FROM sys.indexes
    WHERE name = 'IDX_AUTO_MJ_FKEY_JournalEntry_VoidedByUserID'
    AND object_id = OBJECT_ID('[${flyway:defaultSchema}].[JournalEntry]')
    UNION ALL
    SELECT 1
    FROM sys.indexes i
    WHERE i.object_id = OBJECT_ID('[${flyway:defaultSchema}].[JournalEntry]')
    AND i.has_filter = 0
    AND i.is_disabled = 0
    AND i.is_hypothetical = 0
    AND (
        SELECT COUNT(*)
        FROM sys.index_columns ic
        WHERE ic.object_id = i.object_id
        AND ic.index_id = i.index_id
        AND ic.is_included_column = 0
        AND ((ic.key_ordinal = 1 AND COL_NAME(ic.object_id, ic.column_id) = 'VoidedByUserID'))
    ) = 1
)
CREATE INDEX IDX_AUTO_MJ_FKEY_JournalEntry_VoidedByUserID ON [${flyway:defaultSchema}].[JournalEntry] ([VoidedByUserID]);

/* Hierarchy Metadata Function SQL for MJ_BizApps_Accounting: Journal Entries.ReversesJournalEntryID */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: fnJournalEntryReversesJournalEntryID_GetHierarchyMeta
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
------------------------------------------------------------
----- HIERARCHY METADATA FUNCTION FOR: [JournalEntry].[ReversesJournalEntryID]
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[fnJournalEntryReversesJournalEntryID_GetHierarchyMeta]', 'IF') IS NOT NULL
    DROP FUNCTION [${flyway:defaultSchema}].[fnJournalEntryReversesJournalEntryID_GetHierarchyMeta];
GO

CREATE FUNCTION [${flyway:defaultSchema}].[fnJournalEntryReversesJournalEntryID_GetHierarchyMeta]
(
    @RecordID uniqueidentifier,
    @ParentID uniqueidentifier
)
RETURNS TABLE
AS
RETURN
(
    WITH CTE_Ancestors AS (
        SELECT
            [ID],
            [ReversesJournalEntryID],
            0 AS [Depth],
            CAST('/' + CAST([ID] AS NVARCHAR(36)) + '/' AS NVARCHAR(MAX)) AS [Path]
        FROM
            [${flyway:defaultSchema}].[JournalEntry]
        WHERE
            [ID] = @RecordID

        UNION ALL

        SELECT
            p.[ID],
            p.[ReversesJournalEntryID],
            c.[Depth] + 1 AS [Depth],
            CAST('/' + CAST(p.[ID] AS NVARCHAR(36)) + c.[Path] AS NVARCHAR(MAX)) AS [Path]
        FROM
            [${flyway:defaultSchema}].[JournalEntry] p
        INNER JOIN
            CTE_Ancestors c ON p.[ID] = c.[ReversesJournalEntryID]
        WHERE
            c.[Depth] < 100
    )
    SELECT TOP 1
        a.[ID] AS [RootID],
        a.[Depth] AS [Depth],
        a.[Path] AS [Path],
        CAST(CASE WHEN ch.[ChildCount] > 0 THEN 0 ELSE 1 END AS BIT) AS [IsLeaf],
        ch.[ChildCount] AS [ChildCount]
    FROM
        CTE_Ancestors a
    OUTER APPLY (
        SELECT COUNT(1) AS [ChildCount]
        FROM [${flyway:defaultSchema}].[JournalEntry]
        WHERE [ReversesJournalEntryID] = @RecordID
    ) ch
    WHERE
        a.[ReversesJournalEntryID] IS NULL OR @ParentID IS NULL
    ORDER BY
        a.[Depth] DESC
);
GO

/* Descendants Traversal Function SQL for MJ_BizApps_Accounting: Journal Entries.ReversesJournalEntryID */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: fnJournalEntryReversesJournalEntryID_GetDescendants
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
------------------------------------------------------------
----- DESCENDANTS FUNCTION FOR: [JournalEntry].[ReversesJournalEntryID]
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[fnJournalEntryReversesJournalEntryID_GetDescendants]', 'IF') IS NOT NULL
    DROP FUNCTION [${flyway:defaultSchema}].[fnJournalEntryReversesJournalEntryID_GetDescendants];
GO

CREATE FUNCTION [${flyway:defaultSchema}].[fnJournalEntryReversesJournalEntryID_GetDescendants]
(
    @RootID uniqueidentifier,
    @MaxDepth INT = NULL
)
RETURNS TABLE
AS
RETURN
(
    WITH CTE_Descendants AS (
        SELECT
            [ID],
            [ReversesJournalEntryID],
            0 AS [RelativeDepth],
            CAST('/' + CAST([ID] AS NVARCHAR(36)) + '/' AS NVARCHAR(MAX)) AS [Path]
        FROM
            [${flyway:defaultSchema}].[JournalEntry]
        WHERE
            [ID] = @RootID

        UNION ALL

        SELECT
            c.[ID],
            c.[ReversesJournalEntryID],
            p.[RelativeDepth] + 1 AS [RelativeDepth],
            CAST(p.[Path] + CAST(c.[ID] AS NVARCHAR(36)) + '/' AS NVARCHAR(MAX)) AS [Path]
        FROM
            [${flyway:defaultSchema}].[JournalEntry] c
        INNER JOIN
            CTE_Descendants p ON c.[ReversesJournalEntryID] = p.[ID]
        WHERE
            (@MaxDepth IS NULL OR p.[RelativeDepth] < @MaxDepth)
            AND p.[RelativeDepth] < 100
    )
    SELECT
        d.[ID] AS [ID],
        d.[RelativeDepth] AS [Depth],
        d.[Path],
        CAST(CASE WHEN EXISTS (SELECT 1 FROM [${flyway:defaultSchema}].[JournalEntry] WHERE [ReversesJournalEntryID] = d.[ID]) THEN 0 ELSE 1 END AS BIT) AS [IsLeaf],
        (SELECT COUNT(1) FROM [${flyway:defaultSchema}].[JournalEntry] WHERE [ReversesJournalEntryID] = d.[ID]) AS [ChildCount]
    FROM
        CTE_Descendants d
);
GO

/* Ancestors Traversal Function SQL for MJ_BizApps_Accounting: Journal Entries.ReversesJournalEntryID */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: fnJournalEntryReversesJournalEntryID_GetAncestors
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
------------------------------------------------------------
----- ANCESTORS FUNCTION FOR: [JournalEntry].[ReversesJournalEntryID]
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[fnJournalEntryReversesJournalEntryID_GetAncestors]', 'IF') IS NOT NULL
    DROP FUNCTION [${flyway:defaultSchema}].[fnJournalEntryReversesJournalEntryID_GetAncestors];
GO

CREATE FUNCTION [${flyway:defaultSchema}].[fnJournalEntryReversesJournalEntryID_GetAncestors]
(
    @RecordID uniqueidentifier
)
RETURNS TABLE
AS
RETURN
(
    WITH CTE_Ancestors AS (
        SELECT
            [ID],
            [ReversesJournalEntryID],
            0 AS [LevelUp],
            CAST('/' + CAST([ID] AS NVARCHAR(36)) + '/' AS NVARCHAR(MAX)) AS [Path]
        FROM
            [${flyway:defaultSchema}].[JournalEntry]
        WHERE
            [ID] = @RecordID

        UNION ALL

        SELECT
            p.[ID],
            p.[ReversesJournalEntryID],
            c.[LevelUp] + 1 AS [LevelUp],
            CAST('/' + CAST(p.[ID] AS NVARCHAR(36)) + c.[Path] AS NVARCHAR(MAX)) AS [Path]
        FROM
            [${flyway:defaultSchema}].[JournalEntry] p
        INNER JOIN
            CTE_Ancestors c ON p.[ID] = c.[ReversesJournalEntryID]
        WHERE
            c.[LevelUp] < 100
    )
    SELECT
        a.[ID] AS [ID],
        a.[LevelUp],
        a.[Path]
    FROM
        CTE_Ancestors a
);
GO

/* Root ID Function SQL for MJ_BizApps_Accounting: Journal Entries.ReversesJournalEntryID */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: fnJournalEntryReversesJournalEntryID_GetRootID
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
------------------------------------------------------------
----- ROOT ID FUNCTION FOR: [JournalEntry].[ReversesJournalEntryID]
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[fnJournalEntryReversesJournalEntryID_GetRootID]', 'IF') IS NOT NULL
    DROP FUNCTION [${flyway:defaultSchema}].[fnJournalEntryReversesJournalEntryID_GetRootID];
GO

CREATE FUNCTION [${flyway:defaultSchema}].[fnJournalEntryReversesJournalEntryID_GetRootID]
(
    @RecordID uniqueidentifier,
    @ParentID uniqueidentifier
)
RETURNS TABLE
AS
RETURN
(
    WITH CTE_RootParent AS (
        SELECT
            [ID],
            [ReversesJournalEntryID],
            [ID] AS [RootParentID],
            0 AS [Depth]
        FROM
            [${flyway:defaultSchema}].[JournalEntry]
        WHERE
            [ID] = COALESCE(@ParentID, @RecordID)

        UNION ALL

        SELECT
            c.[ID],
            c.[ReversesJournalEntryID],
            c.[ID] AS [RootParentID],
            p.[Depth] + 1 AS [Depth]
        FROM
            [${flyway:defaultSchema}].[JournalEntry] c
        INNER JOIN
            CTE_RootParent p ON c.[ID] = p.[ReversesJournalEntryID]
        WHERE
            p.[Depth] < 100
    )
    SELECT TOP 1
        [RootParentID] AS RootID
    FROM
        CTE_RootParent
    WHERE
        [ReversesJournalEntryID] IS NULL
    ORDER BY
        [RootParentID]
);
GO

/* Hierarchy Metadata Function SQL for MJ_BizApps_Accounting: Journal Entries.ReversedByJournalEntryID */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: fnJournalEntryReversedByJournalEntryID_GetHierarchyMeta
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
------------------------------------------------------------
----- HIERARCHY METADATA FUNCTION FOR: [JournalEntry].[ReversedByJournalEntryID]
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[fnJournalEntryReversedByJournalEntryID_GetHierarchyMeta]', 'IF') IS NOT NULL
    DROP FUNCTION [${flyway:defaultSchema}].[fnJournalEntryReversedByJournalEntryID_GetHierarchyMeta];
GO

CREATE FUNCTION [${flyway:defaultSchema}].[fnJournalEntryReversedByJournalEntryID_GetHierarchyMeta]
(
    @RecordID uniqueidentifier,
    @ParentID uniqueidentifier
)
RETURNS TABLE
AS
RETURN
(
    WITH CTE_Ancestors AS (
        SELECT
            [ID],
            [ReversedByJournalEntryID],
            0 AS [Depth],
            CAST('/' + CAST([ID] AS NVARCHAR(36)) + '/' AS NVARCHAR(MAX)) AS [Path]
        FROM
            [${flyway:defaultSchema}].[JournalEntry]
        WHERE
            [ID] = @RecordID

        UNION ALL

        SELECT
            p.[ID],
            p.[ReversedByJournalEntryID],
            c.[Depth] + 1 AS [Depth],
            CAST('/' + CAST(p.[ID] AS NVARCHAR(36)) + c.[Path] AS NVARCHAR(MAX)) AS [Path]
        FROM
            [${flyway:defaultSchema}].[JournalEntry] p
        INNER JOIN
            CTE_Ancestors c ON p.[ID] = c.[ReversedByJournalEntryID]
        WHERE
            c.[Depth] < 100
    )
    SELECT TOP 1
        a.[ID] AS [RootID],
        a.[Depth] AS [Depth],
        a.[Path] AS [Path],
        CAST(CASE WHEN ch.[ChildCount] > 0 THEN 0 ELSE 1 END AS BIT) AS [IsLeaf],
        ch.[ChildCount] AS [ChildCount]
    FROM
        CTE_Ancestors a
    OUTER APPLY (
        SELECT COUNT(1) AS [ChildCount]
        FROM [${flyway:defaultSchema}].[JournalEntry]
        WHERE [ReversedByJournalEntryID] = @RecordID
    ) ch
    WHERE
        a.[ReversedByJournalEntryID] IS NULL OR @ParentID IS NULL
    ORDER BY
        a.[Depth] DESC
);
GO

/* Descendants Traversal Function SQL for MJ_BizApps_Accounting: Journal Entries.ReversedByJournalEntryID */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: fnJournalEntryReversedByJournalEntryID_GetDescendants
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
------------------------------------------------------------
----- DESCENDANTS FUNCTION FOR: [JournalEntry].[ReversedByJournalEntryID]
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[fnJournalEntryReversedByJournalEntryID_GetDescendants]', 'IF') IS NOT NULL
    DROP FUNCTION [${flyway:defaultSchema}].[fnJournalEntryReversedByJournalEntryID_GetDescendants];
GO

CREATE FUNCTION [${flyway:defaultSchema}].[fnJournalEntryReversedByJournalEntryID_GetDescendants]
(
    @RootID uniqueidentifier,
    @MaxDepth INT = NULL
)
RETURNS TABLE
AS
RETURN
(
    WITH CTE_Descendants AS (
        SELECT
            [ID],
            [ReversedByJournalEntryID],
            0 AS [RelativeDepth],
            CAST('/' + CAST([ID] AS NVARCHAR(36)) + '/' AS NVARCHAR(MAX)) AS [Path]
        FROM
            [${flyway:defaultSchema}].[JournalEntry]
        WHERE
            [ID] = @RootID

        UNION ALL

        SELECT
            c.[ID],
            c.[ReversedByJournalEntryID],
            p.[RelativeDepth] + 1 AS [RelativeDepth],
            CAST(p.[Path] + CAST(c.[ID] AS NVARCHAR(36)) + '/' AS NVARCHAR(MAX)) AS [Path]
        FROM
            [${flyway:defaultSchema}].[JournalEntry] c
        INNER JOIN
            CTE_Descendants p ON c.[ReversedByJournalEntryID] = p.[ID]
        WHERE
            (@MaxDepth IS NULL OR p.[RelativeDepth] < @MaxDepth)
            AND p.[RelativeDepth] < 100
    )
    SELECT
        d.[ID] AS [ID],
        d.[RelativeDepth] AS [Depth],
        d.[Path],
        CAST(CASE WHEN EXISTS (SELECT 1 FROM [${flyway:defaultSchema}].[JournalEntry] WHERE [ReversedByJournalEntryID] = d.[ID]) THEN 0 ELSE 1 END AS BIT) AS [IsLeaf],
        (SELECT COUNT(1) FROM [${flyway:defaultSchema}].[JournalEntry] WHERE [ReversedByJournalEntryID] = d.[ID]) AS [ChildCount]
    FROM
        CTE_Descendants d
);
GO

/* Ancestors Traversal Function SQL for MJ_BizApps_Accounting: Journal Entries.ReversedByJournalEntryID */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: fnJournalEntryReversedByJournalEntryID_GetAncestors
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
------------------------------------------------------------
----- ANCESTORS FUNCTION FOR: [JournalEntry].[ReversedByJournalEntryID]
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[fnJournalEntryReversedByJournalEntryID_GetAncestors]', 'IF') IS NOT NULL
    DROP FUNCTION [${flyway:defaultSchema}].[fnJournalEntryReversedByJournalEntryID_GetAncestors];
GO

CREATE FUNCTION [${flyway:defaultSchema}].[fnJournalEntryReversedByJournalEntryID_GetAncestors]
(
    @RecordID uniqueidentifier
)
RETURNS TABLE
AS
RETURN
(
    WITH CTE_Ancestors AS (
        SELECT
            [ID],
            [ReversedByJournalEntryID],
            0 AS [LevelUp],
            CAST('/' + CAST([ID] AS NVARCHAR(36)) + '/' AS NVARCHAR(MAX)) AS [Path]
        FROM
            [${flyway:defaultSchema}].[JournalEntry]
        WHERE
            [ID] = @RecordID

        UNION ALL

        SELECT
            p.[ID],
            p.[ReversedByJournalEntryID],
            c.[LevelUp] + 1 AS [LevelUp],
            CAST('/' + CAST(p.[ID] AS NVARCHAR(36)) + c.[Path] AS NVARCHAR(MAX)) AS [Path]
        FROM
            [${flyway:defaultSchema}].[JournalEntry] p
        INNER JOIN
            CTE_Ancestors c ON p.[ID] = c.[ReversedByJournalEntryID]
        WHERE
            c.[LevelUp] < 100
    )
    SELECT
        a.[ID] AS [ID],
        a.[LevelUp],
        a.[Path]
    FROM
        CTE_Ancestors a
);
GO

/* Root ID Function SQL for MJ_BizApps_Accounting: Journal Entries.ReversedByJournalEntryID */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: fnJournalEntryReversedByJournalEntryID_GetRootID
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------
------------------------------------------------------------
----- ROOT ID FUNCTION FOR: [JournalEntry].[ReversedByJournalEntryID]
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[fnJournalEntryReversedByJournalEntryID_GetRootID]', 'IF') IS NOT NULL
    DROP FUNCTION [${flyway:defaultSchema}].[fnJournalEntryReversedByJournalEntryID_GetRootID];
GO

CREATE FUNCTION [${flyway:defaultSchema}].[fnJournalEntryReversedByJournalEntryID_GetRootID]
(
    @RecordID uniqueidentifier,
    @ParentID uniqueidentifier
)
RETURNS TABLE
AS
RETURN
(
    WITH CTE_RootParent AS (
        SELECT
            [ID],
            [ReversedByJournalEntryID],
            [ID] AS [RootParentID],
            0 AS [Depth]
        FROM
            [${flyway:defaultSchema}].[JournalEntry]
        WHERE
            [ID] = COALESCE(@ParentID, @RecordID)

        UNION ALL

        SELECT
            c.[ID],
            c.[ReversedByJournalEntryID],
            c.[ID] AS [RootParentID],
            p.[Depth] + 1 AS [Depth]
        FROM
            [${flyway:defaultSchema}].[JournalEntry] c
        INNER JOIN
            CTE_RootParent p ON c.[ID] = p.[ReversedByJournalEntryID]
        WHERE
            p.[Depth] < 100
    )
    SELECT TOP 1
        [RootParentID] AS RootID
    FROM
        CTE_RootParent
    WHERE
        [ReversedByJournalEntryID] IS NULL
    ORDER BY
        [RootParentID]
);
GO

/* Base View SQL for MJ_BizApps_Accounting: Journal Entries */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: vwJournalEntriesGenerated
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- BASE VIEW FOR ENTITY:      MJ_BizApps_Accounting: Journal Entries
-----               SCHEMA:      ${flyway:defaultSchema}
-----               BASE TABLE:  JournalEntry
-----               PRIMARY KEY: ID
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[vwJournalEntriesGenerated]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwJournalEntriesGenerated];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwJournalEntriesGenerated]
AS
SELECT
    j.*,
    MJCompany_CompanyID.[Name] AS [Company],
    mjBizAppsAccountingJournalEntryType_EntryTypeID.[Name] AS [EntryType],
    MJEntity_LinkedEntityID.[Name] AS [LinkedEntity],
    mjBizAppsAccountingJournalEntry_ReversesJournalEntryID.[EntryNumber] AS [ReversesJournalEntry],
    mjBizAppsAccountingJournalEntry_ReversedByJournalEntryID.[EntryNumber] AS [ReversedByJournalEntry],
    mjBizAppsAccountingJournalEntryBatch_JournalEntryBatchID.[JournalEntryBatchNumber] AS [JournalEntryBatch],
    MJFile_FileID.[Name] AS [File],
    MJUser_ApprovalRequestedByUserID.[Name] AS [ApprovalRequestedByUser],
    mjBizAppsTasksTask_ApprovalTaskID.[Name] AS [ApprovalTask],
    MJUser_ApprovedByUserID.[Name] AS [ApprovedByUser],
    MJUser_VoidedByUserID.[Name] AS [VoidedByUser],
    hier_ReversesJournalEntryID.RootID AS [RootReversesJournalEntryID],
    hier_ReversesJournalEntryID.Depth AS [ReversesJournalEntryIDDepth],
    hier_ReversesJournalEntryID.Path AS [ReversesJournalEntryIDPath],
    hier_ReversesJournalEntryID.IsLeaf AS [ReversesJournalEntryIDIsLeaf],
    hier_ReversesJournalEntryID.ChildCount AS [ReversesJournalEntryIDChildCount],
    hier_ReversedByJournalEntryID.RootID AS [RootReversedByJournalEntryID],
    hier_ReversedByJournalEntryID.Depth AS [ReversedByJournalEntryIDDepth],
    hier_ReversedByJournalEntryID.Path AS [ReversedByJournalEntryIDPath],
    hier_ReversedByJournalEntryID.IsLeaf AS [ReversedByJournalEntryIDIsLeaf],
    hier_ReversedByJournalEntryID.ChildCount AS [ReversedByJournalEntryIDChildCount]
FROM
    [${flyway:defaultSchema}].[JournalEntry] AS j
LEFT OUTER JOIN
    [${mjSchema}].[Company] AS MJCompany_CompanyID
  ON
    [j].[CompanyID] = MJCompany_CompanyID.[ID]
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[JournalEntryType] AS mjBizAppsAccountingJournalEntryType_EntryTypeID
  ON
    [j].[EntryTypeID] = mjBizAppsAccountingJournalEntryType_EntryTypeID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[Entity] AS MJEntity_LinkedEntityID
  ON
    [j].[LinkedEntityID] = MJEntity_LinkedEntityID.[ID]
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[JournalEntry] AS mjBizAppsAccountingJournalEntry_ReversesJournalEntryID
  ON
    [j].[ReversesJournalEntryID] = mjBizAppsAccountingJournalEntry_ReversesJournalEntryID.[ID]
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[JournalEntry] AS mjBizAppsAccountingJournalEntry_ReversedByJournalEntryID
  ON
    [j].[ReversedByJournalEntryID] = mjBizAppsAccountingJournalEntry_ReversedByJournalEntryID.[ID]
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[JournalEntryBatch] AS mjBizAppsAccountingJournalEntryBatch_JournalEntryBatchID
  ON
    [j].[JournalEntryBatchID] = mjBizAppsAccountingJournalEntryBatch_JournalEntryBatchID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[File] AS MJFile_FileID
  ON
    [j].[FileID] = MJFile_FileID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_ApprovalRequestedByUserID
  ON
    [j].[ApprovalRequestedByUserID] = MJUser_ApprovalRequestedByUserID.[ID]
LEFT OUTER JOIN
    [__mj_BizAppsTasks].[Task] AS mjBizAppsTasksTask_ApprovalTaskID
  ON
    [j].[ApprovalTaskID] = mjBizAppsTasksTask_ApprovalTaskID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_ApprovedByUserID
  ON
    [j].[ApprovedByUserID] = MJUser_ApprovedByUserID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_VoidedByUserID
  ON
    [j].[VoidedByUserID] = MJUser_VoidedByUserID.[ID]
OUTER APPLY
    [${flyway:defaultSchema}].[fnJournalEntryReversesJournalEntryID_GetHierarchyMeta]([j].[ID], [j].[ReversesJournalEntryID]) AS hier_ReversesJournalEntryID
OUTER APPLY
    [${flyway:defaultSchema}].[fnJournalEntryReversedByJournalEntryID_GetHierarchyMeta]([j].[ID], [j].[ReversedByJournalEntryID]) AS hier_ReversedByJournalEntryID
GO
IF OBJECT_ID('[${flyway:defaultSchema}].[vwJournalEntries]', 'V') IS NOT NULL
BEGIN
    EXEC sp_executesql N'REVOKE SELECT ON [${flyway:defaultSchema}].[vwJournalEntries] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwJournalEntries] FROM [cdp_Integration]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwJournalEntries] FROM [cdp_UI]
GRANT SELECT ON [${flyway:defaultSchema}].[vwJournalEntries] TO [cdp_UI], [cdp_Developer], [cdp_Integration]';
END;

/* Refresh layered base view for MJ_BizApps_Accounting: Journal Entries after its inner view changed */
EXEC sp_refreshview '${flyway:defaultSchema}.vwJournalEntriesGenerated';
IF OBJECT_ID('[${flyway:defaultSchema}].[vwJournalEntries]', 'V') IS NOT NULL
BEGIN
    EXEC sp_executesql N'EXEC sp_refreshview ''${flyway:defaultSchema}.vwJournalEntries'';';
END

GO

/* Base View Permissions SQL for MJ_BizApps_Accounting: Journal Entries */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: Permissions for vwJournalEntries
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

IF OBJECT_ID('[${flyway:defaultSchema}].[vwJournalEntries]', 'V') IS NOT NULL
BEGIN
    EXEC sp_executesql N'REVOKE SELECT ON [${flyway:defaultSchema}].[vwJournalEntries] FROM [cdp_Developer]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwJournalEntries] FROM [cdp_Integration]
REVOKE SELECT ON [${flyway:defaultSchema}].[vwJournalEntries] FROM [cdp_UI]
GRANT SELECT ON [${flyway:defaultSchema}].[vwJournalEntries] TO [cdp_UI], [cdp_Developer], [cdp_Integration]';
END;

/* spCreate SQL for MJ_BizApps_Accounting: Journal Entries */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: spCreateJournalEntry
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- CREATE PROCEDURE FOR JournalEntry
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateJournalEntry]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateJournalEntry];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateJournalEntry]
    @ID uniqueidentifier = NULL,
    @EntryNumber nvarchar(40),
    @CompanyID uniqueidentifier,
    @EffectiveDate date,
    @EntryTypeID uniqueidentifier,
    @Status nvarchar(20) = NULL,
    @Description_Clear bit = 0,
    @Description nvarchar(MAX) = NULL,
    @LinkedEntityID_Clear bit = 0,
    @LinkedEntityID uniqueidentifier = NULL,
    @LinkedRecordID_Clear bit = 0,
    @LinkedRecordID nvarchar(400) = NULL,
    @ReversesJournalEntryID_Clear bit = 0,
    @ReversesJournalEntryID uniqueidentifier = NULL,
    @ReversedByJournalEntryID_Clear bit = 0,
    @ReversedByJournalEntryID uniqueidentifier = NULL,
    @JournalEntryBatchID_Clear bit = 0,
    @JournalEntryBatchID uniqueidentifier = NULL,
    @GLPostedAt_Clear bit = 0,
    @GLPostedAt datetimeoffset = NULL,
    @GLReferenceID_Clear bit = 0,
    @GLReferenceID nvarchar(100) = NULL,
    @FileID_Clear bit = 0,
    @FileID uniqueidentifier = NULL,
    @PredictedAnomalyProbability_Clear bit = 0,
    @PredictedAnomalyProbability decimal(5, 4) = NULL,
    @PredictedAnomalyRiskBand_Clear bit = 0,
    @PredictedAnomalyRiskBand nvarchar(20) = NULL,
    @PredictedAnomalyScoredAt_Clear bit = 0,
    @PredictedAnomalyScoredAt datetimeoffset = NULL,
    @ApprovalLevel_Clear bit = 0,
    @ApprovalLevel nvarchar(20) = NULL,
    @ApprovalRequestedByUserID_Clear bit = 0,
    @ApprovalRequestedByUserID uniqueidentifier = NULL,
    @ApprovalTaskID_Clear bit = 0,
    @ApprovalTaskID uniqueidentifier = NULL,
    @ApprovedAt_Clear bit = 0,
    @ApprovedAt datetimeoffset = NULL,
    @ApprovedByUserID_Clear bit = 0,
    @ApprovedByUserID uniqueidentifier = NULL,
    @VoidReason_Clear bit = 0,
    @VoidReason nvarchar(1000) = NULL,
    @VoidedAt_Clear bit = 0,
    @VoidedAt datetimeoffset = NULL,
    @VoidedByUserID_Clear bit = 0,
    @VoidedByUserID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER)

    IF @ID IS NOT NULL
    BEGIN
        -- User provided a value, use it
        INSERT INTO [${flyway:defaultSchema}].[JournalEntry]
            (
                [ID],
                [EntryNumber],
                [CompanyID],
                [EffectiveDate],
                [EntryTypeID],
                [Status],
                [Description],
                [LinkedEntityID],
                [LinkedRecordID],
                [ReversesJournalEntryID],
                [ReversedByJournalEntryID],
                [JournalEntryBatchID],
                [GLPostedAt],
                [GLReferenceID],
                [FileID],
                [PredictedAnomalyProbability],
                [PredictedAnomalyRiskBand],
                [PredictedAnomalyScoredAt],
                [ApprovalLevel],
                [ApprovalRequestedByUserID],
                [ApprovalTaskID],
                [ApprovedAt],
                [ApprovedByUserID],
                [VoidReason],
                [VoidedAt],
                [VoidedByUserID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @ID,
                @EntryNumber,
                @CompanyID,
                @EffectiveDate,
                @EntryTypeID,
                ISNULL(@Status, 'Pending'),
                CASE WHEN @Description_Clear = 1 THEN NULL ELSE ISNULL(@Description, NULL) END,
                CASE WHEN @LinkedEntityID_Clear = 1 THEN NULL ELSE ISNULL(@LinkedEntityID, NULL) END,
                CASE WHEN @LinkedRecordID_Clear = 1 THEN NULL ELSE ISNULL(@LinkedRecordID, NULL) END,
                CASE WHEN @ReversesJournalEntryID_Clear = 1 THEN NULL ELSE ISNULL(@ReversesJournalEntryID, NULL) END,
                CASE WHEN @ReversedByJournalEntryID_Clear = 1 THEN NULL ELSE ISNULL(@ReversedByJournalEntryID, NULL) END,
                CASE WHEN @JournalEntryBatchID_Clear = 1 THEN NULL ELSE ISNULL(@JournalEntryBatchID, NULL) END,
                CASE WHEN @GLPostedAt_Clear = 1 THEN NULL ELSE ISNULL(@GLPostedAt, NULL) END,
                CASE WHEN @GLReferenceID_Clear = 1 THEN NULL ELSE ISNULL(@GLReferenceID, NULL) END,
                CASE WHEN @FileID_Clear = 1 THEN NULL ELSE ISNULL(@FileID, NULL) END,
                CASE WHEN @PredictedAnomalyProbability_Clear = 1 THEN NULL ELSE ISNULL(@PredictedAnomalyProbability, NULL) END,
                CASE WHEN @PredictedAnomalyRiskBand_Clear = 1 THEN NULL ELSE ISNULL(@PredictedAnomalyRiskBand, NULL) END,
                CASE WHEN @PredictedAnomalyScoredAt_Clear = 1 THEN NULL ELSE ISNULL(@PredictedAnomalyScoredAt, NULL) END,
                CASE WHEN @ApprovalLevel_Clear = 1 THEN NULL ELSE ISNULL(@ApprovalLevel, NULL) END,
                CASE WHEN @ApprovalRequestedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ApprovalRequestedByUserID, NULL) END,
                CASE WHEN @ApprovalTaskID_Clear = 1 THEN NULL ELSE ISNULL(@ApprovalTaskID, NULL) END,
                CASE WHEN @ApprovedAt_Clear = 1 THEN NULL ELSE ISNULL(@ApprovedAt, NULL) END,
                CASE WHEN @ApprovedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ApprovedByUserID, NULL) END,
                CASE WHEN @VoidReason_Clear = 1 THEN NULL ELSE ISNULL(@VoidReason, NULL) END,
                CASE WHEN @VoidedAt_Clear = 1 THEN NULL ELSE ISNULL(@VoidedAt, NULL) END,
                CASE WHEN @VoidedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@VoidedByUserID, NULL) END
            )
    END
    ELSE
    BEGIN
        -- No value provided, let database use its default (e.g., NEWSEQUENTIALID())
        INSERT INTO [${flyway:defaultSchema}].[JournalEntry]
            (
                [EntryNumber],
                [CompanyID],
                [EffectiveDate],
                [EntryTypeID],
                [Status],
                [Description],
                [LinkedEntityID],
                [LinkedRecordID],
                [ReversesJournalEntryID],
                [ReversedByJournalEntryID],
                [JournalEntryBatchID],
                [GLPostedAt],
                [GLReferenceID],
                [FileID],
                [PredictedAnomalyProbability],
                [PredictedAnomalyRiskBand],
                [PredictedAnomalyScoredAt],
                [ApprovalLevel],
                [ApprovalRequestedByUserID],
                [ApprovalTaskID],
                [ApprovedAt],
                [ApprovedByUserID],
                [VoidReason],
                [VoidedAt],
                [VoidedByUserID]
            )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
            (
                @EntryNumber,
                @CompanyID,
                @EffectiveDate,
                @EntryTypeID,
                ISNULL(@Status, 'Pending'),
                CASE WHEN @Description_Clear = 1 THEN NULL ELSE ISNULL(@Description, NULL) END,
                CASE WHEN @LinkedEntityID_Clear = 1 THEN NULL ELSE ISNULL(@LinkedEntityID, NULL) END,
                CASE WHEN @LinkedRecordID_Clear = 1 THEN NULL ELSE ISNULL(@LinkedRecordID, NULL) END,
                CASE WHEN @ReversesJournalEntryID_Clear = 1 THEN NULL ELSE ISNULL(@ReversesJournalEntryID, NULL) END,
                CASE WHEN @ReversedByJournalEntryID_Clear = 1 THEN NULL ELSE ISNULL(@ReversedByJournalEntryID, NULL) END,
                CASE WHEN @JournalEntryBatchID_Clear = 1 THEN NULL ELSE ISNULL(@JournalEntryBatchID, NULL) END,
                CASE WHEN @GLPostedAt_Clear = 1 THEN NULL ELSE ISNULL(@GLPostedAt, NULL) END,
                CASE WHEN @GLReferenceID_Clear = 1 THEN NULL ELSE ISNULL(@GLReferenceID, NULL) END,
                CASE WHEN @FileID_Clear = 1 THEN NULL ELSE ISNULL(@FileID, NULL) END,
                CASE WHEN @PredictedAnomalyProbability_Clear = 1 THEN NULL ELSE ISNULL(@PredictedAnomalyProbability, NULL) END,
                CASE WHEN @PredictedAnomalyRiskBand_Clear = 1 THEN NULL ELSE ISNULL(@PredictedAnomalyRiskBand, NULL) END,
                CASE WHEN @PredictedAnomalyScoredAt_Clear = 1 THEN NULL ELSE ISNULL(@PredictedAnomalyScoredAt, NULL) END,
                CASE WHEN @ApprovalLevel_Clear = 1 THEN NULL ELSE ISNULL(@ApprovalLevel, NULL) END,
                CASE WHEN @ApprovalRequestedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ApprovalRequestedByUserID, NULL) END,
                CASE WHEN @ApprovalTaskID_Clear = 1 THEN NULL ELSE ISNULL(@ApprovalTaskID, NULL) END,
                CASE WHEN @ApprovedAt_Clear = 1 THEN NULL ELSE ISNULL(@ApprovedAt, NULL) END,
                CASE WHEN @ApprovedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ApprovedByUserID, NULL) END,
                CASE WHEN @VoidReason_Clear = 1 THEN NULL ELSE ISNULL(@VoidReason, NULL) END,
                CASE WHEN @VoidedAt_Clear = 1 THEN NULL ELSE ISNULL(@VoidedAt, NULL) END,
                CASE WHEN @VoidedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@VoidedByUserID, NULL) END
            )
    END
    -- return the new record from the base view, which might have some calculated fields
    SELECT * FROM [${flyway:defaultSchema}].[vwJournalEntries] WHERE [ID] = (SELECT [ID] FROM @InsertedRow)
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateJournalEntry] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateJournalEntry] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateJournalEntry] TO [cdp_Developer], [cdp_Integration];

/* spCreate Permissions for MJ_BizApps_Accounting: Journal Entries */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateJournalEntry] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spCreateJournalEntry] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateJournalEntry] TO [cdp_Developer], [cdp_Integration];

/* spUpdate SQL for MJ_BizApps_Accounting: Journal Entries */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: spUpdateJournalEntry
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- UPDATE PROCEDURE FOR JournalEntry
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateJournalEntry]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateJournalEntry];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateJournalEntry]
    @ID uniqueidentifier,
    @EntryNumber nvarchar(40) = NULL,
    @CompanyID uniqueidentifier = NULL,
    @EffectiveDate date = NULL,
    @EntryTypeID uniqueidentifier = NULL,
    @Status nvarchar(20) = NULL,
    @Description_Clear bit = 0,
    @Description nvarchar(MAX) = NULL,
    @LinkedEntityID_Clear bit = 0,
    @LinkedEntityID uniqueidentifier = NULL,
    @LinkedRecordID_Clear bit = 0,
    @LinkedRecordID nvarchar(400) = NULL,
    @ReversesJournalEntryID_Clear bit = 0,
    @ReversesJournalEntryID uniqueidentifier = NULL,
    @ReversedByJournalEntryID_Clear bit = 0,
    @ReversedByJournalEntryID uniqueidentifier = NULL,
    @JournalEntryBatchID_Clear bit = 0,
    @JournalEntryBatchID uniqueidentifier = NULL,
    @GLPostedAt_Clear bit = 0,
    @GLPostedAt datetimeoffset = NULL,
    @GLReferenceID_Clear bit = 0,
    @GLReferenceID nvarchar(100) = NULL,
    @FileID_Clear bit = 0,
    @FileID uniqueidentifier = NULL,
    @PredictedAnomalyProbability_Clear bit = 0,
    @PredictedAnomalyProbability decimal(5, 4) = NULL,
    @PredictedAnomalyRiskBand_Clear bit = 0,
    @PredictedAnomalyRiskBand nvarchar(20) = NULL,
    @PredictedAnomalyScoredAt_Clear bit = 0,
    @PredictedAnomalyScoredAt datetimeoffset = NULL,
    @ApprovalLevel_Clear bit = 0,
    @ApprovalLevel nvarchar(20) = NULL,
    @ApprovalRequestedByUserID_Clear bit = 0,
    @ApprovalRequestedByUserID uniqueidentifier = NULL,
    @ApprovalTaskID_Clear bit = 0,
    @ApprovalTaskID uniqueidentifier = NULL,
    @ApprovedAt_Clear bit = 0,
    @ApprovedAt datetimeoffset = NULL,
    @ApprovedByUserID_Clear bit = 0,
    @ApprovedByUserID uniqueidentifier = NULL,
    @VoidReason_Clear bit = 0,
    @VoidReason nvarchar(1000) = NULL,
    @VoidedAt_Clear bit = 0,
    @VoidedAt datetimeoffset = NULL,
    @VoidedByUserID_Clear bit = 0,
    @VoidedByUserID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[JournalEntry]
    SET
        [EntryNumber] = ISNULL(@EntryNumber, [EntryNumber]),
        [CompanyID] = ISNULL(@CompanyID, [CompanyID]),
        [EffectiveDate] = ISNULL(@EffectiveDate, [EffectiveDate]),
        [EntryTypeID] = ISNULL(@EntryTypeID, [EntryTypeID]),
        [Status] = ISNULL(@Status, [Status]),
        [Description] = CASE WHEN @Description_Clear = 1 THEN NULL ELSE ISNULL(@Description, [Description]) END,
        [LinkedEntityID] = CASE WHEN @LinkedEntityID_Clear = 1 THEN NULL ELSE ISNULL(@LinkedEntityID, [LinkedEntityID]) END,
        [LinkedRecordID] = CASE WHEN @LinkedRecordID_Clear = 1 THEN NULL ELSE ISNULL(@LinkedRecordID, [LinkedRecordID]) END,
        [ReversesJournalEntryID] = CASE WHEN @ReversesJournalEntryID_Clear = 1 THEN NULL ELSE ISNULL(@ReversesJournalEntryID, [ReversesJournalEntryID]) END,
        [ReversedByJournalEntryID] = CASE WHEN @ReversedByJournalEntryID_Clear = 1 THEN NULL ELSE ISNULL(@ReversedByJournalEntryID, [ReversedByJournalEntryID]) END,
        [JournalEntryBatchID] = CASE WHEN @JournalEntryBatchID_Clear = 1 THEN NULL ELSE ISNULL(@JournalEntryBatchID, [JournalEntryBatchID]) END,
        [GLPostedAt] = CASE WHEN @GLPostedAt_Clear = 1 THEN NULL ELSE ISNULL(@GLPostedAt, [GLPostedAt]) END,
        [GLReferenceID] = CASE WHEN @GLReferenceID_Clear = 1 THEN NULL ELSE ISNULL(@GLReferenceID, [GLReferenceID]) END,
        [FileID] = CASE WHEN @FileID_Clear = 1 THEN NULL ELSE ISNULL(@FileID, [FileID]) END,
        [PredictedAnomalyProbability] = CASE WHEN @PredictedAnomalyProbability_Clear = 1 THEN NULL ELSE ISNULL(@PredictedAnomalyProbability, [PredictedAnomalyProbability]) END,
        [PredictedAnomalyRiskBand] = CASE WHEN @PredictedAnomalyRiskBand_Clear = 1 THEN NULL ELSE ISNULL(@PredictedAnomalyRiskBand, [PredictedAnomalyRiskBand]) END,
        [PredictedAnomalyScoredAt] = CASE WHEN @PredictedAnomalyScoredAt_Clear = 1 THEN NULL ELSE ISNULL(@PredictedAnomalyScoredAt, [PredictedAnomalyScoredAt]) END,
        [ApprovalLevel] = CASE WHEN @ApprovalLevel_Clear = 1 THEN NULL ELSE ISNULL(@ApprovalLevel, [ApprovalLevel]) END,
        [ApprovalRequestedByUserID] = CASE WHEN @ApprovalRequestedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ApprovalRequestedByUserID, [ApprovalRequestedByUserID]) END,
        [ApprovalTaskID] = CASE WHEN @ApprovalTaskID_Clear = 1 THEN NULL ELSE ISNULL(@ApprovalTaskID, [ApprovalTaskID]) END,
        [ApprovedAt] = CASE WHEN @ApprovedAt_Clear = 1 THEN NULL ELSE ISNULL(@ApprovedAt, [ApprovedAt]) END,
        [ApprovedByUserID] = CASE WHEN @ApprovedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ApprovedByUserID, [ApprovedByUserID]) END,
        [VoidReason] = CASE WHEN @VoidReason_Clear = 1 THEN NULL ELSE ISNULL(@VoidReason, [VoidReason]) END,
        [VoidedAt] = CASE WHEN @VoidedAt_Clear = 1 THEN NULL ELSE ISNULL(@VoidedAt, [VoidedAt]) END,
        [VoidedByUserID] = CASE WHEN @VoidedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@VoidedByUserID, [VoidedByUserID]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID

    -- Check if the update was successful
    IF @@ROWCOUNT = 0
        -- Nothing was updated, return no rows, but column structure from base view intact, semantically correct this way.
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwJournalEntries] WHERE 1=0
    ELSE
        -- Return the updated record so the caller can see the updated values and any calculated fields
        SELECT
                                        *
                                    FROM
                                        [${flyway:defaultSchema}].[vwJournalEntries]
                                    WHERE
                                        [ID] = @ID
                                    
END
GO

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateJournalEntry] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateJournalEntry] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateJournalEntry] TO [cdp_Developer], [cdp_Integration]
GO

------------------------------------------------------------
----- TRIGGER FOR __mj_UpdatedAt field for the JournalEntry table
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[trgUpdateJournalEntry]', 'TR') IS NOT NULL
    DROP TRIGGER [${flyway:defaultSchema}].[trgUpdateJournalEntry];
GO
CREATE TRIGGER [${flyway:defaultSchema}].trgUpdateJournalEntry
ON [${flyway:defaultSchema}].[JournalEntry]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF NOT UPDATE([__mj_UpdatedAt])
    BEGIN
        UPDATE
            [${flyway:defaultSchema}].[JournalEntry]
        SET
            __mj_UpdatedAt = GETUTCDATE()
        FROM
            [${flyway:defaultSchema}].[JournalEntry] AS _organicTable
        INNER JOIN
            INSERTED AS I ON
            _organicTable.[ID] = I.[ID];
    END
END;
GO

/* spUpdate Permissions for MJ_BizApps_Accounting: Journal Entries */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateJournalEntry] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spUpdateJournalEntry] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateJournalEntry] TO [cdp_Developer], [cdp_Integration];

/* spDelete SQL for MJ_BizApps_Accounting: Journal Entries */
-----------------------------------------------------------------
-- SQL Code Generation
-- Entity: MJ_BizApps_Accounting: Journal Entries
-- Item: spDeleteJournalEntry
--
-- This was generated by the MemberJunction CodeGen tool.
-- This file should NOT be edited by hand.
-----------------------------------------------------------------

------------------------------------------------------------
----- DELETE PROCEDURE FOR JournalEntry
------------------------------------------------------------
IF OBJECT_ID('[${flyway:defaultSchema}].[spDeleteJournalEntry]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spDeleteJournalEntry];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spDeleteJournalEntry]
    @ID uniqueidentifier
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM
        [${flyway:defaultSchema}].[JournalEntry]
    WHERE
        [ID] = @ID


    -- Check if the delete was successful
    IF @@ROWCOUNT = 0
        SELECT NULL AS [ID] -- Return NULL for all primary key fields to indicate no record was deleted
    ELSE
        SELECT @ID AS [ID] -- Return the primary key values to indicate we successfully deleted the record
END
GO
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteJournalEntry] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteJournalEntry] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteJournalEntry] TO [cdp_Developer], [cdp_Integration];

/* spDelete Permissions for MJ_BizApps_Accounting: Journal Entries */

REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteJournalEntry] FROM [cdp_Developer]
REVOKE EXECUTE ON [${flyway:defaultSchema}].[spDeleteJournalEntry] FROM [cdp_Integration]
GRANT EXECUTE ON [${flyway:defaultSchema}].[spDeleteJournalEntry] TO [cdp_Developer], [cdp_Integration];

/* SQL text to insert 11 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '8eaad3b1-a522-454d-bf46-8d82a606caea' OR (EntityID = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND Name = 'VoidedByUser')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '8eaad3b1-a522-454d-bf46-8d82a606caea',
            'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- Entity: MJ_BizApps_Accounting: Journal Entries
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
            'VoidedByUser',
            'Voided By User',
            NULL,
            'nvarchar',
            200,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'ae57f7be-7dd1-4a86-9706-692bfcd1c487' OR (EntityID = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND Name = 'RootReversesJournalEntryID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'ae57f7be-7dd1-4a86-9706-692bfcd1c487',
            'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- Entity: MJ_BizApps_Accounting: Journal Entries
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
            'RootReversesJournalEntryID',
            'Root Reverses Journal Entry ID',
            NULL,
            'uniqueidentifier',
            16,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '80daa42f-119d-41f8-a22f-4347d4406378' OR (EntityID = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND Name = 'ReversesJournalEntryIDDepth')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '80daa42f-119d-41f8-a22f-4347d4406378',
            'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- Entity: MJ_BizApps_Accounting: Journal Entries
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
            'ReversesJournalEntryIDDepth',
            'Reverses Journal Entry ID Depth',
            NULL,
            'int',
            4,
            10,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '3802eb83-9386-4fd0-a2d9-c272a72df9af' OR (EntityID = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND Name = 'ReversesJournalEntryIDPath')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '3802eb83-9386-4fd0-a2d9-c272a72df9af',
            'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- Entity: MJ_BizApps_Accounting: Journal Entries
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
            'ReversesJournalEntryIDPath',
            'Reverses Journal Entry ID Path',
            NULL,
            'nvarchar',
            -1,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'c4c735b5-ba8b-44aa-91e0-64d4ddd2d335' OR (EntityID = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND Name = 'ReversesJournalEntryIDIsLeaf')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'c4c735b5-ba8b-44aa-91e0-64d4ddd2d335',
            'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- Entity: MJ_BizApps_Accounting: Journal Entries
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
            'ReversesJournalEntryIDIsLeaf',
            'Reverses Journal Entry ID Is Leaf',
            NULL,
            'bit',
            1,
            1,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '4b71d115-8aea-4464-bca2-6339ad745480' OR (EntityID = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND Name = 'ReversesJournalEntryIDChildCount')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '4b71d115-8aea-4464-bca2-6339ad745480',
            'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- Entity: MJ_BizApps_Accounting: Journal Entries
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
            'ReversesJournalEntryIDChildCount',
            'Reverses Journal Entry ID Child Count',
            NULL,
            'int',
            4,
            10,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '01d56853-35ee-4ca9-aacf-86b489a89663' OR (EntityID = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND Name = 'RootReversedByJournalEntryID')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '01d56853-35ee-4ca9-aacf-86b489a89663',
            'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- Entity: MJ_BizApps_Accounting: Journal Entries
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
            'RootReversedByJournalEntryID',
            'Root Reversed By Journal Entry ID',
            NULL,
            'uniqueidentifier',
            16,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'e10c95b4-c69b-445e-9712-4ee400310382' OR (EntityID = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND Name = 'ReversedByJournalEntryIDDepth')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            'e10c95b4-c69b-445e-9712-4ee400310382',
            'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- Entity: MJ_BizApps_Accounting: Journal Entries
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
            'ReversedByJournalEntryIDDepth',
            'Reversed By Journal Entry ID Depth',
            NULL,
            'int',
            4,
            10,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '3e7df1af-1401-4828-aff9-2ee908456e68' OR (EntityID = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND Name = 'ReversedByJournalEntryIDPath')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '3e7df1af-1401-4828-aff9-2ee908456e68',
            'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- Entity: MJ_BizApps_Accounting: Journal Entries
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
            'ReversedByJournalEntryIDPath',
            'Reversed By Journal Entry ID Path',
            NULL,
            'nvarchar',
            -1,
            0,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '17a4905e-51df-4f72-8bfd-1c5817f79c4b' OR (EntityID = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND Name = 'ReversedByJournalEntryIDIsLeaf')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '17a4905e-51df-4f72-8bfd-1c5817f79c4b',
            'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- Entity: MJ_BizApps_Accounting: Journal Entries
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
            'ReversedByJournalEntryIDIsLeaf',
            'Reversed By Journal Entry ID Is Leaf',
            NULL,
            'bit',
            1,
            1,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '10759c1e-c7e1-4445-a4be-ae02ce9eb79f' OR (EntityID = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND Name = 'ReversedByJournalEntryIDChildCount')) BEGIN
         INSERT INTO [${mjSchema}].[EntityField]
         (
            [ID],
            [EntityID],
            [Sequence],
            [Name],
            [DisplayName],
            [Description],
            [Type],
            [Length],
            [Precision],
            [Scale],
            [AllowsNull],
            [DefaultValue],
            [AutoIncrement],
            [AllowUpdateAPI],
            [IsVirtual],
            [IsComputed],
            [RelatedEntityID],
            [RelatedEntityFieldName],
            [IsNameField],
            [IncludeInUserSearchAPI],
            [IncludeRelatedEntityNameFieldInBaseView],
            [DefaultInView],
            [IsPrimaryKey],
            [IsUnique],
            [RelatedEntityDisplayType],
            [__mj_CreatedAt],
            [__mj_UpdatedAt]
         )
         VALUES
         (
            '10759c1e-c7e1-4445-a4be-ae02ce9eb79f',
            'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- Entity: MJ_BizApps_Accounting: Journal Entries
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
            'ReversedByJournalEntryIDChildCount',
            'Reversed By Journal Entry ID Child Count',
            NULL,
            'int',
            4,
            10,
            0,
            1,
            NULL,
            0,
            0,
            1,
            0,
            NULL,
            NULL,
            0,
            0,
            0,
            0,
            0,
            0,
            'Search',
            GETUTCDATE(),
            GETUTCDATE()
         )
      END;

/* Set categories for 17 fields */

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.VoidReason 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Void Information',
   GeneratedFormSection = 'Category'
WHERE 
   ID = '947EEF0F-B00C-49B8-9B16-0C88689F0621';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.VoidedAt 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Void Information',
   GeneratedFormSection = 'Category'
WHERE 
   ID = '8A93750E-873C-413D-8BCE-1666EFDF5FBE';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.VoidedByUserID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Void Information',
   GeneratedFormSection = 'Category',
   DisplayName = 'Voided By User'
WHERE 
   ID = 'EFF3B012-A3EA-4E3B-8181-0D6E1B8E50E8';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ApprovalRequestedByUser 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Approval',
   GeneratedFormSection = 'Category'
WHERE 
   ID = 'FCD8C833-8CBA-4A3A-814D-F9B678C9CD05';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ApprovalTask 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Approval',
   GeneratedFormSection = 'Category'
WHERE 
   ID = 'DA9DD1EB-2FA2-4F99-801D-91775F8B1F12';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ApprovedByUser 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Approval',
   GeneratedFormSection = 'Category'
WHERE 
   ID = '2EDE0581-5BE1-4235-9D74-4EC4811BC9F2';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.VoidedByUser 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Void Information',
   GeneratedFormSection = 'Category'
WHERE 
   ID = '8EAAD3B1-A522-454D-BF46-8D82A606CAEA';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.RootReversesJournalEntryID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Reversal Tracking',
   GeneratedFormSection = 'Category',
   DisplayName = 'Root Reverses Journal Entry'
WHERE 
   ID = 'AE57F7BE-7DD1-4A86-9706-692BFCD1C487';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ReversesJournalEntryIDDepth 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Reversal Tracking',
   GeneratedFormSection = 'Category',
   DisplayName = 'Reverses Journal Entry Depth'
WHERE 
   ID = '80DAA42F-119D-41F8-A22F-4347D4406378';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ReversesJournalEntryIDPath 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Reversal Tracking',
   GeneratedFormSection = 'Category',
   DisplayName = 'Reverses Journal Entry Path'
WHERE 
   ID = '3802EB83-9386-4FD0-A2D9-C272A72DF9AF';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ReversesJournalEntryIDIsLeaf 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Reversal Tracking',
   GeneratedFormSection = 'Category',
   DisplayName = 'Reverses Journal Entry Is Leaf'
WHERE 
   ID = 'C4C735B5-BA8B-44AA-91E0-64D4DDD2D335';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ReversesJournalEntryIDChildCount 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Reversal Tracking',
   GeneratedFormSection = 'Category',
   DisplayName = 'Reverses Journal Entry Child Count'
WHERE 
   ID = '4B71D115-8AEA-4464-BCA2-6339AD745480';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.RootReversedByJournalEntryID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Reversal Tracking',
   GeneratedFormSection = 'Category',
   DisplayName = 'Root Reversed By Journal Entry'
WHERE 
   ID = '01D56853-35EE-4CA9-AACF-86B489A89663';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ReversedByJournalEntryIDDepth 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Reversal Tracking',
   GeneratedFormSection = 'Category',
   DisplayName = 'Reversed By Journal Entry Depth'
WHERE 
   ID = 'E10C95B4-C69B-445E-9712-4EE400310382';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ReversedByJournalEntryIDPath 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Reversal Tracking',
   GeneratedFormSection = 'Category',
   DisplayName = 'Reversed By Journal Entry Path'
WHERE 
   ID = '3E7DF1AF-1401-4828-AFF9-2EE908456E68';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ReversedByJournalEntryIDIsLeaf 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Reversal Tracking',
   GeneratedFormSection = 'Category',
   DisplayName = 'Reversed By Journal Entry Is Leaf'
WHERE 
   ID = '17A4905E-51DF-4F72-8BFD-1C5817F79C4B';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.ReversedByJournalEntryIDChildCount 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Reversal Tracking',
   GeneratedFormSection = 'Category',
   DisplayName = 'Reversed By Journal Entry Child Count'
WHERE 
   ID = '10759C1E-C7E1-4445-A4BE-AE02CE9EB79F';

/* Update FieldCategoryInfo setting for entity */

                  UPDATE [${mjSchema}].[EntitySetting]
                  SET [Value] = '{
  "Anomaly Detection": {
    "description": "Predictive analytics and risk assessment data for journal entry validation",
    "icon": "fa fa-exclamation-triangle"
  },
  "Attachments": {
    "description": "Supporting documentation and files",
    "icon": "fa fa-paperclip"
  },
  "Classification": {
    "description": "Categorization and lifecycle status of the journal entry",
    "icon": "fa fa-tags"
  },
  "Entry Details": {
    "description": "Primary details including company, date, and description",
    "icon": "fa fa-info-circle"
  },
  "GL Integration": {
    "description": "Synchronization status and references to the General Ledger",
    "icon": "fa fa-sync"
  },
  "Reversal Tracking": {
    "description": "Audit trail for journal entry reversals",
    "icon": "fa fa-undo"
  },
  "Source Integration": {
    "description": "Links to the originating business application records",
    "icon": "fa fa-link"
  },
  "System Metadata": {
    "description": "System-managed audit and tracking fields",
    "icon": "fa fa-cog"
  },
  "Void Information": {
    "description": "Details regarding the voiding and cancellation of the journal entry",
    "icon": "fa fa-ban"
  }
}', [__mj_UpdatedAt] = GETUTCDATE()
                  WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND [Name] = 'FieldCategoryInfo';

/* Update FieldCategoryIcons setting (legacy) */

                  UPDATE [${mjSchema}].[EntitySetting]
                  SET [Value] = '{
  "Anomaly Detection": "fa fa-exclamation-triangle",
  "Attachments": "fa fa-paperclip",
  "Classification": "fa fa-tags",
  "Entry Details": "fa fa-info-circle",
  "GL Integration": "fa fa-sync",
  "Reversal Tracking": "fa fa-undo",
  "Source Integration": "fa fa-link",
  "System Metadata": "fa fa-cog",
  "Void Information": "fa fa-ban"
}', [__mj_UpdatedAt] = GETUTCDATE()
                  WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND [Name] = 'FieldCategoryIcons';

/* Refresh custom base views for modified entities so schema changes are picked up */
EXEC sp_refreshview '${flyway:defaultSchema}.vwJournalEntriesGenerated';
IF OBJECT_ID('[${flyway:defaultSchema}].[vwJournalEntries]', 'V') IS NOT NULL
BEGIN
    EXEC sp_executesql N'EXEC sp_refreshview ''${flyway:defaultSchema}.vwJournalEntries'';';
END;

/* Generated Validation Functions for MJ_BizApps_Accounting: Journal Entries */
-- CHECK constraint for MJ_BizApps_Accounting: Journal Entries @ Table Level was newly set or modified since the last generation of the validation function, the code was regenerated and updating the GeneratedCode table with the new generated validation function
IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[GeneratedCode] WHERE [CategoryID] = (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators') AND [LinkedEntityID] = 'E0238F34-2837-EF11-86D4-6045BDEE16E6' AND [LinkedRecordPrimaryKey] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND [Name] = 'ValidateApprovalLevelAndRequestedByUserID'
   )
   BEGIN
      INSERT INTO [${mjSchema}].[GeneratedCode] ([ID], [CategoryID], [GeneratedByModelID], [GeneratedAt], [Language], [Status], [Source], [Code], [Description], [Name], [LinkedEntityID], [LinkedRecordPrimaryKey])
VALUES ('169fbadb-ac53-4324-9467-a95fe179124d', (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators'), '4B500A24-0259-4EFF-9E34-24E9F5EC9DAB', GETUTCDATE(), 'TypeScript', 'Approved', '([ApprovalLevel] IS NULL AND [ApprovalRequestedByUserID] IS NULL OR [ApprovalLevel] IS NOT NULL AND [ApprovalRequestedByUserID] IS NOT NULL)', 'public ValidateApprovalLevelAndRequestedByUserID(result: ValidationResult): void {
	const hasApprovalLevel = this.ApprovalLevel != null && this.ApprovalLevel.trim().length > 0;
	const hasApprovalRequestedByUserID = this.ApprovalRequestedByUserID != null;

	if (hasApprovalLevel !== hasApprovalRequestedByUserID) {
		result.Errors.push(new ValidationErrorInfo(
			"ApprovalLevel",
			"Approval Level and Approval Requested By User must both be set or both be empty.",
			this.ApprovalLevel,
			ValidationErrorType.Failure
		));
	}
}', 'Approval level and the user requesting approval must either both be provided or both be left blank.', 'ValidateApprovalLevelAndRequestedByUserID', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762')
   END;

-- CHECK constraint for MJ_BizApps_Accounting: Journal Entries @ Table Level was newly set or modified since the last generation of the validation function, the code was regenerated and updating the GeneratedCode table with the new generated validation function
IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[GeneratedCode] WHERE [CategoryID] = (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators') AND [LinkedEntityID] = 'E0238F34-2837-EF11-86D4-6045BDEE16E6' AND [LinkedRecordPrimaryKey] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND [Name] = 'ValidateApprovalStatus'
   )
   BEGIN
      INSERT INTO [${mjSchema}].[GeneratedCode] ([ID], [CategoryID], [GeneratedByModelID], [GeneratedAt], [Language], [Status], [Source], [Code], [Description], [Name], [LinkedEntityID], [LinkedRecordPrimaryKey])
VALUES ('57a112c3-ac47-4eda-b101-a4ef7c0ce962', (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators'), '4B500A24-0259-4EFF-9E34-24E9F5EC9DAB', GETUTCDATE(), 'TypeScript', 'Approved', '([ApprovedAt] IS NULL AND [ApprovedByUserID] IS NULL OR [ApprovedAt] IS NOT NULL AND [ApprovedByUserID] IS NOT NULL AND [ApprovalLevel] IS NOT NULL)', 'public ValidateApprovalStatus(result: ValidationResult) {
	const isUnapproved = this.ApprovedAt == null && this.ApprovedByUserID == null;
	const isFullyApproved = this.ApprovedAt != null && this.ApprovedByUserID != null && this.ApprovalLevel != null && this.ApprovalLevel.trim().length > 0;

	if (!isUnapproved && !isFullyApproved) {
		result.Errors.push(new ValidationErrorInfo(
			"ApprovedAt",
			"Approval information must either be completely blank or fully populated with approval date, approver, and approval level.",
			this.ApprovedAt,
			ValidationErrorType.Failure
		));
	}
}', 'An entry must either have no approval details (both approval date and approver are empty) or be fully approved with an approval date, approver, and approval level all provided.', 'ValidateApprovalStatus', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762')
   END;

-- CHECK constraint for MJ_BizApps_Accounting: Journal Entries @ Table Level was newly set or modified since the last generation of the validation function, the code was regenerated and updating the GeneratedCode table with the new generated validation function
IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[GeneratedCode] WHERE [CategoryID] = (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators') AND [LinkedEntityID] = 'E0238F34-2837-EF11-86D4-6045BDEE16E6' AND [LinkedRecordPrimaryKey] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND [Name] = 'ValidateApprovedAtRequiredWhenApprovalLevelAndBatchSet'
   )
   BEGIN
      INSERT INTO [${mjSchema}].[GeneratedCode] ([ID], [CategoryID], [GeneratedByModelID], [GeneratedAt], [Language], [Status], [Source], [Code], [Description], [Name], [LinkedEntityID], [LinkedRecordPrimaryKey])
VALUES ('58cac3b9-316f-4e04-896d-0c88ffb2c8fe', (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators'), '4B500A24-0259-4EFF-9E34-24E9F5EC9DAB', GETUTCDATE(), 'TypeScript', 'Approved', '([ApprovalLevel] IS NULL OR [ApprovedAt] IS NOT NULL OR [JournalEntryBatchID] IS NULL)', 'public ValidateApprovedAtRequiredWhenApprovalLevelAndBatchSet(result: ValidationResult) {
	if (this.ApprovalLevel != null && this.JournalEntryBatchID != null && this.ApprovedAt == null) {
		result.Errors.push(new ValidationErrorInfo(
			"ApprovedAt",
			"An approval date is required for batched journal entries that have an approval level assigned.",
			this.ApprovedAt,
			ValidationErrorType.Failure
		));
	}
}', 'Journal entries that are assigned to a batch and have an approval level specified must have an approval date recorded.', 'ValidateApprovedAtRequiredWhenApprovalLevelAndBatchSet', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762')
   END;

-- CHECK constraint for MJ_BizApps_Accounting: Journal Entries @ Table Level was newly set or modified since the last generation of the validation function, the code was regenerated and updating the GeneratedCode table with the new generated validation function
IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[GeneratedCode] WHERE [CategoryID] = (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators') AND [LinkedEntityID] = 'E0238F34-2837-EF11-86D4-6045BDEE16E6' AND [LinkedRecordPrimaryKey] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND [Name] = 'ValidateStatusOrJournalEntryBatchIDRequired'
   )
   BEGIN
      INSERT INTO [${mjSchema}].[GeneratedCode] ([ID], [CategoryID], [GeneratedByModelID], [GeneratedAt], [Language], [Status], [Source], [Code], [Description], [Name], [LinkedEntityID], [LinkedRecordPrimaryKey])
VALUES ('6c931a59-5138-4afa-93aa-0c7954617072', (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators'), '4B500A24-0259-4EFF-9E34-24E9F5EC9DAB', GETUTCDATE(), 'TypeScript', 'Approved', '([Status]=''Voided'' OR [Status]=''Pending'' OR [JournalEntryBatchID] IS NOT NULL)', 'public ValidateStatusOrJournalEntryBatchIDRequired(result: ValidationResult): void {
	if (this.Status !== ''Voided'' && this.Status !== ''Pending'' && this.JournalEntryBatchID == null) {
		result.Errors.push(new ValidationErrorInfo(
			"JournalEntryBatchID",
			"A Journal Entry Batch must be assigned unless the status is ''Pending'' or ''Voided''.",
			this.JournalEntryBatchID,
			ValidationErrorType.Failure
		));
	}
}', 'Journal entries must belong to a journal entry batch unless their status is Pending or Voided.', 'ValidateStatusOrJournalEntryBatchIDRequired', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762')
   END;

-- CHECK constraint for MJ_BizApps_Accounting: Journal Entries @ Table Level was newly set or modified since the last generation of the validation function, the code was regenerated and updating the GeneratedCode table with the new generated validation function
IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[GeneratedCode] WHERE [CategoryID] = (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators') AND [LinkedEntityID] = 'E0238F34-2837-EF11-86D4-6045BDEE16E6' AND [LinkedRecordPrimaryKey] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND [Name] = 'ValidateStatusVoidDetails'
   )
   BEGIN
      INSERT INTO [${mjSchema}].[GeneratedCode] ([ID], [CategoryID], [GeneratedByModelID], [GeneratedAt], [Language], [Status], [Source], [Code], [Description], [Name], [LinkedEntityID], [LinkedRecordPrimaryKey])
VALUES ('8202f69f-1f68-4cee-9717-8b724d8cd077', (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators'), '4B500A24-0259-4EFF-9E34-24E9F5EC9DAB', GETUTCDATE(), 'TypeScript', 'Approved', '([Status]=''Voided'' AND [VoidReason] IS NOT NULL AND len(Trim([VoidReason]))>(0) AND [VoidedAt] IS NOT NULL AND [VoidedByUserID] IS NOT NULL OR [Status]<>''Voided'' AND [VoidReason] IS NULL AND [VoidedAt] IS NULL AND [VoidedByUserID] IS NULL)', 'public ValidateStatusVoidDetails(result: ValidationResult): void {
	const isVoided = this.Status === ''Voided'';
	if (isVoided) {
		const hasReason = this.VoidReason != null && this.VoidReason.trim().length > 0;
		const hasVoidedAt = this.VoidedAt != null;
		const hasVoidedByUser = this.VoidedByUserID != null;
		if (!hasReason || !hasVoidedAt || !hasVoidedByUser) {
			result.Errors.push(new ValidationErrorInfo(
				''Status'',
				''When status is Voided, VoidReason, VoidedAt, and VoidedByUserID are all required.'',
				this.Status,
				ValidationErrorType.Failure
			));
		}
	} else {
		const hasReason = this.VoidReason != null;
		const hasVoidedAt = this.VoidedAt != null;
		const hasVoidedByUser = this.VoidedByUserID != null;
		if (hasReason || hasVoidedAt || hasVoidedByUser) {
			result.Errors.push(new ValidationErrorInfo(
				''Status'',
				''When status is not Voided, VoidReason, VoidedAt, and VoidedByUserID must be empty.'',
				this.Status,
				ValidationErrorType.Failure
			));
		}
	}
}', 'Voided records must have a void reason, voided timestamp, and the user who voided them specified. When the status is not voided, all void details must be empty.', 'ValidateStatusVoidDetails', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762')
   END;

-- CHECK constraint for MJ_BizApps_Accounting: Journal Entries @ Table Level was newly set or modified since the last generation of the validation function, the code was regenerated and updating the GeneratedCode table with the new generated validation function
IF NOT EXISTS (
      SELECT 1 FROM [${mjSchema}].[GeneratedCode] WHERE [CategoryID] = (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators') AND [LinkedEntityID] = 'E0238F34-2837-EF11-86D4-6045BDEE16E6' AND [LinkedRecordPrimaryKey] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND [Name] = 'ValidateStatusVoidedJournalEntryBatch'
   )
   BEGIN
      INSERT INTO [${mjSchema}].[GeneratedCode] ([ID], [CategoryID], [GeneratedByModelID], [GeneratedAt], [Language], [Status], [Source], [Code], [Description], [Name], [LinkedEntityID], [LinkedRecordPrimaryKey])
VALUES ('0e97f7c2-8edc-451f-8483-34f30e5cf88b', (SELECT [ID] FROM [${mjSchema}].[vwGeneratedCodeCategories] WHERE [Name]='CodeGen: Validators'), '4B500A24-0259-4EFF-9E34-24E9F5EC9DAB', GETUTCDATE(), 'TypeScript', 'Approved', '([Status]<>''Voided'' OR [JournalEntryBatchID] IS NULL)', 'public ValidateStatusVoidedJournalEntryBatch(result: ValidationResult): void {
	if (this.Status === ''Voided'' && this.JournalEntryBatchID != null) {
		result.Errors.push(new ValidationErrorInfo(
			"JournalEntryBatchID",
			"A voided journal entry cannot be associated with a journal entry batch.",
			this.JournalEntryBatchID,
			ValidationErrorType.Failure
		));
	}
}', 'Voided journal entries cannot be assigned to a journal entry batch.', 'ValidateStatusVoidedJournalEntryBatch', 'E0238F34-2837-EF11-86D4-6045BDEE16E6', 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762')
   END;
