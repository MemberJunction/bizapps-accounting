-- =============================================================================
-- Migration: V202612170200__v7.0.x__RecordUUID_EntityFields.sql
-- Description: register the three persisted computed *RecordUUID columns as
--              entity fields, so their entities load and save again (#563).
-- DETERMINISTIC, NOT IDEMPOTENT: runs once, after V202612170100.
-- =============================================================================
--
-- WHY
--
-- V202612170000 (Slice 7A record access, #553) added three persisted computed
-- columns by hand, and CodeGen never ran for them:
--   GLAccountLink.RecordUUID, JournalEntry.LinkedRecordUUID,
--   FinanceException.SourceRecordUUID.
-- After an Open App's migrations, `mj migrate` / `mj app install` refresh the
-- app's views (spRecompileAllViews), so the `g.*` base views started returning
-- the new column. Nothing inserted an EntityField row for it: that is CodeGen's
-- job, and a host never runs CodeGen. With one more view column than entity
-- fields, MJ's SQL Server provider cannot line its @ResultTable up with the
-- view, so every create failed ("Column name or number of supplied values does
-- not match table definition"), and loading a Journal Entry threw "Field
-- LinkedRecordUUID does not exist".
--
-- WHAT CHANGES
--
-- 1. Each column gets an MS_Description, which MJ copies into the field.
-- 2. The four affected views are refreshed, inner before outer, so they return
--    the column whatever this database's history (vwJournalEntries is layered
--    on vwJournalEntriesGenerated).
-- 3. CodeGen's own output registers the three fields (read-only, computed).
-- 4. The fields stay off generated forms: each is an index helper derived from
--    the record ID the form already shows (same choice as Forms'
--    TargetRecordUUID, V202612170200 in bizapps-forms).
--
-- No table, column or data change: only column descriptions, refreshed views
-- and MJ metadata rows. PostgreSQL: see the .pg.sql counterpart; the PG views
-- never return these columns, so nothing is registered there.
-- =============================================================================

EXEC sp_addextendedproperty @name = N'MS_Description',
    @value = N'The UUID inside RecordID (a bare UUID or the ''ID|<uuid>'' composite-key form), computed and stored so lookups by (EntityID, RecordUUID) can use an index. NULL when RecordID holds no UUID. Read-only.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'GLAccountLink', @level2type = N'COLUMN', @level2name = N'RecordUUID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description',
    @value = N'The UUID inside LinkedRecordID (a bare UUID or the ''ID|<uuid>'' composite-key form), computed and stored so lookups by (LinkedEntityID, LinkedRecordUUID) can use an index. NULL when LinkedRecordID holds no UUID. Read-only.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'JournalEntry', @level2type = N'COLUMN', @level2name = N'LinkedRecordUUID';
GO

EXEC sp_addextendedproperty @name = N'MS_Description',
    @value = N'The UUID inside SourceRecordID (a bare UUID or the ''ID|<uuid>'' composite-key form), computed and stored so lookups by (SourceEntityID, SourceRecordUUID) can use an index. NULL when SourceRecordID holds no UUID. Read-only.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'FinanceException', @level2type = N'COLUMN', @level2name = N'SourceRecordUUID';
GO

EXEC sp_refreshview N'[${flyway:defaultSchema}].[vwGLAccountLinks]';
GO
EXEC sp_refreshview N'[${flyway:defaultSchema}].[vwFinanceExceptions]';
GO
EXEC sp_refreshview N'[${flyway:defaultSchema}].[vwJournalEntriesGenerated]';
GO
EXEC sp_refreshview N'[${flyway:defaultSchema}].[vwJournalEntries]';
GO

-- =============================================================================
-- CODEGEN OUTPUT — GENERATED CODE BELOW THIS LINE. DO NOT EDIT BY HAND.
-- (MJ 6.3.0-edge.4 CodeGen against a database built from migrations; only the
-- statements for these three fields are kept, the rest of that run was drift
-- unrelated to #563. The field inserts come from a run before this migration
-- existed; the category updates from a run after it was applied, which
-- inserted no fields.)
-- =============================================================================

/* SQL text to update existing entities from schema */
EXEC [${mjSchema}].[spUpdateExistingEntitiesFromSchema] @ExcludedSchemaNames='', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to insert 3 new entity field(s) */

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'b7f9552c-808f-4c15-9eda-2c5a930f5b4d' OR (EntityID = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762' AND Name = 'LinkedRecordUUID')) BEGIN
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
            'b7f9552c-808f-4c15-9eda-2c5a930f5b4d',
            'C040A1FC-16CE-49CB-B0E2-4F233BD0D762', -- Entity: MJ_BizApps_Accounting: Journal Entries
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'C040A1FC-16CE-49CB-B0E2-4F233BD0D762'),
            'LinkedRecordUUID',
            'Linked Record UUID',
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
            1,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '2bea2b38-907d-4a40-95c2-e387dfb0ba82' OR (EntityID = 'ED8DE594-26FD-4834-9DE7-B955681AC228' AND Name = 'RecordUUID')) BEGIN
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
            '2bea2b38-907d-4a40-95c2-e387dfb0ba82',
            'ED8DE594-26FD-4834-9DE7-B955681AC228', -- Entity: MJ_BizApps_Accounting: GL Account Links
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = 'ED8DE594-26FD-4834-9DE7-B955681AC228'),
            'RecordUUID',
            'Record UUID',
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
            1,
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

      IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = 'b2a9d66b-b3ed-4469-bdab-f642e94fd6d7' OR (EntityID = '25D46762-4EA5-4FD5-A99F-F5870F72164C' AND Name = 'SourceRecordUUID')) BEGIN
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
            'b2a9d66b-b3ed-4469-bdab-f642e94fd6d7',
            '25D46762-4EA5-4FD5-A99F-F5870F72164C', -- Entity: MJ_BizApps_Accounting: Finance Exceptions
            (SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '25D46762-4EA5-4FD5-A99F-F5870F72164C'),
            'SourceRecordUUID',
            'Source Record UUID',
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
            1,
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

