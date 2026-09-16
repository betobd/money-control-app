"""Migration 0017 (assets and loans) integrity and data-preservation tests.

0017 rebuilds `accounts` and the seven tables holding a foreign key to it, to allow
the 'loan' account type, and adds the loan-payment columns on transactions plus the
asset and loan tables. This applies every earlier migration to a database with a
row of each kind, applies 0017, and asserts that:
  - every existing row survives unchanged, and the new transaction columns are NULL;
  - every index and trigger that existed before still exists;
  - loan accounts, loan payments, assets, valuations, metadata and balance
    adjustments are accepted when valid and rejected when not;
  - PRAGMA foreign_key_check and integrity_check are clean.
"""
import sqlite3
from pathlib import Path

MIGRATION_DIR = Path(__file__).parents[1] / 'src' / 'database' / 'migrations'
MIGRATIONS = sorted(MIGRATION_DIR.glob('*.sql'))
PRE = [m for m in MIGRATIONS if m.name < '0017']
V0017 = MIGRATION_DIR / '0017_assets_and_loans.sql'
UTC = '2026-09-16T12:00:00.000Z'

REBUILT = [
    'accounts', 'transactions', 'transaction_splits', 'credit_card_statements',
    'investment_accounts', 'investment_valuations', 'recurring_transactions', 'recurring_occurrences',
]
NEW_TRANSACTION_COLUMNS = {'loan_account_id', 'loan_principal_minor'}


def apply(con, files):
    for f in files:
        con.executescript(f.read_text(encoding='utf-8').replace('--> statement-breakpoint', ''))


def rejects(con, sql, params=()):
    try:
        con.execute(sql, params)
    except sqlite3.IntegrityError:
        con.rollback()
        return True
    con.rollback()
    return False


def accepts(con, sql, params=()):
    con.execute(sql, params)
    con.commit()


TX_COLUMNS = (
    'id,type,status,amount,currency,account_id,destination_account_id,category_id,subcategory_id,original_transaction_id,'
    'base_amount_minor,base_currency_code,exchange_rate_scaled,exchange_rate_scale,exchange_rate_date,exchange_rate_source,'
    'exchange_rate_base_code,exchange_rate_quote_code,destination_amount_minor,destination_currency_code,note,'
    'transaction_date,created_at,updated_at'
)


