import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionSheet, actionIcons, type SheetAction } from '@/components/action-sheet';
import { ActionTileRow } from '@/components/action-tile';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { DialogHost, useDialog } from '@/components/dialog';
import { Overline } from '@/components/overline';
import { PressableScale } from '@/components/pressable-scale';
import { ScreenHeader } from '@/components/screen-header';
import { borderRadii, spacing, typography } from '@/constants/theme';
import { toUserMessage } from '@/errors/user-error';
import { accessibleMoney, formatMoney, formatMoneyWithSymbol } from '@/features/currency/currency';
import { loanService } from '@/features/loans/loans';
import type { LoanView } from '@/features/loans/loan.types';
import { formatTransactionDate } from '@/features/transactions/transaction-date';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useMessages } from '@/i18n/use-messages';
import { assetService, isAssetActionError } from '../assets';
import type { AssetValuation } from '../asset.types';
import { useAssetDetails } from '../use-assets';
import { AssetShare } from './asset-share';
import { AssetTypeIcon } from './asset-type-icon';

export function AssetDetailsScreen({ assetId }: { assetId: string }) {
  const dialog = useDialog();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useAppTheme();
  const t = useMessages();
  const { view, valuations, unlinkedLoans, rates, loading, error, reload } = useAssetDetails(assetId);
  const [menuOpen, setMenuOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [actionError, setActionError] = useState<string>();

  if (loading && !view) {
    return (
      <View accessibilityLabel={t.assets.details.loading} style={[styles.center, { backgroundColor: theme.appBackground, paddingTop: insets.top }]}>
        <ActivityIndicator color={theme.primaryAction} size="large" />
      </View>
    );
  }

  if (error || !view) {
    return (
      <View style={[styles.screen, { backgroundColor: theme.appBackground, paddingTop: insets.top }]}>
        <ScreenHeader leading="back" title={t.assets.details.loadError} />
        <View style={[styles.center, { padding: spacing.lg }]}>
          <Text style={[styles.body, { color: theme.secondaryText }]}>{error ?? t.assets.errors.notFound}</Text>
          <Button label={t.common.retry} onPress={() => void reload()} variant="primary" />
        </View>
      </View>
    );
  }

  const { asset, latestValuation, loans } = view;
  const currency = asset.currency;
  const isArchived = asset.isArchived;
  const money = (minor: number) => formatMoneyWithSymbol(minor, currency);
  const estimatedBaseMinor = currency !== rates.baseCurrency && view.valueMinor !== null
    ? rates.toBase(view.valueMinor, currency)
    : null;

  async function run(action: () => Promise<void>, fallback: string) {
    setActionError(undefined);
    try {
      await action();
    } catch (cause) {
      setActionError(toUserMessage(cause, fallback));
    }
  }

  function confirmArchive() {
    dialog.confirm({
      title: t.assets.details.archiveTitle,
      message: t.assets.details.archiveMessage(asset.name),
      confirmLabel: t.assets.details.archive,
      tone: 'destructive',
      onConfirm: () => void run(() => assetService.archive(assetId), t.assets.details.actionError),
    });
  }

  function confirmDelete() {
    dialog.confirm({
      title: t.assets.details.deleteTitle,
      message: t.assets.details.deleteMessage(asset.name, loans.length),
      confirmLabel: t.assets.details.delete,
      tone: 'destructive',
      onConfirm: () => void run(async () => {
        await assetService.delete(assetId);
        router.back();
      }, t.assets.details.actionError),
    });
  }

  function confirmUnlink(loan: LoanView) {
    dialog.confirm({
      title: t.assets.details.unlinkTitle,
      message: t.assets.details.unlinkMessage(loan.account.name, asset.name),
      confirmLabel: t.assets.details.unlink,
      tone: 'destructive',
      onConfirm: () => void run(() => loanService.setAsset(loan.account.id, null), t.assets.details.unlinkError),
    });
  }

  function confirmDeleteValuation(valuation: AssetValuation) {
    const date = formatTransactionDate(valuation.valuationDate);
    dialog.confirm({
      title: t.assets.details.deleteValueTitle,
      message: t.assets.details.deleteValueMessage(date),
      confirmLabel: t.common.delete,
      tone: 'destructive',
      onConfirm: () => void deleteValuation(valuation),
    });
  }

  async function deleteValuation(valuation: AssetValuation) {
    setActionError(undefined);
    try {
      await assetService.deleteValuation(valuation.id);
    } catch (cause) {
      if (isAssetActionError(cause)) dialog.notice({ title: t.assets.details.deleteValueErrorTitle, message: cause.message });
      else setActionError(toUserMessage(cause, t.assets.details.deleteValueError));
    }
  }

  const menuActions: SheetAction[] = [
    {
      icon: actionIcons.edit,
      label: t.common.edit,
      description: t.assets.details.editDescription,
      onPress: () => router.push({ pathname: '/asset-form', params: { id: assetId } }),
    },
    isArchived
      ? {
          icon: actionIcons.restore,
          label: t.assets.details.restore,
          description: t.assets.details.restoreDescription,
          onPress: () => void run(() => assetService.restore(assetId), t.assets.details.actionError),
        }
      : {
          icon: actionIcons.archive,
          label: t.assets.details.archive,
          description: t.assets.details.archiveDescription,
          onPress: confirmArchive,
          tone: 'destructive',
        },
    {
      icon: actionIcons.delete,
      label: t.assets.details.delete,
      description: t.assets.details.deleteDescription,
      onPress: confirmDelete,
      tone: 'destructive',
    },
  ];

  const linkActions: SheetAction[] = unlinkedLoans.map((loan) => ({
    icon: { ios: 'percent', android: 'request_quote', web: 'request_quote' },
    label: loan.account.name,
    description: t.assets.details.linkDescription(formatMoneyWithSymbol(loan.debtMinor, loan.account.currency)),
    onPress: () => void run(() => loanService.setAsset(loan.account.id, assetId), t.assets.details.linkError),
  }));

  return (
    <View style={[styles.screen, { backgroundColor: theme.appBackground, paddingTop: insets.top }]}>
      <ScreenHeader
        action={{ kind: 'text', label: t.assets.details.more, accessibilityLabel: t.assets.details.moreAccessibility, onPress: () => setMenuOpen(true) }}
        leading="back"
        title={asset.name}
      />

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}>
        {actionError ? (
          <Text accessibilityLiveRegion="assertive" style={[styles.caption, { color: theme.destructive }]}>{actionError}</Text>
        ) : null}
        {isArchived ? (
          <View style={[styles.notice, { backgroundColor: theme.tintWarning }]}>
            <Text style={[styles.body, { color: theme.secondaryText }]}>{t.assets.details.archivedNotice}</Text>
          </View>
        ) : null}

        <Card padding={spacing.lg} style={styles.hero} variant="hero">
          <View style={styles.heroHeader}>
            <AssetTypeIcon size={36} type={asset.type} />
            <Overline color={theme.secondaryText}>{t.assets.card.currentValue}</Overline>
          </View>
          {view.valueMinor === null ? (
            <Text style={[styles.body, { color: theme.mutedText }]}>{t.assets.card.noValue}</Text>
          ) : (
            <Text adjustsFontSizeToFit minimumFontScale={0.65} numberOfLines={1} style={[styles.amount, { color: theme.primaryText }]}>
              {money(view.valueMinor)}
            </Text>
          )}
          {estimatedBaseMinor !== null ? (
            <Text style={[styles.caption, { color: theme.mutedText }]}>
              {t.assets.card.estimatedIn(formatMoney(estimatedBaseMinor, rates.baseCurrency), rates.baseCurrency)}
            </Text>
          ) : null}
          {latestValuation ? (
            <Text style={[styles.caption, { color: theme.secondaryText }]}>
              {t.assets.details.valueAsOf(formatTransactionDate(latestValuation.valuationDate))}
            </Text>
          ) : null}
          {loans.length > 0 ? (
            <View style={styles.share}>
              <AssetShare label={t.assets.details.yourShare} view={view} />
            </View>
          ) : null}
        </Card>

        {!isArchived ? (
          <Section title={t.assets.details.actions}>
            <ActionTileRow
              actions={[
                {
                  label: t.assets.details.updateValue,
                  accessibilityLabel: t.assets.details.updateValueAccessibility,
                  icon: { ios: 'chart.line.uptrend.xyaxis', android: 'trending_up', web: 'trending_up' },
                  onPress: () => router.push({ pathname: '/asset-valuation-form', params: { id: assetId } }),
                  tone: 'primary',
                },
                {
                  label: t.assets.details.addLoan,
                  accessibilityLabel: t.assets.details.addLoanAccessibility,
                  icon: { ios: 'plus.circle.fill', android: 'add_circle', web: 'add_circle' },
                  onPress: () => router.push({ pathname: '/loan-form', params: { assetId } }),
                },
                {
                  label: t.assets.details.linkLoan,
                  accessibilityLabel: t.assets.details.linkLoanAccessibility,
                  icon: { ios: 'link', android: 'link', web: 'link' },
                  onPress: () => setLinkOpen(true),
                  disabled: unlinkedLoans.length === 0,
                },
              ]}
              hints={unlinkedLoans.length === 0 ? [t.assets.details.noLoansToLink] : []}
            />
          </Section>
        ) : (
          <Text style={[styles.caption, { color: theme.mutedText }]}>{t.assets.details.archivedActionsHint}</Text>
        )}

        <Section title={t.assets.details.loans}>
          {loans.length === 0 ? (
            <View style={[styles.empty, { backgroundColor: theme.surface }]}>
              <Text style={[styles.body, { color: theme.secondaryText }]}>{t.assets.details.noLoans}</Text>
            </View>
          ) : (
            loans.map((loan) => (
              <View key={loan.account.id} style={[styles.loanRow, { backgroundColor: theme.surface }]}>
                <PressableScale
                  accessibilityHint={t.assets.card.openLoanHint}
                  accessibilityLabel={t.assets.card.loanAccessibilityLabel(loan.account.name, accessibleMoney(loan.debtMinor, loan.account.currency))}
                  accessibilityRole="button"
                  activeScale={0.98}
                  onPress={() => router.push({ pathname: '/loans/[id]', params: { id: loan.account.id } })}
                  style={styles.loanMain}>
                  <SymbolView name={{ ios: 'percent', android: 'request_quote', web: 'request_quote' }} size={20} tintColor={theme.expense} />
                  <View style={styles.loanText}>
                    <Text numberOfLines={1} style={[styles.bodyStrong, { color: theme.primaryText }]}>{loan.account.name}</Text>
                    <Text numberOfLines={1} style={[styles.caption, { color: theme.secondaryText }]}>{t.assets.card.debt}</Text>
                  </View>
                  <Text numberOfLines={1} style={[styles.moneyRow, { color: loan.debtMinor > 0 ? theme.expense : theme.secondaryText }]}>
                    {formatMoneyWithSymbol(loan.debtMinor, loan.account.currency)}
                  </Text>
                </PressableScale>
                {!isArchived ? (
                  <Pressable
                    accessibilityLabel={t.assets.details.unlinkAccessibility(loan.account.name)}
                    accessibilityRole="button"
                    hitSlop={4}
                    onPress={() => confirmUnlink(loan)}
                    style={styles.iconButton}>
                    <SymbolView name={{ ios: 'xmark.circle', android: 'link_off', web: 'link_off' }} size={20} tintColor={theme.secondaryText} />
                  </Pressable>
                ) : null}
              </View>
            ))
          )}
        </Section>

        <Section title={t.assets.details.details}>
          <View style={[styles.card, { backgroundColor: theme.surface }]}>
            <MetricRow label={t.assets.details.type} value={t.assets.types[asset.type]} />
            <MetricRow label={t.assets.details.currency} value={currency} />
            {asset.note ? (
              <View style={styles.noteBlock}>
                <Text style={[styles.caption, { color: theme.secondaryText }]}>{t.assets.details.note}</Text>
                <Text style={[styles.body, { color: theme.primaryText }]}>{asset.note}</Text>
              </View>
            ) : null}
          </View>
        </Section>

        <Section title={t.assets.details.valueHistory}>
          {valuations.length === 0 ? (
            <View style={[styles.empty, { backgroundColor: theme.surface }]}>
              <Text style={[styles.body, { color: theme.secondaryText }]}>{t.assets.details.noValues}</Text>
            </View>
          ) : (
            valuations.map((valuation, index) => {
              const previous = valuations[index + 1];
              const change = previous ? valuation.valueMinor - previous.valueMinor : null;
              const date = formatTransactionDate(valuation.valuationDate);
              return (
                <View key={valuation.id} style={[styles.valuationRow, { backgroundColor: theme.surface }]}>
                  <View style={styles.valuationText}>
                    <Text style={[styles.bodyStrong, { color: theme.primaryText }]}>{date}</Text>
                    <Text style={[styles.moneyRow, { color: theme.primaryText }]}>{money(valuation.valueMinor)}</Text>
                    <Text
                      style={[
                        styles.caption,
                        { color: change === null || change === 0 ? theme.mutedText : change > 0 ? theme.income : theme.expense },
                      ]}>
                      {change === null
                        ? t.assets.details.firstValue
                        : t.assets.details.changeFromPrevious(`${change > 0 ? '+' : ''}${money(change)}`)}
                    </Text>
                    {valuation.note ? <Text style={[styles.caption, { color: theme.secondaryText }]}>{valuation.note}</Text> : null}
                  </View>
                  {!isArchived ? (
                    <Pressable
                      accessibilityLabel={t.assets.details.deleteValueAccessibility(date)}
                      accessibilityRole="button"
                      hitSlop={4}
                      onPress={() => confirmDeleteValuation(valuation)}
                      style={styles.iconButton}>
                      <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} size={20} tintColor={theme.destructive} />
                    </Pressable>
                  ) : null}
                </View>
              );
            })
          )}
        </Section>
      </ScrollView>

      <ActionSheet
        actions={menuActions}
        description={t.assets.details.menuDescription}
        onClose={() => setMenuOpen(false)}
        title={asset.name}
        visible={menuOpen}
      />
      <ActionSheet
        actions={linkActions}
        description={t.assets.details.linkSheetDescription}
        onClose={() => setLinkOpen(false)}
        title={t.assets.details.linkSheetTitle}
        visible={linkOpen}
      />
      <DialogHost dialog={dialog} />
    </View>
  );
}

