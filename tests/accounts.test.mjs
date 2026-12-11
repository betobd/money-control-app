import assert from 'node:assert/strict';
import test from 'node:test';

import { AccountActionError, AccountService, AccountValidationError } from '../src/features/accounts/account.service.ts';

import { noRates, usdCopRates } from './support/valuation-rates.mjs';


const NOW = '2026-07-12T12:00:00.000Z';
const validInput = { name: 'Main Checking', type: 'checking', currency: 'COP', openingBalance: 100000, creditLimit: null, statementClosingDay: null, paymentDueDay: null };

// COP-only net worth: estimateNetWorth with no rate; fixtures default to COP.
const copNetWorth = (service, accounts) =>
  service.estimateNetWorth(accounts.map((account) => ({ currency: 'COP', ...account })), noRates()).totalBaseMinor;
const validCardInput = { ...validInput, name: 'Visa', type: 'credit_card', creditLimit: 2_000_000, statementClosingDay: 15, paymentDueDay: 5 };

class MemoryAccountRepository {
  accounts = [];
  postedActivity = new Set();
  voidedActivity = new Set();
  balanceOverrides = new Map();

  async create(account) { this.accounts.push({ ...account }); }
  async findById(id) { return this.accounts.find((account) => account.id === id) ?? null; }
  async findActiveByNormalizedName(name, excludingId) {
    return this.accounts.find((account) => !account.isArchived && account.id !== excludingId && account.name.trim().toLocaleLowerCase('es-CO') === name) ?? null;
  }
  async hasPostedTransactions(id) { return this.postedActivity.has(id); }
  async hasCreditCardStatements() { return false; }
  async getDeletionEligibility(id) {
    const account = this.accounts.find((candidate) => candidate.id === id);
    return {
      account: account ? { ...account, balance: this.balanceOverrides.get(id) ?? account.openingBalance } : null,
      hasFinancialReferences: this.postedActivity.has(id) || this.voidedActivity.has(id),
    };
  }
  async update(id, update) { Object.assign(this.accounts.find((account) => account.id === id), update); }
  async archive(id, archivedAt) { Object.assign(this.accounts.find((account) => account.id === id), { isArchived: true, archivedAt, updatedAt: archivedAt }); }
  async restore(id, restoredAt) { Object.assign(this.accounts.find((account) => account.id === id), { isArchived: false, archivedAt: null, updatedAt: restoredAt }); }
  async permanentlyDelete(id) { this.accounts = this.accounts.filter((account) => account.id !== id); }
  async list(includeArchived) {
    return this.accounts.filter((account) => includeArchived || !account.isArchived).map((account) => ({ ...account, balance: account.openingBalance }));
  }
}

function setup(options = {}) {
  const repository = new MemoryAccountRepository();
  let id = 0;
  const service = new AccountService(repository, {
    createId: () => `id-${++id}`,
    now: () => NOW,
    isPremium: () => true,
    ...options,
  });
  return { repository, service };
}

async function validationFields(action) {
  await assert.rejects(action, (error) => {
    assert.ok(error instanceof AccountValidationError);
    return true;
  });
  try { await action(); } catch (error) { return error.fields; }
  throw new Error('Expected validation failure.');
}

test('creates a valid account and trims its name', async () => {
  const { service } = setup();
  const account = await service.create({ ...validInput, name: '  Main Checking  ' });
  assert.equal(account.name, 'Main Checking');
  assert.equal(account.currency, 'COP');
  assert.equal(account.openingBalance, 100000);
});

test('rejects duplicate active names case-insensitively', async () => {
  const { service } = setup();
  await service.create(validInput);
  const fields = await validationFields(() => service.create({ ...validInput, name: ' main checking ' }));
  assert.match(fields.name, /active account/i);
});

test('allows a historical duplicate after archival', async () => {
  const { service } = setup();
  const original = await service.create(validInput);
  await service.archive(original.id);
  const replacement = await service.create({ ...validInput, name: 'MAIN CHECKING' });
  assert.equal(replacement.name, 'MAIN CHECKING');
});

test('rejects unsafe integer monetary values', async () => {
  const { service } = setup();
  const fields = await validationFields(() => service.create({ ...validInput, openingBalance: Number.MAX_SAFE_INTEGER + 1 }));
  assert.match(fields.openingBalance, /safe/i);
});

test('requires positive credit-card limits and valid cycle days', async () => {
  const { service } = setup();
  const fields = await validationFields(() => service.create({ ...validCardInput, creditLimit: -1 }));
  assert.match(fields.creditLimit, /positive/i);
  const cycleFields = await validationFields(() => service.create({ ...validCardInput, statementClosingDay: 32 }));
  assert.match(cycleFields.statementClosingDay, /1 to 31/i);
  const checking = await service.create({ ...validInput, creditLimit: null });
  assert.equal(checking.creditLimit, null);
  const credit = await service.create(validCardInput);
  assert.equal(credit.creditLimit, 2_000_000);
});

test('edits opening balance before posted activity', async () => {
  const { service } = setup();
  const account = await service.create(validInput);
  await service.update(account.id, { ...validInput, openingBalance: 250000 });
  assert.equal((await service.get(account.id)).openingBalance, 250000);
});

