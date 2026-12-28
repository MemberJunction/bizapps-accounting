-- =============================================================================
-- Migration: V202612281400__v7.3.x__JournalEntryBatch_OnHold_And_Unarchive.sql
-- Description: golive #567 — On Hold status for journal entry batches (with
--              hold audit triple HoldReason / HeldAt / HeldByUserID, posting
--              date edit on approve from On Hold, Approved -> On Hold) and
--              Unarchive (Archived -> Pending).
-- DETERMINISTIC, NOT IDEMPOTENT: runs once, after V202612211430.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Widen the status enum to include 'On Hold'
-- -----------------------------------------------------------------------------
ALTER TABLE [${flyway:defaultSchema}].[JournalEntryBatch]
    DROP CONSTRAINT [CK_JournalEntryBatch_Status];
GO

ALTER TABLE [${flyway:defaultSchema}].[JournalEntryBatch]
    ADD CONSTRAINT [CK_JournalEntryBatch_Status]
    CHECK ([Status] IN ('Pending', 'On Hold', 'Approved', 'Sent', 'Posted', 'Failed', 'Cancelled', 'Archived'));
GO

-- -----------------------------------------------------------------------------
-- 2. Hold audit triple — reason, who, when
-- -----------------------------------------------------------------------------
ALTER TABLE [${flyway:defaultSchema}].[JournalEntryBatch] ADD
    [HoldReason]    NVARCHAR(1000)   NULL,
    [HeldAt]        DATETIMEOFFSET   NULL,
    [HeldByUserID]  UNIQUEIDENTIFIER NULL;
GO

ALTER TABLE [${flyway:defaultSchema}].[JournalEntryBatch]
    ADD CONSTRAINT [FK_JournalEntryBatch_HeldBy]
    FOREIGN KEY ([HeldByUserID]) REFERENCES [${mjSchema}].[User]([ID]);
GO

ALTER TABLE [${flyway:defaultSchema}].[JournalEntryBatch]
    ADD CONSTRAINT [CK_JournalEntryBatch_HoldAudit] CHECK (
        [Status] <> 'On Hold' OR (
            [HoldReason] IS NOT NULL
            AND LEN(LTRIM(RTRIM([HoldReason]))) > 0
            AND [HeldAt] IS NOT NULL
            AND [HeldByUserID] IS NOT NULL
        )
    );
GO

