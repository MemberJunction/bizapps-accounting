import { BaseEntity, EntitySaveOptions, EntityDeleteOptions, CompositeKey, ValidationResult, ValidationErrorInfo, ValidationErrorType, Metadata, ProviderType, DatabaseProviderBase, RunView } from "@memberjunction/core";
import { RegisterClass, UUIDsEqual } from "@memberjunction/global";
import { z } from "zod";

export const loadModule = () => {
  // no-op, only used to ensure this file is a valid module and to allow easy loading
}

     
 
/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Accounting Company Profiles
 */
export const mjBizAppsAccountingAccountingCompanyProfileSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
        * * Description: Primary key AND foreign key to __mj.Company.ID. Same UUID as the parent Company row — this is the IsA pattern (BA-D9).`),
    EntityType: z.union([z.literal('Branch'), z.literal('CostCenter'), z.literal('Department'), z.literal('Division'), z.literal('JointVenture'), z.literal('LegalEntity'), z.literal('Other'), z.literal('Partner'), z.literal('Subsidiary')]).describe(`
        * * Field Name: EntityType
        * * Display Name: Entity Type
        * * SQL Data Type: nvarchar(30)
        * * Default Value: Subsidiary
    * * Value List Type: List
    * * Possible Values 
    *   * Branch
    *   * CostCenter
    *   * Department
    *   * Division
    *   * JointVenture
    *   * LegalEntity
    *   * Other
    *   * Partner
    *   * Subsidiary
        * * Description: What kind of entity this is in the accounting structure: LegalEntity | Subsidiary | Division | Department | Branch | Partner | JointVenture | CostCenter | Other.`),
    LegalStructureType: z.union([z.literal('C-Corp'), z.literal('International-GmbH'), z.literal('International-Ltd'), z.literal('International-Other'), z.literal('International-Pty'), z.literal('LLC'), z.literal('NonProfit-501c3'), z.literal('NonProfit-501c6'), z.literal('Other'), z.literal('Partnership'), z.literal('S-Corp'), z.literal('SoleProprietorship')]).nullable().describe(`
        * * Field Name: LegalStructureType
        * * Display Name: Legal Structure Type
        * * SQL Data Type: nvarchar(30)
    * * Value List Type: List
    * * Possible Values 
    *   * C-Corp
    *   * International-GmbH
    *   * International-Ltd
    *   * International-Other
    *   * International-Pty
    *   * LLC
    *   * NonProfit-501c3
    *   * NonProfit-501c6
    *   * Other
    *   * Partnership
    *   * S-Corp
    *   * SoleProprietorship
        * * Description: Legal structure: LLC | C-Corp | S-Corp | Partnership | SoleProprietorship | NonProfit-501c3 | NonProfit-501c6 | International-Ltd | International-GmbH | International-Pty | International-Other | Other. Only meaningful when EntityType is a legal entity / subsidiary / partner.`),
    IncorporationDate: z.date().nullable().describe(`
        * * Field Name: IncorporationDate
        * * Display Name: Incorporation Date
        * * SQL Data Type: date
        * * Description: Date the entity was legally incorporated/registered.`),
    JurisdictionCountry: z.string().nullable().describe(`
        * * Field Name: JurisdictionCountry
        * * Display Name: Jurisdiction Country
        * * SQL Data Type: char(2)
        * * Description: ISO 3166-1 alpha-2 country code where this entity is incorporated. Free-form; not FK-constrained to keep dependency on geography modeling clean.`),
    JurisdictionRegion: z.string().nullable().describe(`
        * * Field Name: JurisdictionRegion
        * * Display Name: Jurisdiction Region
        * * SQL Data Type: nvarchar(50)
        * * Description: State/province sub-national region, free-form.`),
    FederalTaxID: z.string().nullable().describe(`
        * * Field Name: FederalTaxID
        * * Display Name: Federal Tax ID
        * * SQL Data Type: nvarchar(40)
        * * Description: Federal tax identifier — EIN (US), ABN (Australia), VAT registration (EU), etc.`),
    OperatingTimeZone: z.string().nullable().describe(`
        * * Field Name: OperatingTimeZone
        * * Display Name: Operating Time Zone
        * * SQL Data Type: nvarchar(60)
        * * Description: Optional IANA time-zone name (e.g. 'America/Chicago') that overrides the business time zone (BizApps.BusinessTimeZone) for this company. Display only: timestamps are stored in UTC and "today" / cutoff calculations use the business time zone. Leave blank to inherit it.`),
    CompanyCode: z.string().describe(`
        * * Field Name: CompanyCode
        * * Display Name: Company Code
        * * SQL Data Type: nvarchar(20)
        * * Description: Short code used in JE numbering ('JE-{CompanyCode}-{FY}-{seq}'). Uppercase alphanumeric + dash/underscore. UNIQUE per deployment (BA-D15).`),
    FunctionalCurrencyCode: z.string().describe(`
        * * Field Name: FunctionalCurrencyCode
        * * Display Name: Functional Currency Code
        * * SQL Data Type: char(3)
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Currencies (vwCurrencies.Code)
        * * Description: ISO 4217 currency code (CHAR(3)) for the functional currency. All JEs post in this currency; original-currency triple on JE lines records the source-transaction currency when different (BA-D10).`),
    ReportingCurrencyCode: z.string().nullable().describe(`
        * * Field Name: ReportingCurrencyCode
        * * Display Name: Reporting Currency Code
        * * SQL Data Type: char(3)
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Currencies (vwCurrencies.Code)
        * * Description: Reporting currency for consolidation. NULL = same as functional currency.`),
    FiscalYearStartMonth: z.number().describe(`
        * * Field Name: FiscalYearStartMonth
        * * Display Name: Fiscal Year Start Month
        * * SQL Data Type: tinyint
        * * Default Value: 1
        * * Description: Calendar month (1-12) when the fiscal year begins. Default 1 (Jan-start calendar).`),
    FiscalYearStartDay: z.number().describe(`
        * * Field Name: FiscalYearStartDay
        * * Display Name: Fiscal Year Start Day
        * * SQL Data Type: tinyint
        * * Default Value: 1
        * * Description: Calendar day-of-month (1-31) when the fiscal year begins. Default 1.`),
    ParentAccountingCompanyID: z.string().nullable().describe(`
        * * Field Name: ParentAccountingCompanyID
        * * Display Name: Parent Accounting Company
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Accounting Company Profiles (vwAccountingCompanyProfiles.ID)
        * * Description: The company this profile sits under. A Division, Department or Branch keeps no books of its own: it uses the books of its legal entity, the first company up this chain whose EntityType is any other type. Any other type is its own legal entity and the parent records ownership only. Parents may nest; a cycle is refused (trigger trg_ACP_NoChains).`),
    ApprovalCFOUserID: z.string().nullable().describe(`
        * * Field Name: ApprovalCFOUserID
        * * Display Name: Approval CFO User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The CFO (an __mj.User — a security identity) who must approve a Journal Entry Batch for this company before it dispatches to the ERP. Resolved by the bizapps-tasks approval gate. Nullable: companies without a configured CFO fall back to the role-based resolver.`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Is Active
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this profile is currently active. Inactive companies cannot have new JEs.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    PostingStartDate: z.date().nullable().describe(`
        * * Field Name: PostingStartDate
        * * Display Name: Posting Start Date
        * * SQL Data Type: date
        * * Description: The first EffectiveDate this company posts to the ERP. Journal entries dated before it never enter a posting batch (for example, history brought in at cutover that the ERP already holds). NULL means no floor: every Pending entry is a candidate.`),
    ManualJournalEntryApprovalThreshold: z.number().nullable().describe(`
        * * Field Name: ManualJournalEntryApprovalThreshold
        * * Display Name: Manual Journal Entry Approval Threshold
        * * SQL Data Type: decimal(19, 4)
        * * Description: The amount (total debits) at or below which a manual journal entry is approved by a holder of ManualJournalEntryApproverRoleID; above it, by the Approval CFO. NULL, the default, switches manual-entry approval off for this company: manual entries batch as before.`),
    ManualJournalEntryApproverRoleID: z.string().nullable().describe(`
        * * Field Name: ManualJournalEntryApproverRoleID
        * * Display Name: Manual Journal Entry Approver Role ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Roles (vwRoles.ID)
        * * Description: The role whose holders approve a manual journal entry at or below ManualJournalEntryApprovalThreshold, never the entry's creator. NULL sends every manual entry to the Approval CFO while the threshold is set.`),
    BooksClosedThroughDate: z.date().nullable().describe(`
        * * Field Name: BooksClosedThroughDate
        * * Display Name: Books Closed Through Date
        * * SQL Data Type: date
        * * Description: The last day of the latest month finance has closed for this company. A journal entry batch, progress measurement or correction dated on or before it is in a closed month. NULL means nothing is closed. Set by finance when a close finishes; moving it back reopens a month.`),
    ERPJournalCode: z.string().nullable().describe(`
        * * Field Name: ERPJournalCode
        * * Display Name: ERP Journal Code
        * * SQL Data Type: nvarchar(50)
        * * Description: General journal batch / section code in the external ERP (e.g. Business Central journal code such as DEFAULT or GENERAL) into which this company posts journal entry batches. NULL uses the ERP provider default (DEFAULT).`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Company Name
        * * SQL Data Type: nvarchar(50)`),
    Description: z.string().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(200)`),
    Website: z.string().nullable().describe(`
        * * Field Name: Website
        * * Display Name: Website
        * * SQL Data Type: nvarchar(100)`),
    LogoURL: z.string().nullable().describe(`
        * * Field Name: LogoURL
        * * Display Name: Logo URL
        * * SQL Data Type: nvarchar(500)`),
    Domain: z.string().nullable().describe(`
        * * Field Name: Domain
        * * Display Name: Domain
        * * SQL Data Type: nvarchar(255)`),
    FunctionalCurrencyCode_Virtual: z.string().nullable().describe(`
        * * Field Name: FunctionalCurrencyCode_Virtual
        * * Display Name: Functional Currency Code (Virtual)
        * * SQL Data Type: nvarchar(80)`),
    ReportingCurrencyCode_Virtual: z.string().nullable().describe(`
        * * Field Name: ReportingCurrencyCode_Virtual
        * * Display Name: Reporting Currency Code (Virtual)
        * * SQL Data Type: nvarchar(80)`),
    ApprovalCFOUser: z.string().nullable().describe(`
        * * Field Name: ApprovalCFOUser
        * * Display Name: Approval CFO User Name
        * * SQL Data Type: nvarchar(100)`),
    ManualJournalEntryApproverRole: z.string().nullable().describe(`
        * * Field Name: ManualJournalEntryApproverRole
        * * Display Name: Manual Journal Entry Approver Role
        * * SQL Data Type: nvarchar(50)`),
    __mj_Latitude: z.number().nullable().describe(`
        * * Field Name: __mj_Latitude
        * * Display Name: Latitude
        * * SQL Data Type: decimal(10, 6)`),
    __mj_Longitude: z.number().nullable().describe(`
        * * Field Name: __mj_Longitude
        * * Display Name: Longitude
        * * SQL Data Type: decimal(10, 6)`),
    RootParentAccountingCompanyID: z.string().nullable().describe(`
        * * Field Name: RootParentAccountingCompanyID
        * * Display Name: Root Parent Accounting Company
        * * SQL Data Type: uniqueidentifier`),
    ParentAccountingCompanyIDDepth: z.number().nullable().describe(`
        * * Field Name: ParentAccountingCompanyIDDepth
        * * Display Name: Parent Accounting Company ID Depth
        * * SQL Data Type: int`),
    ParentAccountingCompanyIDPath: z.string().nullable().describe(`
        * * Field Name: ParentAccountingCompanyIDPath
        * * Display Name: Parent Accounting Company ID Path
        * * SQL Data Type: nvarchar(MAX)`),
    ParentAccountingCompanyIDIsLeaf: z.boolean().nullable().describe(`
        * * Field Name: ParentAccountingCompanyIDIsLeaf
        * * Display Name: Parent Accounting Company ID Is Leaf
        * * SQL Data Type: bit`),
    ParentAccountingCompanyIDChildCount: z.number().nullable().describe(`
        * * Field Name: ParentAccountingCompanyIDChildCount
        * * Display Name: Parent Accounting Company ID Child Count
        * * SQL Data Type: int`),
});

export type mjBizAppsAccountingAccountingCompanyProfileEntityType = z.infer<typeof mjBizAppsAccountingAccountingCompanyProfileSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Accounting Engine Extensions
 */
export const mjBizAppsAccountingAccountingEngineExtensionSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier.`),
    Code: z.string().describe(`
        * * Field Name: Code
        * * Display Name: Code
        * * SQL Data Type: nvarchar(80)
        * * Description: Stable engine key, unique. Must match the subclass Code getter. Example: ImportBankAccountBalances.`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(200)
        * * Description: Display name in Explorer and the accounting dashboard.`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: What this extension does, which app owns it, and what it writes (its own tables, never accounting's).`),
    DriverClass: z.string().describe(`
        * * Field Name: DriverClass
        * * Display Name: Driver Class
        * * SQL Data Type: nvarchar(255)
        * * Description: ClassFactory key for the @RegisterClass subclass of BaseAccountingEngineExtension. Must be loaded in the host (MJAPI) or the engine logs and skips.`),
    Status: z.union([z.literal('Active'), z.literal('Disabled')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Disabled
        * * Description: Active = engine instantiates this extension and honors its class getters. Disabled = skip without a rebuild.`),
    Sequence: z.number().describe(`
        * * Field Name: Sequence
        * * Display Name: Sequence
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Run order among Active extensions at the same verb. Lower first. Ties break on Code.`),
    CompanyID: z.string().nullable().describe(`
        * * Field Name: CompanyID
        * * Display Name: Company ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
        * * Description: NULL = run for every company in the engine call. Set = run only for that Company. One row per Code; subset-of-companies is a later child table if a host needs it.`),
    Configuration: z.any().nullable().describe(`
        * * Field Name: Configuration
        * * Display Name: Configuration
        * * SQL Data Type: nvarchar(MAX)
        * * JSON Type: mjBizAppsAccountingAccountingEngineExtensionEntity_IAccountingEngineExtensionConfiguration
        * * Description: Host-tunable JSON bag (IAccountingEngineExtensionConfiguration): AsOf, Objects, ContinueOnError, plus extension-specific keys. NOT hook flags — those are class getters. NULL = class/engine defaults. ISJSON-enforced.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Company: z.string().nullable().describe(`
        * * Field Name: Company
        * * Display Name: Company
        * * SQL Data Type: nvarchar(50)`),
});

export type mjBizAppsAccountingAccountingEngineExtensionEntityType = z.infer<typeof mjBizAppsAccountingAccountingEngineExtensionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Company Tax Nexus
 */
export const mjBizAppsAccountingCompanyTaxNexusSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    CompanyID: z.string().describe(`
        * * Field Name: CompanyID
        * * Display Name: Company
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
        * * Description: The legal entity with the obligation.`),
    TaxJurisdictionID: z.string().describe(`
        * * Field Name: TaxJurisdictionID
        * * Display Name: Tax Jurisdiction
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Tax Jurisdictions (vwTaxJurisdictions.ID)
        * * Description: The jurisdiction it must collect for.`),
    NexusType: z.union([z.literal('Economic'), z.literal('Marketplace'), z.literal('Physical'), z.literal('Voluntary')]).describe(`
        * * Field Name: NexusType
        * * Display Name: Nexus Type
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Economic
    * * Value List Type: List
    * * Possible Values 
    *   * Economic
    *   * Marketplace
    *   * Physical
    *   * Voluntary
        * * Description: WHY the obligation exists: Economic (crossed a revenue or transaction threshold), Physical (people, property or inventory in the state), Marketplace (a facilitator law attributes it) or Voluntary (registered without being required).`),
    RegistrationNumber: z.string().nullable().describe(`
        * * Field Name: RegistrationNumber
        * * Display Name: Registration Number
        * * SQL Data Type: nvarchar(100)
        * * Description: The permit or registration number issued by the jurisdiction.`),
    RegisteredFrom: z.date().describe(`
        * * Field Name: RegisteredFrom
        * * Display Name: Registered From
        * * SQL Data Type: date
        * * Description: When the registration took effect.`),
    RegisteredTo: z.date().nullable().describe(`
        * * Field Name: RegisteredTo
        * * Display Name: Registered To
        * * SQL Data Type: date
        * * Description: When the REGISTRATION ended - not when the activity stopped. Registration is a one-way door: you must keep filing, including zero returns, until the account is formally closed, and a state will not close one with open periods.`),
    ObligationEndsAt: z.date().nullable().describe(`
        * * Field Name: ObligationEndsAt
        * * Display Name: Obligation Ends At
        * * SQL Data Type: date
        * * Description: When the duty to COLLECT ends, which routinely outlasts the activity that created it. California holds a seller through the nexus year plus the whole following calendar year; Colorado, Washington, Wisconsin, Iowa and Michigan through the following calendar year; Texas until twelve consecutive months below the threshold. Separate from RegisteredTo because collapsing the two would end the obligation early.`),
    Status: z.union([z.literal('Active'), z.literal('Inactive')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(10)
        * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Inactive
        * * Description: Active | Inactive. A closed registration is retained rather than deleted - it is the evidence of what was true during an audited period.`),
    Comments: z.string().nullable().describe(`
        * * Field Name: Comments
        * * Display Name: Comments
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Free-text note, typically the nexus study or ruling that established the obligation.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Company: z.string().nullable().describe(`
        * * Field Name: Company
        * * Display Name: Company Name
        * * SQL Data Type: nvarchar(50)`),
    TaxJurisdiction: z.string().nullable().describe(`
        * * Field Name: TaxJurisdiction
        * * Display Name: Jurisdiction Name
        * * SQL Data Type: nvarchar(200)`),
});

export type mjBizAppsAccountingCompanyTaxNexusEntityType = z.infer<typeof mjBizAppsAccountingCompanyTaxNexusSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Currencies
 */
export const mjBizAppsAccountingCurrencySchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    Code: z.string().describe(`
        * * Field Name: Code
        * * Display Name: Code
        * * SQL Data Type: char(3)`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(80)`),
    Symbol: z.string().nullable().describe(`
        * * Field Name: Symbol
        * * Display Name: Symbol
        * * SQL Data Type: nvarchar(10)`),
    DecimalPlaces: z.number().describe(`
        * * Field Name: DecimalPlaces
        * * Display Name: Decimal Places
        * * SQL Data Type: tinyint
        * * Default Value: 2`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Active
        * * SQL Data Type: bit
        * * Default Value: 1`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
});

export type mjBizAppsAccountingCurrencyEntityType = z.infer<typeof mjBizAppsAccountingCurrencySchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Currency Spot Rates
 */
export const mjBizAppsAccountingCurrencySpotRateSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FromCurrencyCode: z.string().describe(`
        * * Field Name: FromCurrencyCode
        * * Display Name: From Currency Code
        * * SQL Data Type: char(3)
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Currencies (vwCurrencies.Code)`),
    ToCurrencyCode: z.string().describe(`
        * * Field Name: ToCurrencyCode
        * * Display Name: To Currency Code
        * * SQL Data Type: char(3)
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Currencies (vwCurrencies.Code)`),
    RateDate: z.date().describe(`
        * * Field Name: RateDate
        * * Display Name: Rate Date
        * * SQL Data Type: date`),
    Rate: z.number().describe(`
        * * Field Name: Rate
        * * Display Name: Rate
        * * SQL Data Type: decimal(18, 8)`),
    Source: z.string().describe(`
        * * Field Name: Source
        * * Display Name: Source
        * * SQL Data Type: nvarchar(50)
        * * Default Value: Manual`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Active
        * * SQL Data Type: bit
        * * Default Value: 1`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    FromCurrencyCode_Virtual: z.string().nullable().describe(`
        * * Field Name: FromCurrencyCode_Virtual
        * * Display Name: From Currency
        * * SQL Data Type: nvarchar(80)`),
    ToCurrencyCode_Virtual: z.string().nullable().describe(`
        * * Field Name: ToCurrencyCode_Virtual
        * * Display Name: To Currency
        * * SQL Data Type: nvarchar(80)`),
});

export type mjBizAppsAccountingCurrencySpotRateEntityType = z.infer<typeof mjBizAppsAccountingCurrencySpotRateSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Dimension Values
 */
export const mjBizAppsAccountingDimensionValueSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier.`),
    DimensionID: z.string().describe(`
        * * Field Name: DimensionID
        * * Display Name: Dimension
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Dimensions (vwDimensions.ID)
        * * Description: Dimension this value belongs to.`),
    Code: z.string().describe(`
        * * Field Name: Code
        * * Display Name: Code
        * * SQL Data Type: nvarchar(80)
        * * Description: Code for this value (unique within the dimension). E.g. 'Marketing', 'WestCoast', 'ProductLaunch2026'.`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(200)
        * * Description: Display name for this value.`),
    ParentDimensionValueID: z.string().nullable().describe(`
        * * Field Name: ParentDimensionValueID
        * * Display Name: Parent Value
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Dimension Values (vwDimensionValues.ID)
        * * Description: Parent value for hierarchical dimensions (e.g. Country contains States).`),
    EffectiveFrom: z.date().nullable().describe(`
        * * Field Name: EffectiveFrom
        * * Display Name: Effective From
        * * SQL Data Type: date
        * * Description: Earliest date this value is selectable (NULL = always).`),
    EffectiveTo: z.date().nullable().describe(`
        * * Field Name: EffectiveTo
        * * Display Name: Effective To
        * * SQL Data Type: date
        * * Description: Last date this value is selectable (NULL = never expires).`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Is Active
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this value is available for new tagging.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Dimension: z.string().nullable().describe(`
        * * Field Name: Dimension
        * * Display Name: Dimension Name
        * * SQL Data Type: nvarchar(100)`),
    ParentDimensionValue: z.string().nullable().describe(`
        * * Field Name: ParentDimensionValue
        * * Display Name: Parent Value Name
        * * SQL Data Type: nvarchar(200)`),
    RootParentDimensionValueID: z.string().nullable().describe(`
        * * Field Name: RootParentDimensionValueID
        * * Display Name: Root Parent Value
        * * SQL Data Type: uniqueidentifier`),
    ParentDimensionValueIDDepth: z.number().nullable().describe(`
        * * Field Name: ParentDimensionValueIDDepth
        * * Display Name: Parent Dimension Value ID Depth
        * * SQL Data Type: int`),
    ParentDimensionValueIDPath: z.string().nullable().describe(`
        * * Field Name: ParentDimensionValueIDPath
        * * Display Name: Parent Dimension Value ID Path
        * * SQL Data Type: nvarchar(MAX)`),
    ParentDimensionValueIDIsLeaf: z.boolean().nullable().describe(`
        * * Field Name: ParentDimensionValueIDIsLeaf
        * * Display Name: Parent Dimension Value ID Is Leaf
        * * SQL Data Type: bit`),
    ParentDimensionValueIDChildCount: z.number().nullable().describe(`
        * * Field Name: ParentDimensionValueIDChildCount
        * * Display Name: Parent Dimension Value ID Child Count
        * * SQL Data Type: int`),
});

export type mjBizAppsAccountingDimensionValueEntityType = z.infer<typeof mjBizAppsAccountingDimensionValueSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Dimensions
 */
export const mjBizAppsAccountingDimensionSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier (UUID per BA-D3).`),
    Code: z.string().describe(`
        * * Field Name: Code
        * * Display Name: Code
        * * SQL Data Type: nvarchar(40)
        * * Description: Short code for the dimension, e.g. 'Department', 'CostCenter'.`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(100)
        * * Description: Display name for the dimension.`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Detailed description of what the dimension tracks and how it is intended to be used in reports.`),
    DisplayOrder: z.number().describe(`
        * * Field Name: DisplayOrder
        * * Display Name: Display Order
        * * SQL Data Type: int
        * * Default Value: 100
        * * Description: Sort order in dropdowns and report filters. Lower values appear first.`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Is Active
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this dimension is available for new JE-line tagging. Inactive dimensions stay in historical data but are hidden from selection.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
});

export type mjBizAppsAccountingDimensionEntityType = z.infer<typeof mjBizAppsAccountingDimensionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Finance Exception Types
 */
export const mjBizAppsAccountingFinanceExceptionTypeSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    Code: z.string().describe(`
        * * Field Name: Code
        * * Display Name: Code
        * * SQL Data Type: nvarchar(60)
        * * Description: Stable machine code the detectors raise against (e.g. PROGRESS_JUDGMENT_CALL). Unique. Never rename: raising apps key on it.`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(100)
        * * Description: Display name for the exception kind.`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: What the detector looks for and why a reviewer should look at it.`),
    OwningApp: z.string().describe(`
        * * Field Name: OwningApp
        * * Display Name: Owning App
        * * SQL Data Type: nvarchar(100)
        * * Description: The app whose detector raises this kind (e.g. orders, sales). Informational; accounting does not run the detector.`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Is Active
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether the detector raises this kind. An inactive type is skipped by Accounting.RaiseFinanceExceptions and by the detector itself; existing rows stay on the list.`),
    Configuration: z.string().describe(`
        * * Field Name: Configuration
        * * Display Name: Configuration
        * * SQL Data Type: nvarchar(MAX)
        * * Default Value: {}
        * * Description: JSON object of the detector's thresholds (e.g. {"MinDaysSinceClose":7}). Read by the detector through Accounting.GetFinanceExceptionTypes. Must be valid JSON.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
});

export type mjBizAppsAccountingFinanceExceptionTypeEntityType = z.infer<typeof mjBizAppsAccountingFinanceExceptionTypeSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Finance Exceptions
 */
