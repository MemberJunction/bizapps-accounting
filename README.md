<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://github.com/MemberJunction/MJ/raw/main/MJ_logo_dark.png">
    <source media="(prefers-color-scheme: light)" srcset="https://github.com/MemberJunction/MJ/raw/main/MJ_logo.webp">
    <img alt="MemberJunction" src="https://github.com/MemberJunction/MJ/raw/main/MJ_logo.webp" width="220">
  </picture>
</p>

<h1 align="center">BizApps Accounting</h1>

<p align="center">
  <strong>Multi-entity AR subsidiary ledger, immutable journal-entry primitives, CFO approval gates &amp; multi-ERP batch dispatch for <a href="https://github.com/MemberJunction/MJ">MemberJunction</a></strong>
</p>

<p align="center">
  <a href="#visual-tour-international-cheese-federation-showcase">Visual Tour</a> &middot;
  <a href="docs/BUILT_IN_VIEWS.md">Built-In Views</a> &middot;
  <a href="docs/SHOWCASE_GUIDE.md">Showcase Guide</a> &middot;
  <a href="#what-this-is--and-is-not">Scope</a> &middot;
  <a href="#architecture">Architecture</a> &middot;
  <a href="#installation">Install</a> &middot;
  <a href="#using-bizapps-accounting-from-another-app">Integration</a> &middot;
  <a href="#testing--showcase-quickstart">Testing</a>
</p>

<p align="center">
  <img alt="MJ Version" src="https://img.shields.io/badge/MemberJunction-6.3%2B-blue?style=flat-square" />
  <img alt="Angular" src="https://img.shields.io/badge/Angular-21-DD0031?style=flat-square&logo=angular&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&logo=typescript&logoColor=white" />
  <img alt="SQL Server" src="https://img.shields.io/badge/SQL%20Server-2019%2B-CC2927?style=flat-square&logo=microsoftsqlserver&logoColor=white" />
  <img alt="PostgreSQL" src="https://img.shields.io/badge/PostgreSQL-17-336791?style=flat-square&logo=postgresql&logoColor=white" />
  <a href="./LICENSE"><img alt="License: BUSL-1.1" src="https://img.shields.io/badge/License-BUSL--1.1-green?style=flat-square" /></a>
</p>

<p align="center">
  <a href="docs/SHOWCASE_GUIDE.md">
    <img src="docs/images/readme/01-accounting-overview.png" alt="BizApps Accounting Overview — Multi-Entity Subledger Health, ERP Batch Stages & 6-Month Posting Volume" width="100%" />
  </a>
</p>

---

