import assert from 'node:assert/strict';
import test from 'node:test';

import { AccountService } from '../src/features/accounts/account.service.ts';
import { BudgetService } from '../src/features/budgets/budget.service.ts';
import { DataExportService } from '../src/features/data-export/data-export.service.ts';
import { InvestmentService } from '../src/features/investments/investment.service.ts';
import { InvestmentValuationService } from '../src/features/investments/investment-valuation.service.ts';
import { AssetService } from '../src/features/assets/asset.service.ts';
import { LoanService } from '../src/features/loans/loan.service.ts';
import {
  isPremiumRequiredError,
  requirePremium,
  requirePremiumBeyondLimit,
  withinFreeAllowance,
} from '../src/features/premium/premium-guard.ts';
import { SecurePremiumEntitlementRepository } from '../src/features/premium/premium-entitlement.repository.ts';
import { PremiumService } from '../src/features/premium/premium.service.ts';
import { freeLimits } from '../src/features/premium/premium.types.ts';
import { RecurringTransactionService } from '../src/features/recurring-transactions/recurring-transaction.service.ts';
import { ReportService } from '../src/features/reports/report.service.ts';

const NOW = '2026-09-17T12:00:00.000Z';
const TODAY = '2026-09-17';
const free = () => false;
const paid = () => true;

/** Asserts the action was refused because it needs Premium, naming the feature. */
async function refusesWithoutPremium(action, feature) {
  await assert.rejects(action, (error) => {
    assert.ok(isPremiumRequiredError(error), `expected a Premium refusal, got: ${error}`);
    assert.equal(error.feature, feature);
    assert.ok(error.message.length > 0, 'a refusal must carry a user-facing message');
    return true;
  });
}

test('the guards refuse only what is beyond the free plan', () => {
  assert.throws(() => requirePremium('investments', free), (error) => isPremiumRequiredError(error));
  assert.doesNotThrow(() => requirePremium('investments', paid));

  // activeCount is what exists now, so the caller is asking to make it one more.
  assert.doesNotThrow(() => requirePremiumBeyondLimit('recurringTransactions', 5, 4, free));
  assert.throws(() => requirePremiumBeyondLimit('recurringTransactions', 5, 5, free));
  assert.doesNotThrow(() => requirePremiumBeyondLimit('recurringTransactions', 5, 500, paid));
});

test('the free allowance keeps the oldest entries and never reorders a paid one', () => {
  const items = [
    { id: 'c', createdAt: '2026-03-01T00:00:00.000Z' },
    { id: 'a', createdAt: '2026-01-01T00:00:00.000Z' },
    { id: 'b', createdAt: '2026-02-01T00:00:00.000Z' },
  ];
  assert.deepEqual(withinFreeAllowance(items, 2, free).map((item) => item.id), ['a', 'b']);
  assert.deepEqual(withinFreeAllowance(items, 2, paid).map((item) => item.id), ['c', 'a', 'b']);
  // Same timestamp: ordered by id so the allowance never shuffles between runs.
  const sameInstant = [
    { id: 'b', createdAt: NOW },
    { id: 'a', createdAt: NOW },
  ];
  assert.deepEqual(withinFreeAllowance(sameInstant, 1, free).map((item) => item.id), ['a']);
});

class MemoryStore {
  items = new Map();
  async getItem(key) { return this.items.get(key) ?? null; }
  async setItem(key, value) { this.items.set(key, value); }
  async deleteItem(key) { this.items.delete(key); }
}

test('the entitlement mirror round-trips, and damaged records read as free', async () => {
  const store = new MemoryStore();
  const repository = new SecurePremiumEntitlementRepository(store);
  const entitlement = { plan: 'annual', expiresAt: '2027-09-17T00:00:00.000Z', verifiedAt: NOW };

  assert.deepEqual(await repository.read(), { plan: 'none', expiresAt: null, verifiedAt: null });
  await repository.write(entitlement);
  assert.deepEqual(await repository.read(), entitlement);

  for (const damaged of ['not json', '"a string"', '{"version":99,"plan":"lifetime"}', '{"version":1,"plan":"gold"}']) {
    store.items.set('premium_entitlement', damaged);
    assert.deepEqual(
      await repository.read(),
      { plan: 'none', expiresAt: null, verifiedAt: null },
      `a damaged record must read as free, not throw: ${damaged}`,
    );
  }

  await repository.clear();
  assert.equal(store.items.size, 0);
});

