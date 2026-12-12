import { router } from 'expo-router';
import { toUserMessage } from '@/errors/user-error';
import { useEffect, useMemo, useRef, useState } from 'react';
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
import { ScreenHeader } from '@/components/screen-header';
import { borderRadii, borderWidths, spacing, typography } from '@/constants/theme';
import type { AccountWithBalance } from '@/features/accounts/account.types';
import { useAccounts } from '@/features/accounts/use-accounts';
import {
  convertMinor,
  deriveEffectiveRate,
  describeRate,
  formatMoneyEntry,
  formatMoneyWithSymbol,
  getCurrency,
  parseMoney,
  type CurrencyCode,
} from '@/features/currency/currency';
import { useBaseCurrency } from '@/features/settings/use-base-currency';
import { AccountChipRow } from '@/features/add-transaction/components/account-chip-row';
import { AccountPicker } from '@/features/add-transaction/components/account-picker';
import { AmountInput, sanitizeAmountEntry } from '@/features/add-transaction/components/amount-input';
import { CategoryGrid, type CategorySelection } from '@/features/add-transaction/components/category-grid';
import { CategoryPicker } from '@/features/add-transaction/components/category-picker';
import { FixedSaveBar } from '@/features/add-transaction/components/fixed-save-bar';
import { SuccessToast } from '@/features/add-transaction/components/success-toast';
import { TransactionTypeSelector, getTypeTone } from '@/features/add-transaction/components/transaction-type-selector';
import type { TransactionFormType } from '@/features/add-transaction/transaction-form.types';
import { useFrequentCategories } from '@/features/add-transaction/use-frequent-categories';
import { useLastUsedAccounts } from '@/features/add-transaction/use-last-used-accounts';
import { useCategoryTree } from '@/features/categories/use-categories';
import { bogotaToday } from '@/features/transactions/transaction-date';
import { TransactionValidationError } from '@/features/transactions/transaction.service';
import { transactionService } from '@/features/transactions/transactions';
import type { ExchangeRateSnapshotInput, TransactionValidationErrors } from '@/features/transactions/transaction.types';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useMessages } from '@/i18n/use-messages';

type AccountPickerField = 'account' | 'destination' | null;

/** A loan only moves through its own screen, so it is never a source or a category leg. */
const notLoan = (account: AccountWithBalance) => account.type !== 'loan';

