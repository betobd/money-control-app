import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Fragment } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Card } from '@/components/card';
import { IconChip } from '@/components/icon-chip';
import { ScreenHeader } from '@/components/screen-header';
import { spacing, typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { getIntlLocale } from '@/i18n/messages';
import { useMessages } from '@/i18n/use-messages';
import { usePremium } from '../use-premium';
import type { PremiumFeature } from '../premium.types';

const featureIcons: Record<PremiumFeature, SymbolViewProps['name']> = {
  investments: { ios: 'chart.line.uptrend.xyaxis', android: 'trending_up', web: 'trending_up' },
  assetsAndLoans: { ios: 'house.fill', android: 'home', web: 'home' },
  recurringTransactions: { ios: 'repeat', android: 'repeat', web: 'repeat' },
  recurringBudgets: { ios: 'calendar', android: 'calendar_month', web: 'calendar_month' },
  csvExport: { ios: 'tablecells.fill', android: 'csv', web: 'table_view' },
  extraCurrencies: { ios: 'coloncurrencysign.circle.fill', android: 'currency_exchange', web: 'currency_exchange' },
  reportHistory: { ios: 'chart.xyaxis.line', android: 'query_stats', web: 'query_stats' },
};

const featureOrder: PremiumFeature[] = [
  'investments',
  'assetsAndLoans',
  'recurringTransactions',
  'recurringBudgets',
  'reportHistory',
  'csvExport',
  'extraCurrencies',
];

function formatDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat(getIntlLocale(), { dateStyle: 'long' }).format(parsed);
}

/** More → Premium: what Premium unlocks, and where this install stands. */
export function PremiumScreen() {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const t = useMessages();
  const { entitlement, isActive, isOverridden } = usePremium();

  const statusLabel = isOverridden
    ? t.premium.status.overridden
    : entitlement.plan === 'lifetime'
      ? t.premium.status.lifetime
      : isActive
        ? t.premium.status.annual
        : t.premium.status.free;
  const statusDetail = !isOverridden && isActive && entitlement.expiresAt
    ? t.premium.status.activeUntil(formatDate(entitlement.expiresAt))
    : null;

  return (
    <View style={[styles.screen, { backgroundColor: theme.appBackground, paddingTop: insets.top }]}>
      <ScreenHeader leading="back" title={t.premium.title} />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.lg }]}>
        <Text style={[styles.intro, { color: theme.secondaryText }]}>{t.premium.intro}</Text>

        <Card>
          <View style={styles.statusRow}>
            <IconChip
              background={isActive ? theme.tintIncome : theme.tintPrimary}
              color={isActive ? theme.income : theme.primaryAction}
              icon={{ ios: 'star.fill', android: 'star', web: 'star' }}
              iconSize={22}
              size={44}
            />
            <View style={styles.statusText}>
              <Text style={[styles.statusLabel, { color: theme.primaryText }]}>{statusLabel}</Text>
              {statusDetail ? (
                <Text style={[styles.caption, { color: theme.secondaryText }]}>{statusDetail}</Text>
              ) : null}
            </View>
          </View>
          {isActive ? null : (
            <Text style={[styles.caption, styles.unavailable, { color: theme.secondaryText }]}>
              {t.premium.purchaseUnavailable}
            </Text>
          )}
        </Card>

        <Text style={[styles.sectionTitle, { color: theme.primaryText }]}>{t.premium.includedTitle}</Text>
        <Card padding={0}>
          {featureOrder.map((feature, index) => (
            <Fragment key={feature}>
              {index > 0 ? <View style={[styles.separator, { backgroundColor: theme.hairline }]} /> : null}
              <View style={styles.row}>
                <IconChip
                  background={theme.tintPrimary}
                  color={theme.primaryAction}
                  icon={featureIcons[feature]}
                  iconSize={22}
                  size={44}
                />
                <View style={styles.text}>
                  <Text style={[styles.label, { color: theme.primaryText }]}>
                    {t.premium.features[feature].label}
                  </Text>
                  <Text style={[styles.caption, { color: theme.secondaryText }]}>
                    {t.premium.features[feature].description}
                  </Text>
                </View>
              </View>
            </Fragment>
          ))}
        </Card>

        <Text style={[styles.sectionTitle, { color: theme.primaryText }]}>{t.premium.freeTitle}</Text>
        <Card>
          <Text style={[styles.caption, { color: theme.secondaryText }]}>{t.premium.freeBody}</Text>
        </Card>

        <Text style={[styles.sectionTitle, { color: theme.primaryText }]}>{t.premium.endsTitle}</Text>
        <Card>
          <View style={styles.statusRow}>
            <SymbolView
              name={{ ios: 'lock.open.fill', android: 'lock_open', web: 'lock_open' }}
              size={22}
              tintColor={theme.mutedText}
            />
            <Text style={[styles.caption, styles.text, { color: theme.secondaryText }]}>{t.premium.endsBody}</Text>
          </View>
        </Card>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { gap: spacing.md, padding: spacing.md },
  intro: { ...typography.body },
  sectionTitle: { ...typography.sectionTitle, marginTop: spacing.sm },
  statusRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.md },
  statusText: { flex: 1 },
  statusLabel: { ...typography.bodyStrong },
  unavailable: { marginTop: spacing.sm },
  row: { alignItems: 'center', flexDirection: 'row', gap: spacing.md, minHeight: 72, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: spacing.md + 44 + spacing.md },
  text: { flex: 1 },
  label: { ...typography.body },
  caption: { ...typography.caption },
});
