import assert from 'node:assert/strict';
import test from 'node:test';

import { AssetService, summarizeAsset, summarizeNetWorth } from '../src/features/assets/asset.service.ts';
import { LoanService, loanDebt, nextLoanPaymentDate } from '../src/features/loans/loan.service.ts';
import { TransactionService } from '../src/features/transactions/transaction.service.ts';
import { testBaseCurrency } from './support/base-currency.mjs';
import { noRates, usdCopRates } from './support/valuation-rates.mjs';

const NOW = '2026-09-16T12:00:00.000Z';
const TODAY = '2026-09-16';

/**
 * One in-memory ledger behind every repository, so balances are derived exactly as
 * the SQLite repository derives them: opening balance, posted transactions, loan
 * principal and statement adjustments.
 */
class Ledger {
  accounts = new Map();
  transactions = [];
  loans = new Map();
  adjustments = [];
  assets = new Map();
  valuations = [];
  categories = new Map([
    ['vivienda', { id: 'vivienda', type: 'expense', parentCategoryId: null, isArchived: false }],
    ['salario', { id: 'salario', type: 'income', parentCategoryId: null, isArchived: false }],
  ]);

  addAccount(id, type, openingBalance, currency = 'COP', name = id) {
    this.accounts.set(id, {
      id, name, type, currency, openingBalance, creditLimit: null, statementClosingDay: null, paymentDueDay: null,
      isArchived: false, archivedAt: null, createdAt: NOW, updatedAt: NOW,
    });
  }

  balance(id) {
    const account = this.accounts.get(id);
    let total = account.openingBalance;
    for (const tx of this.transactions) {
      if (tx.status !== 'posted') continue;
      if (tx.accountId === id) total += tx.type === 'income' || tx.type === 'refund' ? tx.amount : -tx.amount;
      if (tx.type === 'transfer' && tx.destinationAccountId === id) total += tx.destinationAmountMinor ?? tx.amount;
      if (tx.type === 'expense' && tx.loanAccountId === id) total += tx.loanPrincipalMinor;
    }
    for (const adjustment of this.adjustments) if (adjustment.accountId === id) total += adjustment.amountMinor;
    return total;
  }
}

class AccountRepo {
  constructor(ledger) { this.ledger = ledger; }
  async list(includeArchived) {
    return [...this.ledger.accounts.values()]
      .filter((account) => includeArchived || !account.isArchived)
      .map((account) => ({ ...account, balance: this.ledger.balance(account.id) }));
  }
  async findById(id) { return this.ledger.accounts.get(id) ?? null; }
  async findActiveByNormalizedName(name, excludingId) {
    return [...this.ledger.accounts.values()].find((account) =>
      !account.isArchived && account.id !== excludingId && account.name.trim().toLowerCase() === name) ?? null;
  }
  async hasPostedTransactions(id) {
    return this.ledger.transactions.some((tx) => tx.status === 'posted'
      && (tx.accountId === id || tx.destinationAccountId === id || tx.loanAccountId === id))
      || this.ledger.adjustments.some((adjustment) => adjustment.accountId === id);
  }
  async getDeletionEligibility(id) {
    return { account: null, hasFinancialReferences: await this.hasPostedTransactions(id) };
  }
}

class TransactionRepo {
  constructor(ledger) { this.ledger = ledger; }
  async create(record) { this.ledger.transactions.push({ ...record }); }
  async findById(id) {
    const record = this.ledger.transactions.find((tx) => tx.id === id);
    return record ? { ...record, accountName: record.accountId, destinationAccountName: null, categoryName: null, categoryIcon: null, subcategoryName: null, originalTransactionDate: null, originalTransactionNote: null } : null;
  }
  async hasPostedRefunds() { return false; }
  async updatePosted() { return true; }
  async voidPosted() { return true; }
}

class CategoryRepo {
  constructor(ledger) { this.ledger = ledger; }
  async findById(id) { return this.ledger.categories.get(id) ?? null; }
}

