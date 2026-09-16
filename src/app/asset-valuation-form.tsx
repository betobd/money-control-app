import { useLocalSearchParams } from 'expo-router';

import { AssetValuationForm } from '@/features/assets/components/asset-valuation-form';

export default function AssetValuationFormRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AssetValuationForm assetId={id} />;
}