Every back-office application eventually grows the same accounting primitives — a chart of accounts, balanced multi-currency journal entries, analytical dimension tags, CFO separation-of-duties approvals, and summarized batching into an external ERP. **BizApps Accounting** ships those primitives once as a **MemberJunction Open App**, giving every upstream application ([BizApps Orders](https://github.com/MemberJunction/bizapps-orders), [BizApps FP&amp;A](https://github.com/MemberJunction/bizapps-fpna), Contracts, Payroll, Expenses) one audit-grade subsidiary ledger instead of reinventing accounting logic.

Your ERP (**Microsoft Dynamics 365 Business Central**, **Oracle NetSuite**, **QuickBooks Online**, **Sage**) stays the general ledger of record. BizApps Accounting enforces **correct-by-construction double-entry invariants at the database layer**, routes manual JEs and batches through **CFO separation-of-duties approval gates**, and dispatches **one netted summary journal entry per approved batch, per legal entity**.

> **Explore the full interactive walkthrough:** Read the public **[International Cheese Federation (More Cheese) Showcase Guide (`docs/SHOWCASE_GUIDE.md`)](docs/SHOWCASE_GUIDE.md)** for a complete multi-entity walkthrough across 3 legal entities (`ICF-HQ` USD / Business Central, `ICF-EU` EUR / NetSuite, `ICF-LAB` USD / QuickBooks), persona security tests, and live Chief of Staff AI close-readiness prompts.
>
> **Single source of truth for design:** [`plans/bizapps-accounting-master.md`](plans/bizapps-accounting-master.md) — decisions D1–D25 and BA-D26 onward.

---

## Why Teams Adopt BizApps Accounting

- **Correct by construction — enforced in SQL, not hope:** Database-level triggers and CHECK constraints guarantee `SUM(Debits) = SUM(Credits)` on lock, single-company GL alignment, single-sided positive lines, original-currency coherence, and permanent immutability after batch approval (pen, not pencil — corrections are linked reversals).
- **Multi-entity, multi-ERP out of the box:** Run Business Central, NetSuite, and QuickBooks simultaneously across separate legal entities (`AccountingCompanyProfile` IsA `__mj.Company`), each with its own functional currency, chart of accounts, tax nexus snapshots, `BooksClosedThroughDate`, and `PostingStartDate` cutoffs.
- **Role-based GL resolution with zero hardcoded account IDs:** Upstream apps ask for a business role (`AR`, `Sales`, `Deferred Revenue`, `Sales Discounts`, `Customer Deposits`) and `AccountingEngineBase` resolves `Product -> ProductCategory -> Company Default` date-effectively.
- **Strict Separation of Duties (SoD):** Manual journal entries above a company's threshold (or touching control accounts) and every ERP posting batch route through [`bizapps-tasks`](https://github.com/MemberJunction/bizapps-tasks) approval tasks. Creators can never approve their own entries or clear their own finance exceptions.
- **AI Chief of Staff Close-Readiness Copilot:** Native MemberJunction AI skill gives CFOs and controllers real-time, grounded close-readiness briefings across open finance exceptions, pending/approved/failed ERP batches, anomaly-flagged journal entries, and accrued tax liabilities.

---

## Visual Tour: International Cheese Federation Showcase

All screenshots below are captured live at HiDPI (`1440x900 @2x`, zero console errors) from our self-contained **More Cheese / International Cheese Federation (ICF)** showcase seed (`pnpm run seed:showcase`). See [`docs/SHOWCASE_GUIDE.md`](docs/SHOWCASE_GUIDE.md) for the full narrative and [`docs/README_SCREENSHOTS_PLAYBOOK.md`](docs/README_SCREENSHOTS_PLAYBOOK.md) to refresh visuals anytime.

### 1. Multi-ERP Batch Control Center
Monitor every posting batch across `Pending`, `Approved`, `Sent`, `Posted`, `Failed`, `Cancelled`, and `Archived` stages. Approve or reject pending batches with CFO separation of duties, retry ERP period-lock failures, and dispatch all approved batches in one click.

![Journal Entry Batches — Multi-ERP Stage Control Center](docs/images/readme/02-journal-entry-batches.png)

### 2. Live Build Batch & Netting Preview
Preview eligible `Pending` journal entries before locking them into a batch — filter by legal entity, target ERP, and effective-date cutoff, optionally exclude forward-dated subscription revenue recognition until month-end, and see held-back pre-cutover entries flagged immediately.

![Build Batch Modal — Live Pending JE Candidate Selection & Netting Preview](docs/images/readme/03-build-batch-preview-modal.png)

### 3. Period & Cutover Controls (`BooksClosedThroughDate` & `PostingStartDate`)
Because the external ERP owns accounting periods, BizApps Accounting keeps date discipline simple and airtight: close a month once the ERP closes it (`BooksClosedThroughDate` blocks any batch posting on or before that date) and guard historical migrations with `PostingStartDate` (automatically holding back pre-cutover entries).

![Periods & Month Close — Books Closed Through & Posting Start Date Cutoffs](docs/images/readme/04-periods-month-close.png)

### 4. Consolidated Batch Detail & Summary Journal Entry
Inspect any posting batch's balanced debit/credit composition, ERP bridge transmission pipeline, drillable member journal entries, and the single netted `JournalEntryBatchSummary` ready for ERP dispatch.

![ERP Posting Batch Detail — Consolidated Summary JE & Member Entries](docs/images/readme/05-batch-detail-and-summary-je.png)

### 5. Balanced Multi-Line Journal Entry Detail
Drill straight from any batch or upstream origin record (`LinkedEntityID` / `LinkedRecordID`) into the balanced journal entry with full line detail, analytical dimensions (`PROGRAM`, `REGION`), original-currency FX metadata, and immutable audit trail.

![Balanced Journal Entry Detail — Multi-Line Debits, Credits & Audit Trail](docs/images/readme/06-journal-entry-detail-form.png)

### 6. Chief of Staff AI Accounting & Close-Readiness Copilot
Ask MemberJunction's Chief of Staff for an executive close-readiness briefing — powered by the Accounting AI Skill (`Get Records` / `Get Record` live grounding) with zero mutations and full citation of open finance exceptions, failed NetSuite batches, high-risk anomaly JEs, and upcoming tax liabilities.

![Chief of Staff AI Accounting Copilot — Grounded ICF Close-Readiness Briefing](docs/images/readme/07-chief-of-staff-accounting-copilot.png)

---

## Architecture

```mermaid
flowchart LR
    UP["Upstream Apps (Orders, Contracts, FP&A)"] -->|CreateJournalEntry Remote Op| ENG["AccountingEngine & CoreEntitiesServer"]
    ENG --> DB["__mj_BizAppsAccounting Schema (Balance & Immutability Triggers)"]
    ENG -->|Role-based GLAccountLink| COA["GLAccount & Analytical Dimensions"]
    DB -->|BuildJournalEntryBatch| BATCH["JournalEntryBatch & Netted Summary JE"]
    BATCH -->|ApprovalTaskID| TASKS["BizApps Tasks (CFO Separation of Duties)"]
    TASKS -->|Approved| ERP["External ERP Dispatch (Business Central, NetSuite, QuickBooks)"]
    DB -->|Live Read Tools| COS["Chief of Staff AI Accounting Skill"]
```

---

## What This Is — and Is Not

| This IS | This is NOT |
|---|---|
| AR subsidiary ledger of record across multiple legal entities | A full general ledger |
| Journal-entry primitives: balanced, single-company, immutable-once-batched, dimension-tagged | A trial-balance / P&L / balance-sheet generator |
| Role-based GL account resolution (`GLAccountRole` + polymorphic `GLAccountLink`) | A period/close engine — **the ERP owns periods** (D2) |
| Per-company batch -> CFO approval -> one netted summary JE dispatched to the ERP | A tax engine — calculation is delegated to a third-party provider; tax tables store snapshots (D17) |
| Staging ledger for forward-dated revenue-recognition JEs written at booking (D15) | An FX calculator — realized/unrealized FX is computed upstream; lines preserve original-currency detail (D16) |

---

## Installation

BizApps Accounting is a [MemberJunction Open App](https://github.com/MemberJunction/MJ/tree/main/packages/OpenApp). Install it into any MJ environment using the [MJ CLI](https://github.com/MemberJunction/MJ/tree/main/packages/MJCLI):

```bash
mj app install https://github.com/MemberJunction/bizapps-accounting
```

The CLI resolves dependencies automatically — installing [BizApps Common](https://github.com/MemberJunction/bizapps-common) and [BizApps Tasks](https://github.com/MemberJunction/bizapps-tasks) first. `Currency` and `CurrencySpotRate` are owned by this app.

### Managing an Installed App

```bash
mj app info mj-bizapps-accounting     # Show details and version
mj app upgrade mj-bizapps-accounting  # Upgrade to latest release
mj app disable mj-bizapps-accounting  # Temporarily disable
mj app enable mj-bizapps-accounting   # Re-enable
mj app remove mj-bizapps-accounting   # Uninstall (--keep-data to preserve schema)
```

---

## What You Get

### Database (`__mj_BizAppsAccounting` schema)

| Area | Tables | Purpose |
|---|---|---|
| **Chart of Accounts** | `GLAccount` | Company-owned COA hierarchy; ERP account identity lives directly here (`ExternalSystem` + `ExternalAccountID`) |
| **Account Routing** | `GLAccountRole`, `GLAccountLink`, `GLAccountLinkDimension` | Maps functional roles (`AR`, `Sales`, `Deferred Revenue`, `Sales Discounts`, ...) polymorphically and date-effectively to Product -> ProductCategory -> Company defaults |
| **Company Profile** | `AccountingCompanyProfile` | IsA Disjoint child of `__mj.Company` — functional currency, fiscal year, `BooksClosedThroughDate`, `PostingStartDate`, approval thresholds & CFO seat |
| **Currency** | `Currency`, `CurrencySpotRate` | ISO-4217 catalog and spot-rate history |
| **Journal Entries** | `JournalEntry`, `JournalEntryLine`, `JournalEntryLineDimension`, `JournalEntrySequence`, `JournalEntryType` | Balanced single-company JEs (`Pending -> Batched -> GLPosted`), gap-free per-company numbering, polymorphic origin (`LinkedEntityID`/`LinkedRecordID`), extensible type catalog |
| **Batching** | `JournalEntryBatch`, `JournalEntryBatchSequence` | Single-company ERP posting batches with accountant-set `PostingDate` and one aggregated `JournalEntryBatchSummary` JE |
| **Dimensions** | `Dimension`, `DimensionValue` | First-class analytical tags (`PROGRAM`, `REGION`, `Department`, ...) preserved through batch netting to the ERP |
| **Tax Snapshots** | `TaxAuthority`, `TaxJurisdiction`, `TaxRate`, `TaxLiability`, `CompanyTaxNexus` | Accrued tax snapshots returned by external tax providers |
| **Intercompany** | `IntercompanyAccountMatch`, `IntercompanyAccountMatchDimension` | Per company-pair Due To / Due From account & dimension pairs |
| **Finance Exceptions** | `FinanceExceptionType`, `FinanceException` | Review queue cleared with separation of duties before close |
| **Engine Extensions** | `AccountingEngineExtension` | Extensible server-side pipeline hooks around accounting operations |

### TypeScript Packages

| Package | NPM Name | Role |
|---|---|---|
| **Entities** | `@mj-biz-apps/accounting-entities` | Strongly-typed entity classes with Zod validation |
| **Actions** | `@mj-biz-apps/accounting-actions` | Server-side action handlers |
| **Server** | `@mj-biz-apps/accounting-server` | GraphQL resolvers, Remote Operations & server bootstrap |
| **Angular** | `@mj-biz-apps/accounting-ng` | Accounting Overview, Batches, Periods & custom form panels |
| **Engine Base** | `@mj-biz-apps/accounting-engine-base` | Shared `AccountingEngineBase` cached lookups & GL role resolution |
| **Core Entities Server** | `@mj-biz-apps/accounting-core-entities-server` | Lifecycle hooks, `JournalEntryEntityServer`, approval gates & batch engine |

---

## Key Invariants (Enforced at the Database Level)

| Invariant | Mechanism |
|---|---|
| **Balanced JEs** (`SUM(Debits) = SUM(Credits)` on lock) | `trg_JournalEntry_BalancedOnLock` + `trg_JEL_RecheckParentBalance` |
| **Single-company JEs** (every line's GL account matches header company) | DB trigger |
| **Two-tier immutability** (preliminary lock in `Pending` batch; permanent lock from `Approved` onward) | `trg_JournalEntry_Immutability` (DELETE blocked; sanctioned unlock path only) |
| **One side per line** (positive debit OR positive credit, never both) | CHECK constraint |
| **Origin & FX coherence** (`LinkedEntityID`/`LinkedRecordID` and original-currency fields move together) | CHECK constraints |

---

## JE Lifecycle & Batching

```mermaid
stateDiagram-v2
    [*] --> Pending: upstream event books JE (incl. forward-dated rev-rec)
    Pending --> Batched: swept into single-company batch
    Batched --> Pending: batch rejected or cancelled while Pending
    Batched --> GLPosted: batch approved, dispatched & ERP acknowledged
```

---

## Using BizApps Accounting from Another App

Upstream apps emit balanced journal entries through the transactional **`Accounting.CreateJournalEntry`** / **`Accounting.CreateJournalEntries`** Remote Operations — never client-side multi-save choreography.

```json
{
  "dependencies": {
    "mj-bizapps-accounting": {
      "version": ">=0.1.0",
      "repository": "https://github.com/MemberJunction/bizapps-accounting"
    }
  }
}
```

Resolve GL accounts by functional role via `AccountingEngineBase.ResolveLinkedAccount` (Product -> ProductCategory -> Company default), and populate `LinkedEntityID` + `LinkedRecordID` for full drill-through auditability.

---

## Testing & Showcase Quickstart

```bash
# 1. Install & build
pnpm install
pnpm run build

# 2. Run all package unit, DOM & type tests (CI suite)
pnpm run test

# 3. Seed the self-contained More Cheese (ICF) multi-entity showcase (idempotent)
pnpm run seed:showcase

# 4. Run live end-to-end CRUD, CFO SoD, multi-persona GraphQL auth & Chief of Staff AI tests
pnpm run test:integration:live

# 5. Refresh all 7 HiDPI marketing screenshots (0 console errors, < 500 KB PNGs)
pnpm run screenshots:refresh -- --url http://localhost:4208 --out docs/images/readme
```

---

## Documentation

| Document | Description |
|---|---|
| **[More Cheese Showcase Guide](docs/SHOWCASE_GUIDE.md)** | Complete public ICF multi-entity walkthrough, security/SoD matrix & live Chief of Staff AI prompts |
| [README Screenshots Playbook](docs/README_SCREENSHOTS_PLAYBOOK.md) | Repeatable HiDPI screenshot capture & visual QA workflow |
| [Master Plan](plans/bizapps-accounting-master.md) | Consolidated design doc & decision log (D1–D25, BA-D26+) |
| [Architecture](docs/ARCHITECTURE.md) | Block-by-block system architecture |
| [Notifications Guide](docs/NOTIFICATIONS.md) | Unified Inbox notification types (`Accounting: Finance Exception Raised`, `Accounting: ERP Sync / Dispatch Failed`), `JournalEntryBatchApprovalDetailPlugin`, JE Batch approval delegation to `bizapps-tasks`, and deduplication rules |
| [ERD](docs/bizapps-accounting-erd.md) | Current database schema diagram |
| [Lifecycle Hooks](docs/lifecycle-hooks.md) | Server-side `BaseEntity.Save()` hooks & engine rules |
| [UI Architecture](docs/ui-architecture.md) | Binding Angular conventions (no data-access service layer) |
| [Database Migrations](docs/database-migrations.md) | Incremental `V` migration rules & T-SQL -> PostgreSQL parity |
| [Testing Guide](test-harnesses/README.md) | Unit, DOM, and live integration test tiers |
| [CLAUDE.md](CLAUDE.md) | Contributor conventions, caching standards & release flow |

---

## License

Business Source License 1.1 — see [LICENSE](./LICENSE) for details.

<p align="center">
  Built on <a href="https://github.com/MemberJunction/MJ">MemberJunction</a> — the metadata-driven application platform.
</p>