-- -----------------------------------------------------------------------------
-- 3. Update trg_JournalEntryBatch_Immutability for On Hold and Unarchive
-- -----------------------------------------------------------------------------
CREATE OR ALTER TRIGGER [${flyway:defaultSchema}].[trg_JournalEntryBatch_Immutability]
ON [${flyway:defaultSchema}].[JournalEntryBatch]
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;

    -- DELETE: a held, approved, sent, posted, failed, or archived batch is never deleted,
    -- and neither is the record that an approved batch was cancelled.
    IF NOT EXISTS (SELECT 1 FROM inserted) AND EXISTS (
        SELECT 1 FROM deleted
        WHERE Status IN ('On Hold','Approved','Sent','Posted','Failed','Archived')
           OR (Status = 'Cancelled' AND ApprovedAt IS NOT NULL)
    )
    BEGIN
        THROW 50008, 'JournalEntryBatch cannot be deleted once Status is On Hold, Approved, Sent, Posted, Failed, or Archived, or once it was cancelled after approval. Cancel it instead.', 1;
    END;

    -- STATUS: Posted and Cancelled are terminal. Pending is reachable only from On Hold (release)
    -- or Archived (unarchive). On Hold is reachable from Pending or Approved. Approved is reachable
    -- from Pending or On Hold. Archived and Cancelled are reachable from Pending, On Hold, Approved
    -- or Failed (Cancelled only with SummaryJournalEntryID cleared). Posted and Failed are reachable
    -- only from Sent.
    IF EXISTS (
        SELECT 1
        FROM deleted d
        JOIN inserted i ON i.ID = d.ID
        WHERE i.Status <> d.Status
          AND (
            d.Status IN ('Posted','Cancelled')
            OR (i.Status = 'Pending' AND d.Status NOT IN ('On Hold','Archived'))
            OR (i.Status = 'On Hold' AND d.Status NOT IN ('Pending','Approved'))
            OR (i.Status = 'Approved' AND d.Status NOT IN ('Pending','On Hold'))
            OR (i.Status = 'Archived' AND d.Status NOT IN ('Pending','On Hold','Approved','Failed'))
            OR (i.Status = 'Cancelled' AND d.Status NOT IN ('Pending','On Hold','Approved','Failed'))
            OR (i.Status = 'Cancelled' AND i.SummaryJournalEntryID IS NOT NULL)
            OR (i.Status IN ('Posted','Failed') AND d.Status <> 'Sent')
          )
    )
    BEGIN
        THROW 50031, 'JournalEntryBatch status change refused. Posted and Cancelled are terminal; Pending is reachable only from On Hold or Archived; On Hold is reachable only from Pending or Approved; Approved is reachable only from Pending or On Hold; Posted and Failed are reachable only from Sent; Archived and Cancelled are reachable only from Pending, On Hold, Approved or Failed (and Cancelled only with SummaryJournalEntryID cleared).', 1;
    END;

    -- AUDIT: Cancel audit and ERP check change only when cancelling; Archive audit changes only
    -- when archiving or unarchiving (Archived -> Pending); Hold audit changes only when entering
    -- or leaving On Hold; SentAt is never cleared once set.
    IF EXISTS (
        SELECT 1
        FROM deleted d
        JOIN inserted i ON i.ID = d.ID
        WHERE (d.SentAt IS NOT NULL AND i.SentAt IS NULL)
           OR (
               NOT (i.Status = 'Cancelled' AND d.Status <> 'Cancelled')
               AND (
                   ISNULL(i.CancelReason,                  N'')                                    <> ISNULL(d.CancelReason,                  N'')                                    OR
                   (CASE WHEN i.CancelledAt IS NULL AND d.CancelledAt IS NULL THEN 0 WHEN i.CancelledAt IS NULL OR d.CancelledAt IS NULL THEN 1 WHEN ABS(DATEDIFF_BIG(MICROSECOND, i.CancelledAt, d.CancelledAt)) >= 1000 THEN 1 ELSE 0 END) = 1 OR
                   ISNULL(i.CancelledByUserID,             '00000000-0000-0000-0000-000000000000') <> ISNULL(d.CancelledByUserID,             '00000000-0000-0000-0000-000000000000') OR
                   (CASE WHEN i.ERPNotPostedConfirmedAt IS NULL AND d.ERPNotPostedConfirmedAt IS NULL THEN 0 WHEN i.ERPNotPostedConfirmedAt IS NULL OR d.ERPNotPostedConfirmedAt IS NULL THEN 1 WHEN ABS(DATEDIFF_BIG(MICROSECOND, i.ERPNotPostedConfirmedAt, d.ERPNotPostedConfirmedAt)) >= 1000 THEN 1 ELSE 0 END) = 1 OR
                   ISNULL(i.ERPNotPostedConfirmedByUserID, '00000000-0000-0000-0000-000000000000') <> ISNULL(d.ERPNotPostedConfirmedByUserID, '00000000-0000-0000-0000-000000000000') OR
                   ISNULL(i.ERPNotPostedBasis,             N'')                                    <> ISNULL(d.ERPNotPostedBasis,             N'')
               )
           )
           OR (
               NOT (i.Status = 'Archived' AND d.Status <> 'Archived')
               AND NOT (d.Status = 'Archived' AND i.Status = 'Pending')
               AND (
                   ISNULL(i.ArchiveReason,                 N'')                                    <> ISNULL(d.ArchiveReason,                 N'')                                    OR
                   (CASE WHEN i.ArchivedAt IS NULL AND d.ArchivedAt IS NULL THEN 0 WHEN i.ArchivedAt IS NULL OR d.ArchivedAt IS NULL THEN 1 WHEN ABS(DATEDIFF_BIG(MICROSECOND, i.ArchivedAt, d.ArchivedAt)) >= 1000 THEN 1 ELSE 0 END) = 1 OR
                   ISNULL(i.ArchivedByUserID,              '00000000-0000-0000-0000-000000000000') <> ISNULL(d.ArchivedByUserID,              '00000000-0000-0000-0000-000000000000')
               )
           )
           OR (
               NOT (i.Status = 'On Hold' AND d.Status <> 'On Hold')
               AND NOT (d.Status = 'On Hold' AND i.Status <> 'On Hold')
               AND (
                   ISNULL(i.HoldReason,                    N'')                                    <> ISNULL(d.HoldReason,                    N'')                                    OR
                   (CASE WHEN i.HeldAt IS NULL AND d.HeldAt IS NULL THEN 0 WHEN i.HeldAt IS NULL OR d.HeldAt IS NULL THEN 1 WHEN ABS(DATEDIFF_BIG(MICROSECOND, i.HeldAt, d.HeldAt)) >= 1000 THEN 1 ELSE 0 END) = 1 OR
                   ISNULL(i.HeldByUserID,                  '00000000-0000-0000-0000-000000000000') <> ISNULL(d.HeldByUserID,                  '00000000-0000-0000-0000-000000000000')
               )
           )
    )
    BEGIN
        THROW 50032, 'JournalEntryBatch audit refused. Cancel audit is written only when cancelling, Archive audit only when archiving or unarchiving, Hold audit only when placing or releasing a hold, and SentAt is never cleared once set.', 1;
    END;

    -- CONTENT: frozen from approval on (and on Archived / Cancelled). Putting an Approved batch
    -- On Hold clears its approval stamp so it must be re-approved before dispatch. Unarchiving an
    -- Archived batch back to Pending clears its archive audit and approval stamp (if any).
    IF EXISTS (
        SELECT 1
        FROM deleted d
        JOIN inserted i ON i.ID = d.ID
        WHERE d.Status IN ('Approved','Sent','Posted','Failed','Archived','Cancelled')
          AND (
            i.JournalEntryBatchNumber          <> d.JournalEntryBatchNumber          OR
            i.CompanyID            <> d.CompanyID            OR
            i.PostingDate          <> d.PostingDate          OR
            (
                ISNULL(i.SummaryJournalEntryID, '00000000-0000-0000-0000-000000000000') <> ISNULL(d.SummaryJournalEntryID, '00000000-0000-0000-0000-000000000000')
                AND NOT (
                    d.Status IN ('Approved','Failed')
                    AND i.Status = 'Cancelled'
                    AND i.SummaryJournalEntryID IS NULL
                )
            ) OR
            ISNULL(i.ApprovalTaskID,        '00000000-0000-0000-0000-000000000000') <> ISNULL(d.ApprovalTaskID,        '00000000-0000-0000-0000-000000000000') OR
            (
                (
                    (CASE WHEN i.ApprovedAt IS NULL AND d.ApprovedAt IS NULL THEN 0 WHEN i.ApprovedAt IS NULL OR d.ApprovedAt IS NULL THEN 1 WHEN ABS(DATEDIFF_BIG(MICROSECOND, i.ApprovedAt, d.ApprovedAt)) >= 1000 THEN 1 ELSE 0 END) = 1 OR
                    ISNULL(i.ApprovedByUserID,      '00000000-0000-0000-0000-000000000000') <> ISNULL(d.ApprovedByUserID,      '00000000-0000-0000-0000-000000000000') OR
                    ISNULL(i.ApprovedContentHash,   N'')                                    <> ISNULL(d.ApprovedContentHash,   N'')
                )
                AND NOT (
                    (d.Status = 'Approved' AND i.Status = 'On Hold' AND i.ApprovedAt IS NULL AND i.ApprovedByUserID IS NULL AND i.ApprovedContentHash IS NULL)
                    OR (d.Status = 'Archived' AND i.Status = 'Pending' AND i.ApprovedAt IS NULL AND i.ApprovedByUserID IS NULL AND i.ApprovedContentHash IS NULL)
                )
            ) OR
            i.TargetSystem         <> d.TargetSystem         OR
            i.BatchedAt            <> d.BatchedAt            OR
            i.BatchedByUserID      <> d.BatchedByUserID      OR
            i.TotalEntries         <> d.TotalEntries         OR
            i.TotalDebits          <> d.TotalDebits          OR
            i.TotalCredits         <> d.TotalCredits         OR
            (
                d.Status = 'Cancelled'
                AND (
                    ISNULL(i.CancelReason,                  N'')                                    <> ISNULL(d.CancelReason,                  N'')                                    OR
                    (CASE WHEN i.CancelledAt IS NULL AND d.CancelledAt IS NULL THEN 0 WHEN i.CancelledAt IS NULL OR d.CancelledAt IS NULL THEN 1 WHEN ABS(DATEDIFF_BIG(MICROSECOND, i.CancelledAt, d.CancelledAt)) >= 1000 THEN 1 ELSE 0 END) = 1 OR
                    ISNULL(i.CancelledByUserID,             '00000000-0000-0000-0000-000000000000') <> ISNULL(d.CancelledByUserID,             '00000000-0000-0000-0000-000000000000') OR
                    (CASE WHEN i.ERPNotPostedConfirmedAt IS NULL AND d.ERPNotPostedConfirmedAt IS NULL THEN 0 WHEN i.ERPNotPostedConfirmedAt IS NULL OR d.ERPNotPostedConfirmedAt IS NULL THEN 1 WHEN ABS(DATEDIFF_BIG(MICROSECOND, i.ERPNotPostedConfirmedAt, d.ERPNotPostedConfirmedAt)) >= 1000 THEN 1 ELSE 0 END) = 1 OR
                    ISNULL(i.ERPNotPostedConfirmedByUserID, '00000000-0000-0000-0000-000000000000') <> ISNULL(d.ERPNotPostedConfirmedByUserID, '00000000-0000-0000-0000-000000000000')
                )
            )
          )
    )
    BEGIN
        THROW 50009, 'JournalEntryBatch is locked (Status=Approved/Sent/Posted/Failed/Archived/Cancelled). Only Status / PostedAt / ExternalJournalEntryBatchRef / ErrorMessage may evolve; approval stamps clear only when moving Approved -> On Hold or Archived -> Pending; the summary pointer clears only when cancelling.', 1;
    END;

    -- SEAL MISMATCH (#216)
    IF EXISTS (
        SELECT 1
        FROM inserted i
        LEFT JOIN deleted d ON d.ID = i.ID
        WHERE (d.ID IS NULL AND i.SealMismatchDetectedAt IS NOT NULL)
           OR (
               d.SealMismatchDetectedAt IS NOT NULL
               AND (i.SealMismatchDetectedAt IS NULL OR ABS(DATEDIFF_BIG(MICROSECOND, i.SealMismatchDetectedAt, d.SealMismatchDetectedAt)) >= 1000)
           )
           OR (
               d.ID IS NOT NULL
               AND d.SealMismatchDetectedAt IS NULL
               AND i.SealMismatchDetectedAt IS NOT NULL
               AND NOT (d.Status = 'Sent' AND i.Status = 'Posted' AND i.SendAttemptCount > 1)
           )
    )
        THROW 50034, 'JournalEntryBatch SealMismatchDetectedAt refused. It is set only by the update that records a retried batch Posted (Sent -> Posted, SendAttemptCount above 1), and once set it is never changed or cleared.', 1;
END;
GO

-- -----------------------------------------------------------------------------
-- 4. Update trg_JournalEntry_Immutability so an On Hold batch's summary JE
--    EffectiveDate can be updated when approving from On Hold with a new PostingDate
-- -----------------------------------------------------------------------------
CREATE OR ALTER TRIGGER [${flyway:defaultSchema}].[trg_JournalEntry_Immutability]
ON [${flyway:defaultSchema}].[JournalEntry]
AFTER UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted) AND EXISTS (SELECT 1 FROM deleted WHERE Status IN ('Batched','GLPosted'))
    BEGIN
        THROW 50003, 'JournalEntry cannot be deleted once Status is Batched or GLPosted. Use the reversal pattern (new Pending JE with ReversesJournalEntryID).', 1;
    END;

    IF EXISTS (
        SELECT 1
        FROM deleted d
        JOIN inserted i ON i.ID = d.ID
        WHERE d.Status IN ('Batched','GLPosted')
          AND (
            i.EntryNumber                 <> d.EntryNumber                 OR
            i.CompanyID                   <> d.CompanyID                   OR
            (
                i.EffectiveDate <> d.EffectiveDate
                AND NOT (
                    d.Status = 'Batched'
                    AND i.Status = 'Batched'
                    AND EXISTS (
                        SELECT 1 FROM [${flyway:defaultSchema}].[JournalEntryBatch] b
                        WHERE b.SummaryJournalEntryID = d.ID
                          AND b.Status = 'On Hold'
                    )
                )
            ) OR
            i.EntryTypeID                 <> d.EntryTypeID                 OR
            ISNULL(CAST(i.Description AS NVARCHAR(MAX)),N'') <> ISNULL(CAST(d.Description AS NVARCHAR(MAX)),N'') OR
            ISNULL(i.LinkedEntityID,           '00000000-0000-0000-0000-000000000000') <> ISNULL(d.LinkedEntityID,           '00000000-0000-0000-0000-000000000000') OR
            ISNULL(i.LinkedRecordID,           N'')                                    <> ISNULL(d.LinkedRecordID,           N'')                                    OR
            ISNULL(i.ReversesJournalEntryID,   '00000000-0000-0000-0000-000000000000') <> ISNULL(d.ReversesJournalEntryID,   '00000000-0000-0000-0000-000000000000') OR
            ISNULL(i.FileID,                   '00000000-0000-0000-0000-000000000000') <> ISNULL(d.FileID,                   '00000000-0000-0000-0000-000000000000') OR
            (
                ISNULL(i.JournalEntryBatchID, '00000000-0000-0000-0000-000000000000') <> ISNULL(d.JournalEntryBatchID, '00000000-0000-0000-0000-000000000000')
                AND NOT (
                    d.Status = 'Batched'
                    AND i.Status = 'Pending'
                    AND i.JournalEntryBatchID IS NULL
                    AND EXISTS (SELECT 1 FROM [${flyway:defaultSchema}].[JournalEntryBatch] b WHERE b.ID = d.JournalEntryBatchID AND b.Status IN ('Pending','Cancelled'))
                )
            )
          )
    )
    BEGIN
        THROW 50004, 'JournalEntry is locked (Status=Batched/GLPosted). Only GLPostedAt, GLReferenceID, ReversedByJournalEntryID, Status (Batched->GLPosted), the summary EffectiveDate while its batch is On Hold, and the reversible unlock (Batched->Pending + JournalEntryBatchID->NULL while the batch is Pending or Cancelled) may change.', 1;
    END;

    IF EXISTS (
        SELECT 1
        FROM deleted d
        JOIN inserted i ON i.ID = d.ID
        WHERE (d.Status = 'GLPosted' AND i.Status IN ('Pending','Batched'))
           OR (
               d.Status = 'Batched' AND i.Status = 'Pending'
               AND NOT (
                   i.JournalEntryBatchID IS NULL
                   AND EXISTS (SELECT 1 FROM [${flyway:defaultSchema}].[JournalEntryBatch] b WHERE b.ID = d.JournalEntryBatchID AND b.Status IN ('Pending','Cancelled'))
               )
           )
    )
    BEGIN
        THROW 50005, 'JournalEntry Status cannot regress (only Pending->Batched, Batched->GLPosted, and the reversible Batched->Pending unlock of a Pending or Cancelled batch are allowed).', 1;
    END;
