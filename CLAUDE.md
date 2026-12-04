# GENERAL RULE
Don't say "You're absolutely right" each time I correct you. Mix it up, that's so boring!

# BizApps Accounting Development Guide

This is a **MemberJunction Open App** built on top of the [MemberJunction](https://github.com/MemberJunction/MJ) platform. It provides the AR subsidiary ledger of record and journal-entry primitives (GL accounts, balanced JEs with multi-currency, dimensions, tax) for the MJ ecosystem. It is **not a general ledger** — entries are batched to the ERP (Business Central, QuickBooks, NetSuite, etc.).

This repo depends on [bizapps-common](https://github.com/MemberJunction/bizapps-common) for shared helpers (`BusinessTimeZoneEngine`, the calendar-day functions, external field-length limits) and on [bizapps-tasks](https://github.com/MemberJunction/bizapps-tasks) for batch approval tasks, and extends `__mj.Company` with an `AccountingCompanyProfile` (IsA Disjoint child). `Currency` and `CurrencySpotRate` live in this repo's schema.

See `plans/bizapps-accounting-master.md` for the full design and current decision log — the single source of truth.

## Repository Structure

```
bizapps-accounting/
  mj-app.json          - MJ Open App manifest
  packages/
    Entities/           - @mj-biz-apps/accounting-entities (CodeGen-generated entity subclasses)
    Actions/            - @mj-biz-apps/accounting-actions (CodeGen-generated action subclasses)
    Server/             - @mj-biz-apps/accounting-server (server bootstrap + GraphQL resolvers)
    CoreEntitiesServer/ - @mj-biz-apps/accounting-core-entities-server (server-only entity lifecycle hooks)
    EngineBase/         - @mj-biz-apps/accounting-engine-base (shared engine base)
    Angular/            - @mj-biz-apps/accounting-ng (Angular bootstrap + form components)
    IntegrationTests/   - @mj-biz-apps/accounting-integration-tests (private; live integration suite, see Testing)
```

There are no bundled host apps — the packages run inside a MemberJunction host, wired up via
`mj-app.json` (dev-linked or installed into an MJ instance).

---

## CRITICAL RULES - VIOLATIONS ARE UNACCEPTABLE

### 1. NO COMMITS WITHOUT EXPLICIT APPROVAL
- **NEVER run `git commit` without the user explicitly asking you to**
- **Each commit requires ONE-TIME explicit approval** - don't assume ongoing permission
- **NEVER ask to commit** - wait for the user to request it
- **ONLY commit what is staged** - never modify or add to staged changes
- **NEVER commit work-in-progress** that isn't staged by the user

### 2. NO `any` TYPES - EVER
- **NEVER use `any` types in TypeScript code**
- **ALWAYS ask the user** if you think you need to use `any`
- This includes: No `as any`, No `: any`, No `<any>`, No `unknown` as a lazy alternative
- **Why**: MemberJunction has strong typing throughout - there's always a proper type available

### 3. NO MODIFICATIONS TO MERGED PRs
- **NEVER update title/description of merged PRs** without explicit approval each time

### 4. ANGULAR COMPONENT & MODULE STRATEGY
MemberJunction supports both standalone and NgModule-declared components. Choose the right approach for each situation:

#### When to Use Standalone Components (Preferred for New Components)
- **New leaf components** (dialogs, panels, small widgets) that don't need to share a module
- **Lazy-loaded route components** - standalone enables direct `loadComponent()` without wrapper modules
- **Simple, self-contained components** with clear dependency lists

#### When to Use NgModules
- **Feature modules** grouping many related components
- **Shared modules** providing common functionality to multiple consumers
- **Existing module-declared components** - don't migrate just for the sake of it

#### Rules for Both Approaches
- **Standalone components**: declare all dependencies in the component's `imports` array
- **NgModule components**: must use `standalone: false` explicitly (Angular 21 defaults to standalone)
- **Never mix within a single component** - a component is either standalone or module-declared
- When adding to an existing package, **follow the pattern already used in that package**

#### Modern Template Syntax (Required for New Code)
- **Use `@if`/`@for`/`@switch`** block syntax instead of `*ngIf`/`*ngFor`/`*ngSwitch`
- **Use `inject()` function** instead of constructor injection for new components

### 5. NO RE-EXPORTS BETWEEN PACKAGES
- **NEVER re-export types, classes, or interfaces from other packages**
- **ALWAYS** import directly from the source package that defines them

### 6. USE BaseSingleton FOR ALL SINGLETONS
- **NEVER use manual `static _instance` singleton patterns** - always extend `BaseSingleton<T>` from `@memberjunction/global`
- See MJ documentation for the pattern

---

## IMPORTANT
- Before starting a new line of work always check the local branch we're on. Feature branches should be cut from `next` (the integration branch), not from `main` (the release branch). If we aren't already in an appropriately-named, empty feature branch tracking `origin/<same-name>`, ask before creating a new one. See "Branching Model" below for the full release flow.

**VERY IMPORTANT** We want you to be a high performance agent. Therefore whenever you need to spin up tasks - if they do not require interaction with the user and if they are not interdependent in any way, ALWAYS spin up multiple parallel tasks to work together for faster responses. **NEVER** process tasks sequentially if they are candidates for parallelization

## Git Branch Tracking Rules

### Feature Branches MUST Track Same-Named Remote Branches
When creating or working with feature branches, **ALWAYS** ensure the local branch tracks a remote branch **with the same name**. Never track `main` or other permanent branches.

```bash
# CORRECT
git checkout -b my-feature-branch
git push -u origin my-feature-branch

# WRONG - Branch created from main will track origin/main by default!
git checkout main
git checkout -b my-feature-branch
# Now my-feature-branch tracks origin/main - DANGEROUS!
```

### Before Every Push
1. Run `git branch -vv` to verify tracking
2. Ensure your branch tracks `origin/<same-branch-name>`
3. If tracking is wrong, fix it before pushing

### Branching Model: `next` → `main` Release Flow
BAC uses a two-tier branching model (matching BCSaaS and MJ):

- **`next`** — integration branch, built on MJ Edge. All feature work merges here. It never versions or publishes.
- **`lts/X.Y`** — release lines, one per MJ minor (see "Release lines" below). Changes reach them by backport from `next`.
- **`main`** — release branch of the newest line. Only updated by the "Version Packages" PR (`changeset-release/main` → `main`). Pushes to `main` trigger the publish workflow.

**Feature work flow:**
1. Cut feature branch from `next` (not from `main`): `git checkout next && git pull && git checkout -b <feature-name>`
2. Make changes, commit, push, open PR → `next`
3. `changes.yml` + `build.yml` run validation on the PR
4. Merge to `next`

**Release flow:** the "Version Packages" PR IS the release. Nobody opens a `next` → `main` PR
and nobody dispatches a publish.

1. `version.yml` fires on every push to a release line and maintains its **"Version Packages" PR**
   (head `changeset-release/main`, base `main` for the newest line; `changeset-release/lts/X.Y` →
   `lts/X.Y` for an older one), opened by a GitHub App so its checks run on
   their own: every package bumped, CHANGELOGs generated, `mj-app.json`'s `version` and
   `mjVersionRange` synced (`version:prepare`), and **`pnpm-lock.yaml` refreshed**. PRs into
   `main` run `release-readiness.yml` (the `rr:` checks) and `build.yml`.
2. Merging it pushes to `main`, which triggers `publish.yml`: it validates, builds, runs
   `changeset publish` over npm OIDC, tags `vX.Y.Z` only if something actually shipped, and then
   the App opens and merges a `release-back-merge/vX.Y.Z` PR into the line `main` follows.

**Rules:**
- **Never commit directly to `main` or a line.** Always go through `next` first, then a `backport lts/X.Y` label (except for the Version Packages PR itself).
- **Never hand-edit the version bump.** It is `changeset version`'s output, delivered by the
  Version Packages PR. Bumping a package.json by hand desynchronises it from the lockfile —
  `changeset version` rewrites internal dependency ranges and does NOT touch the lockfile,
  which is why the version script refreshes it in the same PR.
- **Hotfixes** land on `next` and reach the line by backport, like every other change.
- **Never publish by dispatching `publish.yml` on `next`** — it releases only from `main` or a
  line that `release-lines.json` lists as releasing from its own branch.

---

## Build Commands
- Build all packages: `pnpm run build` (from repo root, uses Turborepo)
- Build generated packages: `pnpm run build:generated`
- Build publishable packages only: `pnpm run build:packages`
- Build specific package: `cd packages/PackageName && pnpm run build`
- **IMPORTANT**: When building individual packages for testing/compilation, always use `pnpm run build` in the specific package directory

### pnpm Workspace Management
- This is a **pnpm** workspace monorepo (`pnpm-workspace.yaml`; `pnpm@10.x` via the `packageManager` field). `pnpm-lock.yaml` is the only committed lockfile.
- **Do not run `npm install` here** — it ignores the pnpm lockfile AND the dependency overrides (they live in `pnpm-workspace.yaml`, which npm does not read), so it builds an unpinned, differently-resolved tree and litters a `package-lock.json` that must not be committed.
- **IMPORTANT**: To add dependencies to a specific package:
  - Define dependencies in the individual package's package.json
  - Run `pnpm install` at the repository root (NOT within the package directory)
  - Never run an install inside individual package directories

## Release lines

`next` is built on MJ Edge and never publishes. Production releases come from release lines (`lts/<MJ major.minor>`), listed in `release-lines.json`. Land every change on `next` first, then add a `backport lts/X.Y` label; a PR that adds a migration needs a label for every open line, or its files listed as edge-only in `release-lines.json`. Never open a PR straight into a line or into `main`. Full rules, publishing and the line cut: [guides/RELEASE_LINES.md](guides/RELEASE_LINES.md).

## MemberJunction versions — `next` follows MJ `next`; release lines pin what hosts run

AIDP Next runs MemberJunction's 6.2 LTS line (6.2.1), pinned exactly in `aidp-next/package.json`. This repo releases from the matching release line, `lts/6.2`, and builds, tests and runs CodeGen against that same version, so what passes here is what runs there (bc-aidp-next-golive#298). On a release line every MJ range, override and `mj-app.json`'s `mjVersionRange` is capped at the line's MJ minor (`>=6.2.1 <6.3.0`); the cut sets them and `lines: mj pin` keeps them there. The caret ranges below describe the release lines. On `next` every MJ floor is MJ 6.3 (`^6.3.0-edge.1`, the newest 6.3 build), the same as every other BizApps Open App: a prerelease floor is fine there, because hosts install from a release line, never from `next`. `next` itself is not held to a published MJ: its CI builds and tests against MJ `next` and the sibling apps' `next`, from source, in the same workspace `mj dev workspace` makes (`.github/actions/ci-install`), so work that needs an unreleased MJ change merges without waiting for an MJ build. Release PRs and the release lines install the committed lockfile, i.e. the published MJ their ranges claim.

- **Declared ranges.** In a published package, `@memberjunction/*` (and any other app's `@mj-biz-apps/*`) is a **peer** with a caret range, `^6.2.N`, and never appears in `dependencies`: the host installs one copy, and a `~6.2.N` or exact peer makes every 6.3 host install a second 6.2 tree, which splits the ClassFactory. Each peer also has a `devDependencies` entry in the same package: the same caret floor for MJ, `^6.2.N`, where 6.2.N is the version AIDP Next runs, and an exact version for another app's package. The lockfile resolves MJ to that LTS release, so builds, tests and CodeGen run against what AIDP Next runs. On a release line, never an edge or prerelease range (`6.2.0-edge.x` sorts *before* 6.2.0 and has none of the LTS fixes). `.github/scripts/check-dependency-model.mjs` enforces this in CI. Packages MJ versions separately (`@memberjunction/connector-*`, `@memberjunction/skyway-*`) keep their own ranges.
- **Overrides (`overrides:` in `pnpm-workspace.yaml`).** `@memberjunction/core` and `@memberjunction/global` carry the same caret floor as every other MJ range, `^6.2.N` (for example `"^6.2.1"`), so every request in the graph resolves to one copy. Two copies of `core` split the ClassFactory: registrations land in one factory while the resolver reads the other, and nothing errors. Overrides are workspace-local and never published. They do not go under `package.json`'s `pnpm` field: pnpm 10.33 warns that it no longer reads that field, and the field is deprecated. Do not exact-pin sibling `@mj-biz-apps/*` packages here; how the apps declare each other is bc-aidp-next-golive#265.
- **One copy of each.** After any install, `pnpm why @memberjunction/core` must show a single version. A sibling app package that exact-pins an old MJ build brings a second copy in (for example `@mj-biz-apps/common-ng@5.37.0` pinned edge.3 packages); fix it by raising that package's floor, not with more overrides.
- **Bumping to a new 6.2.N**, when AIDP Next moves: raise every `^6.2.N` floor, in peers, devDependencies and both overrides; `pnpm install`; confirm one copy; `mjVersionRange` in `mj-app.json` follows in the Version Packages PR (`ci/sync-mj-app-version.mjs`); rebuild the database from migrations on MJ core `v6.2.N` and regenerate (below); run the full test suite; add a `patch` changeset; commit the lockfile. If CI then fails on the lockfile although a clean local install works, GitHub is testing the merge with `next`: merge `next` in, run `pnpm install --no-frozen-lockfile`, and commit the lockfile.
- **Never patch MemberJunction.** No `pnpm patch`, `patchedDependencies`, patch-package or `sed` against `@memberjunction/*` `dist/`. That is AIDP Next's hard rule (`.github/workflows/MJ_PATCH_REGISTER.md` in aidp-next). Fix MJ on its `next` branch and bring the fix to the line with the `backport lts/6.2` label, or with a hand-port PR against `lts/6.2` when the fix can't be isolated; then wait for the patch release.

### CodeGen output must be reproducible from this repo

Generated files are committed, and AIDP Next ships them as they are: it excludes every `__mj_BizApps*` schema from its own CodeGen and installs the published packages. So the committed output has to be what this repo's toolchain produces from its migrations.

- Run CodeGen only with this repo's pinned MJ version, against a database built from migrations (MJ core `v6.2.N`, then the apps this one depends on, then this repo), after `mj sync push` of `metadata/`.
- Set an AI key in your gitignored `.env`: `AI_VENDOR_API_KEY__GeminiLLM` (every CodeGen prompt ranks Gemini first), or `AI_VENDOR_API_KEY__OpenRouterLLM`. Without one, CodeGen silently drops AI-written output: check-constraint `Validate*()` methods, display names, descriptions and form layouts.
- Never hand-edit generated files, and never paste in generated output from another toolchain or another database. That is how OrderLine lost `OrderHeader`'s `@Field` (bc-aidp-next-golive#295).
- Review what AI wrote. Validators, names and descriptions are not deterministic between runs.
- If CodeGen has to create metadata in the database that the generated code depends on (fields, value lists, relationships, validator code), ship it in a migration in the same PR. Otherwise every host installed from migrations drifts from the code.

## Development Workflow
- **CRITICAL**: After making code changes, always compile the affected package by running `pnpm run build` in that package's directory to check for TypeScript errors
- Fix all compilation errors before proceeding with additional changes

## Testing
- `pnpm run test` runs each package's `test`, `test:dom` and `test:types` scripts through Turborepo, leaving out the integration tests. It is the only test step CI runs (`.github/workflows/build.yml`).
- `pnpm run test:integration` runs the live suite in `packages/IntegrationTests` through `test-harnesses/integration.mjs`, after `pnpm run build`. It needs a running MJAPI, that MJAPI's system API key in `MJ_API_KEY`, and the bizapps-orders integration world loaded, and it writes data on every run (`RUN_MUTATION_TESTS=0` does not stop it). CI does not run it. Prerequisites: [`packages/IntegrationTests/README.md`](packages/IntegrationTests/README.md).
- Every test tier and how to run each: [`test-harnesses/README.md`](test-harnesses/README.md).
- `pnpm run seed:showcase` seeds the self-contained, public-safe International Cheese Federation (More Cheese) multi-entity accounting showcase dataset (`scripts/seed-more-cheese-accounting.mjs`).
- `pnpm run test:integration:live` runs the live end-to-end integration test suite (`test-harnesses/integration-live.mjs`) covering CRUD/balance invariants, CFO separation of duties, multi-persona GraphQL wire auth, and live-LLM Chief of Staff grounding.
- `pnpm run screenshots:refresh` captures and optimizes the 7 HiDPI marketing screenshots in `docs/images/readme/` via `.claude/skills/refresh-readme-screenshots/SKILL.md` (mirrored at `.agents/skills/refresh-readme-screenshots/SKILL.md` and documented in `docs/README_SCREENSHOTS_PLAYBOOK.md`).

## Ports
- MJAPI GraphQL server: **4102** (configured via `GRAPHQL_PORT` in `.env`)
- Explorer Angular app: **4302**
- These are this app's conventional ports for a host running it standalone, chosen to avoid conflicts with other MJ dev environments (MJ uses 4001/4201, BizAppsCommon uses 4101/4301)

## Environment Configuration
- The repo root `.env` file contains all configuration (DB, auth, AI keys, etc.) — `scripts/rebuild-db.sh` and the `mj` CLI read it

---

## Code Style Guide
- Use TypeScript strict mode and explicit typing
- Always use MemberJunction generated `BaseEntity` sub-classes for all data work for strong typing
- No explicit `any` types - see CRITICAL RULES section above
- Prefer union types over enums for better package exports
- Prefer object shorthand syntax
- Follow existing naming conventions:
  - PascalCase for classes and interfaces
  - **PascalCase for public class members** (properties, methods, `@Input()`, `@Output()`)
  - **camelCase for private/protected class members**
  - camelCase for local variables and function parameters
  - Use descriptive names and avoid abbreviations
- Imports: group imports by type (external, internal, relative)
- Error handling: use try/catch blocks and provide meaningful error messages
- Keep functions focused and concise
- **NEVER use dynamic require() or import() statements** - always use static imports at the top of files unless explicitly requested

### Functional Decomposition Is Mandatory
- **NEVER** write long, monolithic functions that do multiple things
- **ALWAYS** decompose complex operations into smaller, well-named helper functions
- **MAXIMUM** function length should be ~30-40 lines (excluding comments)
- If a function is getting long, STOP and refactor it immediately

---

## MemberJunction Entity and Data Access Patterns

### Entity Object Creation
**Never directly instantiate BaseEntity subclasses** - always use the Metadata system:

```typescript
// WRONG - bypasses MJ class system
const entity = new PersonEntity();

// CORRECT - uses MJ metadata system
const md = new Metadata();
const entity = await md.GetEntityObject<PersonEntity>('Person');
```

### BaseEntity Spread Operator Limitation
**CRITICAL**: Never use the spread operator (`...`) directly on BaseEntity-derived classes. Use `GetAll()` instead:

```typescript
// WRONG
const data = { ...myEntity, extraField: 'value' };

// CORRECT
const data = { ...myEntity.GetAll(), extraField: 'value' };
```

### Server-Side Context User Requirements
When working on server-side code, **ALWAYS** pass `contextUser` to `GetEntityObject` and `RunView` methods:

```typescript
// WRONG - missing contextUser on server
const entity = await md.GetEntityObject<SomeEntity>('Entity Name');

// CORRECT - includes contextUser for server-side operations
const entity = await md.GetEntityObject<SomeEntity>('Entity Name', contextUser);
```

### Loading Records with RunView
```typescript
const rv = new RunView();
const results = await rv.RunView<PersonEntity>({
    EntityName: 'Person',
    ExtraFilter: `LastName='Smith'`,
    OrderBy: 'FirstName ASC',
    ResultType: 'entity_object'  // Returns actual entity objects
});
```

### RunView Error Handling
**Important**: RunView does NOT throw exceptions. Check `Success` property:

```typescript
const result = await rv.RunView<SomeEntity>({...});
if (result.Success) {
    const items = result.Results || [];
} else {
    console.error('Failed:', result.ErrorMessage);
}
```

### ResultType: entity_object vs simple
- Use `entity_object` when you need to **mutate and save** records
- Use `simple` with `Fields` parameter when you only need to **read/display** data
- **DO NOT** use `Fields` parameter with `entity_object` - it is automatically ignored

### Batch Queries with RunViews
Use `RunViews` (plural) for multiple independent queries:

```typescript
const rv = new RunView();
const [people, orgs] = await rv.RunViews([
    { EntityName: 'Person', ExtraFilter: '', ResultType: 'entity_object' },
    { EntityName: 'Organization', ExtraFilter: '', ResultType: 'entity_object' }
]);
```

---

## Angular Development Best Practices

### Change Detection
- Add `ChangeDetectorRef` and use `cdr.detectChanges()` after programmatic changes
- Replace `setTimeout` with `Promise.resolve().then()` for microtask timing

### Input Properties - Use Getter/Setters
```typescript
// GOOD - Precise control with getter/setter
private _myInput: string | null = null;

@Input()
set myInput(value: string | null) {
    const prev = this._myInput;
    this._myInput = value;
    if (value && value !== prev) this.onMyInputChanged(value);
}
get myInput(): string | null { return this._myInput; }
```

### Loading Indicators
- **ALWAYS** use the `<mj-loading>` component from `@memberjunction/ng-shared-generic`
- **NEVER** create custom spinners

### Dialog Button Placement
- **Confirm/Submit buttons go on the LEFT**, Cancel buttons on the RIGHT

### Icon Libraries
- **Primary**: Font Awesome (already included)

---

## CodeGen

This repo uses MemberJunction's CodeGen system to generate entity and action subclasses. The generated code lives in:
- `packages/Entities/` - Entity TypeScript classes with Zod schemas
- `packages/Actions/` - Action TypeScript classes
- `packages/Server/src/generated/` - GraphQL resolvers and class registrations
- `packages/Angular/src/lib/generated/` - Angular form components and module

**Key rules:**
- Never manually edit files in generated directories - CodeGen will overwrite them
- Always run CodeGen after database schema changes
- Run `pnpm run mj:codegen` from repo root to regenerate

## Database Migrations
- Run `pnpm run mj:migrate` from repo root
- See MJ documentation for migration file format and conventions
- Never include `__mj_CreatedAt`/`__mj_UpdatedAt` columns in CREATE TABLE - CodeGen handles them
- Never create indexes for foreign key columns - CodeGen creates them automatically

### Keep the ERD + docs current (convention)
- **After any schema change** (new/edited migration, new entity, new column) **update `docs/bizapps-accounting-erd.md` in the same change** — the ERD is the at-a-glance schema reference and must not drift from the migrations.
- Likewise update `docs/lifecycle-hooks.md` when a `BaseEntity.Save()` hook changes, and `docs/ARCHITECTURE.md` as each build block lands. Treat these three docs as part of every change's Definition of Done.

### SQL Server is the source of truth; PostgreSQL is converted
- Write all migrations as **T-SQL** in `migrations/` (`V<TS>__v<X.Y.x>__<description>.sql`).
- The PostgreSQL counterparts in `migrations-pg/` are produced by the MJ converter (`@memberjunction/sql-converter`) via `pnpm exec mj sql-convert <file> --from tsql --to postgres --output migrations-pg/<file>.pg.sql --schema __mj_BizAppsAccounting`. PG-only patches use the `.pg-only.sql` extension.
- **Never hand-edit `migrations-pg/*.pg.sql`** — fix the converter rule and re-convert. PG-only patches are the exception, and live next to the converted files. The other exception: quote the schema name (`"__mj_BizAppsAccounting"`) after converting, because the converter emits it unquoted and PostgreSQL folds that to a different, lowercase schema (`migrations-pg/README.md`, "Quote the schema name").
- `pnpm run mj:migrate` passes no `--dir`, so `mj migrate` swaps `migrations` → `migrations-pg` when `DB_PLATFORM=postgresql` (`migrationsLocation` in `mj.config.cjs`). An explicit `--dir` turns the swap off.
- `.github/workflows/pg-migrations.yml` validates PG parity on `workflow_dispatch` (manual trigger) rather than gating PRs, per MJ cross-repo policy.
- The counterpart gate is `.github/scripts/check-pg-counterpart.sh`: on PRs into `next` it only warns when a new migration has no `.pg.sql`; on the release PR (`rr: pg counterparts`) it fails for any migration added since the last release that has none.
- See `migrations-pg/README.md` for the conversion workflow and the MJ repo's `/pg-migrate` slash command for the deeper toolchain.

### Accounting-specific schema invariants (see `plans/bizapps-accounting-master.md` §6)
- **Balance is enforced at the LOCK event, not deferred.** T-SQL has no PG `DEFERRABLE` constraint
  trigger, so `trg_JournalEntry_BalancedOnLock` checks `SUM(Debits) = SUM(Credits)` (± 0.005) only
  when a JE transitions to `Batched`/`GLPosted`; a `Pending` JE may be freely imbalanced while its
  lines are built. `trg_JEL_RecheckParentBalance` re-verifies if a line changes on an already-locked
  JE. Never UPDATE/DELETE around either.
- **JE immutability after `Status ∈ {Batched, GLPosted}`** enforced by `trg_JournalEntry_Immutability`.
  DELETE is blocked outright. On a locked row only these may change: `GLPostedAt`, `GLReferenceID`,
  `ReversedByJournalEntryID`, `Status` `Batched→GLPosted`, and the **reversible preliminary unlock**
  (`Status` `Batched→Pending` **plus** `JournalEntryBatchID→NULL`, and nothing else, while the owning
  batch is `Pending` or `Cancelled` — a batch reaches `Cancelled` only through
  `JournalEntryBatchEntityServer.Cancel` or regenerate's empty cancel, with its summary pointer cleared, #183 / #213). `GLPosted` never regresses. Corrections are new `Pending` reversal JEs.
- **There are no accounting periods and no close machinery** (D2, plan §4 — the ERP owns periods).
  No `AccountingPeriod` table, no period FK, no close guard, no `OriginalAccountingPeriodID`, no
  adjusting-entry routing: all removed 2026-07-06 with the period tables, and `AccountingPeriod`
  heads the plan's §5.9 "deliberately ABSENT" table. JEs carry dates only (`EffectiveDate`), and a
  dispatched batch lands in whatever period the ERP has active. **Closed-period collisions
  hold-and-flag, never auto-roll:** when the ERP rejects a batch for a closed posting date, the batch
  is flagged for review: it goes `Failed` with the ERP's message and raises an `ERP_POSTING_REJECTED`
  finance exception. Any timing rule detects by DATE, never a period FK. The one such rule is
  `AccountingCompanyProfile.BooksClosedThroughDate` (golive #316): finance's date for how far the
  ERP's periods are closed. Builds refuse a posting date on or before it; it is not a period table.
- `AccountingCompanyProfile` is an IsA Disjoint child of `__mj.Company` — same UUID as the parent row, never INSERT a Profile without a matching Company.

### Instants are UTC; calendar days are calendar days; "today" is the business day (convention)
- **Timestamps** (`DATETIMEOFFSET`): write `new Date()`; the driver persists `+00:00`. Never local getters.
- **Calendar days** (`DATE` columns such as `EffectiveDate`, `PostingDate`): a day with no time and no
  zone. Read it with `ToCalendarDay` (UTC parts) and write it with `FromCalendarDay` (UTC midnight),
  both from `@mj-biz-apps/common-entities`. Never `toISOString().slice(0,10)` on a clock reading and
  never local getters on a stored value; the first files the evening into tomorrow, the second files
  midnight into yesterday.
- **"Today", "prior day", "prior month", cutoffs:** `BusinessTimeZoneEngine.Instance.Today()` /
  `.Zone` (bizapps-common). The zone is the instance's `BizApps.BusinessTimeZone` setting (AIDP
  Next: Central). `AccountingCompanyProfile.OperatingTimeZone` is still read as a per-company
  OVERRIDE where a profile has set it (`company-accounting-header.panel.ts`:
  `p['OperatingTimeZone'] || BusinessTimeZoneEngine.Instance.Zone`); the engine is the FALLBACK
  when it is blank, replacing a hardcoded `'America/New_York'`. Blank means "inherit": nothing
  defaults it on create (the old `'UTC'` first-save default is gone, #158). The v0.13 migration
  cleared the `'UTC'` it had stamped on existing profiles. `OperatingTimeZone` itself migrates
  into MJ Companies at 6.2, at which point this override/fallback split goes away.
- **DB defaults are UTC:** the SQL Server container runs at `+00:00`; verify with
  `SELECT DATENAME(TZOFFSET, SYSDATETIMEOFFSET())`. Views that need "today" are intended to cross
  join `[__mj_BizAppsCommon].[fnBusinessToday]()` rather than cast `GETUTCDATE()` — but as of this
  writing no migration in THIS repo creates that function; it ships from bizapps-common. Confirm it
  exists (`SELECT OBJECT_ID('[__mj_BizAppsCommon].[fnBusinessToday]')`) before writing a view that
  assumes it.

---

## Debugging

There is no host app in this repo to debug: the packages run inside a MemberJunction host, so debug
that host's MJAPI and Explorer with the host's own launch configurations.

---

## Performance Best Practices — 5-Rule BizApps Performance & Caching Standard

All code in `bizapps-accounting` (Angular, EngineBase, CoreEntitiesServer, Server, Actions) **MUST** follow the **5-Rule BizApps Performance & Caching Standard**:

1. **`BaseEngine` (`BaseSingleton` + `@RegisterForStartup`) for bounded reference/taxonomy metadata.**
   - Cache bounded, low-churn reference/configuration tables in `AccountingEngineBase` (`@mj-biz-apps/accounting-engine-base`) and expose O(1) lazy Map lookups (`GLAccountByID`, `CompanyProfileByID`, `CurrencyByCode`, `DimensionByID`, `FinanceExceptionTypeByCode`, `TaxAuthorityByCode`, `TaxJurisdictionByCode`, etc.).
   - Never issue per-page or per-request `RunView`s for cached reference entities (`Accounting Company Profiles`, `GL Accounts`, `GL Account Roles`, `GL Account Links`, `Dimensions`, `Dimension Values`, `Currencies`, `Journal Entry Types`, `Accounting Engine Extensions`, `Finance Exception Types`, `Tax Authorities`, `Tax Jurisdictions`, `Tax Rates`, `Company Tax Nexus`). Call `await AccountingEngineBase.Instance.Config(false, user, provider)` and read synchronously from the engine.
   - Never override `AdditionalLoading` on `AccountingEngineBase` so `BaseEngine` immediate-mutation cache updates remain active.

2. **Multi-provider & impersonation safety.**
   - Override `ProviderToUse` on `BaseEngine` subclasses (`this._activeProvider ?? Metadata.Provider`) and record the active provider in `Config(...)`.
   - Track the loaded user on client (`ProviderType.Network`) providers and force a refresh whenever the effective user changes (impersonation / account switch) or `InvalidateCache()` is called; expose `IsConfiguredForUser(userId)`.
   - **Never** force a reload on server (`ProviderType.Database`) providers when `contextUser` varies per request — the server holds shared multi-user reference metadata.
   - Set `CacheLocal: true` ONLY on global, non-RLS reference entities. Any entity with Row-Level Security (RLS) filters **MUST** set `CacheLocal: false`.
   - Keep `GetConfigData(...)` on engine getters (so `PermissionConstrainedError` surfaces rather than silently serving `[]`), and gate optional ad-hoc component/service `RunView`s on `EntityInfo.GetUserPermisions(user)?.CanRead`.

3. **Mandatory `rv.RunViews([...])` single-request batching.**
   - Never issue `Promise.all([rv.RunView(...), rv.RunView(...)])` or sequential independent `await rv.RunView(...)` waterfalls. Combine all independent reads into a single `rv.RunViews([...], contextUser)` batch call.
   - Always construct `RunView` via `RunView.FromMetadataProvider(this.ProviderToUse)` (or the injected `IRunViewProvider` on the server) — never bare `new RunView()` when a provider is available.
   - Default to `ResultType: 'simple'` with narrow `Fields` whenever entity mutation (`.Save()`/`.Delete()`) is not required.
   - **NEVER** issue `RunView` calls inside loops — collect all IDs first and batch with `ID IN (...)` (chunked to <=500 IDs for large sets).

4. **`ConversationEngine`-style bounded container caching ONLY.**
   - Never cache unbounded transactional tables (`Journal Entries`, `Journal Entry Lines`, `Journal Entry Batches`, `Journal Entry Line Dimensions`, `Finance Exceptions`, `Tax Liabilities`, `Currency Spot Rates`, sequence tables) globally in `BaseEngine`, and never globally cache arbitrary `ExtraFilter` SQL views.
   - If transient client-side caching is needed for a bounded container/session view, scope it to that bounded container with explicit invalidation.

5. **RLS-safe two-step entity reads.**
   - Never embed raw SQL subqueries against RLS-filtered `vw*` base views inside `ExtraFilter` (subqueries bypass or break entity-level RLS composition). Perform a two-step entity read (resolve parent/lookup IDs via `AccountingEngineBase` or a first `RunView`, then query the target entity with `ForeignKeyID IN (...)`).

### Use View Fields Instead of Lookups
- Most MJ views include denormalized fields from related entities
- Use the denormalized field directly instead of a separate lookup query

---

## GitHub Repository
- Repository: https://github.com/MemberJunction/bizapps-accounting
- Default branch: `main` (release branch of the newest line — publishes on push)
- Integration branch: `next` (where feature PRs land)
- Feature PRs target `next`. The only PRs into `main` or a line are the bot-maintained Version Packages and backport PRs.
- See "Branching Model" section above for the full flow.

## Purpose

This repository provides the **AR subsidiary ledger of record + journal-entry primitives** for the MemberJunction ecosystem. Downstream apps (BizAppsOrders, future BizAppsPayroll/ExpenseManagement/FixedAssets) emit balanced journal entries through this app's `Accounting.CreateJournalEntry` / `Accounting.CreateJournalEntries` Remote Operations, which run on the server through `AccountingEngine`. Entries batch to an external ERP (Business Central, QuickBooks, NetSuite, Sage) for the full general-ledger close.

**What lives here** (per `plans/bizapps-accounting-master.md`):
1. `GLAccount` + seeded default chart of accounts
2. `AccountingCompanyProfile` — IsA Disjoint child of `__mj.Company` (functional currency, fiscal year, business-profile fields). A company's **default accounts are company-level `GLAccountLink` rows** keyed by role (AR, Sales, Deferred Revenue, …), NOT columns on the profile (D12)
3. `JournalEntry` / `JournalEntryLine` / `JournalEntryBatch` with balanced-JE + immutability invariants enforced at the DB level
4. `Dimension` / `DimensionValue` / `JournalEntryLineDimension` for analytical tagging
5. Tax entities (`TaxAuthority`, `TaxJurisdiction`, `TaxRate`, `TaxLiability`, `CompanyTaxNexus`) + the pluggable `TaxCalculationProvider` seam (D17; not built yet) — accounting keeps the tax ACCRUAL only; remitting to the authority is an ERP/GL concern, so `TaxRemittance` was removed (2026-07-29). Buyer-side exemption is not here: `CustomerTaxProfile` was dropped
6. Forward-dated real JEs for rev-rec and other scheduled recognition (D15 — this REPLACED the `Recurring*` template trio, which was never built)
7. Read-model views (`vw_TrialBalance_AR`, `vw_AROpenByCustomer`, `vw_DefRevRollforward`, etc.) for Skip-generated reports. **Creation is deferred** (2026-07-22): none are in the baseline today; each is built when a report that needs it ships.

**Deliberately ABSENT — do not add these back without a decision** (plan §5.9 carries the full table):
`AccountingPeriod` + period FKs + close machinery (D2, the ERP owns periods) · `AccountBalance` /
`AccountBalanceByDimension` (D20, the views compute on demand) · `ChartOfAccountsMapping` (D13, ERP
account identity lives on `GLAccount` as `ExternalSystem` + `ExternalAccountID`) · `Recurring*`
templates (D15) · `ScheduledJournalEntry` (D15) · ACP default-GL-account FK columns (D12, superseded
by company-level `GLAccountLink` rows).

**What does NOT live here**: trial balance / P&L / balance sheet generation, year-end closing, statistical accounts, fixed-asset depreciation as first-class, inventory/COGS, expense management. Those stay in the ERP or future BizApps* siblings.

**Dependencies**: `__mj` (MJ core) → `bizapps-common` (business time zone, calendar-day and field-limit helpers) and `bizapps-tasks` (`Task`, for batch approvals) → **this repo** → `bizapps-orders` → `bizapps-contracts` → `aidp`.

## Angular pinning model

**Angular pinning model** (family-wide, 2026-08-07, the same model MJ core uses): `@angular/*` peers in `packages/*` are **caret ranges at the platform pin** (`^21.1.3`) — compatibility claims, never exact. Each package that consumes Angular **anchors** the concrete version with exact `21.1.3` entries in its own `devDependencies`; the anchor is what actually installs. In the shared pnpm dev workspace `auto-install-peers=true` turns unanchored peer ranges into install instructions, which is how two copies of `@angular/core` ended up installed family-wide. Rev anchors with the era platform pin, never with MJ pins.

## UI architecture — READ BEFORE TOUCHING ANGULAR

**[`docs/ui-architecture.md`](docs/ui-architecture.md) is binding for this repo.**

The short version: **there is no data-access service layer.** Components bind directly to
`BaseEntity` subclasses and call Remote Operation classes. Those are already strongly typed from the
schema and already network-transparent — the same object works in the browser and on the server — so
a service wrapping them replaces generated types with hand-written DTOs and loses the compiler.

Angular services remain legitimate for Angular-shaped, non-persistent state — wizard step, selection,
filter panels, router coordination. If a method on one loads, saves, validates or maps entity data,
it is in the wrong place.

The review test: *could a non-Angular host do this same work with the same objects?* If yes, the
logic belongs on the entity, its shared subclass, or a Remote Operation.


## Database changes — INCREMENTAL MIGRATIONS ONLY

**[`docs/database-migrations.md`](docs/database-migrations.md) is binding for this repo.**

Schema changes are **new `V` migrations**. Do **not** edit the baseline, and do not rebuild the
database as part of ordinary development.

Editing the baseline was correct while the schema changed constantly and nothing depended on it.
That phase is over: an edit to the baseline is invisible to any database that already ran it — the
column never appears and nothing reports a problem: `mj migrate` (Skyway) records a checksum but
never validates it, so the edited script is silently skipped. `scripts/rebuild-db.sh`
remains only for standing up a brand-new empty database; it is not a development loop.

Write migrations **deterministically** against the state earlier migrations leave: Skyway runs each
`V` migration once, in order, so guards against this repo's own earlier migrations are unnecessary
(header: `DETERMINISTIC, NOT IDEMPOTENT`). Add a table's new columns in one `ALTER TABLE … ADD`, with
their constraints inline. Assume the database already has data, pre-check existing
rows before adding a constraint, and keep guards where the starting point genuinely varies — see the
doc. A migration that reads `__mj.Entity` must skip cleanly when the row is absent —
CodeGen runs *after* migrations — and if the change is really about metadata (field categories,
form layout), its home is `metadata/` and `mj sync push` **during development**.

**But `metadata/` does not ship.** MJ's manifest schema calls `mj-app.json`'s `metadata.directory`
a dev-time pointer (`packages/OpenApp/Engine/src/manifest/manifest-schema.ts`), and `mj app install`
applies migrations and nothing else — no CodeGen step, no metadata step. A `mj sync push` whose
result lives only in your database is an **unshipped change**: the rows exist for you and for no
host, and every step still reports success.

The path metadata actually takes is a migration. This repo already has one —
`V202608240216__v0.1.x__Metadata_Sync.sql` — and at release the build engineer regenerates it to
carry whatever `metadata/` has gained since. Two things about that step, because both fail quietly:
- It must be generated from a **fresh** database. A push against a dev database emits `spUpdate*`,
  which the generator refuses and which would overwrite host state.
- **Nothing in CI detects a pending metadata change with no migration behind it.** The guard is the
  release process, not a gate — so a `metadata/` edit that matters to a host is not "done" when it
  merges, only when a release carries it.

The model, and the Open App steps that differ from core (`--schema`, the `${mjSchema}` substitution): [Release Metadata Migrations Guide](https://github.com/MemberJunction/MJ/blob/next/guides/RELEASE_METADATA_MIGRATIONS_GUIDE.md).

The review test: *if a colleague pulls this branch onto a database that already has last week's
schema and runs `pnpm run mj:migrate`, do they get exactly the schema this branch describes?*

## Filing issues (pilot of the BizApps issue system)
- **Never work around a bug in this repo or in MJ silently.** File it with the `/report-issue` skill
  (`.claude/skills/report-issue/`), which picks the repo where the fix lives, captures the
  environment, searches for duplicates, and writes the same headings as the web form
  (`.github/ISSUE_TEMPLATE/bug.yml`). If the bug already exists, it posts an occurrence comment on
  the original instead of a new issue.
- Filing from the web: **New issue → Bug report**. Every bug lands as `needs-triage`; a second
  person reproduces it before it is `confirmed`. Confidence is a field, not a gate — say what you
  actually did.
- Not filed during the pilot: nits (cosmetic, no user impact) go in a local `BUGS.md`, not GitHub.
  An agent files only with a minimal repro or after seeing the same failure twice, at most five
  per session, and never closes, relabels, transfers or assigns anything.
- MJ-core bugs go to `MemberJunction/MJ` (always pass `--repo`); mjdev-tool bugs to
  `MemberJunction/MJDev`. Say which repo you chose and why under "Duplicate search".

