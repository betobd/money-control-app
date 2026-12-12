import type {
  CategoryUsage,
  LastUsedAccounts,
  MonthlyTransactionSummary,
  NormalizedTransactionListQuery,
  TransactionFilterOptions,
  TransactionListItem,
  TransactionListPage,
  TransactionRecord,
  TransactionUpdateRecord,
} from './transaction.types';

export interface TransactionRepository {
  create(transaction: TransactionRecord): Promise<void>;
  findById(id: string): Promise<TransactionListItem | null>;
  /** The account each kind of movement was last posted against. */
  findLastUsedAccounts(): Promise<LastUsedAccounts>;
  /** Categories used most since `since`, most used first. */
  listCategoryUsage(type: 'expense' | 'income', since: string, limit: number): Promise<CategoryUsage[]>;
  hasAny(): Promise<boolean>;
  list(query: NormalizedTransactionListQuery): Promise<TransactionListPage>;
  listFilterOptions(): Promise<TransactionFilterOptions>;
  recent(limit: number): Promise<TransactionListItem[]>;
  summarizeMonth(month: string): Promise<MonthlyTransactionSummary>;
  hasPostedRefunds(id: string): Promise<boolean>;
  updatePosted(id: string, transaction: TransactionUpdateRecord): Promise<boolean>;
  voidPosted(id: string, updatedAt: string): Promise<boolean>;
}
