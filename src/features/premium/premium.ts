/**
 * Public barrel for Premium. Import from here rather than reaching into modules.
 *
 * The secure-storage adapter is the one the security feature already wraps around
 * `expo-secure-store`; it implements a generic key-value contract, so the two
 * features share it rather than keeping two copies of the same four calls.
 */
import * as SecureStore from 'expo-secure-store';

import { ExpoSecureStorageAdapter } from '@/features/security/expo-secure-storage.adapter';
import { SecurePremiumEntitlementRepository } from './premium-entitlement.repository';
import { PremiumService } from './premium.service';

export const premiumService = new PremiumService(
  new SecurePremiumEntitlementRepository(new ExpoSecureStorageAdapter(SecureStore)),
);

export * from './premium.types';
export {
  PremiumRequiredError,
  isPremiumRequiredError,
  requirePremium,
  requirePremiumBeyondLimit,
  withinFreeAllowance,
  type PremiumCheck,
} from './premium-guard';
export {
  getPremiumEntitlement,
  isPremiumActive,
  isPremiumOverridden,
  subscribeToPremiumEntitlement,
} from './premium-status';
export { usePremium, type PremiumStatus } from './use-premium';
