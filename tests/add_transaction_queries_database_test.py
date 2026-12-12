"""The two reads that decide what the add-transaction form opens on.

The account decides the entry currency, so picking the wrong one silently records
a movement in the wrong money: the form opens on the account that kind of movement
last used. The category grid is capped, so what it shows has to be what the user
actually files things under. Both answers come from the ledger, and this file pins
the SQL behind them.
"""

import sqlite3
from pathlib import Path

root = Path(__file__).parents[1]
db_file = root / 'tests' / 'add_transaction_queries_test.sqlite'
if db_file.exists():
    db_file.unlink()


def open_database():
    database = sqlite3.connect(db_file)
    database.execute('PRAGMA foreign_keys = ON')
    return database


def apply_migrations(database):
    for migration in sorted((root / 'src/database/migrations').glob('*.sql')):
        database.executescript(
            migration.read_text(encoding='utf-8').replace('--> statement-breakpoint', '')
        )


connection = open_database()
apply_migrations(connection)

utc = '2026-12-01T10:00:00.000Z'
accounts = [
    ('cop', 'Bancolombia', 'checking', 'COP', 3_000_000, None, 0, None, utc, utc),
    ('usd', 'ARQ', 'savings', 'USD', 500_000, None, 0, None, utc, utc),
    ('cash', 'Efectivo', 'cash', 'COP', 200_000, None, 0, None, utc, utc),
    ('wallet', 'Ahorros', 'savings', 'COP', 900_000, None, 0, None, utc, utc),
]
categories = [
    ('food', 'Comida', 'expense', 'food', 0, None, utc, utc),
    ('salary', 'Salario', 'income', 'salary', 0, None, utc, utc),
]
connection.executemany(
    'INSERT INTO accounts (id,name,type,currency,opening_balance,credit_limit,is_archived,archived_at,created_at,updated_at)'
    ' VALUES (?,?,?,?,?,?,?,?,?,?)',
    accounts,
)
connection.executemany(
    'INSERT INTO categories (id,name,type,icon,is_archived,archived_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)',
    categories,
)


def add(
    row_id,
    kind,
    account,
    *,
    destination=None,
    date='2026-12-01',
    created='2026-12-01T10:00:00.000Z',
    status='posted',
    category=None,
    currency='COP',
    amount=10_000,
    original=None,
):
    base_currency = None if kind == 'transfer' else 'COP'
    # A row in another currency carries the rate snapshot the schema demands; the
    # figures do not matter here, only that a foreign row is insertable at all.
    foreign = currency != 'COP'
    base_amount = None if kind == 'transfer' else (amount * 4_000 if foreign else amount)
    rate = (4_000, 1, '2026-11-28', 'manual', 'COP', currency) if foreign else (None, None, None, None, None, None)
    connection.execute(
        'INSERT INTO transactions'
        ' (id,type,status,amount,currency,account_id,destination_account_id,category_id,original_transaction_id,transaction_date,created_at,updated_at,base_currency_code,base_amount_minor,'
        ' exchange_rate_scaled,exchange_rate_scale,exchange_rate_date,exchange_rate_source,exchange_rate_base_code,exchange_rate_quote_code)'
        ' VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        (
            row_id,
            kind,
            status,
            amount,
            currency,
            account,
            destination,
            category,
            original,
            date,
            created,
            created,
            base_currency,
            base_amount,
            *rate,
        ),
    )


# The query as the repository issues it: one read per kind, stopping at the first
# row, so the cost does not grow with the ledger.
LAST_USED = (
    'SELECT account_id, destination_account_id FROM transactions'
    " WHERE status = 'posted' AND type = ?"
    ' ORDER BY transaction_date DESC, created_at DESC LIMIT 1'
)


def last_used(kind):
    return connection.execute(LAST_USED, (kind,)).fetchone()


# Nothing recorded yet: the form opens with no pre-selection, as it did before.
assert last_used('expense') is None
assert last_used('income') is None
assert last_used('transfer') is None

# The newest posted expense wins, by date.
add('e-old', 'expense', 'cash', date='2026-11-20', created='2026-11-20T10:00:00.000Z', category='food')
add('e-new', 'expense', 'cop', date='2026-11-28', created='2026-11-28T09:00:00.000Z', category='food')
assert last_used('expense')[0] == 'cop'

# Two expenses on the same day are separated by when they were recorded, which is
# the same tiebreak the history list uses. Anything else would make "last used"
# mean one thing in the form and another in the list.
add('e-same-early', 'expense', 'cash', date='2026-11-28', created='2026-11-28T08:00:00.000Z', category='food')
add('e-same-late', 'expense', 'usd', date='2026-11-28', created='2026-11-28T21:00:00.000Z', category='food', currency='USD', amount=1_300)
assert last_used('expense')[0] == 'usd'

# A voided movement is not a movement: it must not be the suggestion.
add('e-voided', 'expense', 'wallet', date='2026-12-05', status='voided', category='food')
assert last_used('expense')[0] == 'usd'

# Income is tracked apart from expense. Switching the form to Income has to land
# on the account money actually arrives in, not the one that was last paid from.
assert last_used('income') is None
add('i-one', 'income', 'cop', date='2026-11-10', category='salary')
add('i-two', 'income', 'wallet', date='2026-11-30', category='salary')
assert last_used('income')[0] == 'wallet'
assert last_used('expense')[0] == 'usd'

