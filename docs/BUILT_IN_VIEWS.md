# BizApps Accounting — Built-In Data Explorer Views

**BizApps Accounting** ships five Layer 2 built-in `MJ: User Views` out of the box so controllers, accountants, and CFOs have immediate Chart of Accounts tree navigation, 3-tier ERP posting batch drill-down, monthly journal posting volume heatmaps, month-end close finance exception triage, and tax jurisdiction nexus governance.

These views live in `metadata/user-views/.builtin-views.json` with 1:1 `UI`-role view grants in `metadata/resource-permissions/.builtin-views-permissions.json`, owned by the platform `System` user (`not.set@nowhere.com`), marked `IsShared = true`, `IsDefault = false`, and `ApprovalStatus = "Approved"`.

> **3-Layer Architecture & Authoring Standard:** See [`guides/BUILT_IN_VIEWS_GUIDE.md`](https://github.com/MemberJunction/MJ/blob/next/guides/BUILT_IN_VIEWS_GUIDE.md) in `MemberJunction/MJ` for the platform-wide Layer 1 / Layer 2 / Layer 3 placement rules, schema validation contract, and security model.

---

## Domain Workflows Covered

1. **Chart of Accounts Navigation (`Hierarchy` + Recursive `Grid`)**: Browse active GL accounts in a left-to-right card hierarchy tree color-coded by `AccountType` (`Asset`, `Liability`, `Equity`, `Revenue`, `Expense`), or switch to Grid to expand recursive `ParentGLAccountID` sub-accounts alongside `Journal Entry Lines` and `GL Account Links`.
2. **Multi-ERP Batch Control (`Grid` 3-Tier Master-Detail)**: Monitor posting batches across `Pending`, `Approved`, `Sent`, `Posted`, `Failed`, `Cancelled`, and `Archived` stages with sticky debit/credit totals; expand any batch to view the live `Batch Journal` form panel, `Dispatch Summary`, and nested `Member Journal Entries → Journal Entry Lines`.
3. **Subledger Posting Analytics (`Pivot` Heatmap + `Grid` Master-Detail)**: Analyze `Company → EntryType × Month` posting volume, entry counts, and line counts with `warm-heat` shading, and drill into `Grid` rows displaying anomaly risk badges and live `Lifecycle & Posting` / `Lines (Formatted)` form panels.
4. **Month-End Close Exception Triage (`Kanban`)**: Triage `Finance Exceptions` across `Open`, `Reviewed`, and `Corrected` lanes grouped by `Company` swimlanes with summed dollar exposure chips per column.
5. **Tax Jurisdiction & Nexus Compliance (`Grid` + `Hierarchy`)**: Inspect active tax jurisdictions with recursive `ParentTaxJurisdictionID` sub-jurisdictions, `Tax Rates`, `Company Tax Nexus`, and accrued `Tax Liabilities`, with one-click switch to the `Hierarchy` tree.

---

## Built-In Views Catalog

| # | View Name | Entity | Modality | Features Enabled | Business Question Answered | Stable View ID |
|---|---|---|---|---|---|---|
| 1 | **GL Accounts — Chart of Accounts Hierarchy** | `MJ_BizApps_Accounting: GL Accounts` | `Hierarchy` | Active filter, left-to-right `ParentGLAccountID` tree color-coded by `AccountType` with search & depth=3, plus `Grid` Master-Detail (`self-hierarchy`, `Journal Entry Lines`, `GL Account Links`) | How is our multi-entity Chart of Accounts structured, and which journal lines and business roles map to each account? | `3B525983-712A-40A1-BC5F-055C2A5732DA` |
| 2 | **Journal Entry Batches — ERP Dispatch Console** | `MJ_BizApps_Accounting: Journal Entry Batches` | `Grid` | Sticky batch/entry/debit/credit totals, stage badges, 3-tier Tabbed Master-Detail (Form Contribution `Batch Journal`, `Dispatch Summary`, and `Member Journal Entries → Journal Entry Lines`) | Which ERP posting batches are pending approval, dispatched, posted, or failed, and what journal lines compose each batch? | `D7D5074D-FAFD-4519-8BE8-C14A8D7E38A5` |
| 3 | **Journal Entries — Monthly Posting Volume** | `MJ_BizApps_Accounting: Journal Entries` | `Pivot` | `Company → EntryType × EffectiveDate (month)` Pivot with `warm-heat` heatmap, `dots` icons, subtotals, grand totals, plus `Grid` Master-Detail with anomaly risk badges and Form Contributions (`Lifecycle & Posting`, `Lines (Formatted)`) | How does monthly debit volume and entry count vary by legal entity and journal entry type, and are any entries flagged for anomaly risk? | `D9A71F01-F993-4F6C-AE40-0D881A1E5AB9` |
| 4 | **Finance Exceptions — Close Readiness Triage** | `MJ_BizApps_Accounting: Finance Exceptions` | `Kanban` | `Status` columns (`Open → Reviewed → Corrected`) across `Company` swimlanes with summed `Amount` chips, plus curated `Grid` with sticky exposure totals | Which close-blocking finance exceptions remain open across each legal entity, and what is their total dollar exposure? | `B8CF5448-7085-407F-8B93-2D66C3BC0EF0` |
| 5 | **Tax Jurisdictions — Hierarchy & Nexus Console** | `MJ_BizApps_Accounting: Tax Jurisdictions` | `Grid` | Active filter, Tabbed Master-Detail (`Jurisdiction Summary`, recursive `self-hierarchy` on `ParentTaxJurisdictionID`, `Tax Rates`, `Company Tax Nexus`, `Tax Liabilities`) + pre-configured `Hierarchy` tree | Where does each legal entity hold tax nexus, what rates are effective, and what liabilities are accrued per jurisdiction? | `552BE932-8EBA-49AA-887F-2648AC1DBF70` |

### Stable Deep-Link Pattern

Every view carries a deterministic uppercase UUID for bookmarkable deep links in Data Explorer, close-readiness runbooks, and executive dashboards:

```text
/app/data-explorer/Data?entity=MJ_BizApps_Accounting%3A%20GL%20Accounts&viewId=3B525983-712A-40A1-BC5F-055C2A5732DA
/app/data-explorer/Data?entity=MJ_BizApps_Accounting%3A%20Journal%20Entry%20Batches&viewId=D7D5074D-FAFD-4519-8BE8-C14A8D7E38A5
/app/data-explorer/Data?entity=MJ_BizApps_Accounting%3A%20Journal%20Entries&viewId=D9A71F01-F993-4F6C-AE40-0D881A1E5AB9
/app/data-explorer/Data?entity=MJ_BizApps_Accounting%3A%20Finance%20Exceptions&viewId=B8CF5448-7085-407F-8B93-2D66C3BC0EF0
/app/data-explorer/Data?entity=MJ_BizApps_Accounting%3A%20Tax%20Jurisdictions&viewId=552BE932-8EBA-49AA-887F-2648AC1DBF70
```

---

## Security & Administrator Governance

Sharing built-in views with the `UI` role (`PermissionLevel = View`) **never** bypasses Accounting Entity Permissions, company-scoped Row-Level Security (RLS), Separation of Duties (SoD) controls, or Field-Level Security (FLS). Kanban drag-and-drop mutation is explicitly disabled (`allowCardDrag: false`) so status transitions always follow audited Accounting workflows.

Administrators (`User.Type = 'Owner'`) manage built-in views directly inside MJ Explorer:

- **Turn Off Globally:** Open **Data Explorer → Configure View → Properties** (or edit the `MJ: User Views` record) and set **`IsShared = false`** to hide a view immediately for all non-owner users without deleting its record.
- **Restrict to Specific Roles:** Open **Configure View → Sharing** (`MJ: Resource Permissions`), remove the `UI` role `View` grant, and grant `View` only to Accounting / Controller / CFO roles.
- **Customize Safely (`Save As`):** Open any built-in view and click **Save As** to save a team-owned variant with custom filters, columns, or Master-Detail panels, then optionally set `IsShared = false` on the built-in original.
