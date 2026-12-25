---
"@mj-biz-apps/accounting-core-entities-server": patch
---

Save `GLPosted` journal entry status flips sequentially in `markJournalEntriesGLPosted` so a failed save on one entry cannot nest into savepoints on the shared provider and roll back earlier entries already reported posted (#539).
