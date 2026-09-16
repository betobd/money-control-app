import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { DateField } from '@/components/date-field';
import { FixedFooter } from '@/components/fixed-footer';
import { Overline } from '@/components/overline';
import { ScreenHeader } from '@/components/screen-header';
import { borderRadii, borderWidths, fonts, spacing, typography } from '@/constants/theme';
import { toUserMessage } from '@/errors/user-error';
import { BudgetCategorySelector, type BudgetCategoryOption } from '@/features/budgets/components/budget-category-selector';
import { categoryService } from '@/features/categories/categories';
import { CurrencyPicker } from '@/features/currency/components/currency-picker';
import { currencyName, formatMoneyEntry, getCurrency, parseMoney, sanitizeMoneyEntry, type CurrencyCode } from '@/features/currency/currency';
import { loadValuationRates } from '@/features/exchange-rates/exchange-rates';
import { isLoanValidationError, validateLoanInput } from '@/features/loans/loans';
import type { LoanValidationErrors } from '@/features/loans/loan.types';
import { getBaseCurrency } from '@/features/settings/settings';
import { bogotaToday } from '@/features/transactions/transaction-date';
import { useAppTheme } from '@/hooks/use-app-theme';
import { getMessages } from '@/i18n/messages';
import { useMessages } from '@/i18n/use-messages';
import { assetService, isAssetValidationError, validateAssetInput } from '../assets';
import { assetTypes, type AssetField, type AssetType, type AssetValidationErrors } from '../asset.types';
import { assetTypeIcon } from './asset-type-icon';

type Theme = ReturnType<typeof useAppTheme>;

