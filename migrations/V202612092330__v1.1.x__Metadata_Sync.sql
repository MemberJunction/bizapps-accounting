-- =============================================================================================
-- BizApps Accounting v1.1.x -- Metadata_Sync (one per release)
-- =============================================================================================
-- Ships the metadata added in PR #524 (fix/468-tasks-app-batch-decision) since v1.0.0:
--
-- CREATED:
--   1. Action `Apply Journal Entry Batch Task Decision` (B4242C42-1856-4D8D-A5A1-255202B11855)
--      and its two Action Params: `TaskID` (Input, required) and `Outcome` (Output).
--   2. Task Type `Journal Entry Batch Approval` (code `ACCOUNTING_JE_BATCH_APPROVAL`,
--      E9F862A2-5154-49E1-BEC2-2120A3562768) in [__mj_BizAppsTasks].[TaskType], wired to
--      OnCompleteActionID and OnRejectActionID = Apply Journal Entry Batch Task Decision.
--
-- All inserts are idempotent (guarded by ID and natural unique key) and safe to re-run.
-- =============================================================================================

-- Save MJ: Actions (core SP call only)
DECLARE @ID_b4242c421856 UNIQUEIDENTIFIER,
@CategoryID_b4242c421856 UNIQUEIDENTIFIER,
@Name_b4242c421856 NVARCHAR(425),
@Description_b4242c421856 NVARCHAR(MAX),
@Type_b4242c421856 NVARCHAR(20),
@UserPrompt_b4242c421856 NVARCHAR(MAX),
@UserComments_b4242c421856 NVARCHAR(MAX),
@Code_b4242c421856 NVARCHAR(MAX),
@CodeComments_b4242c421856 NVARCHAR(MAX),
@CodeApprovalStatus_b4242c421856 NVARCHAR(20),
@CodeApprovalComments_b4242c421856 NVARCHAR(MAX),
@CodeApprovedByUserID_b4242c421856 UNIQUEIDENTIFIER,
@CodeApprovedAt_b4242c421856 DATETIMEOFFSET,
@CodeLocked_b4242c421856 BIT,
@ForceCodeGeneration_b4242c421856 BIT,
@RetentionPeriod_b4242c421856 INT,
@Status_b4242c421856 NVARCHAR(20),
@DriverClass_b4242c421856 NVARCHAR(255),
@ParentID_b4242c421856 UNIQUEIDENTIFIER,
@IconClass_b4242c421856 NVARCHAR(100),
@DefaultCompactPromptID_b4242c421856 UNIQUEIDENTIFIER,
@Config_b4242c421856 NVARCHAR(MAX),
@RuntimeActionConfiguration_b4242c421856 NVARCHAR(MAX),
@MaxExecutionTimeMS_b4242c421856 INT,
@CreatedByAgentID_b4242c421856 UNIQUEIDENTIFIER
SET
  @ID_b4242c421856 = 'B4242C42-1856-4D8D-A5A1-255202B11855'
SET
  @CategoryID_b4242c421856 = '074DF299-8D1F-438B-B855-8DFF17AE565E'
SET
  @Name_b4242c421856 = N'Apply Journal Entry Batch Task Decision'
SET
  @Description_b4242c421856 = N'The OnComplete and OnReject hook of the Journal Entry Batch Approval task type. When a decision recorded in the Tasks app closes a batch''s approval task, approves or cancels the batch on that decision, as the user who decided, with the same approver checks as the Accounting app''s decision. A decision that user may not make leaves the batch Pending and reopens the task with a comment. Acts only on a Pending batch whose stamped approval task is the given task.'
SET
  @Type_b4242c421856 = N'Custom'
SET
  @UserPrompt_b4242c421856 = N'Apply the decision on a journal entry batch''s approval task to the batch.'
SET
  @CodeApprovalStatus_b4242c421856 = N'Approved'
SET
  @CodeLocked_b4242c421856 = 0
SET
  @ForceCodeGeneration_b4242c421856 = 0
SET
  @Status_b4242c421856 = N'Active'
SET
  @DriverClass_b4242c421856 = N'Accounting.ApplyJournalEntryBatchTaskDecision'
SET
  @IconClass_b4242c421856 = N'fa-solid fa-stamp'
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[Action]
               WHERE [ID] = @ID_b4242c421856
                  OR ([Name] = @Name_b4242c421856 AND [CategoryID] = @CategoryID_b4242c421856 AND [ParentID] IS NULL))
