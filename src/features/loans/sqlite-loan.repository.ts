import { and, desc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';

import { database } from '@/database/client';
import { accounts, assets, categories, loanAccounts, loanBalanceAdjustments, transactions } from '@/database/schema';
import type { TransactionRecord, TransactionStatus } from '@/features/transactions/transaction.types';
import type {
  LoanAccountUpdate,
  LoanMetadataUpdate,
  LoanMetadataWithAsset,
  LoanRepository,
} from './loan.repository';
import type { LoanActivityItem, LoanBalanceAdjustment, NewLoanRecords } from './loan.types';

const sourceAccounts = alias(accounts, 'source_accounts');

const metadataSelection = {
  accountId: loanAccounts.accountId,
  assetId: loanAccounts.assetId,
  monthlyPaymentMinor: loanAccounts.monthlyPaymentMinor,
  paymentDay: loanAccounts.paymentDay,
  paymentCategoryId: loanAccounts.paymentCategoryId,
  createdAt: loanAccounts.createdAt,
  updatedAt: loanAccounts.updatedAt,
  assetName: assets.name,
};

export class SQLiteLoanRepository implements LoanRepository {
  async createLoan({ account, metadata }: NewLoanRecords): Promise<void> {
    await database.transaction(async (tx) => {
      await tx.insert(accounts).values(account);
      await tx.insert(loanAccounts).values(metadata);
    });
  }

  async updateLoan(accountId: string, account: LoanAccountUpdate, metadata: LoanMetadataUpdate): Promise<void> {
    await database.transaction(async (tx) => {
      await tx
        .update(accounts)
        .set({ name: account.name, currency: account.currency, openingBalance: account.openingBalance, updatedAt: account.updatedAt })
        .where(eq(accounts.id, accountId));
      await tx
        .update(loanAccounts)
        .set({
          assetId: metadata.assetId,
          monthlyPaymentMinor: metadata.monthlyPaymentMinor,
          paymentDay: metadata.paymentDay,
          paymentCategoryId: metadata.paymentCategoryId,
          updatedAt: metadata.updatedAt,
        })
        .where(eq(loanAccounts.accountId, accountId));
    });
  }

  async findMetadata(accountId: string): Promise<LoanMetadataWithAsset | null> {
    const [row] = await database
      .select(metadataSelection)
      .from(loanAccounts)
      .leftJoin(assets, eq(assets.id, loanAccounts.assetId))
      .where(eq(loanAccounts.accountId, accountId))
      .limit(1);
    return row ?? null;
  }

  async listMetadata(): Promise<LoanMetadataWithAsset[]> {
    return database
      .select(metadataSelection)
      .from(loanAccounts)
      .leftJoin(assets, eq(assets.id, loanAccounts.assetId));
  }

  async assetExists(assetId: string): Promise<boolean> {
    const [row] = await database.select({ id: assets.id }).from(assets).where(eq(assets.id, assetId)).limit(1);
    return Boolean(row);
  }

  async setAsset(accountId: string, assetId: string | null, updatedAt: string): Promise<void> {
    await database.update(loanAccounts).set({ assetId, updatedAt }).where(eq(loanAccounts.accountId, accountId));
  }

  async createPayment(transaction: TransactionRecord): Promise<void> {
    await database.insert(transactions).values(transaction);
  }

  async listActivity(accountId: string): Promise<LoanActivityItem[]> {
    const [paymentRows, extraRows, adjustmentRows] = await Promise.all([
      database
        .select({
          id: transactions.id,
          date: transactions.transactionDate,
          createdAt: transactions.createdAt,
          status: transactions.status,
          amount: transactions.amount,
          principal: transactions.loanPrincipalMinor,
          sourceAccountName: sourceAccounts.name,
          categoryName: categories.name,
          note: transactions.note,
        })
        .from(transactions)
        .innerJoin(sourceAccounts, eq(sourceAccounts.id, transactions.accountId))
        .leftJoin(categories, eq(categories.id, transactions.categoryId))
        .where(eq(transactions.loanAccountId, accountId)),
      database
        .select({
          id: transactions.id,
          date: transactions.transactionDate,
          createdAt: transactions.createdAt,
          status: transactions.status,
          amount: transactions.amount,
          destinationAmount: transactions.destinationAmountMinor,
          sourceAccountName: sourceAccounts.name,
          note: transactions.note,
        })
        .from(transactions)
        .innerJoin(sourceAccounts, eq(sourceAccounts.id, transactions.accountId))
        .where(and(eq(transactions.type, 'transfer'), eq(transactions.destinationAccountId, accountId))),
      database
        .select()
        .from(loanBalanceAdjustments)
        .where(eq(loanBalanceAdjustments.accountId, accountId))
        .orderBy(desc(loanBalanceAdjustments.adjustmentDate)),
    ]);

    const items: LoanActivityItem[] = [
      ...paymentRows.map((row): LoanActivityItem => {
        const principal = row.principal ?? 0;
        return {
          kind: 'payment',
          id: row.id,
          date: row.date,
          createdAt: row.createdAt,
          status: row.status as TransactionStatus,
          amountMinor: row.amount,
          principalMinor: principal,
          interestMinor: row.amount - principal,
          sourceAccountName: row.sourceAccountName,
          categoryName: row.categoryName,
          note: row.note,
        };
      }),
      ...extraRows.map((row): LoanActivityItem => ({
        kind: 'extra_payment',
        id: row.id,
        date: row.date,
        createdAt: row.createdAt,
        status: row.status as TransactionStatus,
        amountMinor: row.destinationAmount ?? row.amount,
        sourceAccountName: row.sourceAccountName,
        note: row.note,
      })),
      ...adjustmentRows.map((row): LoanActivityItem => ({
        kind: 'adjustment',
        id: row.id,
        date: row.adjustmentDate,
        createdAt: row.createdAt,
        amountMinor: row.amountMinor,
        statementBalanceMinor: row.statementBalanceMinor,
        note: row.note,
      })),
    ];
    return items.sort((left, right) =>
      right.date.localeCompare(left.date) || right.createdAt.localeCompare(left.createdAt));
  }

  async createAdjustment(adjustment: LoanBalanceAdjustment): Promise<void> {
    await database.insert(loanBalanceAdjustments).values(adjustment);
  }

  async findAdjustment(id: string): Promise<LoanBalanceAdjustment | null> {
    const row = await database.query.loanBalanceAdjustments.findFirst({ where: eq(loanBalanceAdjustments.id, id) });
    return row ?? null;
  }

  async deleteAdjustment(id: string): Promise<void> {
    await database.delete(loanBalanceAdjustments).where(eq(loanBalanceAdjustments.id, id));
  }
}
