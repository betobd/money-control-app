import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { FixedFooter } from '@/components/fixed-footer';
import { ScreenHeader } from '@/components/screen-header';
import { borderRadii, borderWidths, spacing, typography } from '@/constants/theme';
import { toUserMessage } from '@/errors/user-error';
import { accountService } from '@/features/accounts/accounts';
import { CategoryPicker } from '@/features/add-transaction/components/category-picker';
import type { CategorySelection } from '@/features/add-transaction/components/category-grid';
import { FormFieldButton } from '@/features/add-transaction/components/form-field-button';
import { assetService, type AssetView } from '@/features/assets/assets';
import { useCategoryTree } from '@/features/categories/use-categories';
import { CurrencyPicker } from '@/features/currency/components/currency-picker';
import { currencyName, formatMoneyWithSymbol, moneyEntryFromMinor, parseMoney, type CurrencyCode } from '@/features/currency/currency';
import { loadValuationRates } from '@/features/exchange-rates/exchange-rates';
import { getBaseCurrency } from '@/features/settings/settings';
import { useAppTheme } from '@/hooks/use-app-theme';
import { getMessages } from '@/i18n/messages';
import { useMessages } from '@/i18n/use-messages';
import { isLoanValidationError, loanService } from '../loans';
import type { LoanField, LoanInput, LoanValidationErrors } from '../loan.types';
import { LoanField as Field, LoanMoneyInput, LoanTextInput, selectionFromCategoryId, selectionLabel } from './loan-fields';

type AssetOption = { id: string; name: string };

