import { asc, desc, eq, sql } from 'drizzle-orm';

import { database } from '@/database/client';
import { accounts, assets, assetValuations, loanAccounts } from '@/database/schema';
import type { CurrencyCode } from '@/features/currency/currency';
import type { NewLoanRecords } from '@/features/loans/loan.types';
import type { AssetRepository, AssetUpdate } from './asset.repository';
import type { Asset, AssetType, AssetValuation } from './asset.types';

type AssetRow = typeof assets.$inferSelect;

function mapAsset(row: AssetRow): Asset {
  return { ...row, type: row.type as AssetType, currency: row.currency as CurrencyCode };
}

export class SQLiteAssetRepository implements AssetRepository {
  async create(asset: Asset, valuation: AssetValuation, loan: NewLoanRecords | null): Promise<void> {
    await database.transaction(async (tx) => {
      await tx.insert(assets).values(asset);
      await tx.insert(assetValuations).values(valuation);
      if (loan) {
        await tx.insert(accounts).values(loan.account);
        await tx.insert(loanAccounts).values(loan.metadata);
      }
    });
  }

  async update(id: string, update: AssetUpdate): Promise<void> {
    await database.update(assets).set(update).where(eq(assets.id, id));
  }

  async findById(id: string): Promise<Asset | null> {
    const row = await database.query.assets.findFirst({ where: eq(assets.id, id) });
    return row ? mapAsset(row) : null;
  }

  async list(includeArchived: boolean): Promise<Asset[]> {
    const rows = await database
      .select()
      .from(assets)
      .where(includeArchived ? undefined : eq(assets.isArchived, false))
      .orderBy(asc(assets.isArchived), asc(assets.createdAt));
    return rows.map(mapAsset);
  }

  async setArchived(id: string, archivedAt: string | null, updatedAt: string): Promise<void> {
    await database
      .update(assets)
      .set({ isArchived: archivedAt !== null, archivedAt, updatedAt })
      .where(eq(assets.id, id));
  }

  async delete(id: string): Promise<void> {
    // Valuations cascade and loans are unlinked by their foreign keys.
    await database.delete(assets).where(eq(assets.id, id));
  }

  async listValuations(assetId: string): Promise<AssetValuation[]> {
    return database
      .select()
      .from(assetValuations)
      .where(eq(assetValuations.assetId, assetId))
      .orderBy(desc(assetValuations.valuationDate));
  }

  async latestValuations(): Promise<Map<string, AssetValuation>> {
    const rows = await database
      .select()
      .from(assetValuations)
      .where(sql`${assetValuations.valuationDate} = (
        select max(latest.valuation_date) from asset_valuations as latest
        where latest.asset_id = ${assetValuations.assetId}
      )`);
    return new Map(rows.map((row) => [row.assetId, row]));
  }

  async findValuation(id: string): Promise<AssetValuation | null> {
    const row = await database.query.assetValuations.findFirst({ where: eq(assetValuations.id, id) });
    return row ?? null;
  }

  async findValuationByDate(assetId: string, valuationDate: string): Promise<AssetValuation | null> {
    const [row] = await database
      .select()
      .from(assetValuations)
      .where(sql`${assetValuations.assetId} = ${assetId} and ${assetValuations.valuationDate} = ${valuationDate}`)
      .limit(1);
    return row ?? null;
  }

  async createValuation(valuation: AssetValuation): Promise<void> {
    await database.insert(assetValuations).values(valuation);
  }

  async updateValuation(id: string, update: Pick<AssetValuation, 'valueMinor' | 'note' | 'updatedAt'>): Promise<void> {
    await database.update(assetValuations).set(update).where(eq(assetValuations.id, id));
  }

  async deleteValuation(id: string): Promise<void> {
    await database.delete(assetValuations).where(eq(assetValuations.id, id));
  }
}
