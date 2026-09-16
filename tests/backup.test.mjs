import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import { backupLimits, utf8ByteLength } from '../src/features/backup/backup-limits.ts';
import { BackupChecksumService, canonicalizeJson, checksumInput } from '../src/features/backup/backup-checksum.service.ts';
import { BackupFormatMigrator, UnsupportedBackupVersionError } from '../src/features/backup/backup-format-migrator.ts';
import { createBackupFileName, BackupSerializer } from '../src/features/backup/backup-serializer.ts';
import { BackupService } from '../src/features/backup/backup.service.ts';
import { BackupValidationError, BackupValidator } from '../src/features/backup/backup-validator.ts';
import { getMessagesFor } from '../src/i18n/messages.ts';

const NOW = '2026-07-17T00:30:00.000Z';
const checksum = new BackupChecksumService(async (value) => createHash('sha256').update(value).digest('hex'));
const serializer = new BackupSerializer(checksum);
const validator = new BackupValidator();
const migrator = new BackupFormatMigrator();

const account = (id, overrides = {}) => ({
  id,
  name: id,
  type: 'checking',
  currency: 'COP',
  openingBalance: 1_000_000,
  creditLimit: null,
  statementClosingDay: null,
  paymentDueDay: null,
  isArchived: false,
  archivedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
  ...overrides,
});

const category = (id, type, overrides = {}) => ({
  id,
  name: id,
  type,
  icon: 'other',
  parentCategoryId: null,
  isArchived: false,
  archivedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
  ...overrides,
});

