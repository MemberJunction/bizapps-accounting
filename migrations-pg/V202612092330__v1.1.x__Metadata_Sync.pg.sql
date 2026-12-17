-- =============================================================================================
-- PostgreSQL counterpart of V202612092330__v1.1.x__Metadata_Sync.sql
-- =============================================================================================
-- Hand-authored PostgreSQL counterpart matching the T-SQL migration record for record:
--   1. Action `Apply Journal Entry Batch Task Decision` (B4242C42-1856-4D8D-A5A1-255202B11855)
--      and its two Action Params: `TaskID` (Input, required) and `Outcome` (Output).
--   2. Task Type `Journal Entry Batch Approval` (code `ACCOUNTING_JE_BATCH_APPROVAL`,
--      E9F862A2-5154-49E1-BEC2-2120A3562768) in __mj_bizappstasks."TaskType", wired to
--      OnCompleteActionID and OnRejectActionID = Apply Journal Entry Batch Task Decision.
--
-- Core SP calls use ${mjSchema} and support both jsonb and named-parameter signatures.
-- All inserts are idempotent and safe to re-run.
-- =============================================================================================

-- Save MJ: Actions (core SP call only)
DO $mj$
DECLARE
  p_ID_b4242c421856 UUID;
  p_CategoryID_b4242c421856 UUID;
  p_Name_b4242c421856 VARCHAR(425);
  p_Description_b4242c421856 TEXT;
  p_Type_b4242c421856 VARCHAR(20);
  p_UserPrompt_b4242c421856 TEXT;
  p_UserComments_b4242c421856 TEXT;
  p_Code_b4242c421856 TEXT;
  p_CodeComments_b4242c421856 TEXT;
  p_CodeApprovalStatus_b4242c421856 VARCHAR(20);
  p_CodeApprovalComments_b4242c421856 TEXT;
  p_CodeApprovedByUserID_b4242c421856 UUID;
  p_CodeApprovedAt_b4242c421856 TIMESTAMPTZ;
  p_CodeLocked_b4242c421856 BOOLEAN;
  p_ForceCodeGeneration_b4242c421856 BOOLEAN;
  p_RetentionPeriod_b4242c421856 INTEGER;
  p_Status_b4242c421856 VARCHAR(20);
  p_DriverClass_b4242c421856 VARCHAR(255);
  p_ParentID_b4242c421856 UUID;
  p_IconClass_b4242c421856 VARCHAR(100);
  p_DefaultCompactPromptID_b4242c421856 UUID;
  p_Config_b4242c421856 TEXT;
  p_RuntimeActionConfiguration_b4242c421856 TEXT;
  p_MaxExecutionTimeMS_b4242c421856 INTEGER;
  p_CreatedByAgentID_b4242c421856 UUID;
