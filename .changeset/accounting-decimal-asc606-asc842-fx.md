---
"@mj-biz-apps/accounting-engine-base": patch
"@mj-biz-apps/accounting-entities": patch
---

Add exact `Decimal.js` money/rate/calendar primitives, ASC 606 revenue recognition engine, ASC 842 lease PV and amortization engine, and FX revaluation engine. Harden `checkDraftBalance` and `JournalEntryEntity.Validate()` against IEEE-754 floating-point drift while preserving SQL Server `ROUND_HALF_UP` cent rounding. Default ASC 842 and FX draft builders to seeded `JournalEntryType` codes (`Adjustment`, `PeriodEndAccrual`, `FXRevaluation`), with optional overrides for consumer-seeded codes (BA-D29). Emit `DECIMAL(18,2)`-storable FX drafts for 3-decimal functional currencies (e.g., KWD/BHD/OMR) and guard ASC 606/842 draft builders against `scale > 2`.
