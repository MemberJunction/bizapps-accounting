# BizApps Accounting — README & Showcase Screenshot Playbook

This playbook defines the repeatable, zero-hand-cropping pipeline used to keep `README.md`, `docs/SHOWCASE_GUIDE.md`, and `docs/images/readme/*.png` synchronized with the live `MemberJunction/bizapps-accounting` application.

---

## 1. Guiding Principles

1. **100% Public-Safe Synthetic World (More Cheese / International Cheese Federation):**
   - Every company, chart of accounts, journal entry, batch, tax liability, finance exception, and user persona belongs to the fictional **International Cheese Federation (ICF)** (`@morecheese.org`).
   - Presenter identity is **Claire Dubois** (`claire.dubois@morecheese.org`, Managing Director & Approval CFO), paired with **Marco Bellini** (`marco.bellini@morecheese.org`, Finance Controller) and **Astrid Lindqvist** (`astrid.lindqvist@morecheese.org`, non-finance member) to exercise real separation of duties and GraphQL wire authorization.
2. **Idempotent Seeding Through Real Domain Paths:**
   - `pnpm run seed:showcase` (`scripts/seed-more-cheese-accounting.mjs`) routes journal entries, manual approvals, and batch construction through live `Accounting.*` Remote Operations so every database trigger, balance invariant, approval gate, and summary JE matches production behavior.
3. **Deterministic HiDPI Capture + Zero Console Errors:**
   - `pnpm run screenshots:refresh` (`scripts/capture-readme-screenshots.mjs`) drives `playwright-cli` at `1440×900` (`deviceScaleFactor: 2`), asserts `0` browser console errors on every shot, and optimizes every PNG under `500 KB`.
4. **Mandatory Human/Agent Visual QA:**
   - Every captured PNG must be visually inspected before commit against the 7-point QA rubric in [`.claude/skills/refresh-readme-screenshots/SKILL.md`](../.claude/skills/refresh-readme-screenshots/SKILL.md).

---

## 2. Quick Refresh Commands

```bash
# 1. Seed or re-seed the ICF multi-entity accounting world (idempotent)
pnpm run seed:showcase

# 2. Verify live CRUD, separation of duties, wire RLS, and live-LLM Chief of Staff
pnpm run test:integration:live

# 3. Capture and optimize all 7 HiDPI marketing screenshots
pnpm run screenshots:refresh -- --url http://localhost:4208 --out docs/images/readme
```

---

## 3. Canonical Shot Manifest

| # | Filename | Route / Trigger | Key Visual Proof Points |
|---|---|---|---|
| 01 | `01-accounting-overview.png` | `/app/accounting` (`Overview`) | KPI strip, Batch Pipeline stages, 6-month JE volume chart (`TotalChartEntries`) |
| 02 | `02-journal-entry-batches.png` | `/app/accounting` (`Batches`) | Multi-ERP batches (`BusinessCentral`, `NetSuite`, `QuickBooks`), `Send Approved Batches` CTA, stage filters |
| 03 | `03-build-batch-preview-modal.png` | `Batches` -> `Build Batch` -> select `ICF-HQ` | Live pending JE candidate list, netting preview, company & target ERP controls |
| 04 | `04-periods-month-close.png` | `/app/accounting` (`Periods`) | 3 ICF entities with `BooksClosedThroughDate`, `PostingStartDate`, and `1 pending entry held back` on `ICF-LAB` |
| 05 | `05-batch-detail-and-summary-je.png` | `Batches` -> click `BATCH-000004` | Custom Batch Detail form, consolidated `JournalEntryBatchSummary`, approval metadata |
| 06 | `06-journal-entry-detail-form.png` | `/app/mjbizappsaccounting` -> `Journal Entries` -> ICF multi-currency JE | Balanced debits/credits, multi-currency FX rate, analytical dimension tags, anomaly band |
| 07 | `07-chief-of-staff-accounting-copilot.png` | `/app/chat` -> live ICF close-readiness prompt | Chief of Staff grounding live exceptions, ERP batches, anomaly JEs, and tax liabilities |

---

## 4. Pre-Commit Verification Gate

```bash
# Verify every email in docs, scripts, skills, and tests uses the public @morecheese.org showcase domain
grep -rnE "[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}" README.md docs/ scripts/ .claude/ .agents/ test-harnesses/ | grep -v "@morecheese.org" || echo "Clean"

# Verify all PNGs are under 500 KB
ls -lh docs/images/readme/*.png

# Run package unit tests
pnpm test
```