test('prevents opening-balance changes after posted activity', async () => {
  const { repository, service } = setup();
  const account = await service.create(validInput);
  repository.postedActivity.add(account.id);
  const fields = await validationFields(() => service.update(account.id, { ...validInput, openingBalance: 250000 }));
  assert.match(fields.openingBalance, /posted account activity/i);
});

test('archives instead of deleting and exposes archived accounts only when requested', async () => {
  const { service } = setup();
  const account = await service.create(validInput);
  await service.archive(account.id);
  assert.equal((await service.get(account.id)).isArchived, true);
  assert.equal((await service.list(false)).length, 0);
  assert.equal((await service.list(true)).length, 1);
});

test('restores an archived account while preserving its ID, history, and balance', async () => {
  const { repository, service } = setup();
  const account = await service.create(validInput);
  repository.postedActivity.add(account.id);
  repository.balanceOverrides.set(account.id, 175000);
  await service.archive(account.id);

  await service.restore(account.id);

  const restored = await service.get(account.id);
  assert.equal(restored.id, account.id);
  assert.equal(restored.isArchived, false);
  assert.equal(restored.archivedAt, null);
  assert.equal(repository.postedActivity.has(account.id), true);
  assert.equal((await repository.getDeletionEligibility(account.id)).account.balance, 175000);
  assert.equal((await service.list(false)).some((candidate) => candidate.id === account.id), true);
});

test('rejects restoration when an active account has the same normalized name', async () => {
  const { service } = setup();
  const archived = await service.create(validInput);
  await service.archive(archived.id);
  await service.create({ ...validInput, name: ' main checking ' });

  await assert.rejects(
    () => service.restore(archived.id),
    (error) => error instanceof AccountActionError && error.code === 'restore_name_conflict' && /rename/i.test(error.message),
  );
});

test('allows renaming an archived account and then restoring it', async () => {
  const { service } = setup();
  const archived = await service.create(validInput);
  await service.archive(archived.id);
  await service.create({ ...validInput, name: 'MAIN CHECKING' });
  await service.update(archived.id, { ...validInput, name: 'Restored Checking' });
  await service.restore(archived.id);
  assert.equal((await service.get(archived.id)).name, 'Restored Checking');
  assert.equal((await service.get(archived.id)).isArchived, false);
});

test('rejects restoration of an already-active account', async () => {
  const { service } = setup();
  const account = await service.create(validInput);
  await assert.rejects(
    () => service.restore(account.id),
    (error) => error instanceof AccountActionError && error.code === 'account_not_archived',
  );
});

test('permanently deletes an unused zero-balance account', async () => {
  const { service } = setup();
  const account = await service.create({ ...validInput, openingBalance: 0 });
  assert.equal(await service.canPermanentlyDelete(account.id), true);
  await service.permanentlyDelete(account.id);
  assert.equal(await service.get(account.id), null);
});

test('rejects permanent deletion when opening balance is non-zero', async () => {
  const { service } = setup();
  const account = await service.create(validInput);
  await assert.rejects(
    () => service.permanentlyDelete(account.id),
    (error) => error instanceof AccountActionError && error.code === 'deletion_non_zero_balance',
  );
});

test('rejects permanent deletion when derived balance is non-zero', async () => {
  const { repository, service } = setup();
  const account = await service.create({ ...validInput, openingBalance: 0 });
  repository.balanceOverrides.set(account.id, 50000);
  await assert.rejects(
    () => service.permanentlyDelete(account.id),
    (error) => error instanceof AccountActionError && error.code === 'deletion_non_zero_balance',
  );
});

for (const status of ['posted', 'voided']) {
  test(`rejects permanent deletion when ${status} transactions exist`, async () => {
    const { repository, service } = setup();
    const account = await service.create({ ...validInput, openingBalance: 0 });
    repository[`${status}Activity`].add(account.id);
    await assert.rejects(
      () => service.permanentlyDelete(account.id),
      (error) => error instanceof AccountActionError && error.code === 'deletion_has_activity',
    );
    assert.notEqual(await service.get(account.id), null);
  });
}

test('sums signed balances for assets, debt, and archived accounts', async () => {
  const { service } = setup();
  const accounts = [
    { balance: 600000, isArchived: false, type: 'checking' },
    { balance: -1000000, isArchived: false, type: 'credit_card' },
    { balance: 1500000, isArchived: true, type: 'savings' },
  ];
  assert.equal(copNetWorth(service, accounts), 1100000);
});

test('calculates reported post-expense balances and net worth', () => {
  const { service } = setup();
  const accounts = [
    { balance: 9850000, isArchived: false, type: 'checking' },
    { balance: 5000000, isArchived: false, type: 'checking' },
  ];
  assert.equal(copNetWorth(service, accounts), 14850000);
});

test('a credit card with zero debt has no net-worth effect', () => {
  const { service } = setup();
  assert.equal(copNetWorth(service, [{ balance: 0, isArchived: false, type: 'credit_card' }]), 0);
});