END;
GO

-- -----------------------------------------------------------------------------
-- 5. Column descriptions
-- -----------------------------------------------------------------------------
EXEC sp_updateextendedproperty @name = N'MS_Description',
    @value = N'Lifecycle: Pending | On Hold | Approved | Sent | Posted | Failed | Cancelled | Archived. On Hold keeps entries locked and skips dispatch/automated approval until released or approved (with posting date confirmation). Archived can be unarchived back to Pending with a reason.',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'JournalEntryBatch', @level2type = N'COLUMN', @level2name = N'Status';
GO

EXEC sp_addextendedproperty @name = N'MS_Description',
    @value = N'Why this batch was placed On Hold. Required when Status = On Hold (CK_JournalEntryBatch_HoldAudit).',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'JournalEntryBatch', @level2type = N'COLUMN', @level2name = N'HoldReason';
GO

EXEC sp_addextendedproperty @name = N'MS_Description',
    @value = N'UTC timestamp when this batch was placed On Hold. Required when Status = On Hold (CK_JournalEntryBatch_HoldAudit).',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'JournalEntryBatch', @level2type = N'COLUMN', @level2name = N'HeldAt';
GO

EXEC sp_addextendedproperty @name = N'MS_Description',
    @value = N'User who placed this batch On Hold. Required when Status = On Hold (CK_JournalEntryBatch_HoldAudit).',
    @level0type = N'SCHEMA', @level0name = N'${flyway:defaultSchema}', @level1type = N'TABLE', @level1name = N'JournalEntryBatch', @level2type = N'COLUMN', @level2name = N'HeldByUserID';
