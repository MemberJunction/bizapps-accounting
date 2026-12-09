---
'@mj-biz-apps/accounting-ng': patch
---

Overview: the journal entry volume chart counts every month in its 14-month window

The chart fetched up to 1,500 entries and grouped them in the browser, so a ledger posting more than about 107 entries a month lost its oldest months and the "total entries" badge under-reported. It now asks the database for one count per month in a single read, so every month is counted whatever the volume, and a failed count shows an error in place of the chart instead of a misleading one.