export function AssetForm({ assetId }: { assetId?: string }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useAppTheme();
  const t = useMessages();
  const isEditing = Boolean(assetId);

  const [name, setName] = useState('');
  const [type, setType] = useState<AssetType>('property');
  const [currency, setCurrency] = useState<CurrencyCode>(getBaseCurrency);
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [value, setValue] = useState('');
  const [valuationDate, setValuationDate] = useState(bogotaToday);
  const [note, setNote] = useState('');
  const [hasLoan, setHasLoan] = useState(false);
  const [loanName, setLoanName] = useState('');
  const [debt, setDebt] = useState('');
  const [monthlyPayment, setMonthlyPayment] = useState('');
  const [paymentDay, setPaymentDay] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [categorySearch, setCategorySearch] = useState('');
  const [categories, setCategories] = useState<BudgetCategoryOption[]>([]);
  const [errors, setErrors] = useState<AssetValidationErrors>({});
  const [loanErrors, setLoanErrors] = useState<LoanValidationErrors>({});
  const [generalError, setGeneralError] = useState<string>();
  const [loading, setLoading] = useState(Boolean(assetId));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!assetId) return;
    loadValuationRates()
      .then((rates) => assetService.getView(assetId, rates))
      .then((view) => {
        if (!view) throw new Error(getMessages().assets.errors.notFound);
        setName(view.asset.name);
        setType(view.asset.type);
        setCurrency(view.asset.currency);
        setNote(view.asset.note ?? '');
      })
      .catch((cause) => setGeneralError(toUserMessage(cause, getMessages().assets.form.loadError)))
      .finally(() => setLoading(false));
  }, [assetId]);

  // Categories are only needed for the loan section, which exists on create only.
  useEffect(() => {
    if (assetId || !hasLoan || categories.length > 0) return;
    categoryService
      .listTree('expense', false)
      .then((tree) => setCategories(tree.flatMap((category) => [
        { id: category.id, name: category.name, icon: category.icon, isArchived: category.isArchived, parentName: null },
        ...category.subcategories.map((subcategory) => ({
          id: subcategory.id,
          name: subcategory.name,
          icon: subcategory.icon,
          isArchived: subcategory.isArchived,
          parentName: category.name,
        })),
      ])))
      .catch((cause) => setGeneralError(toUserMessage(cause, getMessages().assets.form.loadError)));
  }, [assetId, hasLoan, categories.length]);

  function clearError(field: AssetField) {
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function clearLoanError(field: keyof LoanValidationErrors) {
    setLoanErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function save() {
    setErrors({});
    setLoanErrors({});
    setGeneralError(undefined);
    const noteValue = note.trim() ? note.trim() : null;
    try {
      if (assetId) {
        setSaving(true);
        await assetService.update(assetId, { name, type, currency, note: noteValue });
        router.back();
        return;
      }

      const parsedValue = parseMoney(value.trim(), currency);
      const nextErrors: AssetValidationErrors = validateAssetInput({ name, type, currency, note: noteValue });
      const nextLoanErrors: LoanValidationErrors = {};
      if (!parsedValue.ok) nextErrors.value = t.assets.form.invalidAmount;
      let loan = null;
      if (hasLoan) {
        const parsedDebt = parseMoney(debt.trim(), currency);
        const parsedPayment = monthlyPayment.trim() ? parseMoney(monthlyPayment.trim(), currency) : null;
        const day = paymentDay.trim() ? Number(paymentDay.trim()) : null;
        if (!parsedDebt.ok) nextLoanErrors.currentDebt = t.assets.form.invalidAmount;
        if (parsedPayment && !parsedPayment.ok) nextLoanErrors.monthlyPayment = t.assets.form.invalidAmount;
        if (parsedDebt.ok && (parsedPayment === null || parsedPayment.ok)) {
          loan = {
            name: loanName,
            currency,
            currentDebtMinor: parsedDebt.minor,
            monthlyPaymentMinor: parsedPayment && parsedPayment.ok ? parsedPayment.minor : null,
            paymentDay: day,
            paymentCategoryId: categoryId || null,
          };
          // Checked here too so loan mistakes show alongside asset ones in one pass.
          Object.assign(nextLoanErrors, validateLoanInput({ ...loan, assetId: null }));
        }
      }
      if (!parsedValue.ok || Object.keys(nextErrors).length > 0 || Object.keys(nextLoanErrors).length > 0) {
        setErrors(nextErrors);
        setLoanErrors(nextLoanErrors);
        return;
      }

      setSaving(true);
      await assetService.create({
        name,
        type,
        currency,
        note: noteValue,
        valueMinor: parsedValue.minor,
        valuationDate,
        loan,
      });
      router.back();
    } catch (cause) {
      if (isAssetValidationError(cause)) setErrors(cause.fields);
      else if (isLoanValidationError(cause)) setLoanErrors(cause.fields);
      else setGeneralError(toUserMessage(cause, t.assets.form.saveError));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.appBackground }]}>
        <ActivityIndicator color={theme.primaryAction} />
      </View>
    );
  }

  const fractional = getCurrency(currency).fractionDigits > 0;
  const moneyPlaceholder = fractional ? '0.00' : '0';
  const inputStyle = (invalid: boolean) => [
    styles.input,
    { backgroundColor: theme.surface, borderColor: invalid ? theme.destructive : theme.hairline, color: theme.primaryText },
  ];
  // A loan-level currency error can only come from the shared currency field.
  const currencyError = errors.currency ?? loanErrors.currency;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.flex, { backgroundColor: theme.appBackground, paddingTop: insets.top }]}>
      <ScreenHeader
        leading="close"
        leadingAccessibilityLabel={t.assets.form.close}
        title={isEditing ? t.assets.form.editTitle : t.assets.form.newTitle}
      />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {generalError ? (
          <Text accessibilityLiveRegion="assertive" style={[styles.caption, { color: theme.destructive }]}>{generalError}</Text>
        ) : null}

        <FormField error={errors.name} label={t.assets.form.name} theme={theme}>
          <TextInput
            accessibilityLabel={t.assets.form.name}
            autoCapitalize="sentences"
            maxLength={80}
            onChangeText={(text) => { setName(text); clearError('name'); }}
            placeholder={t.assets.form.namePlaceholder}
            placeholderTextColor={theme.mutedText}
            style={inputStyle(Boolean(errors.name))}
            value={name}
          />
        </FormField>

        <FormField error={errors.type} label={t.assets.form.type} theme={theme}>
          <View accessibilityLabel={t.assets.form.type} accessibilityRole="radiogroup" style={styles.types}>
            {assetTypes.map((option) => {
              const selected = option === type;
              return (
                <Pressable
                  accessibilityLabel={t.assets.types[option]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  key={option}
                  onPress={() => { setType(option); clearError('type'); }}
                  style={[styles.typeCell, { backgroundColor: selected ? theme.tintPrimary : theme.surface, borderColor: selected ? theme.primaryAction : 'transparent' }]}>
                  <SymbolView name={assetTypeIcon(option)} size={22} tintColor={selected ? theme.primaryAction : theme.secondaryText} />
                  <Text numberOfLines={2} style={[styles.typeText, { color: selected ? theme.primaryText : theme.secondaryText }]}>{t.assets.types[option]}</Text>
                </Pressable>
              );
            })}
          </View>
        </FormField>

        <FormField error={currencyError} label={t.assets.form.currency} theme={theme}>
          <Pressable
            accessibilityLabel={t.assets.form.currencyAccessibility(currency, currencyName(currency))}
            accessibilityRole="button"
            accessibilityState={{ disabled: isEditing }}
            disabled={isEditing}
            onPress={() => setCurrencyPickerOpen(true)}
            style={[styles.valueRow, { backgroundColor: isEditing ? theme.disabledSurface : theme.surface }]}>
            <Text style={[styles.valueRowText, { color: isEditing ? theme.secondaryText : theme.primaryText }]}>
              {currency} · {currencyName(currency)}
            </Text>
            {isEditing ? null : (
              <SymbolView name={{ ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }} size={18} tintColor={theme.mutedText} />
            )}
          </Pressable>
          {isEditing ? <Text style={[styles.caption, { color: theme.mutedText }]}>{t.assets.form.currencyLockedHelp}</Text> : null}
        </FormField>

        {isEditing ? (
          <Text style={[styles.caption, { color: theme.secondaryText }]}>{t.assets.form.valueEditHelp}</Text>
        ) : (
          <>
            <FormField error={errors.value} label={t.assets.form.value(currency)} theme={theme}>
              <TextInput
                accessibilityLabel={t.assets.form.valueAccessibility(currencyName(currency))}
                keyboardType={fractional ? 'decimal-pad' : 'number-pad'}
                onChangeText={(text) => { setValue(sanitizeMoneyEntry(text, currency)); clearError('value'); }}
                placeholder={moneyPlaceholder}
                placeholderTextColor={theme.mutedText}
                style={[styles.moneyInput, inputStyle(Boolean(errors.value))]}
                value={formatMoneyEntry(value, currency)}
              />
            </FormField>
            <DateField
              error={errors.valuationDate}
              label={t.assets.form.valueDate}
              maxDate={bogotaToday()}
              onChange={(next) => { setValuationDate(next); clearError('valuationDate'); }}
              value={valuationDate}
            />
          </>
        )}

        <FormField error={errors.note} label={t.assets.form.noteOptional} theme={theme}>
          <TextInput
            accessibilityLabel={t.assets.form.noteOptional}
            maxLength={200}
            multiline
            onChangeText={(text) => { setNote(text); clearError('note'); }}
            placeholder={t.assets.form.notePlaceholder}
            placeholderTextColor={theme.mutedText}
            style={[styles.multiline, inputStyle(Boolean(errors.note))]}
            value={note}
          />
        </FormField>

        {isEditing ? null : (
          <View style={[styles.switchRow, { backgroundColor: theme.surface, borderColor: theme.hairline }]}>
            <View style={styles.switchText}>
              <Text style={[styles.switchTitle, { color: theme.primaryText }]}>{t.assets.form.hasLoan}</Text>
              <Text style={[styles.caption, { color: theme.mutedText }]}>{t.assets.form.hasLoanHint}</Text>
            </View>
            <Switch accessibilityLabel={t.assets.form.hasLoanAccessibility} onValueChange={setHasLoan} value={hasLoan} />
          </View>
        )}

        {!isEditing && hasLoan ? (
          <View style={styles.loanSection}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.primaryText }]}>{t.assets.form.loanSection}</Text>
            <Text style={[styles.caption, { color: theme.secondaryText }]}>{t.assets.form.loanCurrencyNote(currency)}</Text>

            <FormField error={loanErrors.name} label={t.assets.form.loanName} theme={theme}>
              <TextInput
                accessibilityLabel={t.assets.form.loanName}
                maxLength={80}
                onChangeText={(text) => { setLoanName(text); clearLoanError('name'); }}
                placeholder={t.assets.form.loanNamePlaceholder(type, name.trim())}
                placeholderTextColor={theme.mutedText}
                style={inputStyle(Boolean(loanErrors.name))}
                value={loanName}
              />
            </FormField>

            <FormField error={loanErrors.currentDebt} label={t.assets.form.currentDebt(currency)} theme={theme}>
              <TextInput
                accessibilityLabel={t.assets.form.currentDebtAccessibility(currencyName(currency))}
                keyboardType={fractional ? 'decimal-pad' : 'number-pad'}
                onChangeText={(text) => { setDebt(sanitizeMoneyEntry(text, currency)); clearLoanError('currentDebt'); }}
                placeholder={moneyPlaceholder}
                placeholderTextColor={theme.mutedText}
                style={[styles.moneyInput, inputStyle(Boolean(loanErrors.currentDebt))]}
                value={formatMoneyEntry(debt, currency)}
              />
            </FormField>

            <FormField error={loanErrors.monthlyPayment} label={t.assets.form.monthlyPayment(currency)} theme={theme}>
              <TextInput
                accessibilityLabel={t.assets.form.monthlyPaymentAccessibility(currencyName(currency))}
                keyboardType={fractional ? 'decimal-pad' : 'number-pad'}
                onChangeText={(text) => { setMonthlyPayment(sanitizeMoneyEntry(text, currency)); clearLoanError('monthlyPayment'); }}
                placeholder={moneyPlaceholder}
                placeholderTextColor={theme.mutedText}
                style={[styles.moneyInput, inputStyle(Boolean(loanErrors.monthlyPayment))]}
                value={formatMoneyEntry(monthlyPayment, currency)}
              />
            </FormField>

            <FormField error={loanErrors.paymentDay} label={t.assets.form.paymentDay} theme={theme}>
              <TextInput
                accessibilityLabel={t.assets.form.paymentDayAccessibility}
                keyboardType="number-pad"
                maxLength={2}
                onChangeText={(text) => { setPaymentDay(text.replace(/\D/g, '')); clearLoanError('paymentDay'); }}
                placeholder={t.assets.form.paymentDayPlaceholder}
                placeholderTextColor={theme.mutedText}
                style={inputStyle(Boolean(loanErrors.paymentDay))}
                value={paymentDay}
              />
            </FormField>

            <BudgetCategorySelector
              categories={categories}
              error={loanErrors.paymentCategoryId}
              onChange={(id) => { setCategoryId((current) => (current === id ? '' : id)); clearLoanError('paymentCategoryId'); }}
              onSearchChange={setCategorySearch}
              search={categorySearch}
              selectedId={categoryId}
            />
            <Text style={[styles.caption, { color: theme.mutedText }]}>{t.assets.form.paymentCategoryHelp}</Text>
            {categoryId ? (
              <Button label={t.assets.form.clearCategory} onPress={() => setCategoryId('')} size="sm" variant="ghost" />
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      <FixedFooter bottomInset={insets.bottom}>
        <Button
          accessibilityLabel={isEditing ? t.assets.form.saveChangesAccessibility : t.assets.form.create}
          busy={saving}
          fullWidth
          label={isEditing ? t.assets.form.saveChanges : t.assets.form.create}
          onPress={() => void save()}
          size="lg"
          variant="primary"
        />
      </FixedFooter>
      <CurrencyPicker
        onClose={() => setCurrencyPickerOpen(false)}
        onSelect={(code) => { setCurrency(code); clearError('currency'); clearError('value'); clearLoanError('currency'); }}
        selected={currency}
        suggested={[getBaseCurrency()]}
        title={t.assets.form.currencyPickerTitle}
        visible={currencyPickerOpen}
      />
    </KeyboardAvoidingView>
  );
}

