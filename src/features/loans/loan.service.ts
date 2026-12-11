/**
 * Loans: a `loan` account (negative balance while there is debt) with metadata.
 *
 * The balance moves three ways, and only these three:
 *   - a cuota — an expense from the paying account whose principal part repays the
 *     loan (the whole amount counts as the month's expense);
 *   - an abono — a plain transfer into the loan (not an expense);
 *   - a statement adjustment — a non-cash difference read from the bank statement,
 *     such as UVR indexation (neither income nor expense).
 * See docs/decisions/0010-assets-and-loans.md.
 */
import type { AccountRepository } from '@/features/accounts/account.repository';
import type { Account, AccountWithBalance } from '@/features/accounts/account.types';
import type { CategoryRepository } from '@/features/categories/category.repository';
import { isSupportedCurrency } from '@/features/currency/currency';
import { notifyFinancialDataChanged, type FinancialDataChange } from '@/features/transactions/financial-data-events';
import { bogotaToday, isValidCalendarDate } from '@/features/transactions/transaction-date';
import { isTransactionValidationError, type TransactionService } from '@/features/transactions/transaction.service';
import type { TransactionRecord, TransactionValidationErrors } from '@/features/transactions/transaction.types';
import {
  defaultPremiumCheck,
  requirePremium,
  type PremiumCheck,
} from '@/features/premium/premium-guard';
import { getMessages } from '@/i18n/messages';
import type { LoanMetadataWithAsset, LoanRepository } from './loan.repository';
import type {
  LoanActionErrorCode,
  LoanActivityItem,
  LoanBalanceAdjustment,
  LoanExtraPaymentInput,
  LoanInput,
  LoanPaymentInput,
  LoanPaymentValidationErrors,
  LoanStatementInput,
  LoanStatementValidationErrors,
  LoanValidationErrors,
  LoanView,
  NewLoanRecords,
} from './loan.types';

const MAX_NOTE_LENGTH = 200;

export class LoanValidationError extends Error {
  readonly isLoanValidationError = true;

  constructor(public readonly fields: LoanValidationErrors) {
    super('Loan validation failed.');
  }
}

export function isLoanValidationError(value: unknown): value is LoanValidationError {
  return value instanceof Error && (value as LoanValidationError).isLoanValidationError === true;
}

export class LoanPaymentValidationError extends Error {
  readonly isLoanPaymentValidationError = true;

  constructor(public readonly fields: LoanPaymentValidationErrors) {
    super('Loan payment validation failed.');
  }
}

export function isLoanPaymentValidationError(value: unknown): value is LoanPaymentValidationError {
  return value instanceof Error && (value as LoanPaymentValidationError).isLoanPaymentValidationError === true;
}

export class LoanStatementValidationError extends Error {
  readonly isLoanStatementValidationError = true;

  constructor(public readonly fields: LoanStatementValidationErrors) {
    super('Loan statement validation failed.');
  }
}

export function isLoanStatementValidationError(value: unknown): value is LoanStatementValidationError {
  return value instanceof Error && (value as LoanStatementValidationError).isLoanStatementValidationError === true;
}

export class LoanActionError extends Error {
  readonly isLoanActionError = true;

