import type { CurrencyCode } from '@/features/currency/currency';

export const supportedTransactionTypes = ['expense', 'income', 'transfer', 'refund'] as const;

export type SupportedTransactionType = (typeof supportedTransactionTypes)[number];
export type CategorizedTransactionType = 'expense' | 'income';
export type TransactionStatus = 'posted' | 'voided';
export type TransactionDateRangePreset =
  | 'current-month'
  | 'previous-month'
  | 'last-30-days'
  | 'custom'
  | 'all-time';

export type ExchangeRateSnapshotSource =
  | 'frankfurter'
  | 'manual'
  | 'transfer_effective'
  | 'frankfurter_prefill';

/** Rate snapshot supplied with a foreign-currency transaction at record time. */
export type ExchangeRateSnapshotInput = {
  rateScaled: number;
  rateScale: number;
  /** The pair the rate describes, read as "1 base = rate quote". */
  baseCurrencyCode: CurrencyCode;
  quoteCurrencyCode: CurrencyCode;
  effectiveDate: string;
  source: ExchangeRateSnapshotSource;
};

type TransactionInputBase = {
  amount: number;
  /**
   * The native currency of `amount` (source currency for transfers). Optional: the
   * service derives it from the account when omitted, and the account is the source
   * of truth. Provide it only to assert an expected currency.
   */
  currency?: CurrencyCode;
  accountId: string;
  transactionDate: string;
  note: string | null;
  /** Required when the native currency is not the base currency (or for cross-currency transfers). */
  exchangeRate?: ExchangeRateSnapshotInput | null;
};

export type TransactionInput =
  | (TransactionInputBase & {
      type: CategorizedTransactionType;
      /**
       * The category, or the subcategory the user picked. When this names a
       * subcategory the service infers the parent, so a caller never has to send
       * both — see TransactionService.resolveCategorySelection.
       */
      categoryId: string;
      /** Optional leaf. Its parent must be `categoryId`; the service enforces that. */
      subcategoryId?: string | null;
      destinationAccountId?: null;
    })
  | (TransactionInputBase & {
      type: 'transfer';
      categoryId: null;
      subcategoryId?: null;
      destinationAccountId: string;
      /** Destination leg amount (destination currency minor units). Defaults to `amount` for same-currency. */
      destinationAmountMinor?: number;
      /** Destination currency. Derived from the destination account when omitted. */
      destinationCurrencyCode?: CurrencyCode;
    });

/** A transaction input with currency and transfer legs fully resolved by the service. */
export type ResolvedTransactionInput =
  | (Omit<TransactionInputBase, 'currency'> & {
      currency: CurrencyCode;
      type: CategorizedTransactionType;
      /** Always the top-level category, even when the user picked a subcategory. */
      categoryId: string;
      subcategoryId: string | null;
      destinationAccountId: null;
    })
  | (Omit<TransactionInputBase, 'currency'> & {
      currency: CurrencyCode;
      type: 'transfer';
      categoryId: null;
      subcategoryId: null;
      destinationAccountId: string;
      destinationAmountMinor: number;
      destinationCurrencyCode: CurrencyCode;
    });

type TransactionMetadata = {
  id: string;
  status: TransactionStatus;
  currency: CurrencyCode;
  createdAt: string;
  updatedAt: string;
};

/** Persisted currency snapshot columns shared by every transaction record. */
export type TransactionSnapshotFields = {
  /** Base-currency amount for income/expense/refund; null for transfers. */
  baseAmountMinor: number | null;
  /**
   * Which currency `baseAmountMinor` is in. Recorded per row rather than inferred
   * from the current setting, so a snapshot stays readable on its own.
   */
  baseCurrencyCode: CurrencyCode | null;
  exchangeRateScaled: number | null;
  exchangeRateScale: number | null;
  /** The pair `exchangeRateScaled` describes; both null when there is no rate. */
  exchangeRateBaseCode: CurrencyCode | null;
  exchangeRateQuoteCode: CurrencyCode | null;
  exchangeRateDate: string | null;
  exchangeRateSource: ExchangeRateSnapshotSource | null;
  /** Destination leg for transfers; null otherwise. */
  destinationAmountMinor: number | null;
  destinationCurrencyCode: CurrencyCode | null;
};

/**
 * A loan payment (cuota): an expense whose `loanPrincipalMinor` part also repays
 * `loanAccountId`. The whole amount is the expense; the principal lowers the debt.
 * Absent or null on every other row. Written only by the Loans flow.
 */
