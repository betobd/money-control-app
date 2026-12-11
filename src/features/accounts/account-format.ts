import { formatMoneyWithSymbol } from '@/features/currency/currency';
import { getBaseCurrency } from '@/features/settings/base-currency';
import { getMessages } from '@/i18n/messages';
import type { AccountType } from './account.types';

// Getters read the active catalog each time a label is shown, so the language is
// never frozen at import time.
export const accountTypeLabels: Record<AccountType, string> = {
  get checking() { return getMessages().accounts.types.checking; },
  get savings() { return getMessages().accounts.types.savings; },
  get cash() { return getMessages().accounts.types.cash; },
  get credit_card() { return getMessages().accounts.types.creditCard; },
  get investment() { return getMessages().accounts.types.investment; },
  get loan() { return getMessages().accounts.types.loan; },
  get other() { return getMessages().accounts.types.other; },
};

/**
 * A consolidated amount (always minor units of the base currency) with its
 * symbol.
 *
 * Kept as a named helper because these call sites — Home, Budgets, Reports —
 * never deal with a foreign currency: everything they show is already converted.
 * Formatting itself belongs to the currency module; this was `formatCop` until
 * the base currency became configurable, and hardcoding the peso's grouping and
 * zero decimals here showed USD 13.00 as $1.300.
 */
export function formatBase(amount: number): string {
  return formatMoneyWithSymbol(amount, getBaseCurrency());
}