BEGIN
  p_ID_b4242c421856 := 'B4242C42-1856-4D8D-A5A1-255202B11855';
  p_CategoryID_b4242c421856 := '074DF299-8D1F-438B-B855-8DFF17AE565E';
  p_Name_b4242c421856 := 'Apply Journal Entry Batch Task Decision';
  p_Description_b4242c421856 := 'The OnComplete and OnReject hook of the Journal Entry Batch Approval task type. When a decision recorded in the Tasks app closes a batch''s approval task, approves or cancels the batch on that decision, as the user who decided, with the same approver checks as the Accounting app''s decision. A decision that user may not make leaves the batch Pending and reopens the task with a comment. Acts only on a Pending batch whose stamped approval task is the given task.';
  p_Type_b4242c421856 := 'Custom';
  p_UserPrompt_b4242c421856 := 'Apply the decision on a journal entry batch''s approval task to the batch.';
  p_CodeApprovalStatus_b4242c421856 := 'Approved';
  p_CodeLocked_b4242c421856 := FALSE;
  p_ForceCodeGeneration_b4242c421856 := FALSE;
  p_Status_b4242c421856 := 'Active';
  p_DriverClass_b4242c421856 := 'Accounting.ApplyJournalEntryBatchTaskDecision';
  p_IconClass_b4242c421856 := 'fa-solid fa-stamp';
  IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."Action"
               WHERE "ID" = p_ID_b4242c421856
                  OR ("Name" = p_Name_b4242c421856 AND "CategoryID" = p_CategoryID_b4242c421856 AND "ParentID" IS NULL)) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateAction'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM ${mjSchema}."spCreateAction"(p_data := jsonb_build_object(
      'ID', p_ID_b4242c421856,
      'CategoryID', p_CategoryID_b4242c421856,
      'Name', p_Name_b4242c421856,
      'Description', p_Description_b4242c421856,
      'Type', p_Type_b4242c421856,
      'UserPrompt', p_UserPrompt_b4242c421856,
      'UserComments', p_UserComments_b4242c421856,
      'Code', p_Code_b4242c421856,
      'CodeComments', p_CodeComments_b4242c421856,
      'CodeApprovalStatus', p_CodeApprovalStatus_b4242c421856,
      'CodeApprovalComments', p_CodeApprovalComments_b4242c421856,
      'CodeApprovedByUserID', p_CodeApprovedByUserID_b4242c421856,
      'CodeApprovedAt', p_CodeApprovedAt_b4242c421856,
      'CodeLocked', p_CodeLocked_b4242c421856,
      'ForceCodeGeneration', p_ForceCodeGeneration_b4242c421856,
      'RetentionPeriod', p_RetentionPeriod_b4242c421856,
      'Status', p_Status_b4242c421856,
      'DriverClass', p_DriverClass_b4242c421856,
      'ParentID', p_ParentID_b4242c421856,
      'IconClass', p_IconClass_b4242c421856,
      'DefaultCompactPromptID', p_DefaultCompactPromptID_b4242c421856,
      'Config', p_Config_b4242c421856,
      'RuntimeActionConfiguration', p_RuntimeActionConfiguration_b4242c421856,
      'MaxExecutionTimeMS', p_MaxExecutionTimeMS_b4242c421856,
      'CreatedByAgentID', p_CreatedByAgentID_b4242c421856
    ));
    ELSE
      PERFORM ${mjSchema}."spCreateAction"(p_ID := p_ID_b4242c421856, p_CategoryID := p_CategoryID_b4242c421856, p_Name := p_Name_b4242c421856, p_Description := p_Description_b4242c421856, p_Type := p_Type_b4242c421856, p_UserPrompt := p_UserPrompt_b4242c421856, p_UserComments := p_UserComments_b4242c421856, p_UserComments_Clear := TRUE, p_Code := p_Code_b4242c421856, p_Code_Clear := TRUE, p_CodeComments := p_CodeComments_b4242c421856, p_CodeComments_Clear := TRUE, p_CodeApprovalStatus := p_CodeApprovalStatus_b4242c421856, p_CodeApprovalComments := p_CodeApprovalComments_b4242c421856, p_CodeApprovalComments_Clear := TRUE, p_CodeApprovedByUserID := p_CodeApprovedByUserID_b4242c421856, p_CodeApprovedByUserID_Clear := TRUE, p_CodeApprovedAt := p_CodeApprovedAt_b4242c421856, p_CodeApprovedAt_Clear := TRUE, p_CodeLocked := p_CodeLocked_b4242c421856, p_ForceCodeGeneration := p_ForceCodeGeneration_b4242c421856, p_RetentionPeriod := p_RetentionPeriod_b4242c421856, p_RetentionPeriod_Clear := TRUE, p_Status := p_Status_b4242c421856, p_DriverClass := p_DriverClass_b4242c421856, p_ParentID := p_ParentID_b4242c421856, p_ParentID_Clear := TRUE, p_IconClass := p_IconClass_b4242c421856, p_DefaultCompactPromptID := p_DefaultCompactPromptID_b4242c421856, p_DefaultCompactPromptID_Clear := TRUE, p_Config := p_Config_b4242c421856, p_Config_Clear := TRUE, p_RuntimeActionConfiguration := p_RuntimeActionConfiguration_b4242c421856, p_RuntimeActionConfiguration_Clear := TRUE, p_MaxExecutionTimeMS := p_MaxExecutionTimeMS_b4242c421856, p_MaxExecutionTimeMS_Clear := TRUE, p_CreatedByAgentID := p_CreatedByAgentID_b4242c421856, p_CreatedByAgentID_Clear := TRUE);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Params (TaskID)
DO $mj$
DECLARE
  p_ID_67be3829f357 UUID;
  p_ActionID_67be3829f357 UUID;
  p_Name_67be3829f357 VARCHAR(255);
  p_DefaultValue_67be3829f357 TEXT;
  p_Type_67be3829f357 CHAR(10);
  p_ValueType_67be3829f357 VARCHAR(30);
  p_IsArray_67be3829f357 BOOLEAN;
  p_Description_67be3829f357 TEXT;
  p_IsRequired_67be3829f357 BOOLEAN;
  p_MediaModality_67be3829f357 VARCHAR(20);
  p_LogValue_67be3829f357 BOOLEAN;
