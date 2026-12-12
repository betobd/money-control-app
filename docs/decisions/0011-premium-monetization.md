# ADR 0011: Premium monetization

- Status: Superseded by [ADR 0012](0012-free-app-no-purchases.md)
- Date: 2026-09-17
- Superseded: 2026-12-12

> This decision was implemented and then withdrawn before the app's first public
> release. No build carrying these gates reached a user outside the developer's own
> phone. The record is kept because the reasoning below — in particular that a
> paywall must never hold a person's own financial records hostage — still binds any
> future attempt to monetize. The code was removed; nothing in this file describes
> the app as it ships.

## Context

The app ships to Google Play as a free download and is monetized with a Premium
upgrade: **US$3 / year** or **US$7.99 once (lifetime)**, with lower per-country
prices in Latin America (US$2 / US$5.99). Play Console holds the prices; the store
hands the app the localized price, so no price is written in the code.

Two constraints shape everything below.

**The app holds the user's own financial data, and it is local-first.** There is no
server copy. A paywall that hides accounts, balances or history would hold a
person's records hostage on their own phone, and an expired subscription must never
do that. Backup, restore and App Lock therefore stay free forever: losing a phone
must never be a billing event.

**Balances must stay reproducible** (see `AGENTS.md` and
[ADR 0010](0010-assets-and-loans.md)). An investment or a loan that was created
while Premium was active still contributes to net worth after Premium lapses. Any
gate that hid those rows would make the totals wrong, not merely smaller.

## Decision

### What is free, what is Premium

Free forever: accounts, income, expenses, transfers, credit cards and statements,
refunds, categories and subcategories, per-category budgets, the overall monthly
ceiling, the current- and previous-month report, backup and restore, App Lock, and
every language.

Premium:

| Feature | Free allowance |
| --- | --- |
| Investments | none |
| Assets and loans | none |
| Recurring transactions | 5 active rules |
| Recurring budgets | 5 active rules |
| CSV export | none (backup stays free) |
| Accounts in a currency other than the base | 1 currency besides the base |
| Reports over 3 months, 6 months, a year or a custom range | current and previous month |

The recurring limits count **active** rules, not rules ever created: pausing one
frees a slot. That is the same lever the lapse rule uses below, so a free user and
a lapsed user see one consistent rule rather than two.

### Lapsing never destroys or hides data

When Premium stops being active, nothing is deleted, hidden, or removed from a
balance. Only going *past* the free allowance is blocked:

- Investments, assets and loans stay visible and keep counting in net worth. New
  ones cannot be created and new movements (valuations, cuotas, statement
  adjustments) cannot be recorded. Editing, archiving and deleting stay open, so a
  mistake can always be corrected.
- The 5 oldest active recurring rules keep generating; the rest are skipped by the
  generator and shown as "Premium" in the list. Pausing one of the five lets the
  next one run. The skip is computed at generation time from `createdAt`, never
  written: an entitlement change must not mutate a user's rules, or resubscribing
  would not restore what lapsing took away. The same holds for recurring budgets
  and their monthly materialization.
- Accounts already denominated in a third currency keep working. Only creating a
  new account in a further currency is blocked, because "which one is the extra
  one?" has no honest answer once two exist.

### The entitlement is a cache, not a source of truth

Google Play is the source of truth, read through RevenueCat
(`react-native-purchases`). The app keeps a local mirror so it knows the answer
before the network does — an offline-first app cannot ask a store at every render.

- `PremiumEntitlement` is `{ plan, expiresAt, verifiedAt }` with plan
  `none | annual | lifetime`.
- The mirror lives in `expo-secure-store`, **not in SQLite**, so it is outside
  backup and restore. It describes the device's Play account, not the user's
  finances; restoring a backup on another phone must not carry an entitlement to
  it, the way App Lock secrets already do not travel (see `docs/security.md`).
- A synchronous cache (`premium-status.ts`) is primed during database
  initialization, next to the base-currency and onboarding caches, so screens can
  ask during render.
- Reading before the cache is primed returns **free** rather than throwing, unlike
  the base currency. A wrong "free" shows a paywall the user can close; a thrown
  error takes the screen down. The window is closed anyway by priming inside
  `DatabaseGate`.
- `expiresAt` is compared against the device clock. Moving the clock back can
  extend a US$3 subscription; refusing to work offline to prevent that would cost
  every honest user more than the fraud is worth.

### Gates live in services, never in screens

Each service refuses the action and throws `PremiumRequiredError` carrying the
feature code; screens catch it and open the paywall. Screens also read the same
limits through `usePremium()` to show the lock *before* the user fills a form —
the throw is the guarantee, not the user experience.

`isPremium` is injected into services as a function, like `getBaseCurrency`
already is: `tsx` can load one module under two specifiers, so a test priming a
process-global is not guaranteed to reach the instance the service imported (see
`docs/known-limitations.md`).

### Testing the gates on a device before Play Console exists

`EXPO_PUBLIC_PREMIUM_OVERRIDE=true` forces the entitlement active at build time.
It is set on the EAS `preview` profile and absent from `production`, so the release
build cannot be flipped: `process.env.EXPO_PUBLIC_PREMIUM_OVERRIDE` is inlined by
Metro at build time, not read at runtime. It also keeps the developer's own
install — which holds real investments, loans and recurring rules — usable while
the gates are being built.

## Consequences

- The purchase flow itself (RevenueCat SDK, paywall purchase buttons, restore
  purchases) is a second slice: Play Console products only exist after an app
  bundle with the billing permission has been uploaded to a test track.
- RevenueCat adds a network call and an anonymous purchase identifier, which the
  privacy policy and the Play Data safety form must declare. The app already
  reaches the network for exchange rates (Frankfurter), so this is not the first.
- Every Premium string is added to all six catalogs in `src/i18n`
  (see `docs/translations.md`).
