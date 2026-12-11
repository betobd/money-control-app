import { useRouter } from 'expo-router';
import { Button } from '@/components/button';
import { toUserMessage } from '@/errors/user-error';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DateField } from '@/components/date-field';
import { Overline } from '@/components/overline';
import { borderRadii, borderWidths, spacing, typography } from '@/constants/theme';
import { useAccounts } from '@/features/accounts/use-accounts';
import { AccountPicker } from '@/features/add-transaction/components/account-picker';
import { AmountInput, sanitizeAmountEntry } from '@/features/add-transaction/components/amount-input';
import { moneyEntryFromMinor, parseMoney, type CurrencyCode } from '@/features/currency/currency';
import { CategoryGrid, type CategorySelection } from '@/features/add-transaction/components/category-grid';
import { CategoryPicker } from '@/features/add-transaction/components/category-picker';
import { FormFieldButton } from '@/features/add-transaction/components/form-field-button';
import { TransactionTypeSelector } from '@/features/add-transaction/components/transaction-type-selector';
import type { TransactionFormType } from '@/features/add-transaction/transaction-form.types';
import { useCategoryTree } from '@/features/categories/use-categories';
import { useAppTheme } from '@/hooks/use-app-theme';
import type { Messages } from '@/i18n/messages';
import { useMessages } from '@/i18n/use-messages';
import { useBaseCurrency } from '@/features/settings/use-base-currency';
import { RecurringRuleValidationError } from '../recurring-transaction.service';
import type {
  RecurringFrequency,
  RecurringRuleInput,
  RecurringRuleValidationErrors,
  RecurringTransactionShape,
} from '../recurring-transaction.types';
import { ScreenHeader } from '@/components/screen-header';
import { FixedFooter } from '@/components/fixed-footer';

type OccurrenceEditInput = RecurringTransactionShape & { scheduledDate: string };
type EditorInitial = {
  type: TransactionFormType;
  /** Minor units, in `currency`. */
  amount: number;
  /** The currency the stored amount is denominated in. */
  currency: CurrencyCode;
  accountId: string;
  destinationAccountId: string | null;
  categoryId: string | null;
  subcategoryId: string | null;
  note: string | null;
  date: string;
  frequency?: RecurringFrequency;
  interval?: number;
  endDate?: string | null;
};

type RuleProps = {
  mode: 'rule';
  title: string;
  initial: EditorInitial;
  onSave: (input: RecurringRuleInput) => Promise<void>;
};

type OccurrenceProps = {
  mode: 'occurrence';
  title: string;
  initial: EditorInitial;
  onSave: (input: OccurrenceEditInput) => Promise<void>;
};

type PickerField = 'account' | 'source' | 'destination' | null;

// Validation-error fields this editor renders inline. Errors on any other field
// (e.g. currency/exchangeRate) have no input to attach to and would otherwise
// fail silently, so they are surfaced as a general error instead.
const RENDERED_ERROR_FIELDS = new Set<string>([
  'amount',
  'accountId',
  'destinationAccountId',
  'categoryId',
  'subcategoryId',
  'frequency',
  'interval',
  'startDate',
  'endDate',
  'note',
]);

function frequencyOptions(t: Messages): {
  label: string;
  frequency: RecurringFrequency;
  interval: number;
}[] {
  return [
    { label: t.recurring.optionDaily, frequency: 'daily', interval: 1 },
    { label: t.recurring.optionWeekly, frequency: 'weekly', interval: 1 },
    { label: t.recurring.optionEveryTwoWeeks, frequency: 'weekly', interval: 2 },
    { label: t.recurring.optionMonthly, frequency: 'monthly', interval: 1 },
    { label: t.recurring.optionYearly, frequency: 'yearly', interval: 1 },
  ];
}