export default function AddTransactionModal() {
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const t = useMessages();
  const ta = t.addTransaction;
  const [type, setType] = useState<TransactionFormType>('expense');
  const [amountDigits, setAmountDigits] = useState('');
  const [destinationAmountDigits, setDestinationAmountDigits] = useState('');
  const [selection, setSelection] = useState<CategorySelection | null>(null);
  const [categoryPickerVisible, setCategoryPickerVisible] = useState(false);
  // The account the user picked, if they did. The effective account below falls
  // back to the suggestion, which is why the choice is stored separately: once it
  // is written into one field, "not chosen yet" is no longer expressible.
  const [pickedAccountId, setPickedAccountId] = useState<string>();
  const [pickedDestinationId, setPickedDestinationId] = useState<string>();
  const [transactionDate, setTransactionDate] = useState(bogotaToday);
  const [note, setNote] = useState('');
  const [accountPickerField, setAccountPickerField] = useState<AccountPickerField>(null);
  const [errors, setErrors] = useState<TransactionValidationErrors>({});
  const [generalError, setGeneralError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { accounts, rates } = useAccounts();
  const baseCurrency = useBaseCurrency();
  const { accounts: lastUsed, loaded: lastUsedLoaded } = useLastUsedAccounts();
  // Memoized because the pre-selection below depends on this list by identity:
  // a fresh array every render would re-run the suggestion on every keystroke.
  const activeAccounts = useMemo(() => accounts.filter((account) => !account.isArchived), [accounts]);
  const expenseTree = useCategoryTree('expense', false).tree;
  const incomeTree = useCategoryTree('income', false).tree;
  const tree = type === 'income' ? incomeTree : expenseTree;
  // A transfer has no category; 'expense' keeps the argument stable so switching
  // back from a transfer does not re-read what is already in hand.
  const frequentCategoryIds = useFrequentCategories(type === 'income' ? 'income' : 'expense');
  const tone = getTypeTone(type, theme);
  const toneTint = type === 'income' ? theme.tintIncome : type === 'transfer' ? theme.tintTransfer : theme.tintExpense;

  /**
   * The account this kind of movement last used, when it is still a legal choice.
   *
   * Without it every entry opens in the base currency, which is the whole reason
   * picking a dollar account used to mean a round trip past the category grid.
   */
  const suggestion = useMemo(() => {
    if (!lastUsedLoaded) return null;
    const byId = new Map(activeAccounts.map((account) => [account.id, account]));
    const resolve = (id: string | null, allowed: (account: AccountWithBalance) => boolean) => {
      const account = id ? byId.get(id) : undefined;
      return account && allowed(account) ? account.id : undefined;
    };
    if (type === 'transfer') {
      const source = resolve(lastUsed.transferSource, notLoan);
      return {
        account: source,
        destination: resolve(lastUsed.transferDestination, (account) => account.id !== source),
      };
    }
    const account = resolve(type === 'income' ? lastUsed.income : lastUsed.expense, notLoan);
    return { account, destination: undefined };
  }, [activeAccounts, lastUsed, lastUsedLoaded, type]);

  // Derived rather than written into state by an effect: an explicit pick wins,
  // and changing the movement type clears the picks so the new type's suggestion
  // applies. Storing the suggestion instead would make those two cases
  // indistinguishable the moment it landed in the field.
  const selectedAccountId = pickedAccountId ?? suggestion?.account;
  const destinationAccountId = pickedDestinationId ?? suggestion?.destination;

  // Which accounts each leg may use. A transfer must join two different accounts,
  // so each side excludes whatever the other one holds.
  const sourceOptions = useMemo(
    () => activeAccounts.filter((account) => notLoan(account) && account.id !== destinationAccountId),
    [activeAccounts, destinationAccountId],
  );
  const destinationOptions = useMemo(
    () => activeAccounts.filter((account) => account.id !== selectedAccountId),
    [activeAccounts, selectedAccountId],
  );

  const selectedAccount = activeAccounts.find((account) => account.id === selectedAccountId);
  const destinationAccount = activeAccounts.find((account) => account.id === destinationAccountId);
  const sourceCurrency: CurrencyCode = selectedAccount?.currency ?? baseCurrency;
  const destinationCurrency: CurrencyCode = destinationAccount?.currency ?? baseCurrency;
  const entryCurrency: CurrencyCode = sourceCurrency;
  const crossCurrency = type === 'transfer' && Boolean(selectedAccount) && Boolean(destinationAccount) && sourceCurrency !== destinationCurrency;
  const needsForeignRate = (type !== 'transfer' && sourceCurrency !== baseCurrency) || crossCurrency;
  // The selection is re-resolved against the current tree on every render: a
  // category (or subcategory) archived elsewhere while this modal is open must
  // not stay silently selected. Falling back to the first category preserves the
  // existing behaviour of always having one chosen.
  const selectedCategory = tree.find((category) => category.id === selection?.categoryId);
  // Nothing chosen yet falls back to the category this kind of movement uses
  // most, not whichever happens to sit first in the list.
  const mostUsedId = frequentCategoryIds.find((id) => tree.some((category) => category.id === id));
  const defaultCategory = tree.find((category) => category.id === mostUsedId) ?? tree[0];
  const effectiveSelection: CategorySelection | null = selectedCategory
    ? {
        categoryId: selectedCategory.id,
        subcategoryId: selectedCategory.subcategories.some((item) => item.id === selection?.subcategoryId)
          ? selection?.subcategoryId ?? null
          : null,
      }
    : defaultCategory
      ? { categoryId: defaultCategory.id, subcategoryId: null }
      : null;
  // Which pair the note is about: for a transfer the source leg is what needs a
  // rate against the base, and for everything else it is the entry currency.
  const rateCurrency = crossCurrency && sourceCurrency === baseCurrency ? destinationCurrency : sourceCurrency;
  const rateSnapshot = rateCurrency === baseCurrency ? null : rates.snapshotFor(rateCurrency);

  useEffect(() => () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
  }, []);

  function changeType(next: TransactionFormType) {
    setType(next);
    setSelection(null);
    setPickedAccountId(undefined);
    setPickedDestinationId(undefined);
    setDestinationAmountDigits('');
    setErrors({});
    setGeneralError(undefined);
  }

  function selectCategory(next: CategorySelection) {
    setSelection(next);
    setErrors((current) => ({ ...current, categoryId: undefined, subcategoryId: undefined }));
  }

  function selectSourceAccount(id: string) {
    setPickedAccountId(id);
    setErrors((current) => ({ ...current, accountId: undefined }));
  }

  function selectDestinationAccount(id: string) {
    setPickedDestinationId(id);
    setErrors((current) => ({ ...current, destinationAccountId: undefined }));
  }

  async function save() {
    if (saving) return;
    setSaving(true);
    setErrors({});
    setGeneralError(undefined);

    try {
      const parsedSource = parseMoney(amountDigits || '0', sourceCurrency);
      if (!parsedSource.ok) {
        setErrors({ amount: t.transactions.errors.invalidAmount });
        setSaving(false);
        return;
      }
      const amount = parsedSource.minor;
      const common = {
        amount,
        accountId: selectedAccountId ?? '',
        transactionDate,
        note,
      };

      if (type === 'transfer') {
        let destinationAmountMinor: number | undefined;
        let exchangeRate: ExchangeRateSnapshotInput | null = null;
        if (crossCurrency) {
          const parsedDestination = parseMoney(destinationAmountDigits || '0', destinationCurrency);
          if (!parsedDestination.ok || parsedDestination.minor <= 0) {
            setErrors({ destinationAmount: t.transactions.errors.incompleteTransfer });
            setSaving(false);
            return;
          }
          destinationAmountMinor = parsedDestination.minor;
          // The effective rate is derived from the actual amounts (authoritative),
          // and carries the pair it was derived for.
          const derived = deriveEffectiveRate(amount, sourceCurrency, destinationAmountMinor, destinationCurrency);
          exchangeRate = {
            rateScaled: derived.rateScaled,
            rateScale: derived.rateScale,
            baseCurrencyCode: derived.baseCurrencyCode,
            quoteCurrencyCode: derived.quoteCurrencyCode,
            effectiveDate: transactionDate,
            source: 'transfer_effective',
          };
        }
        await transactionService.create({
          ...common,
          type: 'transfer',
          destinationAccountId: destinationAccountId ?? '',
          categoryId: null,
          destinationAmountMinor,
          exchangeRate,
        });
      } else {
        let exchangeRate: ExchangeRateSnapshotInput | null = null;
        if (sourceCurrency !== baseCurrency) {
          exchangeRate = rates.snapshotInputFor(sourceCurrency);
          if (!exchangeRate) {
            setErrors({
              exchangeRate: ta.missingPairRate(sourceCurrency, baseCurrency),
            });
            setSaving(false);
            return;
          }
        }
        await transactionService.create({
          ...common,
          type,
          categoryId: effectiveSelection?.categoryId ?? '',
          subcategoryId: effectiveSelection?.subcategoryId ?? null,
          exchangeRate,
        });
      }
      setShowSuccess(true);
      closeTimer.current = setTimeout(() => router.back(), 650);
    } catch (cause) {
      if (cause instanceof TransactionValidationError) {
        setErrors(cause.fields);
      } else {
        setGeneralError(toUserMessage(cause, ta.unableToSave));
      }
      setSaving(false);
    }
  }

  /**
   * Suggest the destination amount from the saved rates. Both legs may be foreign,
   * so the conversion goes through the base currency, which is the only currency
   * every saved rate is stated against.
   */
  function prefillDestination() {
    const parsedSource = parseMoney(amountDigits || '0', sourceCurrency);
    if (!parsedSource.ok || parsedSource.minor <= 0) return;
    const sourceInBase = rates.toBase(parsedSource.minor, sourceCurrency);
    if (sourceInBase === null) return;
    const destinationRate = rates.rateFor(destinationCurrency);
    const destMinor = destinationCurrency === baseCurrency
      ? sourceInBase
      : destinationRate
        ? convertMinor(sourceInBase, baseCurrency, destinationCurrency, destinationRate)
        : null;
    if (destMinor === null) return;
    const factor = getCurrency(destinationCurrency).minorUnitFactor;
    const digits = getCurrency(destinationCurrency).fractionDigits;
    const text = digits === 0
      ? String(destMinor)
      : `${Math.trunc(destMinor / factor)}.${String(destMinor % factor).padStart(digits, '0')}`;
    setDestinationAmountDigits(text);
    setErrors((current) => ({ ...current, destinationAmount: undefined }));
  }

  /**
   * What the typed amount is worth in the base currency, shown under the figure.
   *
   * It takes the place of the "up to 2 decimals" hint while the entry is foreign:
   * seeing the peso value as you type is what catches an amount entered against
   * the wrong account, which is the mistake this screen used to invite.
   */
  const convertedFootnote = (() => {
    if (entryCurrency === baseCurrency) return undefined;
    const parsed = parseMoney(amountDigits || '0', entryCurrency);
    if (!parsed.ok || parsed.minor <= 0) return undefined;
    const inBase = rates.toBase(parsed.minor, entryCurrency);
    if (inBase === null) return undefined;
    return ta.approxInBase(formatMoneyWithSymbol(inBase, baseCurrency), baseCurrency);
  })();

  const transferHelper = destinationAccount?.type === 'credit_card'
    ? ta.transferReducesDebt
    : selectedAccount?.type === 'credit_card'
      ? ta.transferIncreasesDebt
      : undefined;
  const sourceLabel = type === 'transfer' ? ta.fromAccount : type === 'income' ? ta.receivedIn : ta.paidFrom;

  return (
    <View style={[styles.screen, { backgroundColor: theme.appBackground }]}>
      <ScreenHeader
        leading="close"
        leadingAccessibilityLabel={ta.close}
        title={ta.title}
        topInset={insets.top}
      />

      <SuccessToast type={type} visible={showSuccess} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.keyboardArea}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/*
            The type comes first because it decides which fields exist at all, and
            the account sits inside the amount card because it decides the currency
            the amount is typed in.
          */}
          <TransactionTypeSelector onChange={changeType} value={type} />

          <AmountInput
            currency={entryCurrency}
            digits={amountDigits}
            error={errors.amount}
            footnote={convertedFootnote}
            onDigitsChange={setAmountDigits}
            type={type}>
            <AccountChipRow
              accounts={type === 'transfer' ? sourceOptions : activeAccounts.filter(notLoan)}
              error={errors.accountId}
              label={sourceLabel}
              onOpenPicker={() => setAccountPickerField('account')}
              onSelect={selectSourceAccount}
              selectedId={selectedAccountId}
              tone={tone}
              toneTint={toneTint}
            />
          </AmountInput>

          {needsForeignRate ? (
            rateSnapshot ? (
              <Text style={[styles.rateNote, { color: theme.secondaryText }]}>
                {ta.referenceRate(describeRate(rateSnapshot.rate), rateSnapshot.effectiveDate)}
              </Text>
            ) : (
              <Text accessibilityLiveRegion="polite" style={[styles.rateWarning, { color: theme.destructive }]}>
                {ta.noRate(rateCurrency, baseCurrency)}
              </Text>
            )
          ) : null}
          {errors.exchangeRate ? (
            <Text accessibilityLiveRegion="assertive" style={[styles.error, { color: theme.destructive }]}>{errors.exchangeRate}</Text>
          ) : null}

          {generalError ? (
            <Text accessibilityLiveRegion="assertive" style={[styles.error, { color: theme.destructive }]}>
              {generalError}
            </Text>
          ) : null}

          {type === 'transfer' ? (
            <>
              <AccountChipRow
                accounts={destinationOptions}
                error={errors.destinationAccountId}
                label={ta.toAccount}
                onOpenPicker={() => setAccountPickerField('destination')}
                onSelect={selectDestinationAccount}
                selectedId={destinationAccountId}
                tone={tone}
                toneTint={toneTint}
              />
              {transferHelper ? (
                <Text style={[styles.rateNote, { color: theme.secondaryText }]}>{transferHelper}</Text>
              ) : null}
              {crossCurrency ? (
                <View style={styles.field}>
                  <Text style={[styles.fieldLabel, { color: theme.secondaryText }]}>
                    {ta.amountReceived(destinationCurrency)}
                  </Text>
                  <TextInput
                    accessibilityLabel={ta.amountReceivedA11y(destinationCurrency)}
                    keyboardType={getCurrency(destinationCurrency).fractionDigits === 0 ? 'number-pad' : 'decimal-pad'}
                    onChangeText={(value) => {
                      setDestinationAmountDigits(sanitizeAmountEntry(value, destinationCurrency));
                      setErrors((current) => ({ ...current, destinationAmount: undefined }));
                    }}
                    placeholder={getCurrency(destinationCurrency).fractionDigits === 0 ? '0' : '0.00'}
                    placeholderTextColor={theme.mutedText}
                    value={formatMoneyEntry(destinationAmountDigits, destinationCurrency)}
                    style={[
                      styles.textInput,
                      {
                        backgroundColor: theme.surface,
                        borderColor: errors.destinationAmount ? theme.destructive : theme.hairline,
                        color: theme.primaryText,
                      },
                    ]}
                  />
                  {rates.has(sourceCurrency) && rates.has(destinationCurrency) ? (
                    <Pressable accessibilityRole="button" onPress={prefillDestination}>
                      <Text style={[styles.rateNote, { color: theme.primaryAction }]}>{ta.estimateFromRate}</Text>
                    </Pressable>
                  ) : null}
                  {errors.destinationAmount ? (
                    <Text style={[styles.error, { color: theme.destructive }]}>{errors.destinationAmount}</Text>
                  ) : (
                    <Text style={[styles.rateNote, { color: theme.mutedText }]}>{ta.amountReceivedHelp}</Text>
                  )}
                </View>
              ) : null}
            </>
          ) : (
            <>
              <CategoryGrid
                categories={tree}
                error={errors.categoryId}
                onSelect={selectCategory}
                onViewAll={() => setCategoryPickerVisible(true)}
                priorityIds={frequentCategoryIds}
                selection={effectiveSelection}
                subcategoryError={errors.subcategoryId}
                type={type}
              />
              {tree.length === 0 ? (
                <Pressable onPress={() => router.push({ pathname: '/categories', params: { type } })}>
                  <Text style={{ color: theme.primaryAction }}>{ta.manageCategories}</Text>
                </Pressable>
              ) : null}
            </>
          )}

          <DateField
            error={errors.transactionDate}
            label={ta.transactionDate}
            onChange={(value) => {
              setTransactionDate(value);
              setErrors((current) => ({ ...current, transactionDate: undefined }));
            }}
            value={transactionDate}
          />

          <View style={styles.field}>
            <Text style={[styles.fieldLabel, { color: theme.secondaryText }]}>{ta.noteOptional}</Text>
            <TextInput
              accessibilityLabel={ta.noteA11y}
              maxLength={200}
              multiline
              onChangeText={setNote}
              placeholder={ta.notePlaceholder}
              placeholderTextColor={theme.mutedText}
              style={[
                styles.noteInput,
                {
                  backgroundColor: theme.surface,
                  borderColor: errors.note ? theme.destructive : theme.hairline,
                  color: theme.primaryText,
                },
              ]}
              textAlignVertical="top"
              value={note}
            />
            {errors.note ? <Text style={[styles.error, { color: theme.destructive }]}>{errors.note}</Text> : null}
            <Text style={[styles.limit, { color: theme.mutedText }]}>{note.length}/200</Text>
          </View>
        </ScrollView>
        <FixedSaveBar
          bottomInset={insets.bottom}
          onPress={() => void save()}
          saving={saving}
          type={type}
        />
      </KeyboardAvoidingView>

      <AccountPicker
        accounts={accountPickerField === 'destination'
          ? destinationOptions
          : type === 'transfer' ? sourceOptions : activeAccounts.filter(notLoan)}
        onClose={() => setAccountPickerField(null)}
        onSelect={accountPickerField === 'destination' ? selectDestinationAccount : selectSourceAccount}
        selectedId={accountPickerField === 'destination' ? destinationAccountId : selectedAccountId}
        title={accountPickerField === 'destination' ? ta.selectDestinationAccount : ta.selectSourceAccount}
        visible={accountPickerField !== null}
      />

      <CategoryPicker
        categories={tree}
        onClose={() => setCategoryPickerVisible(false)}
        onManage={() => router.push({ pathname: '/categories', params: { type } })}
        onSelect={selectCategory}
        selection={effectiveSelection}
        title={type === 'income' ? ta.selectIncomeCategory : ta.selectExpenseCategory}
        visible={categoryPickerVisible}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  keyboardArea: { flex: 1 },
  content: { gap: spacing.md, paddingBottom: spacing.xl, paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  field: { gap: spacing.sm },
  fieldLabel: { ...typography.overline },
  textInput: {
    ...typography.body,
    borderRadius: borderRadii.md,
    borderWidth: borderWidths.thin,
    minHeight: 56,
    paddingHorizontal: spacing.md,
  },
  noteInput: {
    ...typography.body,
    borderRadius: borderRadii.md,
    borderWidth: borderWidths.thin,
    minHeight: 104,
    padding: spacing.md,
  },
  error: { ...typography.caption },
  rateNote: { ...typography.caption },
  rateWarning: { ...typography.caption },
  limit: { ...typography.label, textAlign: 'right' },
});
