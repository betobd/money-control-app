import type { Account, AccountWithBalance } from '@/features/accounts/account.types';
import type { CurrencyCode } from '@/features/currency/currency';
import type { ExchangeRateSnapshotInput, TransactionStatus } from '@/features/transactions/transaction.types';

/**
 * A loan is an account of type `loan` (balance negative while there is debt) plus
 * this 1:1 metadata. See docs/decisions/0010-assets-and-loans.md.
 */
export type LoanMetadata = {
  accountId: string;
  /** The asset this loan finances, if any. A loan belongs to at most one asset. */
  assetId: string | null;
  /** The usual cuota, prefilled on the payment form. */
  monthlyPaymentMinor: number | null;
  /** Day of month the cuota is due, 1-31. */
  paymentDay: number | null;
  /** Expense category every cuota is recorded under by default. */
  paymentCategoryId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type LoanInput = {
  name: string;
  currency: CurrencyCode;
  /** What is owed today, positive. Stored as a negative opening balance. */
  currentDebtMinor: number;
  monthlyPaymentMinor: number | null;
  paymentDay: number | null;
  paymentCategoryId: string | null;
  assetId: string | null;
};

export type LoanField =
  | 'name'
  | 'currency'
  | 'currentDebt'
  | 'monthlyPayment'
  | 'paymentDay'
  | 'paymentCategoryId'
  | 'assetId';

export type LoanValidationErrors = Partial<Record<LoanField, string>>;

/** A loan as the Accounts overview and the loan screen show it. */
export type LoanView = {
  account: AccountWithBalance;
  metadata: LoanMetadata;
  /** Outstanding debt, positive; 0 once paid off (never negative). */
  debtMinor: number;
  assetName: string | null;
  /** Next due date on or after today, when a payment day is set. */
  nextPaymentDate: string | null;
};

/** Records created together when a loan is added (on its own or with an asset). */
export type NewLoanRecords = {
  account: Account;
  metadata: LoanMetadata;
};

/** A cuota: the whole amount is an expense, `principalMinor` of it repays the loan. */
export type LoanPaymentInput = {
  loanAccountId: string;
  sourceAccountId: string;
  transactionDate: string;
  amountMinor: number;
  principalMinor: number;
  categoryId: string;
  note: string | null;
  /** Required when the loan's currency is not the base currency. */
  exchangeRate?: ExchangeRateSnapshotInput | null;
};

export type LoanPaymentField =
  | 'sourceAccountId'
  | 'transactionDate'
  | 'amount'
  | 'principal'
  | 'categoryId'
  | 'note'
  | 'exchangeRate';

export type LoanPaymentValidationErrors = Partial<Record<LoanPaymentField, string>>;

/** An extra payment (abono): a transfer to the loan, not an expense. */
export type LoanExtraPaymentInput = {
  loanAccountId: string;
  sourceAccountId: string;
  transactionDate: string;
  amountMinor: number;
  note: string | null;
};

/** The debt a statement shows; the difference from the app is recorded as an adjustment. */
export type LoanStatementInput = {
  loanAccountId: string;
  adjustmentDate: string;
  statementBalanceMinor: number;
  note: string | null;
};

export type LoanStatementField = 'adjustmentDate' | 'statementBalance' | 'note';

export type LoanStatementValidationErrors = Partial<Record<LoanStatementField, string>>;

export type LoanBalanceAdjustment = {
  id: string;
  accountId: string;
  adjustmentDate: string;
  /** Signed like the balance: negative adds debt, positive removes it. */
  amountMinor: number;
  statementBalanceMinor: number;
  note: string | null;
  createdAt: string;
  updatedAt: string;
};

export type LoanActivityItem =
  | {
      kind: 'payment';
      id: string;
      date: string;
      createdAt: string;
      status: TransactionStatus;
      amountMinor: number;
      principalMinor: number;
      interestMinor: number;
      sourceAccountName: string;
      categoryName: string | null;
      note: string | null;
    }
  | {
      kind: 'extra_payment';
      id: string;
      date: string;
      createdAt: string;
      status: TransactionStatus;
      /** Amount received by the loan, in the loan's currency. */
      amountMinor: number;
      sourceAccountName: string;
      note: string | null;
    }
  | {
      kind: 'adjustment';
      id: string;
      date: string;
      createdAt: string;
      amountMinor: number;
      statementBalanceMinor: number;
      note: string | null;
    };

export type LoanActionErrorCode =
  | 'loan_not_found'
  | 'loan_archived'
  | 'adjustment_not_found';