def seed(con):
    apply(con, PRE)
    con.executemany(
        'INSERT INTO accounts (id,name,type,currency,opening_balance,credit_limit,statement_closing_day,payment_due_day,is_archived,archived_at,created_at,updated_at)'
        ' VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        [
            ('checking', 'Checking', 'checking', 'COP', 3_000_000, None, None, None, 0, None, UTC, UTC),
            ('savings_usd', 'USD Savings', 'savings', 'USD', 150_000, None, None, None, 0, None, UTC, UTC),
            ('card', 'Visa', 'credit_card', 'COP', -1_000_000, 5_000_000, 15, 5, 0, None, UTC, UTC),
            ('old', 'Old Wallet', 'cash', 'COP', 20_000, None, None, None, 1, UTC, UTC, UTC),
            ('broker', 'Broker', 'investment', 'USD', 0, None, None, None, 0, None, UTC, UTC),
        ],
    )
    con.executemany(
        'INSERT INTO categories (id,name,type,icon,is_archived,archived_at,created_at,updated_at) VALUES (?,?,?,?,0,NULL,?,?)',
        [('salary', 'Salary', 'income', None, UTC, UTC), ('home', 'Home', 'expense', None, UTC, UTC)],
    )
    con.execute(
        'INSERT INTO categories (id,name,type,icon,parent_category_id,is_archived,archived_at,created_at,updated_at)'
        " VALUES ('market','Market','expense',NULL,'home',0,NULL,?,?)", (UTC, UTC))
    rate = (41_023_456, 10_000)
    placeholders = ','.join('?' * len(TX_COLUMNS.split(',')))
    con.executemany(
        f'INSERT INTO transactions ({TX_COLUMNS}) VALUES ({placeholders})',
        [
            ('inc1', 'income', 'posted', 2_000_000, 'COP', 'checking', None, 'salary', None, None,
             2_000_000, 'COP', None, None, None, None, None, None, None, None, None, '2026-08-05', UTC, UTC),
            ('exp1', 'expense', 'posted', 300_000, 'COP', 'checking', None, 'home', 'market', None,
             300_000, 'COP', None, None, None, None, None, None, None, None, 'groceries', '2026-08-06', UTC, UTC),
            ('exp_usd', 'expense', 'posted', 4_999, 'USD', 'savings_usd', None, 'home', None, None,
             205_076, 'COP', rate[0], rate[1], '2026-08-07', 'frankfurter', 'USD', 'COP', None, None, None, '2026-08-07', UTC, UTC),
            ('xfer1', 'transfer', 'posted', 500_000, 'COP', 'checking', 'card', None, None, None,
             None, None, None, None, None, None, None, None, 500_000, 'COP', 'card payment', '2026-08-09', UTC, UTC),
            ('ref1', 'refund', 'posted', 50_000, 'COP', 'checking', None, None, None, 'exp1',
             50_000, 'COP', None, None, None, None, None, None, None, None, None, '2026-08-11', UTC, UTC),
        ],
    )
    con.execute("INSERT INTO transaction_splits (id,transaction_id,account_id,amount,position) VALUES ('sp1','xfer1','checking',500000,0)")
    con.execute(
        'INSERT INTO credit_card_statements (id,account_id,period_start,period_end,closing_date,due_date,statement_balance,minimum_payment,created_at,updated_at)'
        " VALUES ('st1','card','2026-07-16','2026-08-15','2026-08-15','2026-09-05',900000,90000,?,?)", (UTC, UTC))
    con.execute(
        'INSERT INTO investment_accounts (account_id,investment_type,tracking_mode,liquidity,provider_name,start_date,maturity_date,note,created_at,updated_at)'
        " VALUES ('broker','brokerage','balance','liquid','Broker Inc','2026-01-05',NULL,NULL,?,?)", (UTC, UTC))
    con.execute(
        'INSERT INTO investment_valuations (id,investment_account_id,value_minor,basis_minor,currency_code,valuation_date,note,created_at,updated_at)'
        " VALUES ('val1','broker',175000,150000,'USD','2026-08-12',NULL,?,?)", (UTC, UTC))
    con.execute(
        'INSERT INTO recurring_transactions (id,type,amount,currency,account_id,destination_account_id,category_id,subcategory_id,note,'
        'frequency,interval,start_date,next_occurrence_date,end_date,is_active,ended_at,created_at,updated_at)'
        " VALUES ('rule1','expense',120000,'COP','checking',NULL,'home','market','rent','monthly',1,'2026-08-01','2026-09-01',NULL,1,NULL,?,?)",
        (UTC, UTC))
    con.execute(
        'INSERT INTO recurring_occurrences (id,recurring_transaction_id,scheduled_date,status,type,amount,currency,account_id,'
        'destination_account_id,category_id,subcategory_id,note,transaction_id,created_at,updated_at)'
        " VALUES ('occ1','rule1','2026-08-01','pending','expense',120000,'COP','checking',NULL,'home','market','rent',NULL,?,?)",
        (UTC, UTC))
    con.commit()


def snapshot(con):
    state = {}
    for table in REBUILT + ['categories']:
        state[table] = [dict(r) for r in con.execute(f'SELECT * FROM "{table}" ORDER BY id' if table != 'investment_accounts' else f'SELECT * FROM "{table}" ORDER BY account_id').fetchall()]
    state['__indexes'] = sorted(r['name'] for r in con.execute("SELECT name FROM sqlite_master WHERE type='index' AND sql IS NOT NULL"))
    state['__triggers'] = sorted(r['name'] for r in con.execute("SELECT name FROM sqlite_master WHERE type='trigger'"))
    return state


con = sqlite3.connect(':memory:')
con.row_factory = sqlite3.Row
con.execute('PRAGMA foreign_keys = ON')
seed(con)
before = snapshot(con)
apply(con, [V0017])
after = snapshot(con)

# 1. Every row survives unchanged; the new columns are NULL.
for table in REBUILT + ['categories']:
    assert len(before[table]) == len(after[table]), f'{table}: row count changed'
    for old, new in zip(before[table], after[table]):
        assert set(new) - set(old) == (NEW_TRANSACTION_COLUMNS if table == 'transactions' else set()), f'{table}: unexpected columns'
        for column, value in old.items():
            assert new[column] == value, f'{table}.{column}: {value!r} -> {new[column]!r}'
        for column in set(new) - set(old):
            assert new[column] is None, f'{table}.{column} should start NULL'
print('data preserved across the rebuild: PASS')

# 2. Indexes and triggers survive.
assert set(before['__indexes']) <= set(after['__indexes']), f'indexes lost: {set(before["__indexes"]) - set(after["__indexes"])}'
assert set(before['__triggers']) <= set(after['__triggers']), f'triggers lost: {set(before["__triggers"]) - set(after["__triggers"])}'
print('indexes and triggers preserved: PASS')

# 3. The refund guard still fires after the rebuild (voided original).
assert rejects(con, f"INSERT INTO transactions ({TX_COLUMNS}) VALUES ('ref_bad','refund','posted',999999999,'COP','checking',NULL,NULL,NULL,'exp1',999999999,'COP',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'2026-08-12',?,?)", (UTC, UTC)), \
    'refund guard must survive'