EXEC [${mjSchema}].spCreateAction @ID = @ID_b4242c421856,
  @CategoryID = @CategoryID_b4242c421856,
  @Name = @Name_b4242c421856,
  @Description = @Description_b4242c421856,
  @Type = @Type_b4242c421856,
  @UserPrompt = @UserPrompt_b4242c421856,
  @UserComments = @UserComments_b4242c421856,
  @UserComments_Clear = 1,
  @Code = @Code_b4242c421856,
  @Code_Clear = 1,
  @CodeComments = @CodeComments_b4242c421856,
  @CodeComments_Clear = 1,
  @CodeApprovalStatus = @CodeApprovalStatus_b4242c421856,
  @CodeApprovalComments = @CodeApprovalComments_b4242c421856,
  @CodeApprovalComments_Clear = 1,
  @CodeApprovedByUserID = @CodeApprovedByUserID_b4242c421856,
  @CodeApprovedByUserID_Clear = 1,
  @CodeApprovedAt = @CodeApprovedAt_b4242c421856,
  @CodeApprovedAt_Clear = 1,
  @CodeLocked = @CodeLocked_b4242c421856,
  @ForceCodeGeneration = @ForceCodeGeneration_b4242c421856,
  @RetentionPeriod = @RetentionPeriod_b4242c421856,
  @RetentionPeriod_Clear = 1,
  @Status = @Status_b4242c421856,
  @DriverClass = @DriverClass_b4242c421856,
  @ParentID = @ParentID_b4242c421856,
  @ParentID_Clear = 1,
  @IconClass = @IconClass_b4242c421856,
  @DefaultCompactPromptID = @DefaultCompactPromptID_b4242c421856,
  @DefaultCompactPromptID_Clear = 1,
  @Config = @Config_b4242c421856,
  @Config_Clear = 1,
  @RuntimeActionConfiguration = @RuntimeActionConfiguration_b4242c421856,
  @RuntimeActionConfiguration_Clear = 1,
  @MaxExecutionTimeMS = @MaxExecutionTimeMS_b4242c421856,
  @MaxExecutionTimeMS_Clear = 1,
  @CreatedByAgentID = @CreatedByAgentID_b4242c421856,
  @CreatedByAgentID_Clear = 1;

GO

-- Save MJ: Action Params (TaskID)
DECLARE @ID_67be3829f357 UNIQUEIDENTIFIER,
@ActionID_67be3829f357 UNIQUEIDENTIFIER,
@Name_67be3829f357 NVARCHAR(255),
@DefaultValue_67be3829f357 NVARCHAR(MAX),
@Type_67be3829f357 NCHAR(10),
@ValueType_67be3829f357 NVARCHAR(30),
@IsArray_67be3829f357 BIT,
@Description_67be3829f357 NVARCHAR(MAX),
@IsRequired_67be3829f357 BIT,
@MediaModality_67be3829f357 NVARCHAR(20),
@LogValue_67be3829f357 BIT
SET
  @ID_67be3829f357 = '67BE3829-F357-4678-9F3E-AE6C9C4E1D3E'
SET
  @ActionID_67be3829f357 = 'B4242C42-1856-4D8D-A5A1-255202B11855'
SET
  @Name_67be3829f357 = N'TaskID'
SET
  @Type_67be3829f357 = N'Input'
SET
  @ValueType_67be3829f357 = N'Scalar'
SET
  @IsArray_67be3829f357 = 0
SET
  @Description_67be3829f357 = N'The approval task whose decision is applied. The tasks app passes it when it runs the hook.'
SET
  @IsRequired_67be3829f357 = 1
SET
  @LogValue_67be3829f357 = 1

SELECT TOP 1 @ActionID_67be3829f357 = [ID] FROM [${mjSchema}].[Action] WHERE [Name] = N'Apply Journal Entry Batch Task Decision' ORDER BY CASE WHEN [ID] = @ActionID_67be3829f357 THEN 0 ELSE 1 END
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[ActionParam]
               WHERE [ID] = @ID_67be3829f357
                  OR ([ActionID] = @ActionID_67be3829f357 AND [Name] = @Name_67be3829f357))
EXEC [${mjSchema}].spCreateActionParam @ID = @ID_67be3829f357,
  @ActionID = @ActionID_67be3829f357,
  @Name = @Name_67be3829f357,
  @DefaultValue = @DefaultValue_67be3829f357,
  @DefaultValue_Clear = 1,
  @Type = @Type_67be3829f357,
  @ValueType = @ValueType_67be3829f357,
  @IsArray = @IsArray_67be3829f357,
  @Description = @Description_67be3829f357,
  @IsRequired = @IsRequired_67be3829f357,
  @MediaModality = @MediaModality_67be3829f357,
  @MediaModality_Clear = 1,
  @LogValue = @LogValue_67be3829f357;

GO

