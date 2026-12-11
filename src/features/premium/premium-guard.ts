/**
 * The refusal every gated service throws, and the guards that raise it.
 *
 * Gates live in services rather than screens (ADR 0011): a screen can forget to
 * check, a service cannot be bypassed. Screens still read the same limits to show
 * the lock before the user fills a form — this throw is the guarantee, not the
 * user experience.
 */
import { getMessages } from '@/i18n/messages';
import { isPremiumActive } from './premium-status';
import type { PremiumFeature } from './premium.types';

export class PremiumRequiredError extends Error {
  /**
   * Stable brand. Cross-module `instanceof` compares constructor identity, which
   * only holds while every importer shares one module instance.
   */
  readonly isPremiumRequiredError = true;

  constructor(public readonly feature: PremiumFeature) {
    super(getMessages().premium.locked[feature]);
  }
}

export function isPremiumRequiredError(value: unknown): value is PremiumRequiredError {
  return value instanceof Error && (value as PremiumRequiredError).isPremiumRequiredError === true;
}

/**
 * Reads the entitlement. Injected into services rather than imported by them,
 * because `tsx` can load one module under two specifiers, so a test priming the
 * cache is not guaranteed to reach the copy a service imported
 * (see `docs/known-limitations.md`).
 */
export type PremiumCheck = () => boolean;

export const defaultPremiumCheck: PremiumCheck = () => isPremiumActive();

/** Refuse the action unless Premium is active. */
export function requirePremium(feature: PremiumFeature, isPremium: PremiumCheck): void {
  if (!isPremium()) throw new PremiumRequiredError(feature);
}

/**
 * Refuse once the free allowance is used up. `activeCount` is what exists *now*,
 * so the caller is asking to make it `activeCount + 1`.
 */
export function requirePremiumBeyondLimit(
  feature: PremiumFeature,
  limit: number,
  activeCount: number,
  isPremium: PremiumCheck,
): void {
  if (isPremium()) return;
  if (activeCount >= limit) throw new PremiumRequiredError(feature);
}

/**
 * How many of a limited list a free install may keep using, in creation order.
 *
 * Used by the recurring generator and the budget materializer so that lapsing
 * stops the extras instead of deleting them: the allowance is recomputed on every
 * run, so resubscribing restores exactly what lapsing took away.
 */
export function withinFreeAllowance<T extends { createdAt: string; id: string }>(
  items: readonly T[],
  limit: number,
  isPremium: PremiumCheck,
): T[] {
  if (isPremium()) return [...items];
  return [...items]
    .sort((a, b) => (a.createdAt === b.createdAt ? a.id.localeCompare(b.id) : a.createdAt.localeCompare(b.createdAt)))
    .slice(0, limit);
}
