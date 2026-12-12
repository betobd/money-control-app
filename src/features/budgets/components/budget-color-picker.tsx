import { Pressable, StyleSheet, View } from 'react-native';

import { Overline } from '@/components/overline';
import { borderRadii, budgetColorKeys, budgetSwatches, spacing, type BudgetColorKey } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useColorSchemeName } from '@/hooks/use-color-scheme-name';
import { useMessages } from '@/i18n/use-messages';

type BudgetColorPickerProps = {
  value: BudgetColorKey;
  onChange: (color: BudgetColorKey) => void;
};

export function BudgetColorPicker({ value, onChange }: BudgetColorPickerProps) {
  const theme = useAppTheme();
  const t = useMessages();
  const scheme = useColorSchemeName();

  return (
    <View style={styles.field}>
      <Overline color={theme.mutedText}>{t.budgets.budgetColor}</Overline>
      <View accessibilityRole="radiogroup" style={styles.swatches}>
        {budgetColorKeys.map((key) => {
          const selected = key === value;
          const color = budgetSwatches[key][scheme];
          return (
            <Pressable
              accessibilityLabel={t.budgets.colors[key]}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              hitSlop={6}
              key={key}
              onPress={() => onChange(key)}
              style={[
                styles.swatch,
                { borderColor: selected ? theme.primaryText : 'transparent' },
              ]}>
              <View style={[styles.fill, { backgroundColor: color }]} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const SWATCH_SIZE = 40;

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm + spacing.xs },
  swatch: {
    alignItems: 'center',
    borderRadius: borderRadii.full,
    borderWidth: 2,
    height: SWATCH_SIZE,
    justifyContent: 'center',
    padding: 3,
    width: SWATCH_SIZE,
  },
  fill: {
    borderRadius: borderRadii.full,
    flex: 1,
    width: '100%',
  },
});
