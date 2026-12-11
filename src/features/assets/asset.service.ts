/**
 * Assets: things the user owns outside their accounts (a flat, a car), valued by
 * hand with a dated history. A value change never creates a transaction: it moves
 * total net worth, never income or expenses. Loans that finance an asset are loan
 * accounts linked to it. See docs/decisions/0010-assets-and-loans.md.
 */
import { estimateBaseTotal, type EstimatedNetWorth } from '@/features/accounts/account.service';
import type { AccountWithBalance } from '@/features/accounts/account.types';
import { isSupportedCurrency, type CurrencyCode } from '@/features/currency/currency';
import type { ValuationRates } from '@/features/exchange-rates/valuation-rates';
import type { LoanService } from '@/features/loans/loan.service';
import type { LoanView, NewLoanRecords } from '@/features/loans/loan.types';
import { notifyFinancialDataChanged, type FinancialDataChange } from '@/features/transactions/financial-data-events';
import { isValidCalendarDate } from '@/features/transactions/transaction-date';
import {
  defaultPremiumCheck,
  requirePremium,
  type PremiumCheck,
} from '@/features/premium/premium-guard';
import { getMessages } from '@/i18n/messages';
import type { AssetRepository } from './asset.repository';
import {
  assetTypes,
  type Asset,
  type AssetActionErrorCode,
  type AssetInput,
  type AssetValidationErrors,
  type AssetValuation,
  type AssetValuationInput,
  type AssetView,
  type NewAssetInput,
} from './asset.types';

const MAX_NAME_LENGTH = 80;
const MAX_NOTE_LENGTH = 200;

export class AssetValidationError extends Error {
  readonly isAssetValidationError = true;

  constructor(public readonly fields: AssetValidationErrors) {
    super('Asset validation failed.');
  }
}

export function isAssetValidationError(value: unknown): value is AssetValidationError {
  return value instanceof Error && (value as AssetValidationError).isAssetValidationError === true;
}

export class AssetActionError extends Error {
  readonly isAssetActionError = true;

