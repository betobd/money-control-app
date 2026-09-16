import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { DateField } from '@/components/date-field';
import { FixedFooter } from '@/components/fixed-footer';
import { ScreenHeader } from '@/components/screen-header';
import { borderRadii, spacing, typography } from '@/constants/theme';
import { toUserMessage } from '@/errors/user-error';
import { currencyName, formatMoneyWithSymbol, parseMoney } from '@/features/currency/currency';
import { bogotaToday } from '@/features/transactions/transaction-date';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useMessages } from '@/i18n/use-messages';
import { isLoanStatementValidationError, loanService } from '../loans';
import type { LoanStatementValidationErrors } from '../loan.types';
import { useLoan } from '../use-loan';
import { LoanField as Field, LoanMoneyInput, LoanTextInput } from './loan-fields';

export function LoanStatementScreen({ accountId }: { accountId: string }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useAppTheme();
  const t = useMessages();
  const ts = t.loans.statementForm;
  const { loan, loading, error, reload } = useLoan(accountId, { withActivity: false });
  const [date, setDate] = useState(bogotaToday);
  const [balance, setBalance] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<LoanStatementValidationErrors>({});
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
        <ScreenHeader leading="close" title={ts.title} />
        <View style={styles.center}>
          <Text style={[styles.body, { color: theme.destructive }]}>{error ?? t.loans.errors.notFound}</Text>
          <Button label={t.common.retry} onPress={() => void reload()} variant="primary" />
        </View>
      </View>
    );
  }

  const currency = loan.account.currency;
  const money = (value: number) => formatMoneyWithSymbol(value, currency);
  const parsed = balance ? parseMoney(balance, currency) : null;
  const statementMinor = parsed?.ok ? parsed.minor : null;
  // Positive when the statement shows more debt than the app (e.g. UVR indexation).
  const difference = statementMinor === null ? null : statementMinor - loan.debtMinor;

  async function save() {
    if (saving || !loan) return;
    if (statementMinor === null) {
      setErrors({ statementBalance: t.loans.statement.balanceInvalid });
      return;
    }
    setSaving(true);
    setErrors({});
    setGeneralError(undefined);
    try {
      await loanService.updateFromStatement({
        loanAccountId: loan.account.id,
        adjustmentDate: date,
        statementBalanceMinor: statementMinor,
        note: note.trim() ? note.trim() : null,
      });
      router.back();
    } catch (cause) {
      if (isLoanStatementValidationError(cause)) setErrors(cause.fields);
      else setGeneralError(toUserMessage(cause, ts.saveError));
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.screen, { backgroundColor: theme.appBackground, paddingTop: insets.top }]}>
      <ScreenHeader leading="close" leadingAccessibilityLabel={ts.close} subtitle={loan.account.name} title={ts.title} />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={[styles.caption, { color: theme.secondaryText }]}>{ts.intro}</Text>

        {generalError ? (
          <Text accessibilityLiveRegion="assertive" style={[styles.caption, { color: theme.destructive }]}>{generalError}</Text>
        ) : null}

        <DateField error={errors.adjustmentDate} label={ts.date} onChange={setDate} value={date} />

        <Field error={errors.statementBalance} help={ts.balanceHelp} label={ts.balance(currency)}>
          <LoanMoneyInput
            accessibilityLabel={ts.balanceA11y(currencyName(currency))}
            currency={currency}
            invalid={Boolean(errors.statementBalance)}
            onChange={(value) => { setBalance(value); setErrors((current) => ({ ...current, statementBalance: undefined })); }}
            value={balance}
          />
        </Field>

        <View style={[styles.summary, { backgroundColor: theme.surface }]}>
          <Row label={ts.appDebt} value={money(loan.debtMinor)} />
          <Row label={ts.statementDebt} value={statementMinor === null ? '—' : money(statementMinor)} />
          <Row
            label={ts.difference}
            value={difference === null ? '—' : `${difference > 0 ? '+' : difference < 0 ? '−' : ''}${money(Math.abs(difference))}`}
          />
          <Text style={[styles.caption, { color: theme.mutedText }]}>{ts.differenceExplanation}</Text>
        </View>

        <Field error={errors.note} label={ts.noteOptional}>
          <LoanTextInput
            accessibilityLabel={ts.noteOptional}
            invalid={Boolean(errors.note)}
            maxLength={200}
            multiline
            multilineNote
            onChangeText={setNote}
            placeholder={ts.notePlaceholder}
            value={note}
          />
        </Field>
      </ScrollView>

      <FixedFooter bottomInset={insets.bottom}>
        <Button
          busy={saving}
          disabled={loan.account.isArchived}
          fullWidth
          label={ts.save}
          onPress={() => void save()}
          size="lg"
          variant="primary"
        />
      </FixedFooter>
    </KeyboardAvoidingView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const theme = useAppTheme();
  return (
    <View style={styles.row}>
      <Text style={[styles.caption, { color: theme.secondaryText }]}>{label}</Text>
      <Text style={[styles.money, { color: theme.primaryText }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: 'center', flex: 1, gap: spacing.md, justifyContent: 'center', padding: spacing.lg },
  content: { gap: spacing.lg, padding: spacing.md, paddingBottom: spacing.xl },
  summary: { borderRadius: borderRadii.card, gap: spacing.sm, padding: spacing.md },
  row: { alignItems: 'center', flexDirection: 'row', gap: spacing.md, justifyContent: 'space-between' },
  money: { ...typography.moneyRow },
  body: { ...typography.body, textAlign: 'center' },
  caption: { ...typography.caption },
});