test('multiple credit-card debts are each subtracted once', () => {
  const { service } = setup();
  const accounts = [
    { balance: 2500000, isArchived: false, type: 'checking' },
    { balance: -400000, isArchived: false, type: 'credit_card' },
    { balance: -600000, isArchived: false, type: 'credit_card' },
  ];
  assert.equal(copNetWorth(service, accounts), 1500000);
});

test('an archived credit card with debt still reduces net worth', () => {
  const { service } = setup();
  const accounts = [
    { balance: 1000000, isArchived: false, type: 'savings' },
    { balance: -300000, isArchived: true, type: 'credit_card' },
  ];
  assert.equal(copNetWorth(service, accounts), 700000);
});

test('stores credit-card opening debt as negative without double-negating it', async () => {
  const { service } = setup();
  const positiveMagnitude = await service.create({
    ...validCardInput,
    openingBalance: 1000000,
  });
  const alreadySigned = await service.create({
    ...validCardInput,
    name: 'Mastercard',
    openingBalance: -500000,
  });
  assert.equal(positiveMagnitude.openingBalance, -1000000);
  assert.equal(alreadySigned.openingBalance, -500000);
});

test('credit-card payment transfer preserves net worth with equal and opposite effects', () => {
  const { service } = setup();
  const before = [
    { balance: 3000000, type: 'checking' },
    { balance: -1050000, type: 'credit_card' },
  ];
  const after = [
    { balance: 2500000, type: 'checking' },
    { balance: -550000, type: 'credit_card' },
  ];
  assert.equal(copNetWorth(service, before), 1950000);
  assert.equal(copNetWorth(service, after), 1950000);
});

const USD_COP = usdCopRates(41000000, 10000); // 1 USD = 4,100 COP

test('estimateNetWorth converts USD balances at the valuation rate and marks it estimated', () => {
  const { service } = setup();
  const accounts = [
    { balance: 3000000, isArchived: false, type: 'checking', currency: 'COP' },
    { balance: 100000, isArchived: false, type: 'savings', currency: 'USD' }, // USD 1,000.00
  ];
  const result = service.estimateNetWorth(accounts, USD_COP);
  assert.equal(result.totalBaseMinor, 3000000 + 4100000);
  assert.equal(result.includesForeign, true);
  assert.equal(result.incomplete, false);
});

test('estimateNetWorth excludes USD and reports incomplete when no rate exists', () => {
  const { service } = setup();
  const accounts = [
    { balance: 3000000, isArchived: false, type: 'checking', currency: 'COP' },
    { balance: 100000, isArchived: false, type: 'savings', currency: 'USD' },
  ];
  const result = service.estimateNetWorth(accounts, noRates());
  assert.equal(result.totalBaseMinor, null);
  assert.equal(result.incomplete, true);
  assert.equal(result.includesForeign, true);
});

test('estimateNetWorth converts negative USD card debt at the rate', () => {
  const { service } = setup();
  const accounts = [{ balance: -50000, isArchived: false, type: 'credit_card', currency: 'USD' }]; // USD -500.00
  const result = service.estimateNetWorth(accounts, USD_COP);
  assert.equal(result.totalBaseMinor, -2050000);
});

test('currency may be changed before the account has financial history', async () => {
  const { service } = setup();
  const account = await service.create({ ...validInput, openingBalance: 0 });
  await service.update(account.id, { ...validInput, openingBalance: 0, currency: 'USD' });
  assert.equal((await service.get(account.id)).currency, 'USD');
});

test('currency cannot be changed after the account has financial history', async () => {
  const { repository, service } = setup();
  const account = await service.create({ ...validInput, openingBalance: 0 });
  repository.postedActivity.add(account.id);
  const fields = await validationFields(() => service.update(account.id, { ...validInput, openingBalance: 0, currency: 'USD' }));
  assert.match(fields.currency, /cannot be changed/i);
});

test('currency cannot be changed when the account has a nonzero opening balance', async () => {
  const { service } = setup();
  const account = await service.create(validInput); // openingBalance 100000
  const fields = await validationFields(() => service.update(account.id, { ...validInput, currency: 'USD' }));
  assert.match(fields.currency, /cannot be changed/i);
});

test('overview groups active cash and bank accounts apart from credit cards and loans, without investments', async () => {
  const { groupActiveAccounts } = await import('../src/features/accounts/account-groups.ts');
  const account = (id, type, isArchived = false) => ({ id, type, isArchived, balance: 0 });
  const groups = groupActiveAccounts([
    account('checking', 'checking'),
    account('visa', 'credit_card'),
    account('wallet', 'cash'),
    account('fund', 'investment'),
    account('old-card', 'credit_card', true),
    account('savings', 'savings'),
    account('legacy', 'other'),
    account('mortgage', 'loan'),
    account('old-loan', 'loan', true),
  ]);
  assert.deepEqual(groups.banks.map((item) => item.id), ['checking', 'wallet', 'savings', 'legacy']);
  assert.deepEqual(groups.creditCards.map((item) => item.id), ['visa']);
  assert.deepEqual(groups.loans.map((item) => item.id), ['mortgage']);
});
