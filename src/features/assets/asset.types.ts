import type { CurrencyCode } from '@/features/currency/currency';
import type { LoanInput, LoanView } from '@/features/loans/loan.types';

export const assetTypes = ['property', 'vehicle', 'other'] as const;

export type AssetType = (typeof assetTypes)[number];

/** Something the user owns outside their accounts, valued by hand. */
export type Asset = {
  id: string;
  name: string;
  type: AssetType;
  /** The currency every valuation of this asset is in. Fixed after creation. */
  currency: CurrencyCode;
  note: string | null;
  isArchived: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AssetValuation = {
  id: string;
  assetId: string;
  valueMinor: number;
  valuationDate: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AssetInput = {
  name: string;
  type: AssetType;
  currency: CurrencyCode;
  note: string | null;
};

/** A new asset with its first value, and optionally the loan that finances it. */
export type NewAssetInput = AssetInput & {
  valueMinor: number;
  valuationDate: string;
  loan: Omit<LoanInput, 'assetId'> | null;
};

export type AssetValuationInput = {
  assetId: string;
  valueMinor: number;
  valuationDate: string;
  note: string | null;
};

export type AssetField = 'name' | 'type' | 'currency' | 'note' | 'value' | 'valuationDate';

export type AssetValidationErrors = Partial<Record<AssetField, string>>;

/** An asset as the Accounts overview and the asset screen show it. */
export type AssetView = {
  asset: Asset;
  latestValuation: AssetValuation | null;
  /** Latest value in the asset's currency; null before any valuation. */
  valueMinor: number | null;
  /** Loans linked to this asset. */
  loans: LoanView[];
  /**
   * The owner's part: value minus linked debt. In the asset's currency when every
   * linked loan shares it, otherwise in the base currency; null when a currency has
   * no exchange rate.
   */
  equity: { amountMinor: number; currency: CurrencyCode } | null;
  /** Equity as a share of the value, in basis points (0-10000); null when unknown. */
  ownershipBasisPoints: number | null;
};

export type AssetActionErrorCode = 'asset_not_found' | 'last_valuation' | 'valuation_not_found';