print('existing triggers still fire: PASS')

# 4. Loan accounts.
accepts(con,
    'INSERT INTO accounts (id,name,type,currency,opening_balance,is_archived,created_at,updated_at)'
    " VALUES ('mortgage','Mortgage','loan','COP',-50000000,0,?,?)", (UTC, UTC))
accepts(con,
    'INSERT INTO accounts (id,name,type,currency,opening_balance,is_archived,created_at,updated_at)'
    " VALUES ('loan_usd','USD Loan','loan','USD',-100000,0,?,?)", (UTC, UTC))
assert rejects(con, "INSERT INTO accounts (id,name,type,currency,opening_balance,is_archived,created_at,updated_at) VALUES ('x','X','mortgage','COP',0,0,?,?)", (UTC, UTC)), \
    'unknown account types stay rejected'
print('loan account type accepted: PASS')

# 5. Assets and valuations.
accepts(con, "INSERT INTO assets (id,name,type,currency,note,is_archived,archived_at,created_at,updated_at) VALUES ('flat','Flat','property','COP',NULL,0,NULL,?,?)", (UTC, UTC))
accepts(con, "INSERT INTO asset_valuations (id,asset_id,value_minor,valuation_date,note,created_at,updated_at) VALUES ('av1','flat',100000000,'2026-09-01',NULL,?,?)", (UTC, UTC))
assert rejects(con, "INSERT INTO asset_valuations (id,asset_id,value_minor,valuation_date,note,created_at,updated_at) VALUES ('av2','flat',1,'2026-09-01',NULL,?,?)", (UTC, UTC)), 'one valuation per date'
assert rejects(con, "INSERT INTO asset_valuations (id,asset_id,value_minor,valuation_date,note,created_at,updated_at) VALUES ('av3','flat',-1,'2026-09-02',NULL,?,?)", (UTC, UTC)), 'negative value'
assert rejects(con, "INSERT INTO assets (id,name,type,currency,is_archived,archived_at,created_at,updated_at) VALUES ('boat','Boat','yacht','COP',0,NULL,?,?)", (UTC, UTC)), 'asset type'
assert rejects(con, "INSERT INTO assets (id,name,type,currency,is_archived,archived_at,created_at,updated_at) VALUES ('car','Car','vehicle','COP',1,NULL,?,?)", (UTC, UTC)), 'archived needs archived_at'
print('assets and valuations: PASS')

# 6. Loan metadata.
accepts(con, "INSERT INTO loan_accounts (account_id,asset_id,monthly_payment_minor,payment_day,payment_category_id,created_at,updated_at) VALUES ('mortgage','flat',1000000,5,'home',?,?)", (UTC, UTC))
assert rejects(con, "INSERT INTO loan_accounts (account_id,created_at,updated_at) VALUES ('checking',?,?)", (UTC, UTC)), 'metadata needs a loan account'
assert rejects(con, "INSERT INTO loan_accounts (account_id,payment_category_id,created_at,updated_at) VALUES ('loan_usd','salary',?,?)", (UTC, UTC)), 'payment category must be an expense category'
assert rejects(con, "INSERT INTO loan_accounts (account_id,payment_day,created_at,updated_at) VALUES ('loan_usd',32,?,?)", (UTC, UTC)), 'payment day range'
assert rejects(con, "UPDATE accounts SET type = 'checking' WHERE id = 'mortgage'"), 'a loan with metadata keeps its type'
print('loan metadata guards: PASS')

# 7. Loan payments.
def payment(tx_id, account, loan, amount, principal, currency='COP', tx_type='expense', category='home', base='COP'):
    return (
        f'INSERT INTO transactions ({TX_COLUMNS},loan_account_id,loan_principal_minor) VALUES '
        f"(?,?,'posted',?,?,?,NULL,?,NULL,NULL,?,?,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'2026-09-05',?,?,?,?)",
        (tx_id, tx_type, amount, currency, account, category, amount, base, UTC, UTC, loan, principal),
    )

accepts(con, *payment('cuota1', 'checking', 'mortgage', 1_000_000, 400_000))
assert rejects(con, *payment('p_over', 'checking', 'mortgage', 1_000_000, 1_000_001)), 'principal cannot exceed the payment'
assert rejects(con, *payment('p_neg', 'checking', 'mortgage', 1_000_000, -1)), 'principal cannot be negative'
assert rejects(con, *payment('p_not_loan', 'checking', 'card', 1_000_000, 1)), 'must reference a loan account'
assert rejects(con, *payment('p_currency', 'checking', 'loan_usd', 1_000_000, 1)), 'loan currency must match the payment'
assert rejects(con, *payment('p_income', 'checking', 'mortgage', 1_000_000, 1, tx_type='income', category='salary')), 'only expenses can be loan payments'
assert rejects(con, *payment('p_self', 'mortgage', 'mortgage', 1_000_000, 1)), 'a loan cannot pay itself'
assert rejects(con,
    f'INSERT INTO transactions ({TX_COLUMNS},loan_account_id,loan_principal_minor) VALUES '
    "('p_half','expense','posted',1000,'COP','checking',NULL,'home',NULL,NULL,1000,'COP',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'2026-09-05',?,?,'mortgage',NULL)",
    (UTC, UTC)), 'loan columns come as a pair'