-- Save MJ: Action Params (Outcome)
DECLARE @ID_1c244c5e06f3 UNIQUEIDENTIFIER,
@ActionID_1c244c5e06f3 UNIQUEIDENTIFIER,
@Name_1c244c5e06f3 NVARCHAR(255),
@DefaultValue_1c244c5e06f3 NVARCHAR(MAX),
@Type_1c244c5e06f3 NCHAR(10),
@ValueType_1c244c5e06f3 NVARCHAR(30),
@IsArray_1c244c5e06f3 BIT,
@Description_1c244c5e06f3 NVARCHAR(MAX),
@IsRequired_1c244c5e06f3 BIT,
@MediaModality_1c244c5e06f3 NVARCHAR(20),
@LogValue_1c244c5e06f3 BIT
SET
  @ID_1c244c5e06f3 = '1C244C5E-06F3-4A4E-8C4E-2FABF01D9C8A'
SET
  @ActionID_1c244c5e06f3 = 'B4242C42-1856-4D8D-A5A1-255202B11855'
SET
  @Name_1c244c5e06f3 = N'Outcome'
SET
  @Type_1c244c5e06f3 = N'Output'
SET
  @ValueType_1c244c5e06f3 = N'Scalar'
SET
  @IsArray_1c244c5e06f3 = 0
SET
  @Description_1c244c5e06f3 = N'What happened to the batch: Approved, Cancelled, Refused, NotPending, NoDecision or NotABatchTask.'
SET
  @IsRequired_1c244c5e06f3 = 0
SET
  @LogValue_1c244c5e06f3 = 1

SELECT TOP 1 @ActionID_1c244c5e06f3 = [ID] FROM [${mjSchema}].[Action] WHERE [Name] = N'Apply Journal Entry Batch Task Decision' ORDER BY CASE WHEN [ID] = @ActionID_1c244c5e06f3 THEN 0 ELSE 1 END
IF NOT EXISTS (SELECT 1 FROM [${mjSchema}].[ActionParam]
               WHERE [ID] = @ID_1c244c5e06f3
                  OR ([ActionID] = @ActionID_1c244c5e06f3 AND [Name] = @Name_1c244c5e06f3))
EXEC [${mjSchema}].spCreateActionParam @ID = @ID_1c244c5e06f3,
  @ActionID = @ActionID_1c244c5e06f3,
  @Name = @Name_1c244c5e06f3,
  @DefaultValue = @DefaultValue_1c244c5e06f3,
  @DefaultValue_Clear = 1,
  @Type = @Type_1c244c5e06f3,
  @ValueType = @ValueType_1c244c5e06f3,
  @IsArray = @IsArray_1c244c5e06f3,
  @Description = @Description_1c244c5e06f3,
  @IsRequired = @IsRequired_1c244c5e06f3,
  @MediaModality = @MediaModality_1c244c5e06f3,
  @MediaModality_Clear = 1,
  @LogValue = @LogValue_1c244c5e06f3;

GO

-- Save MJ_BizApps_Tasks: Task Types (Journal Entry Batch Approval)
DECLARE @TaskTypeID_e9f862a25154 UNIQUEIDENTIFIER = 'E9F862A2-5154-49E1-BEC2-2120A3562768',
        @HookActionID_e9f862a25154 UNIQUEIDENTIFIER = 'B4242C42-1856-4D8D-A5A1-255202B11855';

SELECT TOP 1 @HookActionID_e9f862a25154 = [ID]
FROM [${mjSchema}].[Action]
WHERE [Name] = N'Apply Journal Entry Batch Task Decision'
ORDER BY CASE WHEN [ID] = @HookActionID_e9f862a25154 THEN 0 ELSE 1 END;

IF NOT EXISTS (
    SELECT 1 FROM [__mj_BizAppsTasks].[TaskType]
    WHERE [ID] = @TaskTypeID_e9f862a25154
       OR [Code] = N'ACCOUNTING_JE_BATCH_APPROVAL'
       OR [Name] = N'Journal Entry Batch Approval'
)
BEGIN
    INSERT INTO [__mj_BizAppsTasks].[TaskType] (
        [ID],
        [Name],
        [Code],
        [Description],
        [IconClass],
        [DefaultPriority],
        [IsApproval],
        [IsActive],
        [OnCompleteActionID],
        [OnRejectActionID]
    )
    VALUES (
        @TaskTypeID_e9f862a25154,
        N'Journal Entry Batch Approval',
        N'ACCOUNTING_JE_BATCH_APPROVAL',
        N'CFO approval of a journal entry batch before it is sent to the ERP. Approving or rejecting the task approves or cancels the batch through the Accounting.ApplyJournalEntryBatchTaskDecision hook.',
        N'fa-solid fa-stamp',
        N'High',
        1,
        1,
        @HookActionID_e9f862a25154,
        @HookActionID_e9f862a25154
    );
END;

GO
