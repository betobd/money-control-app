import type { Account } from '@/features/accounts/account.types';
import type { TransactionRecord } from '@/features/transactions/transaction.types';
import type { LoanActivityItem, LoanBalanceAdjustment, LoanMetadata, NewLoanRecords } from './loan.types';

export type LoanMetadataWithAsset = LoanMetadata & { assetName: string | null };

export type LoanAccountUpdate = Pick<Account, 'name' | 'currency' | 'openingBalance' | 'updatedAt'>;

export type LoanMetadataUpdate = Pick<
  LoanMetadata,
  'assetId' | 'monthlyPaymentMinor' | 'paymentDay' | 'paymentCategoryId' | 'updatedAt'
>;

export interface LoanRepository {
  createLoan(records: NewLoanRecords): Promise<void>;
  updateLoan(accountId: string, account: LoanAccountUpdate, metadata: LoanMetadataUpdate): Promise<void>;
  findMetadata(accountId: string): Promise<LoanMetadataWithAsset | null>;
  listMetadata(): Promise<LoanMetadataWithAsset[]>;
  assetExists(assetId: string): Promise<boolean>;
  setAsset(accountId: string, assetId: string | null, updatedAt: string): Promise<void>;
  /** Inserts a transaction that carries loan-payment fields. */
  createPayment(transaction: TransactionRecord): Promise<void>;
  listActivity(accountId: string): Promise<LoanActivityItem[]>;
  createAdjustment(adjustment: LoanBalanceAdjustment): Promise<void>;
  findAdjustment(id: string): Promise<LoanBalanceAdjustment | null>;
  deleteAdjustment(id: string): Promise<void>;
}
