---
'@mj-biz-apps/accounting-ng': patch
---

Batches screen and Build Batch dialog: date range, filters, sorting, export and entry detail

The Journal Entry Batches list read the newest 500 batches and filtered them in the browser, so a site with more than 500 could not see the rest. It now reads a posting-date range (the last 90 days by default, both ends editable), and always lists Pending, Approved and Failed batches whatever their date. Added a company filter, sortable column headers and a CSV export of the batches listed. Dates read mm/dd/yyyy, ERPs read by name, and a failed read is reported instead of ignored.

The Build Batch dialog is wider, offers only the companies with pending entries, and lists entries only after a company is chosen. Each pending entry shows its source record as a link, and opens to its lines with account, dimension values, debit, credit and net. The list sorts by any column and exports to CSV, one row per entry or one row per line. "Preview summary entry" shows the summary journal entry the selected entries would post (account, dimension values, debit, credit, net and totals), netted by the function the build runs, with its own export. An optional "Effective date from" joins the existing cutoff (now "Effective date to"), each with a clear button. An "Entry types" dropdown of checkboxes replaces "Exclude subscription revenue recognition": it offers only the types with pending entries the batch could take, with revenue recognition and opening balances unticked to start, and reads "All types" with nothing to choose until a company is chosen. The source column shows the record's number alone, here and on the batch form. The warning that an unselected entry is older than a selected one was removed. Ticking an entry no longer redraws the list.

Wording on the screen, the dialog and the Reject, Archive, Cancel and retry dialogs was revised: sentence case, "entries", "ERP", and the retry dialog's back-out button reads "Don't retry".
