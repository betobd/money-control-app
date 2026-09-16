import type { SymbolViewProps } from 'expo-symbols';

import { IconChip } from '@/components/icon-chip';
import { useAppTheme } from '@/hooks/use-app-theme';
import type { AssetType } from '../asset.types';

const assetIcons: Record<AssetType, SymbolViewProps['name']> = {
  property: { ios: 'house.fill', android: 'home', web: 'home' },
  vehicle: { ios: 'car.fill', android: 'directions_car', web: 'directions_car' },
  other: { ios: 'shippingbox.fill', android: 'inventory_2', web: 'inventory_2' },
};

export function assetTypeIcon(type: AssetType): SymbolViewProps['name'] {
  return assetIcons[type];
}

export function AssetTypeIcon({ type, size = 40 }: { type: AssetType; size?: number }) {
  const theme = useAppTheme();
  return <IconChip background={theme.tintIncome} color={theme.income} icon={assetIcons[type]} iconSize={20} size={size} />;
}