test('the service normalizes what the store reports and never fails the app start', async () => {
  const store = new MemoryStore();
  const primed = [];
  const service = new PremiumService(new SecurePremiumEntitlementRepository(store), {
    now: () => NOW,
    primePremiumEntitlement: (value) => primed.push(value),
  });

  // Lifetime has nothing to expire; an annual plan with no expiry cannot be judged.
  assert.deepEqual(
    await service.apply({ plan: 'lifetime', expiresAt: '2027-01-01T00:00:00.000Z', verifiedAt: null }),
    { plan: 'lifetime', expiresAt: null, verifiedAt: NOW },
  );
  assert.deepEqual(
    await service.apply({ plan: 'annual', expiresAt: null, verifiedAt: null }),
    { plan: 'none', expiresAt: null, verifiedAt: NOW },
  );

  const failing = {
    read: async () => { throw new Error('secure storage unavailable'); },
    write: async () => {},
    clear: async () => {},
  };
  const resilient = new PremiumService(failing, { now: () => NOW, primePremiumEntitlement: (value) => primed.push(value) });
  assert.deepEqual(await resilient.load(), { plan: 'none', expiresAt: null, verifiedAt: null });
  assert.equal(primed.at(-1).plan, 'none');
});

class MemoryRecurringRepo {
  rules = [];
  occurrences = [];
  async listRules() { return this.rules.map((rule) => ({ ...rule })); }
  async findRule(id) { return this.rules.find((rule) => rule.id === id) ?? null; }
  async listDueRules(throughDate) {
    return this.rules
      .filter((rule) => rule.isActive && !rule.endedAt && rule.nextOccurrenceDate <= throughDate)
      .map((rule) => ({ ...rule }));
  }
  async insertOccurrencesAndAdvance(ruleId, occurrences, nextOccurrenceDate) {
    this.occurrences.push(...occurrences);
    const rule = this.rules.find((candidate) => candidate.id === ruleId);
    if (rule) rule.nextOccurrenceDate = nextOccurrenceDate;
  }
  async updateRuleLifecycle(id, state) {
    const rule = this.rules.find((candidate) => candidate.id === id);
    if (rule) Object.assign(rule, state);
    return Boolean(rule);
  }
}

function recurringRule(index, isActive = true) {
  return {
    id: `rule-${index}`,
    type: 'expense',
    amount: 1000,
    accountId: 'account-1',
    destinationAccountId: null,
    categoryId: 'category-1',
    subcategoryId: null,
    note: null,
    frequency: 'monthly',
    interval: 1,
    startDate: '2026-09-01',
    endDate: null,
    currency: 'COP',
    nextOccurrenceDate: '2026-09-01',
    isActive,
    endedAt: null,
    createdAt: `2026-0${index}-01T00:00:00.000Z`,
    updatedAt: NOW,
  };
}

function recurringService(repository, isPremium) {
  return new RecurringTransactionService(
    repository,
    { /* transactions are only reached when an occurrence is posted */ },
    () => `generated-${repository.occurrences.length + 1}`,
    () => NOW,
    () => TODAY,
    undefined,
    () => 'COP',
    isPremium,
  );
}

test('a free install stops at five active recurring rules', async () => {
  const repository = new MemoryRecurringRepo();
  for (let index = 1; index <= freeLimits.activeRecurringRules; index += 1) {
    repository.rules.push(recurringRule(index));
  }
  // A sixth rule, paused, so the allowance is full but nothing was deleted.
  repository.rules.push(recurringRule(freeLimits.activeRecurringRules + 1, false));

  await refusesWithoutPremium(
    () => recurringService(repository, free).createRule({}),
    'recurringTransactions',
  );
  await refusesWithoutPremium(
    () => recurringService(repository, free).resumeRule('rule-6'),
    'recurringTransactions',
  );

  // Pausing an active rule frees the slot, and then the same resume goes through.
  repository.rules[0].isActive = false;
  await recurringService(repository, free).resumeRule('rule-6');
  assert.equal(repository.rules.at(-1).isActive, true);

  // Below the limit the gate is out of the way: the rule reaches validation.
  const room = new MemoryRecurringRepo();
  room.rules.push(recurringRule(1));
  await assert.rejects(
    () => recurringService(room, free).createRule({}),
    (error) => !isPremiumRequiredError(error),
    'with a slot free, an invalid rule must fail validation rather than the paywall',
  );
});