BEGIN
  p_ID_67be3829f357 := '67BE3829-F357-4678-9F3E-AE6C9C4E1D3E';
  p_ActionID_67be3829f357 := 'B4242C42-1856-4D8D-A5A1-255202B11855';
  p_Name_67be3829f357 := 'TaskID';
  p_Type_67be3829f357 := 'Input';
  p_ValueType_67be3829f357 := 'Scalar';
  p_IsArray_67be3829f357 := FALSE;
  p_Description_67be3829f357 := 'The approval task whose decision is applied. The tasks app passes it when it runs the hook.';
  p_IsRequired_67be3829f357 := TRUE;
  p_LogValue_67be3829f357 := TRUE;
  p_ActionID_67be3829f357 := COALESCE((SELECT "ID" FROM ${mjSchema}."Action" WHERE "Name" = 'Apply Journal Entry Batch Task Decision' ORDER BY CASE WHEN "ID" = p_ActionID_67be3829f357 THEN 0 ELSE 1 END LIMIT 1), p_ActionID_67be3829f357);
  IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."ActionParam"
               WHERE "ID" = p_ID_67be3829f357
                  OR ("ActionID" = p_ActionID_67be3829f357 AND "Name" = p_Name_67be3829f357)) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionParam'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM ${mjSchema}."spCreateActionParam"(p_data := jsonb_build_object(
      'ID', p_ID_67be3829f357,
      'ActionID', p_ActionID_67be3829f357,
      'Name', p_Name_67be3829f357,
      'DefaultValue', p_DefaultValue_67be3829f357,
      'Type', p_Type_67be3829f357,
      'ValueType', p_ValueType_67be3829f357,
      'IsArray', p_IsArray_67be3829f357,
      'Description', p_Description_67be3829f357,
      'IsRequired', p_IsRequired_67be3829f357,
      'MediaModality', p_MediaModality_67be3829f357,
      'LogValue', p_LogValue_67be3829f357
    ));
    ELSE
      PERFORM ${mjSchema}."spCreateActionParam"(p_ID := p_ID_67be3829f357, p_ActionID := p_ActionID_67be3829f357, p_Name := p_Name_67be3829f357, p_DefaultValue := p_DefaultValue_67be3829f357, p_DefaultValue_Clear := TRUE, p_Type := p_Type_67be3829f357, p_ValueType := p_ValueType_67be3829f357, p_IsArray := p_IsArray_67be3829f357, p_Description := p_Description_67be3829f357, p_IsRequired := p_IsRequired_67be3829f357, p_MediaModality := p_MediaModality_67be3829f357, p_MediaModality_Clear := TRUE, p_LogValue := p_LogValue_67be3829f357);
    END IF;
  END IF;
END $mj$;

-- Save MJ: Action Params (Outcome)
DO $mj$
DECLARE
  p_ID_1c244c5e06f3 UUID;
  p_ActionID_1c244c5e06f3 UUID;
  p_Name_1c244c5e06f3 VARCHAR(255);
  p_DefaultValue_1c244c5e06f3 TEXT;
  p_Type_1c244c5e06f3 CHAR(10);
  p_ValueType_1c244c5e06f3 VARCHAR(30);
  p_IsArray_1c244c5e06f3 BOOLEAN;
  p_Description_1c244c5e06f3 TEXT;
  p_IsRequired_1c244c5e06f3 BOOLEAN;
  p_MediaModality_1c244c5e06f3 VARCHAR(20);
  p_LogValue_1c244c5e06f3 BOOLEAN;
