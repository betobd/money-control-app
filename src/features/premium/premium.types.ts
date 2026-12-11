/**
 * What Premium is, and what the free tier allows. See
 * [ADR 0011](../../../docs/decisions/0011-premium-monetization.md).
 *
 * No price lives here: Google Play owns the prices and hands the app the one that
 * applies to the buyer's country.
 */

export const premiumPlans = ['none', 'annual', 'lifetime'] as const;
export type PremiumPlan = (typeof premiumPlans)[number];

export type PremiumEntitlement = {
  plan: PremiumPlan;
  /**
   * When an annual plan stops being active, ISO-8601. Null for `none` (nothing to
   * expire) and for `lifetime` (never expires).
   */
  expiresAt: string | null;
  /** When the store last confirmed this. Null when it never has. */
  verifiedAt: string | null;
};

/** The entitlement of an install that has never bought anything. */
export const FREE_ENTITLEMENT: PremiumEntitlement = {
  plan: 'none',
  expiresAt: null,
  verifiedAt: null,
};

/**
 * The gated capabilities. A code travels with every refusal so the paywall can say
 * which feature was asked for instead of showing one generic pitch.
 */
export const premiumFeatures = [
  'investments',
  'assetsAndLoans',
  'recurringTransactions',
  'recurringBudgets',
  'csvExport',
  'extraCurrencies',
  'reportHistory',
] as const;
export type PremiumFeature = (typeof premiumFeatures)[number];

/**
 * What the free tier allows. These count what is *active*, not what was ever
 * created: pausing a recurring rule frees a slot, which is also how a lapsed
 * Premium install keeps working (ADR 0011).
 */
export const freeLimits = {
  activeRecurringRules: 5,
  activeBudgetRules: 5,
  /** Currencies an account may use besides the base currency. */
  extraCurrencies: 1,
} as const;