function FormField({ children, error, label, theme }: { children: ReactNode; error?: string; label: string; theme: Theme }) {
  return (
    <View style={styles.field}>
      <Overline color={theme.mutedText}>{label}</Overline>
      {children}
      {error ? <Text accessibilityLiveRegion="polite" style={[styles.caption, { color: theme.destructive }]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  content: { gap: spacing.lg, padding: spacing.md, paddingBottom: spacing.xl },
  field: { gap: spacing.sm },
  input: { ...typography.body, borderRadius: borderRadii.md, borderWidth: borderWidths.thin, minHeight: 56, paddingHorizontal: spacing.md },
  moneyInput: { fontFamily: fonts.mono.medium },
  multiline: { minHeight: 96, paddingTop: spacing.md, textAlignVertical: 'top' },
  types: { flexDirection: 'row', gap: spacing.sm },
  typeCell: {
    alignItems: 'center',
    borderRadius: borderRadii.card,
    borderWidth: borderWidths.thin,
    flex: 1,
    gap: spacing.xs,
    justifyContent: 'center',
    minHeight: 76,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.sm,
  },
  typeText: { ...typography.captionStrong, textAlign: 'center' },
  valueRow: { alignItems: 'center', borderRadius: borderRadii.md, flexDirection: 'row', justifyContent: 'space-between', minHeight: 56, paddingHorizontal: spacing.md },
  valueRowText: { ...typography.bodyStrong, flexShrink: 1 },
  switchRow: { alignItems: 'center', borderRadius: borderRadii.md, borderWidth: borderWidths.thin, flexDirection: 'row', gap: spacing.md, minHeight: 56, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  switchText: { flex: 1, gap: 2 },
  switchTitle: { ...typography.bodyStrong },
  loanSection: { gap: spacing.lg },
  sectionTitle: { ...typography.sectionTitle },
  caption: { ...typography.caption },
});