GO





















































-- =============================================================================
-- CODEGEN OUTPUT — GENERATED CODE BELOW THIS LINE. DO NOT EDIT BY HAND.
-- =============================================================================

/* Register new EntityFields for MJ_BizApps_Accounting: Journal Entry Batches */
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E01' OR (EntityID = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND Name = 'HoldReason')) BEGIN
    INSERT INTO [${mjSchema}].[EntityField]
    ([ID],[EntityID],[Sequence],[Name],[DisplayName],[Description],[Type],[Length],[Precision],[Scale],[AllowsNull],[DefaultValue],[AutoIncrement],[AllowUpdateAPI],[IsVirtual],[IsComputed],[RelatedEntityID],[RelatedEntityFieldName],[IsNameField],[IncludeInUserSearchAPI],[IncludeRelatedEntityNameFieldInBaseView],[DefaultInView],[IsPrimaryKey],[IsUnique],[RelatedEntityDisplayType],[__mj_CreatedAt],[__mj_UpdatedAt])
    VALUES
    ('2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E01','87AD37E9-62F9-4F0E-A15B-F64ADF009112',(SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),'HoldReason','Hold Reason','Why this batch was placed On Hold. Required when Status = On Hold (CK_JournalEntryBatch_HoldAudit).','nvarchar',2000,0,0,1,NULL,0,1,0,0,NULL,NULL,0,0,0,0,0,0,'Search',GETUTCDATE(),GETUTCDATE());
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E02' OR (EntityID = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND Name = 'HeldAt')) BEGIN
    INSERT INTO [${mjSchema}].[EntityField]
    ([ID],[EntityID],[Sequence],[Name],[DisplayName],[Description],[Type],[Length],[Precision],[Scale],[AllowsNull],[DefaultValue],[AutoIncrement],[AllowUpdateAPI],[IsVirtual],[IsComputed],[RelatedEntityID],[RelatedEntityFieldName],[IsNameField],[IncludeInUserSearchAPI],[IncludeRelatedEntityNameFieldInBaseView],[DefaultInView],[IsPrimaryKey],[IsUnique],[RelatedEntityDisplayType],[__mj_CreatedAt],[__mj_UpdatedAt])
    VALUES
    ('2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E02','87AD37E9-62F9-4F0E-A15B-F64ADF009112',(SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),'HeldAt','Held At','UTC timestamp when this batch was placed On Hold. Required when Status = On Hold (CK_JournalEntryBatch_HoldAudit).','datetimeoffset',10,34,7,1,NULL,0,1,0,0,NULL,NULL,0,0,0,0,0,0,'Search',GETUTCDATE(),GETUTCDATE());
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E03' OR (EntityID = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND Name = 'HeldByUserID')) BEGIN
    INSERT INTO [${mjSchema}].[EntityField]
    ([ID],[EntityID],[Sequence],[Name],[DisplayName],[Description],[Type],[Length],[Precision],[Scale],[AllowsNull],[DefaultValue],[AutoIncrement],[AllowUpdateAPI],[IsVirtual],[IsComputed],[RelatedEntityID],[RelatedEntityFieldName],[IsNameField],[IncludeInUserSearchAPI],[IncludeRelatedEntityNameFieldInBaseView],[DefaultInView],[IsPrimaryKey],[IsUnique],[RelatedEntityDisplayType],[__mj_CreatedAt],[__mj_UpdatedAt])
    VALUES
    ('2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E03','87AD37E9-62F9-4F0E-A15B-F64ADF009112',(SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),'HeldByUserID','Held By User','User who placed this batch On Hold. Required when Status = On Hold (CK_JournalEntryBatch_HoldAudit).','uniqueidentifier',16,0,0,1,NULL,0,1,0,0,'E1238F34-2837-EF11-86D4-6045BDEE16E6','ID',0,0,1,0,0,0,'Search',GETUTCDATE(),GETUTCDATE());
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityField] WHERE ID = '2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E04' OR (EntityID = '87AD37E9-62F9-4F0E-A15B-F64ADF009112' AND Name = 'HeldByUser')) BEGIN
    INSERT INTO [${mjSchema}].[EntityField]
    ([ID],[EntityID],[Sequence],[Name],[DisplayName],[Description],[Type],[Length],[Precision],[Scale],[AllowsNull],[DefaultValue],[AutoIncrement],[AllowUpdateAPI],[IsVirtual],[IsComputed],[RelatedEntityID],[RelatedEntityFieldName],[IsNameField],[IncludeInUserSearchAPI],[IncludeRelatedEntityNameFieldInBaseView],[DefaultInView],[IsPrimaryKey],[IsUnique],[RelatedEntityDisplayType],[__mj_CreatedAt],[__mj_UpdatedAt])
    VALUES
    ('2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E04','87AD37E9-62F9-4F0E-A15B-F64ADF009112',(SELECT COALESCE(MAX([Sequence]), 0) + 1 FROM [${mjSchema}].[EntityField] WHERE [EntityID] = '87AD37E9-62F9-4F0E-A15B-F64ADF009112'),'HeldByUser','Held By User',NULL,'nvarchar',200,0,0,1,NULL,0,0,1,0,NULL,NULL,0,0,0,0,0,0,'Search',GETUTCDATE(),GETUTCDATE());
