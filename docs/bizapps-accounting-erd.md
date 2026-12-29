# BizApps Accounting — full ERD (CURRENT schema, sectioned)

> The at-a-glance schema reference for `__mj_BizAppsAccounting` (baseline
> `migrations/B202605281200__v0.1.x__Schema_and_Tables.sql`); MJ entity names are
> `MJ_BizApps_Accounting: <PluralName>`. Keep it current with every migration
> (repo convention — Definition of Done). Each section is deliberately NARROW
> (≤5 entity boxes) so it renders full-size on a 13" laptop — open in VS Code
> Markdown preview, or paste a block into https://mermaid.live to zoom.
>
> **Current as of 2026-11-02** — read forward from every migration through
> `V202612041400__v6.3.x__Post_GoLive_Schema_and_Metadata_Sync.sql`: 28 tables, none dropped. The
> last diff against a live `__mj_BizAppsAccounting` schema (every column) was on 2026-08-29;
> `test-harnesses/server/_maint-erd-drift.ts` reproduces it. Its live table count also includes
> Skyway's `flyway_schema_history`, which `mj migrate --schema` keeps in this schema.
>
> **Since 2026-08-29:**
> - **NEW `ExternalAccountingSystem`** (#68): catalog table (`Code` PK, `Name`, `Description`, `IsDefault`, `IsActive`, filtered unique index `UX_ExternalAccountingSystem_SingleDefault`) replacing `CK_JournalEntryBatch_TargetSystem` with `FK_JournalEntryBatch_TargetSystem`.
> - **NEW `TaxCategory`** (#445): lookup table (`Code` PK, `Name`, `Description`, `IsActive`) replacing `CK_TaxRate_Category` with `FK_TaxRate_TaxCategory`.
> - **`AccountingCompanyProfile.ERPJournalCode`** (#399): nullable `NVARCHAR(50)` per-company Business Central journal batch code.
> - **`JournalEntryBatch.ERPPostUnconfirmedAt`** (#414): nullable `DATETIMEOFFSET(7)` set once (50040) when the ERP accepted a post that could not then be read back. First written only by the save that takes the batch from `Sent` to `Posted` or `Failed`; the post stands.
> - **`UX_IntercompanyAccountMatch_Active_Pair_Start`** (#393): filtered unique index on `(SourceCompanyID, TargetCompanyID, StartedAt) WHERE Status = 'Active'`.
> - **`GLAccountRole.Cardinality`** (`One` | `Many`, BA-D34) and the `BankAccount` role, the only
>   `Many` role. Its migration is dated 2026-08-27; the column was first drawn here on 2026-10-11.
> - **`Archived` batch status** (golive #214) with its audit triple `ArchiveReason` / `ArchivedAt` /
>   `ArchivedByUserID`.
> - **Predictive anomaly fields** on `JournalEntry`: `PredictedAnomalyProbability`,
>   `PredictedAnomalyRiskBand`, `PredictedAnomalyScoredAt`.
> - **`OperatingTimeZone` inherits the business zone** when blank (#158); no column change.
> - **Cancel after approval** (#183): `CancelReason` / `CancelledAt` / `CancelledByUserID`, the ERP
>   check `ERPNotPostedConfirmedAt` / `ERPNotPostedConfirmedByUserID` / `ERPNotPostedBasis`, and the
>   approval seal `ApprovedContentHash`.
> - **NEW `FinanceExceptionType` + `FinanceException`** (golive #279) — §10.
> - **Send audit** (#184): `SentByUserID`, `SendAttemptCount`, `trg_JournalEntryBatch_SendOnce`.
> - **Seal mismatch** (#216): `SealMismatchDetectedAt`; a locked entry's dimension tags are frozen
>   (`trg_JELD_Immutability`).
> - **`AccountingCompanyProfile.PostingStartDate`**: entries dated before it never batch.
> - **`AccountingCompanyProfile.BooksClosedThroughDate`**: the last day finance has closed; dates on or before it are in a closed month.
> - **Company parents may nest**: `trg_ACP_NoChains` refuses a cycle instead of a chain (50010).
> - **Manual journal entry approval** (golive #353): `GLAccount.IsControlAccount`;
>   `AccountingCompanyProfile.ManualJournalEntryApprovalThreshold` (empty = off) and
>   `ManualJournalEntryApproverRoleID` (FK `__mj.Role`); on `JournalEntry`, `ApprovalLevel`
>   (`Standard` | `CFO`; set = needs approval), `ApprovalRequestedByUserID`, `ApprovalTaskID` (FK
>   `__mj_BizAppsTasks.Task`), `ApprovedAt`, `ApprovedByUserID`. `CK_JournalEntry_ApprovedBeforeBatch`
>   keeps an unapproved entry out of every batch; `trg_JournalEntry_ApprovalIntegrity` (50035-50039)
>   guards the approval columns and fixes the origin pair (`LinkedEntityID`/`LinkedRecordID`) after insert.
> - **Computed `*RecordUUID` columns** (added by `V202612170000`, distilled from record access #553; drawn
>   here 2026-12-13 with #563): `GLAccountLink.RecordUUID`, `JournalEntry.LinkedRecordUUID`,
>   `FinanceException.SourceRecordUUID` — persisted, read-only, the UUID inside the record-ID column,
>   indexed with its entity column. Registered as entity fields on SQL Server by `V202612170200`;
>   on PostgreSQL the base views do not return them, so they are not registered there. The generated
>   classes carry them on both platforms, so on PostgreSQL they always read `null`: do not filter
>   or join on them through MJ there (the table columns and their indexes exist on both).
>
> **Earlier (to 2026-08-29):**
> - **NEW `AccountingEngineExtension`** (ERP provider layer Rev 2) — host registry for Open App
>   run-extensions the accounting engine invokes around its verbs. Empty in this app; consumers
>   (FP&A first) insert their own row. Hook participation is on the class, not columns.
>
> - **JournalEntryBatch rename** (2026-08-04/05) — every bare `Batch` identifier naming
>   the entity now carries the full name: `JournalEntry.JournalEntryBatchID`,
>   `JournalEntryBatch.JournalEntryBatchNumber`, `ExternalJournalEntryBatchRef`,
>   `JournalEntryType.IsJournalEntryBatchSummary`, plus the sproc, triggers and constraints named off
>   them. Unchanged on purpose: `BatchedAt`/`BatchedByUserID` and the `Batched` status (they name the
>   action, not the entity) and the `BATCH-…` number format.
> - **Tax model reworked** — `CustomerTaxProfile` is **DROPPED** (buyer-side exemption moved
>   to bizapps-orders as `CustomerTaxExemption`) and **`CompanyTaxNexus` is REAL, not planned** — §7b
>   below. `TaxRate.Rate` widened `DECIMAL(7,4) → DECIMAL(9,6)`; `CK_TaxRate_Source` dropped.
>
> **Earlier (2026-07-27, schema realignment, issues #22 + #24):**
> - **NEW `JournalEntryType`** (BA-D29) — extensible JE classification replacing the closed
>   `EntryType` CHECK enum; `JournalEntry.EntryTypeID` FK; `IsJournalEntryBatchSummary` flag replaces the
>   `'JournalEntryBatchSummary'` magic string; accounting seeds only its 8 system rows, consuming apps
>   seed their domain types.
> - **DROPPED `AccountingCompanyProfile.DefaultPaymentTermsTypeID`** (BA-D30) — accounting
>   never references its dependents, hard or soft; per-company default terms move to orders.
> - **`IntercompanyAccountMatch` + `IntercompanyAccountMatchDimension`** (BA-D26..D28,
>   merged 2026-07-26) — the ordered per-company-pair Due To / Due From lookup.
>
> **How to read this:** a relationship line / `FK` = enforced foreign key. **IS-A** (subtype)
> relationships are explicitly labeled `IS-A Disjoint - same UUID` — the child row shares the
> parent's primary key (one table today: `AccountingCompanyProfile` IS-A `__mj.Company`; never
> insert the child without its parent). Everything else, including every `*Dimension` child
> table, is plain composition — a child/config row REFERENCING its parents, not a subtype. Cross-app references
> point UP the dependency graph only and are REAL FKs (issue #22); the ONE sanctioned downstream
> lineage is the polymorphic D25 origin pair (`LinkedEntityID` hard-FK to `__mj.Entity` +
> `LinkedRecordID`, soft by nature). External (not this schema): `Company`, `User`, `File`,
> `Entity` (`__mj`), `Task` (`__mj_BizAppsTasks`, the batch approval task).

---

## 0. Package & domain map (boxed)

```mermaid
flowchart TD
    subgraph MJCore["__mj  (MJ core)"]
        direction LR
        Company[Company]
        User[User]
        Role[Role]
        Entity[Entity]
    end

    subgraph TasksApp["BizApps Tasks"]
        Task[Task]
    end

    subgraph Accounting["BizApps Accounting  (__mj_BizAppsAccounting)"]
        direction TB
        subgraph Setup["Company setup & currency"]
            ACP[AccountingCompanyProfile]
            Currency[Currency]
            CSR[CurrencySpotRate]
        end
        subgraph COA["Chart of accounts & role links"]
            GLAccount[GLAccount]
            GLAccountRole[GLAccountRole]
            GLAccountLink[GLAccountLink]
            GLALD[GLAccountLinkDimension]
        end
        subgraph Dims["Dimensions"]
            Dimension[Dimension]
            DimensionValue[DimensionValue]
        end
        subgraph JEs["Journal entries"]
            JEType[JournalEntryType]
            JournalEntry[JournalEntry]
            JournalEntryLine[JournalEntryLine]
            JELD[JournalEntryLineDimension]
        end
        subgraph Intercompany["Intercompany lookup (BA-D26..D28)"]
            IAM[IntercompanyAccountMatch]
            IAMD[IntercompanyAccountMatchDimension]
        end
        subgraph Batching["Batching & numbering"]
            EAS[ExternalAccountingSystem]
            Batch[JournalEntryBatch]
            JESeq[JournalEntrySequence]
            BatchSeq[JournalEntryBatchSequence]
        end
        subgraph Tax["Tax (engine-recorded)"]
            TaxAuthority[TaxAuthority]
            TaxJurisdiction[TaxJurisdiction]
            TaxCategory[TaxCategory]
            TaxRate[TaxRate]
            TaxLiability[TaxLiability]
            CTN[CompanyTaxNexus]
        end
        subgraph EngineExt["Engine extensions"]
            AEE[AccountingEngineExtension]
        end
        subgraph FinEx["Finance exceptions"]
            FET[FinanceExceptionType]
            FE[FinanceException]
        end
        subgraph Perms["Permissions (planned)"]
            UCR[UserCompanyRole]
        end
    end

    Company -->|IS-A Disjoint - same UUID| ACP
    User -->|ApprovalCFOUserID| ACP
    Role -->|ManualJournalEntryApproverRoleID| ACP
    Currency --> ACP
    Currency --> CSR
    Company -->|owns COA| GLAccount
    Currency --> GLAccount
    GLAccount --> GLAccountLink
    GLAccountRole --> GLAccountLink
    Entity -->|polymorphic target| GLAccountLink
    GLAccountLink --> GLALD
    Dimension --> GLALD
    Dimension --> DimensionValue
    Company -->|single-company D3| JournalEntry
    JournalEntry --> JournalEntryLine
    GLAccount -->|company-match| JournalEntryLine
    Currency -->|original ccy| JournalEntryLine
    JournalEntry -.->|Reverses / ReversedBy| JournalEntry
    JournalEntryLine --> JELD
    DimensionValue --> JELD
    JEType -->|EntryTypeID BA-D29| JournalEntry
    Entity -->|D25 origin pair LinkedEntityID| JournalEntry
    Company -->|Source / Target ordered pair| IAM
    GLAccount -->|DueTo / DueFrom| IAM
    IAM --> IAMD
    Dimension --> IAMD
    Company -->|single-company D7| Batch
    EAS -->|TargetSystem| Batch
    Batch -->|JournalEntryBatchID: members + summary| JournalEntry
    Batch -.->|SummaryJournalEntryID| JournalEntry
    User -->|batched / approved by| Batch
    Task -->|ApprovalTaskID| Batch
    Task -->|ApprovalTaskID: manual entry| JournalEntry
    User -->|approval requested / approved by| JournalEntry
    Company --> JESeq
    Company -->|optional scope| AEE
    TaxAuthority --> TaxJurisdiction
    TaxJurisdiction --> TaxRate
    TaxCategory --> TaxRate
    Company --> TaxLiability
    TaxAuthority --> TaxLiability
    TaxJurisdiction --> TaxLiability
    Company --> CTN
    TaxJurisdiction --> CTN
    FET --> FE
    Company --> FE
    Entity -->|polymorphic source| FE
    User -->|source creator / reviewer| FE
    User --> UCR
    Company --> UCR
    Role --> UCR
```

---

## 0b. Everything, one diagram — full detail (zoom & pan)

```mermaid
%%{init: {"er": {"layoutDirection": "TB"}} }%%
erDiagram
    %% ---- company / profile / currency ----
    Company ||--o| AccountingCompanyProfile : "IS-A Disjoint - same UUID"
    User ||--o{ AccountingCompanyProfile : "ApprovalCFOUserID"
    Role |o--o{ AccountingCompanyProfile : "ManualJournalEntryApproverRoleID"
    Currency ||--o{ AccountingCompanyProfile : "Functional / Reporting"
    AccountingCompanyProfile |o--o{ AccountingCompanyProfile : "parent (Division/Dept/Branch use its books)"
    Currency ||--o{ CurrencySpotRate : "From / To"
    %% ---- chart of accounts / roles / links ----
    Company ||--o{ GLAccount : "owns COA"
    GLAccount |o--o{ GLAccount : "ParentGLAccountID"
    Currency ||--o{ GLAccount : "CurrencyCode"
    GLAccount ||--o{ GLAccountLink : "GLAccountID"
    GLAccountRole ||--o{ GLAccountLink : "GLAccountRoleID"
    Entity ||--o{ GLAccountLink : "EntityID (Company | Product | ProductCategory | ProductType)"
    GLAccountLink ||--o{ GLAccountLinkDimension : ""
    Dimension ||--o{ GLAccountLinkDimension : ""
    %% ---- journal entries ----
    Company ||--o{ JournalEntry : "single-company (D3)"
    JournalEntry ||--|{ JournalEntryLine : "balanced on lock"
    GLAccount ||--o{ JournalEntryLine : "company-match trigger"
    Currency ||--o{ JournalEntryLine : "OriginalCurrencyCode"
    JournalEntry |o--o| JournalEntry : "Reverses / ReversedBy"
    JournalEntryType ||--o{ JournalEntry : "EntryTypeID (BA-D29)"
    JournalEntryLine ||--o{ JournalEntryLineDimension : ""
    Dimension ||--o{ JournalEntryLineDimension : ""
    Dimension ||--o{ DimensionValue : ""
    DimensionValue |o--o{ DimensionValue : "parent"
    DimensionValue ||--o{ JournalEntryLineDimension : ""
    Entity ||--o{ JournalEntry : "LinkedEntityID (D25 origin pair)"
    File |o--o{ JournalEntry : "FileID (source document)"
    %% ---- engine extensions ----
    Company ||--o{ AccountingEngineExtension : "optional company scope (NULL = all)"
    AccountingEngineExtension {
        uuid ID PK
        string Code UK "engine key e.g. ImportBankAccountBalances"
        string Name
        string Description "nullable"
        string DriverClass "ClassFactory key"
        string Status "Active | Disabled"
        int Sequence "run order, default 0"
        uuid CompanyID FK "nullable - NULL = every company in the run"
        string Configuration "JSON IAccountingEngineExtensionConfiguration, ISJSON"
    }
    %% ---- intercompany lookup (BA-D26..D28) ----
    Company ||--o{ IntercompanyAccountMatch : "Source / Target (ordered pair)"
    GLAccount ||--o{ IntercompanyAccountMatch : "DueTo (Source's liability) / DueFrom (Target's asset)"
    IntercompanyAccountMatch ||--o{ IntercompanyAccountMatchDimension : "per-Side dimension pins"
    Dimension ||--o{ IntercompanyAccountMatchDimension : ""
    DimensionValue |o--o{ IntercompanyAccountMatchDimension : "nullable pin"
    IntercompanyAccountMatch {
        uuid ID PK
        uuid SourceCompanyID FK "ORDERED - Source owes Target (BA-D27)"
        uuid TargetCompanyID FK "reverse direction = a SEPARATE row"
        uuid DueToGLAccountID FK "Source's LIABILITY (trg 50024/50026)"
        uuid DueFromGLAccountID FK "Target's ASSET (trg 50025/50026)"
        string Status "Pending | Active | Disabled (default Pending)"
        datetimeoffset StartedAt "latest wins; Active tie refused (entity server + UX_IntercompanyAccountMatch_Active_Pair_Start)"
        datetimeoffset EndedAt "nullable - open window"
        string Comments "nullable"
    }
    IntercompanyAccountMatchDimension {
        uuid ID PK
        uuid IntercompanyAccountMatchID FK
        string Side "DueTo | DueFrom - legs sit on different books"
        uuid DimensionID FK
        uuid DimensionValueID FK "nullable - NULL = value from context (trg 50027)"
        int Sequence
    }
    %% ---- batching ----
    Company ||--o{ JournalEntryBatch : "single-company (D7)"
    ExternalAccountingSystem ||--o{ JournalEntryBatch : "TargetSystem"
    JournalEntryBatch ||--o{ JournalEntry : "JournalEntryBatchID (members + summary, by IsJournalEntryBatchSummary type)"
    JournalEntryBatch |o--o| JournalEntry : "SummaryJournalEntryID"
    User ||--o{ JournalEntryBatch : "BatchedBy / ApprovedBy / ArchivedBy / CancelledBy / ERPNotPostedConfirmedBy / SentBy"
    Task |o--o{ JournalEntryBatch : "ApprovalTaskID (__mj_BizAppsTasks)"
    Task |o--o{ JournalEntry : "ApprovalTaskID - manual entry approval (__mj_BizAppsTasks)"
    User |o--o{ JournalEntry : "ApprovalRequestedBy / ApprovedBy"
    Company ||--o{ JournalEntrySequence : "per-company per-FY numbering"
    %% ---- tax ----
    TaxAuthority ||--o{ TaxJurisdiction : ""
    TaxJurisdiction |o--o{ TaxJurisdiction : "nesting"
    TaxJurisdiction ||--o{ TaxRate : "engine snapshots"
    TaxCategory ||--o{ TaxRate : "TaxCategory"
    Company ||--o{ TaxLiability : ""
    TaxAuthority ||--o{ TaxLiability : ""
    TaxJurisdiction ||--o{ TaxLiability : ""
    Company ||--o{ CompanyTaxNexus : ""
    TaxJurisdiction ||--o{ CompanyTaxNexus : ""
    %% ---- finance exceptions (golive #279) ----
    FinanceExceptionType ||--o{ FinanceException : "FinanceExceptionTypeID"
    Entity ||--o{ FinanceException : "SourceEntityID (polymorphic source pair)"
    Company ||--o{ FinanceException : "CompanyID"
    User |o--o{ FinanceException : "SourceCreatedByUserID / ReviewedByUserID"
    %% ---- permissions (planned) ----
    User ||--o{ UserCompanyRole : ""
    Company ||--o{ UserCompanyRole : ""
    Role ||--o{ UserCompanyRole : "per-company User | Approver | Admin"

    AccountingCompanyProfile {
        uuid ID PK "IS-A: same UUID as parent Company (no own PK gen)"
        string CompanyCode UK
        string EntityType
        string LegalStructureType
        date IncorporationDate
        string JurisdictionCountry
        string JurisdictionRegion
        string FederalTaxID
        string OperatingTimeZone "optional override - blank inherits business zone"
        string FunctionalCurrencyCode FK
        string ReportingCurrencyCode FK
        int FiscalYearStartMonth
        int FiscalYearStartDay
        date PostingStartDate "nullable - entries dated before it never batch"
        date BooksClosedThroughDate "nullable - dates on or before it are in a closed month"
        uuid ParentAccountingCompanyID FK
        uuid ApprovalCFOUserID FK
        decimal ManualJournalEntryApprovalThreshold "nullable - empty = manual-entry approval off"
        uuid ManualJournalEntryApproverRoleID FK "nullable - __mj.Role"
        string ERPJournalCode "nullable - BC journal batch code"
        bool IsActive
    }
    Currency {
        uuid ID PK
        string Code UK "ISO 4217"
        string Name
        string Symbol
        int DecimalPlaces
        bool IsActive
    }
    CurrencySpotRate {
        uuid ID PK
        string FromCurrencyCode FK
        string ToCurrencyCode FK
        date RateDate
        decimal Rate
        string Source "default Manual - part of the uniqueness key"
        bool IsActive
    }
    GLAccount {
        uuid ID PK
        uuid CompanyID FK
        string Code "UNIQUE per company"
        string Name
        string AccountType "Asset | Liability | Equity | Revenue | Expense"
        uuid ParentGLAccountID FK
        string CurrencyCode FK
        string ExternalSystem "ERP identity (D13)"
        string ExternalAccountID
        string ExternalBankAccountNumber "BC bank account the cash account sits behind"
        bool IsActive
        bool IsSystemSeeded
        bool IsControlAccount "manual entries on it always need the CFO"
        string Description
    }
    GLAccountRole {
        uuid ID PK
        string Name UK "Cash | Accounts Receivable | Sales | Deferred Revenue | BankAccount | ..."
        string Description
        string Status "Active | Inactive"
        int Sequence "display/resolution order, default 0"
        string Cardinality "One | Many (default One); BankAccount is Many (BA-D34)"
    }
    GLAccountLink {
        uuid ID PK
        uuid GLAccountID FK
        uuid GLAccountRoleID FK
        uuid EntityID FK "polymorphic"
        string RecordID
        uuid RecordUUID "computed, persisted - UUID in RecordID"
        string Status "Pending | Active | Disabled"
        datetimeoffset StartedAt
        datetimeoffset EndedAt
        string Comments
    }
    GLAccountLinkDimension {
        uuid ID PK
        uuid GLAccountLinkID FK
        uuid DimensionID FK
        int Sequence
    }
    Dimension {
        uuid ID PK
        string Code UK
        string Name
        string Description "nullable"
        bool IsActive
        int DisplayOrder
    }
    DimensionValue {
        uuid ID PK
        uuid DimensionID FK
        string Code
        string Name
        uuid ParentDimensionValueID FK
        date EffectiveFrom
        date EffectiveTo
        bool IsActive
    }
    JournalEntryType {
        uuid ID PK
        string Code UK "Manual | Reversal | JournalEntryBatchSummary | consumer-seeded ..."
        string Name
        string Description
        bool IsSystem "accounting's own - do not repurpose"
        bool IsJournalEntryBatchSummary "exactly one flagged row (filtered UX)"
        bool IsActive
    }
    JournalEntry {
        uuid ID PK
        string EntryNumber UK "JE-CompanyCode-FY-seq gap-free"
        uuid CompanyID FK
        date EffectiveDate "future date = staged rev-rec (D15)"
        uuid EntryTypeID FK "JournalEntryType (BA-D29)"
        string Status "Pending | Batched | GLPosted"
        string Description
        uuid LinkedEntityID FK "D25 origin pair - __mj.Entity"
        string LinkedRecordID "D25 origin pair - soft by nature"
        uuid LinkedRecordUUID "computed, persisted - UUID in LinkedRecordID"
        uuid ReversesJournalEntryID FK
        uuid ReversedByJournalEntryID FK
        uuid JournalEntryBatchID FK "lock derives from batch status"
        uuid FileID FK
        datetimeoffset GLPostedAt
        string GLReferenceID
        decimal PredictedAnomalyProbability "Predictive Studio anomaly probability"
        string PredictedAnomalyRiskBand "Predictive Studio anomaly risk band"
        datetimeoffset PredictedAnomalyScoredAt "Predictive Studio score timestamp"
        string ApprovalLevel "Standard | CFO - set = manual entry needs approval"
        uuid ApprovalRequestedByUserID FK "who raised it - may not approve"
        uuid ApprovalTaskID FK "__mj_BizAppsTasks.Task"
        datetimeoffset ApprovedAt "batch candidate once set"
        uuid ApprovedByUserID FK
    }
    JournalEntryLine {
        uuid ID PK
        uuid JournalEntryID FK
        int LineNumber "UNIQUE per JE"
        uuid GLAccountID FK
        decimal DebitAmount "one side only"
        decimal CreditAmount
        string OriginalCurrencyCode FK
        decimal OriginalDebitAmount
        decimal OriginalCreditAmount
        decimal ExchangeRateUsed
        string Description
    }
    JournalEntryLineDimension {
        uuid ID PK
        uuid JournalEntryLineID FK
        uuid DimensionID FK
        uuid DimensionValueID FK
    }
    ExternalAccountingSystem {
        string Code PK "BusinessCentral | QuickBooks | NetSuite | Sage | Xero | Other"
        string Name
        string Description "nullable"
        bool IsDefault "at most one default (UX_ExternalAccountingSystem_SingleDefault)"
        bool IsActive
    }
    JournalEntryBatch {
        uuid ID PK
        string JournalEntryBatchNumber UK "global sequence"
        uuid CompanyID FK
        date PostingDate "must match the GL (D8)"
        uuid SummaryJournalEntryID FK "summary JE (type flagged IsJournalEntryBatchSummary)"
        string TargetSystem FK "ExternalAccountingSystem.Code"
        string Status "Pending | Approved | Sent | Posted | Failed | Cancelled | Archived"
        datetimeoffset BatchedAt
        uuid BatchedByUserID FK
        datetimeoffset ApprovedAt
        uuid ApprovedByUserID FK
        string ApprovedContentHash "SHA-256 seal written at approval (#183)"
        string ArchiveReason
        datetimeoffset ArchivedAt
        uuid ArchivedByUserID FK
        string CancelReason
        datetimeoffset CancelledAt
        uuid CancelledByUserID FK
        datetimeoffset ERPNotPostedConfirmedAt
        uuid ERPNotPostedConfirmedByUserID FK
        string ERPNotPostedBasis "ERPLookup | UserAttested"
        int TotalEntries
        decimal TotalDebits
        decimal TotalCredits
        uuid ApprovalTaskID "FK to __mj_BizAppsTasks.Task (#22)"
        datetimeoffset ApprovalTaskRaisedAt
        string ExternalJournalEntryBatchRef
        datetimeoffset SentAt
        uuid SentByUserID FK
        int SendAttemptCount
        datetimeoffset PostedAt
        datetimeoffset SealMismatchDetectedAt
        datetimeoffset ERPPostUnconfirmedAt "nullable - set once (50040) when ERP outcome is unconfirmed"
        string ErrorMessage
    }
    JournalEntrySequence {
        uuid CompanyID PK
        int FiscalYear PK
        int NextSequenceNumber
    }
    JournalEntryBatchSequence {
        int ID PK "singleton = 1"
        int NextSequenceNumber
    }
    TaxAuthority {
        uuid ID PK
        string Code UK
        string Name
        string CountryCode
        bool IsActive
    }
    TaxJurisdiction {
        uuid ID PK
        uuid TaxAuthorityID FK
        string Code UK
        string Name
        string CountryCode
        string RegionCode
        string PostalCode
        string PostalCodeStart
        string PostalCodeEnd
        string CityName
        uuid ParentTaxJurisdictionID FK
        bool IsActive
    }
    TaxCategory {
        string Code PK "Standard | Reduced | Zero | Exempt | Custom | ..."
        string Name
        string Description "nullable"
        bool IsActive
    }
    TaxRate {
        uuid ID PK
        uuid TaxJurisdictionID FK
        string TaxCategory FK "TaxCategory.Code"
        decimal Rate "0..1"
        date EffectiveFrom
        date EffectiveTo
        string Source "free text, default Manual - no CHECK"
    }
    TaxLiability {
        uuid ID PK
        uuid CompanyID FK
        uuid TaxAuthorityID FK
        uuid TaxJurisdictionID FK
        decimal AccruedAmount
        decimal RemittedAmount
        string Status "Open | Filed | Paid | PartiallyPaid"
        date DueDate
        string FilingFrequency
    }
    CompanyTaxNexus {
        uuid ID PK
        uuid CompanyID FK "__mj.Company - OUR legal entity"
        uuid TaxJurisdictionID FK
        string NexusType "Economic | Physical | Marketplace | Voluntary"
        string RegistrationNumber
        date RegisteredFrom
        date RegisteredTo
        date ObligationEndsAt "trailing nexus"
        string Status "Active | Inactive"
        string Comments
    }
    FinanceExceptionType {
        uuid ID PK
        string Code UK "detector key, never renamed"
        string Name
        string Description "nullable"
        string OwningApp "orders | sales | accounting - free text, no CHECK"
        bool IsActive
        string Configuration "JSON object (ISJSON check) - detector thresholds"
    }
    FinanceException {
        uuid ID PK
        uuid FinanceExceptionTypeID FK "UQ with DedupeKey"
        uuid SourceEntityID FK "polymorphic source pair - __mj.Entity"
        string SourceRecordID
        uuid SourceRecordUUID "computed, persisted - UUID in SourceRecordID"
        uuid CompanyID FK
        decimal Amount "nullable"
        date ExceptionDate "its month is the close it blocks"
        datetimeoffset DetectedAt
        string Summary
        string DedupeKey "UQ with FinanceExceptionTypeID"
        uuid SourceCreatedByUserID FK "nullable - may not clear"
        bool CreatorUnresolved
        string Status "Open | Reviewed | Corrected"
        uuid ReviewedByUserID FK "nullable"
        datetimeoffset ReviewedAt "nullable"
        string ReviewNote "nullable"
    }
    UserCompanyRole {
        uuid ID PK
        uuid UserID FK
        uuid CompanyID FK
        uuid RoleID FK
        bool IsActive
    }
```

---

## 1. Company, profile & currency

```mermaid
erDiagram
    Company ||--o| AccountingCompanyProfile : "IS-A Disjoint - same UUID"
    User ||--o{ AccountingCompanyProfile : "ApprovalCFOUserID"
    Role |o--o{ AccountingCompanyProfile : "ManualJournalEntryApproverRoleID"
    Currency ||--o{ AccountingCompanyProfile : "Functional / Reporting currency"
    AccountingCompanyProfile |o--o{ AccountingCompanyProfile : "ParentAccountingCompanyID - nests, no cycles"

    AccountingCompanyProfile {
        uuid ID PK "IS-A: same UUID as parent Company (no own PK gen)"
        string CompanyCode UK "JE numbering, uppercase"
        string EntityType "LegalEntity | Subsidiary | Division | ..."
        string LegalStructureType "nullable"
        date IncorporationDate "nullable"
        string JurisdictionCountry "ISO 3166-1, nullable"
        string JurisdictionRegion "nullable"
        string FederalTaxID "nullable"
        string OperatingTimeZone "optional override - blank inherits business zone"
        string FunctionalCurrencyCode FK "JEs post in this"
        string ReportingCurrencyCode FK "nullable"
        int FiscalYearStartMonth
        int FiscalYearStartDay
        date PostingStartDate "nullable - entries dated before it never batch"
        date BooksClosedThroughDate "nullable - dates on or before it are in a closed month"
        uuid ParentAccountingCompanyID FK "nullable - Division/Department/Branch use the legal entity found up this chain"
        uuid ApprovalCFOUserID FK "batch approver - a security identity"
        decimal ManualJournalEntryApprovalThreshold "nullable - at or below: approver role; above: CFO; empty = off"
        uuid ManualJournalEntryApproverRoleID FK "nullable - __mj.Role; empty sends every manual entry to the CFO"
        string ERPJournalCode "nullable - BC journal batch code (#399)"
        bool IsActive
    }
    Currency {
        uuid ID PK
        string Code UK "ISO 4217, seeded"
        string Name
        string Symbol
        int DecimalPlaces "default 2"
        bool IsActive
    }
```

**Absent by design:** the five default-GL-account FK columns — company defaults are
company-level `GLAccountLink` rows (D12). `CurrencySpotRate` exists (from/to/rate/date) for
future FX; FX computation itself is upstream (D16).

---

## 2. Chart of accounts, roles & account links

```mermaid
erDiagram
    Company ||--o{ GLAccount : "CompanyID - company-owned COA"
    GLAccount |o--o{ GLAccount : "ParentGLAccountID - hierarchy"
    GLAccount ||--o{ GLAccountLink : "GLAccountID"
    GLAccountRole ||--o{ GLAccountLink : "GLAccountRoleID"
    GLAccountLink ||--o{ GLAccountLinkDimension : "GLAccountLinkID"
    Dimension ||--o{ GLAccountLinkDimension : "DimensionID"

    GLAccount {
        uuid ID PK
        uuid CompanyID FK
        string Code "ERP code - UNIQUE per company"
        string Name
        string AccountType "Asset | Liability | Equity | Revenue | Expense"
        uuid ParentGLAccountID FK "nullable"
        string CurrencyCode FK "nullable"
        string ExternalSystem "nullable - ERP identity lives HERE (D13)"
        string ExternalAccountID "nullable"
        string ExternalBankAccountNumber "nullable - BC bank account No.; lines post to the bank account"
        bool IsActive
        bool IsSystemSeeded "minimal ~10-12 account seed"
        bool IsControlAccount "default 0 - a manual entry with a line on it always needs the Approval CFO"
        string Description
    }
    GLAccountRole {
        uuid ID PK
        string Name UK "Cash | Accounts Receivable | Sales | Deferred Revenue | BankAccount | ... - orders resolves by exact Name"
        string Description
        string Status "Active | Inactive"
        int Sequence "display/resolution order, default 0"
        string Cardinality "One | Many (default One); tie guard + single resolve only for One (BA-D34)"
    }
    GLAccountLink {
        uuid ID PK
        uuid GLAccountID FK
        uuid GLAccountRoleID FK
        uuid EntityID FK "polymorphic: Company | Product | ProductCategory | ProductType"
        string RecordID "target record (NVARCHAR 400)"
        uuid RecordUUID "computed, persisted - UUID in RecordID"
        string Status "Pending | Active | Disabled"
        datetimeoffset StartedAt "nullable window"
        datetimeoffset EndedAt "nullable, > StartedAt"
        string Comments "nullable"
    }
    GLAccountLinkDimension {
        uuid ID PK
        uuid GLAccountLinkID FK
        uuid DimensionID FK
        int Sequence "UNIQUE (link, dimension)"
    }
```

**Resolution walk:** product link → product-company's own category tree → product type → company
default → loud tripwire. Cross-company links hard-blocked; revenue side anchors to the product-company,
AR/cash side to the order-owning company (§5.3).

---

## 2b. Intercompany account matching (BA-D26..D28, merged 2026-07-26)

```mermaid
erDiagram
    Company ||--o{ IntercompanyAccountMatch : "SourceCompanyID / TargetCompanyID"
    GLAccount ||--o{ IntercompanyAccountMatch : "DueToGLAccountID / DueFromGLAccountID"
    IntercompanyAccountMatch ||--o{ IntercompanyAccountMatchDimension : ""
    Dimension ||--o{ IntercompanyAccountMatchDimension : ""
    DimensionValue |o--o{ IntercompanyAccountMatchDimension : "nullable pin"

    IntercompanyAccountMatch {
        uuid ID PK
        uuid SourceCompanyID FK "ORDERED - Source owes Target (BA-D27)"
        uuid TargetCompanyID FK
        uuid DueToGLAccountID FK "Source's LIABILITY (trg 50024/50026)"
        uuid DueFromGLAccountID FK "Target's ASSET (trg 50025/50026)"
        string Status "Pending | Active | Disabled (default Pending)"
        datetimeoffset StartedAt "latest-StartedAt wins; ties rejected (entity server + UX_IntercompanyAccountMatch_Active_Pair_Start)"
        datetimeoffset EndedAt "nullable"
        string Comments "nullable"
    }
    IntercompanyAccountMatchDimension {
        uuid ID PK
        uuid IntercompanyAccountMatchID FK
        string Side "DueTo | DueFrom - the two legs sit on different books"
        uuid DimensionID FK
        uuid DimensionValueID FK "nullable - NULL = value from context (trg 50027)"
        int Sequence
    }
```

The per-company-pair lookup answering: when Source collects cash settling Target's line, which two
accounts carry the obligation? Orders (the payment emitter) builds the entries; accounting owns the
mapping. A missing pair is a HARD failure at emit time — never a fallback (a guessed account still
balances). Resolution: `AccountingEngineBase.ResolveIntercompanyAccounts`.

---

## 3. Journal entries, lines & dimensions

```mermaid
erDiagram
    Company ||--o{ JournalEntry : "CompanyID NOT NULL - single-company (D3)"
    JournalEntry ||--|{ JournalEntryLine : "balanced - SUM Dr = SUM Cr on lock"
    GLAccount ||--o{ JournalEntryLine : "GLAccountID - must match header company (trigger)"
    JournalEntry |o--o| JournalEntry : "Reverses / ReversedBy - pen not pencil"
    Task |o--o{ JournalEntry : "ApprovalTaskID - manual entry approval (golive #353)"
    JournalEntryLine ||--o{ JournalEntryLineDimension : "line tags"
    Dimension ||--o{ JournalEntryLineDimension : "DimensionID"
    Dimension ||--o{ DimensionValue : "DimensionID"
    DimensionValue ||--o{ JournalEntryLineDimension : "DimensionValueID"

    JournalEntry {
        uuid ID PK
        string EntryNumber UK "JE-CompanyCode-FY-seq, gap-free per company (D19)"
        uuid CompanyID FK
        date EffectiveDate "accounting date - NO period FK (D2); future date = staged rev-rec (D15)"
        uuid EntryTypeID FK "JournalEntryType (BA-D29) - consumer-extensible lookup"
        string Status "Pending | Batched | GLPosted"
        string Description
        uuid LinkedEntityID FK "D25 origin pair - __mj.Entity"
        string LinkedRecordID "D25 origin pair - soft by nature"
        uuid LinkedRecordUUID "computed, persisted - UUID in LinkedRecordID"
        uuid ReversesJournalEntryID FK "nullable - reverser typed Code=Reversal (50012)"
        uuid ReversedByJournalEntryID FK "nullable"
        uuid JournalEntryBatchID FK "nullable - member lock derives from batch status"
        uuid FileID FK "nullable - source document"
        datetimeoffset GLPostedAt "GL roundtrip - mutable after lock"
        string GLReferenceID "GL roundtrip"
        decimal PredictedAnomalyProbability "Predictive Studio anomaly probability"
        string PredictedAnomalyRiskBand "Predictive Studio anomaly risk band"
        datetimeoffset PredictedAnomalyScoredAt "Predictive Studio score timestamp"
        string ApprovalLevel "Standard | CFO - set = manual entry needs approval"
        uuid ApprovalRequestedByUserID FK "who raised it - may not approve"
        uuid ApprovalTaskID FK "__mj_BizAppsTasks.Task"
        datetimeoffset ApprovedAt "batch candidate once set"
        uuid ApprovedByUserID FK
    }
    JournalEntryLine {
        uuid ID PK
        uuid JournalEntryID FK
        int LineNumber "UNIQUE per JE, > 0"
        uuid GLAccountID FK
        decimal DebitAmount "exactly ONE side, > 0 (CHECK)"
        decimal CreditAmount
        string OriginalCurrencyCode FK "nullable - FX source"
        decimal OriginalDebitAmount "nullable, paired + rate required"
        decimal OriginalCreditAmount "nullable"
        decimal ExchangeRateUsed "nullable"
        string Description
    }
    JournalEntryLineDimension {
        uuid ID PK
        uuid JournalEntryLineID FK "frozen once the JE is Batched/GLPosted (trg_JELD_Immutability, 50033)"
        uuid DimensionID FK "UNIQUE (line, dimension)"
        uuid DimensionValueID FK
    }
    Dimension {
        uuid ID PK
        string Code UK
        string Name
        string Description "nullable"
        bool IsActive
        int DisplayOrder
    }
    DimensionValue {
        uuid ID PK
        uuid DimensionID FK
        string Code "UNIQUE per dimension"
        string Name
        uuid ParentDimensionValueID FK "nullable hierarchy"
        date EffectiveFrom "nullable"
        date EffectiveTo "nullable"
        bool IsActive
    }
```

---

## 4. JE origin lineage (D25 polymorphic origin pair) + entry types (BA-D29)

```mermaid
erDiagram
    Entity ||--o{ JournalEntry : "LinkedEntityID - __mj.Entity"
    JournalEntryType ||--o{ JournalEntry : "EntryTypeID"

    JournalEntryType {
        uuid ID PK
        string Code UK "Manual | Reversal | JournalEntryBatchSummary | consumer-seeded ..."
        string Name
        string Description "nullable"
        bool IsSystem "accounting's own - never repurpose or delete"
        bool IsJournalEntryBatchSummary "exactly ONE flagged row (filtered unique index)"
        bool IsActive "inactive = no NEW entries; history keeps it"
    }
```

**Origin lineage (D25):** every JE has at most ONE causal source record — `LinkedEntityID` (hard FK
to `__mj.Entity`) + `LinkedRecordID` (the target's PK, NVARCHAR 400 — soft by nature, the record
lives in a downstream schema). Both NULL = manual JE (`CK_JournalEntry_LinkedPair`). This replaced
the per-entity soft-ref columns AND the `JournalEntryLink` table.

**Entry types (BA-D29, issue #24):** the classification is an extensible lookup, not a closed enum.
Accounting seeds only its ledger-mechanics rows (`IsSystem=1`, via `metadata/journal-entry-types/`):
Manual, Reversal, Adjustment, OpeningBalance, JournalEntryBatchSummary, FXRevaluation, PeriodEndAccrual,
Writeoff. Domain types (OrderBooking, PaymentReceipt, ...) are seeded by their owning app via
`mj sync push`. Triggers 50012 (reversal typing) and 50023 (summary coherence) join this table.

---

## 5. Batching & ERP dispatch (summary-JE model)

```mermaid
erDiagram
    Company ||--o{ JournalEntryBatch : "CompanyID NOT NULL - single-company (D7)"
    ExternalAccountingSystem ||--o{ JournalEntryBatch : "TargetSystem (#68)"
    JournalEntryBatch ||--o{ JournalEntry : "JournalEntryBatchID - members AND the summary (discriminated by the type IsJournalEntryBatchSummary flag)"
    JournalEntryBatch |o--o| JournalEntry : "SummaryJournalEntryID - coherence trigger 50023"
    User ||--o{ JournalEntryBatch : "BatchedBy / ApprovedBy / ArchivedBy / CancelledBy / ERPNotPostedConfirmedBy / SentBy"

    ExternalAccountingSystem {
        string Code PK "BusinessCentral | QuickBooks | NetSuite | Sage | Xero | Other"
        string Name
        string Description "nullable"
        bool IsDefault "at most one default (UX_ExternalAccountingSystem_SingleDefault)"
        bool IsActive
    }
    JournalEntryBatch {
        uuid ID PK
        string JournalEntryBatchNumber UK "global sequence"
        uuid CompanyID FK
        date PostingDate "singular, accountant-set - must match the GL (D8)"
        uuid SummaryJournalEntryID FK "type IsJournalEntryBatchSummary, EffectiveDate=PostingDate, same JournalEntryBatchID"
        string TargetSystem FK "ExternalAccountingSystem.Code (#68)"
        string Status "Pending | Approved | Sent | Posted | Failed | Cancelled | Archived"
        datetimeoffset BatchedAt
        uuid BatchedByUserID FK
        datetimeoffset ApprovedAt "nullable"
        uuid ApprovedByUserID FK "nullable"
        string ApprovedContentHash "nullable - SHA-256 of the approved content, frozen; dispatch compares it (#183)"
        string ArchiveReason "nullable - required when Archived (CK_JournalEntryBatch_ArchiveAudit)"
        datetimeoffset ArchivedAt "nullable"
        uuid ArchivedByUserID FK "nullable"
        string CancelReason "nullable - required when cancelled after approval (CK_JournalEntryBatch_CancelAudit)"
        datetimeoffset CancelledAt "nullable"
        uuid CancelledByUserID FK "nullable"
        datetimeoffset ERPNotPostedConfirmedAt "nullable - required when a batch that was sent is cancelled (CK_JournalEntryBatch_CancelERPCheck)"
        uuid ERPNotPostedConfirmedByUserID FK "nullable"
        string ERPNotPostedBasis "nullable - ERPLookup | UserAttested; how not-posted was established (CK_JournalEntryBatch_ERPNotPostedBasis)"
        int TotalEntries "control totals"
        decimal TotalDebits
        decimal TotalCredits
        uuid ApprovalTaskID "FK to __mj_BizAppsTasks.Task (#22) - both-or-neither with RaisedAt (CHECK); unique when set, set once (50035, #313)"
        datetimeoffset ApprovalTaskRaisedAt "nullable - set with ApprovalTaskID, then frozen (50035)"
        string ExternalJournalEntryBatchRef "nullable"
        datetimeoffset SentAt "nullable - latest send; a retry overwrites it"
        uuid SentByUserID FK "nullable - whose dispatch last entered Sent (#184)"
        int SendAttemptCount "dispatch attempts that entered Sent; each send must advance it by one (trg_JournalEntryBatch_SendOnce, 50030)"
        datetimeoffset PostedAt "nullable"
        datetimeoffset SealMismatchDetectedAt "nullable - a retry recorded it Posted from the ERP over a broken seal; set only then, frozen after (50034, #216)"
        datetimeoffset ERPPostUnconfirmedAt "nullable - set once (50040, #414) when an ERP post returns an unconfirmed outcome"
        string ErrorMessage "nullable"
    }
```

**Lock model (derived, one machinery):** member + summary JEs lock preliminarily at build
(`Batched`, batch still `Pending` — reversible unlock sanctioned), and at approval for as long as
the batch stays approved, `GLPosted` at post. Batch content is frozen (trg_JournalEntryBatch_Immutability)
from `Approved` on, `Failed` included. `Cancelled` — from `Pending`, `Approved` or `Failed` —
releases the members: the unlock is sanctioned while the owning batch is `Pending` or `Cancelled`,
and a batch becomes `Cancelled` only with its summary pointer cleared — in the same update, or by
regenerate's teardown before it (#183, #213). `Posted`, `Cancelled` and `Archived` are terminal, no batch returns to `Pending`,
only a `Pending` batch is approved, only a `Sent` batch becomes `Posted` or `Failed` (#221), a `Sent` batch is not archived, and a `Cancelled` batch's content, approval pair and
cancel audit are frozen (50031 / 50009). The cancel audit and the ERP check are written only by the
update that cancels the batch, the archive audit (`ArchiveReason`, `ArchivedAt`, `ArchivedByUserID`) only by the
update that archives it, and `SentAt` is never cleared once set (50032; `trg_JournalEntryBatch_SendOnce`
fires first, so a caller clearing it sees 50030). The send stamp — `SentAt`,
`SentByUserID`, `SendAttemptCount` — changes only on a send, which must start from `Approved` or `Failed`
and advance the count by one (50030). A locked entry's lines and their dimension tags are frozen too
(50006, 50033, #216); a `Failed` retry that finds the batch already in the ERP is recorded `Posted`
even over a broken seal, and `SealMismatchDetectedAt` flags it. That flag is written only by the
`Sent` → `Posted` update of a retry (`SendAttemptCount` above 1) and is never changed or cleared
after; no insert carries it (50034). The approval Task pointer is set once, by the build: once
`ApprovalTaskID` is set, neither it nor `ApprovalTaskRaisedAt` changes or clears, in any status
(`trg_JournalEntryBatch_ApprovalTaskSetOnce`, 50035), and `UQ_JournalEntryBatch_ApprovalTaskID` keeps two
batches from naming the same Task (#313). `Archived` keeps the members
locked for good. Summary is excluded from netting/count/sweep via its type's `IsJournalEntryBatchSummary` flag (the
discriminator). Footing is checked in code, by `JournalEntryBatchEntityServer` at approval and again
at dispatch; whether a database trigger should also assert it is still open
(`plans/bizapps-accounting-master.md` §6, item 6).

---

## 6. Numbering sequences

```mermaid
erDiagram
    Company ||--o{ JournalEntrySequence : "per-company per-FY (D19)"

    JournalEntrySequence {
        uuid CompanyID PK "composite PK"
        int FiscalYear PK
        int NextSequenceNumber "> 0, gap-free via HOLDLOCK sproc"
    }
    JournalEntryBatchSequence {
        int ID PK "singleton = 1"
        int NextSequenceNumber "global batch numbering"
    }
```

---

## 7. Tax (data recorded from a third-party engine — D17)

```mermaid
erDiagram
    TaxAuthority ||--o{ TaxJurisdiction : "TaxAuthorityID"
    TaxJurisdiction |o--o{ TaxJurisdiction : "ParentTaxJurisdictionID - nesting"
    TaxJurisdiction ||--o{ TaxRate : "snapshot of engine-returned rates"
    TaxCategory ||--o{ TaxRate : "TaxCategory (#445)"
    Company ||--o{ TaxLiability : "CompanyID"

    TaxAuthority {
        uuid ID PK
        string Code UK
        string Name
        string CountryCode "nullable, CHAR(2)"
        bool IsActive
    }
    TaxJurisdiction {
        uuid ID PK
        uuid TaxAuthorityID FK
        string Code UK
        string Name
        string CountryCode "nullable"
        string RegionCode "nullable"
        string PostalCode "nullable - exact match"
        string PostalCodeStart "nullable - range match"
        string PostalCodeEnd "nullable"
        string CityName "nullable"
        uuid ParentTaxJurisdictionID FK "nullable - state > county > city nesting"
        bool IsActive
    }
    TaxCategory {
        string Code PK "Standard | Reduced | Zero | Exempt | Custom | OutOfScope | Publications | Groceries | DigitalGoods"
        string Name
        string Description "nullable"
        bool IsActive
    }
    TaxRate {
        uuid ID PK
        uuid TaxJurisdictionID FK
        string TaxCategory FK "TaxCategory.Code (#445)"
        decimal Rate "DECIMAL(9,6), 0..1 - NOT (7,4); 4dp cannot hold e.g. San Mateo 9.375%"
        date EffectiveFrom
        date EffectiveTo "nullable, >= From"
        string Source "free text, default Manual - NO CHECK, so a new rate feed is data not a migration"
    }
    TaxLiability {
        uuid ID PK
        uuid CompanyID FK
        uuid TaxAuthorityID FK
        uuid TaxJurisdictionID FK
        decimal AccruedAmount ">= 0"
        decimal RemittedAmount ">= 0"
        string Status "Open | Filed | Paid | PartiallyPaid"
        date DueDate "nullable"
        string FilingFrequency "Monthly | Quarterly | SemiAnnual | Annual | OnDemand (nullable)"
    }
```

### 7b. CompanyTaxNexus — where OUR legal entity must collect

```mermaid
erDiagram
    Company ||--o{ CompanyTaxNexus : "CompanyID (__mj.Company)"
    TaxJurisdiction ||--o{ CompanyTaxNexus : "TaxJurisdictionID"

    CompanyTaxNexus {
        uuid ID PK
        uuid CompanyID FK
        uuid TaxJurisdictionID FK
        string NexusType "Economic | Physical | Marketplace | Voluntary (default Economic)"
        string RegistrationNumber "nullable"
        date RegisteredFrom
        date RegisteredTo "nullable, >= From"
        date ObligationEndsAt "nullable - trailing nexus, may outlast RegisteredTo"
        string Status "Active | Inactive (default Active)"
        string Comments "nullable"
    }
```

Unique on `(CompanyID, TaxJurisdictionID, RegisteredFrom)`, so one company can re-register in the
same jurisdiction over time without colliding. `NexusType` records **why** the obligation exists —
Economic (crossed a revenue/transaction threshold), Physical (people, property or inventory in the
state), Marketplace (a facilitator law attributes it), or Voluntary (registered without being
required, a real and deliberate choice). `ObligationEndsAt` is separate from `RegisteredTo` because
**trailing nexus** means the duty to collect routinely outlasts the registration itself.

Calculation is delegated (D17); these tables record, never author, rates. Both tax tables are about
the **seller**: `TaxLiability` is what our company owes, `CompanyTaxNexus` is where it is obliged to
collect in the first place.

> **Buyer-side taxability is NOT here.** `CustomerTaxProfile` was dropped from this schema
> — "is this CUSTOMER exempt" is a customer-shaped concern, and accounting is the general JE/ERP
> engine. It now lives in **bizapps-orders as `CustomerTaxExemption`**, where customer attributes
> start. Any tax-category scope belongs there too, keyed by an accounting-owned tax category rather
> than an orders product reference (BA-D30).

---

## 8. Permissions (planned — D21)

```mermaid
erDiagram
    User ||--o{ UserCompanyRole : "UserID"
    Company ||--o{ UserCompanyRole : "CompanyID"
    Role ||--o{ UserCompanyRole : "RoleID - per-company User | Approver | Admin + unscoped Global Admin"

    UserCompanyRole {
        uuid ID PK
        uuid UserID FK
        uuid CompanyID FK
        uuid RoleID FK
        bool IsActive
    }
```

RLS on all four operations rides one Accounting MJ role, scoped per company by this grant
table; the batch approver enforced at approval is the company's Accounting Approver.

---

## 9. Accounting engine extensions (ERP provider layer Rev 2)

Host-visible registry for Open App run-extensions the accounting engine invokes around its
verbs (`SyncMasterData`, `PostJournalBatch`, later others). Accounting does **not** seed rows;
FP&A (and later payroll, expense) insert their own. Hook participation is on
`BaseAccountingEngineExtension` getters / Before-After overrides, not columns. ERP provider
plugins are **not** rows here — they stay ClassFactory on `BaseAccountingERPProvider`.

```mermaid
erDiagram
    Company ||--o{ AccountingEngineExtension : "CompanyID nullable — NULL = all companies"

    AccountingEngineExtension {
        uuid ID PK
        string Code UK "stable engine key; unique"
        string Name "Explorer / dashboard display"
        string Description "nullable — owning app and what it writes"
        string DriverClass "ClassFactory key for the subclass"
        string Status "Active | Disabled (default Active)"
        int Sequence "run order; ties break on Code"
        uuid CompanyID FK "nullable"
        string Configuration "JSON bag; NULL = class/engine defaults"
    }
```


---

## 10. Finance exceptions (golive #279)

The month-end review list. Detectors in consuming apps raise rows through
`Accounting.RaiseFinanceExceptions` (idempotent on type + `DedupeKey`; a repeat refreshes an Open
row's creator fields and summary), and accounting raises `ERP_POSTING_NOT_READ_BACK` itself when a
batch the ERP accepted cannot be read back; a reviewer who did not create the source record clears
them through `Accounting.ClearFinanceException`, holding `MJ.BizApps.Accounting.FinanceExceptions.Clear`
(the Finance role) or, where a host has granted them, the per-type, unattributed-creator or
escalated-creator right (golive #320 §4; `docs/lifecycle-hooks.md` §2c). `Open → Reviewed | Corrected`, both
terminal; `FinanceExceptionEntityServer` refuses any other status change and any delete. A company's
month is ready to close when it has no Open rows (saved query "Finance Exceptions Ready To Close");
saved query "Finance Exceptions Cleared" lists every clearing decision by month.
The six types and their thresholds are seeded by `metadata/finance-exception-types`.

```mermaid
erDiagram
    FinanceExceptionType ||--o{ FinanceException : "FinanceExceptionTypeID"
    Entity ||--o{ FinanceException : "SourceEntityID (polymorphic source pair)"
    Company ||--o{ FinanceException : "CompanyID"
    User |o--o{ FinanceException : "SourceCreatedByUserID / ReviewedByUserID"

    FinanceExceptionType {
        uuid ID PK
        string Code UK "PROGRESS_JUDGMENT_CALL | PROGRESS_UNATTESTED | WON_DEAL_ORDER_NOT_CONFIRMED | PRICE_BELOW_ENGINE_UNAPPROVED | OVERLAPPING_SUBSCRIPTION | ERP_POSTING_NOT_READ_BACK"
        string Name
        string Description "nullable"
        string OwningApp "orders | sales | accounting - free text, no CHECK"
        bool IsActive "inactive = detector and raise skip"
        string Configuration "JSON object (ISJSON check) - detector thresholds"
    }
    FinanceException {
        uuid ID PK
        uuid FinanceExceptionTypeID FK "UQ with DedupeKey"
        uuid SourceEntityID FK
        string SourceRecordID "source record PK"
        uuid SourceRecordUUID "computed, persisted - UUID in SourceRecordID"
        uuid CompanyID FK
        decimal Amount "nullable, 19,4"
        date ExceptionDate "its month is the close it blocks"
        datetimeoffset DetectedAt
        string Summary
        string DedupeKey "UQ with FinanceExceptionTypeID"
        uuid SourceCreatedByUserID FK "nullable - may not clear"
        bool CreatorUnresolved "creator has no linked login"
        string Status "Open | Reviewed | Corrected"
        uuid ReviewedByUserID FK "nullable; required once terminal"
        datetimeoffset ReviewedAt "nullable; required once terminal"
        string ReviewNote "nullable; NULL while Open"
    }
```
