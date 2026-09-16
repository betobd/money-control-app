import type { NewLoanRecords } from '@/features/loans/loan.types';
import type { Asset, AssetValuation } from './asset.types';

export type AssetUpdate = Pick<Asset, 'name' | 'type' | 'note' | 'updatedAt'>;

export interface AssetRepository {
  /** Inserts the asset, its first valuation and, when given, its loan — atomically. */
  create(asset: Asset, valuation: AssetValuation, loan: NewLoanRecords | null): Promise<void>;
  update(id: string, update: AssetUpdate): Promise<void>;
  findById(id: string): Promise<Asset | null>;
  list(includeArchived: boolean): Promise<Asset[]>;
  setArchived(id: string, archivedAt: string | null, updatedAt: string): Promise<void>;
  /** Deletes the asset and its valuations; linked loans are unlinked, never deleted. */
  delete(id: string): Promise<void>;
  listValuations(assetId: string): Promise<AssetValuation[]>;
  /** The latest valuation of every asset, keyed by asset id. */
  latestValuations(): Promise<Map<string, AssetValuation>>;
  findValuation(id: string): Promise<AssetValuation | null>;
  findValuationByDate(assetId: string, valuationDate: string): Promise<AssetValuation | null>;
  createValuation(valuation: AssetValuation): Promise<void>;
  updateValuation(id: string, update: Pick<AssetValuation, 'valueMinor' | 'note' | 'updatedAt'>): Promise<void>;
  deleteValuation(id: string): Promise<void>;
}
