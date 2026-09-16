import { useCallback, useState } from 'react';

import { toUserMessage } from '@/errors/user-error';
import { loadValuationRates } from '@/features/exchange-rates/exchange-rates';
import { ValuationRates } from '@/features/exchange-rates/valuation-rates';
import { loanService } from '@/features/loans/loans';
import type { LoanView } from '@/features/loans/loan.types';
import { getBaseCurrency } from '@/features/settings/settings';
import { useFinancialDataRefresh } from '@/hooks/use-financial-data-refresh';
import { getMessages } from '@/i18n/messages';
import { assetService } from './assets';
import type { AssetValuation, AssetView } from './asset.types';

/** Every asset and loan (archived included) for the Accounts overview. */
export function useAssetsOverview() {
  const [assets, setAssets] = useState<AssetView[]>([]);
  const [loans, setLoans] = useState<LoanView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const rates = await loadValuationRates();
      const [loadedAssets, loadedLoans] = await Promise.all([
        assetService.listViews(rates, true),
        loanService.list(true),
      ]);
      setAssets(loadedAssets);
      setLoans(loadedLoans);
    } catch (cause) {
      setError(toUserMessage(cause, getMessages().assets.details.loadListError));
    } finally {
      setLoading(false);
    }
  }, []);

  useFinancialDataRefresh(load);

  return { assets, loans, loading, error, reload: load };
}

/** One asset with its value history, the loans it can still link, and the rates. */
export function useAssetDetails(assetId: string) {
  const [view, setView] = useState<AssetView | null>(null);
  const [valuations, setValuations] = useState<AssetValuation[]>([]);
  const [unlinkedLoans, setUnlinkedLoans] = useState<LoanView[]>([]);
  const [rates, setRates] = useState<ValuationRates>(() => new ValuationRates(getBaseCurrency(), new Map()));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();

  const load = useCallback(async () => {
    setLoading(true);
    setError(undefined);
    try {
      const loadedRates = await loadValuationRates();
      const [loadedView, loadedValuations, activeLoans] = await Promise.all([
        assetService.getView(assetId, loadedRates),
        assetService.listValuations(assetId),
        loanService.list(false),
      ]);
      setRates(loadedRates);
      setView(loadedView);
      setValuations(loadedValuations);
      setUnlinkedLoans(activeLoans.filter((loan) => loan.metadata.assetId === null));
    } catch (cause) {
      setError(toUserMessage(cause, getMessages().assets.details.loadError));
    } finally {
      setLoading(false);
    }
  }, [assetId]);

  useFinancialDataRefresh(load);

  return { view, valuations, unlinkedLoans, rates, loading, error, reload: load };
}
