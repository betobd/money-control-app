import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionSheet, type SheetAction } from '@/components/action-sheet';
import { ActionTileRow, type ActionTileSpec } from '@/components/action-tile';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { DialogHost, useDialog } from '@/components/dialog';
import { EmptyState } from '@/components/empty-state';
import { Overline } from '@/components/overline';
import { ScreenHeader } from '@/components/screen-header';
import { Skeleton } from '@/components/skeleton';
import { borderRadii, spacing, typography } from '@/constants/theme';
import { toUserMessage } from '@/errors/user-error';
import { accountService } from '@/features/accounts/accounts';
import { assetService } from '@/features/assets/assets';
import { formatMoneyWithSymbol } from '@/features/currency/currency';
import { loadValuationRates } from '@/features/exchange-rates/exchange-rates';
import { formatTransactionDate } from '@/features/transactions/transaction-date';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useMessages } from '@/i18n/use-messages';
import { loanService } from '../loans';
import type { LoanActivityItem } from '../loan.types';
import { useLoan } from '../use-loan';

type AdjustmentItem = Extract<LoanActivityItem, { kind: 'adjustment' }>;

export function LoanDetailsScreen({ accountId }: { accountId: string }) {
  const dialog = useDialog();
  const insets = useSafeAreaInsets();
  const theme = useAppTheme();
  const t = useMessages();
  const td = t.loans.details;
  const router = useRouter();
  const { loan, activity, loading, error, reload } = useLoan(accountId);
  const [assetActions, setAssetActions] = useState<SheetAction[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string>();

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true);
    setActionError(undefined);
    try {
      await action();
      await reload();
    } catch (cause) {
      setActionError(toUserMessage(cause, fallback));
    } finally {
      setBusy(false);
    }
  }

  async function openAssetSheet() {
    setActionError(undefined);
    try {
      const rates = await loadValuationRates();
      const views = await assetService.listViews(rates);
      if (views.length === 0) {
        dialog.notice({ title: td.noAssetsTitle, message: td.noAssetsMessage });
        return;
      }
      setAssetActions(views.map((view) => ({
        label: view.asset.name,
        icon: { ios: 'house.fill', android: 'home', web: 'home' },
        onPress: () => void run(() => loanService.setAsset(accountId, view.asset.id), td.linkError),
      })));
    } catch (cause) {
      setActionError(toUserMessage(cause, td.linkError));
    }
  }

  function confirmUnlink(assetName: string) {
    dialog.confirm({
      title: td.unlinkTitle,
      message: td.unlinkMessage(assetName),
      confirmLabel: td.unlink,
      tone: 'destructive',
      onConfirm: () => void run(() => loanService.setAsset(accountId, null), td.linkError),
    });
  }

  function confirmArchive(name: string) {
    dialog.confirm({
      title: td.archiveTitle,
      message: td.archiveMessage(name),
      confirmLabel: td.archive,
      tone: 'destructive',
      onConfirm: () => void run(() => accountService.archive(accountId), td.archiveError),
    });
  }

  function confirmRestore(name: string) {
    dialog.confirm({
      title: td.restoreTitle,
      message: td.restoreMessage(name),
      confirmLabel: td.restore,
      onConfirm: () => void run(() => accountService.restore(accountId), td.restoreError),
    });
  }

  function confirmDeleteAdjustment(item: AdjustmentItem) {
    dialog.confirm({
      title: td.deleteAdjustmentTitle,
      message: td.deleteAdjustmentMessage(formatTransactionDate(item.date)),
      confirmLabel: t.common.delete,
      tone: 'destructive',
      onConfirm: () => void run(() => loanService.deleteAdjustment(item.id), td.deleteAdjustmentError),
    });
  }

  if (loan === undefined && loading) {
    return (
      <View style={[styles.screen, { backgroundColor: theme.appBackground, paddingTop: insets.top }]}>
        <ScreenHeader leading="back" title={t.loans.loan} />
        <View accessibilityLabel={td.loading} accessibilityRole="progressbar" style={styles.content}>
          <Skeleton style={[styles.skeleton, { height: 140 }]} />
          <Skeleton style={[styles.skeleton, { height: 72 }]} />
          <Skeleton style={[styles.skeleton, { height: 200 }]} />
        </View>
      </View>
    );
  }

  if (error || !loan) {
    return (
      <View style={[styles.screen, { backgroundColor: theme.appBackground, paddingTop: insets.top }]}>
        <ScreenHeader leading="back" title={t.loans.loan} />
        <View style={styles.center}>
          <Text style={[styles.sectionTitle, { color: theme.primaryText }]}>{td.loadErrorTitle}</Text>
          <Text style={[styles.body, { color: theme.secondaryText }]}>{error ?? t.loans.errors.notFound}</Text>
          <Button label={t.common.retry} onPress={() => void reload()} variant="primary" />
        </View>
      </View>
    );
  }

  const { account, metadata } = loan;
  const currency = account.currency;
  const money = (value: number) => formatMoneyWithSymbol(value, currency);
  const archived = account.isArchived;

  const paymentActions: ActionTileSpec[] = [
    {
      label: td.payCuota,
      accessibilityLabel: td.payCuotaA11y,
      icon: { ios: 'calendar.badge.checkmark', android: 'event_available', web: 'event_available' },
      disabled: archived,
      onPress: () => router.push({ pathname: '/loan-payment', params: { id: accountId, mode: 'cuota' } }),
      tone: 'primary',
    },
    {
      label: td.extraPayment,
      accessibilityLabel: td.extraPaymentA11y,
      icon: { ios: 'arrow.down.circle.fill', android: 'savings', web: 'savings' },
      disabled: archived || loan.debtMinor === 0,
      onPress: () => router.push({ pathname: '/loan-payment', params: { id: accountId, mode: 'extra' } }),
    },
    {
      label: td.updateBalance,
      accessibilityLabel: td.updateBalanceA11y,
      icon: { ios: 'doc.text.magnifyingglass', android: 'receipt_long', web: 'receipt_long' },
      disabled: archived,
      onPress: () => router.push({ pathname: '/loan-statement', params: { id: accountId } }),
    },
    {
      label: t.common.edit,
      accessibilityLabel: td.editA11y,
      icon: { ios: 'pencil', android: 'edit', web: 'edit' },
      onPress: () => router.push({ pathname: '/loan-form', params: { id: accountId } }),
    },
    archived
      ? {
          label: td.restore,
          icon: { ios: 'arrow.uturn.backward', android: 'unarchive', web: 'unarchive' },
          busy,
          onPress: () => confirmRestore(account.name),
        }
      : {
          label: td.archive,
          icon: { ios: 'archivebox.fill', android: 'archive', web: 'archive' },
          busy,
          onPress: () => confirmArchive(account.name),
          tone: 'destructive',
        },
  ];
  const hints = archived ? [td.archivedHint] : loan.debtMinor === 0 ? [td.paidOffHint] : [];

  return (
    <View style={[styles.screen, { backgroundColor: theme.appBackground, paddingTop: insets.top }]}>
      <ScreenHeader leading="back" subtitle={t.loans.loan} title={account.name} />

      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}>
        {actionError ? (
          <Text accessibilityLiveRegion="assertive" style={[styles.caption, { color: theme.destructive }]}>{actionError}</Text>
        ) : null}

        <Card padding={spacing.lg} style={styles.hero} variant="hero">
          <Overline color={theme.secondaryText}>{td.currentDebt}</Overline>
          <Text adjustsFontSizeToFit minimumFontScale={0.65} numberOfLines={1} style={[styles.heroAmount, { color: theme.primaryText }]}>
            {money(loan.debtMinor)}
          </Text>
          {loan.debtMinor === 0 ? <Text style={[styles.caption, { color: theme.income }]}>{td.paidOff}</Text> : null}
          <View style={styles.metrics}>
            <Metric label={td.usualPayment} value={metadata.monthlyPaymentMinor === null ? td.notSet : money(metadata.monthlyPaymentMinor)} />
            <Metric label={td.nextPayment} value={loan.nextPaymentDate ? formatTransactionDate(loan.nextPaymentDate) : td.notSet} />
          </View>
        </Card>

        <View style={[styles.card, { backgroundColor: theme.surface }]}>
          <Overline color={theme.mutedText}>{td.linkedAsset}</Overline>
          {metadata.assetId && loan.assetName ? (
            <>
              <Pressable
                accessibilityHint={td.openAssetHint}
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/assets/[id]', params: { id: metadata.assetId ?? '' } })}
                style={styles.linkRow}>
                <SymbolView name={{ ios: 'house.fill', android: 'home', web: 'home' }} size={20} tintColor={theme.primaryAction} />
                <Text numberOfLines={1} style={[styles.linkText, { color: theme.primaryText }]}>{loan.assetName}</Text>
                <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} size={18} tintColor={theme.mutedText} />
              </Pressable>
              <Button
                accessibilityLabel={td.unlinkA11y(loan.assetName)}
                disabled={busy}
                label={td.unlink}
                onPress={() => confirmUnlink(loan.assetName ?? '')}
                size="sm"
                variant="ghost"
              />
            </>
          ) : (
            <>
              <Text style={[styles.caption, { color: theme.secondaryText }]}>{td.noLinkedAsset}</Text>
              <Button
                disabled={busy}
                icon={{ ios: 'link', android: 'link', web: 'link' }}
                label={td.linkAsset}
                onPress={() => void openAssetSheet()}
                size="sm"
                variant="tonal"
              />
            </>
          )}
        </View>

        <ActionTileRow actions={paymentActions} hints={hints} />

        <View style={styles.section}>
          <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.primaryText }]}>{td.activity}</Text>
          {activity.length === 0 ? (
            <EmptyState
              body={td.emptyActivityBody}
              icon={{ ios: 'list.bullet.rectangle', android: 'receipt_long', web: 'receipt_long' }}
              title={td.emptyActivityTitle}
            />
          ) : (
            activity.map((item) => (
              <ActivityRow
                archived={archived}
                currencyFormat={money}
                item={item}
                key={`${item.kind}-${item.id}`}
                onDelete={confirmDeleteAdjustment}
                onOpen={(id) => router.push({ pathname: '/transactions/[id]', params: { id } })}
              />
            ))
          )}
        </View>
      </ScrollView>

      <ActionSheet
        actions={assetActions ?? []}
        description={td.linkAssetDescription}
        onClose={() => setAssetActions(null)}
        title={td.linkAsset}
        visible={assetActions !== null}
      />
      <DialogHost dialog={dialog} />
    </View>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  const theme = useAppTheme();
  return (
    <View style={styles.metric}>
      <Text style={[styles.caption, { color: theme.mutedText }]}>{label}</Text>
      <Text numberOfLines={1} style={[styles.metricValue, { color: theme.primaryText }]}>{value}</Text>
    </View>
  );
}

