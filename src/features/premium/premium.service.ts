/**
 * Keeps the Premium entitlement — Google Play's answer, mirrored locally so the
 * app knows it before the network does. See ADR 0011.
 *
 * This service does not talk to the store. The purchase flow (RevenueCat) reports
 * what it learns through {@link PremiumService.apply}; everything else in the app
 * reads the synchronous cache this service primes.
 */
import { primePremiumEntitlement } from './premium-status';
import type { PremiumEntitlementRepository } from './premium-entitlement.repository';
import { FREE_ENTITLEMENT, type PremiumEntitlement } from './premium.types';

type PremiumServiceOptions = {
  now?: () => string;
  /**
   * The synchronous cache this service keeps current. Injectable for the same
   * reason the settings caches are: `tsx` can load one module under two
   * specifiers, so a test is not guaranteed to share the imported instance.
   */
  primePremiumEntitlement?: (entitlement: PremiumEntitlement) => void;
};

/**
 * An `annual` plan with no expiry cannot be evaluated, and a `lifetime` one has
 * nothing to expire. Normalizing here keeps every later comparison honest.
 */
function normalize(entitlement: PremiumEntitlement): PremiumEntitlement {
  if (entitlement.plan === 'lifetime') return { ...entitlement, expiresAt: null };
  if (entitlement.plan === 'annual' && entitlement.expiresAt === null) {
    return { ...entitlement, plan: 'none' };
  }
  if (entitlement.plan === 'none') return { ...entitlement, expiresAt: null };
  return entitlement;
}

export class PremiumService {
  private readonly now: () => string;
  private readonly prime: (entitlement: PremiumEntitlement) => void;

  constructor(
    private readonly repository: PremiumEntitlementRepository,
    options: PremiumServiceOptions = {},
  ) {
    this.now = options.now ?? (() => new Date().toISOString());
    this.prime = options.primePremiumEntitlement ?? primePremiumEntitlement;
  }

  /**
   * Load the mirror into the synchronous cache. Called during database
   * initialization, before any screen renders.
   *
   * A storage failure resolves to free rather than rejecting: the entitlement is
   * not worth blocking the app's start, and the store refreshes it moments later.
   */
  async load(): Promise<PremiumEntitlement> {
    let entitlement = FREE_ENTITLEMENT;
    try {
      entitlement = normalize(await this.repository.read());
    } catch {
      entitlement = FREE_ENTITLEMENT;
    }
    this.prime(entitlement);
    return entitlement;
  }

  /** Record what the store just said, stamping when it said it. */
  async apply(entitlement: PremiumEntitlement): Promise<PremiumEntitlement> {
    const next = normalize({ ...entitlement, verifiedAt: entitlement.verifiedAt ?? this.now() });
    await this.repository.write(next);
    this.prime(next);
    return next;
  }

  /** Forget the mirror. Used when the store reports no entitlement at all. */
  async clear(): Promise<void> {
    await this.repository.clear();
    this.prime(FREE_ENTITLEMENT);
  }
}
