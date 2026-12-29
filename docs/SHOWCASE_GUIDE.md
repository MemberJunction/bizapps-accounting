# BizApps Accounting — More Cheese (ICF) Public Showcase Guide

Welcome to the live architectural and functional walkthrough of **`MemberJunction/bizapps-accounting`**, demonstrated through the **International Cheese Federation (ICF)** — our 100% synthetic, public-safe global trade association showcase.

Every screenshot, journal entry, approval decision, and AI briefing in this guide is reproducibly generated from a single self-contained command (`pnpm run seed:showcase`) and continuously verified end-to-end by `pnpm run test:integration:live`.

---

## 1. The International Cheese Federation (ICF) Financial World

The ICF runs three distinct legal entities across North America and Europe — each connected to a different external ERP, functional currency, close calendar, and approval policy:

| Legal Entity | Code | HQ / Currency | Target ERP | Books Closed Through | Posting Start Date | Manual JE Approval Threshold |
|---|---|---|---|---|---|---|
| **International Cheese Federation HQ** | `ICF-HQ` | Madison, WI (`USD`) | Microsoft Dynamics 365 Business Central | `2026-09-30` | `2026-01-01` | `$5,000` (CFO required above threshold or on control accounts) |
| **ICF European Appellation Guild GmbH** | `ICF-EU` | Basel, Switzerland (`EUR`) | Oracle NetSuite | `2026-08-31` | `2026-01-01` | `€5,000` |
| **ICF Sensory & Accreditation Labs LLC** | `ICF-LAB` | Burlington, VT (`USD`) | QuickBooks Online | `2026-09-30` | `2026-02-01` | `$2,500` |

### Showcase Personas & Separation of Duties

| Persona | Email | Roles | Accounting Responsibilities |
|---|---|---|---|
| **Claire Dubois** *(Presenter)* | `claire.dubois@morecheese.org` | `Owner`, `Finance`, `CFO` | Managing Director & Approval CFO — approves high-value manual JEs and ERP posting batches; cannot approve her own entries |
| **Marco Bellini** | `marco.bellini@morecheese.org` | `Finance`, `Senior Finance (AR)` | Finance Controller — creates manual & adjustment JEs, builds ERP posting batches, reconciles exceptions; blocked from CFO-only approvals |
| **Astrid Lindqvist** | `astrid.lindqvist@morecheese.org` | `UI` (non-finance member) | Independent Farmstead Member — zero read/write access to accounting subledger entities over GraphQL |

---

## 2. Executive Visual Walkthrough

### Accounting & Financial Overview (`/app/accounting`)

Claire Dubois opens **Accounting -> Overview** for a unified view across all three ICF entities: `6` active batches (`$530,790.50` total subledger volume), `5` unbatched pending entries, real-time batch stage cards (`1 Pending`, `1 Approved`, `3 Posted`, `1 Failed`), and a 6-month posting volume chart (`22 total entries`).

![Accounting & Financial Overview](./images/readme/01-accounting-overview.png)

### Multi-ERP Batch Control Center (`Batches`)

The **Batches** workspace consolidates posting runs targeting Business Central, NetSuite, and QuickBooks into one operational control center:
- **`BATCH-000006` (`Pending`, `$85,320.00`, Business Central):** November World Cheese Cup entry fees awaiting Claire Dubois's CFO decision (`Approve` / `Reject`).
- **`BATCH-000005` (`Failed`, `$19,650.00`, NetSuite):** October Alpine cold-chain freight rejected with `NET-4091` because NetSuite Subsidiary `ICF-EU` period `2026-10` is locked — ready for `Retry` once unlocked.
- **`BATCH-000004` (`Approved`, `$161,220.50`, Business Central):** October Platinum Dairy Pavilion sponsorship & membership recognition cleared by CFO — ready for `Dispatch` or bulk **`Send approved batches (1)`**.
- **`BATCH-000001..000003` (`Posted`):** Reconciled historical August–September closes across Business Central (`BC-ICF-2026-08-001`), NetSuite (`NS-EU-2026-09-004`), and QuickBooks (`QBO-LAB-2026-09-002`).

