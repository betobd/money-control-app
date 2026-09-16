import { useCallback, useState } from 'react';

import { toUserMessage } from '@/errors/user-error';
import { useFinancialDataRefresh } from '@/hooks/use-financial-data-refresh';
import { getMessages } from '@/i18n/messages';
import { loanService } from './loans';
import type { LoanActivityItem, LoanView } from './loan.types';

/**
 * One loan with its activity, refreshed on focus and whenever financial data
 * changes. `loan` is `undefined` before the first load and `null` when the id is
 * not a loan.
 */
export function useLoan(accountId: string, { withActivity = true }: { withActivity?: boolean } = {}) {
  const [loan, setLoan] = useState<LoanView | null>();
  const [activity, setActivity] = useState<LoanActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const [loaded, items] = await Promise.all([
        loanService.get(accountId),
        withActivity ? loanService.listActivity(accountId) : Promise.resolve([]),
      ]);
      setLoan(loaded);
      setActivity(items);
    } catch (cause) {
      setError(toUserMessage(cause, getMessages().loans.errors.load));
    } finally {
      setLoading(false);
    }
  }, [accountId, withActivity]);

  useFinancialDataRefresh(load);

  return { loan, activity, loading, error, reload: load };
}