class LoanRepo {
  constructor(ledger) { this.ledger = ledger; }
  async createLoan({ account, metadata }) {
    this.ledger.accounts.set(account.id, { ...account });
    this.ledger.loans.set(account.id, { ...metadata });
  }
  async updateLoan(accountId, account, metadata) {
    Object.assign(this.ledger.accounts.get(accountId), account);
    Object.assign(this.ledger.loans.get(accountId), metadata);
  }
  withAsset(row) { return { ...row, assetName: row.assetId ? this.ledger.assets.get(row.assetId)?.name ?? null : null }; }
  async findMetadata(accountId) {
    const row = this.ledger.loans.get(accountId);
    return row ? this.withAsset(row) : null;
  }
  async listMetadata() { return [...this.ledger.loans.values()].map((row) => this.withAsset(row)); }
  async assetExists(id) { return this.ledger.assets.has(id); }
  async setAsset(accountId, assetId, updatedAt) { Object.assign(this.ledger.loans.get(accountId), { assetId, updatedAt }); }
  async createPayment(record) { this.ledger.transactions.push({ ...record }); }
  async listActivity() { return []; }
  async createAdjustment(adjustment) { this.ledger.adjustments.push({ ...adjustment }); }
  async findAdjustment(id) { return this.ledger.adjustments.find((adjustment) => adjustment.id === id) ?? null; }
  async deleteAdjustment(id) { this.ledger.adjustments = this.ledger.adjustments.filter((adjustment) => adjustment.id !== id); }
}

class AssetRepo {
  constructor(ledger) { this.ledger = ledger; }
  async create(asset, valuation, loan) {
    this.ledger.assets.set(asset.id, { ...asset });
    this.ledger.valuations.push({ ...valuation });
    if (loan) await new LoanRepo(this.ledger).createLoan(loan);
  }
  async update(id, update) { Object.assign(this.ledger.assets.get(id), update); }
  async findById(id) { return this.ledger.assets.get(id) ?? null; }
  async list(includeArchived) { return [...this.ledger.assets.values()].filter((asset) => includeArchived || !asset.isArchived); }
  async setArchived(id, archivedAt, updatedAt) { Object.assign(this.ledger.assets.get(id), { isArchived: archivedAt !== null, archivedAt, updatedAt }); }
  async delete(id) {
    this.ledger.assets.delete(id);
    this.ledger.valuations = this.ledger.valuations.filter((valuation) => valuation.assetId !== id);
    for (const loan of this.ledger.loans.values()) if (loan.assetId === id) loan.assetId = null;
  }
  async listValuations(assetId) {
    return this.ledger.valuations.filter((valuation) => valuation.assetId === assetId)
      .sort((left, right) => right.valuationDate.localeCompare(left.valuationDate));
  }
  async latestValuations() {
    const latest = new Map();
    for (const valuation of this.ledger.valuations) {
      const current = latest.get(valuation.assetId);
      if (!current || valuation.valuationDate > current.valuationDate) latest.set(valuation.assetId, valuation);
    }
    return latest;
  }
  async findValuation(id) { return this.ledger.valuations.find((valuation) => valuation.id === id) ?? null; }
  async findValuationByDate(assetId, date) {
    return this.ledger.valuations.find((valuation) => valuation.assetId === assetId && valuation.valuationDate === date) ?? null;
  }
  async createValuation(valuation) { this.ledger.valuations.push({ ...valuation }); }
  async updateValuation(id, update) { Object.assign(this.ledger.valuations.find((valuation) => valuation.id === id), update); }
  async deleteValuation(id) { this.ledger.valuations = this.ledger.valuations.filter((valuation) => valuation.id !== id); }
}

function setup() {
  const ledger = new Ledger();
  ledger.addAccount('bank', 'savings', 10_000_000);
  ledger.addAccount('bank_usd', 'savings', 500_000, 'USD');
  let counter = 0;
  const createId = () => `id-${++counter}`;
  const changes = [];
  const transactions = new TransactionService(
    new TransactionRepo(ledger), new AccountRepo(ledger), new CategoryRepo(ledger), createId, () => NOW,
    (change) => { changes.push(change); }, testBaseCurrency,
  );
  const loans = new LoanService(new AccountRepo(ledger), new LoanRepo(ledger), new CategoryRepo(ledger), transactions, {
    createId, now: () => NOW, today: () => TODAY, notifyChanged: (change) => { changes.push(change); }, isPremium: () => true,
  });
  const assets = new AssetService(new AssetRepo(ledger), loans, {
    createId, now: () => NOW, notifyChanged: (change) => { changes.push(change); }, isPremium: () => true,
  });
  return { ledger, transactions, loans, assets, changes };
}