  constructor(
    public readonly code: LoanActionErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export function isLoanActionError(value: unknown): value is LoanActionError {
  return value instanceof Error && (value as LoanActionError).isLoanActionError === true;
}

function trimOrNull(value: string | null): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeName(name: string): string {
  return name.trim().toLocaleLowerCase('es-CO');
}

/** Outstanding debt from a loan balance: positive, and 0 once the loan is repaid. */
export function loanDebt(balance: number): number {
  return balance < 0 ? -balance : 0;
}

/**
 * The next due date on or after `today` for a payment day. A day past the end of a
 * short month falls on its last day (31 → 30 Apr, 28/29 Feb), like card cycles.
 */
export function nextLoanPaymentDate(paymentDay: number, today: string): string {
  const [year, month, day] = today.split('-').map(Number);
  const clamp = (y: number, m: number) => {
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const dueDay = Math.min(paymentDay, last);
    return `${y}-${String(m).padStart(2, '0')}-${String(dueDay).padStart(2, '0')}`;
  };
  const thisMonth = clamp(year, month);
  if (Number(thisMonth.slice(8, 10)) >= day) return thisMonth;
  return month === 12 ? clamp(year + 1, 1) : clamp(year, month + 1);
}

/** Field-level validation that needs no database. */
export function validateLoanInput(input: LoanInput): LoanValidationErrors {
  const t = getMessages().loans.validation;
  const errors: LoanValidationErrors = {};
  if (!input.name.trim()) errors.name = t.nameRequired;
  if (!isSupportedCurrency(input.currency)) errors.currency = t.currencyUnsupported;
  if (!Number.isSafeInteger(input.currentDebtMinor) || input.currentDebtMinor < 0) {
    errors.currentDebt = t.debtInvalid;
  }
  if (input.monthlyPaymentMinor !== null
    && (!Number.isSafeInteger(input.monthlyPaymentMinor) || input.monthlyPaymentMinor <= 0)) {
    errors.monthlyPayment = t.monthlyPaymentInvalid;
  }
  if (input.paymentDay !== null
    && (!Number.isInteger(input.paymentDay) || input.paymentDay < 1 || input.paymentDay > 31)) {
    errors.paymentDay = t.paymentDayInvalid;
  }
  return errors;
}

type LoanServiceOptions = {
  createId: () => string;
  now?: () => string;
  today?: () => string;
  notifyChanged?: (change: FinancialDataChange) => void;
  isPremium?: PremiumCheck;
};

export class LoanService {
  private readonly createId: () => string;
  private readonly now: () => string;
  private readonly today: () => string;
  private readonly notifyChanged: (change: FinancialDataChange) => void;
  private readonly isPremium: PremiumCheck;

  constructor(
    private readonly accounts: AccountRepository,
    private readonly loans: LoanRepository,
    private readonly categories: CategoryRepository,
    private readonly transactions: TransactionService,
    options: LoanServiceOptions,
  ) {
    this.createId = options.createId;
    this.now = options.now ?? (() => new Date().toISOString());
    this.today = options.today ?? (() => bogotaToday());
    this.notifyChanged = options.notifyChanged ?? notifyFinancialDataChanged;
    this.isPremium = options.isPremium ?? defaultPremiumCheck;
  }

  async list(includeArchived = false): Promise<LoanView[]> {
    const [allAccounts, metadata] = await Promise.all([this.accounts.list(true), this.loans.listMetadata()]);
    const byId = new Map(metadata.map((row) => [row.accountId, row]));
    const today = this.today();
    return allAccounts
      .filter((account) => account.type === 'loan' && (includeArchived || !account.isArchived))
      .flatMap((account) => {
        const row = byId.get(account.id);
        return row ? [this.toView(account, row, today)] : [];
      });
  }

  async get(accountId: string): Promise<LoanView | null> {
    const [allAccounts, metadata] = await Promise.all([this.accounts.list(true), this.loans.findMetadata(accountId)]);
    const account = allAccounts.find((candidate) => candidate.id === accountId);
    if (!account || account.type !== 'loan' || !metadata) return null;
    return this.toView(account, metadata, this.today());
  }

  listActivity(accountId: string): Promise<LoanActivityItem[]> {
    return this.loans.listActivity(accountId);
  }

  /**
   * Validates a new loan and builds its records without saving them, so an asset
   * can be created together with its loan in one database transaction.
   */
  async prepare(input: LoanInput): Promise<NewLoanRecords> {
    requirePremium('assetsAndLoans', this.isPremium);
    const normalized = { ...input, name: input.name.trim() };
    await this.validate(normalized);
    const timestamp = this.now();
    const account: Account = {
      id: this.createId(),
      name: normalized.name,
      type: 'loan',
      currency: normalized.currency,
      openingBalance: -normalized.currentDebtMinor,
      creditLimit: null,
      statementClosingDay: null,
      paymentDueDay: null,
      isArchived: false,
      archivedAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    return {
      account,
      metadata: {
        accountId: account.id,
        assetId: normalized.assetId,
        monthlyPaymentMinor: normalized.monthlyPaymentMinor,
        paymentDay: normalized.paymentDay,
        paymentCategoryId: normalized.paymentCategoryId,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    };
  }

  async create(input: LoanInput): Promise<NewLoanRecords> {
    const records = await this.prepare(input);
    await this.loans.createLoan(records);
    this.notifyChanged({ kind: 'account', operation: 'create', accountId: records.account.id });
    return records;
  }

  async update(accountId: string, input: LoanInput): Promise<void> {
    const current = await this.requireLoan(accountId);
    const normalized = { ...input, name: input.name.trim() };
    const errors = await this.collectErrors(normalized, accountId);

    const t = getMessages().loans.validation;
    const openingBalance = -normalized.currentDebtMinor;
    const hasActivity = await this.accounts.hasPostedTransactions(accountId);
    if (hasActivity && openingBalance !== current.account.openingBalance) {
      errors.currentDebt = t.debtLocked;
    }
    if (normalized.currency !== current.account.currency) {
      const eligibility = await this.accounts.getDeletionEligibility(accountId);
      if (eligibility.hasFinancialReferences) errors.currency = t.currencyLocked;
    }
    if (Object.keys(errors).length > 0) throw new LoanValidationError(errors);

    const timestamp = this.now();
    await this.loans.updateLoan(
      accountId,
      { name: normalized.name, currency: normalized.currency, openingBalance, updatedAt: timestamp },
      {
        assetId: normalized.assetId,
        monthlyPaymentMinor: normalized.monthlyPaymentMinor,
        paymentDay: normalized.paymentDay,
        paymentCategoryId: normalized.paymentCategoryId,
        updatedAt: timestamp,
      },
    );
    this.notifyChanged({ kind: 'account', operation: 'update', accountId });
  }

  /** Links a loan to an asset, or unlinks it with `null`. Never touches the debt. */
  async setAsset(accountId: string, assetId: string | null): Promise<void> {
    await this.requireLoan(accountId);
    if (assetId !== null && !(await this.loans.assetExists(assetId))) {
      throw new LoanValidationError({ assetId: getMessages().loans.validation.assetNotFound });
    }
    await this.loans.setAsset(accountId, assetId, this.now());
    this.notifyChanged({ kind: 'account', operation: 'update', accountId });
  }

  /** Records a cuota. The whole amount is an expense; the principal repays the loan. */
  async recordPayment(input: LoanPaymentInput): Promise<TransactionRecord> {
    requirePremium('assetsAndLoans', this.isPremium);
    const t = getMessages().loans.payment;
    const loan = await this.requireActiveLoan(input.loanAccountId);
    const errors: LoanPaymentValidationErrors = {};
    const source = input.sourceAccountId ? await this.accounts.findById(input.sourceAccountId) : null;
    if (source && source.currency !== loan.account.currency) errors.sourceAccountId = t.currencyMismatch;
    if (input.sourceAccountId === loan.account.id) errors.sourceAccountId = t.sourceIsLoan;
    if (!Number.isSafeInteger(input.principalMinor) || input.principalMinor < 0) {
      errors.principal = t.principalInvalid;
    } else if (Number.isSafeInteger(input.amountMinor) && input.principalMinor > input.amountMinor) {
      errors.principal = t.principalExceedsPayment;
    } else if (input.principalMinor > loan.debtMinor) {
      errors.principal = t.principalExceedsDebt;
    }
    if (input.note && input.note.trim().length > MAX_NOTE_LENGTH) errors.note = t.noteTooLong;

    if (Object.keys(errors).length > 0) throw new LoanPaymentValidationError(errors);

    try {
      // The shared expense path validates the account, category, date, amount and
      // exchange rate; the persistence hook adds the loan fields to the same row.
      return await this.transactions.create(
        this.paymentTransactionInput(input),
        (transaction) => this.loans.createPayment({
          ...transaction,
          loanAccountId: loan.account.id,
          loanPrincipalMinor: input.principalMinor,
        }),
      );
    } catch (cause) {
      if (isTransactionValidationError(cause)) throw new LoanPaymentValidationError(this.mapTransactionErrors(cause.fields));
      throw cause;
    }
  }

  /** Records an abono: a transfer into the loan, which is not an expense. */
  async recordExtraPayment(input: LoanExtraPaymentInput): Promise<TransactionRecord> {
    requirePremium('assetsAndLoans', this.isPremium);
    const t = getMessages().loans.payment;
    const loan = await this.requireActiveLoan(input.loanAccountId);
    const source = input.sourceAccountId ? await this.accounts.findById(input.sourceAccountId) : null;
    const errors: LoanPaymentValidationErrors = {};
    if (source && source.currency !== loan.account.currency) errors.sourceAccountId = t.currencyMismatch;
    if (Number.isSafeInteger(input.amountMinor) && input.amountMinor > loan.debtMinor) errors.amount = t.extraExceedsDebt;
    if (Object.keys(errors).length > 0) throw new LoanPaymentValidationError(errors);
    try {
      return await this.transactions.create({
        type: 'transfer',
        amount: input.amountMinor,
        accountId: input.sourceAccountId,
        destinationAccountId: loan.account.id,
        categoryId: null,
        transactionDate: input.transactionDate,
        note: input.note,
      });
    } catch (cause) {
      if (isTransactionValidationError(cause)) throw new LoanPaymentValidationError(this.mapTransactionErrors(cause.fields));
      throw cause;
    }
  }

  /**
   * Brings the loan in line with its statement. The difference is recorded as a
   * non-cash adjustment: it changes the debt and net worth, never income or expenses.
   */
  async updateFromStatement(input: LoanStatementInput): Promise<LoanBalanceAdjustment> {
    requirePremium('assetsAndLoans', this.isPremium);
    const t = getMessages().loans.statement;
    const loan = await this.requireActiveLoan(input.loanAccountId);
    const errors: LoanStatementValidationErrors = {};
    if (!isValidCalendarDate(input.adjustmentDate)) errors.adjustmentDate = t.dateInvalid;
    if (!Number.isSafeInteger(input.statementBalanceMinor) || input.statementBalanceMinor < 0) {
      errors.statementBalance = t.balanceInvalid;
    }
    const note = trimOrNull(input.note);
    if (note && note.length > MAX_NOTE_LENGTH) errors.note = t.noteTooLong;
    if (Object.keys(errors).length > 0) throw new LoanStatementValidationError(errors);

    const amountMinor = -input.statementBalanceMinor - loan.account.balance;
    if (amountMinor === 0) throw new LoanStatementValidationError({ statementBalance: t.alreadyMatches });
    if (!Number.isSafeInteger(amountMinor)) throw new LoanStatementValidationError({ statementBalance: t.balanceInvalid });

    const timestamp = this.now();
    const adjustment: LoanBalanceAdjustment = {
      id: this.createId(),
      accountId: loan.account.id,
      adjustmentDate: input.adjustmentDate,
      amountMinor,
      statementBalanceMinor: input.statementBalanceMinor,
      note,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    await this.loans.createAdjustment(adjustment);
    this.notifyChanged({ kind: 'account', operation: 'update', accountId: loan.account.id });
    return adjustment;
  }

  async deleteAdjustment(id: string): Promise<void> {
    const adjustment = await this.loans.findAdjustment(id);
    if (!adjustment) {
      throw new LoanActionError('adjustment_not_found', getMessages().loans.errors.adjustmentNotFound);
    }
    await this.loans.deleteAdjustment(id);
    this.notifyChanged({ kind: 'account', operation: 'update', accountId: adjustment.accountId });
  }

  private paymentTransactionInput(input: LoanPaymentInput) {
    return {
      type: 'expense' as const,
      amount: input.amountMinor,
      accountId: input.sourceAccountId,
      categoryId: input.categoryId,
      transactionDate: input.transactionDate,
      note: input.note,
      exchangeRate: input.exchangeRate ?? null,
    };
  }

  private mapTransactionErrors(fields: TransactionValidationErrors): LoanPaymentValidationErrors {
    return {
      ...(fields.accountId ? { sourceAccountId: fields.accountId } : {}),
      ...(fields.amount ? { amount: fields.amount } : {}),
      ...(fields.categoryId || fields.subcategoryId ? { categoryId: fields.categoryId ?? fields.subcategoryId } : {}),
      ...(fields.transactionDate ? { transactionDate: fields.transactionDate } : {}),
      ...(fields.note ? { note: fields.note } : {}),
      ...(fields.exchangeRate || fields.currency ? { exchangeRate: fields.exchangeRate ?? fields.currency } : {}),
    };
  }

  private async validate(input: LoanInput, excludingId?: string): Promise<void> {
    const errors = await this.collectErrors(input, excludingId);
    if (Object.keys(errors).length > 0) throw new LoanValidationError(errors);
  }

  private async collectErrors(input: LoanInput, excludingId?: string): Promise<LoanValidationErrors> {
    const t = getMessages().loans.validation;
    const errors = validateLoanInput(input);
    if (!errors.name && await this.accounts.findActiveByNormalizedName(normalizeName(input.name), excludingId)) {
      errors.name = t.nameTaken;
    }
    if (input.paymentCategoryId !== null) {
      const category = await this.categories.findById(input.paymentCategoryId);
      if (!category || category.type !== 'expense' || category.isArchived) errors.paymentCategoryId = t.categoryInvalid;
    }
    if (input.assetId !== null && !(await this.loans.assetExists(input.assetId))) {
      errors.assetId = t.assetNotFound;
    }
    return errors;
  }

  private toView(account: AccountWithBalance, metadata: LoanMetadataWithAsset, today: string): LoanView {
    const { assetName, ...rest } = metadata;
    return {
      account,
      metadata: rest,
      debtMinor: loanDebt(account.balance),
      assetName,
      nextPaymentDate: metadata.paymentDay === null ? null : nextLoanPaymentDate(metadata.paymentDay, today),
    };
  }

  private async requireLoan(accountId: string): Promise<LoanView> {
    const loan = await this.get(accountId);
    if (!loan) throw new LoanActionError('loan_not_found', getMessages().loans.errors.notFound);
    return loan;
  }

  private async requireActiveLoan(accountId: string): Promise<LoanView> {
    const loan = await this.requireLoan(accountId);
    if (loan.account.isArchived) throw new LoanActionError('loan_archived', getMessages().loans.errors.archived);
    return loan;
  }
}