END;
GO

IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[EntityFieldValue] WHERE EntityFieldID = 'A8858845-79A8-45EC-A643-BEC1F49EADEE' AND Value = 'On Hold') BEGIN
    INSERT INTO [${mjSchema}].[EntityFieldValue]
    ([ID], [EntityFieldID], [Sequence], [Value], [Code], [__mj_CreatedAt], [__mj_UpdatedAt])
    VALUES
    ('2A4E6F81-9B3C-4D5E-8F10-1A2B3C4D5E05', 'A8858845-79A8-45EC-A643-BEC1F49EADEE', 8, 'On Hold', 'On Hold', GETUTCDATE(), GETUTCDATE());
END;
GO

/* Base View for MJ_BizApps_Accounting: Journal Entry Batches */
IF OBJECT_ID('[${flyway:defaultSchema}].[vwJournalEntryBatches]', 'V') IS NOT NULL
    DROP VIEW [${flyway:defaultSchema}].[vwJournalEntryBatches];
GO

CREATE VIEW [${flyway:defaultSchema}].[vwJournalEntryBatches]
AS
SELECT
    j.*,
    MJCompany_CompanyID.[Name] AS [Company],
    mjBizAppsAccountingJournalEntry_SummaryJournalEntryID.[EntryNumber] AS [SummaryJournalEntry],
    MJUser_BatchedByUserID.[Name] AS [BatchedByUser],
    MJUser_ApprovedByUserID.[Name] AS [ApprovedByUser],
    mjBizAppsTasksTask_ApprovalTaskID.[Name] AS [ApprovalTask],
    MJUser_ArchivedByUserID.[Name] AS [ArchivedByUser],
    MJUser_CancelledByUserID.[Name] AS [CancelledByUser],
    MJUser_ERPNotPostedConfirmedByUserID.[Name] AS [ERPNotPostedConfirmedByUser],
    MJUser_SentByUserID.[Name] AS [SentByUser],
    MJUser_HeldByUserID.[Name] AS [HeldByUser]
FROM
    [${flyway:defaultSchema}].[JournalEntryBatch] AS j
INNER JOIN
    [${mjSchema}].[Company] AS MJCompany_CompanyID
  ON [j].[CompanyID] = MJCompany_CompanyID.[ID]
LEFT OUTER JOIN
    [${flyway:defaultSchema}].[JournalEntry] AS mjBizAppsAccountingJournalEntry_SummaryJournalEntryID
  ON [j].[SummaryJournalEntryID] = mjBizAppsAccountingJournalEntry_SummaryJournalEntryID.[ID]
INNER JOIN
    [${mjSchema}].[User] AS MJUser_BatchedByUserID
  ON [j].[BatchedByUserID] = MJUser_BatchedByUserID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_ApprovedByUserID
  ON [j].[ApprovedByUserID] = MJUser_ApprovedByUserID.[ID]
LEFT OUTER JOIN
    [${mjSchema}_BizAppsTasks].[Task] AS mjBizAppsTasksTask_ApprovalTaskID
  ON [j].[ApprovalTaskID] = mjBizAppsTasksTask_ApprovalTaskID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_ArchivedByUserID
  ON [j].[ArchivedByUserID] = MJUser_ArchivedByUserID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_CancelledByUserID
  ON [j].[CancelledByUserID] = MJUser_CancelledByUserID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_ERPNotPostedConfirmedByUserID
  ON [j].[ERPNotPostedConfirmedByUserID] = MJUser_ERPNotPostedConfirmedByUserID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_SentByUserID
  ON [j].[SentByUserID] = MJUser_SentByUserID.[ID]
LEFT OUTER JOIN
    [${mjSchema}].[User] AS MJUser_HeldByUserID
  ON [j].[HeldByUserID] = MJUser_HeldByUserID.[ID]
GO
GRANT SELECT ON [${flyway:defaultSchema}].[vwJournalEntryBatches] TO [cdp_UI], [cdp_Developer], [cdp_Integration];
GO

