# Money Control — Premium

Money Control is a free download. Premium unlocks the features below for
**US$3 / year** or **US$7.99 once**, with lower prices set per country in Latin
America (US$2 / US$5.99). Play Console holds the prices and the app is told the
one that applies to the buyer — no price is written in the code.

The reasoning behind the split is in
[ADR 0011](decisions/0011-premium-monetization.md). This page is the map of where
it lives in the code.

## What is gated

| Feature code | Free allowance | Where it is enforced |
| --- | --- | --- |
| `investments` | none | `InvestmentService.create`, `InvestmentValuationService.record` |
| `assetsAndLoans` | none | `AssetService.create` / `recordValuation`, `LoanService.prepare` / `recordPayment` / `recordExtraPayment` / `updateFromStatement` |
| `recurringTransactions` | 5 active rules | `RecurringTransactionService.createRule` / `resumeRule` / `generateDueOccurrences` |
| `recurringBudgets` | 5 active rules | `BudgetService.create` / `update` / `materialize` |
| `csvExport` | none | every `DataExportService.export*` |
| `extraCurrencies` | base currency + 1 | `AccountService.create` / `update` |
| `reportHistory` | current and previous month | `ReportService.load` |

Free forever, and never gated: accounts, income, expenses, transfers, credit
cards and statements, refunds, categories and subcategories, per-category
budgets, the monthly ceiling, backup and restore, App Lock, and all six
languages.

## How a gate is written

Gates live in services. A screen may forget to check; a service cannot be
bypassed.

```ts
requirePremium('investments', this.isPremium);
requirePremiumBeyondLimit('recurringTransactions', freeLimits.activeRecurringRules, activeCount, this.isPremium);
```

Both throw `PremiumRequiredError`, which carries the feature code and a
user-facing message from `t.premium.locked[feature]`. `toUserMessage` passes it
through, so any screen that already reports errors shows the right sentence
without new code. Identify it with `isPremiumRequiredError(error)` — never
`instanceof` across features (`docs/known-limitations.md`).

`isPremium` is a `PremiumCheck` injected into each service, defaulting to
`defaultPremiumCheck`. Tests pass `() => true` or `() => false` explicitly.

Screens read the same state with `usePremium()` and route to `/premium` before
the user fills a form — the throw is the guarantee, the routing is the
experience. `withinFreeAllowance(items, limit, isPremium)` gives the UI the exact
list the generator will honor, so what the list shows and what runs cannot drift.

## Where the entitlement comes from

Google Play is the source of truth, read through RevenueCat. The app keeps a
mirror in `expo-secure-store` (never in SQLite, so it stays out of backups) and
primes a synchronous cache during database initialization, next to the
base-currency cache.

- `premium-status.ts` — the cache: `isPremiumActive()`, `primePremiumEntitlement()`.
  Reading before it is primed answers "free" instead of throwing.
- `premium.service.ts` — `load()` on start, `apply()` when the store reports,
  `clear()` when it reports nothing.
- `premium-entitlement.repository.ts` — the mirror. A damaged record reads as
  free rather than throwing; the next store refresh corrects it.

## Lapsing

Nothing is deleted or hidden. Investments, assets and loans stay visible and keep
counting in net worth; recurring rules past the allowance are skipped by the
generator but never paused in the database; accounts in a third currency keep
working. Only going past the free allowance stops. The skip is recomputed on
every run, so resubscribing restores exactly what lapsing stopped.

## Testing the gates on a device

`EXPO_PUBLIC_PREMIUM_OVERRIDE=true` forces the entitlement active. It is set on
the EAS `preview` profile in `eas.json` and absent from `production`; Metro
inlines it at build time, so a release build has no switch to flip.

`npm run test:premium` covers the guards, the mirror, and every service gate.
