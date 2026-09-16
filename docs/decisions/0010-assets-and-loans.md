# ADR 0010: Assets and loans

Status: accepted. Builds on [ADR 0006](0006-investments-v1.md) (manual valuations)
and [ADR 0008](0008-configurable-base-currency.md) (base-currency snapshots).
Changes one financial rule deliberately: see *A cuota is one expense*.

## Context

Net worth covered accounts only. A user who owns a flat financed by a mortgage
could record neither, so the app's "net worth" was really the money in their
accounts. Two naive fixes were considered and rejected:

- **An asset with a negative "debt" value.** Easy to enter, wrong in use: each
  monthly payment would be recorded as an expense of the whole amount *and* the
  debt would have to be edited by hand, and nothing would tie the two together.
  A Colombian UVR mortgage, whose balance can rise while it is being paid, has no
  honest representation.
- **Counting only interest as an expense.** Accounting-correct, but it contradicts
  how people budget: the whole cuota leaves the account every month and must be
  planned for. Budgets, the monthly ceiling and "what did I spend" must include it.

## Decision

### Assets are their own table, valued by hand

`assets` (property, vehicle, other) with an `asset_valuations` history, one value
per date, latest date wins — the same model as investment valuations but without a
contribution basis, because an asset is not funded through transactions. A value
change creates no transaction: it moves total net worth and never income. The
currency is fixed at creation, since every valuation is denominated in it.
Archiving an asset means it was sold; it stops counting. Deleting one removes its
valuations and unlinks, never deletes, its loans.

### Loans are accounts

A loan is an account of type `loan` (negative balance while there is debt) with
1:1 `loan_accounts` metadata: the asset it finances (at most one; an asset may have
several loans), the usual cuota, the payment day and a default expense category.
Being an account keeps the balance reproducible and lets the existing transfer
machinery carry extra payments. A loan cannot hold income or expenses directly and
cannot be a transfer source; the database and `TransactionService` both refuse it.

### A loan balance moves three ways

1. **Cuota** — one `expense` row from the paying account for the whole amount, with
   `loan_account_id` and `loan_principal_minor`. The whole amount is the expense;
   the principal part is added to the loan's balance. Interest is the remainder.
   A CHECK keeps the pair together, expense-only, `0 ≤ principal ≤ amount` and not
   self-referencing; triggers require a loan account in the payment's currency and
   refuse refunds of a cuota. Cuotas are voided and re-recorded, not edited, because
   a generic edit would keep a stale principal split.
2. **Abono** — a transfer into the loan. Not an expense: it is a decision to use
   available money to owe less, and counting a year-end extra payment as spending
   would make the user's best month look like their worst.
3. **Statement adjustment** — `loan_balance_adjustments` stores the non-cash
   difference between the app's balance and the debt a statement shows (UVR
   indexation, insurance capitalised by the bank, corrections). Neither income nor
   expense.

`loan balance = opening balance + principal of posted cuotas + transfers in +
adjustments`.

### A cuota is one expense

This is the deliberate rule change: the principal part of a cuota counts as an
expense even though it does not reduce net worth. Consequences, accepted:

- Expenses, budgets, the monthly ceiling, Home and Reports all show the whole cuota.
- "Saved this month" (income − expenses) is lower than the growth in total net worth
  by the principal repaid. Reports state it: "includes X of loan principal".
- Credit-card payments are unchanged: there the purchase was already the expense.

### Two net-worth figures

- **Financial net worth**: bank, cash, cards and investments at current value —
  the money the user can move. Unchanged from before, and what the Reports
  timeline plots (loans are excluded from it, and money transferred into a loan
  leaves it).
- **Total net worth**: every account including loans, plus active assets. Shown as
  the headline wherever the user tracks an asset or a loan.

## Migration

`0017_assets_and_loans` rebuilds `accounts` (to allow `loan`) and every table with a
foreign key to it, from the DDL SQLite reports for the current schema, so nothing is
transcribed by hand. `tests/assets_and_loans_migration_database_test.py` proves rows,
indexes and triggers survive and that every new rule accepts and rejects correctly.

## Not in scope

Amortisation schedules, automatic depreciation or revaluation, rental income linked
to an asset, shared ownership percentages, cross-currency loan payments, and
recurring cuotas with a varying principal split. Assets do not appear in the net
worth timeline, because there is no value history before the first valuation.