/* spCreateJournalEntryBatch */
IF OBJECT_ID('[${flyway:defaultSchema}].[spCreateJournalEntryBatch]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spCreateJournalEntryBatch];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spCreateJournalEntryBatch]
    @ID uniqueidentifier = NULL,
    @JournalEntryBatchNumber nvarchar(40),
    @CompanyID uniqueidentifier,
    @PostingDate date,
    @SummaryJournalEntryID_Clear bit = 0,
    @SummaryJournalEntryID uniqueidentifier = NULL,
    @TargetSystem nvarchar(50),
    @BatchedAt datetimeoffset = NULL,
    @BatchedByUserID uniqueidentifier,
    @Status nvarchar(20) = NULL,
    @TotalEntries int = NULL,
    @TotalDebits decimal(18, 2) = NULL,
    @TotalCredits decimal(18, 2) = NULL,
    @ExternalJournalEntryBatchRef_Clear bit = 0,
    @ExternalJournalEntryBatchRef nvarchar(100) = NULL,
    @ApprovedAt_Clear bit = 0,
    @ApprovedAt datetimeoffset = NULL,
    @ApprovedByUserID_Clear bit = 0,
    @ApprovedByUserID uniqueidentifier = NULL,
    @SentAt_Clear bit = 0,
    @SentAt datetimeoffset = NULL,
    @PostedAt_Clear bit = 0,
    @PostedAt datetimeoffset = NULL,
    @ErrorMessage_Clear bit = 0,
    @ErrorMessage nvarchar(MAX) = NULL,
    @ApprovalTaskID_Clear bit = 0,
    @ApprovalTaskID uniqueidentifier = NULL,
    @ApprovalTaskRaisedAt_Clear bit = 0,
    @ApprovalTaskRaisedAt datetimeoffset = NULL,
    @ArchiveReason_Clear bit = 0,
    @ArchiveReason nvarchar(500) = NULL,
    @ArchivedAt_Clear bit = 0,
    @ArchivedAt datetimeoffset = NULL,
    @ArchivedByUserID_Clear bit = 0,
    @ArchivedByUserID uniqueidentifier = NULL,
    @CancelReason_Clear bit = 0,
    @CancelReason nvarchar(1000) = NULL,
    @CancelledAt_Clear bit = 0,
    @CancelledAt datetimeoffset = NULL,
    @CancelledByUserID_Clear bit = 0,
    @CancelledByUserID uniqueidentifier = NULL,
    @ERPNotPostedConfirmedAt_Clear bit = 0,
    @ERPNotPostedConfirmedAt datetimeoffset = NULL,
    @ERPNotPostedConfirmedByUserID_Clear bit = 0,
    @ERPNotPostedConfirmedByUserID uniqueidentifier = NULL,
    @ERPNotPostedBasis_Clear bit = 0,
    @ERPNotPostedBasis nvarchar(20) = NULL,
    @ApprovedContentHash_Clear bit = 0,
    @ApprovedContentHash nvarchar(64) = NULL,
    @SentByUserID_Clear bit = 0,
    @SentByUserID uniqueidentifier = NULL,
    @SendAttemptCount int = NULL,
    @SealMismatchDetectedAt_Clear bit = 0,
    @SealMismatchDetectedAt datetimeoffset = NULL,
    @HoldReason_Clear bit = 0,
    @HoldReason nvarchar(1000) = NULL,
    @HeldAt_Clear bit = 0,
    @HeldAt datetimeoffset = NULL,
    @HeldByUserID_Clear bit = 0,
    @HeldByUserID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @InsertedRow TABLE ([ID] UNIQUEIDENTIFIER);

    IF @ID IS NOT NULL
    BEGIN
        INSERT INTO [${flyway:defaultSchema}].[JournalEntryBatch]
        (
            [ID],[JournalEntryBatchNumber],[CompanyID],[PostingDate],[SummaryJournalEntryID],[TargetSystem],
            [BatchedAt],[BatchedByUserID],[Status],[TotalEntries],[TotalDebits],[TotalCredits],
            [ExternalJournalEntryBatchRef],[ApprovedAt],[ApprovedByUserID],[SentAt],[PostedAt],[ErrorMessage],
            [ApprovalTaskID],[ApprovalTaskRaisedAt],[ArchiveReason],[ArchivedAt],[ArchivedByUserID],
            [CancelReason],[CancelledAt],[CancelledByUserID],[ERPNotPostedConfirmedAt],[ERPNotPostedConfirmedByUserID],
            [ERPNotPostedBasis],[ApprovedContentHash],[SentByUserID],[SendAttemptCount],[SealMismatchDetectedAt],
            [HoldReason],[HeldAt],[HeldByUserID]
        )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
        (
            @ID,@JournalEntryBatchNumber,@CompanyID,@PostingDate,CASE WHEN @SummaryJournalEntryID_Clear = 1 THEN NULL ELSE @SummaryJournalEntryID END,@TargetSystem,
            COALESCE(@BatchedAt, GETUTCDATE()),@BatchedByUserID,COALESCE(@Status, 'Pending'),COALESCE(@TotalEntries, 0),COALESCE(@TotalDebits, 0),COALESCE(@TotalCredits, 0),
            CASE WHEN @ExternalJournalEntryBatchRef_Clear = 1 THEN NULL ELSE @ExternalJournalEntryBatchRef END,
            CASE WHEN @ApprovedAt_Clear = 1 THEN NULL ELSE @ApprovedAt END,
            CASE WHEN @ApprovedByUserID_Clear = 1 THEN NULL ELSE @ApprovedByUserID END,
            CASE WHEN @SentAt_Clear = 1 THEN NULL ELSE @SentAt END,
            CASE WHEN @PostedAt_Clear = 1 THEN NULL ELSE @PostedAt END,
            CASE WHEN @ErrorMessage_Clear = 1 THEN NULL ELSE @ErrorMessage END,
            CASE WHEN @ApprovalTaskID_Clear = 1 THEN NULL ELSE @ApprovalTaskID END,
            CASE WHEN @ApprovalTaskRaisedAt_Clear = 1 THEN NULL ELSE @ApprovalTaskRaisedAt END,
            CASE WHEN @ArchiveReason_Clear = 1 THEN NULL ELSE @ArchiveReason END,
            CASE WHEN @ArchivedAt_Clear = 1 THEN NULL ELSE @ArchivedAt END,
            CASE WHEN @ArchivedByUserID_Clear = 1 THEN NULL ELSE @ArchivedByUserID END,
            CASE WHEN @CancelReason_Clear = 1 THEN NULL ELSE @CancelReason END,
            CASE WHEN @CancelledAt_Clear = 1 THEN NULL ELSE @CancelledAt END,
            CASE WHEN @CancelledByUserID_Clear = 1 THEN NULL ELSE @CancelledByUserID END,
            CASE WHEN @ERPNotPostedConfirmedAt_Clear = 1 THEN NULL ELSE @ERPNotPostedConfirmedAt END,
            CASE WHEN @ERPNotPostedConfirmedByUserID_Clear = 1 THEN NULL ELSE @ERPNotPostedConfirmedByUserID END,
            CASE WHEN @ERPNotPostedBasis_Clear = 1 THEN NULL ELSE @ERPNotPostedBasis END,
            CASE WHEN @ApprovedContentHash_Clear = 1 THEN NULL ELSE @ApprovedContentHash END,
            CASE WHEN @SentByUserID_Clear = 1 THEN NULL ELSE @SentByUserID END,
            COALESCE(@SendAttemptCount, 0),
            CASE WHEN @SealMismatchDetectedAt_Clear = 1 THEN NULL ELSE @SealMismatchDetectedAt END,
            CASE WHEN @HoldReason_Clear = 1 THEN NULL ELSE @HoldReason END,
            CASE WHEN @HeldAt_Clear = 1 THEN NULL ELSE @HeldAt END,
            CASE WHEN @HeldByUserID_Clear = 1 THEN NULL ELSE @HeldByUserID END
        );
    END
    ELSE
    BEGIN
        INSERT INTO [${flyway:defaultSchema}].[JournalEntryBatch]
        (
            [JournalEntryBatchNumber],[CompanyID],[PostingDate],[SummaryJournalEntryID],[TargetSystem],
            [BatchedAt],[BatchedByUserID],[Status],[TotalEntries],[TotalDebits],[TotalCredits],
            [ExternalJournalEntryBatchRef],[ApprovedAt],[ApprovedByUserID],[SentAt],[PostedAt],[ErrorMessage],
            [ApprovalTaskID],[ApprovalTaskRaisedAt],[ArchiveReason],[ArchivedAt],[ArchivedByUserID],
            [CancelReason],[CancelledAt],[CancelledByUserID],[ERPNotPostedConfirmedAt],[ERPNotPostedConfirmedByUserID],
            [ERPNotPostedBasis],[ApprovedContentHash],[SentByUserID],[SendAttemptCount],[SealMismatchDetectedAt],
            [HoldReason],[HeldAt],[HeldByUserID]
        )
        OUTPUT INSERTED.[ID] INTO @InsertedRow
        VALUES
        (
            @JournalEntryBatchNumber,@CompanyID,@PostingDate,CASE WHEN @SummaryJournalEntryID_Clear = 1 THEN NULL ELSE @SummaryJournalEntryID END,@TargetSystem,
            COALESCE(@BatchedAt, GETUTCDATE()),@BatchedByUserID,COALESCE(@Status, 'Pending'),COALESCE(@TotalEntries, 0),COALESCE(@TotalDebits, 0),COALESCE(@TotalCredits, 0),
            CASE WHEN @ExternalJournalEntryBatchRef_Clear = 1 THEN NULL ELSE @ExternalJournalEntryBatchRef END,
            CASE WHEN @ApprovedAt_Clear = 1 THEN NULL ELSE @ApprovedAt END,
            CASE WHEN @ApprovedByUserID_Clear = 1 THEN NULL ELSE @ApprovedByUserID END,
            CASE WHEN @SentAt_Clear = 1 THEN NULL ELSE @SentAt END,
            CASE WHEN @PostedAt_Clear = 1 THEN NULL ELSE @PostedAt END,
            CASE WHEN @ErrorMessage_Clear = 1 THEN NULL ELSE @ErrorMessage END,
            CASE WHEN @ApprovalTaskID_Clear = 1 THEN NULL ELSE @ApprovalTaskID END,
            CASE WHEN @ApprovalTaskRaisedAt_Clear = 1 THEN NULL ELSE @ApprovalTaskRaisedAt END,
            CASE WHEN @ArchiveReason_Clear = 1 THEN NULL ELSE @ArchiveReason END,
            CASE WHEN @ArchivedAt_Clear = 1 THEN NULL ELSE @ArchivedAt END,
            CASE WHEN @ArchivedByUserID_Clear = 1 THEN NULL ELSE @ArchivedByUserID END,
            CASE WHEN @CancelReason_Clear = 1 THEN NULL ELSE @CancelReason END,
            CASE WHEN @CancelledAt_Clear = 1 THEN NULL ELSE @CancelledAt END,
            CASE WHEN @CancelledByUserID_Clear = 1 THEN NULL ELSE @CancelledByUserID END,
            CASE WHEN @ERPNotPostedConfirmedAt_Clear = 1 THEN NULL ELSE @ERPNotPostedConfirmedAt END,
            CASE WHEN @ERPNotPostedConfirmedByUserID_Clear = 1 THEN NULL ELSE @ERPNotPostedConfirmedByUserID END,
            CASE WHEN @ERPNotPostedBasis_Clear = 1 THEN NULL ELSE @ERPNotPostedBasis END,
            CASE WHEN @ApprovedContentHash_Clear = 1 THEN NULL ELSE @ApprovedContentHash END,
            CASE WHEN @SentByUserID_Clear = 1 THEN NULL ELSE @SentByUserID END,
            COALESCE(@SendAttemptCount, 0),
            CASE WHEN @SealMismatchDetectedAt_Clear = 1 THEN NULL ELSE @SealMismatchDetectedAt END,
            CASE WHEN @HoldReason_Clear = 1 THEN NULL ELSE @HoldReason END,
            CASE WHEN @HeldAt_Clear = 1 THEN NULL ELSE @HeldAt END,
            CASE WHEN @HeldByUserID_Clear = 1 THEN NULL ELSE @HeldByUserID END
        );
    END

    SELECT * FROM [${flyway:defaultSchema}].[vwJournalEntryBatches] WHERE [ID] = (SELECT [ID] FROM @InsertedRow);
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spCreateJournalEntryBatch] TO [cdp_Developer], [cdp_Integration];
GO