  constructor(
    public readonly code: AssetActionErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export function isAssetActionError(value: unknown): value is AssetActionError {
  return value instanceof Error && (value as AssetActionError).isAssetActionError === true;
}

function trimOrNull(value: string | null): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
}

export function validateAssetInput(input: AssetInput): AssetValidationErrors {
  const t = getMessages().assets.validation;
  const errors: AssetValidationErrors = {};
  const name = input.name.trim();
  if (!name) errors.name = t.nameRequired;
  else if (name.length > MAX_NAME_LENGTH) errors.name = t.nameTooLong;
  if (!(assetTypes as readonly string[]).includes(input.type)) errors.type = t.typeRequired;
  if (!isSupportedCurrency(input.currency)) errors.currency = t.currencyUnsupported;
  if (input.note && input.note.trim().length > MAX_NOTE_LENGTH) errors.note = t.noteTooLong;
  return errors;
}

function validateValue(valueMinor: number, valuationDate: string, errors: AssetValidationErrors): void {
  const t = getMessages().assets.validation;
  if (!Number.isSafeInteger(valueMinor) || valueMinor < 0) errors.value = t.valueInvalid;
  if (!isValidCalendarDate(valuationDate)) errors.valuationDate = t.dateInvalid;
}

/**
 * The owner's part of an asset: its value minus the debt of its linked loans.
 * Stays in the asset's currency when every loan shares it, and falls back to the
 * base currency otherwise; unknown (null) when a needed rate is missing.
 */
export function summarizeAsset(
  asset: Asset,
  latestValuation: AssetValuation | null,
  loans: LoanView[],
  rates: ValuationRates,
): AssetView {
  const valueMinor = latestValuation?.valueMinor ?? null;
  let equity: AssetView['equity'] = null;
  if (valueMinor !== null) {
    if (loans.every((loan) => loan.account.currency === asset.currency)) {
      const debt = loans.reduce((sum, loan) => sum + loan.debtMinor, 0);
      equity = { amountMinor: valueMinor - debt, currency: asset.currency };
    } else {
      const total = estimateBaseTotal(
        [
          { balance: valueMinor, currency: asset.currency },
          ...loans.map((loan) => ({ balance: -loan.debtMinor, currency: loan.account.currency })),
        ],
        rates,
      );
      equity = total.totalBaseMinor === null ? null : { amountMinor: total.totalBaseMinor, currency: rates.baseCurrency };
    }
  }

  let ownershipBasisPoints: number | null = null;
  if (equity && valueMinor !== null && valueMinor > 0) {
    const value = equity.currency === asset.currency ? valueMinor : rates.toBase(valueMinor, asset.currency);
    if (value !== null && value > 0) {
      ownershipBasisPoints = Math.max(0, Math.min(10_000, Math.round((equity.amountMinor / value) * 10_000)));
    }
  }

  return { asset, latestValuation, valueMinor, loans, equity, ownershipBasisPoints };
}

export type NetWorthBreakdown = {
  /** Bank, cash, cards and investments — the money you can move. */
  financial: EstimatedNetWorth;
  /** Financial net worth plus active assets, minus every loan. */
  total: EstimatedNetWorth;
  assets: EstimatedNetWorth;
  loans: EstimatedNetWorth;
  /** Whether the user tracks any asset or loan; without them, total equals financial. */
  hasAssetsOrLoans: boolean;
};

/**
 * Both net worth figures. `accounts` must already carry investment accounts at
 * their current value (see withInvestmentCurrentValues); archived assets are sold
 * and count for nothing, while archived accounts keep counting their balance.
 */
export function summarizeNetWorth(
  accounts: readonly AccountWithBalance[],
  activeAssets: readonly { valueMinor: number | null; currency: CurrencyCode }[],
  rates: ValuationRates,
): NetWorthBreakdown {
  const loanAccounts = accounts.filter((account) => account.type === 'loan');
  const financialAccounts = accounts.filter((account) => account.type !== 'loan');
  const assetItems = activeAssets.map((asset) => ({ balance: asset.valueMinor ?? 0, currency: asset.currency }));
  return {
    financial: estimateBaseTotal(financialAccounts, rates),
    total: estimateBaseTotal([...accounts, ...assetItems], rates),
    assets: estimateBaseTotal(assetItems, rates),
    loans: estimateBaseTotal(loanAccounts, rates),
    hasAssetsOrLoans: loanAccounts.length > 0 || activeAssets.length > 0,
  };
}

type AssetServiceOptions = {
  createId: () => string;
  now?: () => string;
  notifyChanged?: (change: FinancialDataChange) => void;
  isPremium?: PremiumCheck;
};

export class AssetService {
  private readonly createId: () => string;
  private readonly now: () => string;
  private readonly notifyChanged: (change: FinancialDataChange) => void;
  private readonly isPremium: PremiumCheck;

  constructor(
    private readonly repository: AssetRepository,
    private readonly loans: LoanService,
    options: AssetServiceOptions,
  ) {
    this.createId = options.createId;
    this.now = options.now ?? (() => new Date().toISOString());
    this.notifyChanged = options.notifyChanged ?? notifyFinancialDataChanged;
    this.isPremium = options.isPremium ?? defaultPremiumCheck;
  }

  async listViews(rates: ValuationRates, includeArchived = false): Promise<AssetView[]> {
    const [assets, latest, loans] = await Promise.all([
      this.repository.list(includeArchived),
      this.repository.latestValuations(),
      this.loans.list(true),
    ]);
    return assets.map((asset) => summarizeAsset(
      asset,
      latest.get(asset.id) ?? null,
      loans.filter((loan) => loan.metadata.assetId === asset.id),
      rates,
    ));
  }

  async getView(id: string, rates: ValuationRates): Promise<AssetView | null> {
    const asset = await this.repository.findById(id);
    if (!asset) return null;
    const [valuations, loans] = await Promise.all([this.repository.listValuations(id), this.loans.list(true)]);
    return summarizeAsset(asset, valuations[0] ?? null, loans.filter((loan) => loan.metadata.assetId === id), rates);
  }

  listValuations(assetId: string): Promise<AssetValuation[]> {
    return this.repository.listValuations(assetId);
  }

