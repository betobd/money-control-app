# ADR 0012: Ship free, with no in-app purchases

- Status: Accepted
- Date: 2026-12-12

## Context

[ADR 0011](0011-premium-monetization.md) decided a freemium model: a free tier with
allowances, and a Premium upgrade that unlocked investments, assets and loans,
unlimited recurring rules and budgets, report history, CSV export and extra
currencies. The gates were built and merged. The purchase flow never was.

Before the first public release, the decision changed: the app goes to Google Play
free, with no paid tier and no advertising.

Three things followed from looking at the built gates on a real phone:

- **The gates cost more than they could ever earn.** Every gated service grew an
  injected `PremiumCheck`, every gated screen a lock branch, and every refusal a
  string in six languages. That is a permanent tax on each new feature, paid
  against a revenue line that does not exist until Play Console billing, a privacy
  policy for the purchase identifier, and a Data safety declaration all exist too.
- **The free allowances cut where the app is most useful.** Five recurring rules
  and five budget rules are below what one household actually runs, so the first
  honest month of use hit a wall. An allowance the typical user exceeds is not a
  free tier; it is a trial.
- **Local-first leaves nothing to withhold.** There is no server cost per user to
  recover. The data is on the phone, the only network call is the exchange-rate
  fetch, and the marginal cost of one more install is zero.

## Decision

Everything the app can do is available to every install. No entitlement, no
allowance, no lock, no paywall screen, and no advertising.

The Premium feature module, the service-level gates, the `/premium` route, the six
`premium` message catalogs and `EXPO_PUBLIC_PREMIUM_OVERRIDE` are removed rather
than left switched on. A flag that is always `true` is dead code that still has to
be read, tested and kept consistent; "unlocked for everyone" and "there is nothing
to unlock" are not the same codebase.

### Donations, if ever

A donation option is a possible later slice, and it is deliberately out of this
decision. If it is built, it binds to these rules:

- It never gates, delays, nags or degrades anything. No feature, screen or export
  becomes faster, prettier or available because someone donated.
- It is one entry under More, openable and closable, shown at most where the user
  goes looking for it. No interstitial, no badge, no counter on the tab bar.
- It carries no account, no identifier and no entitlement. Nothing about the app's
  behaviour may depend on whether a donation happened, which also means nothing
  has to be stored, mirrored or restored.

A donation that unlocks something is a purchase with a nicer name, and that is
ADR 0011 again.

## Consequences

- Play Console needs no billing permission and no products, which also keeps the
  Data safety form shorter: no purchase identifier to declare.
- The free-tier allowances are gone, so the recurring generator and the budget
  materializer run over every active rule. `withinFreeAllowance` and the
  `beyondFreePlan` card state no longer exist.
- Report presets no longer split into free and paid; every period is selectable.
- Backup payloads never carried an entitlement, so no migration and no backup
  version bump are needed. An install that ran a Premium build keeps its data
  untouched; the entitlement it mirrored in secure storage is simply never read
  again.
- Reversing this means reintroducing gates, which ADR 0011 already records how to
  do — and the first bullet of its Context says why backup, restore and App Lock
  can never be among them.