export const mjBizAppsAccountingFinanceExceptionSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    FinanceExceptionTypeID: z.string().describe(`
        * * Field Name: FinanceExceptionTypeID
        * * Display Name: Finance Exception Type ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Finance Exception Types (vwFinanceExceptionTypes.ID)
        * * Description: The kind of exception.`),
    SourceEntityID: z.string().describe(`
        * * Field Name: SourceEntityID
        * * Display Name: Source Entity ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Entities (vwEntities.ID)
        * * Description: MJ entity of the record that raised the exception. With SourceRecordID, names the source record.`),
    SourceRecordID: z.string().describe(`
        * * Field Name: SourceRecordID
        * * Display Name: Source Record ID
        * * SQL Data Type: nvarchar(450)
        * * Description: Primary key of the source record, in the entity named by SourceEntityID.`),
    CompanyID: z.string().describe(`
        * * Field Name: CompanyID
        * * Display Name: Company ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
        * * Description: The company whose books the exception affects. Ready-to-close is judged per company and month.`),
    Amount: z.number().nullable().describe(`
        * * Field Name: Amount
        * * Display Name: Amount
        * * SQL Data Type: decimal(19, 4)
        * * Description: The amount at stake, in the source record's currency. NULL when the detector cannot state one.`),
    ExceptionDate: z.date().describe(`
        * * Field Name: ExceptionDate
        * * Display Name: Exception Date
        * * SQL Data Type: date
        * * Description: The business day the exception belongs to. Its month is the close it blocks.`),
    DetectedAt: z.date().describe(`
        * * Field Name: DetectedAt
        * * Display Name: Detected At
        * * SQL Data Type: datetimeoffset
        * * Default Value: sysdatetimeoffset()
        * * Description: When the exception was raised (UTC).`),
    Summary: z.string().describe(`
        * * Field Name: Summary
        * * Display Name: Summary
        * * SQL Data Type: nvarchar(1000)
        * * Description: Plain description of what the detector found in the data.`),
    DedupeKey: z.string().describe(`
        * * Field Name: DedupeKey
        * * Display Name: Dedupe Key
        * * SQL Data Type: nvarchar(400)
        * * Description: The detector's identity for this occurrence (e.g. the source record ID, or record ID and month). Unique per type: raising the same key again returns the existing row. If that row is still Open and the repeat raise carries a different creator, its SourceCreatedByUserID, CreatorUnresolved and Summary are updated to match; nothing else changes, and Reviewed or Corrected rows are never touched.`),
    SourceCreatedByUserID: z.string().nullable().describe(`
        * * Field Name: SourceCreatedByUserID
        * * Display Name: Source Created By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The login whose judgement is under review — the attester, booker or deal owner. This user may not clear the exception. NULL when there is none or it could not be resolved.`),
    CreatorUnresolved: z.boolean().describe(`
        * * Field Name: CreatorUnresolved
        * * Display Name: Creator Unresolved
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: 1 = the source record has a creator who has no linked login, so separation of duties cannot be checked and the exception cannot be cleared until that is resolved.`),
    Status: z.union([z.literal('Corrected'), z.literal('Open'), z.literal('Reviewed')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Open
    * * Value List Type: List
    * * Possible Values 
    *   * Corrected
    *   * Open
    *   * Reviewed
        * * Description: Open until cleared. Reviewed: the judgement stands. Corrected: the data was fixed. Both are terminal and reachable only through Accounting.ClearFinanceException.`),
    ReviewedByUserID: z.string().nullable().describe(`
        * * Field Name: ReviewedByUserID
        * * Display Name: Reviewed By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: Who cleared the exception. Required once Reviewed or Corrected; NULL while Open.`),
    ReviewedAt: z.date().nullable().describe(`
        * * Field Name: ReviewedAt
        * * Display Name: Reviewed At
        * * SQL Data Type: datetimeoffset
        * * Description: When the exception was cleared (UTC). Required once Reviewed or Corrected; NULL while Open.`),
    ReviewNote: z.string().nullable().describe(`
        * * Field Name: ReviewNote
        * * Display Name: Review Note
        * * SQL Data Type: nvarchar(MAX)
        * * Description: The reviewer's note on what they checked or changed. Required by Accounting.ClearFinanceException; NULL while Open.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    SourceRecordUUID: z.string().nullable().describe(`
        * * Field Name: SourceRecordUUID
        * * Display Name: Source Record UUID
        * * SQL Data Type: uniqueidentifier
        * * Description: The UUID inside SourceRecordID (a bare UUID or the 'ID|<uuid>' composite-key form), computed and stored so lookups by (SourceEntityID, SourceRecordUUID) can use an index. NULL when SourceRecordID holds no UUID. Read-only.`),
    FinanceExceptionType: z.string().nullable().describe(`
        * * Field Name: FinanceExceptionType
        * * Display Name: Finance Exception Type
        * * SQL Data Type: nvarchar(100)`),
    SourceEntity: z.string().nullable().describe(`
        * * Field Name: SourceEntity
        * * Display Name: Source Entity
        * * SQL Data Type: nvarchar(255)`),
    Company: z.string().nullable().describe(`
        * * Field Name: Company
        * * Display Name: Company
        * * SQL Data Type: nvarchar(50)`),
    SourceCreatedByUser: z.string().nullable().describe(`
        * * Field Name: SourceCreatedByUser
        * * Display Name: Source Created By User
        * * SQL Data Type: nvarchar(100)`),
    ReviewedByUser: z.string().nullable().describe(`
        * * Field Name: ReviewedByUser
        * * Display Name: Reviewed By User
        * * SQL Data Type: nvarchar(100)`),
});

export type mjBizAppsAccountingFinanceExceptionEntityType = z.infer<typeof mjBizAppsAccountingFinanceExceptionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: GL Account Link Dimensions
 */
export const mjBizAppsAccountingGLAccountLinkDimensionSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    GLAccountLinkID: z.string().describe(`
        * * Field Name: GLAccountLinkID
        * * Display Name: GL Account Link
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: GL Account Links (vwGLAccountLinks.ID)
        * * Description: The link this dimension requirement belongs to.`),
    DimensionID: z.string().describe(`
        * * Field Name: DimensionID
        * * Display Name: Dimension
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Dimensions (vwDimensions.ID)
        * * Description: The Dimension that applies (validate-only vocabulary — never invented here).`),
    Sequence: z.number().describe(`
        * * Field Name: Sequence
        * * Display Name: Sequence
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Ordering of the dimensions for this link (ascending).`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Dimension: z.string().nullable().describe(`
        * * Field Name: Dimension
        * * Display Name: Dimension Name
        * * SQL Data Type: nvarchar(100)`),
});

export type mjBizAppsAccountingGLAccountLinkDimensionEntityType = z.infer<typeof mjBizAppsAccountingGLAccountLinkDimensionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: GL Account Links
 */
export const mjBizAppsAccountingGLAccountLinkSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    GLAccountID: z.string().describe(`
        * * Field Name: GLAccountID
        * * Display Name: GL Account
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: GL Accounts (vwGLAccounts.ID)
        * * Description: The GL account this link maps its target record to.`),
    GLAccountRoleID: z.string().describe(`
        * * Field Name: GLAccountRoleID
        * * Display Name: GL Account Role
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: GL Account Roles (vwGLAccountRoles.ID)
        * * Description: The role the account plays for the target record (Sales, AR, ...). Assumed correction OQ-G: absent from the 07-03 field list but required to tell a record's Revenue link from its AR link.`),
    EntityID: z.string().describe(`
        * * Field Name: EntityID
        * * Display Name: Target Entity Type
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Entities (vwEntities.ID)
        * * Description: Polymorphic reference part 1: the MJ Entity of the target record (references __mj.Entity). Same TaggedItem-style pattern as JournalEntry.LinkedEntityID/LinkedRecordID (plan D25).`),
    RecordID: z.string().describe(`
        * * Field Name: RecordID
        * * Display Name: Target Record ID
        * * SQL Data Type: nvarchar(400)
        * * Description: Polymorphic reference part 2: the target record's primary key (NVARCHAR(400) supports stringified composite keys).`),
    Status: z.union([z.literal('Active'), z.literal('Disabled'), z.literal('Pending')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(10)
        * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Disabled
    *   * Pending
        * * Description: Pending = entered but not yet in force; Active = used by resolution; Disabled = ignored.`),
    StartedAt: z.date().nullable().describe(`
        * * Field Name: StartedAt
        * * Display Name: Started At
        * * SQL Data Type: datetimeoffset
        * * Description: Start of the date-effective window (NULL = open start). Enables Amith's "new chart of accounts effective Aug 1" pre-entry: resolution flips automatically on the date; historical JEs are never touched.`),
    EndedAt: z.date().nullable().describe(`
        * * Field Name: EndedAt
        * * Display Name: Ended At
        * * SQL Data Type: datetimeoffset
        * * Description: End of the date-effective window (NULL = open end).`),
    Comments: z.string().nullable().describe(`
        * * Field Name: Comments
        * * Display Name: Comments
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Free-text note on why this mapping exists / changed.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    RecordUUID: z.string().nullable().describe(`
        * * Field Name: RecordUUID
        * * Display Name: Record UUID
        * * SQL Data Type: uniqueidentifier
        * * Description: The UUID inside RecordID (a bare UUID or the 'ID|<uuid>' composite-key form), computed and stored so lookups by (EntityID, RecordUUID) can use an index. NULL when RecordID holds no UUID. Read-only.`),
    GLAccount: z.string().nullable().describe(`
        * * Field Name: GLAccount
        * * Display Name: GL Account Name
        * * SQL Data Type: nvarchar(200)`),
    GLAccountRole: z.string().nullable().describe(`
        * * Field Name: GLAccountRole
        * * Display Name: GL Account Role Name
        * * SQL Data Type: nvarchar(100)`),
    Entity: z.string().nullable().describe(`
        * * Field Name: Entity
        * * Display Name: Target Entity Name
        * * SQL Data Type: nvarchar(255)`),
});

export type mjBizAppsAccountingGLAccountLinkEntityType = z.infer<typeof mjBizAppsAccountingGLAccountLinkSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: GL Account Roles
 */
export const mjBizAppsAccountingGLAccountRoleSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(100)
        * * Description: Display name of the role; unique.`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: What entries this role is used for and any guidance for pickers.`),
    Status: z.union([z.literal('Active'), z.literal('Inactive')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(10)
        * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Inactive
        * * Description: Active roles are offered in pickers; Inactive roles are retained for history but not selectable.`),
    Sequence: z.number().describe(`
        * * Field Name: Sequence
        * * Display Name: Sequence
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Intentional display order in pickers (ascending).`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Cardinality: z.union([z.literal('Many'), z.literal('One')]).describe(`
        * * Field Name: Cardinality
        * * Display Name: Cardinality
        * * SQL Data Type: nvarchar(10)
        * * Default Value: One
    * * Value List Type: List
    * * Possible Values 
    *   * Many
    *   * One
        * * Description: How many Active GLAccountLinks this role may resolve to for one record and company. One (default, every pre-existing role including Cash): the BA-D32 tie guard applies and ResolveLinkedAccount returns a single account, latest StartedAt winning among overlapping links. Many: the tie guard does not apply and ResolveLinkedAccount REFUSES the role rather than returning an arbitrary account — callers use ResolveLinkedAccounts and get every Active link whose window covers AsOf. Separating the two is what lets a company hold N bank accounts for a cash position without disturbing where payments post.`),
});

export type mjBizAppsAccountingGLAccountRoleEntityType = z.infer<typeof mjBizAppsAccountingGLAccountRoleSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: GL Accounts
 */
export const mjBizAppsAccountingGLAccountSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier.`),
    CompanyID: z.string().describe(`
        * * Field Name: CompanyID
        * * Display Name: Company
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
        * * Description: Company that owns this account. UNIQUE (CompanyID, Code) — each company has its own chart.`),
    Code: z.string().describe(`
        * * Field Name: Code
        * * Display Name: Account Code
        * * SQL Data Type: nvarchar(40)
        * * Description: Account code matching the ERP COA, e.g. '11201' or '40100-SUB'.`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Account Name
        * * SQL Data Type: nvarchar(200)
        * * Description: Display name for the account.`),
    AccountType: z.union([z.literal('Asset'), z.literal('Equity'), z.literal('Expense'), z.literal('Liability'), z.literal('Revenue')]).describe(`
        * * Field Name: AccountType
        * * Display Name: Account Type
        * * SQL Data Type: nvarchar(15)
    * * Value List Type: List
    * * Possible Values 
    *   * Asset
    *   * Equity
    *   * Expense
    *   * Liability
    *   * Revenue
        * * Description: High-level type: Asset | Liability | Equity | Revenue | Expense (AM-3 five-value enum; contra/statistical variants may return later as a sub-classification).`),
    ParentGLAccountID: z.string().nullable().describe(`
        * * Field Name: ParentGLAccountID
        * * Display Name: Parent Account ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: GL Accounts (vwGLAccounts.ID)
        * * Description: Parent account for hierarchical rollup (NULL = top of chart).`),
    CurrencyCode: z.string().nullable().describe(`
        * * Field Name: CurrencyCode
        * * Display Name: Currency Code
        * * SQL Data Type: char(3)
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Currencies (vwCurrencies.Code)
        * * Description: Currency denomination of the account (NULL = uses the Company's functional currency).`),
    ExternalSystem: z.string().nullable().describe(`
        * * Field Name: ExternalSystem
        * * Display Name: External System
        * * SQL Data Type: nvarchar(50)
        * * Description: External system this account synchronizes to: BusinessCentral | QuickBooks | NetSuite | ... NULL if local-only.`),
    ExternalAccountID: z.string().nullable().describe(`
        * * Field Name: ExternalAccountID
        * * Display Name: External Account ID
        * * SQL Data Type: nvarchar(100)
        * * Description: The external system's identifier for this account, used by sync.`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Is Active
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether the account is available for new JE lines. Inactive accounts retain historical data.`),
    IsSystemSeeded: z.boolean().describe(`
        * * Field Name: IsSystemSeeded
        * * Display Name: Is System Seeded
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: TRUE if the account was created by the starter-chart seed, AccountingCompanyProfileEntityServer.SeedDefaultChartOfAccounts(). Lets reports distinguish platform-shipped accounts from deployment customizations.`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Optional description for the account.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    IsControlAccount: z.boolean().describe(`
        * * Field Name: IsControlAccount
        * * Display Name: Is Control Account
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: A control account (AR, deferred revenue, unbilled, customer deposits, cash, or any account the company names): a manual journal entry with a line on it always needs the company's Approval CFO, whatever its amount. Default 0.`),
    ExternalBankAccountNumber: z.string().nullable().describe(`
        * * Field Name: ExternalBankAccountNumber
        * * Display Name: External Bank Account Number
        * * SQL Data Type: nvarchar(20)
        * * Description: The No. of the Business Central bank account this GL account sits behind. When set, a journal entry batch sends this account's lines to Business Central as Bank Account lines with this No., so they post through the bank ledger and the bank's posting group. NULL posts them as G/L Account lines. Business Central only; asset accounts only.`),
    Company: z.string().nullable().describe(`
        * * Field Name: Company
        * * Display Name: Company Name
        * * SQL Data Type: nvarchar(50)`),
    ParentGLAccount: z.string().nullable().describe(`
        * * Field Name: ParentGLAccount
        * * Display Name: Parent Account
        * * SQL Data Type: nvarchar(200)`),
    CurrencyCode_Virtual: z.string().nullable().describe(`
        * * Field Name: CurrencyCode_Virtual
        * * Display Name: Currency
        * * SQL Data Type: nvarchar(80)`),
    RootParentGLAccountID: z.string().nullable().describe(`
        * * Field Name: RootParentGLAccountID
        * * Display Name: Root Parent Account ID
        * * SQL Data Type: uniqueidentifier`),
    ParentGLAccountIDDepth: z.number().nullable().describe(`
        * * Field Name: ParentGLAccountIDDepth
        * * Display Name: Parent GL Account ID Depth
        * * SQL Data Type: int`),
    ParentGLAccountIDPath: z.string().nullable().describe(`
        * * Field Name: ParentGLAccountIDPath
        * * Display Name: Parent GL Account ID Path
        * * SQL Data Type: nvarchar(MAX)`),
    ParentGLAccountIDIsLeaf: z.boolean().nullable().describe(`
        * * Field Name: ParentGLAccountIDIsLeaf
        * * Display Name: Parent GL Account ID Is Leaf
        * * SQL Data Type: bit`),
    ParentGLAccountIDChildCount: z.number().nullable().describe(`
        * * Field Name: ParentGLAccountIDChildCount
        * * Display Name: Parent GL Account ID Child Count
        * * SQL Data Type: int`),
});

export type mjBizAppsAccountingGLAccountEntityType = z.infer<typeof mjBizAppsAccountingGLAccountSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Intercompany Account Match Dimensions
 */
export const mjBizAppsAccountingIntercompanyAccountMatchDimensionSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    IntercompanyAccountMatchID: z.string().describe(`
        * * Field Name: IntercompanyAccountMatchID
        * * Display Name: Intercompany Account Match
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Intercompany Account Matches (vwIntercompanyAccountMatches.ID)
        * * Description: The account pair this dimension requirement belongs to.`),
    Side: z.union([z.literal('DueFrom'), z.literal('DueTo')]).describe(`
        * * Field Name: Side
        * * Display Name: Side
        * * SQL Data Type: nvarchar(10)
    * * Value List Type: List
    * * Possible Values 
    *   * DueFrom
    *   * DueTo
        * * Description: Which leg the requirement applies to: DueTo (source company's liability) or DueFrom (target company's receivable). The two legs sit on different companies' books and routinely carry different values for the same Dimension.`),
    DimensionID: z.string().describe(`
        * * Field Name: DimensionID
        * * Display Name: Dimension
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Dimensions (vwDimensions.ID)
        * * Description: The Dimension that applies (validate-only vocabulary — never invented here).`),
    DimensionValueID: z.string().nullable().describe(`
        * * Field Name: DimensionValueID
        * * Display Name: Dimension Value ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Dimension Values (vwDimensionValues.ID)
        * * Description: Optional fixed value to stamp. NULL keeps the GLAccountLink behaviour of taking the value from the calling context. Must belong to DimensionID (enforced by trigger).`),
    Sequence: z.number().describe(`
        * * Field Name: Sequence
        * * Display Name: Sequence
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Ordering of the dimensions for this side (ascending).`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Dimension: z.string().nullable().describe(`
        * * Field Name: Dimension
        * * Display Name: Dimension Name
        * * SQL Data Type: nvarchar(100)`),
    DimensionValue: z.string().nullable().describe(`
        * * Field Name: DimensionValue
        * * Display Name: Dimension Value
        * * SQL Data Type: nvarchar(200)`),
});

export type mjBizAppsAccountingIntercompanyAccountMatchDimensionEntityType = z.infer<typeof mjBizAppsAccountingIntercompanyAccountMatchDimensionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Intercompany Account Matches
 */
export const mjBizAppsAccountingIntercompanyAccountMatchSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    SourceCompanyID: z.string().describe(`
        * * Field Name: SourceCompanyID
        * * Display Name: Source Company
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
        * * Description: The company that COLLECTED the cash and therefore owes — the Due To liability sits on its books.`),
    TargetCompanyID: z.string().describe(`
        * * Field Name: TargetCompanyID
        * * Display Name: Target Company
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
        * * Description: The company that is OWED because it owns the line the cash settled — the Due From receivable sits on its books.`),
    DueToGLAccountID: z.string().describe(`
        * * Field Name: DueToGLAccountID
        * * Display Name: Due To GL Account
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: GL Accounts (vwGLAccounts.ID)
        * * Description: The intercompany PAYABLE on the source company's books. Must be a Liability account belonging to SourceCompanyID (enforced by trigger, not merely by convention: a backwards pair still balances).`),
    DueFromGLAccountID: z.string().describe(`
        * * Field Name: DueFromGLAccountID
        * * Display Name: Due From GL Account
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: GL Accounts (vwGLAccounts.ID)
        * * Description: The intercompany RECEIVABLE on the target company's books. Must be an Asset account belonging to TargetCompanyID.`),
    Status: z.union([z.literal('Active'), z.literal('Disabled'), z.literal('Pending')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(10)
        * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Disabled
    *   * Pending
        * * Description: Pending | Active | Disabled. Only Active rows resolve; a pair is never deleted once it has been used.`),
    StartedAt: z.date().nullable().describe(`
        * * Field Name: StartedAt
        * * Display Name: Started At
        * * SQL Data Type: datetimeoffset
        * * Description: Start of the effective window (inclusive). NULL means open-ended in the past.`),
    EndedAt: z.date().nullable().describe(`
        * * Field Name: EndedAt
        * * Display Name: Ended At
        * * SQL Data Type: datetimeoffset
        * * Description: End of the effective window (inclusive). NULL means open-ended. Supersede a mapping by closing this and adding a new row, never by editing history.`),
    Comments: z.string().nullable().describe(`
        * * Field Name: Comments
        * * Display Name: Comments
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Free-text note on why this mapping exists — typically the intercompany agreement it implements.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    SourceCompany: z.string().nullable().describe(`
        * * Field Name: SourceCompany
        * * Display Name: Source Company Name
        * * SQL Data Type: nvarchar(50)`),
    TargetCompany: z.string().nullable().describe(`
        * * Field Name: TargetCompany
        * * Display Name: Target Company Name
        * * SQL Data Type: nvarchar(50)`),
    DueToGLAccount: z.string().nullable().describe(`
        * * Field Name: DueToGLAccount
        * * Display Name: Due To Account Name
        * * SQL Data Type: nvarchar(200)`),
    DueFromGLAccount: z.string().nullable().describe(`
        * * Field Name: DueFromGLAccount
        * * Display Name: Due From Account Name
        * * SQL Data Type: nvarchar(200)`),
});

export type mjBizAppsAccountingIntercompanyAccountMatchEntityType = z.infer<typeof mjBizAppsAccountingIntercompanyAccountMatchSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Journal Entries
 */
export const mjBizAppsAccountingJournalEntrySchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier (UUID per BA-D3).`),
    EntryNumber: z.string().describe(`
        * * Field Name: EntryNumber
        * * Display Name: Entry Number
        * * SQL Data Type: nvarchar(40)
        * * Description: Gap-free entry number 'JE-{CompanyCode}-{FY}-{seq:000000}' assigned by spAssignNextJournalEntryNumber (BA-D15).`),
    CompanyID: z.string().describe(`
        * * Field Name: CompanyID
        * * Display Name: Company
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
        * * Description: The single company this journal entry belongs to (plan D3). Every line's GLAccount must belong to this company (trigger-enforced).`),
    EffectiveDate: z.date().describe(`
        * * Field Name: EffectiveDate
        * * Display Name: Effective Date
        * * SQL Data Type: date
        * * Description: Accounting date for the entry (the ERP assigns its own period at posting).`),
    EntryTypeID: z.string().describe(`
        * * Field Name: EntryTypeID
        * * Display Name: Entry Type
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Journal Entry Types (vwJournalEntryTypes.ID)
        * * Description: The JournalEntryType classifying this entry (issue #24, BA-D29). Accounting seeds its own ledger-mechanics types; consuming apps seed their domain types as rows.`),
    Status: z.union([z.literal('Batched'), z.literal('GLPosted'), z.literal('Pending')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Batched
    *   * GLPosted
    *   * Pending
        * * Description: Lifecycle state: Pending | Batched | GLPosted (BA-D6). Locked after Batched; only GLPosted transition and GL-roundtrip fields may change.`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Free-form human description of the entry.`),
    LinkedEntityID: z.string().nullable().describe(`
        * * Field Name: LinkedEntityID
        * * Display Name: Linked Entity
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Entities (vwEntities.ID)
        * * Description: Polymorphic origin part 1 (plan D25): the MJ Entity of the single causal source record for this JE (OrderLine for booking/rev-rec entries, Payment for receipts/refunds, ...). FK to __mj.Entity. NULL (with LinkedRecordID) = manual JE.`),
    LinkedRecordID: z.string().nullable().describe(`
        * * Field Name: LinkedRecordID
        * * Display Name: Linked Record ID
        * * SQL Data Type: nvarchar(400)
        * * Description: Polymorphic origin part 2: the source record's primary key (NVARCHAR(400) supports stringified composite keys). Soft by nature — the record lives in a downstream app's schema. Set and NULL together with LinkedEntityID (CK_JournalEntry_LinkedPair).`),
    ReversesJournalEntryID: z.string().nullable().describe(`
        * * Field Name: ReversesJournalEntryID
        * * Display Name: Reverses Journal Entry
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Journal Entries (vwJournalEntries.ID)
        * * Description: When set, this JE is a reversal of the referenced original JE. Its JournalEntryType Code MUST be 'Reversal' (trg_JE_ReversalConsistency).`),
    ReversedByJournalEntryID: z.string().nullable().describe(`
        * * Field Name: ReversedByJournalEntryID
        * * Display Name: Reversed By Journal Entry
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Journal Entries (vwJournalEntries.ID)
        * * Description: Back-pointer set on the original JE when a reversal is emitted against it.`),
    JournalEntryBatchID: z.string().nullable().describe(`
        * * Field Name: JournalEntryBatchID
        * * Display Name: Journal Entry Batch
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Journal Entry Batches (vwJournalEntryBatches.ID)
        * * Description: Batch that locked this JE (set when Status transitions to Batched).`),
    GLPostedAt: z.date().nullable().describe(`
        * * Field Name: GLPostedAt
        * * Display Name: GL Posted At
        * * SQL Data Type: datetimeoffset
        * * Description: When the ERP acknowledged the consolidated batch (Status transitions to GLPosted).`),
    GLReferenceID: z.string().nullable().describe(`
        * * Field Name: GLReferenceID
        * * Display Name: GL Reference ID
        * * SQL Data Type: nvarchar(100)
        * * Description: ERP's reference back to us for this JE (within the consolidated batch posting).`),
    FileID: z.string().nullable().describe(`
        * * Field Name: FileID
        * * Display Name: File
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Files (vwFiles.ID)
        * * Description: Optional attached source document (vendor bill PDF, signed contract, supporting workpaper). FK to __mj.File.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    PredictedAnomalyProbability: z.number().nullable().describe(`
        * * Field Name: PredictedAnomalyProbability
        * * Display Name: Anomaly Probability
        * * SQL Data Type: decimal(5, 4)
        * * Description: 0.0000 to 1.0000 probability that the journal entry is anomalous or represents irregular posting activity.`),
    PredictedAnomalyRiskBand: z.union([z.literal('Critical'), z.literal('High'), z.literal('Low'), z.literal('Medium')]).nullable().describe(`
        * * Field Name: PredictedAnomalyRiskBand
        * * Display Name: Anomaly Risk Band
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Critical
    *   * High
    *   * Low
    *   * Medium
        * * Description: Categorical risk tier derived from anomaly probability: Low, Medium, High, Critical.`),
    PredictedAnomalyScoredAt: z.date().nullable().describe(`
        * * Field Name: PredictedAnomalyScoredAt
        * * Display Name: Anomaly Scored At
        * * SQL Data Type: datetimeoffset
        * * Description: Timestamp when the journal entry was last scored by the predictive anomaly model.`),
    ApprovalLevel: z.union([z.literal('CFO'), z.literal('Standard')]).nullable().describe(`
        * * Field Name: ApprovalLevel
        * * Display Name: Approval Level
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * CFO
    *   * Standard
        * * Description: Set when the entry needs approval: Standard (a holder of the company's manual-entry approver role) or CFO (above the threshold, a line on a control account, or no other approver available). Set when a manual entry is created, or its amounts, accounts, date or company change, while its company has a ManualJournalEntryApprovalThreshold. An entry with a level is not a batch candidate until ApprovedAt is set. NULL: no approval needed.`),
    ApprovalRequestedByUserID: z.string().nullable().describe(`
        * * Field Name: ApprovalRequestedByUserID
        * * Display Name: Approval Requested By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The user whose save raised the current approval request: the creator, or whoever last changed the entry's amounts, accounts, date or company. That user may not approve it. Set exactly when ApprovalLevel is.`),
    ApprovalTaskID: z.string().nullable().describe(`
        * * Field Name: ApprovalTaskID
        * * Display Name: Approval Task ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Tasks: Tasks (vwTasks.ID)
        * * Description: The approval Task raised for this manual entry, stamped in the same transaction. The approval is read from this column, never from a Task Link.`),
    ApprovedAt: z.date().nullable().describe(`
        * * Field Name: ApprovedAt
        * * Display Name: Approved At
        * * SQL Data Type: datetimeoffset
        * * Description: When the manual entry was approved. Set together with ApprovedByUserID, only on an entry with an ApprovalLevel; cleared when the entry's amounts, accounts, date or company change afterwards.`),
    ApprovedByUserID: z.string().nullable().describe(`
        * * Field Name: ApprovedByUserID
        * * Display Name: Approved By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The user who approved the manual entry: never ApprovalRequestedByUserID. Set together with ApprovedAt.`),
    LinkedRecordUUID: z.string().nullable().describe(`
        * * Field Name: LinkedRecordUUID
        * * Display Name: Linked Record UUID
        * * SQL Data Type: uniqueidentifier
        * * Description: The UUID inside LinkedRecordID (a bare UUID or the 'ID|<uuid>' composite-key form), computed and stored so lookups by (LinkedEntityID, LinkedRecordUUID) can use an index. NULL when LinkedRecordID holds no UUID. Read-only.`),
    Company: z.string().nullable().describe(`
        * * Field Name: Company
        * * Display Name: Company Name
        * * SQL Data Type: nvarchar(50)`),
    EntryType: z.string().nullable().describe(`
        * * Field Name: EntryType
        * * Display Name: Entry Type Name
        * * SQL Data Type: nvarchar(100)`),
    LinkedEntity: z.string().nullable().describe(`
        * * Field Name: LinkedEntity
        * * Display Name: Linked Entity Name
        * * SQL Data Type: nvarchar(255)`),
    ReversesJournalEntry: z.string().nullable().describe(`
        * * Field Name: ReversesJournalEntry
        * * Display Name: Reverses Journal Entry Name
        * * SQL Data Type: nvarchar(40)`),
    ReversedByJournalEntry: z.string().nullable().describe(`
        * * Field Name: ReversedByJournalEntry
        * * Display Name: Reversed By Journal Entry Name
        * * SQL Data Type: nvarchar(40)`),
    JournalEntryBatch: z.string().nullable().describe(`
        * * Field Name: JournalEntryBatch
        * * Display Name: Journal Entry Batch Name
        * * SQL Data Type: nvarchar(40)`),
    File: z.string().nullable().describe(`
        * * Field Name: File
        * * Display Name: File Name
        * * SQL Data Type: nvarchar(500)`),
    ApprovalRequestedByUser: z.string().nullable().describe(`
        * * Field Name: ApprovalRequestedByUser
        * * Display Name: Approval Requested By User
        * * SQL Data Type: nvarchar(100)`),
    ApprovalTask: z.string().nullable().describe(`
        * * Field Name: ApprovalTask
        * * Display Name: Approval Task
        * * SQL Data Type: nvarchar(255)`),
    ApprovedByUser: z.string().nullable().describe(`
        * * Field Name: ApprovedByUser
        * * Display Name: Approved By User
        * * SQL Data Type: nvarchar(100)`),
    AnomalyOutcome: z.string().describe(`
        * * Field Name: AnomalyOutcome
        * * Display Name: Anomaly Outcome
        * * SQL Data Type: varchar(9)
        * * Description: Label derived from Status for anomaly models: Voided for Voided entries, Reversed when another entry points at this one as ReversedFromJournalEntryID, Normal for Posted entries with no reversal, NULL while Draft/Submitted/PendingApproval/Approved/Rejected.`),
    TotalDebitAmount: z.number().describe(`
        * * Field Name: TotalDebitAmount
        * * Display Name: Total Debit Amount
        * * SQL Data Type: decimal(38, 2)
        * * Description: Sum of FunctionalDebitAmount across all JournalEntryLine rows on this entry, in the company functional currency. Zero when the entry has no lines.`),
    LineCount: z.number().describe(`
        * * Field Name: LineCount
        * * Display Name: Line Count
        * * SQL Data Type: int
        * * Description: Total number of JournalEntryLine rows attached to this entry.`),
    EffectiveMonth: z.number().nullable().describe(`
        * * Field Name: EffectiveMonth
        * * Display Name: Effective Month
        * * SQL Data Type: int
        * * Description: Calendar month of EffectiveDate (1 = January through 12 = December), exposed for seasonal anomaly features.`),
    EffectiveDayOfWeek: z.number().nullable().describe(`
        * * Field Name: EffectiveDayOfWeek
        * * Display Name: Effective Day Of Week
        * * SQL Data Type: int
        * * Description: ISO day-of-week of EffectiveDate (1 = Monday through 7 = Sunday), independent of session DATEFIRST.`),
    IsWeekend: z.number().describe(`
        * * Field Name: IsWeekend
        * * Display Name: Is Weekend
        * * SQL Data Type: int
        * * Description: True when EffectiveDate falls on Saturday or Sunday (ISO day-of-week 6 or 7).`),
    HasLinkedRecord: z.number().describe(`
        * * Field Name: HasLinkedRecord
        * * Display Name: Has Linked Record
        * * SQL Data Type: int
        * * Description: True when LinkedEntityID and LinkedRecordID are both populated, indicating the entry originated from a source business document rather than a standalone manual journal.`),
    HasFile: z.number().describe(`
        * * Field Name: HasFile
        * * Display Name: Has File
        * * SQL Data Type: int
        * * Description: True when FileID is populated (supporting attachment present on the entry header).`),
});

export type mjBizAppsAccountingJournalEntryEntityType = z.infer<typeof mjBizAppsAccountingJournalEntrySchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Journal Entry Batch Sequences
 */
export const mjBizAppsAccountingJournalEntryBatchSequenceSchema = z.object({
    ID: z.number().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: int
        * * Default Value: 1`),
    NextSequenceNumber: z.number().describe(`
        * * Field Name: NextSequenceNumber
        * * Display Name: Next Sequence Number
        * * SQL Data Type: int
        * * Default Value: 1`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
});

export type mjBizAppsAccountingJournalEntryBatchSequenceEntityType = z.infer<typeof mjBizAppsAccountingJournalEntryBatchSequenceSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Journal Entry Batches
 */
export const mjBizAppsAccountingJournalEntryBatchSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier.`),
    JournalEntryBatchNumber: z.string().describe(`
        * * Field Name: JournalEntryBatchNumber
        * * Display Name: Batch Number
        * * SQL Data Type: nvarchar(40)
        * * Description: Gap-free batch number assigned by spAssignNextJournalEntryBatchNumber. Format 'BATCH-{seq:000000}': one global sequence shared by every company, with no company segment.`),
    CompanyID: z.string().describe(`
        * * Field Name: CompanyID
        * * Display Name: Company ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
        * * Description: The single company this batch belongs to (plan D7). One batch per company per run; the batch gathers ONLY this company's Pending JEs.`),
    PostingDate: z.date().describe(`
        * * Field Name: PostingDate
        * * Display Name: Posting Date
        * * SQL Data Type: date
        * * Description: Singular, accountant-set posting date chosen at batch build (plan D8). Carried to the GL's posting date and must match between systems; drives the ERP period. Document dates stay informational.`),
    SummaryJournalEntryID: z.string().nullable().describe(`
        * * Field Name: SummaryJournalEntryID
        * * Display Name: Summary Journal Entry ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Journal Entries (vwJournalEntries.ID)
        * * Description: The aggregated summary JournalEntry (its JournalEntryType flagged IsJournalEntryBatchSummary, EffectiveDate=PostingDate) that posts to the GL for this batch (plan D9). Its lines net debits/credits per GLAccount x dimension-combo. The summary carries this batch's JournalEntryBatchID (same derived lock machinery as members) but is excluded from member/netting/sweep queries via its type's IsJournalEntryBatchSummary flag.`),
    TargetSystem: z.union([z.literal('BusinessCentral'), z.literal('NetSuite'), z.literal('Other'), z.literal('QuickBooks'), z.literal('Sage'), z.literal('Xero')]).describe(`
        * * Field Name: TargetSystem
        * * Display Name: Target System
        * * SQL Data Type: nvarchar(50)
    * * Value List Type: List
    * * Possible Values 
    *   * BusinessCentral
    *   * NetSuite
    *   * Other
    *   * QuickBooks
    *   * Sage
    *   * Xero
        * * Description: Target ERP for this batch: BusinessCentral | QuickBooks | NetSuite | Sage | Xero | Other.`),
    BatchedAt: z.date().describe(`
        * * Field Name: BatchedAt
        * * Display Name: Batched At
        * * SQL Data Type: datetimeoffset
        * * Default Value: sysdatetimeoffset()
        * * Description: When the batch was created (Pending JEs flipped to Batched).`),
    BatchedByUserID: z.string().describe(`
        * * Field Name: BatchedByUserID
        * * Display Name: Batched By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: User (or system identity for scheduled runs) that performed the batch.`),
    Status: z.union([z.literal('Approved'), z.literal('Archived'), z.literal('Cancelled'), z.literal('Failed'), z.literal('Pending'), z.literal('Posted'), z.literal('Sent')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Approved
    *   * Archived
    *   * Cancelled
    *   * Failed
    *   * Pending
    *   * Posted
    *   * Sent
        * * Description: Lifecycle: Pending | Approved | Sent | Posted | Failed | Cancelled | Archived. Pending is mutable/deletable; Approved locks content (human sign-off); Posted = the ERP confirmed posting; Failed is retried under the original approval and stays content-locked; Cancelled is terminal from Pending, Approved or Failed and RELEASES the member entries back to the candidate pool; Archived is terminal from Pending, Approved or Failed, makes no ERP call and KEEPS the member entries locked (trg_JournalEntryBatch_Immutability).`),
    TotalEntries: z.number().describe(`
        * * Field Name: TotalEntries
        * * Display Name: Total Entries
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Count of JE rows in this batch (denormalized for fast batch dashboards).`),
    TotalDebits: z.number().describe(`
        * * Field Name: TotalDebits
        * * Display Name: Total Debits
        * * SQL Data Type: decimal(18, 2)
        * * Default Value: 0
        * * Description: Sum of debits across all JE lines in the batch (functional currency).`),
    TotalCredits: z.number().describe(`
        * * Field Name: TotalCredits
        * * Display Name: Total Credits
        * * SQL Data Type: decimal(18, 2)
        * * Default Value: 0
        * * Description: Sum of credits across all JE lines in the batch (functional currency).`),
    ExternalJournalEntryBatchRef: z.string().nullable().describe(`
        * * Field Name: ExternalJournalEntryBatchRef
        * * Display Name: External Batch Reference
        * * SQL Data Type: nvarchar(100)
        * * Description: ERP's reference returned on send (used to correlate the consolidated JE posted in the ERP).`),
    ApprovedAt: z.date().nullable().describe(`
        * * Field Name: ApprovedAt
        * * Display Name: Approved At
        * * SQL Data Type: datetimeoffset
        * * Description: When a human approved the batch for dispatch (locks its content; the new Approved status).`),
    ApprovedByUserID: z.string().nullable().describe(`
        * * Field Name: ApprovedByUserID
        * * Display Name: Approved By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: The user who approved the batch (see AccountingCompanyProfile.ApprovalCFOUserID / the bizapps-tasks approval gate).`),
    SentAt: z.date().nullable().describe(`
        * * Field Name: SentAt
        * * Display Name: Sent At
        * * SQL Data Type: datetimeoffset
        * * Description: When the batch last entered Sent. A retry overwrites it; SendAttemptCount counts the sends, and __mj.RecordChange keeps each earlier value.`),
    PostedAt: z.date().nullable().describe(`
        * * Field Name: PostedAt
        * * Display Name: Posted At
        * * SQL Data Type: datetimeoffset
        * * Description: When the ERP confirmed it posted the batch (Status=Posted; renames the old AcknowledgedAt).`),
    ErrorMessage: z.string().nullable().describe(`
        * * Field Name: ErrorMessage
        * * Display Name: Error Message
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Error message from a Failed send. JEs revert to Pending for retry.`),
    ApprovalTaskID: z.string().nullable().describe(`
        * * Field Name: ApprovalTaskID
        * * Display Name: Approval Task ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Tasks: Tasks (vwTasks.ID)
        * * Description: The bizapps-tasks approval Task raised for this batch (plan D10). Real FK to __mj_BizAppsTasks.Task (#22) — cross-app references point UP the dependency graph, and tasks installs before this app. Stamped together with ApprovalTaskRaisedAt in the task-raise transaction (both-or-neither CHECK). NULL = task not yet raised (retryable state).`),
    ApprovalTaskRaisedAt: z.date().nullable().describe(`
        * * Field Name: ApprovalTaskRaisedAt
        * * Display Name: Approval Task Raised At
        * * SQL Data Type: datetimeoffset
        * * Description: When the approval task was raised; set together with ApprovalTaskID (both-or-neither CHECK).`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    ArchiveReason: z.string().nullable().describe(`
        * * Field Name: ArchiveReason
        * * Display Name: Archive Reason
        * * SQL Data Type: nvarchar(500)
        * * Description: Why this batch was archived instead of posted. Required when Status = Archived (CK_JournalEntryBatch_ArchiveAudit).`),
    ArchivedAt: z.date().nullable().describe(`
        * * Field Name: ArchivedAt
        * * Display Name: Archived At
        * * SQL Data Type: datetimeoffset
        * * Description: When the batch was archived. Required when Status = Archived.`),
    ArchivedByUserID: z.string().nullable().describe(`
        * * Field Name: ArchivedByUserID
        * * Display Name: Archived By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: User who archived the batch. Required when Status = Archived.`),
    CancelReason: z.string().nullable().describe(`
        * * Field Name: CancelReason
        * * Display Name: Cancel Reason
        * * SQL Data Type: nvarchar(1000)
        * * Description: Why this batch was cancelled. Required when an approved batch is cancelled (CK_JournalEntryBatch_CancelAudit); optional when a Pending batch is. Frozen once Cancelled.`),
    CancelledAt: z.date().nullable().describe(`
        * * Field Name: CancelledAt
        * * Display Name: Cancelled At
        * * SQL Data Type: datetimeoffset
        * * Description: When the batch was cancelled. Required when an approved batch is cancelled.`),
    CancelledByUserID: z.string().nullable().describe(`
        * * Field Name: CancelledByUserID
        * * Display Name: Cancelled By User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: User who cancelled the batch. Required when an approved batch is cancelled.`),
    ERPNotPostedConfirmedAt: z.date().nullable().describe(`
        * * Field Name: ERPNotPostedConfirmedAt
        * * Display Name: ERP Not Posted Confirmed At
        * * SQL Data Type: datetimeoffset
        * * Description: When this batch was established as NOT posted in the ERP before it was cancelled — by the ERP lookup finding nothing under its number, or by the canceller's attestation when the lookup could not settle it (see ERPNotPostedBasis). Required when a batch that had been sent is cancelled (CK_JournalEntryBatch_CancelERPCheck): a Failed batch may already be in the ERP, and cancelling releases its entries to be batched again.`),
    ERPNotPostedConfirmedByUserID: z.string().nullable().describe(`
        * * Field Name: ERPNotPostedConfirmedByUserID
        * * Display Name: ERP Not Posted Confirmed By User
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: User whose cancel established this batch as NOT posted in the ERP — accountable for the cancel whether the ERP lookup or their own attestation settled it (see ERPNotPostedBasis). Required with ERPNotPostedConfirmedAt.`),
    ERPNotPostedBasis: z.union([z.literal('ERPLookup'), z.literal('UserAttested')]).nullable().describe(`
        * * Field Name: ERPNotPostedBasis
        * * Display Name: ERP Not Posted Basis
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * ERPLookup
    *   * UserAttested
        * * Description: How this batch was established as NOT posted in the ERP before it was cancelled: ERPLookup (the ERP lookup found nothing under its number) or UserAttested (the lookup could not settle it and the canceller confirmed). Required with ERPNotPostedConfirmedAt (CK_JournalEntryBatch_CancelERPCheck).`),
    ApprovedContentHash: z.string().nullable().describe(`
        * * Field Name: ApprovedContentHash
        * * Display Name: Approved Content Hash
        * * SQL Data Type: nvarchar(64)
        * * Description: SHA-256 of the approved content (batch header, summary entry and lines, member set), written at approval and frozen by trg_JournalEntryBatch_Immutability. Dispatch recomputes and compares it. NULL on batches approved before the seal existed.`),
    SentByUserID: z.string().nullable().describe(`
        * * Field Name: SentByUserID
        * * Display Name: Sent By User ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
        * * Description: User whose dispatch last moved the batch into Sent. Stamped on every send; changes at no other time. NULL for batches sent before this column existed.`),
    SendAttemptCount: z.number().describe(`
        * * Field Name: SendAttemptCount
        * * Display Name: Send Attempt Count
        * * SQL Data Type: int
        * * Default Value: 0
        * * Description: Dispatch attempts that moved the batch into Sent, including a retry that finds the batch already in the ERP and a first send the pre-flight lookup refuses; neither calls the ERP. A retry refused before Sent is not counted. Each send must advance it by one (trg_JournalEntryBatch_SendOnce). Batches sent before this column existed read 1.`),
    SealMismatchDetectedAt: z.date().nullable().describe(`
        * * Field Name: SealMismatchDetectedAt
        * * Display Name: Seal Mismatch Detected At
        * * SQL Data Type: datetimeoffset
        * * Description: When a retry of this Failed batch found its journal already in the ERP and recorded it Posted, with no second post, although the batch no longer matched its approved-content seal (a summary line's dimension tags changed after approval). The local tags then differ from what the ERP holds; review them. NULL when the seal matched or the batch was never adopted this way.`),
    ERPPostUnconfirmedAt: z.date().nullable().describe(`
        * * Field Name: ERPPostUnconfirmedAt
        * * Display Name: ERP Post Unconfirmed At
        * * SQL Data Type: datetimeoffset
        * * Description: Set when the batch was dispatched to the external ERP and the post call failed or became indeterminate AFTER journal lines were created in the ERP. Blocks automated retry until finance reconciles the ERP journal and either marks the batch Posted or clears the unconfirmed lines and cancels.`),
    Company: z.string().nullable().describe(`
        * * Field Name: Company
        * * Display Name: Company
        * * SQL Data Type: nvarchar(50)`),
    SummaryJournalEntry: z.string().nullable().describe(`
        * * Field Name: SummaryJournalEntry
        * * Display Name: Summary Journal Entry
        * * SQL Data Type: nvarchar(40)`),
    BatchedByUser: z.string().nullable().describe(`
        * * Field Name: BatchedByUser
        * * Display Name: Batched By User
        * * SQL Data Type: nvarchar(100)`),
    ApprovedByUser: z.string().nullable().describe(`
        * * Field Name: ApprovedByUser
        * * Display Name: Approved By User
        * * SQL Data Type: nvarchar(100)`),
    ApprovalTask: z.string().nullable().describe(`
        * * Field Name: ApprovalTask
        * * Display Name: Approval Task
        * * SQL Data Type: nvarchar(255)`),
    ArchivedByUser: z.string().nullable().describe(`
        * * Field Name: ArchivedByUser
        * * Display Name: Archived By User
        * * SQL Data Type: nvarchar(100)`),
    CancelledByUser: z.string().nullable().describe(`
        * * Field Name: CancelledByUser
        * * Display Name: Cancelled By User Name
        * * SQL Data Type: nvarchar(100)`),
    ERPNotPostedConfirmedByUser: z.string().nullable().describe(`
        * * Field Name: ERPNotPostedConfirmedByUser
        * * Display Name: ERP Not Posted Confirmed By User Name
        * * SQL Data Type: nvarchar(100)`),
    SentByUser: z.string().nullable().describe(`
        * * Field Name: SentByUser
        * * Display Name: Sent By User
        * * SQL Data Type: nvarchar(100)`),
});

export type mjBizAppsAccountingJournalEntryBatchEntityType = z.infer<typeof mjBizAppsAccountingJournalEntryBatchSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Journal Entry Line Dimensions
 */
export const mjBizAppsAccountingJournalEntryLineDimensionSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier.`),
    JournalEntryLineID: z.string().describe(`
        * * Field Name: JournalEntryLineID
        * * Display Name: Journal Entry Line
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Journal Entry Lines (vwJournalEntryLines.ID)
        * * Description: JE line being tagged.`),
    DimensionID: z.string().describe(`
        * * Field Name: DimensionID
        * * Display Name: Dimension
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Dimensions (vwDimensions.ID)
        * * Description: Dimension being applied. UNIQUE per (Line, Dimension) so a line cannot have two values for the same dimension.`),
    DimensionValueID: z.string().describe(`
        * * Field Name: DimensionValueID
        * * Display Name: Dimension Value
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Dimension Values (vwDimensionValues.ID)
        * * Description: Value chosen for the dimension on this line.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Dimension: z.string().nullable().describe(`
        * * Field Name: Dimension
        * * Display Name: Dimension Name
        * * SQL Data Type: nvarchar(100)`),
    DimensionValue: z.string().nullable().describe(`
        * * Field Name: DimensionValue
        * * Display Name: Dimension Value Name
        * * SQL Data Type: nvarchar(200)`),
});

export type mjBizAppsAccountingJournalEntryLineDimensionEntityType = z.infer<typeof mjBizAppsAccountingJournalEntryLineDimensionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Journal Entry Lines
 */
export const mjBizAppsAccountingJournalEntryLineSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier.`),
    JournalEntryID: z.string().describe(`
        * * Field Name: JournalEntryID
        * * Display Name: Journal Entry
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Journal Entries (vwJournalEntries.ID)
        * * Description: Parent JournalEntry.`),
    LineNumber: z.number().describe(`
        * * Field Name: LineNumber
        * * Display Name: Line Number
        * * SQL Data Type: int
        * * Description: 1-based ordering of lines within the parent JE.`),
    GLAccountID: z.string().describe(`
        * * Field Name: GLAccountID
        * * Display Name: GL Account
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: GL Accounts (vwGLAccounts.ID)
        * * Description: GLAccount this line posts to.`),
    DebitAmount: z.number().nullable().describe(`
        * * Field Name: DebitAmount
        * * Display Name: Debit Amount
        * * SQL Data Type: decimal(18, 2)
        * * Description: Debit amount in the Company's FUNCTIONAL currency. Mutually exclusive with CreditAmount (CK_JEL_OneSide).`),
    CreditAmount: z.number().nullable().describe(`
        * * Field Name: CreditAmount
        * * Display Name: Credit Amount
        * * SQL Data Type: decimal(18, 2)
        * * Description: Credit amount in the Company's FUNCTIONAL currency. Mutually exclusive with DebitAmount.`),
    OriginalCurrencyCode: z.string().nullable().describe(`
        * * Field Name: OriginalCurrencyCode
        * * Display Name: Original Currency Code
        * * SQL Data Type: char(3)
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Currencies (vwCurrencies.Code)
        * * Description: ISO 4217 code of the SOURCE-transaction currency (the customer-facing one). NULL when the source is already the functional currency.`),
    OriginalDebitAmount: z.number().nullable().describe(`
        * * Field Name: OriginalDebitAmount
        * * Display Name: Original Debit Amount
        * * SQL Data Type: decimal(18, 2)
        * * Description: Debit amount in the original currency (paired with OriginalCurrencyCode + ExchangeRateUsed).`),
    OriginalCreditAmount: z.number().nullable().describe(`
        * * Field Name: OriginalCreditAmount
        * * Display Name: Original Credit Amount
        * * SQL Data Type: decimal(18, 2)
        * * Description: Credit amount in the original currency.`),
    ExchangeRateUsed: z.number().nullable().describe(`
        * * Field Name: ExchangeRateUsed
        * * Display Name: Exchange Rate Used
        * * SQL Data Type: decimal(18, 8)
        * * Description: Exchange rate (functional per 1 original) used at booking time. Required when an original amount is present.`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: Free-form description of the line (memo).`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    JournalEntry: z.string().nullable().describe(`
        * * Field Name: JournalEntry
        * * Display Name: Journal Entry Details
        * * SQL Data Type: nvarchar(40)`),
    GLAccount: z.string().nullable().describe(`
        * * Field Name: GLAccount
        * * Display Name: GL Account Details
        * * SQL Data Type: nvarchar(200)`),
    OriginalCurrencyCode_Virtual: z.string().nullable().describe(`
        * * Field Name: OriginalCurrencyCode_Virtual
        * * Display Name: Original Currency Code (Virtual)
        * * SQL Data Type: nvarchar(80)`),
});

export type mjBizAppsAccountingJournalEntryLineEntityType = z.infer<typeof mjBizAppsAccountingJournalEntryLineSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Journal Entry Sequences
 */
export const mjBizAppsAccountingJournalEntrySequenceSchema = z.object({
    CompanyID: z.string().describe(`
        * * Field Name: CompanyID
        * * Display Name: Company ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)`),
    FiscalYear: z.number().describe(`
        * * Field Name: FiscalYear
        * * Display Name: Fiscal Year
        * * SQL Data Type: int`),
    NextSequenceNumber: z.number().describe(`
        * * Field Name: NextSequenceNumber
        * * Display Name: Next Sequence Number
        * * SQL Data Type: int
        * * Default Value: 1`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Company: z.string().nullable().describe(`
        * * Field Name: Company
        * * Display Name: Company Name
        * * SQL Data Type: nvarchar(50)`),
});

export type mjBizAppsAccountingJournalEntrySequenceEntityType = z.infer<typeof mjBizAppsAccountingJournalEntrySequenceSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Journal Entry Types
 */
export const mjBizAppsAccountingJournalEntryTypeSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()`),
    Code: z.string().describe(`
        * * Field Name: Code
        * * Display Name: Code
        * * SQL Data Type: nvarchar(40)
        * * Description: Stable machine code for the type (e.g. Manual, Reversal, JournalEntryBatchSummary, OrderBooking). Unique. Referenced by code; display uses Name.`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(100)
        * * Description: Human-readable display name for the type.`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(MAX)
        * * Description: What this entry type classifies and which app owns it.`),
    IsSystem: z.boolean().describe(`
        * * Field Name: IsSystem
        * * Display Name: Is System Type
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: 1 = accounting's own ledger-mechanics type (Manual, Reversal, JournalEntryBatchSummary, ...). Consumers must not repurpose or delete IsSystem rows.`),
    IsJournalEntryBatchSummary: z.boolean().describe(`
        * * Field Name: IsJournalEntryBatchSummary
        * * Display Name: Is Batch Summary
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: 1 = this type marks a batch's aggregated summary JE. Batch member/netting/sweep queries exclude JEs of this type via a join on this flag (replaces the former 'JournalEntryBatchSummary' magic-string match). A filtered unique index allows exactly one flagged row.`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Is Active
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this type may be used on NEW journal entries. Inactive types remain for historical rows.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
});

