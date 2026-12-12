---
name: refresh-readme-screenshots
description: Deterministically re-seed the International Cheese Federation (More Cheese) multi-entity accounting world, capture 7 HiDPI marketing screenshots for README.md and docs/SHOWCASE_GUIDE.md, optimize them under 500 KB, and verify the visual QA checklist.
---

# Refresh README Screenshots (`bizapps-accounting`)

Use this skill whenever UI chrome, Accounting Overview KPIs, Batch Control Center, Build Batch preview modal, Periods & Month Close cutoffs, Journal Entry forms, or Chief of Staff accounting briefings change in `MemberJunction/bizapps-accounting` and the flagship screenshots in `docs/images/readme/` + root `README.md` + `docs/SHOWCASE_GUIDE.md` need a fresh, marketing-grade capture.

This skill implements the reusable **BizApps More Cheese README Showcase** pattern documented in [`docs/README_SCREENSHOTS_PLAYBOOK.md`](../../../docs/README_SCREENSHOTS_PLAYBOOK.md) so every BizApps repository can refresh its own README visuals in minutes with zero hand-cropping and zero proprietary data.

---

## Prerequisites

1. **Isolated workspace & database** (never reuse a developer's active DB or live ports):
   - Dedicated SQL Server database with `READ_COMMITTED_SNAPSHOT ON` (e.g. `MJ_Accounting_Showcase`).
   - All MJ core, `bizapps-common`, `bizapps-tasks`, and `bizapps-accounting` migrations applied + `metadata/` pushed via `mj sync push` from an isolated staging copy so git working trees never gain `"sync"` diffs.
2. **Live servers running** against the isolated database:
   - `MJAPI` running with local dev auth (`MJ_DEV_AUTH_ENABLED=true`, `MJ_DEV_AUTH_DEFAULT_EMAIL=claire.dubois@morecheese.org`) and active LLM vendor key(s) for Shot 07.
   - `MJExplorer` serving with `AUTH_TYPE: 'local'` pointed at that `MJAPI` port (e.g. `http://localhost:4208`).
3. **Playwright CLI** (`playwright-cli`) installed on PATH or in `~/.nvm/versions/node/*/bin/playwright-cli`, plus `sharp` or macOS `sips` (auto-used by the capture script to enforce `< 500 KB` PNGs).

---

## Step-by-Step Procedure

### Step 1 — Seed (or Re-Seed) the More Cheese (ICF) Accounting World

Run the idempotent seed script from the `bizapps-accounting` repository root:

```bash
pnpm run seed:showcase
```

This creates/updates the International Cheese Federation (ICF) multi-entity accounting showcase dataset:
- **3 ICF Legal Entities** (`ICF-HQ` Madison USD -> Business Central, `ICF-EU` Basel EUR -> NetSuite, `ICF-LAB` Burlington USD -> QuickBooks) with distinct `BooksClosedThroughDate`, `PostingStartDate`, and `ManualJournalEntryApprovalThreshold` policies.
- **54 GL Accounts** with role-based routing (`GLAccountRole` + `GLAccountLink`), **2 Analytical Dimensions** (`PROGRAM`, `REGION`, 7 values), **5 FX Spot Rates**, **Intercompany Account Match** (`ICF-HQ <-> ICF-EU`), and **3 Tax Authorities / Jurisdictions / Rates / Nexuses / Accrued Liabilities**.
- **16 balanced multi-currency Journal Entries** spanning 6 months (`2026-06` through `2026-11`), including unbatched pending candidates, a pre-`PostingStartDate` held-back opening entry on `ICF-LAB`, and a High-risk anomaly-flagged intercompany entry.
- **6 ERP Posting Batches** spanning every operational stage (`3 Posted`, `1 Approved` ready to send, `1 Pending` CFO approval, `1 Failed` NetSuite period-lock rejection) plus **4 Finance Exceptions** (`3 Open`, `1 Reviewed`).
- **3 ICF Personas** enforcing live separation of duties: **Claire Dubois** (`claire.dubois@morecheese.org`, Managing Director & Approval CFO), **Marco Bellini** (`marco.bellini@morecheese.org`, Finance Controller), and **Astrid Lindqvist** (`astrid.lindqvist@morecheese.org`, non-finance member).

### Step 2 — Run the Automated HiDPI Capture Script

Run the deterministic capture script against your live Explorer URL:

```bash
pnpm run screenshots:refresh -- \
  --url http://localhost:4208 \
  --out docs/images/readme
```

Optional flags:
- `--only 1,3,7` — re-capture only specific numbered shots while iterating.
- `--mirror /abs/path/to/dir` — mirror every PNG into a second directory.
- `--skip-chat-llm` — capture Shots 01–06 only when running without live LLM keys (do **not** skip Shot 07 for release README refreshes).

The script drives Chromium via `playwright-cli` at **`1440×900` (`deviceScaleFactor: 2`)**, asserts **`0` console errors** after every frame, optimizes any PNG above `490 KB`, and outputs the canonical 7-shot manifest:

| File | Surface |
|---|---|
| `01-accounting-overview.png` | Accounting & Financial Overview — Subledger KPIs, Batch Stages & 6-Month Volume Chart |
| `02-journal-entry-batches.png` | Journal Entry Batches — Multi-ERP Stage Control Center & Send Approved Batches |
| `03-build-batch-preview-modal.png` | Build Batch Modal — Live Pending JE Candidate Selection & Netting Preview |
| `04-periods-month-close.png` | Periods & Month Close — `BooksClosedThroughDate` & `PostingStartDate` Cutoffs Across 3 ICF Entities |
| `05-batch-detail-and-summary-je.png` | ERP Posting Batch Detail — Consolidated Summary JE, Approval Trail & Dispatch Controls |
| `06-journal-entry-detail-form.png` | Balanced Journal Entry Detail — Multi-Currency Lines, Analytical Dimensions & Audit Trail |
| `07-chief-of-staff-accounting-copilot.png` | Chief of Staff AI Accounting Copilot — Grounded ICF Close-Readiness Briefing |

### Step 3 — Mandatory Visual QA Inspection (NEVER Skip!)

Open **every single PNG** (`docs/images/readme/01..07.png`) with your image viewer / `read_file` tool and check all 7 quality gates:

1. **Zero errors or broken states**: No console errors, toast errors, red unexpected error banners, empty states, or loading skeletons/spinners.
2. **Zero raw UUIDs or unrounded floats**: Every company, GL account, batch, journal entry, and user shows its human display name; amounts and counts are cleanly formatted.
3. **Zero text clipping or overflow**: Header action bars, KPI cards, stage filter pills, and tables fit inside `1440×900` without horizontal clipping or unintended truncation.
4. **Authentic public-safe More Cheese / ICF data**: Every view shows clean International Cheese Federation records with presenter **Claire Dubois** (`claire.dubois@morecheese.org`) — zero proprietary or internal company/person names.
5. **Batch & cutoff accuracy**: Overview KPIs match the Batches workspace (`3 Posted`, `1 Approved`, `1 Pending`, `1 Failed`); `ICF-LAB` shows `1 pending entry held back` prior to `PostingStartDate`.
6. **Grounded live AI briefing (Shot 07)**: Chief of Staff cites real seeded ICF entities, open finance exceptions, ERP batches (`Pending`/`Approved`/`Failed`), high-risk anomaly JEs, and accrued tax liabilities with clean markdown formatting.
7. **File size & HiDPI sharpness**: Every PNG is crisp at `1440×900` and `< 500 KB` so GitHub renders `README.md` instantaneously.

If **any** screenshot fails a gate, fix the underlying Angular/CSS/seed/script issue, rebuild, re-run `pnpm run screenshots:refresh`, and re-inspect until all 7 frames pass.

### Step 4 — Verify Public Cleanliness, Links & Commit

1. Verify every persona email in docs, scripts, skills, and test harnesses belongs exclusively to the public `@morecheese.org` showcase domain (zero internal or proprietary names/emails).
2. Confirm every `docs/images/readme/*.png` image is referenced in `README.md` and `docs/SHOWCASE_GUIDE.md` with accurate captions and relative paths.
3. Stage explicitly (`git add docs/images/readme/*.png README.md docs/SHOWCASE_GUIDE.md ...`) — never commit `.env`, `mj.config.cjs`, or `metadata/` `"sync"` diffs.
