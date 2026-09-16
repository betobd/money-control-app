import { randomUUID } from 'expo-crypto';

import { loanService } from '@/features/loans/loans';
import { AssetService } from './asset.service';
import { SQLiteAssetRepository } from './sqlite-asset.repository';

export const assetService = new AssetService(new SQLiteAssetRepository(), loanService, { createId: randomUUID });

export * from './asset.types';
export {
  AssetActionError,
  AssetValidationError,
  isAssetActionError,
  isAssetValidationError,
  summarizeAsset,
  summarizeNetWorth,
  validateAssetInput,
  type NetWorthBreakdown,
} from './asset.service';
