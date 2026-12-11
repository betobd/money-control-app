"""Migration 0018: a recurring rule is stored in its account's currency.

Reproduces the reported bug on the pre-0018 schema — a US$13.00 subscription
whose row still said COP, because `updateRule` never wrote the column — then
proves 0018 repairs it and that the guards keep it from happening again.
"""
import sqlite3
from pathlib import Path

root = Path(__file__).parents[1]
migrations = root / 'src' / 'database' / 'migrations'
db_file = root / 'tests' / 'recurring_currency_migration_test.sqlite'
if db_file.exists():
    db_file.unlink()

UTC = '2026-07-16T15:00:00.000Z'
FILES = sorted(migrations.glob('*.sql'))
TARGET = '0018_recurring_currency_matches_account.sql'


def apply(database, migration):
    database.executescript(
        migration.read_text(encoding='utf-8').replace('--> statement-breakpoint', '')
    )


def account(database, id_, currency):
    database.execute(
        'INSERT INTO accounts (id,name,type,currency,opening_balance,credit_limit,is_archived,archived_at,created_at,updated_at)'
        ' VALUES (?,?,?,?,?,?,?,?,?,?)',
        (id_, id_, 'checking', currency, 0, None, 0, None, UTC, UTC),
    )


def rule(database, id_, account_id, amount, currency):
    database.execute(
        'INSERT INTO recurring_transactions (id,type,amount,currency,account_id,destination_account_id,category_id,subcategory_id,note,frequency,interval,start_date,next_occurrence_date,end_date,is_active,ended_at,created_at,updated_at)'
        ' VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        (id_, 'expense', amount, currency, account_id, None, 'subs', None, 'Netflix',
         'monthly', 1, '2026-09-11', '2026-10-11', None, 1, None, UTC, UTC),
    )


def occurrence(database, id_, rule_id, account_id, amount, currency):
    database.execute(
        'INSERT INTO recurring_occurrences (id,recurring_transaction_id,scheduled_date,status,type,amount,currency,account_id,destination_account_id,category_id,subcategory_id,note,transaction_id,created_at,updated_at)'
        ' VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        (id_, rule_id, '2026-10-11', 'pending', 'expense', amount, currency, account_id,
         None, 'subs', None, 'Netflix', None, UTC, UTC),
    )


connection = sqlite3.connect(db_file)
connection.execute('PRAGMA foreign_keys = ON')

# The schema as it stood when the bad rows were written.
for migration in FILES:
    if migration.name == TARGET:
        break
    apply(connection, migration)

connection.execute(
    'INSERT INTO categories (id,name,type,icon,is_archived,archived_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)',
    ('subs', 'Subscriptions', 'expense', 'entertainment', 0, None, UTC, UTC),
)
account(connection, 'arq', 'USD')
account(connection, 'bancolombia', 'COP')

# The reported row: 13 typed against a USD account (1300 minor units) still
# labeled COP, so the app rendered it as $1.300.
rule(connection, 'netflix', 'arq', 1300, 'COP')
occurrence(connection, 'netflix-oct', 'netflix', 'arq', 1300, 'COP')
# A healthy row must survive the repair untouched.
rule(connection, 'mortgage', 'bancolombia', 1_401_000, 'COP')
occurrence(connection, 'mortgage-oct', 'mortgage', 'bancolombia', 1_401_000, 'COP')
connection.commit()

apply(connection, migrations / TARGET)

repaired = dict(connection.execute('SELECT id, currency FROM recurring_transactions'))
assert repaired == {'netflix': 'USD', 'mortgage': 'COP'}, repaired
repaired_occurrences = dict(connection.execute('SELECT id, currency FROM recurring_occurrences'))
assert repaired_occurrences == {'netflix-oct': 'USD', 'mortgage-oct': 'COP'}, repaired_occurrences

# The amount is deliberately left alone: it was parsed with the account's
# currency the last time it was saved, so 1300 minor units is US$13.00.
amounts = dict(connection.execute('SELECT id, amount FROM recurring_transactions'))
assert amounts == {'netflix': 1300, 'mortgage': 1_401_000}, amounts

for statement, parameters, label in [
    (
        'UPDATE recurring_transactions SET account_id = ?, amount = ? WHERE id = ?',
        ('arq', 1300, 'mortgage'),
        'moving a rule to an account in another currency without restating it',
    ),
    (
        'UPDATE recurring_occurrences SET account_id = ? WHERE id = ?',
        ('arq', 'mortgage-oct'),
        'moving an occurrence to an account in another currency',
    ),
]:
    try:
        connection.execute(statement, parameters)
    except sqlite3.IntegrityError:
        connection.rollback()
    else:
        raise AssertionError(f'expected a guard to reject {label}')

try:
    rule(connection, 'spotify', 'arq', 1500, 'COP')
except sqlite3.IntegrityError:
    connection.rollback()
else:
    raise AssertionError('expected a guard to reject a rule inserted in the wrong currency')

try:
    occurrence(connection, 'spotify-oct', 'netflix', 'arq', 1500, 'COP')
except sqlite3.IntegrityError:
    connection.rollback()
else:
    raise AssertionError('expected a guard to reject an occurrence inserted in the wrong currency')

# What the fixed repository does: the account and the currency move together.
connection.execute(
    'UPDATE recurring_transactions SET account_id = ?, currency = ?, amount = ? WHERE id = ?',
    ('arq', 'USD', 1300, 'mortgage'),
)
rule(connection, 'spotify', 'arq', 1500, 'USD')
occurrence(connection, 'spotify-oct', 'spotify', 'arq', 1500, 'USD')
connection.commit()

assert dict(connection.execute('SELECT id, currency FROM recurring_transactions')) == {
    'netflix': 'USD', 'mortgage': 'USD', 'spotify': 'USD',
}

connection.close()
db_file.unlink()
print('recurring currency migration database test passed')