BEGIN
  p_ID_1c244c5e06f3 := '1C244C5E-06F3-4A4E-8C4E-2FABF01D9C8A';
  p_ActionID_1c244c5e06f3 := 'B4242C42-1856-4D8D-A5A1-255202B11855';
  p_Name_1c244c5e06f3 := 'Outcome';
  p_Type_1c244c5e06f3 := 'Output';
  p_ValueType_1c244c5e06f3 := 'Scalar';
  p_IsArray_1c244c5e06f3 := FALSE;
  p_Description_1c244c5e06f3 := 'What happened to the batch: Approved, Cancelled, Refused, NotPending, NoDecision or NotABatchTask.';
  p_IsRequired_1c244c5e06f3 := FALSE;
  p_LogValue_1c244c5e06f3 := TRUE;
  p_ActionID_1c244c5e06f3 := COALESCE((SELECT "ID" FROM ${mjSchema}."Action" WHERE "Name" = 'Apply Journal Entry Batch Task Decision' ORDER BY CASE WHEN "ID" = p_ActionID_1c244c5e06f3 THEN 0 ELSE 1 END LIMIT 1), p_ActionID_1c244c5e06f3);
  IF NOT EXISTS (SELECT 1 FROM ${mjSchema}."ActionParam"
               WHERE "ID" = p_ID_1c244c5e06f3
                  OR ("ActionID" = p_ActionID_1c244c5e06f3 AND "Name" = p_Name_1c244c5e06f3)) THEN
    IF EXISTS (
      SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = '${mjSchema}' AND p.proname = 'spCreateActionParam'
         AND p.pronargs = 1 AND p.proargtypes[0] = 'jsonb'::regtype
    ) THEN
      PERFORM ${mjSchema}."spCreateActionParam"(p_data := jsonb_build_object(
      'ID', p_ID_1c244c5e06f3,
      'ActionID', p_ActionID_1c244c5e06f3,
      'Name', p_Name_1c244c5e06f3,
      'DefaultValue', p_DefaultValue_1c244c5e06f3,
      'Type', p_Type_1c244c5e06f3,
      'ValueType', p_ValueType_1c244c5e06f3,
      'IsArray', p_IsArray_1c244c5e06f3,
      'Description', p_Description_1c244c5e06f3,
      'IsRequired', p_IsRequired_1c244c5e06f3,
      'MediaModality', p_MediaModality_1c244c5e06f3,
      'LogValue', p_LogValue_1c244c5e06f3
    ));
    ELSE
      PERFORM ${mjSchema}."spCreateActionParam"(p_ID := p_ID_1c244c5e06f3, p_ActionID := p_ActionID_1c244c5e06f3, p_Name := p_Name_1c244c5e06f3, p_DefaultValue := p_DefaultValue_1c244c5e06f3, p_DefaultValue_Clear := TRUE, p_Type := p_Type_1c244c5e06f3, p_ValueType := p_ValueType_1c244c5e06f3, p_IsArray := p_IsArray_1c244c5e06f3, p_Description := p_Description_1c244c5e06f3, p_IsRequired := p_IsRequired_1c244c5e06f3, p_MediaModality := p_MediaModality_1c244c5e06f3, p_MediaModality_Clear := TRUE, p_LogValue := p_LogValue_1c244c5e06f3);
    END IF;
  END IF;
END $mj$;

-- Save MJ_BizApps_Tasks: Task Types (Journal Entry Batch Approval)
DO $mj$
DECLARE
  p_TaskTypeID UUID := 'E9F862A2-5154-49E1-BEC2-2120A3562768';
  p_HookActionID UUID := 'B4242C42-1856-4D8D-A5A1-255202B11855';
BEGIN
  p_HookActionID := COALESCE(
    (SELECT "ID" FROM ${mjSchema}."Action"
      WHERE "Name" = 'Apply Journal Entry Batch Task Decision'
      ORDER BY CASE WHEN "ID" = p_HookActionID THEN 0 ELSE 1 END
      LIMIT 1),
    p_HookActionID
  );

  IF NOT EXISTS (
    SELECT 1 FROM __mj_bizappstasks."TaskType"
     WHERE "ID" = p_TaskTypeID
        OR "Code" = 'ACCOUNTING_JE_BATCH_APPROVAL'
        OR "Name" = 'Journal Entry Batch Approval'
  ) THEN
    INSERT INTO __mj_bizappstasks."TaskType" (
      "ID",
      "Name",
      "Code",
      "Description",
      "IconClass",
      "DefaultPriority",
      "IsApproval",
      "IsActive",
      "OnCompleteActionID",
      "OnRejectActionID"
    )
    VALUES (
      p_TaskTypeID,
      'Journal Entry Batch Approval',
      'ACCOUNTING_JE_BATCH_APPROVAL',
      'CFO approval of a journal entry batch before it is sent to the ERP. Approving or rejecting the task approves or cancels the batch through the Accounting.ApplyJournalEntryBatchTaskDecision hook.',
      'fa-solid fa-stamp',
      'High',
      TRUE,
      TRUE,
      p_HookActionID,
      p_HookActionID
    );
  END IF;
END $mj$;