![Journal Entry Batches Control Center](./images/readme/02-journal-entry-batches.png)

### Build Batch & Live Netting Preview

Clicking **+ Build Batch** opens the live candidate selection modal. Selecting **`International Cheese Federation HQ`** immediately surfaces unbatched `Pending` entries, computes live balanced debit/credit totals and net-to-post amounts, lets controllers exclude forward-dated subscription revenue recognition until month-end, and warns whenever pre-cutover entries exist.

![Build Batch Modal — Candidate Selection & Netting Preview](./images/readme/03-build-batch-preview-modal.png)

### Periods & Month-End Cutoffs (`Periods`)

BizApps Accounting deliberately leaves period calendars to the ERP (Decision D2) and enforces clean date gates per legal entity:
- **`BooksClosedThroughDate`**: Prevents any batch from posting into an already-closed ERP month (`Close October 2026` / `Reopen month`).
- **`PostingStartDate`**: On `ICF Sensory & Accreditation Labs LLC` (`2026-02-01`), historical January opening balance `JE-ICF-LAB-2026-000003` is visibly flagged: **`1 pending entry dated before it is held back.`**

![Periods & Month Close Cutoffs](./images/readme/04-periods-month-close.png)

### ERP Posting Batch Detail & Netted Summary JE

Opening **`BATCH-000004`** reveals the custom batch overview panel: balanced volume verification (`$161,220.50`, `$0.00` variance), ERP bridge transmission pipeline (`1. Batch Lock & Summary Generation -> Complete`, `2. Approval & ERP Dispatch -> Approved`), drillable member journal entries (`JE-ICF-HQ-2026-000009`, `JE-ICF-HQ-2026-000010`), and the generated summary entry (`JE-ICF-HQ-2026-000016`).

![Batch Detail & Summary JE](./images/readme/05-batch-detail-and-summary-je.png)

### Balanced Multi-Line Journal Entry Detail

Drilling into **`JE-ICF-HQ-2026-000009`** (*October 2026 Platinum Dairy Pavilion Sponsorship — Alpine Heritage Co-op*) shows the immutable balanced debit/credit lines across AR (`1200`), Deferred Congress Sponsorship (`2210`), and Sponsorship Revenue (`4400`), tagged with `PROGRAM` (`WCC`) and `REGION` (`NA`) analytical dimensions.

![Journal Entry Detail Form](./images/readme/06-journal-entry-detail-form.png)

---

## 3. Chief of Staff AI Accounting Copilot

BizApps Accounting ships a dedicated Chief of Staff AI skill (`metadata/chief-of-staff-skills/.chief-of-staff-accounting-skill.json`) equipped with read-only `Get Records` and `Get Record` tool actions. Ask natural-language close-readiness questions in `/app/chat`:

> **Sample Executive Prompt:**
> *"Give me an executive close-readiness briefing for the International Cheese Federation (ICF) companies right now without asking follow-up questions. List open finance exceptions, ERP journal entry batches that are pending, approved, or failed, any high-risk anomaly journal entries, and upcoming tax liabilities."*

![Chief of Staff AI Accounting Copilot](./images/readme/07-chief-of-staff-accounting-copilot.png)

Other high-value prompts to try:
- *"Which ICF journal entries are currently unbatched and eligible for our next Business Central close?"*
- *"Summarize our accrued tax liabilities across Wisconsin, Swiss/EU VAT, and Vermont, ordered by due date."*
- *"Explain why `BATCH-000005` failed to post to NetSuite and what action is required to clear it."*

---

## 4. Security, Authorization & Separation-of-Duties Model