function Section({ children, title }: { children: ReactNode; title: string }) {
  const theme = useAppTheme();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.primaryText }]}>{title}</Text>
      {children}
    </View>
  );
}

function MetricRow({ label, value }: { label: string; value: string }) {
  const theme = useAppTheme();
  return (
    <View style={styles.metricRow}>
      <Text style={[styles.caption, styles.shrink, { color: theme.secondaryText }]}>{label}</Text>
      <Text style={[styles.bodyStrong, styles.shrink, { color: theme.primaryText, textAlign: 'right' }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: 'center', flex: 1, gap: spacing.md, justifyContent: 'center' },
  content: { gap: spacing.lg, padding: spacing.md },
  notice: { borderRadius: borderRadii.card, padding: spacing.md },
  hero: { gap: spacing.xs },
  heroHeader: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  amount: { ...typography.moneyHero, fontVariant: ['tabular-nums'] },
  share: { marginTop: spacing.sm },
  section: { gap: spacing.sm },
  sectionTitle: { ...typography.sectionTitle },
  card: { borderRadius: borderRadii.card, gap: spacing.sm, padding: spacing.md },
  empty: { borderRadius: borderRadii.card, padding: spacing.md },
  loanRow: { alignItems: 'center', borderRadius: borderRadii.card, flexDirection: 'row', gap: spacing.xs, paddingLeft: spacing.md, paddingRight: spacing.xs },
  loanMain: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: spacing.sm, minHeight: 64 },
  loanText: { flex: 1, minWidth: 0 },
  iconButton: { alignItems: 'center', height: 44, justifyContent: 'center', width: 44 },
  valuationRow: { alignItems: 'flex-start', borderRadius: borderRadii.card, flexDirection: 'row', gap: spacing.md, padding: spacing.md },
  valuationText: { flex: 1, gap: spacing.xs },
  metricRow: { alignItems: 'flex-start', flexDirection: 'row', gap: spacing.md, justifyContent: 'space-between' },
  shrink: { flexShrink: 1 },
  noteBlock: { gap: spacing.xs },
  body: { ...typography.body },
  bodyStrong: { ...typography.bodyStrong },
  caption: { ...typography.caption },
  moneyRow: { ...typography.moneyRow },
});
