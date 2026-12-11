/**
 * The install's Premium entitlement, cached for synchronous reads.
 *
 * Screens decide during render whether to show a lock, and services decide during
 * a write whether to refuse; neither can await a store round trip. The mirror is
 * loaded once during database initialization (next to the base-currency cache) and
 * updated whenever the store reports something new.
 *
 * Unlike the base currency, reading before the cache is primed does **not** throw:
 * it answers "free". A wrong "free" shows a paywall the user can close, while a
 * throw takes the screen down — and the base currency's reason to fail loudly
 * (silently writing wrong money snapshots) has no equivalent here. `DatabaseGate`
 * primes before anything renders, so the window is closed in practice.
 */
import { FREE_ENTITLEMENT, type PremiumEntitlement } from './premium.types';

let cached: PremiumEntitlement = FREE_ENTITLEMENT;
const listeners = new Set<() => void>();

/**
 * Build-time escape hatch for testing the gates on a device.
 *
 * Metro inlines `process.env.EXPO_PUBLIC_*` at build time, so this is a constant
 * in the bundle rather than something a running app can flip. It is set on the EAS
 * `preview` profile and absent from `production`.
 */
const overridden = process.env.EXPO_PUBLIC_PREMIUM_OVERRIDE === 'true';

/** The entitlement as last known. */
export function getPremiumEntitlement(): PremiumEntitlement {
  return cached;
}

/** Whether Premium features are unlocked right now. */
export function isPremiumActive(now: number = Date.now()): boolean {
  if (overridden) return true;
  if (cached.plan === 'lifetime') return true;
  if (cached.plan !== 'annual' || cached.expiresAt === null) return false;
  const expiry = Date.parse(cached.expiresAt);
  return Number.isFinite(expiry) && expiry > now;
}

/** True when this build forces Premium on. Only the paywall needs to know. */
export function isPremiumOverridden(): boolean {
  return overridden;
}

/** Seed or update the cache and wake every subscriber. */
export function primePremiumEntitlement(entitlement: PremiumEntitlement): void {
  if (
    cached.plan === entitlement.plan
    && cached.expiresAt === entitlement.expiresAt
    && cached.verifiedAt === entitlement.verifiedAt
  ) {
    return;
  }
  cached = entitlement;
  for (const listener of [...listeners]) listener();
}

/** Reset to the unpurchased state. Tests only. */
export function resetPremiumEntitlementCache(): void {
  cached = FREE_ENTITLEMENT;
}

export function subscribeToPremiumEntitlement(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
