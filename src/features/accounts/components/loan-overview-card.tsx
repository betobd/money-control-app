import { SymbolView } from 'expo-symbols';
import { StyleSheet, Text, View } from 'react-native';

import { PressableScale } from '@/components/pressable-scale';
import { borderRadii, spacing, typography } from '@/constants/theme';
import { AccountTypeIcon } from '@/features/accounts/components/account-type-icon';
import { accessibleMoney, formatMoney, formatMoneyNumber } from '@/features/currency/currency';
import type { ValuationRates } from '@/features/exchange-rates/valuation-rates';
import type { LoanView } from '@/features/loans/loan.types';
import { formatTransactionDate } from '@/features/transactions/transaction-date';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useMessages } from '@/i18n/use-messages';

type LoanOverviewCardProps = {
  loan: LoanView;
  rates: ValuationRates;
  onOpen: () => void;
};

/** A loan that finances no active asset, on the Accounts overview: its debt and next payment. */
export function LoanOverviewCard({ loan, rates, onOpen }: LoanOverviewCardProps) {
  const theme = useAppTheme();
  const t = useMessages();
  const { account, debtMinor, nextPaymentDate, assetName } = loan;
  const isForeign = account.currency !== rates.baseCurrency;
  const estimatedBaseMinor = isForeign ? rates.toBase(debtMinor, account.currency) : null;
  const paidOff = debtMinor === 0;

  return (
    <PressableScale
      accessibilityHint={t.accounts.overview.openLoanHint}
      accessibilityLabel={t.accounts.overview.loanAccessibilityLabel(account.name, accessibleMoney(debtMinor, account.currency), account.isArchived)}
      accessibilityRole="button"
      activeScale={0.98}
      onPress={onOpen}
      style={[styles.card, { backgroundColor: account.isArchived ? theme.disabledSurface : theme.surface }]}>
      <View style={styles.header}>
        <AccountTypeIcon kind="loan" />
        <View style={styles.identity}>
          <Text numberOfLines={1} style={[styles.name, { color: theme.primaryText }]}>{account.name}</Text>
          <Text numberOfLines={1} style={[styles.type, { color: theme.secondaryText }]}>
            {assetName ? t.accounts.overview.loanForAsset(assetName) : t.accounts.types.loan}
          </Text>
        </View>
        {account.isArchived ? (
          <View style={[styles.badge, { backgroundColor: theme.elevatedSurface }]}>
            <Text style={[styles.badgeText, { color: theme.secondaryText }]}>{t.accounts.card.archived}</Text>
          </View>
        ) : null}
        <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={18} tintColor={theme.mutedText} />
      </View>

      <View style={styles.balance}>
        <Text style={[styles.overline, { color: theme.secondaryText }]}>{t.accounts.card.currentDebt}</Text>
        <View style={styles.amountRow}>
          <Text adjustsFontSizeToFit minimumFontScale={0.65} numberOfLines={1} style={[styles.amount, { color: paidOff ? theme.primaryText : theme.expense }]}>
            {formatMoneyNumber(debtMinor, account.currency)}
          </Text>
          <Text style={[styles.currency, { color: theme.mutedText }]}>{account.currency}</Text>
        </View>
        {isForeign ? (
          estimatedBaseMinor !== null ? (
            <Text style={[styles.caption, { color: theme.mutedText }]}>
              {t.accounts.card.estimatedIn(formatMoney(estimatedBaseMinor, rates.baseCurrency), rates.baseCurrency)}
            </Text>
          ) : (
            <Text style={[styles.caption, { color: theme.warning }]}>{t.accounts.card.missingRate(account.currency, rates.baseCurrency)}</Text>
          )
        ) : null}
        <Text style={[styles.note, { color: theme.secondaryText }]}>
          {paidOff
            ? t.accounts.overview.loanPaidOff
            : nextPaymentDate
              ? t.accounts.overview.nextPayment(formatTransactionDate(nextPaymentDate))
              : t.accounts.overview.noPaymentDay}
        </Text>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: borderRadii.card, gap: spacing.md, padding: spacing.md },
  header: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm + 2 },
  identity: { flex: 1, minWidth: 0 },
  name: { ...typography.bodyStrong },
  type: { ...typography.caption },
  badge: { borderRadius: borderRadii.full, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  badgeText: { ...typography.label },
  balance: { gap: spacing.xs },
  overline: { ...typography.overline },
  amountRow: { alignItems: 'baseline', flexDirection: 'row', maxWidth: '100%' },
  amount: { ...typography.moneyHero, flexShrink: 1, fontSize: 24, lineHeight: 30 },
  currency: { ...typography.caption, marginLeft: spacing.xs },
  caption: { ...typography.caption },
  note: { ...typography.captionStrong },
});