const mortgageInput = {
  name: 'Hipoteca Bancolombia',
  currency: 'COP',
  currentDebtMinor: 50_000_000,
  monthlyPaymentMinor: 1_000_000,
  paymentDay: 5,
  paymentCategoryId: 'vivienda',
  assetId: null,
};

async function fieldsOf(action) {
  try {
    await action();
  } catch (error) {
    if (error.fields) return error.fields;
    throw error;
  }
  assert.fail('expected a validation error');
}

test('next payment date clamps to short months and rolls into the next month', () => {
  assert.equal(nextLoanPaymentDate(5, '2026-09-05'), '2026-09-05');
  assert.equal(nextLoanPaymentDate(5, '2026-09-16'), '2026-10-05');
  assert.equal(nextLoanPaymentDate(31, '2026-09-16'), '2026-09-30');
  assert.equal(nextLoanPaymentDate(30, '2027-02-10'), '2027-02-28');
  assert.equal(nextLoanPaymentDate(10, '2026-12-20'), '2027-01-10');
  assert.equal(loanDebt(-400), 400);
  assert.equal(loanDebt(25), 0);
});

test('a loan stores its current debt as a negative opening balance', async () => {
  const { loans } = setup();
  const { account } = await loans.create(mortgageInput);
  assert.equal(account.type, 'loan');
  assert.equal(account.openingBalance, -50_000_000);
  const view = await loans.get(account.id);
  assert.equal(view.debtMinor, 50_000_000);
  assert.equal(view.nextPaymentDate, '2026-10-05');
});

test('loan validation names every invalid field', async () => {
  const { loans } = setup();
  const fields = await fieldsOf(() => loans.create({
    ...mortgageInput, name: ' ', currentDebtMinor: -1, monthlyPaymentMinor: 0, paymentDay: 32, paymentCategoryId: 'salario',
  }));
  assert.deepEqual(Object.keys(fields).sort(), ['currentDebt', 'monthlyPayment', 'name', 'paymentCategoryId', 'paymentDay']);
  await loans.create(mortgageInput);
  assert.ok((await fieldsOf(() => loans.create(mortgageInput))).name, 'names stay unique among active accounts');
});

test('a cuota is a full expense whose principal lowers the debt', async () => {
  const { ledger, loans, changes } = setup();
  const { account } = await loans.create(mortgageInput);
  const payment = await loans.recordPayment({
    loanAccountId: account.id, sourceAccountId: 'bank', transactionDate: '2026-09-05',
    amountMinor: 1_000_000, principalMinor: 400_000, categoryId: 'vivienda', note: null,
  });

  assert.equal(payment.type, 'expense');
  assert.equal(payment.amount, 1_000_000);
  const stored = ledger.transactions.find((tx) => tx.id === payment.id);
  assert.equal(stored.loanAccountId, account.id);
  assert.equal(stored.loanPrincipalMinor, 400_000);
  assert.equal(ledger.balance('bank'), 9_000_000, 'the whole cuota leaves the bank');
  assert.equal(ledger.balance(account.id), -49_600_000, 'only the principal repays the loan');
  assert.ok(changes.some((change) => change.kind === 'transaction' && change.operation === 'create'));
});

test('a cuota rejects a principal above the payment or the debt, and a foreign-currency source', async () => {
  const { loans } = setup();
  const { account } = await loans.create({ ...mortgageInput, currentDebtMinor: 300_000 });
  const base = {
    loanAccountId: account.id, sourceAccountId: 'bank', transactionDate: '2026-09-05',
    amountMinor: 1_000_000, principalMinor: 400_000, categoryId: 'vivienda', note: null,
  };
  assert.ok((await fieldsOf(() => loans.recordPayment({ ...base, principalMinor: 1_000_001 }))).principal);
  assert.ok((await fieldsOf(() => loans.recordPayment(base))).principal, 'principal above the 300,000 debt');
  assert.ok((await fieldsOf(() => loans.recordPayment({ ...base, principalMinor: 100_000, sourceAccountId: 'bank_usd' }))).sourceAccountId);
  assert.ok((await fieldsOf(() => loans.recordPayment({ ...base, principalMinor: 100_000, categoryId: 'salario' }))).categoryId,
    'shared expense validation still applies');
});

