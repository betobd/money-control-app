import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { MonthStepper } from '@/components/month-stepper';
import { PrimaryScreenHeader } from '@/components/primary-screen-header';
import { SectionHeader } from '@/components/section-header';
import { ScreenContainer } from '@/components/screen-container';
import { spacing, typography } from '@/constants/theme';
import { budgetMonthTitle, currentBudgetMonth, shiftBudgetMonth } from '@/features/budgets/budget-month';
import { groupBudgets } from '@/features/budgets/budget.service';
import { BudgetCard } from '@/features/budgets/components/budget-card';
import { BudgetErrorState, EmptyBudgetsState, LoadingBudgetCard } from '@/features/budgets/components/budget-states';
import { BudgetSummaryCard } from '@/features/budgets/components/budget-summary-card';
import { MonthlyCeilingCard, MonthlyCeilingEmptyCard } from '@/features/budgets/components/monthly-ceiling-card';
import { useBudgets } from '@/features/budgets/use-budgets';
import { useAppTheme } from '@/hooks/use-app-theme';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { intlLocaleFor } from '@/i18n/languages';
import { useLanguage, useMessages } from '@/i18n/use-messages';

export default function BudgetsScreen() {
  const theme = useAppTheme();
  const t = useMessages();
  const locale = intlLocaleFor(useLanguage());
  const [month, setMonth] = useState(() => currentBudgetMonth());
  const data = useBudgets(month);
  const pullToRefresh = usePullToRefresh(data.reload);
  const label = budgetMonthTitle(month, locale);
  const openForm = (id?: string) => router.push({
    pathname: '/budget-form',
    params: { month, ...(id ? { id } : {}) },
  });
  const openCeilingForm = () => router.push({ pathname: '/monthly-ceiling-form', params: { month } });

  return (
    <ScreenContainer contentStyle={styles.content} {...pullToRefresh}>
      <PrimaryScreenHeader onAdd={{ accessibilityLabel: t.budgets.createBudget, onPress: () => openForm() }} title={t.common.tabs.budgets} />

      <MonthStepper
        accessibilityLabel={t.budgets.selectedMonth(label)}
        label={label}
        onNext={() => setMonth((value) => shiftBudgetMonth(value, 1))}
        onPrevious={() => setMonth((value) => shiftBudgetMonth(value, -1))}
      />

      {data.loading ? <><LoadingBudgetCard /><LoadingBudgetCard /></> : null}
      {!data.loading && data.error ? <BudgetErrorState message={data.error} onRetry={() => void data.reload()} /> : null}

      {!data.loading && !data.error ? (
        data.ceiling
          ? <MonthlyCeilingCard ceiling={data.ceiling} onEdit={openCeilingForm} />
          : <MonthlyCeilingEmptyCard onCreate={openCeilingForm} />
      ) : null}

      {!data.loading && !data.error && data.budgets.length === 0 ? <EmptyBudgetsState onCreate={() => openForm()} /> : null}

      {!data.loading && !data.error && data.budgets.length > 0 ? (
        <>
          <BudgetSummaryCard summary={data.summary} />
          <SectionHeader
            action={<Text style={[styles.sectionMonth, { color: theme.mutedText }]}>{label}</Text>}
            title={t.budgets.monthlyBudgets}
          />
          <View accessibilityLabel={t.budgets.monthlyCategoryBudgets} style={styles.budgets}>
            {groupBudgets(data.budgets).map((group) => (
              <View key={group.budget.id} style={styles.group}>
                <BudgetCard budget={group.budget} onPress={() => openForm(group.budget.id)} />
                {group.children.length ? (
                  <View style={styles.subLimits}>
                    {group.children.map((child) => (
                      <BudgetCard budget={child} key={child.id} nested onPress={() => openForm(child.id)} />
                    ))}
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        </>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingBottom: spacing.xxl * 2 },
  sectionMonth: { ...typography.caption },
  budgets: { gap: spacing.sm + spacing.xs },
  group: { gap: spacing.xs + 2 },
  subLimits: { gap: spacing.xs + 2, paddingLeft: spacing.md },
});
