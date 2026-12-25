---
"@mj-biz-apps/accounting-engine-base": patch
"@mj-biz-apps/accounting-entities": patch
---

Add exact `Decimal.js` money/rate/calendar primitives, ASC 606 revenue recognition engine, ASC 842 lease PV and amortization engine, and FX revaluation engine, and harden `checkDraftBalance` and `JournalEntryEntity.Validate()` against IEEE-754 floating-point drift.
