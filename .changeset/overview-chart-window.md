---
'@mj-biz-apps/accounting-ng': patch
---

Overview: count the volume chart's months in one read

The journal entry volume chart read one count per month, up to 24 reads, each scanning the journal entries. It now asks for every month's count in a single read with one aggregate per month, so the table is scanned once. A failed, refused or malformed month count shows an error instead of a quiet month.
