import { StyleSheet, Text, View } from 'react-native';

import { Card } from '@/components/card';
import { Overline } from '@/components/overline';
import { spacing, typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useMessages } from '@/i18n/use-messages';

type NetWorthSummaryProps = {
  amount: string;
  currency: string;
  /** True when the estimate includes foreign accounts converted at the current rate. */
  estimated?: boolean;
  /** True when foreign accounts are excluded because no valid rate exists. */
  incomplete?: boolean;
  /** Currencies held that have no saved rate. Named in the incomplete message. */
  missingCurrencies?: readonly string[];
  /**
   * Set when the user tracks assets or loans: `amount` is then total net worth and
   * this is the financial figure (bank, cash, cards, investments), shown second.
   * `amount` is the formatted value, or null when it cannot be estimated.
   */
  financial?: { amount: string | null };
};

export function NetWorthSummary({ amount, currency, estimated, incomplete, missingCurrencies = [], financial }: NetWorthSummaryProps) {
  const theme = useAppTheme();
  const t = useMessages();
  const title = estimated || incomplete
    ? financial ? t.accounts.netWorth.estimatedTotal : t.accounts.netWorth.estimated
    : t.accounts.netWorth.total;
  // Naming the currencies turns an unactionable warning into an instruction: the
  // user can go and add exactly those rates.
  const note = incomplete
    ? missingCurrencies.length > 0
      ? t.accounts.netWorth.missingCurrencies(missingCurrencies.join(', '), missingCurrencies.length, currency)
      : t.accounts.netWorth.someMissing(currency)
    : estimated
      ? t.accounts.netWorth.includesForeign(currency)
      : financial ? t.accounts.netWorth.totalNote : t.accounts.netWorth.assetsMinusDebt;
  const financialText = financial
    ? `${financial.amount ?? t.accounts.netWorth.financialIncomplete} ${financial.amount === null ? '' : currency}`.trim()
    : null;

  return (
    <Card
      accessibilityLabel={`${title}, ${incomplete ? t.accounts.netWorth.estimatedIncompleteAccessibility : amount + ' ' + currency}. ${financialText ? t.accounts.netWorth.financialAccessibility(financialText) + '. ' : ''}${note}`}
      style={styles.card}
      variant="raised">
      <Overline>{title}</Overline>
      <View style={styles.amountRow}>
        {incomplete ? (
          <Text style={[styles.amount, { color: theme.warning }]}>{t.accounts.netWorth.estimatedIncomplete}</Text>
        ) : (
          <>
            <Text
              adjustsFontSizeToFit
              minimumFontScale={0.65}
              numberOfLines={1}
              style={[styles.amount, { color: theme.primaryAction }]}>
              {amount}
            </Text>
            <Text style={[styles.currency, { color: theme.mutedText }]}>{currency}</Text>
          </>
        )}
      </View>
      {financialText ? (
        <View importantForAccessibility="no-hide-descendants" style={styles.financialRow}>
          <Text style={[styles.financialLabel, { color: theme.secondaryText }]}>{t.accounts.netWorth.financial}</Text>
          <Text numberOfLines={1} style={[styles.financialValue, { color: financial?.amount === null ? theme.warning : theme.primaryText }]}>
            {financialText}
          </Text>
        </View>
      ) : null}
      <Text style={[styles.note, { color: theme.mutedText }]}>{note}</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
  },
  amountRow: {
    alignItems: 'baseline',
    flexDirection: 'row',
    maxWidth: '100%',
  },
  amount: {
    ...typography.moneyHero,
    flexShrink: 1,
  },
  currency: {
    ...typography.caption,
    marginLeft: spacing.xs,
  },
  note: {
    ...typography.caption,
  },
  financialRow: {
    alignItems: 'baseline',
    flexDirection: 'row',
    gap: spacing.md,
    justifyContent: 'space-between',
  },
  financialLabel: {
    ...typography.caption,
    flexShrink: 1,
  },
  financialValue: {
    ...typography.moneyRow,
    flexShrink: 1,
    textAlign: 'right',
  },
});