test('lapsing skips the rules beyond the allowance without touching them', async () => {
  const repository = new MemoryRecurringRepo();
  for (let index = 1; index <= freeLimits.activeRecurringRules + 2; index += 1) {
    repository.rules.push(recurringRule(index));
  }

  const result = await recurringService(repository, free).generateDueOccurrences();
  assert.equal(result.generated, freeLimits.activeRecurringRules, 'only the allowance generates');
  const generatedFor = new Set(repository.occurrences.map((occurrence) => occurrence.recurringTransactionId));
  assert.deepEqual([...generatedFor].sort(), ['rule-1', 'rule-2', 'rule-3', 'rule-4', 'rule-5']);
  // Nothing was paused or ended: resubscribing restores exactly what lapsing stopped.
  assert.ok(repository.rules.every((rule) => rule.isActive && rule.endedAt === null));
  assert.equal(repository.rules.at(-1).nextOccurrenceDate, '2026-09-01');

  // Paying picks the skipped rules up where they were, with nothing lost.
  repository.occurrences = [];
  await recurringService(repository, paid).generateDueOccurrences();
  assert.deepEqual(
    [...new Set(repository.occurrences.map((occurrence) => occurrence.recurringTransactionId))].sort(),
    ['rule-6', 'rule-7'],
  );
});

const expenseCategory = { id: 'category-1', name: 'Food', type: 'expense', icon: 'cart', isArchived: false, parentId: null };

function budgetService(rules, isPremium) {
  const repository = {
    records: [],
    async findDuplicate() { return null; },
    async create(budget) { this.records.push(budget); },
    async materialize(budget) { this.records.push(budget); },
    async listMonth() { return []; },
  };
  const ruleRepository = {
    rules,
    async listActiveForMonth(month) {
      return rules.filter((rule) => rule.isActive && rule.startMonth <= month);
    },
    async findActiveByCategory() { return null; },
    async create(rule) { rules.push(rule); },
    async findById(id) { return rules.find((rule) => rule.id === id) ?? null; },
  };
  const service = new BudgetService(
    repository,
    { async findById() { return expenseCategory; } },
    ruleRepository,
    { async findEffective() { return null; }, async spendingFor() { return 0; } },
    { createId: () => `budget-${repository.records.length + 1}`, now: () => NOW, notifyChanged: () => {}, isPremium },
  );
  return { service, repository };
}

function budgetRule(index) {
  return {
    id: `rule-${index}`,
    categoryId: `category-${index}`,
    limitAmount: 100000,
    color: null,
    startMonth: '2026-09',
    isActive: true,
    createdAt: `2026-0${index}-01T00:00:00.000Z`,
    updatedAt: NOW,
  };
}

test('a free install stops at five recurring budgets but keeps one-off budgets unlimited', async () => {
  const rules = [];
  for (let index = 1; index <= freeLimits.activeBudgetRules; index += 1) rules.push(budgetRule(index));

  const { service, repository } = budgetService(rules, free);
  const input = { categoryId: 'category-1', month: '2026-09', limitAmount: 50000, color: null };
  await refusesWithoutPremium(() => service.create(input, { recurring: true }), 'recurringBudgets');

  // The same budget without recurrence is free, and the refusal saved nothing.
  await service.create(input);
  assert.equal(repository.records.length, 1);
  assert.equal(repository.records[0].ruleId, null);
});

test('months already materialized keep their recurring budgets when Premium lapses', async () => {
  const rules = [];
  for (let index = 1; index <= freeLimits.activeBudgetRules + 2; index += 1) rules.push(budgetRule(index));

  const { service, repository } = budgetService(rules, free);
  await service.listMonth('2026-10');
  assert.equal(repository.records.length, freeLimits.activeBudgetRules, 'only the allowance materializes');

  const paidRun = budgetService(rules, paid);
  await paidRun.service.listMonth('2026-10');
  assert.equal(paidRun.repository.records.length, rules.length);
});

function accountService(accounts, isPremium, baseCurrency = () => 'COP') {
  const repository = {
    accounts,
    async findActiveByNormalizedName() { return null; },
    async findById(id) { return accounts.find((account) => account.id === id) ?? null; },
    async create(account) { accounts.push({ ...account, balance: account.openingBalance }); },
    async list(includeArchived) {
      return accounts.filter((account) => includeArchived || !account.isArchived);
    },
  };
  return new AccountService(repository, {
    createId: () => `account-${accounts.length + 1}`,
    now: () => NOW,
    baseCurrency,
    isPremium,
  });
}

