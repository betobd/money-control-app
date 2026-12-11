import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { DateField } from '@/components/date-field';
import { FixedFooter } from '@/components/fixed-footer';
import { ScreenHeader } from '@/components/screen-header';
import { SegmentedControl } from '@/components/segmented-control';
import { borderRadii, borderWidths, spacing, typography } from '@/constants/theme';
import { toUserMessage } from '@/errors/user-error';
import { useAccounts } from '@/features/accounts/use-accounts';
import { CategoryPicker } from '@/features/add-transaction/components/category-picker';
import { FormFieldButton } from '@/features/add-transaction/components/form-field-button';
import { useCategoryTree } from '@/features/categories/use-categories';
import { currencyName, formatMoneyWithSymbol, moneyEntryFromMinor, parseMoney } from '@/features/currency/currency';
import { loadValuationRates } from '@/features/exchange-rates/exchange-rates';
import { useBaseCurrency } from '@/features/settings/use-base-currency';
import { bogotaToday } from '@/features/transactions/transaction-date';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useMessages } from '@/i18n/use-messages';
import { isLoanPaymentValidationError, loanService } from '../loans';
import type { LoanPaymentValidationErrors } from '../loan.types';
import { useLoan } from '../use-loan';
import { LoanField as Field, LoanMoneyInput, LoanTextInput, selectionFromCategoryId, selectionLabel } from './loan-fields';

type Mode = 'cuota' | 'extra';