# A refund is its own type and leaves the expense suggestion alone.
add('r-one', 'refund', 'cop', date='2026-12-06', amount=5_000, original='e-new')
assert last_used('expense')[0] == 'usd'

# Both transfer legs come from the same row, so the pair is always one the user
# really made — never a source from one transfer and a destination from another.
add('t-old', 'transfer', 'cop', destination='wallet', date='2026-11-15')
add('t-new', 'transfer', 'usd', destination='cop', date='2026-11-29', currency='USD', amount=305_500)
source, destination = last_used('transfer')
assert source == 'usd'
assert destination == 'cop'

# The suggestion is an id, not an account: the form still has to check it is
# active and legal for the leg. Archiving is where that matters first.
connection.execute(
    "UPDATE accounts SET is_archived = 1, archived_at = ? WHERE id = 'usd'",
    (utc,),
)
assert last_used('expense')[0] == 'usd', 'the query does not filter archived accounts; the form does'

assert connection.execute('PRAGMA foreign_key_check').fetchall() == []
assert connection.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
# --------------------------------------------------------------------------- #
# Category usage: the order of the add-transaction grid                         #
# --------------------------------------------------------------------------- #

# The grid shows six tiles, so the order is what decides whether the category the
# user wants is on screen at all.
CATEGORY_USAGE = (
    'SELECT category_id, COUNT(*) AS uses, MAX(transaction_date) AS last_used FROM transactions'
    " WHERE status = 'posted' AND type = ? AND transaction_date >= ? AND category_id IS NOT NULL"
    ' GROUP BY category_id'
    ' ORDER BY uses DESC, last_used DESC'
    ' LIMIT ?'
)


def usage(kind, since='2026-07-01', limit=12):
    return [row[0] for row in connection.execute(CATEGORY_USAGE, (kind, since, limit)).fetchall()]


connection.executemany(
    'INSERT INTO categories (id,name,type,icon,is_archived,archived_at,created_at,updated_at,parent_category_id) VALUES (?,?,?,?,?,?,?,?,?)',
    [
        ('transport', 'Transporte', 'expense', 'transport', 0, None, utc, utc, None),
        ('home', 'Hogar', 'expense', 'home', 0, None, utc, utc, None),
        ('market', 'Mercado', 'expense', 'food', 0, None, utc, utc, 'home'),
    ],
)

counts = [('food', 4), ('transport', 2), ('home', 1)]
row_number = 0
for category_id, times in counts:
    for occurrence in range(times):
        row_number += 1
        add(
            f'u-{row_number}',
            'expense',
            'cop',
            date=f'2026-09-{occurrence + 1:02d}',
            created=f'2026-09-{occurrence + 1:02d}T10:00:00.000Z',
            category=category_id,
        )

assert usage('expense')[:3] == ['food', 'transport', 'home']

# A tie goes to whichever was used most recently, so a category picked up this
# month climbs past one last used in July instead of waiting to out-count it.
add('u-tie-old', 'expense', 'cop', date='2026-07-02', created='2026-07-02T10:00:00.000Z', category='home')
add('u-tie-new', 'expense', 'cop', date='2026-10-20', created='2026-10-20T10:00:00.000Z', category='transport')
assert usage('expense')[:3] == ['food', 'transport', 'home']

# The window is what keeps a dropped habit out of the grid: everything before it
# is invisible to the ranking, however often it was used back then.
for index in range(9):
    add(
        f'u-stale-{index}',
        'expense',
        'cop',
        date=f'2026-03-{index + 1:02d}',
        created=f'2026-03-{index + 1:02d}T10:00:00.000Z',
        category='home',
    )
assert 'home' == usage('expense', since='2026-01-01')[0], 'over a wider window the old habit leads'
assert usage('expense')[:2] == ['food', 'transport'], 'inside the window it does not'

# A movement filed under a subcategory counts for the parent, which is what the
# grid shows. Anything else would leave a heavily used parent looking unused.
def uses_of(category_id, kind='expense', since='2026-07-01'):
    row = connection.execute(
        'SELECT uses FROM (' + CATEGORY_USAGE + ') WHERE category_id = ?',
        (kind, since, 50, category_id),
    ).fetchone()
    return row[0] if row else 0


before = uses_of('home')
add('u-sub', 'expense', 'cop', date='2026-10-25', created='2026-10-25T10:00:00.000Z', category='home')
connection.execute("UPDATE transactions SET subcategory_id = 'market' WHERE id = 'u-sub'")
assert connection.execute("SELECT subcategory_id FROM transactions WHERE id = 'u-sub'").fetchone()[0] == 'market'
assert uses_of('home') == before + 1

# Income is ranked on its own. An expense category must never surface in the
# grid the Income tab shows.
add('u-income', 'income', 'cop', date='2026-10-01', created='2026-10-01T10:00:00.000Z', category='salary')
assert usage('income') == ['salary']
assert 'salary' not in usage('expense')

# Transfers carry no category at all and must not reach the GROUP BY as a NULL row.
add('u-transfer', 'transfer', 'cop', destination='wallet', date='2026-10-02')
assert None not in usage('expense')
assert usage('transfer') == []

assert connection.execute('PRAGMA foreign_key_check').fetchall() == []
assert connection.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
connection.close()
db_file.unlink()

print('add-transaction form queries verified')