assert rejects(con, f"INSERT INTO transactions ({TX_COLUMNS}) VALUES ('ref_cuota','refund','posted',1000,'COP','checking',NULL,NULL,NULL,'cuota1',1000,'COP',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'2026-09-06',?,?)", (UTC, UTC)), \
    'a loan payment cannot be refunded'
print('loan payment guards: PASS')

# 8. Balance adjustments.
accepts(con, "INSERT INTO loan_balance_adjustments (id,account_id,adjustment_date,amount_minor,statement_balance_minor,note,created_at,updated_at) VALUES ('adj1','mortgage','2026-09-30',-50000,49650000,NULL,?,?)", (UTC, UTC))
assert rejects(con, "INSERT INTO loan_balance_adjustments (id,account_id,adjustment_date,amount_minor,statement_balance_minor,created_at,updated_at) VALUES ('adj2','checking','2026-09-30',-1,0,?,?)", (UTC, UTC)), 'adjustments require a loan'
assert rejects(con, "INSERT INTO loan_balance_adjustments (id,account_id,adjustment_date,amount_minor,statement_balance_minor,created_at,updated_at) VALUES ('adj3','mortgage','2026-09-30',0,0,?,?)", (UTC, UTC)), 'zero adjustment'
print('balance adjustments: PASS')

# 9. Deleting an asset unlinks its loans and removes its valuations.
accepts(con, "DELETE FROM assets WHERE id = 'flat'")
assert con.execute("SELECT asset_id FROM loan_accounts WHERE account_id = 'mortgage'").fetchone()[0] is None
assert con.execute("SELECT count(*) FROM asset_valuations").fetchone()[0] == 0
print('asset deletion unlinks loans: PASS')

# 10. Balances, with the same expression as SQLiteAccountRepository.list: a cuota
# takes the whole amount from the paying account and adds only its principal to the
# loan; an abono is a transfer; adjustments are summed without multiplying rows.
BALANCE_SQL = """
SELECT a.id, a.opening_balance + coalesce(sum(
  case
    when t.status <> 'posted' then 0
    when t.type = 'income' and t.account_id = a.id then t.amount
    when t.type = 'expense' and t.account_id = a.id then -t.amount
    when t.type = 'refund' and t.account_id = a.id then t.amount
    when t.type = 'transfer' and t.account_id = a.id then -t.amount
    when t.type = 'transfer' and t.destination_account_id = a.id then coalesce(t.destination_amount_minor, t.amount)
    when t.type = 'expense' and t.loan_account_id = a.id then t.loan_principal_minor
    else 0
  end
), 0) + coalesce((select sum(adj.amount_minor) from loan_balance_adjustments adj where adj.account_id = a.id), 0) AS balance
FROM accounts a
LEFT JOIN transactions t ON t.account_id = a.id OR t.destination_account_id = a.id OR t.loan_account_id = a.id
GROUP BY a.id
"""
balances = {row[0]: row[1] for row in con.execute(BALANCE_SQL)}
checking_before = balances['checking']
accepts(con,
    f'INSERT INTO transactions ({TX_COLUMNS}) VALUES '
    "('abono1','transfer','posted',2000000,'COP','checking','mortgage',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,2000000,'COP',NULL,'2026-09-20',?,?)",
    (UTC, UTC))
accepts(con, "INSERT INTO loan_balance_adjustments (id,account_id,adjustment_date,amount_minor,statement_balance_minor,note,created_at,updated_at) VALUES ('adj_second','mortgage','2026-10-31',-10000,47660000,NULL,?,?)", (UTC, UTC))
balances = {row[0]: row[1] for row in con.execute(BALANCE_SQL)}
# opening -50,000,000 + cuota principal 400,000 + abono 2,000,000 - 50,000 (adj1) - 10,000 (adj_second)
assert balances['mortgage'] == -47_660_000, balances['mortgage']
assert balances['checking'] == checking_before - 2_000_000, 'the abono leaves the paying account'
# The cuota inserted earlier already took its full 1,000,000 from checking.
print('loan-aware balances: PASS')

assert con.execute('PRAGMA foreign_key_check').fetchall() == []
assert con.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
print('assets and loans migration: ALL OK')