export function LoanPaymentScreen({ accountId, mode: initialMode }: { accountId: string; mode?: string }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useAppTheme();
  const t = useMessages();
  const tp = t.loans.pay;
  const baseCurrency = useBaseCurrency();
  const { loan, loading, error, reload } = useLoan(accountId, { withActivity: false });
  const { accounts } = useAccounts();
  const { tree } = useCategoryTree('expense', false);

  const [mode, setMode] = useState<Mode>(initialMode === 'extra' ? 'extra' : 'cuota');
  const [sourceId, setSourceId] = useState('');
  const [date, setDate] = useState(bogotaToday);
  // `null` until the user types, so the usual payment and default category can
  // prefill once the loan has loaded.
  const [amount, setAmount] = useState<string | null>(null);
  const [interest, setInterest] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<LoanPaymentValidationErrors & { interest?: string }>({});
  const [generalError, setGeneralError] = useState<string>();
  const [saving, setSaving] = useState(false);

  if (loan === undefined && loading) {
    return (
      <View style={[styles.center, { backgroundColor: theme.appBackground }]}>
        <ActivityIndicator color={theme.primaryAction} size="large" />
      </View>
    );
  }
  if (error || !loan) {
    return (
      <View style={[styles.screen, { backgroundColor: theme.appBackground, paddingTop: insets.top }]}>
        <ScreenHeader leading="close" title={tp.title} />
        <View style={styles.center}>
          <Text style={[styles.body, { color: theme.destructive }]}>{error ?? t.loans.errors.notFound}</Text>
          <Button label={t.common.retry} onPress={() => void reload()} variant="primary" />
        </View>
      </View>
    );
  }

  const currency = loan.account.currency;
  const money = (value: number) => formatMoneyWithSymbol(value, currency);
  const sources = accounts.filter((account) => !account.isArchived && account.type !== 'loan' && account.currency === currency);
  const effectiveSourceId = sources.some((source) => source.id === sourceId) ? sourceId : sources[0]?.id ?? '';
  const amountEntry = amount ?? (mode === 'cuota' && loan.metadata.monthlyPaymentMinor !== null
    ? moneyEntryFromMinor(loan.metadata.monthlyPaymentMinor, currency)
    : '');
  const effectiveCategoryId = categoryId ?? loan.metadata.paymentCategoryId;
  const selection = selectionFromCategoryId(tree, effectiveCategoryId);

  const parsedAmount = parseMoney(amountEntry || '0', currency);
  const parsedInterest = parseMoney(interest || '0', currency);
  const amountMinor = parsedAmount.ok ? parsedAmount.minor : 0;
  const interestMinor = parsedInterest.ok ? parsedInterest.minor : 0;
  const principalMinor = amountMinor - interestMinor;
  const debtAfter = Math.max(0, loan.debtMinor - (mode === 'cuota' ? Math.max(0, principalMinor) : amountMinor));

  function changeMode(next: Mode) {
    setMode(next);
    setErrors({});
    setGeneralError(undefined);
  }

  async function save() {
    if (saving || !loan) return;
    const fieldErrors: typeof errors = {};
    if (!parsedAmount.ok || amountMinor <= 0) fieldErrors.amount = tp.amountInvalid;
    if (mode === 'cuota') {
      if (!parsedInterest.ok) fieldErrors.interest = tp.interestInvalid;
      else if (principalMinor < 0) fieldErrors.interest = tp.interestExceedsPayment;
      if (!selection) fieldErrors.categoryId = tp.categoryRequired;
    }
    if (!effectiveSourceId) fieldErrors.sourceAccountId = tp.sourceRequired;
    if (Object.keys(fieldErrors).length > 0) {
      setErrors(fieldErrors);
      return;
    }

    setSaving(true);
    setErrors({});
    setGeneralError(undefined);
    try {
      const trimmedNote = note.trim() ? note.trim() : null;
      if (mode === 'cuota') {
        let exchangeRate = null;
        if (currency !== baseCurrency) {
          const rates = await loadValuationRates();
          exchangeRate = rates.snapshotInputFor(currency);
          if (!exchangeRate) {
            setErrors({ exchangeRate: tp.missingRate(currency, baseCurrency) });
            setSaving(false);
            return;
          }
        }
        await loanService.recordPayment({
          loanAccountId: loan.account.id,
          sourceAccountId: effectiveSourceId,
          transactionDate: date,
          amountMinor,
          principalMinor,
          categoryId: selection ? selection.subcategoryId ?? selection.categoryId : '',
          note: trimmedNote,
          exchangeRate,
        });
      } else {
        await loanService.recordExtraPayment({
          loanAccountId: loan.account.id,
          sourceAccountId: effectiveSourceId,
          transactionDate: date,
          amountMinor,
          note: trimmedNote,
        });
      }
      router.back();
    } catch (cause) {
      if (isLoanPaymentValidationError(cause)) setErrors(cause.fields);
      else setGeneralError(toUserMessage(cause, tp.saveError));
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.screen, { backgroundColor: theme.appBackground, paddingTop: insets.top }]}>
      <ScreenHeader leading="close" leadingAccessibilityLabel={tp.close} subtitle={loan.account.name} title={tp.title} />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <SegmentedControl
          accessibilityLabel={tp.modeA11y}
          onChange={changeMode}
          segments={[{ value: 'cuota', label: tp.cuota }, { value: 'extra', label: tp.extra }]}
          value={mode}
        />

        <View style={[styles.info, { backgroundColor: theme.tintPrimary }]}>
          <Text style={[styles.caption, { color: theme.primaryText }]}>{mode === 'cuota' ? tp.cuotaExplanation : tp.extraExplanation}</Text>
        </View>

        {generalError ? (
          <Text accessibilityLiveRegion="assertive" style={[styles.caption, { color: theme.destructive }]}>{generalError}</Text>
        ) : null}

        <Field error={errors.sourceAccountId} help={sources.length === 0 ? tp.noSources(currency) : undefined} label={tp.sourceAccount}>
          <View accessibilityRole="radiogroup" style={styles.choices}>
            {sources.map((source) => {
              const selected = source.id === effectiveSourceId;
              return (
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  key={source.id}
                  onPress={() => { setSourceId(source.id); setErrors((current) => ({ ...current, sourceAccountId: undefined })); }}
                  style={[styles.choice, { backgroundColor: selected ? theme.tintPrimary : theme.surface, borderColor: selected ? theme.primaryAction : 'transparent' }]}>
                  <Text style={[styles.captionStrong, { color: selected ? theme.primaryText : theme.secondaryText }]}>{source.name}</Text>
                  <Text style={[styles.caption, { color: theme.mutedText }]}>{formatMoneyWithSymbol(source.balance, source.currency)}</Text>
                </Pressable>
              );
            })}
          </View>
        </Field>

        <DateField error={errors.transactionDate} label={tp.date} onChange={setDate} value={date} />

        <Field error={errors.amount} label={mode === 'cuota' ? tp.totalAmount(currency) : tp.extraAmount(currency)}>
          <LoanMoneyInput
            accessibilityLabel={tp.amountA11y(currencyName(currency))}
            currency={currency}
            invalid={Boolean(errors.amount)}
            onChange={(value) => { setAmount(value); setErrors((current) => ({ ...current, amount: undefined, principal: undefined })); }}
            value={amountEntry}
          />
        </Field>

        {mode === 'cuota' ? (
          <>
            <Field error={errors.interest} help={tp.interestHelp} label={tp.interest(currency)}>
              <LoanMoneyInput
                accessibilityLabel={tp.interestA11y(currencyName(currency))}
                currency={currency}
                invalid={Boolean(errors.interest)}
                onChange={(value) => { setInterest(value); setErrors((current) => ({ ...current, interest: undefined, principal: undefined })); }}
                value={interest}
              />
            </Field>

            <View style={[styles.summary, { backgroundColor: theme.surface }]}>
              <SummaryRow label={tp.principal} value={principalMinor < 0 ? '—' : money(principalMinor)} />
              <SummaryRow label={tp.currentDebt} value={money(loan.debtMinor)} />
              <SummaryRow label={tp.debtAfter} value={money(debtAfter)} />
              {errors.principal ? <Text accessibilityLiveRegion="polite" style={[styles.caption, { color: theme.destructive }]}>{errors.principal}</Text> : null}
            </View>

            <View style={styles.field}>
              <FormFieldButton
                error={errors.categoryId}
                icon={{ ios: 'tag.fill', android: 'sell', web: 'sell' }}
                label={tp.category}
                onPress={() => setCategoryPickerOpen(true)}
                value={selectionLabel(tree, selection) ?? tp.selectCategory}
              />
            </View>

            {currency !== baseCurrency ? (
              <Text style={[styles.caption, { color: theme.mutedText }]}>{tp.foreignRateNote(currency, baseCurrency)}</Text>
            ) : null}
            {errors.exchangeRate ? <Text style={[styles.caption, { color: theme.destructive }]}>{errors.exchangeRate}</Text> : null}
          </>
        ) : (
          <View style={[styles.summary, { backgroundColor: theme.surface }]}>
            <SummaryRow label={tp.currentDebt} value={money(loan.debtMinor)} />
            <SummaryRow label={tp.debtAfter} value={money(debtAfter)} />
          </View>
        )}

        <Field error={errors.note} label={tp.noteOptional}>
          <LoanTextInput
            accessibilityLabel={tp.noteOptional}
            invalid={Boolean(errors.note)}
            maxLength={200}
            multiline
            multilineNote
            onChangeText={setNote}
            value={note}
          />
        </Field>
      </ScrollView>

      <FixedFooter bottomInset={insets.bottom}>
        <Button
          busy={saving}
          disabled={loan.account.isArchived}
          fullWidth
          label={mode === 'cuota' ? tp.saveCuota : tp.saveExtra}
          onPress={() => void save()}
          size="lg"
          variant="primary"
        />
      </FixedFooter>

      <CategoryPicker
        categories={tree}
        onClose={() => setCategoryPickerOpen(false)}
        onSelect={(next) => { setCategoryId(next.subcategoryId ?? next.categoryId); setErrors((current) => ({ ...current, categoryId: undefined })); }}
        selection={selection}
        title={tp.category}
        visible={categoryPickerOpen}
      />
    </KeyboardAvoidingView>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  const theme = useAppTheme();
  return (
    <View style={styles.summaryRow}>
      <Text style={[styles.caption, { color: theme.secondaryText }]}>{label}</Text>
      <Text style={[styles.money, { color: theme.primaryText }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: 'center', flex: 1, gap: spacing.md, justifyContent: 'center', padding: spacing.lg },
  content: { gap: spacing.lg, padding: spacing.md, paddingBottom: spacing.xl },
  info: { borderRadius: borderRadii.md, padding: spacing.md },
  field: { gap: spacing.sm },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choice: { borderRadius: borderRadii.md, borderWidth: borderWidths.thin, gap: spacing.xs, justifyContent: 'center', minHeight: 56, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  summary: { borderRadius: borderRadii.card, gap: spacing.sm, padding: spacing.md },
  summaryRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.md, justifyContent: 'space-between' },
  money: { ...typography.moneyRow },
  body: { ...typography.body, textAlign: 'center' },
  caption: { ...typography.caption },
  captionStrong: { ...typography.captionStrong },
});
