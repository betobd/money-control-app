import { SymbolView } from 'expo-symbols';
import { StyleSheet, Text, View } from 'react-native';

import { PressableScale } from '@/components/pressable-scale';
import { borderRadii, spacing, typography } from '@/constants/theme';
import { accessibleMoney, formatMoney, formatMoneyNumber, formatMoneyWithSymbol } from '@/features/currency/currency';
import type { ValuationRates } from '@/features/exchange-rates/valuation-rates';
import type { LoanView } from '@/features/loans/loan.types';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useMessages } from '@/i18n/use-messages';
import type { AssetView } from '../asset.types';
import { AssetShare } from './asset-share';
import { AssetTypeIcon } from './asset-type-icon';

type AssetCardProps = {
  view: AssetView;
  rates: ValuationRates;
  onOpen: () => void;
  onOpenLoan: (loan: LoanView) => void;
};

/** An asset on the Accounts overview: value, the debt of each linked loan, and your share. */
export function AssetCard({ view, rates, onOpen, onOpenLoan }: AssetCardProps) {
  const theme = useAppTheme();
  const t = useMessages();
  const { asset, valueMinor, loans } = view;
  const typeLabel = t.assets.types[asset.type];
  const isForeign = asset.currency !== rates.baseCurrency;
  const estimatedBaseMinor = isForeign && valueMinor !== null ? rates.toBase(valueMinor, asset.currency) : null;

  return (
    <View style={[styles.card, { backgroundColor: asset.isArchived ? theme.disabledSurface : theme.surface }]}>
      <PressableScale
        accessibilityHint={t.assets.card.openHint}
        accessibilityLabel={t.assets.card.accessibilityLabel(
          asset.name,
          typeLabel,
          valueMinor === null ? t.assets.card.noValue : accessibleMoney(valueMinor, asset.currency),
          asset.isArchived,
        )}
        accessibilityRole="button"
        activeScale={0.98}
        onPress={onOpen}
        style={styles.main}>
        <View style={styles.header}>
          <AssetTypeIcon type={asset.type} />
          <View style={styles.identity}>
            <Text numberOfLines={1} style={[styles.name, { color: theme.primaryText }]}>{asset.name}</Text>
            <Text numberOfLines={1} style={[styles.type, { color: theme.secondaryText }]}>{typeLabel}</Text>
          </View>
          {asset.isArchived ? (
            <View style={[styles.badge, { backgroundColor: theme.elevatedSurface }]}>
              <Text style={[styles.badgeText, { color: theme.secondaryText }]}>{t.assets.card.archived}</Text>
            </View>
          ) : null}
          <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={18} tintColor={theme.mutedText} />
        </View>

        <View style={styles.value}>
          <Text style={[styles.overline, { color: theme.secondaryText }]}>{t.assets.card.currentValue}</Text>
          {valueMinor === null ? (
            <Text style={[styles.caption, { color: theme.mutedText }]}>{t.assets.card.noValue}</Text>
          ) : (
            <View style={styles.amountRow}>
              <Text adjustsFontSizeToFit minimumFontScale={0.65} numberOfLines={1} style={[styles.amount, { color: theme.primaryText }]}>
                {formatMoneyNumber(valueMinor, asset.currency)}
              </Text>
              <Text style={[styles.currency, { color: theme.mutedText }]}>{asset.currency}</Text>
            </View>
          )}
          {estimatedBaseMinor !== null ? (
            <Text style={[styles.caption, { color: theme.mutedText }]}>
              {t.assets.card.estimatedIn(formatMoney(estimatedBaseMinor, rates.baseCurrency), rates.baseCurrency)}
            </Text>
          ) : null}
        </View>
      </PressableScale>

      {loans.length > 0 ? (
        <View style={styles.loans}>
          {loans.map((loan) => (
            <PressableScale
              accessibilityHint={t.assets.card.openLoanHint}
              accessibilityLabel={t.assets.card.loanAccessibilityLabel(loan.account.name, accessibleMoney(loan.debtMinor, loan.account.currency))}
              accessibilityRole="button"
              activeScale={0.98}
              key={loan.account.id}
              onPress={() => onOpenLoan(loan)}
              style={[styles.loanRow, { backgroundColor: theme.elevatedSurface }]}>
              <SymbolView name={{ ios: 'percent', android: 'request_quote', web: 'request_quote' }} size={16} tintColor={theme.expense} />
              <Text numberOfLines={1} style={[styles.loanName, { color: theme.primaryText }]}>{loan.account.name}</Text>
              <Text numberOfLines={1} style={[styles.loanDebt, { color: loan.debtMinor > 0 ? theme.expense : theme.secondaryText }]}>
                {loan.debtMinor > 0 ? `-${formatMoneyWithSymbol(loan.debtMinor, loan.account.currency)}` : formatMoneyWithSymbol(0, loan.account.currency)}
              </Text>
              <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={14} tintColor={theme.mutedText} />
            </PressableScale>
          ))}
          <AssetShare label={t.assets.card.yourShare} view={view} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: borderRadii.card, gap: spacing.md, padding: spacing.md },
  main: { gap: spacing.md },
  header: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm + 2 },
  identity: { flex: 1, minWidth: 0 },
  name: { ...typography.bodyStrong },
  type: { ...typography.caption },
  badge: { borderRadius: borderRadii.full, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  badgeText: { ...typography.label },
  value: { gap: spacing.xs },
  overline: { ...typography.overline },
  amountRow: { alignItems: 'baseline', flexDirection: 'row', maxWidth: '100%' },
  amount: { ...typography.moneyHero, flexShrink: 1, fontSize: 24, lineHeight: 30 },
  currency: { ...typography.caption, marginLeft: spacing.xs },
  caption: { ...typography.caption },
  loans: { gap: spacing.sm },
  loanRow: { alignItems: 'center', borderRadius: borderRadii.md, flexDirection: 'row', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.sm + spacing.xs },
  loanName: { ...typography.caption, flex: 1 },
  loanDebt: { ...typography.moneyRow, flexShrink: 1 },
});