function ActivityRow({
  archived,
  currencyFormat,
  item,
  onDelete,
  onOpen,
}: {
  archived: boolean;
  currencyFormat: (value: number) => string;
  item: LoanActivityItem;
  onDelete: (item: AdjustmentItem) => void;
  onOpen: (transactionId: string) => void;
}) {
  const theme = useAppTheme();
  const t = useMessages();
  const td = t.loans.details;
  const date = formatTransactionDate(item.date);

  if (item.kind === 'adjustment') {
    // Signed like the balance: negative added debt, positive removed it.
    const debtChange = -item.amountMinor;
    return (
      <View style={[styles.row, { backgroundColor: theme.surface }]}>
        <View style={styles.rowText}>
          <Text style={[styles.bodyStrong, { color: theme.primaryText }]}>{td.adjustment}</Text>
          <Text style={[styles.caption, { color: theme.secondaryText }]}>{date}</Text>
          <Text style={[styles.caption, { color: theme.secondaryText }]}>{td.statementBalance(currencyFormat(item.statementBalanceMinor))}</Text>
          {item.note ? <Text style={[styles.caption, { color: theme.mutedText }]}>{item.note}</Text> : null}
        </View>
        <View style={styles.rowEnd}>
          <Text style={[styles.money, { color: theme.primaryText }]}>
            {debtChange > 0 ? '+' : '−'}{currencyFormat(Math.abs(debtChange))}
          </Text>
          <Text style={[styles.caption, { color: theme.mutedText }]}>{td.debtChange}</Text>
          {!archived ? (
            <Pressable
              accessibilityLabel={td.deleteAdjustmentA11y(date)}
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => onDelete(item)}
              style={styles.iconButton}>
              <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} size={20} tintColor={theme.destructive} />
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  const voided = item.status === 'voided';
  const title = item.kind === 'payment' ? td.cuota : td.extraPaymentItem;
  return (
    <Pressable
      accessibilityHint={td.openTransactionHint}
      accessibilityRole="button"
      onPress={() => onOpen(item.id)}
      style={[styles.row, { backgroundColor: theme.surface }]}>
      <View style={styles.rowText}>
        <Text style={[styles.bodyStrong, { color: voided ? theme.mutedText : theme.primaryText }]}>
          {voided ? td.voidedItem(title) : title}
        </Text>
        <Text style={[styles.caption, { color: theme.secondaryText }]}>{td.fromAccount(date, item.sourceAccountName)}</Text>
        {item.kind === 'payment' ? (
          <Text style={[styles.caption, { color: theme.secondaryText }]}>
            {td.split(currencyFormat(item.principalMinor), currencyFormat(item.interestMinor))}
          </Text>
        ) : null}
        {item.note ? <Text style={[styles.caption, { color: theme.mutedText }]}>{item.note}</Text> : null}
      </View>
      <View style={styles.rowEnd}>
        <Text style={[styles.money, voided && styles.voided, { color: voided ? theme.mutedText : theme.primaryText }]}>
          {currencyFormat(item.amountMinor)}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: 'center', flex: 1, gap: spacing.md, justifyContent: 'center', padding: spacing.lg },
  content: { gap: spacing.lg, padding: spacing.md },
  skeleton: { borderRadius: borderRadii.card },
  hero: { gap: spacing.xs },
  heroAmount: { ...typography.moneyHero, fontVariant: ['tabular-nums'] },
  metrics: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
  metric: { flex: 1, gap: spacing.xs, minWidth: 0 },
  metricValue: { ...typography.moneyRow },
  card: { borderRadius: borderRadii.card, gap: spacing.sm, padding: spacing.md },
  linkRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, minHeight: 44 },
  linkText: { ...typography.bodyStrong, flex: 1 },
  section: { gap: spacing.sm },
  sectionTitle: { ...typography.sectionTitle },
  row: { borderRadius: borderRadii.card, flexDirection: 'row', gap: spacing.md, minHeight: 64, padding: spacing.md },
  rowText: { flex: 1, gap: spacing.xs },
  rowEnd: { alignItems: 'flex-end', gap: spacing.xs },
  iconButton: { alignItems: 'center', height: 40, justifyContent: 'center', width: 40 },
  money: { ...typography.moneyRow },
  voided: { textDecorationLine: 'line-through' },
  body: { ...typography.body, textAlign: 'center' },
  bodyStrong: { ...typography.bodyStrong },
  caption: { ...typography.caption },
});