export function LoanForm({ accountId, assetId }: { accountId?: string; assetId?: string }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useAppTheme();
  const t = useMessages();
  const tf = t.loans.form;
  const isEditing = Boolean(accountId);
  const { tree } = useCategoryTree('expense', false);

  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(getBaseCurrency);
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);
  const [currencyLocked, setCurrencyLocked] = useState(false);
  const [debt, setDebt] = useState('');
  const [debtLocked, setDebtLocked] = useState(false);
  const [lockedDebtMinor, setLockedDebtMinor] = useState(0);
  const [currentDebtMinor, setCurrentDebtMinor] = useState(0);
  const [monthlyPayment, setMonthlyPayment] = useState('');
  const [paymentDay, setPaymentDay] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [linkedAssetId, setLinkedAssetId] = useState<string | null>(assetId ?? null);
  const [assets, setAssets] = useState<AssetOption[]>([]);
  const [errors, setErrors] = useState<LoanValidationErrors>({});
  const [generalError, setGeneralError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const rates = await loadValuationRates();
      const views: AssetView[] = await assetService.listViews(rates, true);
      if (!accountId) {
        if (active) setAssets(views.filter((view) => !view.asset.isArchived).map((view) => ({ id: view.asset.id, name: view.asset.name })));
        return;
      }
      const [loan, activity, canEditDebt] = await Promise.all([
        loanService.get(accountId),
        loanService.listActivity(accountId),
        accountService.canEditOpeningBalance(accountId),
      ]);
      if (!loan) throw new Error(getMessages().loans.errors.notFound);
      if (!active) return;
      setName(loan.account.name);
      setCurrency(loan.account.currency);
      setCurrencyLocked(activity.length > 0);
      const openingDebt = Math.max(0, -loan.account.openingBalance);
      setDebt(moneyEntryFromMinor(openingDebt, loan.account.currency));
      setLockedDebtMinor(openingDebt);
      setCurrentDebtMinor(loan.debtMinor);
      setDebtLocked(!canEditDebt || activity.some((item) => item.kind === 'adjustment'));
      setMonthlyPayment(loan.metadata.monthlyPaymentMinor === null ? '' : moneyEntryFromMinor(loan.metadata.monthlyPaymentMinor, loan.account.currency));
      setPaymentDay(loan.metadata.paymentDay === null ? '' : String(loan.metadata.paymentDay));
      setCategoryId(loan.metadata.paymentCategoryId);
      setLinkedAssetId(loan.metadata.assetId);
      setAssets(views
        .filter((view) => !view.asset.isArchived || view.asset.id === loan.metadata.assetId)
        .map((view) => ({ id: view.asset.id, name: view.asset.name })));
    }
    load()
      .catch((cause: unknown) => { if (active) setGeneralError(toUserMessage(cause, getMessages().loans.errors.load)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [accountId]);

  function clearError(field: LoanField) {
    setErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function save() {
    if (saving) return;
    const fieldErrors: LoanValidationErrors = {};
    const parsedDebt = debtLocked ? null : parseMoney(debt.trim() || '0', currency);
    if (parsedDebt && !parsedDebt.ok) fieldErrors.currentDebt = t.loans.validation.debtInvalid;
    const parsedPayment = monthlyPayment.trim() ? parseMoney(monthlyPayment, currency) : null;
    if (parsedPayment && !parsedPayment.ok) fieldErrors.monthlyPayment = t.loans.validation.monthlyPaymentInvalid;
    const dayText = paymentDay.trim();
    const day = dayText ? Number(dayText) : null;
    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      return;
    }
    setSaving(true);
    setErrors({});
    setGeneralError(undefined);
    try {
      const input: LoanInput = {
        name,
        currency,
        currentDebtMinor: parsedDebt?.ok ? parsedDebt.minor : lockedDebtMinor,
        monthlyPaymentMinor: parsedPayment?.ok ? parsedPayment.minor : null,
        paymentDay: day,
        paymentCategoryId: categoryId,
        assetId: linkedAssetId,
      };
      if (accountId) await loanService.update(accountId, input);
      else await loanService.create(input);
      router.back();
    } catch (cause) {
      if (isLoanValidationError(cause)) setErrors(cause.fields);
      else setGeneralError(toUserMessage(cause, t.loans.errors.save));
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <View accessibilityLabel={tf.loading} style={[styles.center, { backgroundColor: theme.appBackground }]}>
        <ActivityIndicator color={theme.primaryAction} size="large" />
      </View>
    );
  }

  const selection: CategorySelection | null = selectionFromCategoryId(tree, categoryId);
  const categoryText = selectionLabel(tree, selection) ?? tf.noCategory;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.flex, { backgroundColor: theme.appBackground, paddingTop: insets.top }]}>
      <ScreenHeader leading="close" leadingAccessibilityLabel={tf.close} title={isEditing ? tf.editTitle : tf.newTitle} />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {generalError ? (
          <Text accessibilityLiveRegion="assertive" style={[styles.caption, { color: theme.destructive }]}>{generalError}</Text>
        ) : null}

        <Field error={errors.name} label={tf.name}>
          <LoanTextInput
            accessibilityLabel={tf.name}
            autoCapitalize="sentences"
            invalid={Boolean(errors.name)}
            maxLength={80}
            onChangeText={(value) => { setName(value); clearError('name'); }}
            placeholder={tf.namePlaceholder}
            value={name}
          />
        </Field>

        <Field error={errors.currency} help={currencyLocked ? tf.currencyLockedHelp : undefined} label={tf.currency}>
          <Pressable
            accessibilityLabel={tf.currencyA11y(currency, currencyName(currency))}
            accessibilityRole="button"
            accessibilityState={{ disabled: currencyLocked }}
            disabled={currencyLocked}
            onPress={() => setCurrencyPickerOpen(true)}
            style={[styles.valueButton, { backgroundColor: theme.surface, borderColor: errors.currency ? theme.destructive : theme.hairline }]}>
            <Text style={[styles.body, { color: currencyLocked ? theme.mutedText : theme.primaryText }]}>
              {currency} · {currencyName(currency)}
            </Text>
          </Pressable>
        </Field>

        {debtLocked ? (
          <Field error={errors.currentDebt} help={tf.debtLockedHelp} label={tf.currentDebt}>
            <View style={[styles.valueButton, { backgroundColor: theme.elevatedSurface, borderColor: 'transparent' }]}>
              <Text style={[styles.money, { color: theme.primaryText }]}>{formatMoneyWithSymbol(currentDebtMinor, currency)}</Text>
            </View>
          </Field>
        ) : (
          <Field error={errors.currentDebt} help={tf.currentDebtHelp} label={tf.currentDebtIn(currency)}>
            <LoanMoneyInput
              accessibilityLabel={tf.currentDebtA11y(currencyName(currency))}
              currency={currency}
              invalid={Boolean(errors.currentDebt)}
              onChange={(value) => { setDebt(value); clearError('currentDebt'); }}
              value={debt}
            />
          </Field>
        )}

        <Field error={errors.monthlyPayment} help={tf.monthlyPaymentHelp} label={tf.monthlyPayment}>
          <LoanMoneyInput
            accessibilityLabel={tf.monthlyPaymentA11y(currencyName(currency))}
            currency={currency}
            invalid={Boolean(errors.monthlyPayment)}
            onChange={(value) => { setMonthlyPayment(value); clearError('monthlyPayment'); }}
            placeholder={tf.optional}
            value={monthlyPayment}
          />
        </Field>

        <Field error={errors.paymentDay} help={tf.paymentDayHelp} label={tf.paymentDay}>
          <LoanTextInput
            accessibilityLabel={tf.paymentDay}
            invalid={Boolean(errors.paymentDay)}
            keyboardType="number-pad"
            maxLength={2}
            onChangeText={(value) => { setPaymentDay(value.replace(/\D/g, '')); clearError('paymentDay'); }}
            placeholder={tf.optional}
            value={paymentDay}
          />
        </Field>

        <View style={styles.field}>
          <FormFieldButton
            error={errors.paymentCategoryId}
            icon={{ ios: 'tag.fill', android: 'sell', web: 'sell' }}
            label={tf.paymentCategory}
            onPress={() => setCategoryPickerOpen(true)}
            value={categoryText}
          />
          <Text style={[styles.caption, { color: theme.secondaryText }]}>{tf.paymentCategoryHelp}</Text>
        </View>

        <Field error={errors.assetId} help={tf.linkedAssetHelp} label={tf.linkedAsset}>
          <View accessibilityRole="radiogroup" style={styles.choices}>
            <Choice label={tf.noAsset} onPress={() => { setLinkedAssetId(null); clearError('assetId'); }} selected={linkedAssetId === null} />
            {assets.map((asset) => (
              <Choice
                key={asset.id}
                label={asset.name}
                onPress={() => { setLinkedAssetId(asset.id); clearError('assetId'); }}
                selected={linkedAssetId === asset.id}
              />
            ))}
          </View>
        </Field>
      </ScrollView>

      <FixedFooter bottomInset={insets.bottom}>
        <Button
          busy={saving}
          fullWidth
          label={isEditing ? tf.saveChanges : tf.create}
          onPress={() => void save()}
          size="lg"
          variant="primary"
        />
      </FixedFooter>

      <CurrencyPicker
        onClose={() => setCurrencyPickerOpen(false)}
        onSelect={(code) => { setCurrency(code); clearError('currency'); }}
        selected={currency}
        suggested={[getBaseCurrency()]}
        title={tf.currencyPickerTitle}
        visible={currencyPickerOpen}
      />
      <CategoryPicker
        categories={tree}
        onClose={() => setCategoryPickerOpen(false)}
        onSelect={(next) => { setCategoryId(next.subcategoryId ?? next.categoryId); clearError('paymentCategoryId'); }}
        selection={selection}
        title={tf.paymentCategory}
        visible={categoryPickerOpen}
      />
    </KeyboardAvoidingView>
  );
}

function Choice({ label, onPress, selected }: { label: string; onPress: () => void; selected: boolean }) {
  const theme = useAppTheme();
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.choice, { backgroundColor: selected ? theme.tintPrimary : theme.surface, borderColor: selected ? theme.primaryAction : 'transparent' }]}>
      <Text numberOfLines={1} style={[styles.captionStrong, { color: selected ? theme.primaryText : theme.secondaryText }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  content: { gap: spacing.lg, padding: spacing.md, paddingBottom: spacing.xl },
  field: { gap: spacing.sm },
  valueButton: { borderRadius: borderRadii.md, borderWidth: borderWidths.thin, justifyContent: 'center', minHeight: 56, paddingHorizontal: spacing.md },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choice: { borderRadius: borderRadii.full, borderWidth: borderWidths.thin, justifyContent: 'center', maxWidth: '100%', minHeight: 44, paddingHorizontal: spacing.md },
  body: { ...typography.body },
  money: { ...typography.moneyRow },
  caption: { ...typography.caption },
  captionStrong: { ...typography.captionStrong },
});
