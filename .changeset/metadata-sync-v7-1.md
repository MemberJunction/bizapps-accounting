---
"@mj-biz-apps/accounting-entities": minor
---

Ship the v7.1 metadata to hosts: `V202612170300__v7.1.x__Metadata_Sync` marks JournalEntry's `ReversesJournalEntryID` and `ReversedByJournalEntryID` as not hierarchies (the opt-out added to `metadata/` with #563), so hosts that run CodeGen do not add Root/Path/Depth columns to `vwJournalEntries`.