test('an abono is a transfer, not an expense, and cannot exceed the debt', async () => {
  const { ledger, loans } = setup();
  const { account } = await loans.create(mortgageInput);
  const abono = await loans.recordExtraPayment({
    loanAccountId: account.id, sourceAccountId: 'bank', transactionDate: '2026-12-20', amountMinor: 5_000_000, note: 'prima',
  });
  assert.equal(abono.type, 'transfer');
  assert.equal(ledger.balance('bank'), 5_000_000);
  assert.equal(ledger.balance(account.id), -45_000_000);
  assert.ok((await fieldsOf(() => loans.recordExtraPayment({
    loanAccountId: account.id, sourceAccountId: 'bank', transactionDate: '2026-12-21', amountMinor: 45_000_001, note: null,
  }))).amount);
});

test('a statement update records the non-cash difference in either direction', async () => {
  const { ledger, loans } = setup();
  const { account } = await loans.create(mortgageInput);

  const indexation = await loans.updateFromStatement({
    loanAccountId: account.id, adjustmentDate: '2026-09-30', statementBalanceMinor: 50_250_000, note: 'UVR',
  });
  assert.equal(indexation.amountMinor, -250_000, 'UVR indexation adds debt');
  assert.equal(ledger.balance(account.id), -50_250_000);
  assert.equal(ledger.transactions.length, 0, 'no income or expense is recorded');

  const correction = await loans.updateFromStatement({
    loanAccountId: account.id, adjustmentDate: '2026-10-31', statementBalanceMinor: 50_000_000, note: null,
  });
  assert.equal(correction.amountMinor, 250_000);
  assert.ok((await fieldsOf(() => loans.updateFromStatement({
    loanAccountId: account.id, adjustmentDate: '2026-10-31', statementBalanceMinor: 50_000_000, note: null,
  }))).statementBalance, 'nothing to adjust');

  await loans.deleteAdjustment(correction.id);
  assert.equal(ledger.balance(account.id), -50_250_000);
});

test('the starting debt locks once the loan has activity', async () => {
  const { loans } = setup();
  const { account } = await loans.create(mortgageInput);
  await loans.update(account.id, { ...mortgageInput, currentDebtMinor: 49_000_000 });
  await loans.recordExtraPayment({ loanAccountId: account.id, sourceAccountId: 'bank', transactionDate: '2026-09-20', amountMinor: 1_000, note: null });
  assert.ok((await fieldsOf(() => loans.update(account.id, { ...mortgageInput, currentDebtMinor: 48_000_000 }))).currentDebt);
  await loans.update(account.id, { ...mortgageInput, name: 'Hipoteca', currentDebtMinor: 49_000_000 });
});

test('loans move only through their own flows', async () => {
  const { transactions, loans } = setup();
  const { account } = await loans.create(mortgageInput);
  const expenseOnLoan = await fieldsOf(() => transactions.create({
    type: 'expense', amount: 1_000, accountId: account.id, categoryId: 'vivienda', transactionDate: TODAY, note: null,
  }));
  assert.ok(expenseOnLoan.accountId);
  const transferOut = await fieldsOf(() => transactions.create({
    type: 'transfer', amount: 1_000, accountId: account.id, destinationAccountId: 'bank', categoryId: null, transactionDate: TODAY, note: null,
  }));
  assert.ok(transferOut.accountId);

  const payment = await loans.recordPayment({
    loanAccountId: account.id, sourceAccountId: 'bank', transactionDate: TODAY,
    amountMinor: 1_000_000, principalMinor: 400_000, categoryId: 'vivienda', note: null,
  });
  await assert.rejects(
    transactions.update(payment.id, { type: 'expense', amount: 900_000, accountId: 'bank', categoryId: 'vivienda', transactionDate: TODAY, note: null }),
    (error) => error.code === 'loan_payment_action_not_supported',
  );
});