export type LoanPaymentFields = {
  loanAccountId?: string | null;
  loanPrincipalMinor?: number | null;
};

type RecordBase = Omit<TransactionInputBase, 'exchangeRate'> & TransactionMetadata & TransactionSnapshotFields & LoanPaymentFields;

export type TransactionRecord =
  | (RecordBase & {
      type: CategorizedTransactionType;
      /** Always the top-level category, so every category aggregate keeps working. */
      categoryId: string;
      subcategoryId: string | null;
      destinationAccountId: null;
      originalTransactionId: null;
    })
  | (RecordBase & {
      type: 'transfer';
      categoryId: null;
      subcategoryId: null;
      destinationAccountId: string;
      originalTransactionId: null;
    })
  | (RecordBase & {
      type: 'refund';
      categoryId: null;
      // Refunds carry no classification of their own; they inherit both levels
      // from the expense they refund.
      subcategoryId: null;
      destinationAccountId: null;
      originalTransactionId: string;
    });

export type TransactionUpdateRecord = {
  amount: number;
  currency: CurrencyCode;
  accountId: string;
  destinationAccountId: string | null;
  categoryId: string | null;
  subcategoryId: string | null;
  transactionDate: string;
  note: string | null;
  updatedAt: string;
} & TransactionSnapshotFields;

export type TransactionField =
  | 'type'
  | 'amount'
  | 'currency'
  | 'accountId'
  | 'destinationAccountId'
  | 'destinationAmount'
  | 'categoryId'
  | 'subcategoryId'
  | 'transactionDate'
  | 'note'
  | 'exchangeRate';

export type TransactionValidationErrors = Partial<Record<TransactionField, string>>;

export type TransactionListItem = TransactionRecord & {
  accountName: string;
  destinationAccountName: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  subcategoryName: string | null;
  originalTransactionDate: string | null;
  originalTransactionNote: string | null;
};

export type TransactionListCursor = Pick<
  TransactionRecord,
  'transactionDate' | 'createdAt' | 'id'
>;

export type TransactionListQuery = {
  search?: string;
  types?: SupportedTransactionType[];
  statuses?: TransactionStatus[];
  accountId?: string;
  categoryId?: string;
  originalTransactionId?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
  cursor?: TransactionListCursor;
};

export type NormalizedTransactionListQuery = Omit<TransactionListQuery, 'limit'> & {
  limit: number;
};

export type TransactionListPage = {
  items: TransactionListItem[];
  nextCursor: TransactionListCursor | null;
};

export type TransactionFilterAccount = {
  id: string;
  name: string;
  isArchived: boolean;
};

export type TransactionFilterCategory = TransactionFilterAccount & {
  type: CategorizedTransactionType;
  parentCategoryId: string | null;
};

export type TransactionFilterOptions = {
  accounts: TransactionFilterAccount[];
  categories: TransactionFilterCategory[];
};

export type TransactionListFilters = {
  type: SupportedTransactionType | null;
  status: TransactionStatus | null;
  accountId: string | null;
  categoryId: string | null;
  datePreset: TransactionDateRangePreset;
  customDateFrom: string;
  customDateTo: string;
};

export type TransactionSection = {
  id: string;
  label: string;
  transactions: TransactionListItem[];
};

export type MonthlyTransactionSummary = {
  income: number;
  grossExpenses: number;
  refunds: number;
  netExpenses: number;
  net: number;
};

/**
 * The account each kind of movement was last recorded against.
 *
 * The add-transaction form pre-selects these, because the account decides the
 * entry currency: without a pre-selection every single entry starts in the base
 * currency and has to be corrected. Derived from the ledger rather than stored as
 * a setting — the answer is already in the table, and one read cannot drift from
 * what the user actually did.
 *
 * A transfer carries both legs, so its two fields always come from the same row.
 */
export type LastUsedAccounts = {
  expense: string | null;
  income: string | null;
  transferSource: string | null;
  transferDestination: string | null;
};

/** Nothing recorded yet, or a read that found no posted movement. */
export const NO_LAST_USED_ACCOUNTS: LastUsedAccounts = {
  expense: null,
  income: null,
  transferSource: null,
  transferDestination: null,
};

/** How a category earned its place at the front of the add-transaction grid. */
export type CategoryUsage = {
  categoryId: string;
  uses: number;
};
