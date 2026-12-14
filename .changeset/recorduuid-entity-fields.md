---
"@mj-biz-apps/accounting-entities": patch
---

Fix GL Account Link, Journal Entry and Finance Exception saves failing on SQL Server with "Column name or number of supplied values does not match table definition", and Journal Entry records failing to open with "Field LinkedRecordUUID does not exist" (#563). `V202612170200__v7.0.x__RecordUUID_EntityFields` registers the persisted computed `GLAccountLink.RecordUUID`, `JournalEntry.LinkedRecordUUID` and `FinanceException.SourceRecordUUID` columns as read-only entity fields, refreshes their views, and adds the fields to the generated entity classes and GraphQL types. On PostgreSQL the base views never return these columns, so the counterpart only adds column comments.