test('an asset created with its loan links them, and equity is value minus debt', async () => {
  const { assets, loans } = setup();
  const { asset, loan } = await assets.create({
    name: 'Apartamento Chapinero', type: 'property', currency: 'COP', note: null,
    valueMinor: 100_000_000, valuationDate: '2026-09-01', loan: mortgageInput,
  });
  assert.equal(loan.metadata.assetId, asset.id);
  await loans.recordPayment({
    loanAccountId: loan.account.id, sourceAccountId: 'bank', transactionDate: '2026-09-05',
    amountMinor: 1_000_000, principalMinor: 400_000, categoryId: 'vivienda', note: null,
  });

  const [view] = await assets.listViews(noRates());
  assert.equal(view.valueMinor, 100_000_000);
  assert.equal(view.loans.length, 1);
  assert.deepEqual(view.equity, { amountMinor: 50_400_000, currency: 'COP' });
  assert.equal(view.ownershipBasisPoints, 5_040);
});

test('an invalid loan fails the asset without creating either', async () => {
  const { assets, ledger } = setup();
  await assert.rejects(assets.create({
    name: 'Carro', type: 'vehicle', currency: 'COP', note: null,
    valueMinor: 60_000_000, valuationDate: '2026-09-01', loan: { ...mortgageInput, paymentDay: 40 },
  }));
  assert.equal(ledger.assets.size, 0);
  assert.equal([...ledger.accounts.values()].filter((account) => account.type === 'loan').length, 0);
});

test('equity across currencies uses the base currency, and is unknown without a rate', () => {
  const asset = { id: 'flat', name: 'Flat', type: 'property', currency: 'COP', isArchived: false };
  const valuation = { valueMinor: 400_000_000, valuationDate: '2026-09-01' };
  // USD 10,000.00 owed at 1 USD = 4,100 COP is COP 41,000,000.
  const usdLoan = { account: { currency: 'USD' }, debtMinor: 1_000_000 };
  const converted = summarizeAsset(asset, valuation, [usdLoan], usdCopRates());
  assert.deepEqual(converted.equity, { amountMinor: 359_000_000, currency: 'COP' });
  assert.equal(summarizeAsset(asset, valuation, [usdLoan], noRates()).equity, null);
  assert.equal(summarizeAsset(asset, null, [], noRates()).equity, null);
});

test('valuations replace a same-day value and the last one cannot be deleted', async () => {
  const { assets, ledger } = setup();
  const { asset } = await assets.create({
    name: 'Carro', type: 'vehicle', currency: 'COP', note: null, valueMinor: 60_000_000, valuationDate: '2026-09-01', loan: null,
  });
  await assets.recordValuation({ assetId: asset.id, valueMinor: 58_000_000, valuationDate: '2026-09-01', note: null });
  assert.equal(ledger.valuations.length, 1);
  assert.equal(ledger.valuations[0].valueMinor, 58_000_000);
  await assert.rejects(assets.deleteValuation(ledger.valuations[0].id), (error) => error.code === 'last_valuation');

  await assets.recordValuation({ assetId: asset.id, valueMinor: 55_000_000, valuationDate: '2027-09-01', note: null });
  const view = await assets.getView(asset.id, noRates());
  assert.equal(view.valueMinor, 55_000_000);
  assert.ok((await fieldsOf(() => assets.update(asset.id, { name: 'Carro', type: 'vehicle', currency: 'USD', note: null }))).currency);
});

test('financial net worth excludes loans; total adds assets and subtracts loans', () => {
  const rates = noRates();
  const accounts = [
    { type: 'savings', currency: 'COP', balance: 10_000_000 },
    { type: 'credit_card', currency: 'COP', balance: -2_000_000 },
    { type: 'loan', currency: 'COP', balance: -50_000_000 },
  ];
  const breakdown = summarizeNetWorth(accounts, [{ valueMinor: 100_000_000, currency: 'COP' }], rates);
  assert.equal(breakdown.financial.totalBaseMinor, 8_000_000);
  assert.equal(breakdown.loans.totalBaseMinor, -50_000_000);
  assert.equal(breakdown.assets.totalBaseMinor, 100_000_000);
  assert.equal(breakdown.total.totalBaseMinor, 58_000_000);
  assert.equal(breakdown.hasAssetsOrLoans, true);
  assert.equal(summarizeNetWorth(accounts.slice(0, 2), [], rates).hasAssetsOrLoans, false);
});
