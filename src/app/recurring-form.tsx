import { useLocalSearchParams } from 'expo-router';
import { toUserMessage } from '@/errors/user-error';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/hooks/use-app-theme';
import { RecurringTransactionEditor } from '@/features/recurring-transactions/components/recurring-transaction-editor';
import { recurringTransactionService } from '@/features/recurring-transactions/recurring-transactions';
import type { RecurringRuleListItem } from '@/features/recurring-transactions/recurring-transaction.types';
import { useBaseCurrency } from '@/features/settings/use-base-currency';
import { bogotaToday } from '@/features/transactions/transaction-date';
import { getMessages } from '@/i18n/messages';
import { useMessages } from '@/i18n/use-messages';

export default function RecurringFormRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const theme = useAppTheme();
  const t = useMessages();
  const baseCurrency = useBaseCurrency();
  const [rule, setRule] = useState<RecurringRuleListItem | null | undefined>(id ? undefined : null);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!id) return;
    recurringTransactionService.getRule(id)
      .then((value) => {
        if (!value) throw new Error(getMessages().recurring.ruleNotFound);
        setRule(value);
      })
      .catch((cause) => setError(toUserMessage(cause, getMessages().recurring.ruleLoadError)));
  }, [id]);

  if (error) return <View style={[styles.center, { backgroundColor: theme.appBackground }]}><Text style={{ color: theme.destructive }}>{error}</Text></View>;
  if (id && rule === undefined) return <View style={[styles.center, { backgroundColor: theme.appBackground }]}><ActivityIndicator color={theme.primaryAction} /></View>;

  const initial = rule
    ? {
        type: rule.type,
        amount: rule.amount,
        currency: rule.currency,
        accountId: rule.accountId,
        destinationAccountId: rule.destinationAccountId,
        categoryId: rule.categoryId,
        subcategoryId: rule.subcategoryId,
        note: rule.note,
        date: rule.startDate,
        frequency: rule.frequency,
        interval: rule.interval,
        endDate: rule.endDate,
      }
    : {
        type: 'expense' as const,
        amount: 0,
        currency: baseCurrency,
        accountId: '',
        destinationAccountId: null,
        categoryId: null,
        subcategoryId: null,
        note: null,
        date: bogotaToday(),
        frequency: 'monthly' as const,
        interval: 1,
        endDate: null,
      };

  return (
    <RecurringTransactionEditor
      initial={initial}
      mode="rule"
      onSave={(input) => id
        ? recurringTransactionService.updateRule(id, input).then(() => undefined)
        : recurringTransactionService.createRule(input).then(() => undefined)}
      title={id ? t.recurring.editRuleTitle : t.recurring.createTitle}
    />
  );
}

const styles = StyleSheet.create({ center: { alignItems: 'center', flex: 1, justifyContent: 'center' } });
