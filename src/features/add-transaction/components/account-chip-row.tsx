import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { borderRadii, borderWidths, spacing, typography } from '@/constants/theme';
import type { AccountWithBalance } from '@/features/accounts/account.types';
import { AccountTypeIcon } from '@/features/accounts/components/account-type-icon';
import type { CurrencyCode } from '@/features/currency/currency';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useMessages } from '@/i18n/use-messages';

/** Above this many accounts the row stops being scannable and offers the sheet. */
const SHEET_THRESHOLD = 4;

type AccountChipRowProps = {
  accounts: AccountWithBalance[];
  selectedId?: string;
  onSelect: (id: string) => void;
  /** Opens the full picker, which is the only place balances are shown. */
  onOpenPicker: () => void;
  /** Row label, e.g. "Account" or "From". */
  label: string;
  /** Colors the selected chip in the tone of the movement being recorded. */
  tone: string;
  toneTint: string;
  error?: string;
};

/**
 * The accounts, one tap each, directly under the amount.
 *
 * The account decides the entry currency, so it cannot sit at the bottom of the
 * form behind the category grid: entering 13 USD meant scrolling past every
 * category to pick a dollar account and then scrolling back up to type. A sheet
 * alone does not fix that — it is still two taps and a dismissal to answer a
 * question the amount field is already waiting on. The chips put the answer next
 * to the question.
 *
 * The currency code is shown only when the user actually holds more than one:
 * on a single-currency install it is noise on every chip, and on a mixed one it
 * is the whole point.
 */
export function AccountChipRow({
  accounts,
  selectedId,
  onSelect,
  onOpenPicker,
  label,
  tone,
  toneTint,
  error,
}: AccountChipRowProps) {
  const theme = useAppTheme();
  const t = useMessages();
  const currencies = new Set<CurrencyCode>(accounts.map((account) => account.currency));
  const showCurrency = currencies.size > 1;

  if (accounts.length === 0) {
    return (
      <View style={styles.container}>
        <Text style={[styles.label, { color: theme.secondaryText }]}>{label}</Text>
        <Text style={[styles.empty, { color: theme.secondaryText }]}>
          {t.addTransaction.accountPicker.empty}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: theme.secondaryText }]}>{label}</Text>
      <ScrollView
        accessibilityLabel={label}
        accessibilityRole="radiogroup"
        contentContainerStyle={styles.row}
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}>
        {accounts.map((account) => {
          const selected = account.id === selectedId;
          return (
            <Pressable
              accessibilityLabel={showCurrency ? `${account.name}, ${account.currency}` : account.name}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              hitSlop={6}
              key={account.id}
              onPress={() => onSelect(account.id)}
              style={[
                styles.chip,
                {
                  backgroundColor: selected ? toneTint : theme.elevatedSurface,
                  borderColor: selected ? tone : 'transparent',
                },
              ]}>
              <AccountTypeIcon iconSize={14} kind={account.type} size={24} />
              <Text
                numberOfLines={1}
                style={[styles.name, { color: selected ? theme.primaryText : theme.secondaryText }]}>
                {account.name}
              </Text>
              {showCurrency ? (
                <Text style={[styles.currency, { color: selected ? tone : theme.mutedText }]}>
                  {account.currency}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
        {accounts.length > SHEET_THRESHOLD ? (
          <Pressable
            accessibilityLabel={t.addTransaction.chipRow.openPickerA11y}
            accessibilityRole="button"
            hitSlop={6}
            onPress={onOpenPicker}
            style={[styles.chip, styles.pickerChip, { borderColor: theme.border }]}>
            <Text style={[styles.name, { color: theme.primaryAction }]}>
              {t.addTransaction.chipRow.openPicker}
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
      {error ? (
        <Text accessibilityLiveRegion="polite" style={[styles.error, { color: theme.destructive }]}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  label: { ...typography.label },
  row: { gap: spacing.sm, paddingVertical: spacing.xs },
  chip: {
    alignItems: 'center',
    borderRadius: borderRadii.full,
    borderWidth: borderWidths.thin,
    flexDirection: 'row',
    gap: spacing.xs + 2,
    maxWidth: 220,
    minHeight: 40,
    paddingHorizontal: spacing.sm,
    paddingRight: spacing.sm + spacing.xs,
  },
  pickerChip: { paddingHorizontal: spacing.md },
  name: { ...typography.captionStrong, flexShrink: 1 },
  currency: { ...typography.overline },
  empty: { ...typography.caption },
  error: { ...typography.caption },
});