BizApps Accounting enforces defense-in-depth across SQL triggers, server-side entity hooks, Remote Operation authorization, and MJ entity permissions:

1. **Database-Level Invariants (`__mj_BizAppsAccounting`):**
   - `trg_JournalEntry_BalancedOnLock` rejects any attempt to batch or post an unbalanced JE.
   - `trg_JournalEntry_Immutability` blocks UPDATE/DELETE on locked JEs (allowing only sanctioned ERP roundtrip fields or reversible unlock when a `Pending` batch is cancelled/rejected).
2. **Separation of Duties (`ManualJournalEntryApprovalService` & `TasksAppApprovalGate`):**
   - When Marco Bellini (`Finance Controller`) enters a manual JE exceeding the company threshold or touching a control account, an approval task is automatically opened via `bizapps-tasks` targeting Claire Dubois (`Approval CFO`).
   - Marco is hard-blocked (`ManualJournalEntryApprovalError`) from self-approving or deciding a CFO-level entry.
   - Claire Dubois approves or rejects via `Accounting.RecordManualJournalEntryDecision` and `Accounting.RecordJournalEntryBatchDecision`.
3. **GraphQL Wire Authorization:**
   - Non-finance users (such as `Astrid Lindqvist`, holding only `UI`) receive zero unauthorized rows or are denied access when querying `MJ_BizApps_Accounting: Journal Entries` over GraphQL.

---

## 5. Live Integration Test Matrix (`pnpm run test:integration:live`)

The live integration harness (`test-harnesses/integration-live.mjs`) runs directly against a live `MJAPI` + SQL Server database with zero mocks:

| Check | Category | What It Proves |
|---|---|---|
| `L1` | Domain Invariant | Rejects unbalanced journal entries (`Debits != Credits`) via `Accounting.CreateJournalEntry` |
| `L2` | Lifecycle & SoD | Marco creates balanced manual JE -> blocked from batching while unapproved -> Marco blocked from CFO self-approval -> Claire approves -> Marco builds explicit `Pending` batch -> Claire rejects batch -> member JE cleanly unlocked back to `Pending` |
| `L3` | Audit Trail | Reverses a `Pending` JE with linked `ReversesJournalEntryID` and verifies debit/credit mirror |
| `L4` | Teardown | Cleans up ephemeral test records while leaving seeded ICF showcase intact |
| `R1` | Wire Auth (Owner/CFO) | Claire Dubois queries all seeded ICF companies, batches, and JEs over GraphQL |
| `R2` | Wire Auth (Controller) | Marco Bellini reads subledger entities and creates JEs, but is denied CFO-only decisions |
| `R3` | Wire Auth (Non-Finance) | Astrid Lindqvist (`UI` only) is denied access to `MJ_BizApps_Accounting: Journal Entries` |
| `AI1` | Live-LLM Chief of Staff | Invokes Chief of Staff (`ExecuteAgent`) against real LLM tokens, asserting `>= 3/4` grounded ICF facts (`Hokkaido`/`Alpine`, `NetSuite`/`BATCH-000005`, `Wisconsin`/`Vermont`/`Swiss VAT`, `Finance Exception`) and `0` unauthorized mutations |

---

## 6. Reproducing Locally

```bash
# Seed or re-seed the ICF Accounting showcase (idempotent)
pnpm run seed:showcase

# Verify live CRUD, separation of duties, GraphQL RLS & Chief of Staff AI
pnpm run test:integration:live

# Capture & verify all 7 HiDPI screenshots (< 500 KB, 0 console errors)
pnpm run screenshots:refresh -- --url http://localhost:4208 --out docs/images/readme
```

See [`.claude/skills/refresh-readme-screenshots/SKILL.md`](../.claude/skills/refresh-readme-screenshots/SKILL.md) and [`docs/README_SCREENSHOTS_PLAYBOOK.md`](README_SCREENSHOTS_PLAYBOOK.md) for the full 7-point visual QA checklist.
