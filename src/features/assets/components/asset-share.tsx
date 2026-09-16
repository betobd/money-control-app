import { StyleSheet, Text, View } from 'react-native';

import { ProgressBar } from '@/components/progress-bar';
import { spacing, typography } from '@/constants/theme';
import { formatMoneyWithSymbol } from '@/features/currency/currency';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useMessages } from '@/i18n/use-messages';
import type { AssetView } from '../asset.types';

/** Formats basis points (0-10000) as a whole percentage. */
export function formatOwnershipPercent(basisPoints: number): string {
  return `${Math.round(basisPoints / 100)}%`;
}

/** "Your share" of an asset: value minus its linked debt, with the owned percentage. */
export function AssetShare({ view, label }: { view: AssetView; label: string }) {
  const theme = useAppTheme();
  const t = useMessages();
  const { equity, ownershipBasisPoints } = view;
  const amount = equity ? formatMoneyWithSymbol(equity.amountMinor, equity.currency) : null;
  const percent = ownershipBasisPoints === null ? null : formatOwnershipPercent(ownershipBasisPoints);

  return (
    <View
      accessibilityLabel={amount === null
        ? `${label}, ${t.assets.card.shareUnavailable}`
        : percent === null ? `${label}, ${amount}` : t.assets.card.shareAccessibilityLabel(amount, percent)}
      style={styles.container}>
      <View style={styles.row}>
        <Text style={[styles.label, { color: theme.secondaryText }]}>{label}</Text>
        {amount === null ? (
          <Text style={[styles.unavailable, { color: theme.warning }]}>{t.assets.card.shareUnavailable}</Text>
        ) : (
          <Text numberOfLines={1} style={[styles.value, { color: equity && equity.amountMinor < 0 ? theme.expense : theme.primaryText }]}>
            {amount}
          </Text>
        )}
      </View>
      {percent !== null && ownershipBasisPoints !== null ? (
        <View style={styles.percentRow}>
          <ProgressBar color={theme.income} style={styles.bar} value={ownershipBasisPoints / 10_000} />
          <Text style={[styles.percent, { color: theme.income }]}>{t.assets.card.sharePercent(percent)}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  row: { alignItems: 'baseline', flexDirection: 'row', gap: spacing.md, justifyContent: 'space-between' },
  label: { ...typography.caption, flexShrink: 1 },
  value: { ...typography.moneyRow, flexShrink: 1, textAlign: 'right' },
  unavailable: { ...typography.caption, flexShrink: 1, textAlign: 'right' },
  percentRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  bar: { flex: 1 },
  percent: { ...typography.captionStrong },
});
