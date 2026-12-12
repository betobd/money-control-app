import { useEffect, useState } from 'react';

import { transactionService } from '@/features/transactions/transactions';

/** How many usage rows are worth reading: the grid never shows more than this. */
const USAGE_LIMIT = 12;

/**
 * The categories this kind of movement uses most, most used first.
 *
 * The grid is two columns of 76pt tiles with no cap, so twenty categories came to
 * roughly eight hundred points of scrolling before the date and note fields —
 * which is what buried the account field and made a dollar entry a round trip.
 * Ordering by use lets the grid show the handful that matter and leave the rest
 * to "View all", which already exists and already has search.
 *
 * Read once per type: re-reading as the user types would reorder the grid under
 * their thumb.
 */
export function useFrequentCategories(type: 'expense' | 'income'): readonly string[] {
  const [ids, setIds] = useState<readonly string[]>([]);

  useEffect(() => {
    let cancelled = false;
    void transactionService
      .frequentCategories(type, USAGE_LIMIT)
      .then((usage) => {
        if (!cancelled) setIds(usage.map((entry) => entry.categoryId));
      })
      // Ordering is a convenience: a failed read leaves the grid in the order the
      // category list already provides, which is where it stood before.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [type]);

  return ids;
}
