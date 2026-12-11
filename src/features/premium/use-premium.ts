import { useMemo, useSyncExternalStore } from 'react';

import {
  getPremiumEntitlement,
  isPremiumActive,
  isPremiumOverridden,
  subscribeToPremiumEntitlement,
} from './premium-status';
import type { PremiumEntitlement } from './premium.types';

export type PremiumStatus = {
  entitlement: PremiumEntitlement;
  /** Whether Premium features are unlocked. */
  isActive: boolean;
  /** True when this build forces Premium on (EAS `preview`), so the paywall can say so. */
  isOverridden: boolean;
};

/**
 * The Premium entitlement, re-rendering the caller when it changes.
 *
 * `useSyncExternalStore` rather than state plus an effect: the cache is primed
 * before any screen mounts, so an effect-based read would render one frame as a
 * free install and then correct itself — a paywall flashing over a paid feature.
 *
 * An annual plan that expires while the app is in the foreground keeps rendering
 * as active until something else re-renders. The store reports the lapse on the
 * next refresh, which is what actually settles it.
 */
export function usePremium(): PremiumStatus {
  const entitlement = useSyncExternalStore(
    subscribeToPremiumEntitlement,
    getPremiumEntitlement,
    getPremiumEntitlement,
  );
  return useMemo(
    () => ({ entitlement, isActive: isPremiumActive(), isOverridden: isPremiumOverridden() }),
    [entitlement],
  );
}