const transaction = (id, overrides = {}) => {
  const base = {
    id,
    type: 'expense',
    status: 'posted',
    amount: 50_000,
    currency: 'COP',
    accountId: 'checking',
    destinationAccountId: null,
    categoryId: 'food',
    subcategoryId: null,
    originalTransactionId: null,
    note: 'Preserved note',
    transactionDate: '2026-07-16',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
  const isTransfer = base.type === 'transfer';
  return {
    ...base,
    baseAmountMinor: base.baseAmountMinor ?? (isTransfer ? null : base.amount),
    baseCurrencyCode: base.baseCurrencyCode ?? (isTransfer ? null : 'COP'),
    exchangeRateScaled: base.exchangeRateScaled ?? null,
    exchangeRateScale: base.exchangeRateScale ?? null,
    exchangeRateBaseCode: base.exchangeRateScaled ? base.exchangeRateBaseCode ?? 'USD' : null,
    exchangeRateQuoteCode: base.exchangeRateScaled ? base.exchangeRateQuoteCode ?? 'COP' : null,
    exchangeRateDate: base.exchangeRateDate ?? null,
    exchangeRateSource: base.exchangeRateSource ?? null,
    destinationAmountMinor: base.destinationAmountMinor ?? (isTransfer ? base.amount : null),
    destinationCurrencyCode: base.destinationCurrencyCode ?? (isTransfer ? 'COP' : null),
    loanAccountId: base.loanAccountId ?? null,
    loanPrincipalMinor: base.loanPrincipalMinor ?? null,
  };
};

function representativeData() {
  return {
    accounts: [
      account('savings', { name: 'Savings', type: 'savings', openingBalance: 500_000 }),
      account('checking', { name: 'Checking' }),
      account('card', { name: 'Card', type: 'credit_card', openingBalance: -200_000, creditLimit: 2_000_000, statementClosingDay: 15, paymentDueDay: 5 }),
      account('archived-account', { name: 'Old cash', type: 'cash', isArchived: true, archivedAt: NOW }),
      account('trii', { name: 'Trii', type: 'investment', openingBalance: 1_000_000 }),
      account('mortgage', { name: 'Mortgage', type: 'loan', openingBalance: -200_000_000 }),
    ],
    categories: [
      category('salary', 'income', { name: 'Salary' }),
      category('food', 'expense', { name: 'Food' }),
      category('groceries', 'expense', { name: 'Groceries', parentCategoryId: 'food' }),
      category('archived-category', 'expense', { name: 'Old bills', isArchived: true, archivedAt: NOW }),
      category('housing', 'expense', { name: 'Housing' }),
    ],
    transactions: [
      transaction('transfer', { type: 'transfer', accountId: 'checking', destinationAccountId: 'savings', categoryId: null }),
      transaction('income', { type: 'income', amount: 300_000, categoryId: 'salary' }),
      transaction('expense', { categoryId: 'archived-category' }),
      transaction('subcategorised', { categoryId: 'food', subcategoryId: 'groceries', amount: 25_000 }),
      transaction('voided', { status: 'voided', amount: 20_000 }),
      // A cuota: the whole amount is the expense, 600,000 of it repays the mortgage.
      transaction('loan-payment', {
        amount: 1_500_000, categoryId: 'housing', loanAccountId: 'mortgage', loanPrincipalMinor: 600_000,
      }),
    ],
    transactionSplits: [
      { id: 'split', transactionId: 'expense', accountId: 'checking', amount: -50_000, position: 0 },
    ],
    budgets: [
      { id: 'budget', categoryId: 'food', month: '2026-07', limitAmount: 500_000, createdAt: NOW, updatedAt: NOW },
    ],
    recurringTransactions: [
      {
        id: 'rule', type: 'expense', amount: 50_000, currency: 'COP', accountId: 'checking',
        destinationAccountId: null, categoryId: 'food', subcategoryId: 'groceries', note: 'Monthly', frequency: 'monthly', interval: 1,
        startDate: '2026-07-16', nextOccurrenceDate: '2026-09-16', endDate: null,
        isActive: true, endedAt: null, createdAt: NOW, updatedAt: NOW,
      },
    ],
    recurringOccurrences: [
      {
        id: 'occurrence-posted', recurringTransactionId: 'rule', scheduledDate: '2026-07-16', status: 'posted',
        type: 'expense', amount: 50_000, currency: 'COP', accountId: 'checking', destinationAccountId: null,
        categoryId: 'food', subcategoryId: 'groceries', note: 'Monthly', transactionId: 'expense', createdAt: NOW, updatedAt: NOW,
      },
      {
        id: 'occurrence-pending', recurringTransactionId: 'rule', scheduledDate: '2026-08-16', status: 'pending',
        type: 'expense', amount: 50_000, currency: 'COP', accountId: 'checking', destinationAccountId: null,
        categoryId: 'food', subcategoryId: 'groceries', note: 'Monthly', transactionId: null, createdAt: NOW, updatedAt: NOW,
      },
    ],
    creditCardStatements: [
      { id: 'statement', accountId: 'card', periodStart: '2026-06-16', periodEnd: '2026-07-15', closingDate: '2026-07-15', dueDate: '2026-08-05', statementBalance: 200_000, minimumPayment: 20_000, createdAt: NOW, updatedAt: NOW },
    ],
    baseCurrencyCode: 'COP',
    exchangeRates: [{
      id: 'USD-COP', baseCurrencyCode: 'USD', quoteCurrencyCode: 'COP', rateScaled: 41_000_000, rateScale: 10_000,
      effectiveDate: '2026-07-16', fetchedAt: NOW, provider: 'frankfurter', source: 'frankfurter', createdAt: NOW, updatedAt: NOW,
    }],
    investmentAccounts: [
      { accountId: 'trii', investmentType: 'brokerage', trackingMode: 'balance', liquidity: 'liquid', providerName: 'Trii', startDate: null, maturityDate: null, note: null, createdAt: NOW, updatedAt: NOW },
    ],
    investmentValuations: [
      { id: 'valuation', investmentAccountId: 'trii', valueMinor: 1_100_000, basisMinor: 1_000_000, currencyCode: 'COP', valuationDate: '2026-07-16', note: 'Q3 statement', createdAt: NOW, updatedAt: NOW },
    ],
    assets: [
      { id: 'flat', name: 'Flat', type: 'property', currency: 'COP', note: 'Bogotá', isArchived: false, archivedAt: null, createdAt: NOW, updatedAt: NOW },
      { id: 'old-car', name: 'Old car', type: 'vehicle', currency: 'COP', note: null, isArchived: true, archivedAt: NOW, createdAt: NOW, updatedAt: NOW },
    ],
    assetValuations: [
      { id: 'flat-2026-01', assetId: 'flat', valueMinor: 340_000_000, valuationDate: '2026-01-01', note: null, createdAt: NOW, updatedAt: NOW },
      { id: 'flat-2026-07', assetId: 'flat', valueMinor: 350_000_000, valuationDate: '2026-07-01', note: 'Appraisal', createdAt: NOW, updatedAt: NOW },
    ],
    loanAccounts: [
      { accountId: 'mortgage', assetId: 'flat', monthlyPaymentMinor: 1_500_000, paymentDay: 5, paymentCategoryId: 'housing', createdAt: NOW, updatedAt: NOW },
    ],
    loanBalanceAdjustments: [
      { id: 'uvr-july', accountId: 'mortgage', adjustmentDate: '2026-07-15', amountMinor: -250_000, statementBalanceMinor: 199_650_000, note: 'UVR', createdAt: NOW, updatedAt: NOW },
    ],
  };
}

/**
 * Rolls a current file back to the v7 shape: no assets or loans existed, so the
 * collections, their counts, loan accounts, loan payments and the loan fields go.
 */
function toV7Shape(file) {
  file.formatVersion = 7;
  for (const key of ['assets', 'assetValuations', 'loanAccounts', 'loanBalanceAdjustments']) {
    delete file.data[key];
    delete file.summary[key];
  }
  file.data.accounts = file.data.accounts.filter((row) => row.type !== 'loan');
  file.data.transactions = file.data.transactions
    .filter((row) => row.loanAccountId === null)
    .map(({ loanAccountId: _loan, loanPrincipalMinor: _principal, ...row }) => row);
  file.summary.accounts = file.data.accounts.length;
  file.summary.transactions = file.data.transactions.length;
  return file;
}

const emptyData = () => ({
  accounts: [], categories: [], transactions: [], transactionSplits: [], budgets: [],
  recurringTransactions: [], recurringOccurrences: [],
  creditCardStatements: [],
  investmentAccounts: [], investmentValuations: [],
  baseCurrencyCode: 'COP',
  exchangeRates: [],
  assets: [], assetValuations: [], loanAccounts: [], loanBalanceAdjustments: [],
});

async function createFile(data = representativeData()) {
  return serializer.create(data, { appVersion: '1.0.0', schemaVersion: '0005', createdAt: NOW });
}

async function resign(file) {
  file.integrity.checksum = await checksum.calculate(file);
  return file;
}

async function validate(file, declaredSize = 0) {
  const text = serializer.stringify(file);
  const envelope = validator.parseEnvelope(text, declaredSize);
  migrator.assertSupported(envelope.formatVersion);
  const typed = envelope.formatVersion === 1
    ? validator.validateV1(envelope.raw)
    : envelope.formatVersion === 2
      ? validator.validateV2(envelope.raw)
      : envelope.formatVersion === 3
        ? validator.validateV3(envelope.raw)
        : envelope.formatVersion === 4
          ? validator.validateV4(envelope.raw)
          : envelope.formatVersion === 5
            ? validator.validateV5(envelope.raw)
            : envelope.formatVersion === 6
              ? validator.validateV6(envelope.raw)
              : envelope.formatVersion === 7
                ? validator.validateV7(envelope.raw)
                : validator.validateV8(envelope.raw);
  validator.validateRelationships(typed);
  if (!(await checksum.verify(typed))) throw validator.checksumMismatch();
  return migrator.migrate(typed);
}

async function invalid(mutator, expectedCode) {
  const file = structuredClone(await createFile());
  mutator(file);
  await resign(file);
  await assert.rejects(
    () => validate(file),
    (error) => error instanceof BackupValidationError
      && error.issues.some((item) => item.code === expectedCode),
  );
}

test('generates the versioned format, UTC/Bogotá/COP metadata, all collections, counts, and archived rows', async () => {
  const file = await createFile();
  assert.equal(file.format, 'money-control-backup');
  assert.equal(file.formatVersion, 8);
  assert.equal(file.createdAt, NOW);
  assert.equal(file.timezone, 'America/Bogota');
  assert.equal(file.currency, 'COP');
  assert.equal(file.schemaVersion, '0005');
  assert.deepEqual(file.summary, {
    accounts: 6, categories: 5, transactions: 6, transactionSplits: 1,
    budgets: 1, recurringRules: 1, recurringOccurrences: 2, creditCardStatements: 1,
    investmentAccounts: 1, investmentValuations: 1,
    assets: 2, assetValuations: 2, loanAccounts: 1, loanBalanceAdjustments: 1,
  });
  assert.equal(file.data.accounts.some((row) => row.id === 'archived-account' && row.isArchived), true);
  assert.equal(file.data.categories.some((row) => row.id === 'archived-category' && row.isArchived), true);
  assert.equal(file.data.transactionSplits.length, 1);
  assert.match(file.integrity.checksum, /^[a-f0-9]{64}$/);
  assert.equal(await checksum.verify(file), true);
  const serialized = serializer.stringify(file);
  for (const forbidden of [
    'money_control_app_lock_config_v1',
    'money_control_pin_verifier_v1',
    'money_control_pin_verifier_pending_v1',
    'money_control_app_lock_attempts_v1',
    'saltHex',
    'derivedKeyHex',
    'biometricUnlockEnabled',
    'failedAttempts',
    'lockoutUntilEpochMs',
  ]) assert.equal(serialized.includes(forbidden), false);
});

test('orders every collection by ID and produces the same checksum for the same canonical data', async () => {
  const data = representativeData();
  const first = await createFile(data);
  const reversed = Object.fromEntries(Object.entries(data).map(([key, rows]) => [key, Array.isArray(rows) ? [...rows].reverse() : rows]));
  const second = await createFile(reversed);
  assert.deepEqual(first.data, second.data);
  assert.equal(first.integrity.checksum, second.integrity.checksum);
  assert.equal(canonicalizeJson(checksumInput(first)), canonicalizeJson(checksumInput(second)));
});

test('checksum excludes only its own value and detects changed content or checksum', async () => {
  const file = await createFile();
  const originalCanonical = canonicalizeJson(checksumInput(file));
  file.integrity.checksum = '0'.repeat(64);
  assert.equal(canonicalizeJson(checksumInput(file)), originalCanonical);
  assert.equal(await checksum.verify(file), false);
  await assert.rejects(() => validate(file), (error) => error instanceof BackupValidationError && error.issues[0].code === 'checksum_mismatch');

  const changed = await createFile();
  changed.data.transactions[0].amount += 1;
  assert.equal(await checksum.verify(changed), false);
});

test('handles an empty database and a realistic 10,000-transaction dataset', async () => {
  const empty = await createFile(emptyData());
  assert.equal(empty.summary.transactions, 0);
  assert.deepEqual(empty.transactionDateRange, { oldest: null, newest: null });
  await validate(empty);

  const data = emptyData();
  data.accounts.push(account('checking', { name: 'Checking' }));
  data.categories.push(category('food', 'expense', { name: 'Food' }));
  data.transactions = Array.from({ length: 10_000 }, (_, index) => transaction(`tx-${String(index).padStart(5, '0')}`, { note: null }));
  const large = await createFile(data);
  assert.equal(large.summary.transactions, 10_000);
  assert.equal(await checksum.verify(large), true);
  await validate(large);
});

test('creates a filesystem-safe Bogotá-local filename while keeping internal UTC time', () => {
  assert.equal(createBackupFileName(NOW), 'money-control-backup-2026-07-16-193000.json');
});

test('rejects invalid JSON, wrong format, unsupported future format, and oversized/deep input', async () => {
  assert.throws(() => validator.parseEnvelope('{not json', 9), (error) => error instanceof BackupValidationError && error.issues[0].code === 'invalid_json');
  const file = await createFile();
  file.format = 'other-format';
  assert.throws(() => validator.parseEnvelope(JSON.stringify(file), 0), (error) => error instanceof BackupValidationError && error.issues[0].code === 'wrong_format');
  const future = await createFile();
  future.formatVersion = 9;
  const envelope = validator.parseEnvelope(JSON.stringify(future), 0);
  assert.throws(() => migrator.assertSupported(envelope.formatVersion), UnsupportedBackupVersionError);
  assert.throws(() => validator.parseEnvelope('{}', backupLimits.maxFileBytes + 1), (error) => error instanceof BackupValidationError && error.issues[0].code === 'file_too_large');
  const deep = `${'['.repeat(9)}0${']'.repeat(9)}`;
  assert.throws(() => validator.parseEnvelope(deep, utf8ByteLength(deep)), (error) => error instanceof BackupValidationError && error.issues[0].code === 'nesting_too_deep');
});

test('rejects missing collections, duplicate IDs, invalid dates, fractional and unsafe money', async () => {
  await invalid((file) => { delete file.data.budgets; }, 'invalid_structure');
  await invalid((file) => { file.data.accounts.push({ ...file.data.accounts[0] }); }, 'duplicate_id');
  await invalid((file) => { file.data.transactions[0].transactionDate = '2026-02-30'; }, 'invalid_value');
  await invalid((file) => { file.data.accounts[0].createdAt = '2026-02-30T00:00:00.000Z'; }, 'invalid_value');
  await invalid((file) => { file.data.transactions[0].amount = 1.5; }, 'invalid_value');
  await invalid((file) => { file.data.transactions[0].amount = Number.MAX_SAFE_INTEGER + 1; }, 'invalid_value');
});

test('rejects missing account, destination, category, budget-category, recurring-rule, and posted-transaction references', async () => {
  await invalid((file) => { file.data.transactions[0].accountId = 'missing'; }, 'missing_reference');
  await invalid((file) => { file.data.transactions.find((row) => row.type === 'transfer').destinationAccountId = 'missing'; }, 'missing_reference');
  await invalid((file) => { file.data.transactions.find((row) => row.type === 'expense').categoryId = 'missing'; }, 'missing_reference');
  await invalid((file) => { file.data.budgets[0].categoryId = 'missing'; }, 'missing_reference');
  await invalid((file) => { file.data.recurringOccurrences[0].recurringTransactionId = 'missing'; }, 'missing_reference');
  await invalid((file) => {
    file.data.recurringOccurrences.find((row) => row.status === 'posted').transactionId = 'missing';
  }, 'missing_reference');
});

test('rejects category mismatches, duplicate budget pairs, duplicate occurrences, and duplicate posted links', async () => {
  await invalid((file) => { file.data.budgets[0].categoryId = 'salary'; }, 'domain_mismatch');
  await invalid((file) => { file.data.budgets.push({ ...file.data.budgets[0], id: 'budget-2' }); }, 'duplicate_constraint');
  await invalid((file) => { file.data.recurringOccurrences.push({ ...file.data.recurringOccurrences[0], id: 'occurrence-2' }); }, 'duplicate_constraint');
  await invalid((file) => {
    const pending = file.data.recurringOccurrences.find((row) => row.status === 'pending');
    pending.status = 'posted';
    pending.transactionId = 'expense';
  }, 'duplicate_constraint');
});

class MemoryRepository {
  constructor(data) { this.data = data; this.replacements = 0; }
  async readOverview() {
    const file = await createFile(this.data);
    return { summary: file.summary, transactionDateRange: file.transactionDateRange };
  }
  async readSnapshot() { return structuredClone(this.data); }
  async replaceAll(data) { this.data = structuredClone(data); this.replacements += 1; const file = await createFile(data); return { summary: file.summary, transactionDateRange: file.transactionDateRange }; }
}

class MemoryFiles {
  constructor() { this.pickResult = { status: 'cancelled' }; this.shared = []; }
  async pickBackupFile() { return this.pickResult; }
  async writeAndShare(fileName, contents) { this.shared.push({ fileName, contents }); return { fileSize: utf8ByteLength(contents) }; }
}

function serviceContext(data = representativeData()) {
  const repository = new MemoryRepository(data);
  const files = new MemoryFiles();
  let refreshes = 0;
  const service = new BackupService(repository, serializer, validator, checksum, migrator, files, {
    appVersion: '1.0.0', schemaVersion: '0005', now: () => NOW, notifyRestored: () => { refreshes += 1; },
  });
  return { repository, files, service, refreshes: () => refreshes };
}

test('coordinates export, content-based import, picker cancellation, restore, and one global refresh', async () => {
  const context = serviceContext();
  const exported = await context.service.createBackup();
  assert.equal(exported.nativeShareOpened, true);
  assert.equal(context.files.shared.length, 1);
  assert.equal(context.files.shared[0].contents.includes('Preserved note'), true);
  assert.deepEqual(await context.service.selectBackup(), { status: 'cancelled' });

  context.files.pickResult = {
    status: 'selected',
    file: { fileName: 'renamed.bin', fileSize: utf8ByteLength(context.files.shared[0].contents), text: context.files.shared[0].contents },
  };
  const selected = await context.service.selectBackup();
  assert.equal(selected.status, 'ready');
  assert.equal(selected.candidate.preview.compatible, true);
  await context.service.restore(selected.candidate);
  assert.equal(context.repository.replacements, 1);
  assert.equal(context.refreshes(), 1);
});

test('does not replace or publish refresh for a tampered selected backup', async () => {
  const context = serviceContext();
  const file = await createFile();
  file.data.transactions[0].note = 'tampered';
  const text = serializer.stringify(file);
  context.files.pickResult = { status: 'selected', file: { fileName: 'backup.json', fileSize: utf8ByteLength(text), text } };
  await assert.rejects(() => context.service.selectBackup(), BackupValidationError);
  assert.equal(context.repository.replacements, 0);
  assert.equal(context.refreshes(), 0);
});

test('migrates format v1 in memory with setup-incomplete cards and no invented statements', async () => {
  const current = await createFile();
  const legacy = toV7Shape(structuredClone(current));
  legacy.formatVersion = 1;
  delete legacy.summary.creditCardStatements;
  delete legacy.data.creditCardStatements;
  // Investments did not exist before format v5.
  legacy.data.accounts = legacy.data.accounts.filter((account) => account.type !== 'investment');
  legacy.summary.accounts = legacy.data.accounts.length;
  delete legacy.summary.investmentAccounts;
  delete legacy.summary.investmentValuations;
  delete legacy.data.investmentAccounts;
  delete legacy.data.investmentValuations;
  legacy.data.accounts = legacy.data.accounts.map(({ statementClosingDay: _closing, paymentDueDay: _due, ...account }) => account);
  legacy.data.transactions = legacy.data.transactions.map(({ originalTransactionId: _original, ...transaction }) => transaction);
  legacy.integrity.checksum = await checksum.calculate(legacy);
  const envelope = validator.parseEnvelope(JSON.stringify(legacy), 0);
  migrator.assertSupported(envelope.formatVersion);
  const validated = validator.validateV1(envelope.raw);
  validator.validateRelationships(validated);
  assert.equal(await checksum.verify(validated), true);
  const migrated = migrator.migrate(validated);
  assert.deepEqual(migrated.creditCardStatements, []);
  assert.equal(migrated.accounts.find((account) => account.id === 'card').statementClosingDay, null);
  assert.equal(migrated.accounts.find((account) => account.id === 'card').paymentDueDay, null);
  assert.equal(migrated.transactions.every((row) => row.originalTransactionId === null), true);
});

test('migrates format v2 transactions in memory without inventing refund links', async () => {
  const current = await createFile();
  const legacy = toV7Shape(structuredClone(current));
  legacy.formatVersion = 2;
  // Investments did not exist before format v5.
  legacy.data.accounts = legacy.data.accounts.filter((account) => account.type !== 'investment');
  legacy.summary.accounts = legacy.data.accounts.length;
  delete legacy.summary.investmentAccounts;
  delete legacy.summary.investmentValuations;
  delete legacy.data.investmentAccounts;
  delete legacy.data.investmentValuations;
  legacy.data.transactions = legacy.data.transactions.map(({ originalTransactionId: _original, ...transaction }) => transaction);
  legacy.integrity.checksum = await checksum.calculate(legacy);
  const envelope = validator.parseEnvelope(JSON.stringify(legacy), 0);
  const validated = validator.validateV2(envelope.raw);
  validator.validateRelationships(validated);
  const migrated = migrator.migrate(validated);
  assert.equal(migrated.transactions.every((row) => row.originalTransactionId === null), true);
  assert.equal(migrated.creditCardStatements.length, current.data.creditCardStatements.length);
});

test('backup v3 preserves and validates linked refund relationships', async () => {
  const data = representativeData();
  data.transactions.push(transaction('refund', {
    type: 'refund',
    amount: 10_000,
    categoryId: null,
    originalTransactionId: 'expense',
    transactionDate: '2026-07-17',
  }));
  const file = await createFile(data);
  const migrated = await validate(file);
  const restored = migrated.transactions.find((row) => row.id === 'refund');
  assert.equal(restored.originalTransactionId, 'expense');
  assert.equal(restored.categoryId, null);

  const invalidFile = structuredClone(file);
  invalidFile.data.transactions.find((row) => row.id === 'refund').originalTransactionId = 'transfer';
  await resign(invalidFile);
  await assert.rejects(
    () => validate(invalidFile),
    (error) => error instanceof BackupValidationError
      && error.issues.some((item) => item.code === 'domain_mismatch'),
  );
});

/* ------------------------------------------------- format v6: subcategories */

function findCategory(file, id) {
  return file.data.categories.find((row) => row.id === id);
}

test('subcategories survive a round trip with their hierarchy intact', async () => {
  const migrated = await validate(await createFile());
  const groceries = migrated.categories.find((row) => row.id === 'groceries');
  assert.equal(groceries.parentCategoryId, 'food');
  assert.equal(migrated.categories.find((row) => row.id === 'food').parentCategoryId, null);

  const transaction = migrated.transactions.find((row) => row.id === 'subcategorised');
  assert.equal(transaction.categoryId, 'food');
  assert.equal(transaction.subcategoryId, 'groceries');
  assert.equal(migrated.recurringTransactions[0].subcategoryId, 'groceries');
  assert.equal(migrated.recurringOccurrences[0].subcategoryId, 'groceries');
});

test('a format v5 backup upgrades by filling nulls, never by inventing a hierarchy', async () => {
  const legacy = toV7Shape(structuredClone(await createFile()));
  legacy.formatVersion = 5;
  // A v5 file simply has no such fields.
  legacy.data.categories = legacy.data.categories
    .filter((row) => row.parentCategoryId === null)
    .map(({ parentCategoryId: _parent, ...row }) => row);
  legacy.data.transactions = legacy.data.transactions
    .filter((row) => row.subcategoryId === null)
    .map(({ subcategoryId: _sub, ...row }) => row);
  legacy.data.recurringTransactions = legacy.data.recurringTransactions
    .map(({ subcategoryId: _sub, ...row }) => row);
  legacy.data.recurringOccurrences = legacy.data.recurringOccurrences
    .map(({ subcategoryId: _sub, ...row }) => row);
  legacy.summary.categories = legacy.data.categories.length;
  legacy.summary.transactions = legacy.data.transactions.length;
  await resign(legacy);

  const migrated = await validate(legacy);
  assert.equal(migrated.categories.every((row) => row.parentCategoryId === null), true);
  assert.equal(migrated.transactions.every((row) => row.subcategoryId === null), true);
  assert.equal(migrated.recurringTransactions.every((row) => row.subcategoryId === null), true);
  assert.equal(migrated.recurringOccurrences.every((row) => row.subcategoryId === null), true);
  // Everything else is untouched, which is what makes the upgrade lossless.
  assert.equal(migrated.transactions.find((row) => row.id === 'income').amount, 300_000);
  assert.equal(migrated.budgets.length, 1);
});

test('rejects a subcategory whose parent is missing, nested, or of another type', async () => {
  await invalid((file) => { findCategory(file, 'groceries').parentCategoryId = 'ghost'; }, 'missing_reference');
  await invalid((file) => {
    // food -> groceries -> a third level.
    file.data.categories.push({
      ...findCategory(file, 'groceries'), id: 'deeper', name: 'Deeper', parentCategoryId: 'groceries',
    });
  }, 'domain_mismatch');
  await invalid((file) => { findCategory(file, 'groceries').parentCategoryId = 'salary'; }, 'domain_mismatch');
  await invalid((file) => { findCategory(file, 'groceries').parentCategoryId = 'groceries'; }, 'domain_mismatch');
});

test('a two-node cycle is rejected by the depth rule, with no graph walk', async () => {
  // food -> groceries and groceries -> food. Neither parent is top-level, so the
  // depth rule alone catches it.
  await invalid((file) => {
    findCategory(file, 'food').parentCategoryId = 'groceries';
  }, 'domain_mismatch');
});

test('rejects an active subcategory under an archived parent', async () => {
  await invalid((file) => { findCategory(file, 'food').isArchived = true; }, 'domain_mismatch');
});

test('subcategory names are unique per parent, not per type', async () => {
  await invalid((file) => {
    file.data.categories.push({
      ...findCategory(file, 'groceries'), id: 'groceries-2', parentCategoryId: 'food',
    });
  }, 'duplicate_constraint');

  // The same name under a different parent is legitimate and must round-trip.
  const file = structuredClone(await createFile());
  file.data.categories.push({
    ...findCategory(file, 'groceries'), id: 'salary-groceries', parentCategoryId: 'salary', type: 'income',
  });
  file.summary.categories = file.data.categories.length;
  await resign(file);
  const migrated = await validate(file);
  assert.equal(migrated.categories.filter((row) => row.name === 'Groceries').length, 2);
});

test('rejects a stored pair whose subcategory belongs to another category', async () => {
  await invalid((file) => {
    file.data.transactions.find((row) => row.id === 'subcategorised').categoryId = 'salary';
  }, 'domain_mismatch');
  await invalid((file) => { file.data.recurringTransactions[0].categoryId = 'salary'; }, 'domain_mismatch');
  await invalid((file) => { file.data.recurringOccurrences[0].categoryId = 'salary'; }, 'domain_mismatch');
  await invalid((file) => {
    file.data.transactions.find((row) => row.id === 'subcategorised').subcategoryId = 'ghost';
  }, 'missing_reference');
});

test('rows that cannot carry a category cannot carry a subcategory either', async () => {
  await invalid((file) => {
    file.data.transactions.find((row) => row.id === 'transfer').subcategoryId = 'groceries';
  }, 'domain_mismatch');
});

test('a v6 backup upgrades by naming what it used to leave implied', async () => {
  const legacy = toV7Shape(structuredClone(await createFile()));
  legacy.formatVersion = 6;
  legacy.currency = 'COP';
  // Roll the payload back to the v6 shape: one rate, no base currency, and rows
  // whose snapshot currencies were inferable only because COP/USD was the only
  // possible pair.
  legacy.data.exchangeRate = legacy.data.exchangeRates[0] ?? null;
  delete legacy.data.exchangeRates;
  delete legacy.data.baseCurrencyCode;
  for (const row of legacy.data.transactions) {
    delete row.baseCurrencyCode;
    delete row.exchangeRateBaseCode;
    delete row.exchangeRateQuoteCode;
  }
  await resign(legacy);

  const data = await validate(legacy);

  assert.equal(data.baseCurrencyCode, 'COP');
  assert.equal(data.exchangeRates.length, 1);
  assert.equal(data.exchangeRates[0].id, 'USD-COP');
  for (const row of data.transactions) {
    assert.equal(row.baseCurrencyCode, row.type === 'transfer' ? null : 'COP');
    // Amounts are labelled, never converted.
    if (row.exchangeRateScaled === null) {
      assert.equal(row.exchangeRateBaseCode, null);
      assert.equal(row.exchangeRateQuoteCode, null);
    } else {
      assert.equal(row.exchangeRateBaseCode, 'USD');
      assert.equal(row.exchangeRateQuoteCode, 'COP');
    }
  }
});

test('a v7 backup carries its own base currency through validation', async () => {
  const data = representativeData();
  data.baseCurrencyCode = 'EUR';
  // With EUR as the base, a COP row is the foreign one and needs a snapshot.
  data.accounts = data.accounts.map((account) => ({ ...account, currency: 'EUR' }));
  data.transactions = data.transactions.map((row) => ({
    ...row,
    currency: 'EUR',
    baseCurrencyCode: row.type === 'transfer' ? null : 'EUR',
    destinationCurrencyCode: row.type === 'transfer' ? 'EUR' : null,
    exchangeRateScaled: null,
    exchangeRateScale: null,
    exchangeRateBaseCode: null,
    exchangeRateQuoteCode: null,
    exchangeRateDate: null,
    exchangeRateSource: null,
  }));
  data.recurringTransactions = data.recurringTransactions.map((row) => ({ ...row, currency: 'EUR' }));
  data.recurringOccurrences = data.recurringOccurrences.map((row) => ({ ...row, currency: 'EUR' }));
  data.investmentValuations = data.investmentValuations.map((row) => ({ ...row, currencyCode: 'EUR' }));
  data.exchangeRates = [];

  const file = await createFile(data);

  assert.equal(file.currency, 'EUR', 'the envelope names the base currency, not a fixed COP');
  const restored = await validate(file);
  assert.equal(restored.baseCurrencyCode, 'EUR');
});

/* ------------------------------------------------- format v8: assets and loans */

const text = getMessagesFor('en').backup.validation;

/** Like `invalid`, but pinned to the exact rule so a side effect cannot satisfy it. */
async function rejectsWith(mutator, expectedCode, expectedMessage) {
  const file = structuredClone(await createFile());
  mutator(file);
  await resign(file);
  await assert.rejects(
    () => validate(file),
    (error) => error instanceof BackupValidationError
      && error.issues.some((item) => item.code === expectedCode && item.message === expectedMessage),
  );
}

const loanPayment = (file) => file.data.transactions.find((row) => row.id === 'loan-payment');

test('a v8 backup round-trips assets, valuations, loans, a loan payment, and an adjustment', async () => {
  const data = representativeData();
  const restored = await validate(await createFile(data));

  assert.deepEqual(restored.assets, [...data.assets].sort((a, b) => a.id.localeCompare(b.id)));
  assert.deepEqual(restored.assetValuations, data.assetValuations);
  assert.deepEqual(restored.loanAccounts, data.loanAccounts);
  assert.deepEqual(restored.loanBalanceAdjustments, data.loanBalanceAdjustments);
  assert.equal(restored.accounts.find((row) => row.id === 'mortgage').type, 'loan');

  const payment = restored.transactions.find((row) => row.id === 'loan-payment');
  assert.equal(payment.type, 'expense');
  assert.equal(payment.amount, 1_500_000);
  assert.equal(payment.loanAccountId, 'mortgage');
  assert.equal(payment.loanPrincipalMinor, 600_000);
  // Every other row carries explicit nulls, not missing keys.
  for (const row of restored.transactions.filter((candidate) => candidate.id !== 'loan-payment')) {
    assert.equal(row.loanAccountId, null);
    assert.equal(row.loanPrincipalMinor, null);
  }
});

test('a v7 backup upgrades with empty asset and loan collections and null loan fields', async () => {
  const legacy = toV7Shape(structuredClone(await createFile()));
  await resign(legacy);

  const data = await validate(legacy);

  assert.deepEqual(data.assets, []);
  assert.deepEqual(data.assetValuations, []);
  assert.deepEqual(data.loanAccounts, []);
  assert.deepEqual(data.loanBalanceAdjustments, []);
  assert.equal(data.transactions.length, 5);
  assert.equal(data.transactions.every((row) => row.loanAccountId === null && row.loanPrincipalMinor === null), true);
  assert.equal(data.transactions.find((row) => row.id === 'income').amount, 300_000);
});

test('a v7 file cannot contain a loan account', async () => {
  const legacy = toV7Shape(structuredClone(await createFile()));
  legacy.data.accounts.push({ ...legacy.data.accounts[0], id: 'loan', name: 'Loan', type: 'loan' });
  legacy.summary.accounts = legacy.data.accounts.length;
  await resign(legacy);
  await assert.rejects(
    () => validate(legacy),
    (error) => error instanceof BackupValidationError && error.issues.some((item) => item.path === `data.accounts[${legacy.data.accounts.length - 1}].type`),
  );
});

test('rejects malformed asset and asset-value rows', async () => {
  await invalid((file) => { file.data.assets[0].type = 'boat'; }, 'invalid_value');
  await invalid((file) => { file.data.assets[0].currency = 'XYZ'; }, 'domain_mismatch');
  await invalid((file) => { file.data.assets[0].name = '  '; }, 'invalid_value');
  await rejectsWith((file) => { file.data.assets[0].isArchived = true; }, 'domain_mismatch', text.assetArchiveFieldsPaired);
  await rejectsWith((file) => { file.data.assets.find((row) => row.isArchived).archivedAt = null; }, 'domain_mismatch', text.assetArchiveFieldsPaired);
  await invalid((file) => { file.data.assetValuations[0].valueMinor = -1; }, 'invalid_value');
  await invalid((file) => { file.data.assetValuations[0].valueMinor = 1.5; }, 'invalid_value');
  await invalid((file) => { file.data.assetValuations[0].valuationDate = '2026-02-30'; }, 'invalid_value');
  await invalid((file) => { file.data.assets.push({ ...file.data.assets[0] }); }, 'duplicate_id');
  await rejectsWith((file) => { file.data.assetValuations[0].assetId = 'ghost'; }, 'missing_reference', text.assetValuationMissingAsset('flat-2026-01'));
  await rejectsWith((file) => {
    file.data.assetValuations.push({ ...file.data.assetValuations[0], id: 'flat-again' });
  }, 'duplicate_constraint', text.duplicateAssetValuation);
});

test('rejects loan metadata that does not match the database rules', async () => {
  await rejectsWith((file) => { file.data.loanAccounts = []; }, 'missing_reference', text.loanAccountWithoutMetadata('mortgage'));
  await rejectsWith((file) => { file.data.loanAccounts[0].accountId = 'checking'; }, 'domain_mismatch', text.loanMetadataMustReferenceLoan('checking'));
  await rejectsWith((file) => { file.data.loanAccounts[0].accountId = 'ghost'; }, 'missing_reference', text.loanMetadataMissingAccount('ghost'));
  await rejectsWith((file) => {
    file.data.loanAccounts.push({ ...file.data.loanAccounts[0] });
  }, 'duplicate_constraint', text.duplicateLoanMetadata);
  await rejectsWith((file) => { file.data.loanAccounts[0].assetId = 'ghost'; }, 'missing_reference', text.loanMetadataMissingAsset('mortgage'));
  await rejectsWith((file) => { file.data.loanAccounts[0].paymentCategoryId = 'salary'; }, 'domain_mismatch', text.loanMetadataCategoryMustBeExpense('mortgage'));
  await rejectsWith((file) => { file.data.loanAccounts[0].paymentCategoryId = 'ghost'; }, 'missing_reference', text.loanMetadataMissingCategory('mortgage'));
  await invalid((file) => { file.data.loanAccounts[0].paymentDay = 32; }, 'invalid_value');
  await invalid((file) => { file.data.loanAccounts[0].paymentDay = 0; }, 'invalid_value');
  await invalid((file) => { file.data.loanAccounts[0].monthlyPaymentMinor = 0; }, 'invalid_value');

  // An unlinked loan with no defaults is legitimate.
  const file = structuredClone(await createFile());
  Object.assign(file.data.loanAccounts[0], { assetId: null, monthlyPaymentMinor: null, paymentDay: null, paymentCategoryId: null });
  await resign(file);
  const restored = await validate(file);
  assert.equal(restored.loanAccounts[0].assetId, null);
});

test('rejects balance adjustments that do not belong to a loan', async () => {
  await rejectsWith((file) => { file.data.loanBalanceAdjustments[0].accountId = 'checking'; }, 'domain_mismatch', text.adjustmentMustReferenceLoan('uvr-july'));
  await rejectsWith((file) => { file.data.loanBalanceAdjustments[0].accountId = 'ghost'; }, 'missing_reference', text.adjustmentMissingAccount('uvr-july'));
  await invalid((file) => { file.data.loanBalanceAdjustments[0].amountMinor = 0; }, 'invalid_value');
  await invalid((file) => { file.data.loanBalanceAdjustments[0].statementBalanceMinor = -1; }, 'invalid_value');
  await invalid((file) => { file.data.loanBalanceAdjustments[0].adjustmentDate = '2026-13-01'; }, 'invalid_value');
  await invalid((file) => { file.data.loanBalanceAdjustments.push({ ...file.data.loanBalanceAdjustments[0] }); }, 'duplicate_id');
});

test('rejects loan payments that break the cuota rules', async () => {
  await rejectsWith((file) => { loanPayment(file).loanPrincipalMinor = null; }, 'domain_mismatch', text.loanPaymentFieldsPaired);
  await rejectsWith((file) => { loanPayment(file).loanAccountId = null; }, 'domain_mismatch', text.loanPaymentFieldsPaired);
  await rejectsWith((file) => {
    Object.assign(loanPayment(file), { type: 'income', categoryId: 'salary' });
  }, 'domain_mismatch', text.loanPaymentMustBeExpense);
  await rejectsWith((file) => { loanPayment(file).loanPrincipalMinor = 1_500_001; }, 'domain_mismatch', text.loanPrincipalExceedsAmount);
  await invalid((file) => { loanPayment(file).loanPrincipalMinor = -1; }, 'invalid_value');
  await rejectsWith((file) => { loanPayment(file).loanAccountId = 'checking'; }, 'domain_mismatch', text.loanPaymentFromLoanItself);
  await rejectsWith((file) => { loanPayment(file).loanAccountId = 'savings'; }, 'domain_mismatch', text.loanPaymentMustReferenceLoan('loan-payment'));
  await rejectsWith((file) => { loanPayment(file).loanAccountId = 'ghost'; }, 'missing_reference', text.loanPaymentMissingLoan('loan-payment'));
  await rejectsWith((file) => {
    file.data.accounts.find((row) => row.id === 'mortgage').currency = 'USD';
  }, 'domain_mismatch', text.loanPaymentCurrencyMismatch('loan-payment'));

  // Principal 0 (an interest-only cuota) and principal = amount are both valid.
  for (const principal of [0, 1_500_000]) {
    const file = structuredClone(await createFile());
    loanPayment(file).loanPrincipalMinor = principal;
    await resign(file);
    const restored = await validate(file);
    assert.equal(restored.transactions.find((row) => row.id === 'loan-payment').loanPrincipalMinor, principal);
  }
});

test('rejects a refund of a loan payment', async () => {
  await rejectsWith((file) => {
    file.data.transactions.push(transaction('refund-cuota', {
      type: 'refund', amount: 10_000, categoryId: null, originalTransactionId: 'loan-payment', transactionDate: '2026-07-17',
    }));
  }, 'domain_mismatch', text.refundOfLoanPayment('refund-cuota'));
});

test('summary counts for the new collections are checked', async () => {
  await rejectsWith((file) => { file.summary.assets = 3; }, 'domain_mismatch', text.summaryCountMismatch('assets'));
  await rejectsWith((file) => { file.summary.loanBalanceAdjustments = 0; }, 'domain_mismatch', text.summaryCountMismatch('loanBalanceAdjustments'));
  await invalid((file) => { delete file.summary.loanAccounts; }, 'invalid_value');
  await invalid((file) => { delete file.data.assetValuations; }, 'invalid_structure');
});
