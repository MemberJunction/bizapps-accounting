-- Every decision recorded on a Journal Entry Batch approval task, newest first: the CFO's
-- monthly list of batch approval and rejection decisions alongside each decider's MJ roles
-- (golive #354 / #320 §3). DecidedMonth is the first day of the month the decision was made in,
-- in UTC; filter on it (and/or DeciderRoles) for one month's list of Senior Finance (AR) or
-- delegate decisions.
SELECT
    DATE_TRUNC('month', COALESCE(td."DecidedAt", td."__mj_CreatedAt") AT TIME ZONE 'UTC')::date AS "DecidedMonth",
    b."CompanyID",
    b."Company",
    b."ID" AS "JournalEntryBatchID",
    b."JournalEntryBatchNumber",
    b."PostingDate",
    b."Status" AS "BatchStatus",
    b."TotalEntries",
    b."TotalDebits",
    b."TotalCredits",
    b."ApprovalTaskID" AS "TaskID",
    td."ID" AS "TaskDecisionID",
    tdo."Code" AS "OutcomeCode",
    tdo."Name" AS "OutcomeName",
    COALESCE(td."DecidedAt", td."__mj_CreatedAt") AS "DecidedAt",
    td."DecidedByPersonID",
    p."DisplayName" AS "DecidedByPerson",
    u."ID" AS "DecidedByUserID",
    u."Name" AS "DecidedByUser",
    roles."DeciderRoles",
    td."DecisionNotes",
    b."BatchedByUserID",
    b."BatchedByUser"
FROM __mj_bizappsaccounting."vwJournalEntryBatches" b
INNER JOIN __mj_bizappstasks."TaskDecision" td
    ON td."TaskID" = b."ApprovalTaskID"
INNER JOIN __mj_bizappstasks."TaskDecisionOutcome" tdo
    ON tdo."ID" = td."OutcomeID"
LEFT JOIN __mj_bizappscommon."Person" p
    ON p."ID" = td."DecidedByPersonID"
LEFT JOIN __mj."User" u
    ON u."ID" = p."LinkedUserID"
LEFT JOIN LATERAL (
    SELECT STRING_AGG(r."Name", ', ' ORDER BY r."Name") AS "DeciderRoles"
    FROM __mj."UserRole" ur
    INNER JOIN __mj."Role" r
        ON r."ID" = ur."RoleID"
    WHERE ur."UserID" = u."ID"
) roles ON TRUE
WHERE b."ApprovalTaskID" IS NOT NULL
ORDER BY
    COALESCE(td."DecidedAt", td."__mj_CreatedAt") DESC;
