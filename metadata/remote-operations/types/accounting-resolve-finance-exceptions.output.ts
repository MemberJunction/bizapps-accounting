/** Per-item outcome from `Accounting.ResolveFinanceExceptions`. */
export interface AccountingResolveFinanceExceptionResult {
    Index: number;
    /** The matched exception ID, when one existed. */
    FinanceExceptionID?: string;
    /** True only when this call moved an Open exception to Corrected. */
    Closed: boolean;
    /** The exception's status after this call, or `'NotFound'` when no row matched. */
    Status: 'Corrected' | 'Reviewed' | 'NotFound';
}

/** Logical error from `Accounting.ResolveFinanceExceptions`. */
export interface AccountingResolveFinanceExceptionsError {
    Index?: number;
    Code: string;
    Message: string;
}

/** Output for `Accounting.ResolveFinanceExceptions`. */
export interface AccountingResolveFinanceExceptionsOutput {
    Success: boolean;
    Results: AccountingResolveFinanceExceptionResult[];
    Errors?: AccountingResolveFinanceExceptionsError[];
}
