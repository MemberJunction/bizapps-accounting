-- Month-end readiness from the finance exception list.
-- One row per company and month (the first day of the ExceptionDate's month) that has any
-- exception. A month is ready to close when it has no Open exceptions: IsReadyToClose = true,
-- or no row at all.
SELECT
    fe."CompanyID",
    fe."Company",
    DATE_TRUNC('month', fe."ExceptionDate")::date AS "ExceptionMonth",
    CAST(SUM(CASE WHEN fe."Status" = 'Open' THEN 1 ELSE 0 END) AS INTEGER) AS "OpenCount",
    SUM(CASE WHEN fe."Status" = 'Open' THEN COALESCE(fe."Amount", 0) ELSE 0 END) AS "OpenAmount",
    CAST(SUM(CASE WHEN fe."Status" <> 'Open' THEN 1 ELSE 0 END) AS INTEGER) AS "ClearedCount",
    CASE WHEN SUM(CASE WHEN fe."Status" = 'Open' THEN 1 ELSE 0 END) = 0 THEN TRUE ELSE FALSE END AS "IsReadyToClose"
FROM __mj_bizappsaccounting."vwFinanceExceptions" fe
GROUP BY
    fe."CompanyID",
    fe."Company",
    DATE_TRUNC('month', fe."ExceptionDate")::date
ORDER BY
    "ExceptionMonth" DESC,
    fe."Company";
