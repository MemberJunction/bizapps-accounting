---
"@mj-biz-apps/accounting-ng": minor
---

Rebuild the Journal Entry Batch record form around the journal entry it posts.

- **Header.** Batch number, status and company, with posting date, the date it posted, amount, entry count, target system and ERP reference, and a line for the latest thing that happened to the batch. The header was registered on a slot the form never mounts, so it did not show; it does now.
- **Actions on the batch.** Dispatch, Retry, Approve, Reject, Archive and Cancel sit in the header, each shown to the users the Batches screen shows it to, through the same reason dialog and the same ERP check on a retry. The form reads the batch again after each one. "All Batches" opens the Batches screen.
- **Summary journal entry.** The summary entry's lines with a column per dimension, computed totals and a balance check. Picking a line narrows the source entries to the ones netted into it.
- **Source entries.** Paged and searchable, with each entry's source record. A row opens to its lines: account, dimensions, debit, credit and net. A source record with no name of its own is labelled by its parent's.
- **Timeline.** Each step the batch went through, from its own timestamp and user, with the record's remaining fields under it.
- **Tables.** Every column sorts, and each table exports all of its rows to CSV, not only the page shown; the source entries export by entry or by line.

The fixed "Passed / Online / Optimal" indicators are gone, along with the generated field sections and related-entries grid the form's own sections replace.

The source label is shared with the Batches screen's batch detail, so a source record with no name of its own reads by its parent's there too. `JournalEntryBatchOverviewPanel` and `JournalEntryBatchOverviewComponent` are no longer exported: the journal panel replaces them.
