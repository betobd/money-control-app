import { useEffect, useState } from 'react';

import { transactionService } from '@/features/transactions/transactions';
import { NO_LAST_USED_ACCOUNTS, type LastUsedAccounts } from '@/features/transactions/transaction.types';

/**
 * The account each kind of movement was last posted against, for pre-selecting
 * the form.
 *
 * `loaded` matters: the form may only adopt a suggestion once, before the user has
 * touched the account, and "not loaded yet" and "nothing to suggest" have to be
 * distinguishable or the first render would be treated as a final answer. Read
 * once per mount — the modal is short-lived, and a suggestion that changed under
 * the user mid-entry would move the ground they are standing on.
 */
export function useLastUsedAccounts(): { accounts: LastUsedAccounts; loaded: boolean } {
  const [accounts, setAccounts] = useState<LastUsedAccounts>(NO_LAST_USED_ACCOUNTS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void transactionService
      .lastUsedAccounts()
      .then((result) => {
        if (!cancelled) setAccounts(result);
      })
      // A failed read is not worth an error state: the form still works, it just
      // opens with nothing pre-selected, which is where it stood before.
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { accounts, loaded };
}
