import type { ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Overline } from '@/components/overline';
import { borderRadii, borderWidths, fonts, spacing, typography } from '@/constants/theme';
import { formatMoneyEntry, getCurrency, sanitizeMoneyEntry, type CurrencyCode } from '@/features/currency/currency';
import type { CategoryTree } from '@/features/categories/category.types';
import type { CategorySelection } from '@/features/add-transaction/components/category-grid';
import { useAppTheme } from '@/hooks/use-app-theme';

/** A stored minor-unit magnitude as an editable entry (no grouping). */
export function entryFromMinor(minor: number, currency: CurrencyCode): string {
  const definition = getCurrency(currency);
  const magnitude = Math.abs(minor);
  if (definition.fractionDigits === 0) return String(magnitude);
  const whole = Math.trunc(magnitude / definition.minorUnitFactor);
  const fraction = magnitude % definition.minorUnitFactor;
  return `${whole}.${String(fraction).padStart(definition.fractionDigits, '0')}`;
}

/** Resolves a stored category id (a category or a subcategory) against the tree. */
export function selectionFromCategoryId(tree: readonly CategoryTree[], id: string | null): CategorySelection | null {
  if (!id) return null;
  for (const category of tree) {
    if (category.id === id) return { categoryId: category.id, subcategoryId: null };
    const subcategory = category.subcategories.find((item) => item.id === id);
    if (subcategory) return { categoryId: category.id, subcategoryId: subcategory.id };
  }
  return null;
}

/** The label of a selection, "Category › Subcategory". */
export function selectionLabel(tree: readonly CategoryTree[], selection: CategorySelection | null): string | null {
  if (!selection) return null;
  const category = tree.find((item) => item.id === selection.categoryId);
  if (!category) return null;
  const subcategory = category.subcategories.find((item) => item.id === selection.subcategoryId);
  return subcategory ? `${category.name} › ${subcategory.name}` : category.name;
}

export function LoanField({ children, error, help, label }: { children: ReactNode; error?: string; help?: string; label: string }) {
  const theme = useAppTheme();
  return (
    <View style={styles.field}>
      <Overline color={theme.mutedText}>{label}</Overline>
      {children}
      {help ? <Text style={[styles.caption, { color: theme.secondaryText }]}>{help}</Text> : null}
      {error ? <Text accessibilityLiveRegion="polite" style={[styles.caption, { color: theme.destructive }]}>{error}</Text> : null}
    </View>
  );
}

type LoanTextInputProps = React.ComponentProps<typeof TextInput> & { invalid?: boolean; multilineNote?: boolean };

export function LoanTextInput({ invalid = false, multilineNote = false, style, ...props }: LoanTextInputProps) {
  const theme = useAppTheme();
  return (
    <TextInput
      placeholderTextColor={theme.mutedText}
      {...props}
      style={[
        styles.input,
        multilineNote && styles.note,
        { backgroundColor: theme.surface, borderColor: invalid ? theme.destructive : theme.hairline, color: theme.primaryText },
        style,
      ]}
    />
  );
}

type LoanMoneyInputProps = {
  accessibilityLabel: string;
  currency: CurrencyCode;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  editable?: boolean;
  placeholder?: string;
};

/** Money entry: raw value in state, grouped on display (docs/design-system.md). */
export function LoanMoneyInput({ accessibilityLabel, currency, editable = true, invalid, onChange, placeholder, value }: LoanMoneyInputProps) {
  const fractional = getCurrency(currency).fractionDigits > 0;
  return (
    <LoanTextInput
      accessibilityLabel={accessibilityLabel}
      editable={editable}
      invalid={invalid}
      keyboardType={fractional ? 'decimal-pad' : 'number-pad'}
      maxLength={24}
      onChangeText={(text) => onChange(sanitizeMoneyEntry(text, currency))}
      placeholder={placeholder ?? (fractional ? '0.00' : '0')}
      style={styles.money}
      value={formatMoneyEntry(value, currency)}
    />
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  input: { ...typography.body, borderRadius: borderRadii.md, borderWidth: borderWidths.thin, minHeight: 56, paddingHorizontal: spacing.md },
  note: { minHeight: 96, paddingTop: spacing.md, textAlignVertical: 'top' },
  money: { fontFamily: fonts.mono.medium },
  caption: { ...typography.caption },
});