/* spUpdateJournalEntryBatch */
IF OBJECT_ID('[${flyway:defaultSchema}].[spUpdateJournalEntryBatch]', 'P') IS NOT NULL
    DROP PROCEDURE [${flyway:defaultSchema}].[spUpdateJournalEntryBatch];
GO

CREATE PROCEDURE [${flyway:defaultSchema}].[spUpdateJournalEntryBatch]
    @ID uniqueidentifier,
    @JournalEntryBatchNumber nvarchar(40) = NULL,
    @CompanyID uniqueidentifier = NULL,
    @PostingDate date = NULL,
    @SummaryJournalEntryID_Clear bit = 0,
    @SummaryJournalEntryID uniqueidentifier = NULL,
    @TargetSystem nvarchar(50) = NULL,
    @BatchedAt datetimeoffset = NULL,
    @BatchedByUserID uniqueidentifier = NULL,
    @Status nvarchar(20) = NULL,
    @TotalEntries int = NULL,
    @TotalDebits decimal(18, 2) = NULL,
    @TotalCredits decimal(18, 2) = NULL,
    @ExternalJournalEntryBatchRef_Clear bit = 0,
    @ExternalJournalEntryBatchRef nvarchar(100) = NULL,
    @ApprovedAt_Clear bit = 0,
    @ApprovedAt datetimeoffset = NULL,
    @ApprovedByUserID_Clear bit = 0,
    @ApprovedByUserID uniqueidentifier = NULL,
    @SentAt_Clear bit = 0,
    @SentAt datetimeoffset = NULL,
    @PostedAt_Clear bit = 0,
    @PostedAt datetimeoffset = NULL,
    @ErrorMessage_Clear bit = 0,
    @ErrorMessage nvarchar(MAX) = NULL,
    @ApprovalTaskID_Clear bit = 0,
    @ApprovalTaskID uniqueidentifier = NULL,
    @ApprovalTaskRaisedAt_Clear bit = 0,
    @ApprovalTaskRaisedAt datetimeoffset = NULL,
    @ArchiveReason_Clear bit = 0,
    @ArchiveReason nvarchar(500) = NULL,
    @ArchivedAt_Clear bit = 0,
    @ArchivedAt datetimeoffset = NULL,
    @ArchivedByUserID_Clear bit = 0,
    @ArchivedByUserID uniqueidentifier = NULL,
    @CancelReason_Clear bit = 0,
    @CancelReason nvarchar(1000) = NULL,
    @CancelledAt_Clear bit = 0,
    @CancelledAt datetimeoffset = NULL,
    @CancelledByUserID_Clear bit = 0,
    @CancelledByUserID uniqueidentifier = NULL,
    @ERPNotPostedConfirmedAt_Clear bit = 0,
    @ERPNotPostedConfirmedAt datetimeoffset = NULL,
    @ERPNotPostedConfirmedByUserID_Clear bit = 0,
    @ERPNotPostedConfirmedByUserID uniqueidentifier = NULL,
    @ERPNotPostedBasis_Clear bit = 0,
    @ERPNotPostedBasis nvarchar(20) = NULL,
    @ApprovedContentHash_Clear bit = 0,
    @ApprovedContentHash nvarchar(64) = NULL,
    @SentByUserID_Clear bit = 0,
    @SentByUserID uniqueidentifier = NULL,
    @SendAttemptCount int = NULL,
    @SealMismatchDetectedAt_Clear bit = 0,
    @SealMismatchDetectedAt datetimeoffset = NULL,
    @HoldReason_Clear bit = 0,
    @HoldReason nvarchar(1000) = NULL,
    @HeldAt_Clear bit = 0,
    @HeldAt datetimeoffset = NULL,
    @HeldByUserID_Clear bit = 0,
    @HeldByUserID uniqueidentifier = NULL
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE
        [${flyway:defaultSchema}].[JournalEntryBatch]
    SET
        [JournalEntryBatchNumber] = ISNULL(@JournalEntryBatchNumber, [JournalEntryBatchNumber]),
        [CompanyID] = ISNULL(@CompanyID, [CompanyID]),
        [PostingDate] = ISNULL(@PostingDate, [PostingDate]),
        [SummaryJournalEntryID] = CASE WHEN @SummaryJournalEntryID_Clear = 1 THEN NULL ELSE ISNULL(@SummaryJournalEntryID, [SummaryJournalEntryID]) END,
        [TargetSystem] = ISNULL(@TargetSystem, [TargetSystem]),
        [BatchedAt] = ISNULL(@BatchedAt, [BatchedAt]),
        [BatchedByUserID] = ISNULL(@BatchedByUserID, [BatchedByUserID]),
        [Status] = ISNULL(@Status, [Status]),
        [TotalEntries] = ISNULL(@TotalEntries, [TotalEntries]),
        [TotalDebits] = ISNULL(@TotalDebits, [TotalDebits]),
        [TotalCredits] = ISNULL(@TotalCredits, [TotalCredits]),
        [ExternalJournalEntryBatchRef] = CASE WHEN @ExternalJournalEntryBatchRef_Clear = 1 THEN NULL ELSE ISNULL(@ExternalJournalEntryBatchRef, [ExternalJournalEntryBatchRef]) END,
        [ApprovedAt] = CASE WHEN @ApprovedAt_Clear = 1 THEN NULL ELSE ISNULL(@ApprovedAt, [ApprovedAt]) END,
        [ApprovedByUserID] = CASE WHEN @ApprovedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ApprovedByUserID, [ApprovedByUserID]) END,
        [SentAt] = CASE WHEN @SentAt_Clear = 1 THEN NULL ELSE ISNULL(@SentAt, [SentAt]) END,
        [PostedAt] = CASE WHEN @PostedAt_Clear = 1 THEN NULL ELSE ISNULL(@PostedAt, [PostedAt]) END,
        [ErrorMessage] = CASE WHEN @ErrorMessage_Clear = 1 THEN NULL ELSE ISNULL(@ErrorMessage, [ErrorMessage]) END,
        [ApprovalTaskID] = CASE WHEN @ApprovalTaskID_Clear = 1 THEN NULL ELSE ISNULL(@ApprovalTaskID, [ApprovalTaskID]) END,
        [ApprovalTaskRaisedAt] = CASE WHEN @ApprovalTaskRaisedAt_Clear = 1 THEN NULL ELSE ISNULL(@ApprovalTaskRaisedAt, [ApprovalTaskRaisedAt]) END,
        [ArchiveReason] = CASE WHEN @ArchiveReason_Clear = 1 THEN NULL ELSE ISNULL(@ArchiveReason, [ArchiveReason]) END,
        [ArchivedAt] = CASE WHEN @ArchivedAt_Clear = 1 THEN NULL ELSE ISNULL(@ArchivedAt, [ArchivedAt]) END,
        [ArchivedByUserID] = CASE WHEN @ArchivedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ArchivedByUserID, [ArchivedByUserID]) END,
        [CancelReason] = CASE WHEN @CancelReason_Clear = 1 THEN NULL ELSE ISNULL(@CancelReason, [CancelReason]) END,
        [CancelledAt] = CASE WHEN @CancelledAt_Clear = 1 THEN NULL ELSE ISNULL(@CancelledAt, [CancelledAt]) END,
        [CancelledByUserID] = CASE WHEN @CancelledByUserID_Clear = 1 THEN NULL ELSE ISNULL(@CancelledByUserID, [CancelledByUserID]) END,
        [ERPNotPostedConfirmedAt] = CASE WHEN @ERPNotPostedConfirmedAt_Clear = 1 THEN NULL ELSE ISNULL(@ERPNotPostedConfirmedAt, [ERPNotPostedConfirmedAt]) END,
        [ERPNotPostedConfirmedByUserID] = CASE WHEN @ERPNotPostedConfirmedByUserID_Clear = 1 THEN NULL ELSE ISNULL(@ERPNotPostedConfirmedByUserID, [ERPNotPostedConfirmedByUserID]) END,
        [ERPNotPostedBasis] = CASE WHEN @ERPNotPostedBasis_Clear = 1 THEN NULL ELSE ISNULL(@ERPNotPostedBasis, [ERPNotPostedBasis]) END,
        [ApprovedContentHash] = CASE WHEN @ApprovedContentHash_Clear = 1 THEN NULL ELSE ISNULL(@ApprovedContentHash, [ApprovedContentHash]) END,
        [SentByUserID] = CASE WHEN @SentByUserID_Clear = 1 THEN NULL ELSE ISNULL(@SentByUserID, [SentByUserID]) END,
        [SendAttemptCount] = ISNULL(@SendAttemptCount, [SendAttemptCount]),
        [SealMismatchDetectedAt] = CASE WHEN @SealMismatchDetectedAt_Clear = 1 THEN NULL ELSE ISNULL(@SealMismatchDetectedAt, [SealMismatchDetectedAt]) END,
        [HoldReason] = CASE WHEN @HoldReason_Clear = 1 THEN NULL ELSE ISNULL(@HoldReason, [HoldReason]) END,
        [HeldAt] = CASE WHEN @HeldAt_Clear = 1 THEN NULL ELSE ISNULL(@HeldAt, [HeldAt]) END,
        [HeldByUserID] = CASE WHEN @HeldByUserID_Clear = 1 THEN NULL ELSE ISNULL(@HeldByUserID, [HeldByUserID]) END,
        [__mj_UpdatedAt] = GETUTCDATE()
    WHERE
        [ID] = @ID;

    IF @@ROWCOUNT = 0
        SELECT TOP 0 * FROM [${flyway:defaultSchema}].[vwJournalEntryBatches] WHERE 1=0;
    ELSE
        SELECT * FROM [${flyway:defaultSchema}].[vwJournalEntryBatches] WHERE [ID] = @ID;
END
GO
GRANT EXECUTE ON [${flyway:defaultSchema}].[spUpdateJournalEntryBatch] TO [cdp_Developer], [cdp_Integration];
GO