export function RecurringTransactionEditor(props: RuleProps | OccurrenceProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const t = useMessages();
  const baseCurrency = useBaseCurrency();
  const { accounts } = useAccounts();
  const expenseTree = useCategoryTree('expense', false).tree;
  const incomeTree = useCategoryTree('income', false).tree;
  const [type, setType] = useState(props.initial.type);
  // Seeded from the stored minor units, formatted for the rule's own currency:
  // 1300 USD must open as `13.00`, not `1300`.
  const [digits, setDigits] = useState(
    props.initial.amount ? moneyEntryFromMinor(props.initial.amount, props.initial.currency) : '',
  );
  const [accountId, setAccountId] = useState(props.initial.accountId);
  const [destinationAccountId, setDestinationAccountId] = useState(props.initial.destinationAccountId ?? '');
  const [selection, setSelection] = useState<CategorySelection | null>(
    props.initial.categoryId
      ? { categoryId: props.initial.categoryId, subcategoryId: props.initial.subcategoryId }
      : null,
  );
  const [categoryPickerVisible, setCategoryPickerVisible] = useState(false);
  const [date, setDate] = useState(props.initial.date);
  const [endDate, setEndDate] = useState(props.initial.endDate ?? '');
  const [frequency, setFrequency] = useState(props.initial.frequency ?? 'monthly');
  const [interval, setInterval] = useState(props.initial.interval ?? 1);
  const [note, setNote] = useState(props.initial.note ?? '');
  const [picker, setPicker] = useState<PickerField>(null);
  const [errors, setErrors] = useState<RecurringRuleValidationErrors>({});
  const [generalError, setGeneralError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const activeAccounts = accounts.filter((account) => !account.isArchived);
  const selectedAccount = accounts.find((account) => account.id === accountId);
  const editorCurrency: CurrencyCode = selectedAccount?.currency ?? baseCurrency;
  const selectedDestination = accounts.find((account) => account.id === destinationAccountId);
  const tree = type === 'income' ? incomeTree : expenseTree;
  // Re-resolved against the live tree so a category archived elsewhere cannot
  // stay selected, and a subcategory never outlives a change of category.
  const selectedCategory = tree.find((category) => category.id === selection?.categoryId);
  const effectiveSelection: CategorySelection | null = selectedCategory
    ? {
        categoryId: selectedCategory.id,
        subcategoryId: selectedCategory.subcategories.some((item) => item.id === selection?.subcategoryId)
          ? selection?.subcategoryId ?? null
          : null,
      }
    : null;
  // A loan cannot be the account of an income or expense, nor send a transfer.
  const pickerAccounts = picker === 'source'
    ? activeAccounts.filter((account) => account.id !== destinationAccountId && account.type !== 'loan')
    : picker === 'destination'
      ? activeAccounts.filter((account) => account.id !== accountId)
      : activeAccounts.filter((account) => account.type !== 'loan');

  function changeType(next: TransactionFormType) {
    setType(next);
    setSelection(null);
    setErrors({});
  }

  function selectCategory(next: CategorySelection) {
    setSelection(next);
    setErrors((current) => ({ ...current, categoryId: undefined, subcategoryId: undefined }));
  }

  function selectAccount(id: string) {
    if (picker === 'destination') setDestinationAccountId(id);
    else setAccountId(id);
  }

  async function save() {
    setSaving(true);
    setErrors({});
    setGeneralError(undefined);
    const parsed = parseMoney(digits || '0', editorCurrency);
    if (!parsed.ok) {
      setErrors({ amount: t.recurring.errorAmount });
      setSaving(false);
      return;
    }
    const amount = parsed.minor;
    const shape: RecurringTransactionShape = type === 'transfer'
      ? {
          type: 'transfer',
          amount,
          accountId,
          destinationAccountId,
          categoryId: null,
          subcategoryId: null,
          note,
        }
      : {
          type,
          amount,
          accountId,
          destinationAccountId: null,
          categoryId: effectiveSelection?.categoryId ?? '',
          subcategoryId: effectiveSelection?.subcategoryId ?? null,
          note,
        };
    try {
      if (props.mode === 'rule') {
        await props.onSave({
          ...shape,
          frequency,
          interval,
          startDate: date,
          endDate: endDate.trim() || null,
        } as RecurringRuleInput);
      } else {
        await props.onSave({ ...shape, scheduledDate: date } as OccurrenceEditInput);
      }
      router.back();
    } catch (cause) {
      if (cause instanceof RecurringRuleValidationError) {
        setErrors(cause.fields);
        // Guard against a validation error on a field this form does not render
        // (e.g. currency/exchangeRate): surface it as a general error instead of
        // failing silently with no visible feedback.
        const visible = Object.keys(cause.fields).some((field) => RENDERED_ERROR_FIELDS.has(field));
        if (!visible) {
          const first = Object.values(cause.fields).find(Boolean);
          setGeneralError(first ?? t.recurring.saveError);
        }
      } else {
        setGeneralError(toUserMessage(cause, t.recurring.saveError));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={[styles.screen, { backgroundColor: theme.appBackground }]}>
      <ScreenHeader leading="close" leadingAccessibilityLabel={t.common.closeScreen(props.title)} title={props.title} topInset={insets.top + spacing.sm} />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {generalError ? <Text accessibilityLiveRegion="assertive" style={[styles.error, { color: theme.destructive }]}>{generalError}</Text> : null}
        <AmountInput autoFocus={false} currency={editorCurrency} digits={digits} error={errors.amount} onDigitsChange={(value) => setDigits(sanitizeAmountEntry(value, editorCurrency))} type={type} />
        <TransactionTypeSelector onChange={changeType} value={type} />

        {type === 'transfer' ? (
          <>
            <FormFieldButton
              error={errors.accountId}
              icon={{ ios: 'arrow.up.circle.fill', android: 'arrow_upward', web: 'arrow_upward' }}
              label={t.recurring.sourceAccount}
              onPress={() => setPicker('source')}
              value={selectedAccount?.name ?? t.recurring.selectAccount}
            />
            <FormFieldButton
              error={errors.destinationAccountId}
              icon={{ ios: 'arrow.down.circle.fill', android: 'arrow_downward', web: 'arrow_downward' }}
              label={t.recurring.destinationAccount}
              onPress={() => setPicker('destination')}
              value={selectedDestination?.name ?? t.recurring.selectAccount}
            />
          </>
        ) : (
          <>
            <CategoryGrid
              categories={tree}
              error={errors.categoryId}
              onSelect={selectCategory}
              onViewAll={() => setCategoryPickerVisible(true)}
              selection={effectiveSelection}
              subcategoryError={errors.subcategoryId}
              type={type}
            />
            <CategoryPicker
              categories={tree}
              onClose={() => setCategoryPickerVisible(false)}
              onManage={() => router.push({ pathname: '/categories', params: { type } })}
              onSelect={selectCategory}
              selection={effectiveSelection}
              title={type === 'income' ? t.recurring.selectIncomeCategory : t.recurring.selectExpenseCategory}
              visible={categoryPickerVisible}
            />
            <FormFieldButton
              error={errors.accountId}
              icon={{ ios: 'wallet.bifold.fill', android: 'account_balance_wallet', web: 'account_balance_wallet' }}
              label={type === 'income' ? t.recurring.destinationAccount : t.recurring.sourceAccount}
              onPress={() => setPicker('account')}
              value={selectedAccount?.name ?? t.recurring.selectAccount}
            />
          </>
        )}

        {props.mode === 'rule' ? (
          <View style={styles.field}>
            <Overline color={theme.mutedText}>{t.recurring.frequencyLabel}</Overline>
            <View accessibilityRole="radiogroup" style={styles.optionGrid}>
              {frequencyOptions(t).map((option) => {
                const selected = option.frequency === frequency && option.interval === interval;
                return (
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    key={`${option.frequency}-${option.interval}`}
                    onPress={() => {
                      setFrequency(option.frequency);
                      setInterval(option.interval);
                    }}
                    style={[
                      styles.option,
                      {
                        backgroundColor: selected ? theme.tintPrimary : theme.surface,
                        borderColor: selected ? theme.primaryAction : 'transparent',
                      },
                    ]}>
                    <Text style={[styles.optionLabel, { color: selected ? theme.primaryText : theme.secondaryText }]}>{option.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            {errors.frequency || errors.interval ? <Text style={[styles.error, { color: theme.destructive }]}>{errors.frequency ?? errors.interval}</Text> : null}
          </View>
        ) : null}

        <DateField
          error={errors.startDate}
          label={props.mode === 'rule' ? t.recurring.startDate : t.recurring.scheduledDate}
          onChange={setDate}
          value={date}
        />
        {props.mode === 'rule' ? (
          <DateField clearable error={errors.endDate} label={t.recurring.endDateOptional} onChange={setEndDate} value={endDate} />
        ) : null}

        <View style={styles.field}>
          <Overline color={theme.mutedText}>{t.recurring.noteOptional}</Overline>
          <TextInput
            accessibilityLabel={t.recurring.noteAccessibility}
            maxLength={200}
            multiline
            onChangeText={setNote}
            placeholder={t.recurring.notePlaceholder}
            placeholderTextColor={theme.mutedText}
            style={[styles.note, { backgroundColor: theme.surface, borderColor: errors.note ? theme.destructive : theme.hairline, color: theme.primaryText }]}
            textAlignVertical="top"
            value={note}
          />
          {errors.note ? <Text style={[styles.error, { color: theme.destructive }]}>{errors.note}</Text> : null}
        </View>
      </ScrollView>

      <FixedFooter bottomInset={insets.bottom}>
        <Button
          accessibilityLabel={t.recurring.saveRecurring}
          busy={saving}
          fullWidth
          label={t.common.save}
          onPress={() => void save()}
          size="lg"
          variant="primary"
        />
      </FixedFooter>

      <AccountPicker
        accounts={pickerAccounts}
        onClose={() => setPicker(null)}
        onSelect={selectAccount}
        selectedId={picker === 'destination' ? destinationAccountId : accountId}
        title={picker === 'destination' ? t.recurring.selectDestinationAccount : picker === 'source' ? t.recurring.selectSourceAccount : t.recurring.selectAccount}
        visible={picker !== null}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: spacing.lg, padding: spacing.md, paddingBottom: spacing.xxl },
  field: { gap: spacing.sm },
  optionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  option: { alignItems: 'center', borderRadius: borderRadii.md, borderWidth: borderWidths.thin, justifyContent: 'center', minHeight: 48, paddingHorizontal: spacing.md },
  optionLabel: { ...typography.captionStrong },
  input: { ...typography.body, borderRadius: borderRadii.md, borderWidth: borderWidths.thin, minHeight: 56, paddingHorizontal: spacing.md },
  note: { ...typography.body, borderRadius: borderRadii.md, borderWidth: borderWidths.thin, minHeight: 96, padding: spacing.md },
  error: { ...typography.caption },
});
