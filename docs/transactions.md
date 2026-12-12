# Money Control — Transaction history

## Search and filters

Transaction history is a read-only view over persisted SQLite data. Search and filters never change balances, budgets, Home totals, or any other financial calculation. Voided transactions remain available to history queries.

Search trims surrounding whitespace and treats an empty value as no search. It matches note, category name, source account name, transfer destination account name, and the stored transaction type using parameterized `lower(...) LIKE` predicates. SQLite's built-in case folding is reliable for ASCII text but is not a complete Unicode or accent-folding implementation. Accent-insensitive behavior is therefore not guaranteed; no FTS table or normalized search column is used in this phase.

The available filters are:

- One transaction type: Expense, Income, Transfer, or All.
- One status: Posted, Voided, or All.
- One historically referenced account, or All accounts. A transfer matches when the account is its source or destination.
- One historically referenced expense/income category, or All categories. Transfers never match a category filter.
- Current month, Previous month, Last 30 days, an inclusive custom range, or All time.

Every active predicate combines with `AND`. Account source/destination matching is the only internal `OR`. Archived accounts and categories referenced by transactions remain visible and are labeled Archived. Accounts/categories without historical transaction references are omitted from filter options.

The initial Transactions screen date range is Current month because earlier product documentation did not specify a default. Clear all selects All time and removes type, status, account, and category filters. Search is cleared separately. Filters and search remain screen-local for the current mounted session, including while the transaction details modal is open.

All date comparisons use `transaction_date` as an inclusive `YYYY-MM-DD` Bogotá-local calendar date. Audit timestamps never determine filter membership. A custom end date earlier than its start date is rejected before querying.

## Query and pagination

`TransactionListQuery` contains optional search, type/status arrays, account/category IDs, inclusive date bounds, a limit, and a compound cursor. `TransactionService` trims and validates inputs. `SQLiteTransactionRepository` adds only present SQL predicates, binds all values, and returns account/category display data through joins rather than per-row lookups.

History is ordered by:

1. `transaction_date DESC`
2. `created_at DESC`
3. `id DESC`

The first page contains 40 transactions. A next-page cursor repeats those three stable values and applies the corresponding descending lexicographic predicate. This avoids duplicate or missing rows when several transactions share a date and creation timestamp. Search/filter changes and financial-data invalidation after create, edit, or void reload page one while retaining the current filter selection.

The existing transaction-date, type/date, account, destination-account, and category indexes support the MVP predicates. No migration or FTS index was added. Search begins with a wildcard and therefore does not benefit from a conventional B-tree index; performance should be measured against realistic history sizes before adding search-specific storage.

## UI states

The Transactions screen distinguishes initial loading, empty database, no matching results, incremental loading, and query error states. No matching results offers separate Clear filters and, when relevant, Clear search actions. Results remain grouped by financial date, retain Posted/Voided presentation, and continue to open the existing details route.

## Recording a movement

The add screen is laid out around the one thing the user came to do, in the order
the decisions are actually made: **type → amount → account → category → date →
note**.

The account sits *inside* the amount card, as a row of one-tap chips, because the
account decides the currency the amount is typed in. It used to sit below the
category grid, which meant recording 13 USD was: scroll past every category, open
a sheet, pick the dollar account, scroll back up, type. The chips show the
currency code only when the install holds more than one — on a single-currency
install it is noise on every chip.

Two reads make the form open in the right place, and both derive from the ledger
rather than from a stored preference, so they cannot drift from what the user
actually did:

| Read | What it answers | Where |
| --- | --- | --- |
| `transactionService.lastUsedAccounts()` | the account this kind of movement last used | pre-selects the account, so the amount opens in the right currency |
| `transactionService.frequentCategories(type, limit)` | the categories used most in the last six months | orders the grid, and picks the default category |

The suggestion is a starting point, never a lock: an explicit pick always wins,
and it is derived rather than written into state, so "the user chose this" and
"nothing chosen yet" stay distinguishable. Changing the movement type clears the
picks, so switching to Income lands on the account money arrives in.

The grid shows six category tiles. It used to render every category — two columns
of 76pt tiles, so twenty categories buried the date and note fields under some
eight hundred points of scrolling. The rest live behind **View all**, which has
search. The selected category is always among the six, even when its usage would
place it further down: a selection that scrolled out of the grid reads as no
selection at all.

While the entry is in a foreign currency, the line under the figure shows what it
is worth in the base currency instead of the decimals hint. That is what catches
an amount typed against the wrong account — the mistake this screen used to
invite.
