import type { AccountWithBalance } from './account.types';

/**
 * The Accounts overview groups: money you hold, money you owe on cards, and loans.
 * Investment accounts are excluded — they are listed from the portfolio at their
 * current valuation, not their transaction-derived balance. Loans are grouped
 * apart so a mortgage never reads as a negative bank balance; the overview shows
 * them inside their asset or in their own section.
 */
export type AccountGroups = {
  /** Checking, savings, cash and other accounts. */
  banks: AccountWithBalance[];
  creditCards: AccountWithBalance[];
  loans: AccountWithBalance[];
};

/** Active, non-investment accounts split by group, keeping their order. */
export function groupActiveAccounts(accounts: readonly AccountWithBalance[]): AccountGroups {
  const groups: AccountGroups = { banks: [], creditCards: [], loans: [] };
  for (const account of accounts) {
    if (account.isArchived || account.type === 'investment') continue;
    if (account.type === 'credit_card') groups.creditCards.push(account);
    else if (account.type === 'loan') groups.loans.push(account);
    else groups.banks.push(account);
  }
  return groups;
}