export type mjBizAppsAccountingJournalEntryTypeEntityType = z.infer<typeof mjBizAppsAccountingJournalEntryTypeSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Tax Authorities
 */
export const mjBizAppsAccountingTaxAuthoritySchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier.`),
    Code: z.string().describe(`
        * * Field Name: Code
        * * Display Name: Code
        * * SQL Data Type: nvarchar(40)
        * * Description: Globally unique authority code, e.g. 'US-IRS', 'CA-BOE', 'EU-VAT-DE'.`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(200)
        * * Description: Display name for the authority.`),
    CountryCode: z.string().nullable().describe(`
        * * Field Name: CountryCode
        * * Display Name: Country Code
        * * SQL Data Type: char(2)
        * * Description: ISO 3166-1 alpha-2 country code for the authority's primary jurisdiction.`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Is Active
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this authority is currently active.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_Latitude: z.number().nullable().describe(`
        * * Field Name: __mj_Latitude
        * * Display Name: Latitude
        * * SQL Data Type: decimal(10, 6)`),
    __mj_Longitude: z.number().nullable().describe(`
        * * Field Name: __mj_Longitude
        * * Display Name: Longitude
        * * SQL Data Type: decimal(10, 6)`),
});

export type mjBizAppsAccountingTaxAuthorityEntityType = z.infer<typeof mjBizAppsAccountingTaxAuthoritySchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Tax Jurisdictions
 */
export const mjBizAppsAccountingTaxJurisdictionSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier.`),
    TaxAuthorityID: z.string().describe(`
        * * Field Name: TaxAuthorityID
        * * Display Name: Tax Authority ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Tax Authorities (vwTaxAuthorities.ID)
        * * Description: TaxAuthority this jurisdiction belongs to.`),
    Code: z.string().describe(`
        * * Field Name: Code
        * * Display Name: Code
        * * SQL Data Type: nvarchar(80)
        * * Description: Globally unique jurisdiction code.`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(200)
        * * Description: Display name (e.g. 'California State', 'Los Angeles County').`),
    CountryCode: z.string().nullable().describe(`
        * * Field Name: CountryCode
        * * Display Name: Country Code
        * * SQL Data Type: char(2)
        * * Description: ISO 3166-1 alpha-2 country code.`),
    RegionCode: z.string().nullable().describe(`
        * * Field Name: RegionCode
        * * Display Name: Region Code
        * * SQL Data Type: nvarchar(50)
        * * Description: State/province sub-national region, free-form (e.g. 'CA', 'NSW', 'Bavaria').`),
    PostalCode: z.string().nullable().describe(`
        * * Field Name: PostalCode
        * * Display Name: Postal Code
        * * SQL Data Type: nvarchar(20)
        * * Description: Specific postal code scoping (if exact match required).`),
    PostalCodeStart: z.string().nullable().describe(`
        * * Field Name: PostalCodeStart
        * * Display Name: Postal Code Start
        * * SQL Data Type: nvarchar(20)
        * * Description: Start of postal-code range when the jurisdiction covers a contiguous range.`),
    PostalCodeEnd: z.string().nullable().describe(`
        * * Field Name: PostalCodeEnd
        * * Display Name: Postal Code End
        * * SQL Data Type: nvarchar(20)
        * * Description: End of postal-code range.`),
    CityName: z.string().nullable().describe(`
        * * Field Name: CityName
        * * Display Name: City Name
        * * SQL Data Type: nvarchar(200)
        * * Description: City name scoping (if the jurisdiction is city-specific).`),
    ParentTaxJurisdictionID: z.string().nullable().describe(`
        * * Field Name: ParentTaxJurisdictionID
        * * Display Name: Parent Tax Jurisdiction ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Tax Jurisdictions (vwTaxJurisdictions.ID)
        * * Description: Parent jurisdiction for nested scopes (e.g. county inside state).`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Is Active
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this jurisdiction is currently active.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    TaxAuthority: z.string().nullable().describe(`
        * * Field Name: TaxAuthority
        * * Display Name: Tax Authority
        * * SQL Data Type: nvarchar(200)`),
    ParentTaxJurisdiction: z.string().nullable().describe(`
        * * Field Name: ParentTaxJurisdiction
        * * Display Name: Parent Tax Jurisdiction
        * * SQL Data Type: nvarchar(200)`),
    __mj_Latitude: z.number().nullable().describe(`
        * * Field Name: __mj_Latitude
        * * Display Name: Latitude
        * * SQL Data Type: decimal(10, 6)`),
    __mj_Longitude: z.number().nullable().describe(`
        * * Field Name: __mj_Longitude
        * * Display Name: Longitude
        * * SQL Data Type: decimal(10, 6)`),
    RootParentTaxJurisdictionID: z.string().nullable().describe(`
        * * Field Name: RootParentTaxJurisdictionID
        * * Display Name: Root Parent Tax Jurisdiction ID
        * * SQL Data Type: uniqueidentifier`),
    ParentTaxJurisdictionIDDepth: z.number().nullable().describe(`
        * * Field Name: ParentTaxJurisdictionIDDepth
        * * Display Name: Parent Tax Jurisdiction ID Depth
        * * SQL Data Type: int`),
    ParentTaxJurisdictionIDPath: z.string().nullable().describe(`
        * * Field Name: ParentTaxJurisdictionIDPath
        * * Display Name: Parent Tax Jurisdiction ID Path
        * * SQL Data Type: nvarchar(MAX)`),
    ParentTaxJurisdictionIDIsLeaf: z.boolean().nullable().describe(`
        * * Field Name: ParentTaxJurisdictionIDIsLeaf
        * * Display Name: Parent Tax Jurisdiction ID Is Leaf
        * * SQL Data Type: bit`),
    ParentTaxJurisdictionIDChildCount: z.number().nullable().describe(`
        * * Field Name: ParentTaxJurisdictionIDChildCount
        * * Display Name: Parent Tax Jurisdiction ID Child Count
        * * SQL Data Type: int`),
});

export type mjBizAppsAccountingTaxJurisdictionEntityType = z.infer<typeof mjBizAppsAccountingTaxJurisdictionSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Tax Liabilities
 */
export const mjBizAppsAccountingTaxLiabilitySchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier.`),
    CompanyID: z.string().describe(`
        * * Field Name: CompanyID
        * * Display Name: Company
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
        * * Description: Company this liability belongs to.`),
    TaxAuthorityID: z.string().describe(`
        * * Field Name: TaxAuthorityID
        * * Display Name: Tax Authority
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Tax Authorities (vwTaxAuthorities.ID)
        * * Description: TaxAuthority owed.`),
    TaxJurisdictionID: z.string().describe(`
        * * Field Name: TaxJurisdictionID
        * * Display Name: Tax Jurisdiction
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Tax Jurisdictions (vwTaxJurisdictions.ID)
        * * Description: TaxJurisdiction the liability is scoped to.`),
    AccruedAmount: z.number().describe(`
        * * Field Name: AccruedAmount
        * * Display Name: Accrued Amount
        * * SQL Data Type: decimal(18, 2)
        * * Default Value: 0
        * * Description: Total tax accrued during the period (in functional currency).`),
    RemittedAmount: z.number().describe(`
        * * Field Name: RemittedAmount
        * * Display Name: Remitted Amount
        * * SQL Data Type: decimal(18, 2)
        * * Default Value: 0
        * * Description: Total amount remitted against this liability so far.`),
    Status: z.union([z.literal('Filed'), z.literal('Open'), z.literal('Paid'), z.literal('PartiallyPaid')]).describe(`
        * * Field Name: Status
        * * Display Name: Status
        * * SQL Data Type: nvarchar(20)
        * * Default Value: Open
    * * Value List Type: List
    * * Possible Values 
    *   * Filed
    *   * Open
    *   * Paid
    *   * PartiallyPaid
        * * Description: Lifecycle: Open | Filed | Paid | PartiallyPaid.`),
    DueDate: z.date().nullable().describe(`
        * * Field Name: DueDate
        * * Display Name: Due Date
        * * SQL Data Type: date
        * * Description: Statutory due date for filing/remittance.`),
    FilingFrequency: z.union([z.literal('Annual'), z.literal('Monthly'), z.literal('OnDemand'), z.literal('Quarterly'), z.literal('SemiAnnual')]).nullable().describe(`
        * * Field Name: FilingFrequency
        * * Display Name: Filing Frequency
        * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Annual
    *   * Monthly
    *   * OnDemand
    *   * Quarterly
    *   * SemiAnnual
        * * Description: Filing cadence: Monthly | Quarterly | SemiAnnual | Annual | OnDemand.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    Company: z.string().nullable().describe(`
        * * Field Name: Company
        * * Display Name: Company Name
        * * SQL Data Type: nvarchar(50)`),
    TaxAuthority: z.string().nullable().describe(`
        * * Field Name: TaxAuthority
        * * Display Name: Tax Authority Name
        * * SQL Data Type: nvarchar(200)`),
    TaxJurisdiction: z.string().nullable().describe(`
        * * Field Name: TaxJurisdiction
        * * Display Name: Tax Jurisdiction Name
        * * SQL Data Type: nvarchar(200)`),
});

export type mjBizAppsAccountingTaxLiabilityEntityType = z.infer<typeof mjBizAppsAccountingTaxLiabilitySchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Tax Rates
 */
