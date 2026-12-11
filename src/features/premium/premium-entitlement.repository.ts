/**
 * The local mirror of the store's answer.
 *
 * Kept in secure storage rather than SQLite so it stays out of backup and restore
 * (ADR 0011): it describes the device's Play account, not the user's finances, and
 * must not travel to another phone inside a backup file.
 */
import { FREE_ENTITLEMENT, premiumPlans, type PremiumEntitlement, type PremiumPlan } from './premium.types';

export const PREMIUM_ENTITLEMENT_KEY = 'premium_entitlement';
export const PREMIUM_ENTITLEMENT_VERSION = 1;

/** The three calls this feature needs from a secure key-value store. */
export interface PremiumEntitlementStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
}

export interface PremiumEntitlementRepository {
  /** The mirrored entitlement, or the free one when there is none to read. */
  read(): Promise<PremiumEntitlement>;
  write(entitlement: PremiumEntitlement): Promise<void>;
  clear(): Promise<void>;
}

type StoredEntitlement = {
  version: number;
  plan: PremiumPlan;
  expiresAt: string | null;
  verifiedAt: string | null;
};

function isPlan(value: unknown): value is PremiumPlan {
  return typeof value === 'string' && (premiumPlans as readonly string[]).includes(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

/**
 * Parse, or fall back to free.
 *
 * A damaged App Lock record is a security event and throws; a damaged entitlement
 * is not. The worst case here is that a paying user is shown a paywall until the
 * store re-confirms the purchase, which the next `getCustomerInfo` does — locking
 * someone out of the app over it would be the larger failure.
 */
function parse(raw: string): PremiumEntitlement {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return FREE_ENTITLEMENT;
  }
  if (parsed === null || typeof parsed !== 'object') return FREE_ENTITLEMENT;
  const record = parsed as Partial<StoredEntitlement>;
  if (
    record.version !== PREMIUM_ENTITLEMENT_VERSION
    || !isPlan(record.plan)
    || !isNullableString(record.expiresAt)
    || !isNullableString(record.verifiedAt)
  ) {
    return FREE_ENTITLEMENT;
  }
  return { plan: record.plan, expiresAt: record.expiresAt, verifiedAt: record.verifiedAt };
}

export class SecurePremiumEntitlementRepository implements PremiumEntitlementRepository {
  constructor(private readonly store: PremiumEntitlementStore) {}

  async read(): Promise<PremiumEntitlement> {
    const raw = await this.store.getItem(PREMIUM_ENTITLEMENT_KEY);
    return raw === null ? FREE_ENTITLEMENT : parse(raw);
  }

  async write(entitlement: PremiumEntitlement): Promise<void> {
    const record: StoredEntitlement = { version: PREMIUM_ENTITLEMENT_VERSION, ...entitlement };
    await this.store.setItem(PREMIUM_ENTITLEMENT_KEY, JSON.stringify(record));
  }

  async clear(): Promise<void> {
    await this.store.deleteItem(PREMIUM_ENTITLEMENT_KEY);
  }
}
