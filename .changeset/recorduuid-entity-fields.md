---
"@mj-biz-apps/accounting-entities": minor
"@mj-biz-apps/accounting-server": minor
"@mj-biz-apps/accounting-ng": minor
---

Fix GL Account Link, Journal Entry and Finance Exception saves failing on SQL Server with "Column name or number of supplied values does not match table definition", and Journal Entry records failing to open with "Field LinkedRecordUUID does not exist" (#563). `V202612170200__v7.1.x__RecordUUID_EntityFields` registers the persisted computed `GLAccountLink.RecordUUID`, `JournalEntry.LinkedRecordUUID` and `FinanceException.SourceRecordUUID` columns as read-only entity fields and refreshes their views. It carries the full output of the pinned MJ 6.3.0-edge.4 CodeGen, so this schema's views, procedures, hierarchy functions, entity indexes and unique keys, generated classes, GraphQL types and forms are now in edge.4's shape. Join-name fields such as `Company` are typed `string | null`, and four check-constraint validators are generated. JournalEntry's reversal pointers are opted out of hierarchy generation. On PostgreSQL the base views never return these columns, so the counterpart only adds column comments, and the three fields read `null` there.