function accountInput(name, currency) {
  return {
    name,
    type: 'cash',
    currency,
    openingBalance: 0,
    creditLimit: null,
    statementClosingDay: null,
    paymentDueDay: null,
  };
}

test('a free install keeps the base currency plus one, and existing ones keep working', async () => {
  const accounts = [];
  const service = accountService(accounts, free);

  await service.create(accountInput('Cash', 'COP'));
  await service.create(accountInput('Dollars', 'USD'));
  assert.equal(accounts.length, 2);

  // A second account in a currency already in use is not a further currency.
  await service.create(accountInput('More dollars', 'USD'));
  assert.equal(accounts.length, 3);

  await refusesWithoutPremium(() => service.create(accountInput('Euros', 'EUR')), 'extraCurrencies');
  await accountService(accounts, paid).create(accountInput('Euros', 'EUR'));
  assert.equal(accounts.length, 4);
});

test('reports keep this month and last month free, and charge for longer periods', async () => {
  const repository = {
    async summarize() {
      return {
        income: 0,
        grossExpenses: 0,
        refunds: 0,
        incomeCount: 0,
        expenseCount: 0,
        refundCount: 0,
        largestExpense: null,
      };
    },
    async cashFlow() { return []; },
    async categoryExpenses() { return []; },
    async netWorth() { return { startingNetWorth: 0, changes: [] }; },
    async investmentValuationSeries() { return []; },
    async investmentIncome() { return { baseMinor: 0, count: 0 }; },
  };
  const service = new ReportService(repository, async () => ({ rates: new Map() }), free);

  for (const preset of ['last-3-months', 'last-6-months', 'current-year', 'custom']) {
    await refusesWithoutPremium(
      () => service.load({ preset, customDateFrom: '2026-01-01', customDateTo: '2026-03-31' }, TODAY),
      'reportHistory',
    );
  }
  for (const preset of ['current-month', 'previous-month']) {
    await assert.doesNotReject(() => service.load({ preset }, TODAY));
  }
});

test('CSV export is refused without Premium, before any file is written', async () => {
  const files = { written: [], async cleanupStaleFiles() {}, async write() { this.written.push(true); } };
  const service = new DataExportService(
    {}, {}, {}, {}, {}, {}, {}, {}, files,
    { today: () => TODAY, resolveValuationRates: async () => ({ rates: new Map() }), isPremium: free },
  );

  await refusesWithoutPremium(() => service.exportAccounts(), 'csvExport');
  await refusesWithoutPremium(() => service.exportTransactions({ filters: {} }), 'csvExport');
  await refusesWithoutPremium(() => service.exportReport({ preset: 'current-month' }), 'csvExport');
  assert.deepEqual(files.written, []);
});

test('investments, assets and loans refuse to grow without Premium', async () => {
  const investments = new InvestmentService({}, {}, { createId: () => 'x', now: () => NOW, isPremium: free });
  await refusesWithoutPremium(() => investments.create({}), 'investments');

  const valuations = new InvestmentValuationService({}, {}, {
    createId: () => 'x',
    now: () => NOW,
    today: () => TODAY,
    isPremium: free,
  });
  await refusesWithoutPremium(() => valuations.record('account-1', {}), 'investments');

  const loans = new LoanService({}, {}, {}, {}, { createId: () => 'x', now: () => NOW, today: () => TODAY, isPremium: free });
  await refusesWithoutPremium(() => loans.prepare({ name: 'Mortgage' }), 'assetsAndLoans');
  await refusesWithoutPremium(() => loans.recordPayment({}), 'assetsAndLoans');
  await refusesWithoutPremium(() => loans.recordExtraPayment({}), 'assetsAndLoans');
  await refusesWithoutPremium(() => loans.updateFromStatement({}), 'assetsAndLoans');

  const assets = new AssetService({}, loans, { createId: () => 'x', now: () => NOW, isPremium: free });
  await refusesWithoutPremium(() => assets.create({}), 'assetsAndLoans');
  await refusesWithoutPremium(() => assets.recordValuation({}), 'assetsAndLoans');
});