  async create(input: NewAssetInput): Promise<{ asset: Asset; loan: NewLoanRecords | null }> {
    requirePremium('assetsAndLoans', this.isPremium);
    const errors = validateAssetInput(input);
    validateValue(input.valueMinor, input.valuationDate, errors);
    let loan: NewLoanRecords | null = null;
    if (input.loan) {
      try {
        // Prepared without the asset id (the asset does not exist yet) and linked below.
        loan = await this.loans.prepare({ ...input.loan, assetId: null });
      } catch (cause) {
        if (Object.keys(errors).length > 0) throw new AssetValidationError(errors);
        throw cause;
      }
    }
    if (Object.keys(errors).length > 0) throw new AssetValidationError(errors);

    const timestamp = this.now();
    const asset: Asset = {
      id: this.createId(),
      name: input.name.trim(),
      type: input.type,
      currency: input.currency,
      note: trimOrNull(input.note),
      isArchived: false,
      archivedAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    const valuation: AssetValuation = {
      id: this.createId(),
      assetId: asset.id,
      valueMinor: input.valueMinor,
      valuationDate: input.valuationDate,
      note: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    const linkedLoan = loan ? { ...loan, metadata: { ...loan.metadata, assetId: asset.id } } : null;
    await this.repository.create(asset, valuation, linkedLoan);
    this.notifyChanged(linkedLoan
      ? { kind: 'account', operation: 'create', accountId: linkedLoan.account.id }
      : { kind: 'unspecified' });
    return { asset, loan: linkedLoan };
  }

  async update(id: string, input: AssetInput): Promise<void> {
    const current = await this.requireAsset(id);
    const errors = validateAssetInput(input);
    // Every valuation is in the asset's currency; changing it would silently
    // reinterpret the whole history.
    if (input.currency !== current.currency) errors.currency = getMessages().assets.validation.currencyLocked;
    if (Object.keys(errors).length > 0) throw new AssetValidationError(errors);
    await this.repository.update(id, {
      name: input.name.trim(),
      type: input.type,
      note: trimOrNull(input.note),
      updatedAt: this.now(),
    });
    this.notifyChanged({ kind: 'unspecified' });
  }

  /** Marks the asset as no longer owned (sold); it stops counting in net worth. */
  async archive(id: string): Promise<void> {
    await this.requireAsset(id);
    const timestamp = this.now();
    await this.repository.setArchived(id, timestamp, timestamp);
    this.notifyChanged({ kind: 'unspecified' });
  }

  async restore(id: string): Promise<void> {
    await this.requireAsset(id);
    await this.repository.setArchived(id, null, this.now());
    this.notifyChanged({ kind: 'unspecified' });
  }

  async delete(id: string): Promise<void> {
    await this.requireAsset(id);
    await this.repository.delete(id);
    this.notifyChanged({ kind: 'unspecified' });
  }

  /** Records the value on a date; a second value on the same date replaces the first. */
  async recordValuation(input: AssetValuationInput): Promise<void> {
    // The asset and its last valuation stay visible when Premium lapses; adding a
    // new valuation is what stops (ADR 0011).
    requirePremium('assetsAndLoans', this.isPremium);
    await this.requireAsset(input.assetId);
    const errors: AssetValidationErrors = {};
    validateValue(input.valueMinor, input.valuationDate, errors);
    const note = trimOrNull(input.note);
    if (note && note.length > MAX_NOTE_LENGTH) errors.note = getMessages().assets.validation.noteTooLong;
    if (Object.keys(errors).length > 0) throw new AssetValidationError(errors);

    const timestamp = this.now();
    const existing = await this.repository.findValuationByDate(input.assetId, input.valuationDate);
    if (existing) {
      await this.repository.updateValuation(existing.id, { valueMinor: input.valueMinor, note, updatedAt: timestamp });
    } else {
      await this.repository.createValuation({
        id: this.createId(),
        assetId: input.assetId,
        valueMinor: input.valueMinor,
        valuationDate: input.valuationDate,
        note,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    }
    this.notifyChanged({ kind: 'unspecified' });
  }

  async deleteValuation(id: string): Promise<void> {
    const valuation = await this.repository.findValuation(id);
    if (!valuation) {
      throw new AssetActionError('valuation_not_found', getMessages().assets.errors.valuationNotFound);
    }
    const history = await this.repository.listValuations(valuation.assetId);
    if (history.length <= 1) {
      throw new AssetActionError('last_valuation', getMessages().assets.errors.lastValuation);
    }
    await this.repository.deleteValuation(id);
    this.notifyChanged({ kind: 'unspecified' });
  }

  private async requireAsset(id: string): Promise<Asset> {
    const asset = await this.repository.findById(id);
    if (!asset) throw new AssetActionError('asset_not_found', getMessages().assets.errors.notFound);
    return asset;
  }
}
