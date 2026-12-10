---
"@mj-biz-apps/accounting-server": minor
---

Distill MJ 6.3 edge-only migration (`V202612081400__v6.3.x__RecordAccess_Slice7_Accounting`) into a single consolidated migration pair (`V202612170000__v7.0.x__MJ_6_3_Consolidated_Edge.sql` / `.pg.sql`) stamped +1 week after the latest `lts/6.2` migration (`V202612092330__v1.1.x__Metadata_Sync.sql`), port the band-aware timestamp watermark to `changes.yml`, and add the hardened `prepare-metadata-sync.yml` workflow.
