---
"@mj-biz-apps/accounting-entities": minor
---

Fix SQL Server `Msg 10609` filtered-index creation failure in `V202612081400__v6.3.x__RecordAccess_Slice7_Accounting` (and its PostgreSQL twin) by filtering on the non-computed `*EntityID` columns instead of persisted computed `*RecordUUID` columns, and remove the duplicate `AccountingCompanyProfile.ParentAccountingCompanyID` hierarchy entry from `.entity-field-hierarchy-configurations.json` (superseded by `.record-access-hierarchy.json`).