export const mjBizAppsAccountingTaxRateSchema = z.object({
    ID: z.string().describe(`
        * * Field Name: ID
        * * Display Name: ID
        * * SQL Data Type: uniqueidentifier
        * * Default Value: newsequentialid()
        * * Description: Unique identifier.`),
    TaxJurisdictionID: z.string().describe(`
        * * Field Name: TaxJurisdictionID
        * * Display Name: Tax Jurisdiction ID
        * * SQL Data Type: uniqueidentifier
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Tax Jurisdictions (vwTaxJurisdictions.ID)
        * * Description: Jurisdiction this rate applies to.`),
    TaxCategory: z.string().describe(`
        * * Field Name: TaxCategory
        * * Display Name: Tax Category
        * * SQL Data Type: nvarchar(50)
        * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Tax Categories (vwTaxCategories.Code)
        * * Description: Tax category code referencing TaxCategory.Code (e.g. Standard, Reduced, Zero, Exempt, OutOfScope, Publications, Groceries, DigitalGoods).`),
    Rate: z.number().describe(`
        * * Field Name: Rate
        * * Display Name: Rate
        * * SQL Data Type: decimal(9, 6)
        * * Description: Rate as a decimal fraction. 0.0825 = 8.25%.`),
    EffectiveFrom: z.date().describe(`
        * * Field Name: EffectiveFrom
        * * Display Name: Effective From
        * * SQL Data Type: date
        * * Description: Earliest date this rate is effective.`),
    EffectiveTo: z.date().nullable().describe(`
        * * Field Name: EffectiveTo
        * * Display Name: Effective To
        * * SQL Data Type: date
        * * Description: Last date this rate is effective (NULL = open-ended).`),
    Source: z.string().describe(`
        * * Field Name: Source
        * * Display Name: Source
        * * SQL Data Type: nvarchar(50)
        * * Default Value: Manual
        * * Description: Source of the rate: Avalara | TaxJar | Manual.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    TaxJurisdiction: z.string().nullable().describe(`
        * * Field Name: TaxJurisdiction
        * * Display Name: Tax Jurisdiction
        * * SQL Data Type: nvarchar(200)`),
});

export type mjBizAppsAccountingTaxRateEntityType = z.infer<typeof mjBizAppsAccountingTaxRateSchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: Tax Categories
 */
export const mjBizAppsAccountingTaxCategorySchema = z.object({
    Code: z.string().describe(`
        * * Field Name: Code
        * * Display Name: Code
        * * SQL Data Type: nvarchar(50)
        * * Description: Stable machine code (primary key) for the tax category.`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(100)
        * * Description: Human-readable display name for the tax category.`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(500)
        * * Description: Guidance on which goods or services qualify for this tax category.`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Is Active
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this tax category is active for new tax rate definitions.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
});

export type mjBizAppsAccountingTaxCategoryEntityType = z.infer<typeof mjBizAppsAccountingTaxCategorySchema>;

/**
 * zod schema definition for the entity MJ_BizApps_Accounting: External Accounting Systems
 */
export const mjBizAppsAccountingExternalAccountingSystemSchema = z.object({
    Code: z.string().describe(`
        * * Field Name: Code
        * * Display Name: Code
        * * SQL Data Type: nvarchar(50)
        * * Description: Stable machine code (primary key) for the external accounting system.`),
    Name: z.string().describe(`
        * * Field Name: Name
        * * Display Name: Name
        * * SQL Data Type: nvarchar(100)
        * * Description: Human-readable display name for the external accounting system.`),
    Description: z.string().nullable().describe(`
        * * Field Name: Description
        * * Display Name: Description
        * * SQL Data Type: nvarchar(500)
        * * Description: Details about the external accounting system integration.`),
    IsDefault: z.boolean().describe(`
        * * Field Name: IsDefault
        * * Display Name: Is Default
        * * SQL Data Type: bit
        * * Default Value: 0
        * * Description: Whether this system is the default target when an account has no explicit ExternalSystem set. At most one row may have IsDefault = 1.`),
    IsActive: z.boolean().describe(`
        * * Field Name: IsActive
        * * Display Name: Is Active
        * * SQL Data Type: bit
        * * Default Value: 1
        * * Description: Whether this external accounting system is active.`),
    __mj_CreatedAt: z.date().describe(`
        * * Field Name: __mj_CreatedAt
        * * Display Name: Created At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
    __mj_UpdatedAt: z.date().describe(`
        * * Field Name: __mj_UpdatedAt
        * * Display Name: Updated At
        * * SQL Data Type: datetimeoffset
        * * Default Value: getutcdate()`),
});

export type mjBizAppsAccountingExternalAccountingSystemEntityType = z.infer<typeof mjBizAppsAccountingExternalAccountingSystemSchema>;
 
 

/**
 * MJ_BizApps_Accounting: Accounting Company Profiles - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: AccountingCompanyProfile
 * * Base View: vwAccountingCompanyProfiles
 * * @description IsA Disjoint child of __mj.Company (same UUID as the parent). Holds all Company-attribute extensions required by Accounting: business profile (EntityType, LegalStructure, jurisdiction, tax ID) and accounting-specific settings (functional currency, fiscal year, default GL accounts). MJ core stays minimal; nothing accounting-flavored leaks into it (BA-D9).
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Accounting Company Profiles')
export class mjBizAppsAccountingAccountingCompanyProfileEntity extends BaseEntity<mjBizAppsAccountingAccountingCompanyProfileEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Accounting Company Profiles record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Accounting Company Profiles record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingAccountingCompanyProfileEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: Accounting Company Profiles entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * CompanyCode: The company code must be uppercase, contain only alphanumeric characters, underscores, or hyphens, and be between 2 and 20 characters in length.
    * * FiscalYearStartDay: The fiscal year start day must be a valid day of the month, between 1 and 31.
    * * FiscalYearStartMonth: The fiscal year start month must be a valid calendar month between 1 (January) and 12 (December).
    * * ManualJournalEntryApprovalThreshold: Manual journal entry approval threshold, when specified, must be 0 or greater
    * * Table-Level: A company cannot be set as its own parent company. This prevents circular parent-child relationships in the accounting company hierarchy.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateCompanyCodeFormatAndLength(result);
        this.ValidateFiscalYearStartDayRange(result);
        this.ValidateFiscalYearStartMonthRange(result);
        this.ValidateManualJournalEntryApprovalThresholdNonNegative(result);
        this.ValidateParentAccountingCompanyIDNotSelfReferencing(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * The company code must be uppercase, contain only alphanumeric characters, underscores, or hyphens, and be between 2 and 20 characters in length.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateCompanyCodeFormatAndLength(result: ValidationResult) {
    	if (this.CompanyCode != null) {
    		const value = this.CompanyCode;
    		const isUppercase = value === value.toUpperCase();
    		const hasValidChars = /^[A-Z0-9_-]+$/.test(value);
    		const hasValidLength = value.length >= 2 && value.length <= 20;
    
    		if (!isUppercase || !hasValidChars || !hasValidLength) {
    			result.Errors.push(new ValidationErrorInfo(
    				"CompanyCode",
    				"Company Code must be uppercase, contain only letters, numbers, underscores, or hyphens, and be between 2 and 20 characters in length.",
    				value,
    				ValidationErrorType.Failure
    			));
    		}
    	}
    }

    /**
    * The fiscal year start day must be a valid day of the month, between 1 and 31.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateFiscalYearStartDayRange(result: ValidationResult) {
    	if (this.FiscalYearStartDay != null && (this.FiscalYearStartDay < 1 || this.FiscalYearStartDay > 31)) {
    		result.Errors.push(new ValidationErrorInfo(
    			"FiscalYearStartDay",
    			"Fiscal year start day must be between 1 and 31.",
    			this.FiscalYearStartDay,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * The fiscal year start month must be a valid calendar month between 1 (January) and 12 (December).
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateFiscalYearStartMonthRange(result: ValidationResult) {
    	if (this.FiscalYearStartMonth != null && (this.FiscalYearStartMonth < 1 || this.FiscalYearStartMonth > 12)) {
    		result.Errors.push(new ValidationErrorInfo(
    			"FiscalYearStartMonth",
    			"Fiscal year start month must be a valid calendar month between 1 and 12.",
    			this.FiscalYearStartMonth,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * Manual journal entry approval threshold, when specified, must be 0 or greater
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateManualJournalEntryApprovalThresholdNonNegative(result: ValidationResult) {
    	if (this.ManualJournalEntryApprovalThreshold != null && this.ManualJournalEntryApprovalThreshold < 0) {
    		result.Errors.push(new ValidationErrorInfo(
    			"ManualJournalEntryApprovalThreshold",
    			"Manual journal entry approval threshold must be 0 or greater.",
    			this.ManualJournalEntryApprovalThreshold,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * A company cannot be set as its own parent company. This prevents circular parent-child relationships in the accounting company hierarchy.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateParentAccountingCompanyIDNotSelfReferencing(result: ValidationResult) {
    	if (this.ParentAccountingCompanyID != null && UUIDsEqual(this.ParentAccountingCompanyID, this.ID)) {
    		result.Errors.push(new ValidationErrorInfo(
    			"ParentAccountingCompanyID",
    			"A company cannot be its own parent company.",
    			this.ParentAccountingCompanyID,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
    * * Description: Primary key AND foreign key to __mj.Company.ID. Same UUID as the parent Company row — this is the IsA pattern (BA-D9).
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: EntityType
    * * Display Name: Entity Type
    * * SQL Data Type: nvarchar(30)
    * * Default Value: Subsidiary
    * * Value List Type: List
    * * Possible Values 
    *   * Branch
    *   * CostCenter
    *   * Department
    *   * Division
    *   * JointVenture
    *   * LegalEntity
    *   * Other
    *   * Partner
    *   * Subsidiary
    * * Description: What kind of entity this is in the accounting structure: LegalEntity | Subsidiary | Division | Department | Branch | Partner | JointVenture | CostCenter | Other.
    */
    get EntityType(): 'Branch' | 'CostCenter' | 'Department' | 'Division' | 'JointVenture' | 'LegalEntity' | 'Other' | 'Partner' | 'Subsidiary' {
        return this.Get('EntityType');
    }
    set EntityType(value: 'Branch' | 'CostCenter' | 'Department' | 'Division' | 'JointVenture' | 'LegalEntity' | 'Other' | 'Partner' | 'Subsidiary') {
        this.Set('EntityType', value);
    }

    /**
    * * Field Name: LegalStructureType
    * * Display Name: Legal Structure Type
    * * SQL Data Type: nvarchar(30)
    * * Value List Type: List
    * * Possible Values 
    *   * C-Corp
    *   * International-GmbH
    *   * International-Ltd
    *   * International-Other
    *   * International-Pty
    *   * LLC
    *   * NonProfit-501c3
    *   * NonProfit-501c6
    *   * Other
    *   * Partnership
    *   * S-Corp
    *   * SoleProprietorship
    * * Description: Legal structure: LLC | C-Corp | S-Corp | Partnership | SoleProprietorship | NonProfit-501c3 | NonProfit-501c6 | International-Ltd | International-GmbH | International-Pty | International-Other | Other. Only meaningful when EntityType is a legal entity / subsidiary / partner.
    */
    get LegalStructureType(): 'C-Corp' | 'International-GmbH' | 'International-Ltd' | 'International-Other' | 'International-Pty' | 'LLC' | 'NonProfit-501c3' | 'NonProfit-501c6' | 'Other' | 'Partnership' | 'S-Corp' | 'SoleProprietorship' | null {
        return this.Get('LegalStructureType');
    }
    set LegalStructureType(value: 'C-Corp' | 'International-GmbH' | 'International-Ltd' | 'International-Other' | 'International-Pty' | 'LLC' | 'NonProfit-501c3' | 'NonProfit-501c6' | 'Other' | 'Partnership' | 'S-Corp' | 'SoleProprietorship' | null) {
        this.Set('LegalStructureType', value);
    }

    /**
    * * Field Name: IncorporationDate
    * * Display Name: Incorporation Date
    * * SQL Data Type: date
    * * Description: Date the entity was legally incorporated/registered.
    */
    get IncorporationDate(): Date | null {
        return this.Get('IncorporationDate');
    }
    set IncorporationDate(value: Date | null) {
        this.Set('IncorporationDate', value);
    }

    /**
    * * Field Name: JurisdictionCountry
    * * Display Name: Jurisdiction Country
    * * SQL Data Type: char(2)
    * * Description: ISO 3166-1 alpha-2 country code where this entity is incorporated. Free-form; not FK-constrained to keep dependency on geography modeling clean.
    */
    get JurisdictionCountry(): string | null {
        return this.Get('JurisdictionCountry');
    }
    set JurisdictionCountry(value: string | null) {
        this.Set('JurisdictionCountry', value);
    }

    /**
    * * Field Name: JurisdictionRegion
    * * Display Name: Jurisdiction Region
    * * SQL Data Type: nvarchar(50)
    * * Description: State/province sub-national region, free-form.
    */
    get JurisdictionRegion(): string | null {
        return this.Get('JurisdictionRegion');
    }
    set JurisdictionRegion(value: string | null) {
        this.Set('JurisdictionRegion', value);
    }

    /**
    * * Field Name: FederalTaxID
    * * Display Name: Federal Tax ID
    * * SQL Data Type: nvarchar(40)
    * * Description: Federal tax identifier — EIN (US), ABN (Australia), VAT registration (EU), etc.
    */
    get FederalTaxID(): string | null {
        return this.Get('FederalTaxID');
    }
    set FederalTaxID(value: string | null) {
        this.Set('FederalTaxID', value);
    }

    /**
    * * Field Name: OperatingTimeZone
    * * Display Name: Operating Time Zone
    * * SQL Data Type: nvarchar(60)
    * * Description: Optional IANA time-zone name (e.g. 'America/Chicago') that overrides the business time zone (BizApps.BusinessTimeZone) for this company. Display only: timestamps are stored in UTC and "today" / cutoff calculations use the business time zone. Leave blank to inherit it.
    */
    get OperatingTimeZone(): string | null {
        return this.Get('OperatingTimeZone');
    }
    set OperatingTimeZone(value: string | null) {
        this.Set('OperatingTimeZone', value);
    }

    /**
    * * Field Name: CompanyCode
    * * Display Name: Company Code
    * * SQL Data Type: nvarchar(20)
    * * Description: Short code used in JE numbering ('JE-{CompanyCode}-{FY}-{seq}'). Uppercase alphanumeric + dash/underscore. UNIQUE per deployment (BA-D15).
    */
    get CompanyCode(): string {
        return this.Get('CompanyCode');
    }
    set CompanyCode(value: string) {
        this.Set('CompanyCode', value);
    }

    /**
    * * Field Name: FunctionalCurrencyCode
    * * Display Name: Functional Currency Code
    * * SQL Data Type: char(3)
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Currencies (vwCurrencies.Code)
    * * Description: ISO 4217 currency code (CHAR(3)) for the functional currency. All JEs post in this currency; original-currency triple on JE lines records the source-transaction currency when different (BA-D10).
    */
    get FunctionalCurrencyCode(): string {
        return this.Get('FunctionalCurrencyCode');
    }
    set FunctionalCurrencyCode(value: string) {
        this.Set('FunctionalCurrencyCode', value);
    }

    /**
    * * Field Name: ReportingCurrencyCode
    * * Display Name: Reporting Currency Code
    * * SQL Data Type: char(3)
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Currencies (vwCurrencies.Code)
    * * Description: Reporting currency for consolidation. NULL = same as functional currency.
    */
    get ReportingCurrencyCode(): string | null {
        return this.Get('ReportingCurrencyCode');
    }
    set ReportingCurrencyCode(value: string | null) {
        this.Set('ReportingCurrencyCode', value);
    }

    /**
    * * Field Name: FiscalYearStartMonth
    * * Display Name: Fiscal Year Start Month
    * * SQL Data Type: tinyint
    * * Default Value: 1
    * * Description: Calendar month (1-12) when the fiscal year begins. Default 1 (Jan-start calendar).
    */
    get FiscalYearStartMonth(): number {
        return this.Get('FiscalYearStartMonth');
    }
    set FiscalYearStartMonth(value: number) {
        this.Set('FiscalYearStartMonth', value);
    }

    /**
    * * Field Name: FiscalYearStartDay
    * * Display Name: Fiscal Year Start Day
    * * SQL Data Type: tinyint
    * * Default Value: 1
    * * Description: Calendar day-of-month (1-31) when the fiscal year begins. Default 1.
    */
    get FiscalYearStartDay(): number {
        return this.Get('FiscalYearStartDay');
    }
    set FiscalYearStartDay(value: number) {
        this.Set('FiscalYearStartDay', value);
    }

    /**
    * * Field Name: ParentAccountingCompanyID
    * * Display Name: Parent Accounting Company
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Accounting Company Profiles (vwAccountingCompanyProfiles.ID)
    * * Description: The company this profile sits under. A Division, Department or Branch keeps no books of its own: it uses the books of its legal entity, the first company up this chain whose EntityType is any other type. Any other type is its own legal entity and the parent records ownership only. Parents may nest; a cycle is refused (trigger trg_ACP_NoChains).
    */
    get ParentAccountingCompanyID(): string | null {
        return this.Get('ParentAccountingCompanyID');
    }
    set ParentAccountingCompanyID(value: string | null) {
        this.Set('ParentAccountingCompanyID', value);
    }

    /**
    * * Field Name: ApprovalCFOUserID
    * * Display Name: Approval CFO User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The CFO (an __mj.User — a security identity) who must approve a Journal Entry Batch for this company before it dispatches to the ERP. Resolved by the bizapps-tasks approval gate. Nullable: companies without a configured CFO fall back to the role-based resolver.
    */
    get ApprovalCFOUserID(): string | null {
        return this.Get('ApprovalCFOUserID');
    }
    set ApprovalCFOUserID(value: string | null) {
        this.Set('ApprovalCFOUserID', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Is Active
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this profile is currently active. Inactive companies cannot have new JEs.
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: PostingStartDate
    * * Display Name: Posting Start Date
    * * SQL Data Type: date
    * * Description: The first EffectiveDate this company posts to the ERP. Journal entries dated before it never enter a posting batch (for example, history brought in at cutover that the ERP already holds). NULL means no floor: every Pending entry is a candidate.
    */
    get PostingStartDate(): Date | null {
        return this.Get('PostingStartDate');
    }
    set PostingStartDate(value: Date | null) {
        this.Set('PostingStartDate', value);
    }

    /**
    * * Field Name: ManualJournalEntryApprovalThreshold
    * * Display Name: Manual Journal Entry Approval Threshold
    * * SQL Data Type: decimal(19, 4)
    * * Description: The amount (total debits) at or below which a manual journal entry is approved by a holder of ManualJournalEntryApproverRoleID; above it, by the Approval CFO. NULL, the default, switches manual-entry approval off for this company: manual entries batch as before.
    */
    get ManualJournalEntryApprovalThreshold(): number | null {
        return this.Get('ManualJournalEntryApprovalThreshold');
    }
    set ManualJournalEntryApprovalThreshold(value: number | null) {
        this.Set('ManualJournalEntryApprovalThreshold', value);
    }

    /**
    * * Field Name: ManualJournalEntryApproverRoleID
    * * Display Name: Manual Journal Entry Approver Role ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Roles (vwRoles.ID)
    * * Description: The role whose holders approve a manual journal entry at or below ManualJournalEntryApprovalThreshold, never the entry's creator. NULL sends every manual entry to the Approval CFO while the threshold is set.
    */
    get ManualJournalEntryApproverRoleID(): string | null {
        return this.Get('ManualJournalEntryApproverRoleID');
    }
    set ManualJournalEntryApproverRoleID(value: string | null) {
        this.Set('ManualJournalEntryApproverRoleID', value);
    }

    /**
    * * Field Name: BooksClosedThroughDate
    * * Display Name: Books Closed Through Date
    * * SQL Data Type: date
    * * Description: The last day of the latest month finance has closed for this company. A journal entry batch, progress measurement or correction dated on or before it is in a closed month. NULL means nothing is closed. Set by finance when a close finishes; moving it back reopens a month.
    */
    get BooksClosedThroughDate(): Date | null {
        return this.Get('BooksClosedThroughDate');
    }
    set BooksClosedThroughDate(value: Date | null) {
        this.Set('BooksClosedThroughDate', value);
    }

    /**
    * * Field Name: ERPJournalCode
    * * Display Name: ERP Journal Code
    * * SQL Data Type: nvarchar(50)
    * * Description: General journal batch / section code in the external ERP (e.g. Business Central journal code such as DEFAULT or GENERAL) into which this company posts journal entry batches. NULL uses the ERP provider default (DEFAULT).
    */
    get ERPJournalCode(): string | null {
        return this.Get('ERPJournalCode');
    }
    set ERPJournalCode(value: string | null) {
        this.Set('ERPJournalCode', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Company Name
    * * SQL Data Type: nvarchar(50)
    * * IS-A Source: Inherited from MJ: Companies
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(200)
    * * IS-A Source: Inherited from MJ: Companies
    */
    get Description(): string {
        return this.Get('Description');
    }
    set Description(value: string) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: Website
    * * Display Name: Website
    * * SQL Data Type: nvarchar(100)
    * * IS-A Source: Inherited from MJ: Companies
    */
    get Website(): string | null {
        return this.Get('Website');
    }
    set Website(value: string | null) {
        this.Set('Website', value);
    }

    /**
    * * Field Name: LogoURL
    * * Display Name: Logo URL
    * * SQL Data Type: nvarchar(500)
    * * IS-A Source: Inherited from MJ: Companies
    */
    get LogoURL(): string | null {
        return this.Get('LogoURL');
    }
    set LogoURL(value: string | null) {
        this.Set('LogoURL', value);
    }

    /**
    * * Field Name: Domain
    * * Display Name: Domain
    * * SQL Data Type: nvarchar(255)
    * * IS-A Source: Inherited from MJ: Companies
    */
    get Domain(): string | null {
        return this.Get('Domain');
    }
    set Domain(value: string | null) {
        this.Set('Domain', value);
    }

    /**
    * * Field Name: FunctionalCurrencyCode_Virtual
    * * Display Name: Functional Currency Code (Virtual)
    * * SQL Data Type: nvarchar(80)
    */
    get FunctionalCurrencyCode_Virtual(): string | null {
        return this.Get('FunctionalCurrencyCode_Virtual');
    }

    /**
    * * Field Name: ReportingCurrencyCode_Virtual
    * * Display Name: Reporting Currency Code (Virtual)
    * * SQL Data Type: nvarchar(80)
    */
    get ReportingCurrencyCode_Virtual(): string | null {
        return this.Get('ReportingCurrencyCode_Virtual');
    }

    /**
    * * Field Name: ApprovalCFOUser
    * * Display Name: Approval CFO User Name
    * * SQL Data Type: nvarchar(100)
    */
    get ApprovalCFOUser(): string | null {
        return this.Get('ApprovalCFOUser');
    }

    /**
    * * Field Name: ManualJournalEntryApproverRole
    * * Display Name: Manual Journal Entry Approver Role
    * * SQL Data Type: nvarchar(50)
    */
    get ManualJournalEntryApproverRole(): string | null {
        return this.Get('ManualJournalEntryApproverRole');
    }

    /**
    * * Field Name: __mj_Latitude
    * * Display Name: Latitude
    * * SQL Data Type: decimal(10, 6)
    */
    get __mj_Latitude(): number | null {
        return this.Get('__mj_Latitude');
    }

    /**
    * * Field Name: __mj_Longitude
    * * Display Name: Longitude
    * * SQL Data Type: decimal(10, 6)
    */
    get __mj_Longitude(): number | null {
        return this.Get('__mj_Longitude');
    }

    /**
    * * Field Name: RootParentAccountingCompanyID
    * * Display Name: Root Parent Accounting Company
    * * SQL Data Type: uniqueidentifier
    */
    get RootParentAccountingCompanyID(): string | null {
        return this.Get('RootParentAccountingCompanyID');
    }

    /**
    * * Field Name: ParentAccountingCompanyIDDepth
    * * Display Name: Parent Accounting Company ID Depth
    * * SQL Data Type: int
    */
    get ParentAccountingCompanyIDDepth(): number | null {
        return this.Get('ParentAccountingCompanyIDDepth');
    }

    /**
    * * Field Name: ParentAccountingCompanyIDPath
    * * Display Name: Parent Accounting Company ID Path
    * * SQL Data Type: nvarchar(MAX)
    */
    get ParentAccountingCompanyIDPath(): string | null {
        return this.Get('ParentAccountingCompanyIDPath');
    }

    /**
    * * Field Name: ParentAccountingCompanyIDIsLeaf
    * * Display Name: Parent Accounting Company ID Is Leaf
    * * SQL Data Type: bit
    */
    get ParentAccountingCompanyIDIsLeaf(): boolean | null {
        return this.Get('ParentAccountingCompanyIDIsLeaf');
    }

    /**
    * * Field Name: ParentAccountingCompanyIDChildCount
    * * Display Name: Parent Accounting Company ID Child Count
    * * SQL Data Type: int
    */
    get ParentAccountingCompanyIDChildCount(): number | null {
        return this.Get('ParentAccountingCompanyIDChildCount');
    }
}


/**
 * Host-tunable bag on AccountingEngineExtension.Configuration.
 *
 * Stored as JSON on `__mj_BizAppsAccounting.AccountingEngineExtension`.
 * CodeGen emits a typed `ConfigurationObject` accessor on the entity
 * returning `mjBizAppsAccountingAccountingEngineExtensionEntity_IAccountingEngineExtensionConfiguration | null`.
 *
 * Hook participation is NOT here — that lives on
 * `BaseAccountingEngineExtension` getters (`RunAfterSyncMasterData`, …)
 * and Before/After method overrides. This bag is host knobs only.
 *
 * Extension-specific keys may be present in the stored JSON; the owning
 * class documents them. They are not declared on this common interface.
 */
export interface mjBizAppsAccountingAccountingEngineExtensionEntity_IAccountingEngineExtensionConfiguration {
    /**
     * ISO date (YYYY-MM-DD) the extension should use when the engine did
     * not pass an as-of. NULL/omit = engine context (typically today UTC).
     */
    AsOf?: string | null;

    /**
     * When the triggering engine verb names objects (SyncMasterData), skip
     * this extension unless the intersection is non-empty. NULL/omit = always
     * run for a participating verb.
     */
    Objects?: Array<'accounts' | 'dimensions' | 'dimensionValues'> | null;

    /**
     * If true, a thrown extension does not fail the engine verb. Default
     * false — fail closed, matching the rest of the accounting engine.
     */
    ContinueOnError?: boolean | null;
}

/**
 * MJ_BizApps_Accounting: Accounting Engine Extensions - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: AccountingEngineExtension
 * * Base View: vwAccountingEngineExtensions
 * * @description Registry of extensions the Accounting engine invokes around its verbs (sync, post, later others). Other Open Apps insert a row and @RegisterClass a BaseAccountingEngineExtension. Status lets a host disable without a rebuild. Configuration is a JSON bag (IAccountingEngineExtensionConfiguration) for host-tunable parameters. Hook participation is on the class (getters + Before/After overrides), not columns. Empty in this app — consumers seed their own rows. Not the ERP provider plugin list.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Accounting Engine Extensions')
export class mjBizAppsAccountingAccountingEngineExtensionEntity extends BaseEntity<mjBizAppsAccountingAccountingEngineExtensionEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Accounting Engine Extensions record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Accounting Engine Extensions record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingAccountingEngineExtensionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: Accounting Engine Extensions entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Configuration: The configuration settings, if provided, must be in a valid JSON format to ensure they can be correctly parsed and processed by the system.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateConfigurationIsJson(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * The configuration settings, if provided, must be in a valid JSON format to ensure they can be correctly parsed and processed by the system.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateConfigurationIsJson(result: ValidationResult) {
        if (this.Configuration != null && this.Configuration.trim() !== "") {
            try {
                JSON.parse(this.Configuration);
            } catch (e) {
                result.Errors.push(new ValidationErrorInfo(
                    "Configuration",
                    "The Configuration field must be a valid JSON string.",
                    this.Configuration,
                    ValidationErrorType.Failure
                ));
            }
        }
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: Code
    * * Display Name: Code
    * * SQL Data Type: nvarchar(80)
    * * Description: Stable engine key, unique. Must match the subclass Code getter. Example: ImportBankAccountBalances.
    */
    get Code(): string {
        return this.Get('Code');
    }
    set Code(value: string) {
        this.Set('Code', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(200)
    * * Description: Display name in Explorer and the accounting dashboard.
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: What this extension does, which app owns it, and what it writes (its own tables, never accounting's).
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: DriverClass
    * * Display Name: Driver Class
    * * SQL Data Type: nvarchar(255)
    * * Description: ClassFactory key for the @RegisterClass subclass of BaseAccountingEngineExtension. Must be loaded in the host (MJAPI) or the engine logs and skips.
    */
    get DriverClass(): string {
        return this.Get('DriverClass');
    }
    set DriverClass(value: string) {
        this.Set('DriverClass', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Disabled
    * * Description: Active = engine instantiates this extension and honors its class getters. Disabled = skip without a rebuild.
    */
    get Status(): 'Active' | 'Disabled' {
        return this.Get('Status');
    }
    set Status(value: 'Active' | 'Disabled') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: Sequence
    * * Display Name: Sequence
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Run order among Active extensions at the same verb. Lower first. Ties break on Code.
    */
    get Sequence(): number {
        return this.Get('Sequence');
    }
    set Sequence(value: number) {
        this.Set('Sequence', value);
    }

    /**
    * * Field Name: CompanyID
    * * Display Name: Company ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
    * * Description: NULL = run for every company in the engine call. Set = run only for that Company. One row per Code; subset-of-companies is a later child table if a host needs it.
    */
    get CompanyID(): string | null {
        return this.Get('CompanyID');
    }
    set CompanyID(value: string | null) {
        this.Set('CompanyID', value);
    }

    /**
    * * Field Name: Configuration
    * * Display Name: Configuration
    * * SQL Data Type: nvarchar(MAX)
    * * JSON Type: mjBizAppsAccountingAccountingEngineExtensionEntity_IAccountingEngineExtensionConfiguration
    * * Description: Host-tunable JSON bag (IAccountingEngineExtensionConfiguration): AsOf, Objects, ContinueOnError, plus extension-specific keys. NOT hook flags — those are class getters. NULL = class/engine defaults. ISJSON-enforced.
    */
    get Configuration(): string | null {
        return this.Get('Configuration');
    }
    set Configuration(value: string | null) {
        this.Set('Configuration', value);
    }

    /**
    * Typed accessor for Configuration — a live view of the parsed JSON as mjBizAppsAccountingAccountingEngineExtensionEntity_IAccountingEngineExtensionConfiguration.
    * Edits made through it, at any depth (`obj.a.b = 1`, `arr.push(x)`, `delete obj.k`), update the
    * underlying Configuration field, so it becomes dirty and Save() persists them. If the raw value changes by
    * any other route (Load, Set, revert) the next read re-parses, and objects obtained earlier are
    * detached: writing through one throws. To clone, structuredClone or postMessage the value use
    * ToPlainJSON() from @memberjunction/core.
    */
    get ConfigurationObject(): mjBizAppsAccountingAccountingEngineExtensionEntity_IAccountingEngineExtensionConfiguration | null {
        return this.GetJSONFieldObject<mjBizAppsAccountingAccountingEngineExtensionEntity_IAccountingEngineExtensionConfiguration>('Configuration');
    }
    set ConfigurationObject(value: mjBizAppsAccountingAccountingEngineExtensionEntity_IAccountingEngineExtensionConfiguration | null) {
        this.SetJSONFieldObject<mjBizAppsAccountingAccountingEngineExtensionEntity_IAccountingEngineExtensionConfiguration>('Configuration', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Company
    * * Display Name: Company
    * * SQL Data Type: nvarchar(50)
    */
    get Company(): string | null {
        return this.Get('Company');
    }
}


/**
 * MJ_BizApps_Accounting: Company Tax Nexus - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: CompanyTaxNexus
 * * Base View: vwCompanyTaxNexus
 * * @description Where THIS company must collect tax. Nexus is a property of our own legal entity's registrations, which is why it lives with Company rather than with the order. The mirror question - whether a BUYER is exempt - is CustomerTaxExemption in bizapps-orders. Both must hold to charge: the seller has nexus AND the buyer is not exempt AND the product is taxable there.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Company Tax Nexus')
export class mjBizAppsAccountingCompanyTaxNexusEntity extends BaseEntity<mjBizAppsAccountingCompanyTaxNexusEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Company Tax Nexus record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Company Tax Nexus record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingCompanyTaxNexusEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: Company Tax Nexus entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Table-Level: The registration end date must be on or after the registration start date if an end date is provided.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateRegisteredToOnOrAfterRegisteredFrom(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * The registration end date must be on or after the registration start date if an end date is provided.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateRegisteredToOnOrAfterRegisteredFrom(result: ValidationResult) {
    	if (this.RegisteredTo != null && this.RegisteredFrom != null) {
    		const toDate = new Date(this.RegisteredTo);
    		const fromDate = new Date(this.RegisteredFrom);
    		if (toDate < fromDate) {
    			result.Errors.push(new ValidationErrorInfo(
    				"RegisteredTo",
    				"The registration end date (Registered To) must be on or after the registration start date (Registered From).",
    				this.RegisteredTo,
    				ValidationErrorType.Failure
    			));
    		}
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: CompanyID
    * * Display Name: Company
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
    * * Description: The legal entity with the obligation.
    */
    get CompanyID(): string {
        return this.Get('CompanyID');
    }
    set CompanyID(value: string) {
        this.Set('CompanyID', value);
    }

    /**
    * * Field Name: TaxJurisdictionID
    * * Display Name: Tax Jurisdiction
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Tax Jurisdictions (vwTaxJurisdictions.ID)
    * * Description: The jurisdiction it must collect for.
    */
    get TaxJurisdictionID(): string {
        return this.Get('TaxJurisdictionID');
    }
    set TaxJurisdictionID(value: string) {
        this.Set('TaxJurisdictionID', value);
    }

    /**
    * * Field Name: NexusType
    * * Display Name: Nexus Type
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Economic
    * * Value List Type: List
    * * Possible Values 
    *   * Economic
    *   * Marketplace
    *   * Physical
    *   * Voluntary
    * * Description: WHY the obligation exists: Economic (crossed a revenue or transaction threshold), Physical (people, property or inventory in the state), Marketplace (a facilitator law attributes it) or Voluntary (registered without being required).
    */
    get NexusType(): 'Economic' | 'Marketplace' | 'Physical' | 'Voluntary' {
        return this.Get('NexusType');
    }
    set NexusType(value: 'Economic' | 'Marketplace' | 'Physical' | 'Voluntary') {
        this.Set('NexusType', value);
    }

    /**
    * * Field Name: RegistrationNumber
    * * Display Name: Registration Number
    * * SQL Data Type: nvarchar(100)
    * * Description: The permit or registration number issued by the jurisdiction.
    */
    get RegistrationNumber(): string | null {
        return this.Get('RegistrationNumber');
    }
    set RegistrationNumber(value: string | null) {
        this.Set('RegistrationNumber', value);
    }

    /**
    * * Field Name: RegisteredFrom
    * * Display Name: Registered From
    * * SQL Data Type: date
    * * Description: When the registration took effect.
    */
    get RegisteredFrom(): Date {
        return this.Get('RegisteredFrom');
    }
    set RegisteredFrom(value: Date) {
        this.Set('RegisteredFrom', value);
    }

    /**
    * * Field Name: RegisteredTo
    * * Display Name: Registered To
    * * SQL Data Type: date
    * * Description: When the REGISTRATION ended - not when the activity stopped. Registration is a one-way door: you must keep filing, including zero returns, until the account is formally closed, and a state will not close one with open periods.
    */
    get RegisteredTo(): Date | null {
        return this.Get('RegisteredTo');
    }
    set RegisteredTo(value: Date | null) {
        this.Set('RegisteredTo', value);
    }

    /**
    * * Field Name: ObligationEndsAt
    * * Display Name: Obligation Ends At
    * * SQL Data Type: date
    * * Description: When the duty to COLLECT ends, which routinely outlasts the activity that created it. California holds a seller through the nexus year plus the whole following calendar year; Colorado, Washington, Wisconsin, Iowa and Michigan through the following calendar year; Texas until twelve consecutive months below the threshold. Separate from RegisteredTo because collapsing the two would end the obligation early.
    */
    get ObligationEndsAt(): Date | null {
        return this.Get('ObligationEndsAt');
    }
    set ObligationEndsAt(value: Date | null) {
        this.Set('ObligationEndsAt', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(10)
    * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Inactive
    * * Description: Active | Inactive. A closed registration is retained rather than deleted - it is the evidence of what was true during an audited period.
    */
    get Status(): 'Active' | 'Inactive' {
        return this.Get('Status');
    }
    set Status(value: 'Active' | 'Inactive') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: Comments
    * * Display Name: Comments
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Free-text note, typically the nexus study or ruling that established the obligation.
    */
    get Comments(): string | null {
        return this.Get('Comments');
    }
    set Comments(value: string | null) {
        this.Set('Comments', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Company
    * * Display Name: Company Name
    * * SQL Data Type: nvarchar(50)
    */
    get Company(): string | null {
        return this.Get('Company');
    }

    /**
    * * Field Name: TaxJurisdiction
    * * Display Name: Jurisdiction Name
    * * SQL Data Type: nvarchar(200)
    */
    get TaxJurisdiction(): string | null {
        return this.Get('TaxJurisdiction');
    }
}


/**
 * MJ_BizApps_Accounting: Currencies - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: Currency
 * * Base View: vwCurrencies
 * * @description ISO-4217 currency reference data owned by BizAppsAccounting; seeded via metadata sync (metadata/currencies). Referenced by GLAccount, AccountingCompanyProfile, JournalEntryLine, and CurrencySpotRate.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Currencies')
export class mjBizAppsAccountingCurrencyEntity extends BaseEntity<mjBizAppsAccountingCurrencyEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Currencies record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Currencies record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingCurrencyEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: Currencies entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Code: The code must be written in all uppercase letters to ensure consistent formatting.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateCodeIsUpperCase(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * The code must be written in all uppercase letters to ensure consistent formatting.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateCodeIsUpperCase(result: ValidationResult) {
    	if (this.Code && this.Code !== this.Code.toUpperCase()) {
    		result.Errors.push(new ValidationErrorInfo(
    			"Code",
    			"The Code field must be in all uppercase letters.",
    			this.Code,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: Code
    * * Display Name: Code
    * * SQL Data Type: char(3)
    */
    get Code(): string {
        return this.Get('Code');
    }
    set Code(value: string) {
        this.Set('Code', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(80)
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Symbol
    * * Display Name: Symbol
    * * SQL Data Type: nvarchar(10)
    */
    get Symbol(): string | null {
        return this.Get('Symbol');
    }
    set Symbol(value: string | null) {
        this.Set('Symbol', value);
    }

    /**
    * * Field Name: DecimalPlaces
    * * Display Name: Decimal Places
    * * SQL Data Type: tinyint
    * * Default Value: 2
    */
    get DecimalPlaces(): number {
        return this.Get('DecimalPlaces');
    }
    set DecimalPlaces(value: number) {
        this.Set('DecimalPlaces', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Active
    * * SQL Data Type: bit
    * * Default Value: 1
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }
}


/**
 * MJ_BizApps_Accounting: Currency Spot Rates - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: CurrencySpotRate
 * * Base View: vwCurrencySpotRates
 * * @description Spot FX rate: units of ToCurrency per 1 unit of FromCurrency, on RateDate, from Source (ExchangeRate-API | ECB | OpenExchangeRates | Manual). Used for JE booking, period-end revaluation, and realized FX. Spot-only by design.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Currency Spot Rates')
export class mjBizAppsAccountingCurrencySpotRateEntity extends BaseEntity<mjBizAppsAccountingCurrencySpotRateEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Currency Spot Rates record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Currency Spot Rates record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingCurrencySpotRateEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: Currency Spot Rates entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Rate: The exchange rate must be a positive number greater than zero to ensure valid currency conversion calculations.
    * * Table-Level: The source currency and target currency must be different. An exchange rate cannot be defined between the same currency.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateRateGreaterThanZero(result);
        this.ValidateFromCurrencyCodeNotEqualToToCurrencyCode(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * The exchange rate must be a positive number greater than zero to ensure valid currency conversion calculations.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateRateGreaterThanZero(result: ValidationResult) {
    	if (this.Rate != null && this.Rate <= 0) {
    		result.Errors.push(new ValidationErrorInfo(
    			"Rate",
    			"The exchange rate must be greater than zero.",
    			this.Rate,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * The source currency and target currency must be different. An exchange rate cannot be defined between the same currency.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateFromCurrencyCodeNotEqualToToCurrencyCode(result: ValidationResult) {
    	if (this.FromCurrencyCode != null && this.ToCurrencyCode != null && this.FromCurrencyCode === this.ToCurrencyCode) {
    		result.Errors.push(new ValidationErrorInfo(
    			"ToCurrencyCode",
    			"The source currency and target currency must be different.",
    			this.ToCurrencyCode,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FromCurrencyCode
    * * Display Name: From Currency Code
    * * SQL Data Type: char(3)
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Currencies (vwCurrencies.Code)
    */
    get FromCurrencyCode(): string {
        return this.Get('FromCurrencyCode');
    }
    set FromCurrencyCode(value: string) {
        this.Set('FromCurrencyCode', value);
    }

    /**
    * * Field Name: ToCurrencyCode
    * * Display Name: To Currency Code
    * * SQL Data Type: char(3)
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Currencies (vwCurrencies.Code)
    */
    get ToCurrencyCode(): string {
        return this.Get('ToCurrencyCode');
    }
    set ToCurrencyCode(value: string) {
        this.Set('ToCurrencyCode', value);
    }

    /**
    * * Field Name: RateDate
    * * Display Name: Rate Date
    * * SQL Data Type: date
    */
    get RateDate(): Date {
        return this.Get('RateDate');
    }
    set RateDate(value: Date) {
        this.Set('RateDate', value);
    }

    /**
    * * Field Name: Rate
    * * Display Name: Rate
    * * SQL Data Type: decimal(18, 8)
    */
    get Rate(): number {
        return this.Get('Rate');
    }
    set Rate(value: number) {
        this.Set('Rate', value);
    }

    /**
    * * Field Name: Source
    * * Display Name: Source
    * * SQL Data Type: nvarchar(50)
    * * Default Value: Manual
    */
    get Source(): string {
        return this.Get('Source');
    }
    set Source(value: string) {
        this.Set('Source', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Active
    * * SQL Data Type: bit
    * * Default Value: 1
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: FromCurrencyCode_Virtual
    * * Display Name: From Currency
    * * SQL Data Type: nvarchar(80)
    */
    get FromCurrencyCode_Virtual(): string | null {
        return this.Get('FromCurrencyCode_Virtual');
    }

    /**
    * * Field Name: ToCurrencyCode_Virtual
    * * Display Name: To Currency
    * * SQL Data Type: nvarchar(80)
    */
    get ToCurrencyCode_Virtual(): string | null {
        return this.Get('ToCurrencyCode_Virtual');
    }
}


/**
 * MJ_BizApps_Accounting: Dimension Values - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: DimensionValue
 * * Base View: vwDimensionValues
 * * @description Hierarchical value within a Dimension. ParentDimensionValueID allows e.g. Region → State → City rollups.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Dimension Values')
export class mjBizAppsAccountingDimensionValueEntity extends BaseEntity<mjBizAppsAccountingDimensionValueEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Dimension Values record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Dimension Values record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingDimensionValueEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: Dimension Values entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Table-Level: The effective end date must be on or after the effective start date when both dates are provided.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateEffectiveToGreaterThanOrEqualToEffectiveFrom(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * The effective end date must be on or after the effective start date when both dates are provided.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateEffectiveToGreaterThanOrEqualToEffectiveFrom(result: ValidationResult) {
    	if (this.EffectiveTo != null && this.EffectiveFrom != null) {
    		if (new Date(this.EffectiveTo).getTime() < new Date(this.EffectiveFrom).getTime()) {
    			result.Errors.push(new ValidationErrorInfo(
    				"EffectiveTo",
    				"The effective end date must be on or after the effective start date.",
    				this.EffectiveTo,
    				ValidationErrorType.Failure
    			));
    		}
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: DimensionID
    * * Display Name: Dimension
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Dimensions (vwDimensions.ID)
    * * Description: Dimension this value belongs to.
    */
    get DimensionID(): string {
        return this.Get('DimensionID');
    }
    set DimensionID(value: string) {
        this.Set('DimensionID', value);
    }

    /**
    * * Field Name: Code
    * * Display Name: Code
    * * SQL Data Type: nvarchar(80)
    * * Description: Code for this value (unique within the dimension). E.g. 'Marketing', 'WestCoast', 'ProductLaunch2026'.
    */
    get Code(): string {
        return this.Get('Code');
    }
    set Code(value: string) {
        this.Set('Code', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(200)
    * * Description: Display name for this value.
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: ParentDimensionValueID
    * * Display Name: Parent Value
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Dimension Values (vwDimensionValues.ID)
    * * Description: Parent value for hierarchical dimensions (e.g. Country contains States).
    */
    get ParentDimensionValueID(): string | null {
        return this.Get('ParentDimensionValueID');
    }
    set ParentDimensionValueID(value: string | null) {
        this.Set('ParentDimensionValueID', value);
    }

    /**
    * * Field Name: EffectiveFrom
    * * Display Name: Effective From
    * * SQL Data Type: date
    * * Description: Earliest date this value is selectable (NULL = always).
    */
    get EffectiveFrom(): Date | null {
        return this.Get('EffectiveFrom');
    }
    set EffectiveFrom(value: Date | null) {
        this.Set('EffectiveFrom', value);
    }

    /**
    * * Field Name: EffectiveTo
    * * Display Name: Effective To
    * * SQL Data Type: date
    * * Description: Last date this value is selectable (NULL = never expires).
    */
    get EffectiveTo(): Date | null {
        return this.Get('EffectiveTo');
    }
    set EffectiveTo(value: Date | null) {
        this.Set('EffectiveTo', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Is Active
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this value is available for new tagging.
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Dimension
    * * Display Name: Dimension Name
    * * SQL Data Type: nvarchar(100)
    */
    get Dimension(): string | null {
        return this.Get('Dimension');
    }

    /**
    * * Field Name: ParentDimensionValue
    * * Display Name: Parent Value Name
    * * SQL Data Type: nvarchar(200)
    */
    get ParentDimensionValue(): string | null {
        return this.Get('ParentDimensionValue');
    }

    /**
    * * Field Name: RootParentDimensionValueID
    * * Display Name: Root Parent Value
    * * SQL Data Type: uniqueidentifier
    */
    get RootParentDimensionValueID(): string | null {
        return this.Get('RootParentDimensionValueID');
    }

    /**
    * * Field Name: ParentDimensionValueIDDepth
    * * Display Name: Parent Dimension Value ID Depth
    * * SQL Data Type: int
    */
    get ParentDimensionValueIDDepth(): number | null {
        return this.Get('ParentDimensionValueIDDepth');
    }

    /**
    * * Field Name: ParentDimensionValueIDPath
    * * Display Name: Parent Dimension Value ID Path
    * * SQL Data Type: nvarchar(MAX)
    */
    get ParentDimensionValueIDPath(): string | null {
        return this.Get('ParentDimensionValueIDPath');
    }

    /**
    * * Field Name: ParentDimensionValueIDIsLeaf
    * * Display Name: Parent Dimension Value ID Is Leaf
    * * SQL Data Type: bit
    */
    get ParentDimensionValueIDIsLeaf(): boolean | null {
        return this.Get('ParentDimensionValueIDIsLeaf');
    }

    /**
    * * Field Name: ParentDimensionValueIDChildCount
    * * Display Name: Parent Dimension Value ID Child Count
    * * SQL Data Type: int
    */
    get ParentDimensionValueIDChildCount(): number | null {
        return this.Get('ParentDimensionValueIDChildCount');
    }
}


/**
 * MJ_BizApps_Accounting: Dimensions - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: Dimension
 * * Base View: vwDimensions
 * * @description First-class analytical dimension used to tag JE lines (Department, CostCenter, Project, Region, ...). Optional — deployments with no dimensions defined just have a flat chart.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Dimensions')
export class mjBizAppsAccountingDimensionEntity extends BaseEntity<mjBizAppsAccountingDimensionEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Dimensions record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Dimensions record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingDimensionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier (UUID per BA-D3).
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: Code
    * * Display Name: Code
    * * SQL Data Type: nvarchar(40)
    * * Description: Short code for the dimension, e.g. 'Department', 'CostCenter'.
    */
    get Code(): string {
        return this.Get('Code');
    }
    set Code(value: string) {
        this.Set('Code', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(100)
    * * Description: Display name for the dimension.
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Detailed description of what the dimension tracks and how it is intended to be used in reports.
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: DisplayOrder
    * * Display Name: Display Order
    * * SQL Data Type: int
    * * Default Value: 100
    * * Description: Sort order in dropdowns and report filters. Lower values appear first.
    */
    get DisplayOrder(): number {
        return this.Get('DisplayOrder');
    }
    set DisplayOrder(value: number) {
        this.Set('DisplayOrder', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Is Active
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this dimension is available for new JE-line tagging. Inactive dimensions stay in historical data but are hidden from selection.
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }
}


/**
 * MJ_BizApps_Accounting: Finance Exception Types - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: FinanceExceptionType
 * * Base View: vwFinanceExceptionTypes
 * * @description Catalog of finance exception kinds (golive #279). Each row is one detector's rule: its stable Code, the app that raises it, whether it is active, and its thresholds in Configuration. Seeded by metadata; a type can be deactivated, or its Configuration changed, without a release.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Finance Exception Types')
export class mjBizAppsAccountingFinanceExceptionTypeEntity extends BaseEntity<mjBizAppsAccountingFinanceExceptionTypeEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Finance Exception Types record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Finance Exception Types record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingFinanceExceptionTypeEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: Finance Exception Types entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Code: The Code field cannot be empty or consist only of whitespace characters.
    * * Configuration: The configuration field must contain a valid JSON-formatted string to ensure system settings can be parsed and applied correctly.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateCodeNotEmpty(result);
        this.ValidateConfigurationIsJson(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * The Code field cannot be empty or consist only of whitespace characters.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateCodeNotEmpty(result: ValidationResult) {
    	if (this.Code === undefined || this.Code === null || this.Code.trim().length === 0) {
    		result.Errors.push(new ValidationErrorInfo(
    			"Code",
    			"Code cannot be empty or consist only of whitespace.",
    			this.Code,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * The configuration field must contain a valid JSON-formatted string to ensure system settings can be parsed and applied correctly.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateConfigurationIsJson(result: ValidationResult) {
    	if (this.Configuration != null && this.Configuration.trim() !== "") {
    		try {
    			JSON.parse(this.Configuration);
    		} catch (e) {
    			result.Errors.push(new ValidationErrorInfo(
    				"Configuration",
    				"The Configuration field must be a valid JSON string.",
    				this.Configuration,
    				ValidationErrorType.Failure
    			));
    		}
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: Code
    * * Display Name: Code
    * * SQL Data Type: nvarchar(60)
    * * Description: Stable machine code the detectors raise against (e.g. PROGRESS_JUDGMENT_CALL). Unique. Never rename: raising apps key on it.
    */
    get Code(): string {
        return this.Get('Code');
    }
    set Code(value: string) {
        this.Set('Code', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(100)
    * * Description: Display name for the exception kind.
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: What the detector looks for and why a reviewer should look at it.
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: OwningApp
    * * Display Name: Owning App
    * * SQL Data Type: nvarchar(100)
    * * Description: The app whose detector raises this kind (e.g. orders, sales). Informational; accounting does not run the detector.
    */
    get OwningApp(): string {
        return this.Get('OwningApp');
    }
    set OwningApp(value: string) {
        this.Set('OwningApp', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Is Active
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether the detector raises this kind. An inactive type is skipped by Accounting.RaiseFinanceExceptions and by the detector itself; existing rows stay on the list.
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: Configuration
    * * Display Name: Configuration
    * * SQL Data Type: nvarchar(MAX)
    * * Default Value: {}
    * * Description: JSON object of the detector's thresholds (e.g. {"MinDaysSinceClose":7}). Read by the detector through Accounting.GetFinanceExceptionTypes. Must be valid JSON.
    */
    get Configuration(): string {
        return this.Get('Configuration');
    }
    set Configuration(value: string) {
        this.Set('Configuration', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }
}


/**
 * MJ_BizApps_Accounting: Finance Exceptions - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: FinanceException
 * * Base View: vwFinanceExceptions
 * * @description Records a finance reviewer must look at before a month is closed (golive #279). Raised by detectors in consuming apps through Accounting.RaiseFinanceExceptions, idempotent on (FinanceExceptionTypeID, DedupeKey). Cleared only through Accounting.ClearFinanceException, by a holder of MJ.BizApps.Accounting.FinanceExceptions.Clear who is not the source record's creator. A company's month is ready to close when it has no Open rows.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Finance Exceptions')
export class mjBizAppsAccountingFinanceExceptionEntity extends BaseEntity<mjBizAppsAccountingFinanceExceptionEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Finance Exceptions record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Finance Exceptions record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingFinanceExceptionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: Finance Exceptions entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * DedupeKey: The deduplication key must not be empty or consist only of spaces.
    * * Summary: The summary field cannot be empty or consist only of spaces.
    * * Table-Level: Ensures that open exceptions do not have any review information, while corrected or reviewed exceptions must have both a reviewer and a review timestamp.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateDedupeKeyNotEmpty(result);
        this.ValidateSummaryNotEmpty(result);
        this.ValidateStatusAndReviewDetails(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * The deduplication key must not be empty or consist only of spaces.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    	public ValidateDedupeKeyNotEmpty(result: ValidationResult) {
    		if (this.DedupeKey === undefined || this.DedupeKey === null || this.DedupeKey.trim() === "") {
    			result.Errors.push(new ValidationErrorInfo(
    				"DedupeKey",
    				"Dedupe Key cannot be empty or consist only of spaces.",
    				this.DedupeKey,
    				ValidationErrorType.Failure
    			));
    		}
    	}

    /**
    * The summary field cannot be empty or consist only of spaces.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateSummaryNotEmpty(result: ValidationResult) {
    	if (this.Summary != null && this.Summary.trim().length === 0) {
    		result.Errors.push(new ValidationErrorInfo(
    			"Summary",
    			"Summary cannot be empty or consist only of spaces.",
    			this.Summary,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * Ensures that open exceptions do not have any review information, while corrected or reviewed exceptions must have both a reviewer and a review timestamp.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateStatusAndReviewDetails(result: ValidationResult) {
    	const status = this.Status;
    	const hasReviewer = this.ReviewedByUserID !== null && this.ReviewedByUserID !== undefined;
    	const hasReviewedAt = this.ReviewedAt !== null && this.ReviewedAt !== undefined;
    	const hasReviewNote = this.ReviewNote !== null && this.ReviewNote !== undefined;
    
    	const conditionOpen = status === "Open" && !hasReviewer && !hasReviewedAt && !hasReviewNote;
    	const conditionReviewed = (status === "Corrected" || status === "Reviewed") && hasReviewer && hasReviewedAt;
    
    	if (!conditionOpen && !conditionReviewed) {
    		result.Errors.push(new ValidationErrorInfo(
    			"Status",
    			"An 'Open' status requires all review fields to be empty. A 'Corrected' or 'Reviewed' status requires both ReviewedByUserID and ReviewedAt to be populated.",
    			this.Status,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: FinanceExceptionTypeID
    * * Display Name: Finance Exception Type ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Finance Exception Types (vwFinanceExceptionTypes.ID)
    * * Description: The kind of exception.
    */
    get FinanceExceptionTypeID(): string {
        return this.Get('FinanceExceptionTypeID');
    }
    set FinanceExceptionTypeID(value: string) {
        this.Set('FinanceExceptionTypeID', value);
    }

    /**
    * * Field Name: SourceEntityID
    * * Display Name: Source Entity ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Entities (vwEntities.ID)
    * * Description: MJ entity of the record that raised the exception. With SourceRecordID, names the source record.
    */
    get SourceEntityID(): string {
        return this.Get('SourceEntityID');
    }
    set SourceEntityID(value: string) {
        this.Set('SourceEntityID', value);
    }

    /**
    * * Field Name: SourceRecordID
    * * Display Name: Source Record ID
    * * SQL Data Type: nvarchar(450)
    * * Description: Primary key of the source record, in the entity named by SourceEntityID.
    */
    get SourceRecordID(): string {
        return this.Get('SourceRecordID');
    }
    set SourceRecordID(value: string) {
        this.Set('SourceRecordID', value);
    }

    /**
    * * Field Name: CompanyID
    * * Display Name: Company ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
    * * Description: The company whose books the exception affects. Ready-to-close is judged per company and month.
    */
    get CompanyID(): string {
        return this.Get('CompanyID');
    }
    set CompanyID(value: string) {
        this.Set('CompanyID', value);
    }

    /**
    * * Field Name: Amount
    * * Display Name: Amount
    * * SQL Data Type: decimal(19, 4)
    * * Description: The amount at stake, in the source record's currency. NULL when the detector cannot state one.
    */
    get Amount(): number | null {
        return this.Get('Amount');
    }
    set Amount(value: number | null) {
        this.Set('Amount', value);
    }

    /**
    * * Field Name: ExceptionDate
    * * Display Name: Exception Date
    * * SQL Data Type: date
    * * Description: The business day the exception belongs to. Its month is the close it blocks.
    */
    get ExceptionDate(): Date {
        return this.Get('ExceptionDate');
    }
    set ExceptionDate(value: Date) {
        this.Set('ExceptionDate', value);
    }

    /**
    * * Field Name: DetectedAt
    * * Display Name: Detected At
    * * SQL Data Type: datetimeoffset
    * * Default Value: sysdatetimeoffset()
    * * Description: When the exception was raised (UTC).
    */
    get DetectedAt(): Date {
        return this.Get('DetectedAt');
    }
    set DetectedAt(value: Date) {
        this.Set('DetectedAt', value);
    }

    /**
    * * Field Name: Summary
    * * Display Name: Summary
    * * SQL Data Type: nvarchar(1000)
    * * Description: Plain description of what the detector found in the data.
    */
    get Summary(): string {
        return this.Get('Summary');
    }
    set Summary(value: string) {
        this.Set('Summary', value);
    }

    /**
    * * Field Name: DedupeKey
    * * Display Name: Dedupe Key
    * * SQL Data Type: nvarchar(400)
    * * Description: The detector's identity for this occurrence (e.g. the source record ID, or record ID and month). Unique per type: raising the same key again returns the existing row. If that row is still Open and the repeat raise carries a different creator, its SourceCreatedByUserID, CreatorUnresolved and Summary are updated to match; nothing else changes, and Reviewed or Corrected rows are never touched.
    */
    get DedupeKey(): string {
        return this.Get('DedupeKey');
    }
    set DedupeKey(value: string) {
        this.Set('DedupeKey', value);
    }

    /**
    * * Field Name: SourceCreatedByUserID
    * * Display Name: Source Created By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The login whose judgement is under review — the attester, booker or deal owner. This user may not clear the exception. NULL when there is none or it could not be resolved.
    */
    get SourceCreatedByUserID(): string | null {
        return this.Get('SourceCreatedByUserID');
    }
    set SourceCreatedByUserID(value: string | null) {
        this.Set('SourceCreatedByUserID', value);
    }

    /**
    * * Field Name: CreatorUnresolved
    * * Display Name: Creator Unresolved
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: 1 = the source record has a creator who has no linked login, so separation of duties cannot be checked and the exception cannot be cleared until that is resolved.
    */
    get CreatorUnresolved(): boolean {
        return this.Get('CreatorUnresolved');
    }
    set CreatorUnresolved(value: boolean) {
        this.Set('CreatorUnresolved', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Open
    * * Value List Type: List
    * * Possible Values 
    *   * Corrected
    *   * Open
    *   * Reviewed
    * * Description: Open until cleared. Reviewed: the judgement stands. Corrected: the data was fixed. Both are terminal and reachable only through Accounting.ClearFinanceException.
    */
    get Status(): 'Corrected' | 'Open' | 'Reviewed' {
        return this.Get('Status');
    }
    set Status(value: 'Corrected' | 'Open' | 'Reviewed') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: ReviewedByUserID
    * * Display Name: Reviewed By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: Who cleared the exception. Required once Reviewed or Corrected; NULL while Open.
    */
    get ReviewedByUserID(): string | null {
        return this.Get('ReviewedByUserID');
    }
    set ReviewedByUserID(value: string | null) {
        this.Set('ReviewedByUserID', value);
    }

    /**
    * * Field Name: ReviewedAt
    * * Display Name: Reviewed At
    * * SQL Data Type: datetimeoffset
    * * Description: When the exception was cleared (UTC). Required once Reviewed or Corrected; NULL while Open.
    */
    get ReviewedAt(): Date | null {
        return this.Get('ReviewedAt');
    }
    set ReviewedAt(value: Date | null) {
        this.Set('ReviewedAt', value);
    }

    /**
    * * Field Name: ReviewNote
    * * Display Name: Review Note
    * * SQL Data Type: nvarchar(MAX)
    * * Description: The reviewer's note on what they checked or changed. Required by Accounting.ClearFinanceException; NULL while Open.
    */
    get ReviewNote(): string | null {
        return this.Get('ReviewNote');
    }
    set ReviewNote(value: string | null) {
        this.Set('ReviewNote', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: SourceRecordUUID
    * * Display Name: Source Record UUID
    * * SQL Data Type: uniqueidentifier
    * * Description: The UUID inside SourceRecordID (a bare UUID or the 'ID|<uuid>' composite-key form), computed and stored so lookups by (SourceEntityID, SourceRecordUUID) can use an index. NULL when SourceRecordID holds no UUID. Read-only.
    */
    get SourceRecordUUID(): string | null {
        return this.Get('SourceRecordUUID');
    }

    /**
    * * Field Name: FinanceExceptionType
    * * Display Name: Finance Exception Type
    * * SQL Data Type: nvarchar(100)
    */
    get FinanceExceptionType(): string | null {
        return this.Get('FinanceExceptionType');
    }

    /**
    * * Field Name: SourceEntity
    * * Display Name: Source Entity
    * * SQL Data Type: nvarchar(255)
    */
    get SourceEntity(): string | null {
        return this.Get('SourceEntity');
    }

    /**
    * * Field Name: Company
    * * Display Name: Company
    * * SQL Data Type: nvarchar(50)
    */
    get Company(): string | null {
        return this.Get('Company');
    }

    /**
    * * Field Name: SourceCreatedByUser
    * * Display Name: Source Created By User
    * * SQL Data Type: nvarchar(100)
    */
    get SourceCreatedByUser(): string | null {
        return this.Get('SourceCreatedByUser');
    }

    /**
    * * Field Name: ReviewedByUser
    * * Display Name: Reviewed By User
    * * SQL Data Type: nvarchar(100)
    */
    get ReviewedByUser(): string | null {
        return this.Get('ReviewedByUser');
    }
}


/**
 * MJ_BizApps_Accounting: GL Account Link Dimensions - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: GLAccountLinkDimension
 * * Base View: vwGLAccountLinkDimensions
 * * @description Which analytical Dimensions apply to journal-entry lines resolved through a GLAccountLink, in display order. Carries the Dimension only — VALUES are supplied from the calling context at entry-build time (OQ-I).
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: GL Account Link Dimensions')
export class mjBizAppsAccountingGLAccountLinkDimensionEntity extends BaseEntity<mjBizAppsAccountingGLAccountLinkDimensionEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: GL Account Link Dimensions record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: GL Account Link Dimensions record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingGLAccountLinkDimensionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: GLAccountLinkID
    * * Display Name: GL Account Link
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: GL Account Links (vwGLAccountLinks.ID)
    * * Description: The link this dimension requirement belongs to.
    */
    get GLAccountLinkID(): string {
        return this.Get('GLAccountLinkID');
    }
    set GLAccountLinkID(value: string) {
        this.Set('GLAccountLinkID', value);
    }

    /**
    * * Field Name: DimensionID
    * * Display Name: Dimension
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Dimensions (vwDimensions.ID)
    * * Description: The Dimension that applies (validate-only vocabulary — never invented here).
    */
    get DimensionID(): string {
        return this.Get('DimensionID');
    }
    set DimensionID(value: string) {
        this.Set('DimensionID', value);
    }

    /**
    * * Field Name: Sequence
    * * Display Name: Sequence
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Ordering of the dimensions for this link (ascending).
    */
    get Sequence(): number {
        return this.Get('Sequence');
    }
    set Sequence(value: number) {
        this.Set('Sequence', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Dimension
    * * Display Name: Dimension Name
    * * SQL Data Type: nvarchar(100)
    */
    get Dimension(): string | null {
        return this.Get('Dimension');
    }
}


/**
 * MJ_BizApps_Accounting: GL Account Links - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: GLAccountLink
 * * Base View: vwGLAccountLinks
 * * @description Polymorphic, role-based, date-effective mapping from ANY record (Company defaults, Product Category, Product, future types) to a GL account. Replaces the ProductGLAccount / ProductCategoryGLAccount / AccountingCompanyProfileGLAccount trio (AM-5). Resolution filters Status=Active and StartedAt/EndedAt covering the as-of date; the caller (e.g. the Orders resolver) walks product -> category tree -> company default.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: GL Account Links')
export class mjBizAppsAccountingGLAccountLinkEntity extends BaseEntity<mjBizAppsAccountingGLAccountLinkEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: GL Account Links record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: GL Account Links record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingGLAccountLinkEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: GL Account Links entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Table-Level: If both a start date and an end date are provided, the end date must be chronologically after the start date to ensure logical consistency of the duration.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateEndedAtAfterStartedAt(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * If both a start date and an end date are provided, the end date must be chronologically after the start date to ensure logical consistency of the duration.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateEndedAtAfterStartedAt(result: ValidationResult) {
    	if (this.StartedAt != null && this.EndedAt != null) {
    		const startTime = new Date(this.StartedAt).getTime();
    		const endTime = new Date(this.EndedAt).getTime();
    		if (endTime <= startTime) {
    			result.Errors.push(new ValidationErrorInfo(
    				"EndedAt",
    				"The end date and time must be after the start date and time.",
    				this.EndedAt,
    				ValidationErrorType.Failure
    			));
    		}
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: GLAccountID
    * * Display Name: GL Account
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: GL Accounts (vwGLAccounts.ID)
    * * Description: The GL account this link maps its target record to.
    */
    get GLAccountID(): string {
        return this.Get('GLAccountID');
    }
    set GLAccountID(value: string) {
        this.Set('GLAccountID', value);
    }

    /**
    * * Field Name: GLAccountRoleID
    * * Display Name: GL Account Role
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: GL Account Roles (vwGLAccountRoles.ID)
    * * Description: The role the account plays for the target record (Sales, AR, ...). Assumed correction OQ-G: absent from the 07-03 field list but required to tell a record's Revenue link from its AR link.
    */
    get GLAccountRoleID(): string {
        return this.Get('GLAccountRoleID');
    }
    set GLAccountRoleID(value: string) {
        this.Set('GLAccountRoleID', value);
    }

    /**
    * * Field Name: EntityID
    * * Display Name: Target Entity Type
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Entities (vwEntities.ID)
    * * Description: Polymorphic reference part 1: the MJ Entity of the target record (references __mj.Entity). Same TaggedItem-style pattern as JournalEntry.LinkedEntityID/LinkedRecordID (plan D25).
    */
    get EntityID(): string {
        return this.Get('EntityID');
    }
    set EntityID(value: string) {
        this.Set('EntityID', value);
    }

    /**
    * * Field Name: RecordID
    * * Display Name: Target Record ID
    * * SQL Data Type: nvarchar(400)
    * * Description: Polymorphic reference part 2: the target record's primary key (NVARCHAR(400) supports stringified composite keys).
    */
    get RecordID(): string {
        return this.Get('RecordID');
    }
    set RecordID(value: string) {
        this.Set('RecordID', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(10)
    * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Disabled
    *   * Pending
    * * Description: Pending = entered but not yet in force; Active = used by resolution; Disabled = ignored.
    */
    get Status(): 'Active' | 'Disabled' | 'Pending' {
        return this.Get('Status');
    }
    set Status(value: 'Active' | 'Disabled' | 'Pending') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: StartedAt
    * * Display Name: Started At
    * * SQL Data Type: datetimeoffset
    * * Description: Start of the date-effective window (NULL = open start). Enables Amith's "new chart of accounts effective Aug 1" pre-entry: resolution flips automatically on the date; historical JEs are never touched.
    */
    get StartedAt(): Date | null {
        return this.Get('StartedAt');
    }
    set StartedAt(value: Date | null) {
        this.Set('StartedAt', value);
    }

    /**
    * * Field Name: EndedAt
    * * Display Name: Ended At
    * * SQL Data Type: datetimeoffset
    * * Description: End of the date-effective window (NULL = open end).
    */
    get EndedAt(): Date | null {
        return this.Get('EndedAt');
    }
    set EndedAt(value: Date | null) {
        this.Set('EndedAt', value);
    }

    /**
    * * Field Name: Comments
    * * Display Name: Comments
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Free-text note on why this mapping exists / changed.
    */
    get Comments(): string | null {
        return this.Get('Comments');
    }
    set Comments(value: string | null) {
        this.Set('Comments', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: RecordUUID
    * * Display Name: Record UUID
    * * SQL Data Type: uniqueidentifier
    * * Description: The UUID inside RecordID (a bare UUID or the 'ID|<uuid>' composite-key form), computed and stored so lookups by (EntityID, RecordUUID) can use an index. NULL when RecordID holds no UUID. Read-only.
    */
    get RecordUUID(): string | null {
        return this.Get('RecordUUID');
    }

    /**
    * * Field Name: GLAccount
    * * Display Name: GL Account Name
    * * SQL Data Type: nvarchar(200)
    */
    get GLAccount(): string | null {
        return this.Get('GLAccount');
    }

    /**
    * * Field Name: GLAccountRole
    * * Display Name: GL Account Role Name
    * * SQL Data Type: nvarchar(100)
    */
    get GLAccountRole(): string | null {
        return this.Get('GLAccountRole');
    }

    /**
    * * Field Name: Entity
    * * Display Name: Target Entity Name
    * * SQL Data Type: nvarchar(255)
    */
    get Entity(): string | null {
        return this.Get('Entity');
    }
}


/**
 * MJ_BizApps_Accounting: GL Account Roles - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: GLAccountRole
 * * Base View: vwGLAccountRoles
 * * @description The JOB a GL account plays for a linked record (Cash, Accounts Receivable, Inventory, Cost of Goods Sold, Sales, Sales Discounts, Sales Returns and Allowances, Deferred Revenue). Lookup table so roles are additive at runtime; seeded via metadata sync (metadata/gl-account-roles), never SQL. AM-2.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: GL Account Roles')
export class mjBizAppsAccountingGLAccountRoleEntity extends BaseEntity<mjBizAppsAccountingGLAccountRoleEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: GL Account Roles record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: GL Account Roles record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingGLAccountRoleEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(100)
    * * Description: Display name of the role; unique.
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: What entries this role is used for and any guidance for pickers.
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(10)
    * * Default Value: Active
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Inactive
    * * Description: Active roles are offered in pickers; Inactive roles are retained for history but not selectable.
    */
    get Status(): 'Active' | 'Inactive' {
        return this.Get('Status');
    }
    set Status(value: 'Active' | 'Inactive') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: Sequence
    * * Display Name: Sequence
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Intentional display order in pickers (ascending).
    */
    get Sequence(): number {
        return this.Get('Sequence');
    }
    set Sequence(value: number) {
        this.Set('Sequence', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Cardinality
    * * Display Name: Cardinality
    * * SQL Data Type: nvarchar(10)
    * * Default Value: One
    * * Value List Type: List
    * * Possible Values 
    *   * Many
    *   * One
    * * Description: How many Active GLAccountLinks this role may resolve to for one record and company. One (default, every pre-existing role including Cash): the BA-D32 tie guard applies and ResolveLinkedAccount returns a single account, latest StartedAt winning among overlapping links. Many: the tie guard does not apply and ResolveLinkedAccount REFUSES the role rather than returning an arbitrary account — callers use ResolveLinkedAccounts and get every Active link whose window covers AsOf. Separating the two is what lets a company hold N bank accounts for a cash position without disturbing where payments post.
    */
    get Cardinality(): 'Many' | 'One' {
        return this.Get('Cardinality');
    }
    set Cardinality(value: 'Many' | 'One') {
        this.Set('Cardinality', value);
    }
}


/**
 * MJ_BizApps_Accounting: GL Accounts - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: GLAccount
 * * Base View: vwGLAccounts
 * * @description Chart-of-accounts entry. Per-Company; mirrors the ERP's COA so JE lines have a stable internal reference. Hierarchical via ParentGLAccountID for rollup reporting.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: GL Accounts')
export class mjBizAppsAccountingGLAccountEntity extends BaseEntity<mjBizAppsAccountingGLAccountEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: GL Accounts record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: GL Accounts record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingGLAccountEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: GL Accounts entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Table-Level: A GL account cannot be set as its own parent account to prevent circular references in the account hierarchy.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateParentGLAccountIDNotEqualToID(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * A GL account cannot be set as its own parent account to prevent circular references in the account hierarchy.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateParentGLAccountIDNotEqualToID(result: ValidationResult) {
    	if (this.ParentGLAccountID != null && UUIDsEqual(this.ParentGLAccountID, this.ID)) {
    		result.Errors.push(new ValidationErrorInfo(
    			"ParentGLAccountID",
    			"A GL account cannot be its own parent account.",
    			this.ParentGLAccountID,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: CompanyID
    * * Display Name: Company
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
    * * Description: Company that owns this account. UNIQUE (CompanyID, Code) — each company has its own chart.
    */
    get CompanyID(): string {
        return this.Get('CompanyID');
    }
    set CompanyID(value: string) {
        this.Set('CompanyID', value);
    }

    /**
    * * Field Name: Code
    * * Display Name: Account Code
    * * SQL Data Type: nvarchar(40)
    * * Description: Account code matching the ERP COA, e.g. '11201' or '40100-SUB'.
    */
    get Code(): string {
        return this.Get('Code');
    }
    set Code(value: string) {
        this.Set('Code', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Account Name
    * * SQL Data Type: nvarchar(200)
    * * Description: Display name for the account.
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: AccountType
    * * Display Name: Account Type
    * * SQL Data Type: nvarchar(15)
    * * Value List Type: List
    * * Possible Values 
    *   * Asset
    *   * Equity
    *   * Expense
    *   * Liability
    *   * Revenue
    * * Description: High-level type: Asset | Liability | Equity | Revenue | Expense (AM-3 five-value enum; contra/statistical variants may return later as a sub-classification).
    */
    get AccountType(): 'Asset' | 'Equity' | 'Expense' | 'Liability' | 'Revenue' {
        return this.Get('AccountType');
    }
    set AccountType(value: 'Asset' | 'Equity' | 'Expense' | 'Liability' | 'Revenue') {
        this.Set('AccountType', value);
    }

    /**
    * * Field Name: ParentGLAccountID
    * * Display Name: Parent Account ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: GL Accounts (vwGLAccounts.ID)
    * * Description: Parent account for hierarchical rollup (NULL = top of chart).
    */
    get ParentGLAccountID(): string | null {
        return this.Get('ParentGLAccountID');
    }
    set ParentGLAccountID(value: string | null) {
        this.Set('ParentGLAccountID', value);
    }

    /**
    * * Field Name: CurrencyCode
    * * Display Name: Currency Code
    * * SQL Data Type: char(3)
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Currencies (vwCurrencies.Code)
    * * Description: Currency denomination of the account (NULL = uses the Company's functional currency).
    */
    get CurrencyCode(): string | null {
        return this.Get('CurrencyCode');
    }
    set CurrencyCode(value: string | null) {
        this.Set('CurrencyCode', value);
    }

    /**
    * * Field Name: ExternalSystem
    * * Display Name: External System
    * * SQL Data Type: nvarchar(50)
    * * Description: External system this account synchronizes to: BusinessCentral | QuickBooks | NetSuite | ... NULL if local-only.
    */
    get ExternalSystem(): string | null {
        return this.Get('ExternalSystem');
    }
    set ExternalSystem(value: string | null) {
        this.Set('ExternalSystem', value);
    }

    /**
    * * Field Name: ExternalAccountID
    * * Display Name: External Account ID
    * * SQL Data Type: nvarchar(100)
    * * Description: The external system's identifier for this account, used by sync.
    */
    get ExternalAccountID(): string | null {
        return this.Get('ExternalAccountID');
    }
    set ExternalAccountID(value: string | null) {
        this.Set('ExternalAccountID', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Is Active
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether the account is available for new JE lines. Inactive accounts retain historical data.
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: IsSystemSeeded
    * * Display Name: Is System Seeded
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: TRUE if the account was created by the starter-chart seed, AccountingCompanyProfileEntityServer.SeedDefaultChartOfAccounts(). Lets reports distinguish platform-shipped accounts from deployment customizations.
    */
    get IsSystemSeeded(): boolean {
        return this.Get('IsSystemSeeded');
    }
    set IsSystemSeeded(value: boolean) {
        this.Set('IsSystemSeeded', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Optional description for the account.
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: IsControlAccount
    * * Display Name: Is Control Account
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: A control account (AR, deferred revenue, unbilled, customer deposits, cash, or any account the company names): a manual journal entry with a line on it always needs the company's Approval CFO, whatever its amount. Default 0.
    */
    get IsControlAccount(): boolean {
        return this.Get('IsControlAccount');
    }
    set IsControlAccount(value: boolean) {
        this.Set('IsControlAccount', value);
    }

    /**
    * * Field Name: ExternalBankAccountNumber
    * * Display Name: External Bank Account Number
    * * SQL Data Type: nvarchar(20)
    * * Description: The No. of the Business Central bank account this GL account sits behind. When set, a journal entry batch sends this account's lines to Business Central as Bank Account lines with this No., so they post through the bank ledger and the bank's posting group. NULL posts them as G/L Account lines. Business Central only; asset accounts only.
    */
    get ExternalBankAccountNumber(): string | null {
        return this.Get('ExternalBankAccountNumber');
    }
    set ExternalBankAccountNumber(value: string | null) {
        this.Set('ExternalBankAccountNumber', value);
    }

    /**
    * * Field Name: Company
    * * Display Name: Company Name
    * * SQL Data Type: nvarchar(50)
    */
    get Company(): string | null {
        return this.Get('Company');
    }

    /**
    * * Field Name: ParentGLAccount
    * * Display Name: Parent Account
    * * SQL Data Type: nvarchar(200)
    */
    get ParentGLAccount(): string | null {
        return this.Get('ParentGLAccount');
    }

    /**
    * * Field Name: CurrencyCode_Virtual
    * * Display Name: Currency
    * * SQL Data Type: nvarchar(80)
    */
    get CurrencyCode_Virtual(): string | null {
        return this.Get('CurrencyCode_Virtual');
    }

    /**
    * * Field Name: RootParentGLAccountID
    * * Display Name: Root Parent Account ID
    * * SQL Data Type: uniqueidentifier
    */
    get RootParentGLAccountID(): string | null {
        return this.Get('RootParentGLAccountID');
    }

    /**
    * * Field Name: ParentGLAccountIDDepth
    * * Display Name: Parent GL Account ID Depth
    * * SQL Data Type: int
    */
    get ParentGLAccountIDDepth(): number | null {
        return this.Get('ParentGLAccountIDDepth');
    }

    /**
    * * Field Name: ParentGLAccountIDPath
    * * Display Name: Parent GL Account ID Path
    * * SQL Data Type: nvarchar(MAX)
    */
    get ParentGLAccountIDPath(): string | null {
        return this.Get('ParentGLAccountIDPath');
    }

    /**
    * * Field Name: ParentGLAccountIDIsLeaf
    * * Display Name: Parent GL Account ID Is Leaf
    * * SQL Data Type: bit
    */
    get ParentGLAccountIDIsLeaf(): boolean | null {
        return this.Get('ParentGLAccountIDIsLeaf');
    }

    /**
    * * Field Name: ParentGLAccountIDChildCount
    * * Display Name: Parent GL Account ID Child Count
    * * SQL Data Type: int
    */
    get ParentGLAccountIDChildCount(): number | null {
        return this.Get('ParentGLAccountIDChildCount');
    }
}


/**
 * MJ_BizApps_Accounting: Intercompany Account Match Dimensions - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: IntercompanyAccountMatchDimension
 * * Base View: vwIntercompanyAccountMatchDimensions
 * * @description The analytical Dimensions, and optionally their fixed VALUES, to stamp on each leg of an intercompany pair. Unlike GLAccountLinkDimension this can pin a value, because an intercompany leg is raised to balance another company's revenue and has no originating record to read a value from.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Intercompany Account Match Dimensions')
export class mjBizAppsAccountingIntercompanyAccountMatchDimensionEntity extends BaseEntity<mjBizAppsAccountingIntercompanyAccountMatchDimensionEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Intercompany Account Match Dimensions record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Intercompany Account Match Dimensions record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingIntercompanyAccountMatchDimensionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: IntercompanyAccountMatchID
    * * Display Name: Intercompany Account Match
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Intercompany Account Matches (vwIntercompanyAccountMatches.ID)
    * * Description: The account pair this dimension requirement belongs to.
    */
    get IntercompanyAccountMatchID(): string {
        return this.Get('IntercompanyAccountMatchID');
    }
    set IntercompanyAccountMatchID(value: string) {
        this.Set('IntercompanyAccountMatchID', value);
    }

    /**
    * * Field Name: Side
    * * Display Name: Side
    * * SQL Data Type: nvarchar(10)
    * * Value List Type: List
    * * Possible Values 
    *   * DueFrom
    *   * DueTo
    * * Description: Which leg the requirement applies to: DueTo (source company's liability) or DueFrom (target company's receivable). The two legs sit on different companies' books and routinely carry different values for the same Dimension.
    */
    get Side(): 'DueFrom' | 'DueTo' {
        return this.Get('Side');
    }
    set Side(value: 'DueFrom' | 'DueTo') {
        this.Set('Side', value);
    }

    /**
    * * Field Name: DimensionID
    * * Display Name: Dimension
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Dimensions (vwDimensions.ID)
    * * Description: The Dimension that applies (validate-only vocabulary — never invented here).
    */
    get DimensionID(): string {
        return this.Get('DimensionID');
    }
    set DimensionID(value: string) {
        this.Set('DimensionID', value);
    }

    /**
    * * Field Name: DimensionValueID
    * * Display Name: Dimension Value ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Dimension Values (vwDimensionValues.ID)
    * * Description: Optional fixed value to stamp. NULL keeps the GLAccountLink behaviour of taking the value from the calling context. Must belong to DimensionID (enforced by trigger).
    */
    get DimensionValueID(): string | null {
        return this.Get('DimensionValueID');
    }
    set DimensionValueID(value: string | null) {
        this.Set('DimensionValueID', value);
    }

    /**
    * * Field Name: Sequence
    * * Display Name: Sequence
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Ordering of the dimensions for this side (ascending).
    */
    get Sequence(): number {
        return this.Get('Sequence');
    }
    set Sequence(value: number) {
        this.Set('Sequence', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Dimension
    * * Display Name: Dimension Name
    * * SQL Data Type: nvarchar(100)
    */
    get Dimension(): string | null {
        return this.Get('Dimension');
    }

    /**
    * * Field Name: DimensionValue
    * * Display Name: Dimension Value
    * * SQL Data Type: nvarchar(200)
    */
    get DimensionValue(): string | null {
        return this.Get('DimensionValue');
    }
}


/**
 * MJ_BizApps_Accounting: Intercompany Account Matches - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: IntercompanyAccountMatch
 * * Base View: vwIntercompanyAccountMatches
 * * @description The Due To / Due From GL account pair for an ORDERED company pair. Read a row as: Source collected cash on Target's behalf, so Source owes Target. Money flowing the other way is a separate row with the companies swapped, because the two directions routinely use different accounts. Date-effective: resolution picks the Active row whose window covers the as-of date, latest StartedAt winning.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Intercompany Account Matches')
export class mjBizAppsAccountingIntercompanyAccountMatchEntity extends BaseEntity<mjBizAppsAccountingIntercompanyAccountMatchEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Intercompany Account Matches record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Intercompany Account Matches record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingIntercompanyAccountMatchEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: Intercompany Account Matches entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Table-Level: The Due To GL Account and Due From GL Account must be different to ensure intercompany transactions are not posted to the same account on both sides.
    * * Table-Level: If both a start date and an end date are provided, the end date must be chronologically after the start date.
    * * Table-Level: The source company and target company must be different. A transaction cannot be processed between the same company.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateDueToAndDueFromGLAccountsAreDifferent(result);
        this.ValidateEndedAtAfterStartedAt(result);
        this.ValidateSourceCompanyNotEqualToTargetCompany(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * The Due To GL Account and Due From GL Account must be different to ensure intercompany transactions are not posted to the same account on both sides.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateDueToAndDueFromGLAccountsAreDifferent(result: ValidationResult) {
    	if (UUIDsEqual(this.DueToGLAccountID, this.DueFromGLAccountID)) {
    		result.Errors.push(new ValidationErrorInfo(
    			"DueToGLAccountID",
    			"The Due To GL Account cannot be the same as the Due From GL Account.",
    			this.DueToGLAccountID,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * If both a start date and an end date are provided, the end date must be chronologically after the start date.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateEndedAtAfterStartedAt(result: ValidationResult) {
    	if (this.StartedAt != null && this.EndedAt != null) {
    		const startTime = new Date(this.StartedAt).getTime();
    		const endTime = new Date(this.EndedAt).getTime();
    		if (endTime <= startTime) {
    			result.Errors.push(new ValidationErrorInfo(
    				"EndedAt",
    				"The end date must be after the start date.",
    				this.EndedAt,
    				ValidationErrorType.Failure
    			));
    		}
    	}
    }

    /**
    * The source company and target company must be different. A transaction cannot be processed between the same company.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateSourceCompanyNotEqualToTargetCompany(result: ValidationResult) {
    	if (this.SourceCompanyID && this.TargetCompanyID && UUIDsEqual(this.SourceCompanyID, this.TargetCompanyID)) {
    		result.Errors.push(new ValidationErrorInfo(
    			"TargetCompanyID",
    			"The target company must be different from the source company.",
    			this.TargetCompanyID,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: SourceCompanyID
    * * Display Name: Source Company
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
    * * Description: The company that COLLECTED the cash and therefore owes — the Due To liability sits on its books.
    */
    get SourceCompanyID(): string {
        return this.Get('SourceCompanyID');
    }
    set SourceCompanyID(value: string) {
        this.Set('SourceCompanyID', value);
    }

    /**
    * * Field Name: TargetCompanyID
    * * Display Name: Target Company
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
    * * Description: The company that is OWED because it owns the line the cash settled — the Due From receivable sits on its books.
    */
    get TargetCompanyID(): string {
        return this.Get('TargetCompanyID');
    }
    set TargetCompanyID(value: string) {
        this.Set('TargetCompanyID', value);
    }

    /**
    * * Field Name: DueToGLAccountID
    * * Display Name: Due To GL Account
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: GL Accounts (vwGLAccounts.ID)
    * * Description: The intercompany PAYABLE on the source company's books. Must be a Liability account belonging to SourceCompanyID (enforced by trigger, not merely by convention: a backwards pair still balances).
    */
    get DueToGLAccountID(): string {
        return this.Get('DueToGLAccountID');
    }
    set DueToGLAccountID(value: string) {
        this.Set('DueToGLAccountID', value);
    }

    /**
    * * Field Name: DueFromGLAccountID
    * * Display Name: Due From GL Account
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: GL Accounts (vwGLAccounts.ID)
    * * Description: The intercompany RECEIVABLE on the target company's books. Must be an Asset account belonging to TargetCompanyID.
    */
    get DueFromGLAccountID(): string {
        return this.Get('DueFromGLAccountID');
    }
    set DueFromGLAccountID(value: string) {
        this.Set('DueFromGLAccountID', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(10)
    * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Active
    *   * Disabled
    *   * Pending
    * * Description: Pending | Active | Disabled. Only Active rows resolve; a pair is never deleted once it has been used.
    */
    get Status(): 'Active' | 'Disabled' | 'Pending' {
        return this.Get('Status');
    }
    set Status(value: 'Active' | 'Disabled' | 'Pending') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: StartedAt
    * * Display Name: Started At
    * * SQL Data Type: datetimeoffset
    * * Description: Start of the effective window (inclusive). NULL means open-ended in the past.
    */
    get StartedAt(): Date | null {
        return this.Get('StartedAt');
    }
    set StartedAt(value: Date | null) {
        this.Set('StartedAt', value);
    }

    /**
    * * Field Name: EndedAt
    * * Display Name: Ended At
    * * SQL Data Type: datetimeoffset
    * * Description: End of the effective window (inclusive). NULL means open-ended. Supersede a mapping by closing this and adding a new row, never by editing history.
    */
    get EndedAt(): Date | null {
        return this.Get('EndedAt');
    }
    set EndedAt(value: Date | null) {
        this.Set('EndedAt', value);
    }

    /**
    * * Field Name: Comments
    * * Display Name: Comments
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Free-text note on why this mapping exists — typically the intercompany agreement it implements.
    */
    get Comments(): string | null {
        return this.Get('Comments');
    }
    set Comments(value: string | null) {
        this.Set('Comments', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: SourceCompany
    * * Display Name: Source Company Name
    * * SQL Data Type: nvarchar(50)
    */
    get SourceCompany(): string | null {
        return this.Get('SourceCompany');
    }

    /**
    * * Field Name: TargetCompany
    * * Display Name: Target Company Name
    * * SQL Data Type: nvarchar(50)
    */
    get TargetCompany(): string | null {
        return this.Get('TargetCompany');
    }

    /**
    * * Field Name: DueToGLAccount
    * * Display Name: Due To Account Name
    * * SQL Data Type: nvarchar(200)
    */
    get DueToGLAccount(): string | null {
        return this.Get('DueToGLAccount');
    }

    /**
    * * Field Name: DueFromGLAccount
    * * Display Name: Due From Account Name
    * * SQL Data Type: nvarchar(200)
    */
    get DueFromGLAccount(): string | null {
        return this.Get('DueFromGLAccount');
    }
}


/**
 * MJ_BizApps_Accounting: Journal Entries - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: JournalEntry
 * * Base View: vwJournalEntries
 * * @description Top-level ledger row. Balanced (Sum Debits = Sum Credits) at the lock event. Immutable after Status transitions to Batched/GLPosted. Lifecycle: Pending → Batched → GLPosted (BA-D6). Reversals happen via NEW Pending JEs with ReversesJournalEntryID set, never by modifying historical rows.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Journal Entries')
export class mjBizAppsAccountingJournalEntryEntity extends BaseEntity<mjBizAppsAccountingJournalEntryEntityType> {

  /**
  * Related records: MJ_BizApps_Accounting: Journal Entry Lines
  *
  * Loads, validates and persists as one unit with this MJ_BizApps_Accounting: Journal Entries record — see
  * guides/TRANSACTIONS_AND_BATCHING_GUIDE.md. Declared by the RelatedRecordCollection metadata on
  * the 'MJ_BizApps_Accounting: Journal Entries → MJ_BizApps_Accounting: Journal Entry Lines' relationship; edit that row, not this file.
  *
  */
  public readonly Lines = this.DeclareRelatedRecords<mjBizAppsAccountingJournalEntryLineEntity>({
      Name: 'Lines',
        RelatedEntity: 'MJ_BizApps_Accounting: Journal Entry Lines',
        RelatedEntityJoinField: 'JournalEntryID',
        OrderBy: 'LineNumber ASC',
        Load: 'explicit',
        OnRemove: 'delete',
        Source: 'database',
        Sequence: { Field: 'LineNumber', From: 1 },
  });

    /**
    * Loads the MJ_BizApps_Accounting: Journal Entries record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Journal Entries record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingJournalEntryEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: Journal Entries entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Table-Level: Approval timestamp, approver user, and approval level must all be provided together when a journal entry is approved, or both the approval timestamp and approver user must be empty when it is not approved.
    * * Table-Level: Approval level and the user who requested approval must either both be provided or both be left blank
    * * Table-Level: A journal entry assigned to a batch cannot have an approval level unless it has been approved
    * * Table-Level: If a record's status is set to 'GLPosted', a GL Posted Date must be provided to record when the transaction was posted.
    * * Table-Level: A journal entry must either be in 'Pending' status or be associated with a journal entry batch. Journal entries with any other status are required to have a batch assigned.
    * * Table-Level: Both the Linked Entity and Linked Record must be provided together, or both must be left empty, to ensure a complete link reference.
    * * Table-Level: A journal entry cannot be reversed by itself. The reversing journal entry must be a different record to prevent self-referential errors.
    * * Table-Level: A journal entry cannot reverse itself. The reversed journal entry reference must be different from the journal entry's own ID.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateApprovalFieldsConsistency(result);
        this.ValidateApprovalLevelAndRequestedByUser(result);
        this.ValidateApprovalLevelWithJournalEntryBatchID(result);
        this.ValidateGLPostedAtWhenStatusIsGLPosted(result);
        this.ValidateJournalEntryBatchIDRequiredWhenNotPending(result);
        this.ValidateLinkedEntityAndRecordBothOrNeither(result);
        this.ValidateReversedByJournalEntryIDNotEqualToID(result);
        this.ValidateReversesJournalEntryIDNotEqualToID(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * Approval timestamp, approver user, and approval level must all be provided together when a journal entry is approved, or both the approval timestamp and approver user must be empty when it is not approved.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateApprovalFieldsConsistency(result: ValidationResult) {
    	const isUnapproved = this.ApprovedAt == null && this.ApprovedByUserID == null;
    	const isFullyApproved = this.ApprovedAt != null && this.ApprovedByUserID != null && this.ApprovalLevel != null;
    	if (!isUnapproved && !isFullyApproved) {
    		result.Errors.push(new ValidationErrorInfo(
    			"ApprovedAt",
    			"When a journal entry is approved, Approval Timestamp, Approved By User, and Approval Level must all be provided. When unapproved, Approval Timestamp and Approved By User must both be empty.",
    			this.ApprovedAt,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * Approval level and the user who requested approval must either both be provided or both be left blank
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateApprovalLevelAndRequestedByUser(result: ValidationResult) {
    	const hasApprovalLevel = this.ApprovalLevel != null;
    	const hasRequestedByUser = this.ApprovalRequestedByUserID != null;
    	if (hasApprovalLevel !== hasRequestedByUser) {
    		result.Errors.push(new ValidationErrorInfo(
    			"ApprovalLevel",
    			"Approval level and approval requested by user must either both be set or both be empty.",
    			this.ApprovalLevel,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * A journal entry assigned to a batch cannot have an approval level unless it has been approved
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateApprovalLevelWithJournalEntryBatchID(result: ValidationResult) {
    	if (this.ApprovalLevel != null && this.JournalEntryBatchID != null && this.ApprovedAt == null) {
    		result.Errors.push(new ValidationErrorInfo(
    			"ApprovedAt",
    			"A journal entry in a batch with an approval level must have an approval date.",
    			this.ApprovedAt,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * If a record's status is set to 'GLPosted', a GL Posted Date must be provided to record when the transaction was posted.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateGLPostedAtWhenStatusIsGLPosted(result: ValidationResult) {
    	if (this.Status === "GLPosted" && this.GLPostedAt == null) {
    		result.Errors.push(new ValidationErrorInfo(
    			"GLPostedAt",
    			"A GL Posted Date must be specified when the status is GLPosted.",
    			this.GLPostedAt,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * A journal entry must either be in 'Pending' status or be associated with a journal entry batch. Journal entries with any other status are required to have a batch assigned.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateJournalEntryBatchIDRequiredWhenNotPending(result: ValidationResult) {
    	if (this.Status !== "Pending" && this.JournalEntryBatchID == null) {
    		result.Errors.push(new ValidationErrorInfo(
    			"JournalEntryBatchID",
    			"A Journal Entry Batch ID is required for journal entries that are not in 'Pending' status.",
    			this.JournalEntryBatchID,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * Both the Linked Entity and Linked Record must be provided together, or both must be left empty, to ensure a complete link reference.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateLinkedEntityAndRecordBothOrNeither(result: ValidationResult) {
    	const hasEntity = this.LinkedEntityID != null;
    	const hasRecord = this.LinkedRecordID != null && this.LinkedRecordID !== "";
    
    	if (hasEntity !== hasRecord) {
    		result.Errors.push(new ValidationErrorInfo(
    			"LinkedEntityID",
    			"Both Linked Entity and Linked Record must be provided together, or both must be left empty.",
    			this.LinkedEntityID,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * A journal entry cannot be reversed by itself. The reversing journal entry must be a different record to prevent self-referential errors.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateReversedByJournalEntryIDNotEqualToID(result: ValidationResult) {
    	if (this.ReversedByJournalEntryID != null && UUIDsEqual(this.ReversedByJournalEntryID, this.ID)) {
    		result.Errors.push(new ValidationErrorInfo(
    			"ReversedByJournalEntryID",
    			"A journal entry cannot be reversed by itself. Please select a different journal entry.",
    			this.ReversedByJournalEntryID,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * A journal entry cannot reverse itself. The reversed journal entry reference must be different from the journal entry's own ID.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateReversesJournalEntryIDNotEqualToID(result: ValidationResult) {
    	if (this.ReversesJournalEntryID != null && UUIDsEqual(this.ReversesJournalEntryID, this.ID)) {
    		result.Errors.push(new ValidationErrorInfo(
    			"ReversesJournalEntryID",
    			"A journal entry cannot reverse itself. The Reverses Journal Entry ID must be different from the Journal Entry ID.",
    			this.ReversesJournalEntryID,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier (UUID per BA-D3).
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: EntryNumber
    * * Display Name: Entry Number
    * * SQL Data Type: nvarchar(40)
    * * Description: Gap-free entry number 'JE-{CompanyCode}-{FY}-{seq:000000}' assigned by spAssignNextJournalEntryNumber (BA-D15).
    */
    get EntryNumber(): string {
        return this.Get('EntryNumber');
    }
    set EntryNumber(value: string) {
        this.Set('EntryNumber', value);
    }

    /**
    * * Field Name: CompanyID
    * * Display Name: Company
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
    * * Description: The single company this journal entry belongs to (plan D3). Every line's GLAccount must belong to this company (trigger-enforced).
    */
    get CompanyID(): string {
        return this.Get('CompanyID');
    }
    set CompanyID(value: string) {
        this.Set('CompanyID', value);
    }

    /**
    * * Field Name: EffectiveDate
    * * Display Name: Effective Date
    * * SQL Data Type: date
    * * Description: Accounting date for the entry (the ERP assigns its own period at posting).
    */
    get EffectiveDate(): Date {
        return this.Get('EffectiveDate');
    }
    set EffectiveDate(value: Date) {
        this.Set('EffectiveDate', value);
    }

    /**
    * * Field Name: EntryTypeID
    * * Display Name: Entry Type
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Journal Entry Types (vwJournalEntryTypes.ID)
    * * Description: The JournalEntryType classifying this entry (issue #24, BA-D29). Accounting seeds its own ledger-mechanics types; consuming apps seed their domain types as rows.
    */
    get EntryTypeID(): string {
        return this.Get('EntryTypeID');
    }
    set EntryTypeID(value: string) {
        this.Set('EntryTypeID', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Batched
    *   * GLPosted
    *   * Pending
    * * Description: Lifecycle state: Pending | Batched | GLPosted (BA-D6). Locked after Batched; only GLPosted transition and GL-roundtrip fields may change.
    */
    get Status(): 'Batched' | 'GLPosted' | 'Pending' {
        return this.Get('Status');
    }
    set Status(value: 'Batched' | 'GLPosted' | 'Pending') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Free-form human description of the entry.
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: LinkedEntityID
    * * Display Name: Linked Entity
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Entities (vwEntities.ID)
    * * Description: Polymorphic origin part 1 (plan D25): the MJ Entity of the single causal source record for this JE (OrderLine for booking/rev-rec entries, Payment for receipts/refunds, ...). FK to __mj.Entity. NULL (with LinkedRecordID) = manual JE.
    */
    get LinkedEntityID(): string | null {
        return this.Get('LinkedEntityID');
    }
    set LinkedEntityID(value: string | null) {
        this.Set('LinkedEntityID', value);
    }

    /**
    * * Field Name: LinkedRecordID
    * * Display Name: Linked Record ID
    * * SQL Data Type: nvarchar(400)
    * * Description: Polymorphic origin part 2: the source record's primary key (NVARCHAR(400) supports stringified composite keys). Soft by nature — the record lives in a downstream app's schema. Set and NULL together with LinkedEntityID (CK_JournalEntry_LinkedPair).
    */
    get LinkedRecordID(): string | null {
        return this.Get('LinkedRecordID');
    }
    set LinkedRecordID(value: string | null) {
        this.Set('LinkedRecordID', value);
    }

    /**
    * * Field Name: ReversesJournalEntryID
    * * Display Name: Reverses Journal Entry
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Journal Entries (vwJournalEntries.ID)
    * * Description: When set, this JE is a reversal of the referenced original JE. Its JournalEntryType Code MUST be 'Reversal' (trg_JE_ReversalConsistency).
    */
    get ReversesJournalEntryID(): string | null {
        return this.Get('ReversesJournalEntryID');
    }
    set ReversesJournalEntryID(value: string | null) {
        this.Set('ReversesJournalEntryID', value);
    }

    /**
    * * Field Name: ReversedByJournalEntryID
    * * Display Name: Reversed By Journal Entry
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Journal Entries (vwJournalEntries.ID)
    * * Description: Back-pointer set on the original JE when a reversal is emitted against it.
    */
    get ReversedByJournalEntryID(): string | null {
        return this.Get('ReversedByJournalEntryID');
    }
    set ReversedByJournalEntryID(value: string | null) {
        this.Set('ReversedByJournalEntryID', value);
    }

    /**
    * * Field Name: JournalEntryBatchID
    * * Display Name: Journal Entry Batch
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Journal Entry Batches (vwJournalEntryBatches.ID)
    * * Description: Batch that locked this JE (set when Status transitions to Batched).
    */
    get JournalEntryBatchID(): string | null {
        return this.Get('JournalEntryBatchID');
    }
    set JournalEntryBatchID(value: string | null) {
        this.Set('JournalEntryBatchID', value);
    }

    /**
    * * Field Name: GLPostedAt
    * * Display Name: GL Posted At
    * * SQL Data Type: datetimeoffset
    * * Description: When the ERP acknowledged the consolidated batch (Status transitions to GLPosted).
    */
    get GLPostedAt(): Date | null {
        return this.Get('GLPostedAt');
    }
    set GLPostedAt(value: Date | null) {
        this.Set('GLPostedAt', value);
    }

    /**
    * * Field Name: GLReferenceID
    * * Display Name: GL Reference ID
    * * SQL Data Type: nvarchar(100)
    * * Description: ERP's reference back to us for this JE (within the consolidated batch posting).
    */
    get GLReferenceID(): string | null {
        return this.Get('GLReferenceID');
    }
    set GLReferenceID(value: string | null) {
        this.Set('GLReferenceID', value);
    }

    /**
    * * Field Name: FileID
    * * Display Name: File
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Files (vwFiles.ID)
    * * Description: Optional attached source document (vendor bill PDF, signed contract, supporting workpaper). FK to __mj.File.
    */
    get FileID(): string | null {
        return this.Get('FileID');
    }
    set FileID(value: string | null) {
        this.Set('FileID', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: PredictedAnomalyProbability
    * * Display Name: Anomaly Probability
    * * SQL Data Type: decimal(5, 4)
    * * Description: 0.0000 to 1.0000 probability that the journal entry is anomalous or represents irregular posting activity.
    */
    get PredictedAnomalyProbability(): number | null {
        return this.Get('PredictedAnomalyProbability');
    }
    set PredictedAnomalyProbability(value: number | null) {
        this.Set('PredictedAnomalyProbability', value);
    }

    /**
    * * Field Name: PredictedAnomalyRiskBand
    * * Display Name: Anomaly Risk Band
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Critical
    *   * High
    *   * Low
    *   * Medium
    * * Description: Categorical risk tier derived from anomaly probability: Low, Medium, High, Critical.
    */
    get PredictedAnomalyRiskBand(): 'Critical' | 'High' | 'Low' | 'Medium' | null {
        return this.Get('PredictedAnomalyRiskBand');
    }
    set PredictedAnomalyRiskBand(value: 'Critical' | 'High' | 'Low' | 'Medium' | null) {
        this.Set('PredictedAnomalyRiskBand', value);
    }

    /**
    * * Field Name: PredictedAnomalyScoredAt
    * * Display Name: Anomaly Scored At
    * * SQL Data Type: datetimeoffset
    * * Description: Timestamp when the journal entry was last scored by the predictive anomaly model.
    */
    get PredictedAnomalyScoredAt(): Date | null {
        return this.Get('PredictedAnomalyScoredAt');
    }
    set PredictedAnomalyScoredAt(value: Date | null) {
        this.Set('PredictedAnomalyScoredAt', value);
    }

    /**
    * * Field Name: ApprovalLevel
    * * Display Name: Approval Level
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * CFO
    *   * Standard
    * * Description: Set when the entry needs approval: Standard (a holder of the company's manual-entry approver role) or CFO (above the threshold, a line on a control account, or no other approver available). Set when a manual entry is created, or its amounts, accounts, date or company change, while its company has a ManualJournalEntryApprovalThreshold. An entry with a level is not a batch candidate until ApprovedAt is set. NULL: no approval needed.
    */
    get ApprovalLevel(): 'CFO' | 'Standard' | null {
        return this.Get('ApprovalLevel');
    }
    set ApprovalLevel(value: 'CFO' | 'Standard' | null) {
        this.Set('ApprovalLevel', value);
    }

    /**
    * * Field Name: ApprovalRequestedByUserID
    * * Display Name: Approval Requested By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The user whose save raised the current approval request: the creator, or whoever last changed the entry's amounts, accounts, date or company. That user may not approve it. Set exactly when ApprovalLevel is.
    */
    get ApprovalRequestedByUserID(): string | null {
        return this.Get('ApprovalRequestedByUserID');
    }
    set ApprovalRequestedByUserID(value: string | null) {
        this.Set('ApprovalRequestedByUserID', value);
    }

    /**
    * * Field Name: ApprovalTaskID
    * * Display Name: Approval Task ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Tasks: Tasks (vwTasks.ID)
    * * Description: The approval Task raised for this manual entry, stamped in the same transaction. The approval is read from this column, never from a Task Link.
    */
    get ApprovalTaskID(): string | null {
        return this.Get('ApprovalTaskID');
    }
    set ApprovalTaskID(value: string | null) {
        this.Set('ApprovalTaskID', value);
    }

    /**
    * * Field Name: ApprovedAt
    * * Display Name: Approved At
    * * SQL Data Type: datetimeoffset
    * * Description: When the manual entry was approved. Set together with ApprovedByUserID, only on an entry with an ApprovalLevel; cleared when the entry's amounts, accounts, date or company change afterwards.
    */
    get ApprovedAt(): Date | null {
        return this.Get('ApprovedAt');
    }
    set ApprovedAt(value: Date | null) {
        this.Set('ApprovedAt', value);
    }

    /**
    * * Field Name: ApprovedByUserID
    * * Display Name: Approved By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The user who approved the manual entry: never ApprovalRequestedByUserID. Set together with ApprovedAt.
    */
    get ApprovedByUserID(): string | null {
        return this.Get('ApprovedByUserID');
    }
    set ApprovedByUserID(value: string | null) {
        this.Set('ApprovedByUserID', value);
    }

    /**
    * * Field Name: LinkedRecordUUID
    * * Display Name: Linked Record UUID
    * * SQL Data Type: uniqueidentifier
    * * Description: The UUID inside LinkedRecordID (a bare UUID or the 'ID|<uuid>' composite-key form), computed and stored so lookups by (LinkedEntityID, LinkedRecordUUID) can use an index. NULL when LinkedRecordID holds no UUID. Read-only.
    */
    get LinkedRecordUUID(): string | null {
        return this.Get('LinkedRecordUUID');
    }

    /**
    * * Field Name: Company
    * * Display Name: Company Name
    * * SQL Data Type: nvarchar(50)
    */
    get Company(): string | null {
        return this.Get('Company');
    }

    /**
    * * Field Name: EntryType
    * * Display Name: Entry Type Name
    * * SQL Data Type: nvarchar(100)
    */
    get EntryType(): string | null {
        return this.Get('EntryType');
    }

    /**
    * * Field Name: LinkedEntity
    * * Display Name: Linked Entity Name
    * * SQL Data Type: nvarchar(255)
    */
    get LinkedEntity(): string | null {
        return this.Get('LinkedEntity');
    }

    /**
    * * Field Name: ReversesJournalEntry
    * * Display Name: Reverses Journal Entry Name
    * * SQL Data Type: nvarchar(40)
    */
    get ReversesJournalEntry(): string | null {
        return this.Get('ReversesJournalEntry');
    }

    /**
    * * Field Name: ReversedByJournalEntry
    * * Display Name: Reversed By Journal Entry Name
    * * SQL Data Type: nvarchar(40)
    */
    get ReversedByJournalEntry(): string | null {
        return this.Get('ReversedByJournalEntry');
    }

    /**
    * * Field Name: JournalEntryBatch
    * * Display Name: Journal Entry Batch Name
    * * SQL Data Type: nvarchar(40)
    */
    get JournalEntryBatch(): string | null {
        return this.Get('JournalEntryBatch');
    }

    /**
    * * Field Name: File
    * * Display Name: File Name
    * * SQL Data Type: nvarchar(500)
    */
    get File(): string | null {
        return this.Get('File');
    }

    /**
    * * Field Name: ApprovalRequestedByUser
    * * Display Name: Approval Requested By User
    * * SQL Data Type: nvarchar(100)
    */
    get ApprovalRequestedByUser(): string | null {
        return this.Get('ApprovalRequestedByUser');
    }

    /**
    * * Field Name: ApprovalTask
    * * Display Name: Approval Task
    * * SQL Data Type: nvarchar(255)
    */
    get ApprovalTask(): string | null {
        return this.Get('ApprovalTask');
    }

    /**
    * * Field Name: ApprovedByUser
    * * Display Name: Approved By User
    * * SQL Data Type: nvarchar(100)
    */
    get ApprovedByUser(): string | null {
        return this.Get('ApprovedByUser');
    }

    /**
    * * Field Name: AnomalyOutcome
    * * Display Name: Anomaly Outcome
    * * SQL Data Type: varchar(9)
    * * Description: Label derived from Status for anomaly models: Voided for Voided entries, Reversed when another entry points at this one as ReversedFromJournalEntryID, Normal for Posted entries with no reversal, NULL while Draft/Submitted/PendingApproval/Approved/Rejected.
    */
    get AnomalyOutcome(): string {
        return this.Get('AnomalyOutcome');
    }

    /**
    * * Field Name: TotalDebitAmount
    * * Display Name: Total Debit Amount
    * * SQL Data Type: decimal(38, 2)
    * * Description: Sum of FunctionalDebitAmount across all JournalEntryLine rows on this entry, in the company functional currency. Zero when the entry has no lines.
    */
    get TotalDebitAmount(): number {
        return this.Get('TotalDebitAmount');
    }

    /**
    * * Field Name: LineCount
    * * Display Name: Line Count
    * * SQL Data Type: int
    * * Description: Total number of JournalEntryLine rows attached to this entry.
    */
    get LineCount(): number {
        return this.Get('LineCount');
    }

    /**
    * * Field Name: EffectiveMonth
    * * Display Name: Effective Month
    * * SQL Data Type: int
    * * Description: Calendar month of EffectiveDate (1 = January through 12 = December), exposed for seasonal anomaly features.
    */
    get EffectiveMonth(): number | null {
        return this.Get('EffectiveMonth');
    }

    /**
    * * Field Name: EffectiveDayOfWeek
    * * Display Name: Effective Day Of Week
    * * SQL Data Type: int
    * * Description: ISO day-of-week of EffectiveDate (1 = Monday through 7 = Sunday), independent of session DATEFIRST.
    */
    get EffectiveDayOfWeek(): number | null {
        return this.Get('EffectiveDayOfWeek');
    }

    /**
    * * Field Name: IsWeekend
    * * Display Name: Is Weekend
    * * SQL Data Type: int
    * * Description: True when EffectiveDate falls on Saturday or Sunday (ISO day-of-week 6 or 7).
    */
    get IsWeekend(): number {
        return this.Get('IsWeekend');
    }

    /**
    * * Field Name: HasLinkedRecord
    * * Display Name: Has Linked Record
    * * SQL Data Type: int
    * * Description: True when LinkedEntityID and LinkedRecordID are both populated, indicating the entry originated from a source business document rather than a standalone manual journal.
    */
    get HasLinkedRecord(): number {
        return this.Get('HasLinkedRecord');
    }

    /**
    * * Field Name: HasFile
    * * Display Name: Has File
    * * SQL Data Type: int
    * * Description: True when FileID is populated (supporting attachment present on the entry header).
    */
    get HasFile(): number {
        return this.Get('HasFile');
    }
}


/**
 * MJ_BizApps_Accounting: Journal Entry Batch Sequences - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: JournalEntryBatchSequence
 * * Base View: vwJournalEntryBatchSequences
 * * @description GLOBAL singleton counter backing gap-free JournalEntryBatch numbering (plan D19: batch numbering stays global). One row, ID = 1. Consumed only by spAssignNextJournalEntryBatchNumber.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Journal Entry Batch Sequences')
export class mjBizAppsAccountingJournalEntryBatchSequenceEntity extends BaseEntity<mjBizAppsAccountingJournalEntryBatchSequenceEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Journal Entry Batch Sequences record from the database
    * @param ID: number - primary key value to load the MJ_BizApps_Accounting: Journal Entry Batch Sequences record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingJournalEntryBatchSequenceEntity
    * @method
    * @override
    */
    public async Load(ID: number, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: Journal Entry Batch Sequences entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * ID: The ID of this record must be exactly 1. This ensures that only a single configuration or sequence record exists in the system.
    * * NextSequenceNumber: The next sequence number must be a positive integer greater than zero to ensure valid sequencing.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateIdEqualsOne(result);
        this.ValidateNextSequenceNumberGreaterThanZero(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * The ID of this record must be exactly 1. This ensures that only a single configuration or sequence record exists in the system.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateIdEqualsOne(result: ValidationResult) {
    	if (this.ID !== 1) {
    		result.Errors.push(new ValidationErrorInfo(
    			"ID",
    			"The ID must be exactly 1 to maintain a single-row configuration.",
    			this.ID,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * The next sequence number must be a positive integer greater than zero to ensure valid sequencing.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateNextSequenceNumberGreaterThanZero(result: ValidationResult) {
    	if (this.NextSequenceNumber !== null && this.NextSequenceNumber !== undefined && this.NextSequenceNumber <= 0) {
    		result.Errors.push(new ValidationErrorInfo(
    			"NextSequenceNumber",
    			"The next sequence number must be greater than 0.",
    			this.NextSequenceNumber,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: int
    * * Default Value: 1
    */
    get ID(): number {
        return this.Get('ID');
    }
    set ID(value: number) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: NextSequenceNumber
    * * Display Name: Next Sequence Number
    * * SQL Data Type: int
    * * Default Value: 1
    */
    get NextSequenceNumber(): number {
        return this.Get('NextSequenceNumber');
    }
    set NextSequenceNumber(value: number) {
        this.Set('NextSequenceNumber', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }
}


/**
 * MJ_BizApps_Accounting: Journal Entry Batches - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: JournalEntryBatch
 * * Base View: vwJournalEntryBatches
 * * @description Aggregation event that ships Pending JEs to the external ERP for the period. Per BA-D16, batching IS the locking event — JEs cannot be modified after they are referenced by a Batched row.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Journal Entry Batches')
export class mjBizAppsAccountingJournalEntryBatchEntity extends BaseEntity<mjBizAppsAccountingJournalEntryBatchEntityType> {

  /**
  * Related records: MJ_BizApps_Accounting: Journal Entries
  *
  * Loads, validates and persists as one unit with this MJ_BizApps_Accounting: Journal Entry Batches record — see
  * guides/TRANSACTIONS_AND_BATCHING_GUIDE.md. Declared by the RelatedRecordCollection metadata on
  * the 'MJ_BizApps_Accounting: Journal Entry Batches → MJ_BizApps_Accounting: Journal Entries' relationship; edit that row, not this file.
  * **Read-only.** Add/Create/Remove/Clear throw, the collection contributes nothing to a save,
  * and it never reports Dirty.
  */
  public readonly Members = this.DeclareRelatedRecords<mjBizAppsAccountingJournalEntryEntity>({
      Name: 'Members',
        RelatedEntity: 'MJ_BizApps_Accounting: Journal Entries',
        RelatedEntityJoinField: 'JournalEntryBatchID',
        OrderBy: 'EntryNumber ASC',
        Load: 'explicit',
        OnRemove: 'refuse',
        Source: 'database',
        ReadOnly: true,
  });

    /**
    * Loads the MJ_BizApps_Accounting: Journal Entry Batches record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Journal Entry Batches record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingJournalEntryBatchEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: Journal Entry Batches entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * SendAttemptCount: The number of send attempts must be zero or a positive number to ensure valid tracking of delivery attempts.
    * * Table-Level: Both the approval task and the time it was raised must either be set together, or both must be empty.
    * * Table-Level: When the status is set to 'Archived', an archive reason, archive date, and the user who archived the record must all be provided.
    * * Table-Level: If an approved journal entry batch is cancelled, a cancellation reason, cancellation date, and the user who cancelled it must be provided.
    * * Table-Level: If a journal entry batch is marked as Cancelled after it has already been sent, the ERP non-posting confirmation details (date, confirming user, and basis) must be provided to ensure proper audit tracking of why the batch was not posted.
    * * Table-Level: Total debits, total credits, and total entries must all be greater than or equal to zero to ensure valid financial accounting records.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateSendAttemptCountGreaterThanOrEqualToZero(result);
        this.ValidateApprovalTaskAndRaisedAtCoexistence(result);
        this.ValidateArchivedStatusRequirements(result);
        this.ValidateCancelledApprovedBatch(result);
        this.ValidateCancelledSentBatchERPNotPostedDetails(result);
        this.ValidateTotalsAreNonNegative(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * The number of send attempts must be zero or a positive number to ensure valid tracking of delivery attempts.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateSendAttemptCountGreaterThanOrEqualToZero(result: ValidationResult) {
    	if (this.SendAttemptCount != null && this.SendAttemptCount < 0) {
    		result.Errors.push(new ValidationErrorInfo(
    			"SendAttemptCount",
    			"The send attempt count cannot be negative.",
    			this.SendAttemptCount,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * Both the approval task and the time it was raised must either be set together, or both must be empty.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateApprovalTaskAndRaisedAtCoexistence(result: ValidationResult) {
    	const hasTaskId = this.ApprovalTaskID != null;
    	const hasRaisedAt = this.ApprovalTaskRaisedAt != null;
    
    	if (hasTaskId !== hasRaisedAt) {
    		result.Errors.push(new ValidationErrorInfo(
    			"ApprovalTaskID",
    			"Approval Task ID and Approval Task Raised At must either both be set or both be empty.",
    			this.ApprovalTaskID,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * When the status is set to 'Archived', an archive reason, archive date, and the user who archived the record must all be provided.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateArchivedStatusRequirements(result: ValidationResult) {
    	if (this.Status === "Archived") {
    		if (this.ArchiveReason == null || this.ArchiveReason.trim().length === 0) {
    			result.Errors.push(new ValidationErrorInfo(
    				"ArchiveReason",
    				"An archive reason is required when the status is set to Archived.",
    				this.ArchiveReason,
    				ValidationErrorType.Failure
    			));
    		}
    		if (this.ArchivedAt == null) {
    			result.Errors.push(new ValidationErrorInfo(
    				"ArchivedAt",
    				"The archived date and time is required when the status is set to Archived.",
    				this.ArchivedAt,
    				ValidationErrorType.Failure
    			));
    		}
    		if (this.ArchivedByUserID == null) {
    			result.Errors.push(new ValidationErrorInfo(
    				"ArchivedByUserID",
    				"The user who archived the record is required when the status is set to Archived.",
    				this.ArchivedByUserID,
    				ValidationErrorType.Failure
    			));
    		}
    	}
    }

    /**
    * If an approved journal entry batch is cancelled, a cancellation reason, cancellation date, and the user who cancelled it must be provided.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateCancelledApprovedBatch(result: ValidationResult) {
    	if (this.Status === "Cancelled" && this.ApprovedAt != null) {
    		const hasCancelReason = this.CancelReason != null && this.CancelReason.trim().length > 0;
    		const hasCancelledAt = this.CancelledAt != null;
    		const hasCancelledBy = this.CancelledByUserID != null;
    
    		if (!hasCancelReason || !hasCancelledAt || !hasCancelledBy) {
    			result.Errors.push(new ValidationErrorInfo(
    				"CancelReason",
    				"An approved batch that is cancelled must have a cancellation reason, cancellation date, and the user who cancelled it.",
    				this.CancelReason,
    				ValidationErrorType.Failure
    			));
    		}
    	}
    }

    /**
    * If a journal entry batch is marked as Cancelled after it has already been sent, the ERP non-posting confirmation details (date, confirming user, and basis) must be provided to ensure proper audit tracking of why the batch was not posted.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateCancelledSentBatchERPNotPostedDetails(result: ValidationResult) {
    	if (this.Status === "Cancelled" && this.SentAt != null) {
    		if (this.ERPNotPostedConfirmedAt == null || this.ERPNotPostedConfirmedByUserID == null || this.ERPNotPostedBasis == null) {
    			result.Errors.push(new ValidationErrorInfo(
    				"ERPNotPostedBasis",
    				"If a batch is cancelled after being sent, the ERP non-posting confirmation date, confirming user, and basis must all be specified.",
    				this.ERPNotPostedBasis,
    				ValidationErrorType.Failure
    			));
    		}
    	}
    }

    /**
    * Total debits, total credits, and total entries must all be greater than or equal to zero to ensure valid financial accounting records.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateTotalsAreNonNegative(result: ValidationResult) {
    	if (this.TotalDebits != null && this.TotalDebits < 0) {
    		result.Errors.push(new ValidationErrorInfo(
    			"TotalDebits",
    			"Total debits must be greater than or equal to zero.",
    			this.TotalDebits,
    			ValidationErrorType.Failure
    		));
    	}
    	if (this.TotalCredits != null && this.TotalCredits < 0) {
    		result.Errors.push(new ValidationErrorInfo(
    			"TotalCredits",
    			"Total credits must be greater than or equal to zero.",
    			this.TotalCredits,
    			ValidationErrorType.Failure
    		));
    	}
    	if (this.TotalEntries != null && this.TotalEntries < 0) {
    		result.Errors.push(new ValidationErrorInfo(
    			"TotalEntries",
    			"Total entries must be greater than or equal to zero.",
    			this.TotalEntries,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: JournalEntryBatchNumber
    * * Display Name: Batch Number
    * * SQL Data Type: nvarchar(40)
    * * Description: Gap-free batch number assigned by spAssignNextJournalEntryBatchNumber. Format 'BATCH-{seq:000000}': one global sequence shared by every company, with no company segment.
    */
    get JournalEntryBatchNumber(): string {
        return this.Get('JournalEntryBatchNumber');
    }
    set JournalEntryBatchNumber(value: string) {
        this.Set('JournalEntryBatchNumber', value);
    }

    /**
    * * Field Name: CompanyID
    * * Display Name: Company ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
    * * Description: The single company this batch belongs to (plan D7). One batch per company per run; the batch gathers ONLY this company's Pending JEs.
    */
    get CompanyID(): string {
        return this.Get('CompanyID');
    }
    set CompanyID(value: string) {
        this.Set('CompanyID', value);
    }

    /**
    * * Field Name: PostingDate
    * * Display Name: Posting Date
    * * SQL Data Type: date
    * * Description: Singular, accountant-set posting date chosen at batch build (plan D8). Carried to the GL's posting date and must match between systems; drives the ERP period. Document dates stay informational.
    */
    get PostingDate(): Date {
        return this.Get('PostingDate');
    }
    set PostingDate(value: Date) {
        this.Set('PostingDate', value);
    }

    /**
    * * Field Name: SummaryJournalEntryID
    * * Display Name: Summary Journal Entry ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Journal Entries (vwJournalEntries.ID)
    * * Description: The aggregated summary JournalEntry (its JournalEntryType flagged IsJournalEntryBatchSummary, EffectiveDate=PostingDate) that posts to the GL for this batch (plan D9). Its lines net debits/credits per GLAccount x dimension-combo. The summary carries this batch's JournalEntryBatchID (same derived lock machinery as members) but is excluded from member/netting/sweep queries via its type's IsJournalEntryBatchSummary flag.
    */
    get SummaryJournalEntryID(): string | null {
        return this.Get('SummaryJournalEntryID');
    }
    set SummaryJournalEntryID(value: string | null) {
        this.Set('SummaryJournalEntryID', value);
    }

    /**
    * * Field Name: TargetSystem
    * * Display Name: Target System
    * * SQL Data Type: nvarchar(50)
    * * Value List Type: List
    * * Possible Values 
    *   * BusinessCentral
    *   * NetSuite
    *   * Other
    *   * QuickBooks
    *   * Sage
    *   * Xero
    * * Description: Target ERP for this batch: BusinessCentral | QuickBooks | NetSuite | Sage | Xero | Other.
    */
    get TargetSystem(): 'BusinessCentral' | 'NetSuite' | 'Other' | 'QuickBooks' | 'Sage' | 'Xero' {
        return this.Get('TargetSystem');
    }
    set TargetSystem(value: 'BusinessCentral' | 'NetSuite' | 'Other' | 'QuickBooks' | 'Sage' | 'Xero') {
        this.Set('TargetSystem', value);
    }

    /**
    * * Field Name: BatchedAt
    * * Display Name: Batched At
    * * SQL Data Type: datetimeoffset
    * * Default Value: sysdatetimeoffset()
    * * Description: When the batch was created (Pending JEs flipped to Batched).
    */
    get BatchedAt(): Date {
        return this.Get('BatchedAt');
    }
    set BatchedAt(value: Date) {
        this.Set('BatchedAt', value);
    }

    /**
    * * Field Name: BatchedByUserID
    * * Display Name: Batched By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: User (or system identity for scheduled runs) that performed the batch.
    */
    get BatchedByUserID(): string {
        return this.Get('BatchedByUserID');
    }
    set BatchedByUserID(value: string) {
        this.Set('BatchedByUserID', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Pending
    * * Value List Type: List
    * * Possible Values 
    *   * Approved
    *   * Archived
    *   * Cancelled
    *   * Failed
    *   * Pending
    *   * Posted
    *   * Sent
    * * Description: Lifecycle: Pending | Approved | Sent | Posted | Failed | Cancelled | Archived. Pending is mutable/deletable; Approved locks content (human sign-off); Posted = the ERP confirmed posting; Failed is retried under the original approval and stays content-locked; Cancelled is terminal from Pending, Approved or Failed and RELEASES the member entries back to the candidate pool; Archived is terminal from Pending, Approved or Failed, makes no ERP call and KEEPS the member entries locked (trg_JournalEntryBatch_Immutability).
    */
    get Status(): 'Approved' | 'Archived' | 'Cancelled' | 'Failed' | 'Pending' | 'Posted' | 'Sent' {
        return this.Get('Status');
    }
    set Status(value: 'Approved' | 'Archived' | 'Cancelled' | 'Failed' | 'Pending' | 'Posted' | 'Sent') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: TotalEntries
    * * Display Name: Total Entries
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Count of JE rows in this batch (denormalized for fast batch dashboards).
    */
    get TotalEntries(): number {
        return this.Get('TotalEntries');
    }
    set TotalEntries(value: number) {
        this.Set('TotalEntries', value);
    }

    /**
    * * Field Name: TotalDebits
    * * Display Name: Total Debits
    * * SQL Data Type: decimal(18, 2)
    * * Default Value: 0
    * * Description: Sum of debits across all JE lines in the batch (functional currency).
    */
    get TotalDebits(): number {
        return this.Get('TotalDebits');
    }
    set TotalDebits(value: number) {
        this.Set('TotalDebits', value);
    }

    /**
    * * Field Name: TotalCredits
    * * Display Name: Total Credits
    * * SQL Data Type: decimal(18, 2)
    * * Default Value: 0
    * * Description: Sum of credits across all JE lines in the batch (functional currency).
    */
    get TotalCredits(): number {
        return this.Get('TotalCredits');
    }
    set TotalCredits(value: number) {
        this.Set('TotalCredits', value);
    }

    /**
    * * Field Name: ExternalJournalEntryBatchRef
    * * Display Name: External Batch Reference
    * * SQL Data Type: nvarchar(100)
    * * Description: ERP's reference returned on send (used to correlate the consolidated JE posted in the ERP).
    */
    get ExternalJournalEntryBatchRef(): string | null {
        return this.Get('ExternalJournalEntryBatchRef');
    }
    set ExternalJournalEntryBatchRef(value: string | null) {
        this.Set('ExternalJournalEntryBatchRef', value);
    }

    /**
    * * Field Name: ApprovedAt
    * * Display Name: Approved At
    * * SQL Data Type: datetimeoffset
    * * Description: When a human approved the batch for dispatch (locks its content; the new Approved status).
    */
    get ApprovedAt(): Date | null {
        return this.Get('ApprovedAt');
    }
    set ApprovedAt(value: Date | null) {
        this.Set('ApprovedAt', value);
    }

    /**
    * * Field Name: ApprovedByUserID
    * * Display Name: Approved By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: The user who approved the batch (see AccountingCompanyProfile.ApprovalCFOUserID / the bizapps-tasks approval gate).
    */
    get ApprovedByUserID(): string | null {
        return this.Get('ApprovedByUserID');
    }
    set ApprovedByUserID(value: string | null) {
        this.Set('ApprovedByUserID', value);
    }

    /**
    * * Field Name: SentAt
    * * Display Name: Sent At
    * * SQL Data Type: datetimeoffset
    * * Description: When the batch last entered Sent. A retry overwrites it; SendAttemptCount counts the sends, and __mj.RecordChange keeps each earlier value.
    */
    get SentAt(): Date | null {
        return this.Get('SentAt');
    }
    set SentAt(value: Date | null) {
        this.Set('SentAt', value);
    }

    /**
    * * Field Name: PostedAt
    * * Display Name: Posted At
    * * SQL Data Type: datetimeoffset
    * * Description: When the ERP confirmed it posted the batch (Status=Posted; renames the old AcknowledgedAt).
    */
    get PostedAt(): Date | null {
        return this.Get('PostedAt');
    }
    set PostedAt(value: Date | null) {
        this.Set('PostedAt', value);
    }

    /**
    * * Field Name: ErrorMessage
    * * Display Name: Error Message
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Error message from a Failed send. JEs revert to Pending for retry.
    */
    get ErrorMessage(): string | null {
        return this.Get('ErrorMessage');
    }
    set ErrorMessage(value: string | null) {
        this.Set('ErrorMessage', value);
    }

    /**
    * * Field Name: ApprovalTaskID
    * * Display Name: Approval Task ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Tasks: Tasks (vwTasks.ID)
    * * Description: The bizapps-tasks approval Task raised for this batch (plan D10). Real FK to __mj_BizAppsTasks.Task (#22) — cross-app references point UP the dependency graph, and tasks installs before this app. Stamped together with ApprovalTaskRaisedAt in the task-raise transaction (both-or-neither CHECK). NULL = task not yet raised (retryable state).
    */
    get ApprovalTaskID(): string | null {
        return this.Get('ApprovalTaskID');
    }
    set ApprovalTaskID(value: string | null) {
        this.Set('ApprovalTaskID', value);
    }

    /**
    * * Field Name: ApprovalTaskRaisedAt
    * * Display Name: Approval Task Raised At
    * * SQL Data Type: datetimeoffset
    * * Description: When the approval task was raised; set together with ApprovalTaskID (both-or-neither CHECK).
    */
    get ApprovalTaskRaisedAt(): Date | null {
        return this.Get('ApprovalTaskRaisedAt');
    }
    set ApprovalTaskRaisedAt(value: Date | null) {
        this.Set('ApprovalTaskRaisedAt', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: ArchiveReason
    * * Display Name: Archive Reason
    * * SQL Data Type: nvarchar(500)
    * * Description: Why this batch was archived instead of posted. Required when Status = Archived (CK_JournalEntryBatch_ArchiveAudit).
    */
    get ArchiveReason(): string | null {
        return this.Get('ArchiveReason');
    }
    set ArchiveReason(value: string | null) {
        this.Set('ArchiveReason', value);
    }

    /**
    * * Field Name: ArchivedAt
    * * Display Name: Archived At
    * * SQL Data Type: datetimeoffset
    * * Description: When the batch was archived. Required when Status = Archived.
    */
    get ArchivedAt(): Date | null {
        return this.Get('ArchivedAt');
    }
    set ArchivedAt(value: Date | null) {
        this.Set('ArchivedAt', value);
    }

    /**
    * * Field Name: ArchivedByUserID
    * * Display Name: Archived By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: User who archived the batch. Required when Status = Archived.
    */
    get ArchivedByUserID(): string | null {
        return this.Get('ArchivedByUserID');
    }
    set ArchivedByUserID(value: string | null) {
        this.Set('ArchivedByUserID', value);
    }

    /**
    * * Field Name: CancelReason
    * * Display Name: Cancel Reason
    * * SQL Data Type: nvarchar(1000)
    * * Description: Why this batch was cancelled. Required when an approved batch is cancelled (CK_JournalEntryBatch_CancelAudit); optional when a Pending batch is. Frozen once Cancelled.
    */
    get CancelReason(): string | null {
        return this.Get('CancelReason');
    }
    set CancelReason(value: string | null) {
        this.Set('CancelReason', value);
    }

    /**
    * * Field Name: CancelledAt
    * * Display Name: Cancelled At
    * * SQL Data Type: datetimeoffset
    * * Description: When the batch was cancelled. Required when an approved batch is cancelled.
    */
    get CancelledAt(): Date | null {
        return this.Get('CancelledAt');
    }
    set CancelledAt(value: Date | null) {
        this.Set('CancelledAt', value);
    }

    /**
    * * Field Name: CancelledByUserID
    * * Display Name: Cancelled By User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: User who cancelled the batch. Required when an approved batch is cancelled.
    */
    get CancelledByUserID(): string | null {
        return this.Get('CancelledByUserID');
    }
    set CancelledByUserID(value: string | null) {
        this.Set('CancelledByUserID', value);
    }

    /**
    * * Field Name: ERPNotPostedConfirmedAt
    * * Display Name: ERP Not Posted Confirmed At
    * * SQL Data Type: datetimeoffset
    * * Description: When this batch was established as NOT posted in the ERP before it was cancelled — by the ERP lookup finding nothing under its number, or by the canceller's attestation when the lookup could not settle it (see ERPNotPostedBasis). Required when a batch that had been sent is cancelled (CK_JournalEntryBatch_CancelERPCheck): a Failed batch may already be in the ERP, and cancelling releases its entries to be batched again.
    */
    get ERPNotPostedConfirmedAt(): Date | null {
        return this.Get('ERPNotPostedConfirmedAt');
    }
    set ERPNotPostedConfirmedAt(value: Date | null) {
        this.Set('ERPNotPostedConfirmedAt', value);
    }

    /**
    * * Field Name: ERPNotPostedConfirmedByUserID
    * * Display Name: ERP Not Posted Confirmed By User
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: User whose cancel established this batch as NOT posted in the ERP — accountable for the cancel whether the ERP lookup or their own attestation settled it (see ERPNotPostedBasis). Required with ERPNotPostedConfirmedAt.
    */
    get ERPNotPostedConfirmedByUserID(): string | null {
        return this.Get('ERPNotPostedConfirmedByUserID');
    }
    set ERPNotPostedConfirmedByUserID(value: string | null) {
        this.Set('ERPNotPostedConfirmedByUserID', value);
    }

    /**
    * * Field Name: ERPNotPostedBasis
    * * Display Name: ERP Not Posted Basis
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * ERPLookup
    *   * UserAttested
    * * Description: How this batch was established as NOT posted in the ERP before it was cancelled: ERPLookup (the ERP lookup found nothing under its number) or UserAttested (the lookup could not settle it and the canceller confirmed). Required with ERPNotPostedConfirmedAt (CK_JournalEntryBatch_CancelERPCheck).
    */
    get ERPNotPostedBasis(): 'ERPLookup' | 'UserAttested' | null {
        return this.Get('ERPNotPostedBasis');
    }
    set ERPNotPostedBasis(value: 'ERPLookup' | 'UserAttested' | null) {
        this.Set('ERPNotPostedBasis', value);
    }

    /**
    * * Field Name: ApprovedContentHash
    * * Display Name: Approved Content Hash
    * * SQL Data Type: nvarchar(64)
    * * Description: SHA-256 of the approved content (batch header, summary entry and lines, member set), written at approval and frozen by trg_JournalEntryBatch_Immutability. Dispatch recomputes and compares it. NULL on batches approved before the seal existed.
    */
    get ApprovedContentHash(): string | null {
        return this.Get('ApprovedContentHash');
    }
    set ApprovedContentHash(value: string | null) {
        this.Set('ApprovedContentHash', value);
    }

    /**
    * * Field Name: SentByUserID
    * * Display Name: Sent By User ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Users (vwUsers.ID)
    * * Description: User whose dispatch last moved the batch into Sent. Stamped on every send; changes at no other time. NULL for batches sent before this column existed.
    */
    get SentByUserID(): string | null {
        return this.Get('SentByUserID');
    }
    set SentByUserID(value: string | null) {
        this.Set('SentByUserID', value);
    }

    /**
    * * Field Name: SendAttemptCount
    * * Display Name: Send Attempt Count
    * * SQL Data Type: int
    * * Default Value: 0
    * * Description: Dispatch attempts that moved the batch into Sent, including a retry that finds the batch already in the ERP and a first send the pre-flight lookup refuses; neither calls the ERP. A retry refused before Sent is not counted. Each send must advance it by one (trg_JournalEntryBatch_SendOnce). Batches sent before this column existed read 1.
    */
    get SendAttemptCount(): number {
        return this.Get('SendAttemptCount');
    }
    set SendAttemptCount(value: number) {
        this.Set('SendAttemptCount', value);
    }

    /**
    * * Field Name: SealMismatchDetectedAt
    * * Display Name: Seal Mismatch Detected At
    * * SQL Data Type: datetimeoffset
    * * Description: When a retry of this Failed batch found its journal already in the ERP and recorded it Posted, with no second post, although the batch no longer matched its approved-content seal (a summary line's dimension tags changed after approval). The local tags then differ from what the ERP holds; review them. NULL when the seal matched or the batch was never adopted this way.
    */
    get SealMismatchDetectedAt(): Date | null {
        return this.Get('SealMismatchDetectedAt');
    }
    set SealMismatchDetectedAt(value: Date | null) {
        this.Set('SealMismatchDetectedAt', value);
    }

    /**
    * * Field Name: ERPPostUnconfirmedAt
    * * Display Name: ERP Post Unconfirmed At
    * * SQL Data Type: datetimeoffset
    * * Description: Set when the batch was dispatched to the external ERP and the post call failed or became indeterminate AFTER journal lines were created in the ERP. Blocks automated retry until finance reconciles the ERP journal and either marks the batch Posted or clears the unconfirmed lines and cancels.
    */
    get ERPPostUnconfirmedAt(): Date | null {
        return this.Get('ERPPostUnconfirmedAt');
    }
    set ERPPostUnconfirmedAt(value: Date | null) {
        this.Set('ERPPostUnconfirmedAt', value);
    }

    /**
    * * Field Name: Company
    * * Display Name: Company
    * * SQL Data Type: nvarchar(50)
    */
    get Company(): string | null {
        return this.Get('Company');
    }

    /**
    * * Field Name: SummaryJournalEntry
    * * Display Name: Summary Journal Entry
    * * SQL Data Type: nvarchar(40)
    */
    get SummaryJournalEntry(): string | null {
        return this.Get('SummaryJournalEntry');
    }

    /**
    * * Field Name: BatchedByUser
    * * Display Name: Batched By User
    * * SQL Data Type: nvarchar(100)
    */
    get BatchedByUser(): string | null {
        return this.Get('BatchedByUser');
    }

    /**
    * * Field Name: ApprovedByUser
    * * Display Name: Approved By User
    * * SQL Data Type: nvarchar(100)
    */
    get ApprovedByUser(): string | null {
        return this.Get('ApprovedByUser');
    }

    /**
    * * Field Name: ApprovalTask
    * * Display Name: Approval Task
    * * SQL Data Type: nvarchar(255)
    */
    get ApprovalTask(): string | null {
        return this.Get('ApprovalTask');
    }

    /**
    * * Field Name: ArchivedByUser
    * * Display Name: Archived By User
    * * SQL Data Type: nvarchar(100)
    */
    get ArchivedByUser(): string | null {
        return this.Get('ArchivedByUser');
    }

    /**
    * * Field Name: CancelledByUser
    * * Display Name: Cancelled By User Name
    * * SQL Data Type: nvarchar(100)
    */
    get CancelledByUser(): string | null {
        return this.Get('CancelledByUser');
    }

    /**
    * * Field Name: ERPNotPostedConfirmedByUser
    * * Display Name: ERP Not Posted Confirmed By User Name
    * * SQL Data Type: nvarchar(100)
    */
    get ERPNotPostedConfirmedByUser(): string | null {
        return this.Get('ERPNotPostedConfirmedByUser');
    }

    /**
    * * Field Name: SentByUser
    * * Display Name: Sent By User
    * * SQL Data Type: nvarchar(100)
    */
    get SentByUser(): string | null {
        return this.Get('SentByUser');
    }
}


/**
 * MJ_BizApps_Accounting: Journal Entry Line Dimensions - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: JournalEntryLineDimension
 * * Base View: vwJournalEntryLineDimensions
 * * @description Many-to-many between JournalEntryLine and (Dimension, DimensionValue). Optional — lines without any dimension rows are simply un-tagged. Reports filter and group by dimension via this table.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Journal Entry Line Dimensions')
export class mjBizAppsAccountingJournalEntryLineDimensionEntity extends BaseEntity<mjBizAppsAccountingJournalEntryLineDimensionEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Journal Entry Line Dimensions record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Journal Entry Line Dimensions record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingJournalEntryLineDimensionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: JournalEntryLineID
    * * Display Name: Journal Entry Line
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Journal Entry Lines (vwJournalEntryLines.ID)
    * * Description: JE line being tagged.
    */
    get JournalEntryLineID(): string {
        return this.Get('JournalEntryLineID');
    }
    set JournalEntryLineID(value: string) {
        this.Set('JournalEntryLineID', value);
    }

    /**
    * * Field Name: DimensionID
    * * Display Name: Dimension
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Dimensions (vwDimensions.ID)
    * * Description: Dimension being applied. UNIQUE per (Line, Dimension) so a line cannot have two values for the same dimension.
    */
    get DimensionID(): string {
        return this.Get('DimensionID');
    }
    set DimensionID(value: string) {
        this.Set('DimensionID', value);
    }

    /**
    * * Field Name: DimensionValueID
    * * Display Name: Dimension Value
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Dimension Values (vwDimensionValues.ID)
    * * Description: Value chosen for the dimension on this line.
    */
    get DimensionValueID(): string {
        return this.Get('DimensionValueID');
    }
    set DimensionValueID(value: string) {
        this.Set('DimensionValueID', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Dimension
    * * Display Name: Dimension Name
    * * SQL Data Type: nvarchar(100)
    */
    get Dimension(): string | null {
        return this.Get('Dimension');
    }

    /**
    * * Field Name: DimensionValue
    * * Display Name: Dimension Value Name
    * * SQL Data Type: nvarchar(200)
    */
    get DimensionValue(): string | null {
        return this.Get('DimensionValue');
    }
}


/**
 * MJ_BizApps_Accounting: Journal Entry Lines - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: JournalEntryLine
 * * Base View: vwJournalEntryLines
 * * @description A debit or credit line under a JournalEntry. Exactly one of DebitAmount/CreditAmount is set per row (CK_JEL_OneSide). Multi-currency aware: OriginalCurrencyCode/OriginalDebit/OriginalCredit/ExchangeRateUsed capture the source-transaction currency when different from the Company's functional currency.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Journal Entry Lines')
export class mjBizAppsAccountingJournalEntryLineEntity extends BaseEntity<mjBizAppsAccountingJournalEntryLineEntityType> {

  /**
  * Related records: MJ_BizApps_Accounting: Journal Entry Line Dimensions
  *
  * Loads, validates and persists as one unit with this MJ_BizApps_Accounting: Journal Entry Lines record — see
  * guides/TRANSACTIONS_AND_BATCHING_GUIDE.md. Declared by the RelatedRecordCollection metadata on
  * the 'MJ_BizApps_Accounting: Journal Entry Lines → MJ_BizApps_Accounting: Journal Entry Line Dimensions' relationship; edit that row, not this file.
  *
  */
  public readonly Dimensions = this.DeclareRelatedRecords<mjBizAppsAccountingJournalEntryLineDimensionEntity>({
      Name: 'Dimensions',
        RelatedEntity: 'MJ_BizApps_Accounting: Journal Entry Line Dimensions',
        RelatedEntityJoinField: 'JournalEntryLineID',
        OrderBy: '__mj_CreatedAt ASC',
        Load: 'explicit',
        OnRemove: 'delete',
        Source: 'database',
  });

    /**
    * Loads the MJ_BizApps_Accounting: Journal Entry Lines record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Journal Entry Lines record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingJournalEntryLineEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: Journal Entry Lines entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * LineNumber: The line number must be a positive integer greater than zero to ensure proper ordering of journal entry lines.
    * * Table-Level: A journal entry line must have either a Debit Amount or a Credit Amount, but not both. The specified amount must be greater than zero.
    * * Table-Level: If either an original debit or credit amount is specified, an exchange rate must also be provided.
    * * Table-Level: If an original debit or credit amount is specified, the corresponding standard debit or credit amount must also be provided. Alternatively, both original amount fields must be left blank.
    * * Table-Level: If an original debit or credit amount is specified, the original currency code must also be provided to ensure proper currency tracking.
    * * Table-Level: An entry cannot have both an original debit amount and an original credit amount specified at the same time. Only one or neither may be recorded.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateLineNumberGreaterThanZero(result);
        this.ValidateDebitOrCreditAmountSpecified(result);
        this.ValidateExchangeRateRequiredForOriginalAmounts(result);
        this.ValidateOriginalAndStandardAmounts(result);
        this.ValidateOriginalCurrencyCodeForOriginalAmounts(result);
        this.ValidateOriginalDebitAndCreditAmounts(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * The line number must be a positive integer greater than zero to ensure proper ordering of journal entry lines.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateLineNumberGreaterThanZero(result: ValidationResult) {
    	if (this.LineNumber != null && this.LineNumber <= 0) {
    		result.Errors.push(new ValidationErrorInfo(
    			"LineNumber",
    			"Line number must be a positive integer greater than zero.",
    			this.LineNumber,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * A journal entry line must have either a Debit Amount or a Credit Amount, but not both. The specified amount must be greater than zero.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateDebitOrCreditAmountSpecified(result: ValidationResult) {
    	const hasValidDebit = this.DebitAmount != null && this.DebitAmount > 0 && this.CreditAmount == null;
    	const hasValidCredit = this.CreditAmount != null && this.CreditAmount > 0 && this.DebitAmount == null;
    
    	if (!hasValidDebit && !hasValidCredit) {
    		const errorMessage = "A journal entry line must have either a Debit Amount or a Credit Amount greater than zero, but not both.";
    		result.Errors.push(new ValidationErrorInfo(
    			"DebitAmount",
    			errorMessage,
    			this.DebitAmount,
    			ValidationErrorType.Failure
    		));
    		result.Errors.push(new ValidationErrorInfo(
    			"CreditAmount",
    			errorMessage,
    			this.CreditAmount,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * If either an original debit or credit amount is specified, an exchange rate must also be provided.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateExchangeRateRequiredForOriginalAmounts(result: ValidationResult) {
    	if ((this.OriginalDebitAmount != null || this.OriginalCreditAmount != null) && this.ExchangeRateUsed == null) {
    		result.Errors.push(new ValidationErrorInfo(
    			"ExchangeRateUsed",
    			"An exchange rate must be provided when an original debit or credit amount is specified.",
    			this.ExchangeRateUsed,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * If an original debit or credit amount is specified, the corresponding standard debit or credit amount must also be provided. Alternatively, both original amount fields must be left blank.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateOriginalAndStandardAmounts(result: ValidationResult) {
    	const hasNoOriginalAmounts = this.OriginalDebitAmount == null && this.OriginalCreditAmount == null;
    	const hasValidDebit = this.OriginalDebitAmount != null && this.DebitAmount != null;
    	const hasValidCredit = this.OriginalCreditAmount != null && this.CreditAmount != null;
    
    	if (!(hasNoOriginalAmounts || hasValidDebit || hasValidCredit)) {
    		result.Errors.push(new ValidationErrorInfo(
    			"OriginalDebitAmount",
    			"When an original debit or credit amount is provided, the corresponding standard debit or credit amount must also be specified.",
    			this.OriginalDebitAmount,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * If an original debit or credit amount is specified, the original currency code must also be provided to ensure proper currency tracking.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateOriginalCurrencyCodeForOriginalAmounts(result: ValidationResult) {
    	if (this.OriginalCurrencyCode == null && (this.OriginalDebitAmount != null || this.OriginalCreditAmount != null)) {
    		result.Errors.push(new ValidationErrorInfo(
    			"OriginalCurrencyCode",
    			"Original Currency Code is required when either Original Debit Amount or Original Credit Amount is specified.",
    			this.OriginalCurrencyCode,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * An entry cannot have both an original debit amount and an original credit amount specified at the same time. Only one or neither may be recorded.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateOriginalDebitAndCreditAmounts(result: ValidationResult) {
    	if (this.OriginalDebitAmount != null && this.OriginalCreditAmount != null) {
    		result.Errors.push(new ValidationErrorInfo(
    			"OriginalDebitAmount",
    			"An entry cannot have both an Original Debit Amount and an Original Credit Amount specified.",
    			this.OriginalDebitAmount,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: JournalEntryID
    * * Display Name: Journal Entry
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Journal Entries (vwJournalEntries.ID)
    * * Description: Parent JournalEntry.
    */
    get JournalEntryID(): string {
        return this.Get('JournalEntryID');
    }
    set JournalEntryID(value: string) {
        this.Set('JournalEntryID', value);
    }

    /**
    * * Field Name: LineNumber
    * * Display Name: Line Number
    * * SQL Data Type: int
    * * Description: 1-based ordering of lines within the parent JE.
    */
    get LineNumber(): number {
        return this.Get('LineNumber');
    }
    set LineNumber(value: number) {
        this.Set('LineNumber', value);
    }

    /**
    * * Field Name: GLAccountID
    * * Display Name: GL Account
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: GL Accounts (vwGLAccounts.ID)
    * * Description: GLAccount this line posts to.
    */
    get GLAccountID(): string {
        return this.Get('GLAccountID');
    }
    set GLAccountID(value: string) {
        this.Set('GLAccountID', value);
    }

    /**
    * * Field Name: DebitAmount
    * * Display Name: Debit Amount
    * * SQL Data Type: decimal(18, 2)
    * * Description: Debit amount in the Company's FUNCTIONAL currency. Mutually exclusive with CreditAmount (CK_JEL_OneSide).
    */
    get DebitAmount(): number | null {
        return this.Get('DebitAmount');
    }
    set DebitAmount(value: number | null) {
        this.Set('DebitAmount', value);
    }

    /**
    * * Field Name: CreditAmount
    * * Display Name: Credit Amount
    * * SQL Data Type: decimal(18, 2)
    * * Description: Credit amount in the Company's FUNCTIONAL currency. Mutually exclusive with DebitAmount.
    */
    get CreditAmount(): number | null {
        return this.Get('CreditAmount');
    }
    set CreditAmount(value: number | null) {
        this.Set('CreditAmount', value);
    }

    /**
    * * Field Name: OriginalCurrencyCode
    * * Display Name: Original Currency Code
    * * SQL Data Type: char(3)
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Currencies (vwCurrencies.Code)
    * * Description: ISO 4217 code of the SOURCE-transaction currency (the customer-facing one). NULL when the source is already the functional currency.
    */
    get OriginalCurrencyCode(): string | null {
        return this.Get('OriginalCurrencyCode');
    }
    set OriginalCurrencyCode(value: string | null) {
        this.Set('OriginalCurrencyCode', value);
    }

    /**
    * * Field Name: OriginalDebitAmount
    * * Display Name: Original Debit Amount
    * * SQL Data Type: decimal(18, 2)
    * * Description: Debit amount in the original currency (paired with OriginalCurrencyCode + ExchangeRateUsed).
    */
    get OriginalDebitAmount(): number | null {
        return this.Get('OriginalDebitAmount');
    }
    set OriginalDebitAmount(value: number | null) {
        this.Set('OriginalDebitAmount', value);
    }

    /**
    * * Field Name: OriginalCreditAmount
    * * Display Name: Original Credit Amount
    * * SQL Data Type: decimal(18, 2)
    * * Description: Credit amount in the original currency.
    */
    get OriginalCreditAmount(): number | null {
        return this.Get('OriginalCreditAmount');
    }
    set OriginalCreditAmount(value: number | null) {
        this.Set('OriginalCreditAmount', value);
    }

    /**
    * * Field Name: ExchangeRateUsed
    * * Display Name: Exchange Rate Used
    * * SQL Data Type: decimal(18, 8)
    * * Description: Exchange rate (functional per 1 original) used at booking time. Required when an original amount is present.
    */
    get ExchangeRateUsed(): number | null {
        return this.Get('ExchangeRateUsed');
    }
    set ExchangeRateUsed(value: number | null) {
        this.Set('ExchangeRateUsed', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: Free-form description of the line (memo).
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: JournalEntry
    * * Display Name: Journal Entry Details
    * * SQL Data Type: nvarchar(40)
    */
    get JournalEntry(): string | null {
        return this.Get('JournalEntry');
    }

    /**
    * * Field Name: GLAccount
    * * Display Name: GL Account Details
    * * SQL Data Type: nvarchar(200)
    */
    get GLAccount(): string | null {
        return this.Get('GLAccount');
    }

    /**
    * * Field Name: OriginalCurrencyCode_Virtual
    * * Display Name: Original Currency Code (Virtual)
    * * SQL Data Type: nvarchar(80)
    */
    get OriginalCurrencyCode_Virtual(): string | null {
        return this.Get('OriginalCurrencyCode_Virtual');
    }
}


/**
 * MJ_BizApps_Accounting: Journal Entry Sequences - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: JournalEntrySequence
 * * Base View: vwJournalEntrySequences
 * * @description PER-COMPANY per-fiscal-year counter backing gap-free JournalEntry numbering JE-{CompanyCode}-{FY}-{seq} (plan D19). Consumed only by spAssignNextJournalEntryNumber.
 * * Primary Keys: CompanyID, FiscalYear
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Journal Entry Sequences')
export class mjBizAppsAccountingJournalEntrySequenceEntity extends BaseEntity<mjBizAppsAccountingJournalEntrySequenceEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Journal Entry Sequences record from the database
    * @param CompanyID: string - primary key value to load the MJ_BizApps_Accounting: Journal Entry Sequences record.
    * @param FiscalYear: number - primary key value to load the MJ_BizApps_Accounting: Journal Entry Sequences record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingJournalEntrySequenceEntity
    * @method
    * @override
    */
    public async Load(CompanyID: string, FiscalYear: number, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'CompanyID', Value: CompanyID });
        compositeKey.KeyValuePairs.push({ FieldName: 'FiscalYear', Value: FiscalYear });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: Journal Entry Sequences entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * NextSequenceNumber: The next sequence number must be a positive integer greater than zero to ensure valid sequence generation.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateNextSequenceNumberGreaterThanZero(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * The next sequence number must be a positive integer greater than zero to ensure valid sequence generation.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateNextSequenceNumberGreaterThanZero(result: ValidationResult) {
    	if (this.NextSequenceNumber != null && this.NextSequenceNumber <= 0) {
    		result.Errors.push(new ValidationErrorInfo(
    			"NextSequenceNumber",
    			"The next sequence number must be greater than 0.",
    			this.NextSequenceNumber,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: CompanyID
    * * Display Name: Company ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
    */
    get CompanyID(): string {
        return this.Get('CompanyID');
    }
    set CompanyID(value: string) {
        this.Set('CompanyID', value);
    }

    /**
    * * Field Name: FiscalYear
    * * Display Name: Fiscal Year
    * * SQL Data Type: int
    */
    get FiscalYear(): number {
        return this.Get('FiscalYear');
    }
    set FiscalYear(value: number) {
        this.Set('FiscalYear', value);
    }

    /**
    * * Field Name: NextSequenceNumber
    * * Display Name: Next Sequence Number
    * * SQL Data Type: int
    * * Default Value: 1
    */
    get NextSequenceNumber(): number {
        return this.Get('NextSequenceNumber');
    }
    set NextSequenceNumber(value: number) {
        this.Set('NextSequenceNumber', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Company
    * * Display Name: Company Name
    * * SQL Data Type: nvarchar(50)
    */
    get Company(): string | null {
        return this.Get('Company');
    }
}


/**
 * MJ_BizApps_Accounting: Journal Entry Types - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: JournalEntryType
 * * Base View: vwJournalEntryTypes
 * * @description Extensible classification of journal entries (issue #24, BA-D29). Replaces the former closed EntryType CHECK enum. Accounting seeds only the ledger-mechanics types it owns (IsSystem=1, via metadata/journal-entry-types); consuming apps (orders, AP, payroll, ...) seed their own domain types via mj sync push without touching this repo.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Journal Entry Types')
export class mjBizAppsAccountingJournalEntryTypeEntity extends BaseEntity<mjBizAppsAccountingJournalEntryTypeEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Journal Entry Types record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Journal Entry Types record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingJournalEntryTypeEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: Code
    * * Display Name: Code
    * * SQL Data Type: nvarchar(40)
    * * Description: Stable machine code for the type (e.g. Manual, Reversal, JournalEntryBatchSummary, OrderBooking). Unique. Referenced by code; display uses Name.
    */
    get Code(): string {
        return this.Get('Code');
    }
    set Code(value: string) {
        this.Set('Code', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(100)
    * * Description: Human-readable display name for the type.
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(MAX)
    * * Description: What this entry type classifies and which app owns it.
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: IsSystem
    * * Display Name: Is System Type
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: 1 = accounting's own ledger-mechanics type (Manual, Reversal, JournalEntryBatchSummary, ...). Consumers must not repurpose or delete IsSystem rows.
    */
    get IsSystem(): boolean {
        return this.Get('IsSystem');
    }
    set IsSystem(value: boolean) {
        this.Set('IsSystem', value);
    }

    /**
    * * Field Name: IsJournalEntryBatchSummary
    * * Display Name: Is Batch Summary
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: 1 = this type marks a batch's aggregated summary JE. Batch member/netting/sweep queries exclude JEs of this type via a join on this flag (replaces the former 'JournalEntryBatchSummary' magic-string match). A filtered unique index allows exactly one flagged row.
    */
    get IsJournalEntryBatchSummary(): boolean {
        return this.Get('IsJournalEntryBatchSummary');
    }
    set IsJournalEntryBatchSummary(value: boolean) {
        this.Set('IsJournalEntryBatchSummary', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Is Active
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this type may be used on NEW journal entries. Inactive types remain for historical rows.
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }
}


/**
 * MJ_BizApps_Accounting: Tax Authorities - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: TaxAuthority
 * * Base View: vwTaxAuthorities
 * * @description Taxing body — federal, state, or sub-national authority that levies and collects tax. Examples: US-IRS, CA-BOE, EU-VAT-DE.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Tax Authorities')
export class mjBizAppsAccountingTaxAuthorityEntity extends BaseEntity<mjBizAppsAccountingTaxAuthorityEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Tax Authorities record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Tax Authorities record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingTaxAuthorityEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: Code
    * * Display Name: Code
    * * SQL Data Type: nvarchar(40)
    * * Description: Globally unique authority code, e.g. 'US-IRS', 'CA-BOE', 'EU-VAT-DE'.
    */
    get Code(): string {
        return this.Get('Code');
    }
    set Code(value: string) {
        this.Set('Code', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(200)
    * * Description: Display name for the authority.
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: CountryCode
    * * Display Name: Country Code
    * * SQL Data Type: char(2)
    * * Description: ISO 3166-1 alpha-2 country code for the authority's primary jurisdiction.
    */
    get CountryCode(): string | null {
        return this.Get('CountryCode');
    }
    set CountryCode(value: string | null) {
        this.Set('CountryCode', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Is Active
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this authority is currently active.
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: __mj_Latitude
    * * Display Name: Latitude
    * * SQL Data Type: decimal(10, 6)
    */
    get __mj_Latitude(): number | null {
        return this.Get('__mj_Latitude');
    }

    /**
    * * Field Name: __mj_Longitude
    * * Display Name: Longitude
    * * SQL Data Type: decimal(10, 6)
    */
    get __mj_Longitude(): number | null {
        return this.Get('__mj_Longitude');
    }
}


/**
 * MJ_BizApps_Accounting: Tax Jurisdictions - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: TaxJurisdiction
 * * Base View: vwTaxJurisdictions
 * * @description Geographic scope within a TaxAuthority. May nest (state → county → city) via ParentTaxJurisdictionID. Used to look up the applicable TaxRate for a transaction.
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Tax Jurisdictions')
export class mjBizAppsAccountingTaxJurisdictionEntity extends BaseEntity<mjBizAppsAccountingTaxJurisdictionEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Tax Jurisdictions record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Tax Jurisdictions record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingTaxJurisdictionEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: TaxAuthorityID
    * * Display Name: Tax Authority ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Tax Authorities (vwTaxAuthorities.ID)
    * * Description: TaxAuthority this jurisdiction belongs to.
    */
    get TaxAuthorityID(): string {
        return this.Get('TaxAuthorityID');
    }
    set TaxAuthorityID(value: string) {
        this.Set('TaxAuthorityID', value);
    }

    /**
    * * Field Name: Code
    * * Display Name: Code
    * * SQL Data Type: nvarchar(80)
    * * Description: Globally unique jurisdiction code.
    */
    get Code(): string {
        return this.Get('Code');
    }
    set Code(value: string) {
        this.Set('Code', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(200)
    * * Description: Display name (e.g. 'California State', 'Los Angeles County').
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: CountryCode
    * * Display Name: Country Code
    * * SQL Data Type: char(2)
    * * Description: ISO 3166-1 alpha-2 country code.
    */
    get CountryCode(): string | null {
        return this.Get('CountryCode');
    }
    set CountryCode(value: string | null) {
        this.Set('CountryCode', value);
    }

    /**
    * * Field Name: RegionCode
    * * Display Name: Region Code
    * * SQL Data Type: nvarchar(50)
    * * Description: State/province sub-national region, free-form (e.g. 'CA', 'NSW', 'Bavaria').
    */
    get RegionCode(): string | null {
        return this.Get('RegionCode');
    }
    set RegionCode(value: string | null) {
        this.Set('RegionCode', value);
    }

    /**
    * * Field Name: PostalCode
    * * Display Name: Postal Code
    * * SQL Data Type: nvarchar(20)
    * * Description: Specific postal code scoping (if exact match required).
    */
    get PostalCode(): string | null {
        return this.Get('PostalCode');
    }
    set PostalCode(value: string | null) {
        this.Set('PostalCode', value);
    }

    /**
    * * Field Name: PostalCodeStart
    * * Display Name: Postal Code Start
    * * SQL Data Type: nvarchar(20)
    * * Description: Start of postal-code range when the jurisdiction covers a contiguous range.
    */
    get PostalCodeStart(): string | null {
        return this.Get('PostalCodeStart');
    }
    set PostalCodeStart(value: string | null) {
        this.Set('PostalCodeStart', value);
    }

    /**
    * * Field Name: PostalCodeEnd
    * * Display Name: Postal Code End
    * * SQL Data Type: nvarchar(20)
    * * Description: End of postal-code range.
    */
    get PostalCodeEnd(): string | null {
        return this.Get('PostalCodeEnd');
    }
    set PostalCodeEnd(value: string | null) {
        this.Set('PostalCodeEnd', value);
    }

    /**
    * * Field Name: CityName
    * * Display Name: City Name
    * * SQL Data Type: nvarchar(200)
    * * Description: City name scoping (if the jurisdiction is city-specific).
    */
    get CityName(): string | null {
        return this.Get('CityName');
    }
    set CityName(value: string | null) {
        this.Set('CityName', value);
    }

    /**
    * * Field Name: ParentTaxJurisdictionID
    * * Display Name: Parent Tax Jurisdiction ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Tax Jurisdictions (vwTaxJurisdictions.ID)
    * * Description: Parent jurisdiction for nested scopes (e.g. county inside state).
    */
    get ParentTaxJurisdictionID(): string | null {
        return this.Get('ParentTaxJurisdictionID');
    }
    set ParentTaxJurisdictionID(value: string | null) {
        this.Set('ParentTaxJurisdictionID', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Is Active
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this jurisdiction is currently active.
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: TaxAuthority
    * * Display Name: Tax Authority
    * * SQL Data Type: nvarchar(200)
    */
    get TaxAuthority(): string | null {
        return this.Get('TaxAuthority');
    }

    /**
    * * Field Name: ParentTaxJurisdiction
    * * Display Name: Parent Tax Jurisdiction
    * * SQL Data Type: nvarchar(200)
    */
    get ParentTaxJurisdiction(): string | null {
        return this.Get('ParentTaxJurisdiction');
    }

    /**
    * * Field Name: __mj_Latitude
    * * Display Name: Latitude
    * * SQL Data Type: decimal(10, 6)
    */
    get __mj_Latitude(): number | null {
        return this.Get('__mj_Latitude');
    }

    /**
    * * Field Name: __mj_Longitude
    * * Display Name: Longitude
    * * SQL Data Type: decimal(10, 6)
    */
    get __mj_Longitude(): number | null {
        return this.Get('__mj_Longitude');
    }

    /**
    * * Field Name: RootParentTaxJurisdictionID
    * * Display Name: Root Parent Tax Jurisdiction ID
    * * SQL Data Type: uniqueidentifier
    */
    get RootParentTaxJurisdictionID(): string | null {
        return this.Get('RootParentTaxJurisdictionID');
    }

    /**
    * * Field Name: ParentTaxJurisdictionIDDepth
    * * Display Name: Parent Tax Jurisdiction ID Depth
    * * SQL Data Type: int
    */
    get ParentTaxJurisdictionIDDepth(): number | null {
        return this.Get('ParentTaxJurisdictionIDDepth');
    }

    /**
    * * Field Name: ParentTaxJurisdictionIDPath
    * * Display Name: Parent Tax Jurisdiction ID Path
    * * SQL Data Type: nvarchar(MAX)
    */
    get ParentTaxJurisdictionIDPath(): string | null {
        return this.Get('ParentTaxJurisdictionIDPath');
    }

    /**
    * * Field Name: ParentTaxJurisdictionIDIsLeaf
    * * Display Name: Parent Tax Jurisdiction ID Is Leaf
    * * SQL Data Type: bit
    */
    get ParentTaxJurisdictionIDIsLeaf(): boolean | null {
        return this.Get('ParentTaxJurisdictionIDIsLeaf');
    }

    /**
    * * Field Name: ParentTaxJurisdictionIDChildCount
    * * Display Name: Parent Tax Jurisdiction ID Child Count
    * * SQL Data Type: int
    */
    get ParentTaxJurisdictionIDChildCount(): number | null {
        return this.Get('ParentTaxJurisdictionIDChildCount');
    }
}


/**
 * MJ_BizApps_Accounting: Tax Liabilities - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: TaxLiability
 * * Base View: vwTaxLiabilities
 * * @description Open tax liability balance per (Company × Authority × Jurisdiction × Period). Accrued from JE postings; remitted to the authority in the ERP (no remittance table here — ERP/GL concern).
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Tax Liabilities')
export class mjBizAppsAccountingTaxLiabilityEntity extends BaseEntity<mjBizAppsAccountingTaxLiabilityEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Tax Liabilities record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Tax Liabilities record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingTaxLiabilityEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: Tax Liabilities entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Table-Level: Accrued amount and remitted amount must both be greater than or equal to zero to prevent negative financial entries.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateAccruedAndRemittedAmountsAreNonNegative(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * Accrued amount and remitted amount must both be greater than or equal to zero to prevent negative financial entries.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateAccruedAndRemittedAmountsAreNonNegative(result: ValidationResult) {
    	if (this.AccruedAmount != null && this.AccruedAmount < 0) {
    		result.Errors.push(new ValidationErrorInfo(
    			"AccruedAmount",
    			"Accrued amount must be greater than or equal to zero.",
    			this.AccruedAmount,
    			ValidationErrorType.Failure
    		));
    	}
    	if (this.RemittedAmount != null && this.RemittedAmount < 0) {
    		result.Errors.push(new ValidationErrorInfo(
    			"RemittedAmount",
    			"Remitted amount must be greater than or equal to zero.",
    			this.RemittedAmount,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: CompanyID
    * * Display Name: Company
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ: Companies (vwCompanies.ID)
    * * Description: Company this liability belongs to.
    */
    get CompanyID(): string {
        return this.Get('CompanyID');
    }
    set CompanyID(value: string) {
        this.Set('CompanyID', value);
    }

    /**
    * * Field Name: TaxAuthorityID
    * * Display Name: Tax Authority
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Tax Authorities (vwTaxAuthorities.ID)
    * * Description: TaxAuthority owed.
    */
    get TaxAuthorityID(): string {
        return this.Get('TaxAuthorityID');
    }
    set TaxAuthorityID(value: string) {
        this.Set('TaxAuthorityID', value);
    }

    /**
    * * Field Name: TaxJurisdictionID
    * * Display Name: Tax Jurisdiction
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Tax Jurisdictions (vwTaxJurisdictions.ID)
    * * Description: TaxJurisdiction the liability is scoped to.
    */
    get TaxJurisdictionID(): string {
        return this.Get('TaxJurisdictionID');
    }
    set TaxJurisdictionID(value: string) {
        this.Set('TaxJurisdictionID', value);
    }

    /**
    * * Field Name: AccruedAmount
    * * Display Name: Accrued Amount
    * * SQL Data Type: decimal(18, 2)
    * * Default Value: 0
    * * Description: Total tax accrued during the period (in functional currency).
    */
    get AccruedAmount(): number {
        return this.Get('AccruedAmount');
    }
    set AccruedAmount(value: number) {
        this.Set('AccruedAmount', value);
    }

    /**
    * * Field Name: RemittedAmount
    * * Display Name: Remitted Amount
    * * SQL Data Type: decimal(18, 2)
    * * Default Value: 0
    * * Description: Total amount remitted against this liability so far.
    */
    get RemittedAmount(): number {
        return this.Get('RemittedAmount');
    }
    set RemittedAmount(value: number) {
        this.Set('RemittedAmount', value);
    }

    /**
    * * Field Name: Status
    * * Display Name: Status
    * * SQL Data Type: nvarchar(20)
    * * Default Value: Open
    * * Value List Type: List
    * * Possible Values 
    *   * Filed
    *   * Open
    *   * Paid
    *   * PartiallyPaid
    * * Description: Lifecycle: Open | Filed | Paid | PartiallyPaid.
    */
    get Status(): 'Filed' | 'Open' | 'Paid' | 'PartiallyPaid' {
        return this.Get('Status');
    }
    set Status(value: 'Filed' | 'Open' | 'Paid' | 'PartiallyPaid') {
        this.Set('Status', value);
    }

    /**
    * * Field Name: DueDate
    * * Display Name: Due Date
    * * SQL Data Type: date
    * * Description: Statutory due date for filing/remittance.
    */
    get DueDate(): Date | null {
        return this.Get('DueDate');
    }
    set DueDate(value: Date | null) {
        this.Set('DueDate', value);
    }

    /**
    * * Field Name: FilingFrequency
    * * Display Name: Filing Frequency
    * * SQL Data Type: nvarchar(20)
    * * Value List Type: List
    * * Possible Values 
    *   * Annual
    *   * Monthly
    *   * OnDemand
    *   * Quarterly
    *   * SemiAnnual
    * * Description: Filing cadence: Monthly | Quarterly | SemiAnnual | Annual | OnDemand.
    */
    get FilingFrequency(): 'Annual' | 'Monthly' | 'OnDemand' | 'Quarterly' | 'SemiAnnual' | null {
        return this.Get('FilingFrequency');
    }
    set FilingFrequency(value: 'Annual' | 'Monthly' | 'OnDemand' | 'Quarterly' | 'SemiAnnual' | null) {
        this.Set('FilingFrequency', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: Company
    * * Display Name: Company Name
    * * SQL Data Type: nvarchar(50)
    */
    get Company(): string | null {
        return this.Get('Company');
    }

    /**
    * * Field Name: TaxAuthority
    * * Display Name: Tax Authority Name
    * * SQL Data Type: nvarchar(200)
    */
    get TaxAuthority(): string | null {
        return this.Get('TaxAuthority');
    }

    /**
    * * Field Name: TaxJurisdiction
    * * Display Name: Tax Jurisdiction Name
    * * SQL Data Type: nvarchar(200)
    */
    get TaxJurisdiction(): string | null {
        return this.Get('TaxJurisdiction');
    }
}


/**
 * MJ_BizApps_Accounting: Tax Rates - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: TaxRate
 * * Base View: vwTaxRates
 * * @description Rate applicable to a jurisdiction × category × effective range. Populated manually for simple cases or auto-synced from Avalara/TaxJar (per BA-D19).
 * * Primary Key: ID
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Tax Rates')
export class mjBizAppsAccountingTaxRateEntity extends BaseEntity<mjBizAppsAccountingTaxRateEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Tax Rates record from the database
    * @param ID: string - primary key value to load the MJ_BizApps_Accounting: Tax Rates record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingTaxRateEntity
    * @method
    * @override
    */
    public async Load(ID: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'ID', Value: ID });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * Validate() method override for MJ_BizApps_Accounting: Tax Rates entity. This is an auto-generated method that invokes the generated validators for this entity for the following fields:
    * * Rate: The tax rate must be a decimal value between 0 and 1 (inclusive), representing a percentage from 0% to 100%.
    * * Table-Level: The effective end date must be on or after the effective start date, ensuring that the validity period of the tax rate is logical and valid.
    * @public
    * @method
    * @override
    */
    public override Validate(): ValidationResult {
        const result = super.Validate();
        this.ValidateRateRange(result);
        this.ValidateEffectiveToOnOrAfterEffectiveFrom(result);
        result.Success = result.Success && (result.Errors.length === 0);

        return result;
    }

    /**
    * The tax rate must be a decimal value between 0 and 1 (inclusive), representing a percentage from 0% to 100%.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateRateRange(result: ValidationResult) {
    	if (this.Rate != null && (this.Rate < 0 || this.Rate > 1)) {
    		result.Errors.push(new ValidationErrorInfo(
    			"Rate",
    			"The tax rate must be a value between 0 and 1 (inclusive).",
    			this.Rate,
    			ValidationErrorType.Failure
    		));
    	}
    }

    /**
    * The effective end date must be on or after the effective start date, ensuring that the validity period of the tax rate is logical and valid.
    * @param result - the ValidationResult object to add any errors or warnings to
    * @public
    * @method
    */
    public ValidateEffectiveToOnOrAfterEffectiveFrom(result: ValidationResult) {
    	// Check if EffectiveTo is provided before comparing
    	if (this.EffectiveTo != null && this.EffectiveFrom != null) {
    		if (this.EffectiveTo < this.EffectiveFrom) {
    			result.Errors.push(new ValidationErrorInfo(
    				"EffectiveTo",
    				"The effective end date (EffectiveTo) must be on or after the effective start date (EffectiveFrom).",
    				this.EffectiveTo,
    				ValidationErrorType.Failure
    			));
    		}
    	}
    }

    /**
    * * Field Name: ID
    * * Display Name: ID
    * * SQL Data Type: uniqueidentifier
    * * Default Value: newsequentialid()
    * * Description: Unique identifier.
    */
    get ID(): string {
        return this.Get('ID');
    }
    set ID(value: string) {
        this.Set('ID', value);
    }

    /**
    * * Field Name: TaxJurisdictionID
    * * Display Name: Tax Jurisdiction ID
    * * SQL Data Type: uniqueidentifier
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Tax Jurisdictions (vwTaxJurisdictions.ID)
    * * Description: Jurisdiction this rate applies to.
    */
    get TaxJurisdictionID(): string {
        return this.Get('TaxJurisdictionID');
    }
    set TaxJurisdictionID(value: string) {
        this.Set('TaxJurisdictionID', value);
    }

    /**
    * * Field Name: TaxCategory
    * * Display Name: Tax Category
    * * SQL Data Type: nvarchar(50)
    * * Related Entity/Foreign Key: MJ_BizApps_Accounting: Tax Categories (vwTaxCategories.Code)
    * * Description: Tax category code referencing TaxCategory.Code (e.g. Standard, Reduced, Zero, Exempt, OutOfScope, Publications, Groceries, DigitalGoods).
    */
    get TaxCategory(): string {
        return this.Get('TaxCategory');
    }
    set TaxCategory(value: string) {
        this.Set('TaxCategory', value);
    }

    /**
    * * Field Name: Rate
    * * Display Name: Rate
    * * SQL Data Type: decimal(9, 6)
    * * Description: Rate as a decimal fraction. 0.0825 = 8.25%.
    */
    get Rate(): number {
        return this.Get('Rate');
    }
    set Rate(value: number) {
        this.Set('Rate', value);
    }

    /**
    * * Field Name: EffectiveFrom
    * * Display Name: Effective From
    * * SQL Data Type: date
    * * Description: Earliest date this rate is effective.
    */
    get EffectiveFrom(): Date {
        return this.Get('EffectiveFrom');
    }
    set EffectiveFrom(value: Date) {
        this.Set('EffectiveFrom', value);
    }

    /**
    * * Field Name: EffectiveTo
    * * Display Name: Effective To
    * * SQL Data Type: date
    * * Description: Last date this rate is effective (NULL = open-ended).
    */
    get EffectiveTo(): Date | null {
        return this.Get('EffectiveTo');
    }
    set EffectiveTo(value: Date | null) {
        this.Set('EffectiveTo', value);
    }

    /**
    * * Field Name: Source
    * * Display Name: Source
    * * SQL Data Type: nvarchar(50)
    * * Default Value: Manual
    * * Description: Source of the rate: Avalara | TaxJar | Manual.
    */
    get Source(): string {
        return this.Get('Source');
    }
    set Source(value: string) {
        this.Set('Source', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }

    /**
    * * Field Name: TaxJurisdiction
    * * Display Name: Tax Jurisdiction
    * * SQL Data Type: nvarchar(200)
    */
    get TaxJurisdiction(): string | null {
        return this.Get('TaxJurisdiction');
    }
}


/**
 * MJ_BizApps_Accounting: Tax Categories - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: TaxCategory
 * * Base View: vwTaxCategories
 * * @description Lookup table of tax rate categories referenced by TaxRate.TaxCategory.
 * * Primary Key: Code
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: Tax Categories')
export class mjBizAppsAccountingTaxCategoryEntity extends BaseEntity<mjBizAppsAccountingTaxCategoryEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: Tax Categories record from the database
    * @param Code: string - primary key value to load the MJ_BizApps_Accounting: Tax Categories record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingTaxCategoryEntity
    * @method
    * @override
    */
    public async Load(Code: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'Code', Value: Code });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: Code
    * * Display Name: Code
    * * SQL Data Type: nvarchar(50)
    * * Description: Stable machine code (primary key) for the tax category.
    */
    get Code(): string {
        return this.Get('Code');
    }
    set Code(value: string) {
        this.Set('Code', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(100)
    * * Description: Human-readable display name for the tax category.
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(500)
    * * Description: Guidance on which goods or services qualify for this tax category.
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Is Active
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this tax category is active for new tax rate definitions.
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }
}


/**
 * MJ_BizApps_Accounting: External Accounting Systems - strongly typed entity sub-class
 * * Schema: __mj_BizAppsAccounting
 * * Base Table: ExternalAccountingSystem
 * * Base View: vwExternalAccountingSystems
 * * @description Lookup table of external ERP / accounting systems referenced by GLAccount.ExternalSystem and JournalEntryBatch.TargetSystem. At most one row may have IsDefault = 1.
 * * Primary Key: Code
 * @extends {BaseEntity}
 * @class
 * @public
 */
@RegisterClass(BaseEntity, 'MJ_BizApps_Accounting: External Accounting Systems')
export class mjBizAppsAccountingExternalAccountingSystemEntity extends BaseEntity<mjBizAppsAccountingExternalAccountingSystemEntityType> {
    /**
    * Loads the MJ_BizApps_Accounting: External Accounting Systems record from the database
    * @param Code: string - primary key value to load the MJ_BizApps_Accounting: External Accounting Systems record.
    * @param EntityRelationshipsToLoad - (optional) the relationships to load
    * @returns {Promise<boolean>} - true if successful, false otherwise
    * @public
    * @async
    * @memberof mjBizAppsAccountingExternalAccountingSystemEntity
    * @method
    * @override
    */
    public async Load(Code: string, EntityRelationshipsToLoad?: string[]) : Promise<boolean> {
        const compositeKey: CompositeKey = new CompositeKey();
        compositeKey.KeyValuePairs.push({ FieldName: 'Code', Value: Code });
        return await super.InnerLoad(compositeKey, EntityRelationshipsToLoad);
    }

    /**
    * * Field Name: Code
    * * Display Name: Code
    * * SQL Data Type: nvarchar(50)
    * * Description: Stable machine code (primary key) for the external accounting system.
    */
    get Code(): string {
        return this.Get('Code');
    }
    set Code(value: string) {
        this.Set('Code', value);
    }

    /**
    * * Field Name: Name
    * * Display Name: Name
    * * SQL Data Type: nvarchar(100)
    * * Description: Human-readable display name for the external accounting system.
    */
    get Name(): string {
        return this.Get('Name');
    }
    set Name(value: string) {
        this.Set('Name', value);
    }

    /**
    * * Field Name: Description
    * * Display Name: Description
    * * SQL Data Type: nvarchar(500)
    * * Description: Details about the external accounting system integration.
    */
    get Description(): string | null {
        return this.Get('Description');
    }
    set Description(value: string | null) {
        this.Set('Description', value);
    }

    /**
    * * Field Name: IsDefault
    * * Display Name: Is Default
    * * SQL Data Type: bit
    * * Default Value: 0
    * * Description: Whether this system is the default target when an account has no explicit ExternalSystem set. At most one row may have IsDefault = 1.
    */
    get IsDefault(): boolean {
        return this.Get('IsDefault');
    }
    set IsDefault(value: boolean) {
        this.Set('IsDefault', value);
    }

    /**
    * * Field Name: IsActive
    * * Display Name: Is Active
    * * SQL Data Type: bit
    * * Default Value: 1
    * * Description: Whether this external accounting system is active.
    */
    get IsActive(): boolean {
        return this.Get('IsActive');
    }
    set IsActive(value: boolean) {
        this.Set('IsActive', value);
    }

    /**
    * * Field Name: __mj_CreatedAt
    * * Display Name: Created At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_CreatedAt(): Date {
        return this.Get('__mj_CreatedAt');
    }

    /**
    * * Field Name: __mj_UpdatedAt
    * * Display Name: Updated At
    * * SQL Data Type: datetimeoffset
    * * Default Value: getutcdate()
    */
    get __mj_UpdatedAt(): Date {
        return this.Get('__mj_UpdatedAt');
    }
}
