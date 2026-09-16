import { randomUUID } from 'expo-crypto';

import { SQLiteAccountRepository } from '@/features/accounts/sqlite-account.repository';
import { SQLiteCategoryRepository } from '@/features/categories/sqlite-category.repository';
import { transactionService } from '@/features/transactions/transactions';
import { LoanService } from './loan.service';
import { SQLiteLoanRepository } from './sqlite-loan.repository';

export const loanService = new LoanService(
  new SQLiteAccountRepository(),
  new SQLiteLoanRepository(),
  new SQLiteCategoryRepository(),
  transactionService,
  { createId: randomUUID },
);

export * from './loan.types';
export {
  LoanActionError,
  LoanPaymentValidationError,
  LoanStatementValidationError,
  LoanValidationError,
  isLoanActionError,
  isLoanPaymentValidationError,
  isLoanStatementValidationError,
  isLoanValidationError,
  loanDebt,
  nextLoanPaymentDate,
  validateLoanInput,
} from './loan.service';
