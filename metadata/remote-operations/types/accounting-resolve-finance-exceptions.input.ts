/** One exception to auto-close when its owning detector confirms the underlying cause is fixed (golive #356). */
export interface AccountingFinanceExceptionToResolve {
    /** Exception type code (matches FinanceExceptionType.Code). */
    TypeCode: string;
    /** The detector's dedupe key for this occurrence. */
    DedupeKey: string;
    /** Required note naming the condition that cleared (recorded in ReviewNote). */
    Note: string;
}

/** Input for `Accounting.ResolveFinanceExceptions`. */
export interface AccountingResolveFinanceExceptionsInput {
    Resolutions: AccountingFinanceExceptionToResolve[];
}