/* SQL text to update existing entity fields from schema */
EXEC [${mjSchema}].[spUpdateExistingEntityFieldsFromSchema] @ExcludedSchemaNames='', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to set default column width where needed */
EXEC [${mjSchema}].[spSetDefaultColumnWidthWhereNeeded] @ExcludedSchemaNames='', @IncludedSchemaNames='${flyway:defaultSchema}';

/* SQL text to sync schema info from database schemas */
EXEC [${mjSchema}].[spUpdateSchemaInfoFromDatabase] @ExcludedSchemaNames='', @IncludedSchemaNames='${flyway:defaultSchema}';
GO

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: GL Account Links.RecordUUID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Target Definition',
   GeneratedFormSection = 'Category'
WHERE 
   ID = '2BEA2B38-907D-4A40-95C2-E387DFB0BA82';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Finance Exceptions.SourceRecordUUID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Source',
   GeneratedFormSection = 'Category'
WHERE 
   ID = 'B2A9D66B-B3ED-4469-BDAB-F642E94FD6D7';

-- UPDATE Entity Field Category Info MJ_BizApps_Accounting: Journal Entries.LinkedRecordUUID 
UPDATE [${mjSchema}].[EntityField]
SET 
   Category = 'Source Integration',
   GeneratedFormSection = 'Category'
WHERE 
   ID = 'B7F9552C-808F-4C15-9EDA-2C5A930F5B4D';
GO

-- =============================================================================
-- END OF CODEGEN OUTPUT
-- =============================================================================

-- Keep the three index helpers off generated forms (see WHAT CHANGES, 4).
UPDATE [${mjSchema}].[EntityField]
SET [IncludeInGeneratedForm] = 0
WHERE [ID] IN ('2bea2b38-907d-4a40-95c2-e387dfb0ba82',  -- GL Account Links.RecordUUID
               'b7f9552c-808f-4c15-9eda-2c5a930f5b4d',  -- Journal Entries.LinkedRecordUUID
               'b2a9d66b-b3ed-4469-bdab-f642e94fd6d7'); -- Finance Exceptions.SourceRecordUUID
GO
