import { useLocalSearchParams } from 'expo-router';

import { AssetForm } from '@/features/assets/components/asset-form';

export default function AssetFormRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return <AssetForm assetId={id} />;
}
