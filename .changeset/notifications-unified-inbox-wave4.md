---
"@mj-biz-apps/accounting-core-entities-server": minor
"@mj-biz-apps/accounting-engine-base": minor
"@mj-biz-apps/accounting-ng": minor
---

Add Wave 4A Unified Inbox notifications for BizApps Accounting:

- Seed `Accounting: Finance Exception Raised` and `Accounting: ERP Sync / Dispatch Failed` notification types in `metadata/notification-types/` (keeping JE Batch approvals delegated exclusively to `bizapps-tasks`).
- Route Finance Exception Raised notifications (strictly excluding `SourceCreatedByUserID` per `FinanceExceptionClearPolicy`), post-clear `ActionCompletedAt` sync (guarded for Edge 10+ schemas), and ERP Sync / Batch Dispatch failure alerts through `@memberjunction/notifications` (`NotificationEngine`).
- Register `JournalEntryBatchApprovalDetailPlugin` in `MJGlobal.Instance.ClassFactory` under `'MJ_BizApps_Accounting: Journal Entry Batches'` via a `StampClassName('BaseTaskApprovalDetailPlugin')` anchor and bootstrap it from `@mj-biz-apps/accounting-ng`.
