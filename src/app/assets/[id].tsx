import { useLocalSearchParams } from 'expo-router';

import { AssetDetailsScreen } from '@/features/assets/components/asset-details-screen';

export default function AssetDetailsScreenRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <AssetDetailsScreen assetId={id} />;
}
