import { useRouter, type Href } from 'expo-router';
import { toUserMessage } from '@/errors/user-error';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ActionSheet, actionIcons, type SheetAction } from '@/components/action-sheet';
import { DialogHost, useDialog } from '@/components/dialog';
import { ScreenContainer } from '@/components/screen-container';
import { PrimaryScreenHeader } from '@/components/primary-screen-header';
import { borderRadii, spacing, typography } from '@/constants/theme';
import { AccountActionError } from '@/features/accounts/account.service';
import { accountService } from '@/features/accounts/accounts';
import { formatMoney, formatMoneyNumber } from '@/features/currency/currency';
import { groupActiveAccounts } from '@/features/accounts/account-groups';
import type { AccountWithBalance } from '@/features/accounts/account.types';
import { AccountCard } from '@/features/accounts/components/account-card';
import { AccountSection, type AccountSectionSummary } from '@/features/accounts/components/account-section';
import { AccountsErrorState, EmptyAccountsState, LoadingAccountCard } from '@/features/accounts/components/account-states';
import { LoanOverviewCard } from '@/features/accounts/components/loan-overview-card';
import { NetWorthSummary } from '@/features/accounts/components/net-worth-summary';
import { useAccounts } from '@/features/accounts/use-accounts';
import { usePremium } from '@/features/premium/use-premium';
import { summarizeNetWorth } from '@/features/assets/assets';
import { AssetCard } from '@/features/assets/components/asset-card';
import { useAssetsOverview } from '@/features/assets/use-assets';
import { InvestmentCard } from '@/features/investments/components/investment-card';
import { summarizePortfolio, withInvestmentCurrentValues } from '@/features/investments/investment-portfolio.service';
import { useInvestments } from '@/features/investments/use-investments';
import type { LoanView } from '@/features/loans/loan.types';
import { useAppTheme } from '@/hooks/use-app-theme';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useMessages } from '@/i18n/use-messages';

type AccountMenu = { account: AccountWithBalance; canDelete: boolean };

export default function AccountsScreen() {
  const dialog = useDialog();
  const router = useRouter();
  const theme = useAppTheme();
  const t = useMessages();
  const [showArchived, setShowArchived] = useState(false);
  const [actionError, setActionError] = useState<string>();
  const [menu, setMenu] = useState<AccountMenu | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const { accounts, rates, error, loading, reload } = useAccounts();
  const { portfolio, reload: reloadInvestments } = useInvestments();
  const { assets, loans, loading: assetsLoading, error: assetsError, reload: reloadAssets } = useAssetsOverview();
  const pullToRefresh = usePullToRefresh(() => Promise.all([reload(), reloadInvestments(), reloadAssets()]));
  const isLoading = loading || assetsLoading;
  const loadError = error ?? assetsError;
  // Investment accounts live in their own section (and screen); exclude them from the
  // cash/credit lists so their misleading ledger balance is never shown as spendable.
  // Loans are listed from their loan views, inside their asset or in their own section.
  const groups = useMemo(() => groupActiveAccounts(accounts), [accounts]);
  const archivedAccounts = useMemo(
    () => accounts.filter((account) => account.isArchived && account.type !== 'investment' && account.type !== 'loan'),
    [accounts],
  );
  const activeInvestments = useMemo(
    () => portfolio.accounts.filter((view) => !view.account.isArchived),
    [portfolio],
  );
  const activeAssets = useMemo(() => assets.filter((view) => !view.asset.isArchived), [assets]);
  const archivedAssets = useMemo(() => assets.filter((view) => view.asset.isArchived), [assets]);
  // A loan shows inside its asset card while that asset is active; every other
  // loan (unlinked, or its asset sold) gets the Loans section so no debt is hidden.
  const standaloneLoans = useMemo(() => {
    const activeAssetIds = new Set(activeAssets.map((view) => view.asset.id));
    return loans.filter((loan) => loan.metadata.assetId === null || !activeAssetIds.has(loan.metadata.assetId));
  }, [loans, activeAssets]);
  const activeStandaloneLoans = useMemo(() => standaloneLoans.filter((loan) => !loan.account.isArchived), [standaloneLoans]);
  const archivedStandaloneLoans = useMemo(() => standaloneLoans.filter((loan) => loan.account.isArchived), [standaloneLoans]);
  // Net worth counts investment accounts at their current valuation, not their
  // transaction-derived balance (one source per account, no double counting).
  const netWorth = useMemo(
    () => summarizeNetWorth(
      withInvestmentCurrentValues(accounts, portfolio.accounts),
      activeAssets.map((view) => ({ valueMinor: view.valueMinor, currency: view.asset.currency })),
      rates,
    ),
    [accounts, portfolio, activeAssets, rates],
  );
  const headline = netWorth.hasAssetsOrLoans ? netWorth.total : netWorth.financial;
  // Each section's figure uses the same conversion as net worth, so the sections
  // add up to the headline (and are marked incomplete under the same condition).
  const banksTotal = useMemo(() => accountService.estimateNetWorth(groups.banks, rates), [groups, rates]);
  const cardsTotal = useMemo(() => accountService.estimateNetWorth(groups.creditCards, rates), [groups, rates]);
  const loansTotal = useMemo(
    () => accountService.estimateNetWorth(activeStandaloneLoans.map((loan) => loan.account), rates),
    [activeStandaloneLoans, rates],
  );
  const investmentsTotal = useMemo(
    () => summarizePortfolio(activeInvestments, rates).totalCurrentValueBaseMinor,
    [activeInvestments, rates],
  );
  const hasAnything = groups.banks.length + groups.creditCards.length + activeInvestments.length
    + activeAssets.length + activeStandaloneLoans.length > 0;
  const archivedCount = archivedAccounts.length + archivedAssets.length + archivedStandaloneLoans.length;
  const ready = !isLoading && !loadError;

  function money(minor: number | null): string | null {
    return minor === null ? null : formatMoney(minor, rates.baseCurrency);
  }

  function cardsSummary(): AccountSectionSummary {
    const total = cardsTotal.totalBaseMinor;
    if (total !== null && total > 0) {
      return { label: t.accounts.card.creditBalance, value: money(total), tone: 'credit' };
    }
    if (total === 0) return { label: t.accounts.card.noDebt, value: '' };
    return { label: t.accounts.list.summaryDebt, value: money(total === null ? null : Math.abs(total)), tone: 'debt' };
  }

  function loansSummary(): AccountSectionSummary {
    const total = loansTotal.totalBaseMinor;
    return { label: t.accounts.list.summaryDebt, value: money(total === null ? null : Math.abs(total)), tone: 'debt' };
  }

  function openLoan(loan: LoanView) {
    router.push({ pathname: '/loans/[id]', params: { id: loan.account.id } });
  }

  function openAsset(assetId: string) {
    router.push({ pathname: '/assets/[id]', params: { id: assetId } });
  }

  function openCard(account: AccountWithBalance) {
    router.push({ pathname: '/accounts/[id]', params: { id: account.id } });
  }

  const { isActive: isPremium } = usePremium();
  const addActions: SheetAction[] = [
    {
      icon: { ios: 'building.columns.fill', android: 'account_balance', web: 'account_balance' },
      label: t.accounts.overview.addAccount,
      description: t.accounts.overview.addAccountDescription,
      onPress: () => router.push('/account-form'),
    },
    {
      icon: { ios: 'house.fill', android: 'home', web: 'home' },
      label: t.accounts.overview.addAsset,
      description: t.accounts.overview.addAssetDescription,
      onPress: () => router.push((isPremium ? '/asset-form' : '/premium') as Href),
    },
    {
      icon: { ios: 'percent', android: 'request_quote', web: 'request_quote' },
      label: t.accounts.overview.addLoan,
      description: t.accounts.overview.addLoanDescription,
      onPress: () => router.push((isPremium ? '/loan-form' : '/premium') as Href),
    },
    {
      icon: { ios: 'chart.line.uptrend.xyaxis', android: 'trending_up', web: 'trending_up' },
      label: t.accounts.overview.addInvestment,
      description: t.accounts.overview.addInvestmentDescription,
      onPress: () => router.push((isPremium ? '/investment-form' : '/premium') as Href),
    },
  ];

  async function openActions(account: AccountWithBalance) {
    setActionError(undefined);
    try {
      setMenu({ account, canDelete: await accountService.canPermanentlyDelete(account.id) });
    } catch (cause) {
      setActionError(toUserMessage(cause, t.accounts.errors.loadActions));
    }
  }

  function menuActions({ account, canDelete }: AccountMenu): SheetAction[] {
    const actions: SheetAction[] = [
      {
        icon: actionIcons.edit,
        label: t.common.edit,
        description: t.accounts.list.editDescription,
        onPress: () => router.push({ pathname: '/account-form', params: { id: account.id } }),
      },
    ];
    if (account.isArchived) {
      actions.push({
        icon: actionIcons.restore,
        label: t.accounts.list.restoreAccount,
        description: t.accounts.list.restoreDescription,
        onPress: () => void restoreAccount(account),
      });
    } else {
      actions.push({
        icon: actionIcons.archive,
        label: t.accounts.list.archive,
        description: t.accounts.list.archiveDescription,
        onPress: () => confirmArchive(account),
        tone: 'destructive',
      });
    }
    if (canDelete) {
      actions.push({
        icon: actionIcons.delete,
        label: t.accounts.list.deletePermanently,
        description: t.accounts.list.deleteDescription,
        onPress: () => confirmPermanentDelete(account),
        tone: 'destructive',
      });
    }
    return actions;
  }

  async function restoreAccount(account: AccountWithBalance) {
    setActionError(undefined);
    try {
      await accountService.restore(account.id);
      await reload();
    } catch (cause) {
      if (cause instanceof AccountActionError) dialog.notice({ title: t.accounts.errors.restoreTitle, message: cause.message });
      else setActionError(toUserMessage(cause, t.accounts.errors.restore));
    }
  }

  function confirmPermanentDelete(account: AccountWithBalance) {
    dialog.confirm({
      title: t.accounts.list.deleteTitle,
      message: t.accounts.list.deleteMessage(account.name),
      confirmLabel: t.accounts.list.deletePermanently,
      tone: 'destructive',
      onConfirm: () => void deletePermanently(account),
    });
  }

  async function deletePermanently(account: AccountWithBalance) {
    setActionError(undefined);
    try {
      await accountService.permanentlyDelete(account.id);
      await reload();
    } catch (cause) {
      if (cause instanceof AccountActionError) dialog.notice({ title: t.accounts.errors.deleteTitle, message: cause.message });
      else setActionError(toUserMessage(cause, t.accounts.errors.delete));
    }
  }

  function confirmArchive(account: AccountWithBalance) {
    dialog.confirm({
      title: t.accounts.list.archiveTitle,
      message: t.accounts.list.archiveMessage(account.name),
      confirmLabel: t.accounts.list.archive,
      tone: 'destructive',
      onConfirm: () => void accountService.archive(account.id).then(reload),
    });
  }

  function retry() {
    void reload();
    void reloadAssets();
  }

  return (
    <ScreenContainer contentStyle={styles.content} {...pullToRefresh}>
      <PrimaryScreenHeader onAdd={{ accessibilityLabel: t.accounts.overview.addAccessibility, onPress: () => setAddMenuOpen(true) }} title={t.common.tabs.accounts} />

      {actionError ? (
        <Text accessibilityLiveRegion="assertive" style={[styles.actionError, { color: theme.destructive }]}>
          {actionError}
        </Text>
      ) : null}

      {ready ? (
        <NetWorthSummary
          amount={headline.totalBaseMinor === null ? '' : formatMoneyNumber(headline.totalBaseMinor, headline.baseCurrency)}
          currency={headline.baseCurrency}
          estimated={headline.includesForeign && !headline.incomplete}
          financial={netWorth.hasAssetsOrLoans
            ? { amount: netWorth.financial.totalBaseMinor === null ? null : formatMoneyNumber(netWorth.financial.totalBaseMinor, netWorth.financial.baseCurrency) }
            : undefined}
          incomplete={headline.incomplete}
          missingCurrencies={headline.missingCurrencies}
        />
      ) : null}

      {isLoading ? <View style={styles.accounts}><LoadingAccountCard /><LoadingAccountCard /></View> : null}
      {!isLoading && loadError ? <AccountsErrorState message={loadError} onRetry={retry} /> : null}
      {ready && !hasAnything ? <EmptyAccountsState onCreate={() => router.push('/account-form')} /> : null}

      {ready && groups.banks.length > 0 ? (
        <AccountSection
          incompleteLabel={t.accounts.list.summaryIncomplete}
          summary={{ label: t.accounts.list.summaryTotal, value: money(banksTotal.totalBaseMinor) }}
          title={t.accounts.list.sectionBanks}>
          {groups.banks.map((account) => <AccountCard account={account} key={account.id} rates={rates} onActions={(selected) => void openActions(selected)} />)}
        </AccountSection>
      ) : null}

      {ready && groups.creditCards.length > 0 ? (
        <AccountSection
          incompleteLabel={t.accounts.list.summaryIncomplete}
          summary={cardsSummary()}
          title={t.accounts.list.sectionCreditCards}>
          {groups.creditCards.map((account) => <AccountCard account={account} key={account.id} rates={rates} onActions={(selected) => void openActions(selected)} onOpen={openCard} />)}
        </AccountSection>
      ) : null}

      {ready && activeInvestments.length > 0 ? (
        <AccountSection
          action={{ label: t.accounts.list.viewAll, accessibilityLabel: t.accounts.list.viewAllInvestments, onPress: () => router.push('/investments') }}
          incompleteLabel={t.accounts.list.summaryIncomplete}
          summary={{ label: t.accounts.list.summaryValue, value: money(investmentsTotal) }}
          title={t.accounts.list.investments}>
          {activeInvestments.map((view) => (
            <InvestmentCard
              key={view.account.id}
              view={view}
              onPress={() => router.push({ pathname: '/investments/[id]', params: { id: view.account.id } })}
            />
          ))}
        </AccountSection>
      ) : null}

      {ready && activeAssets.length > 0 ? (
        <AccountSection
          incompleteLabel={t.accounts.list.summaryIncomplete}
          summary={{ label: t.accounts.list.summaryValue, value: money(netWorth.assets.totalBaseMinor) }}
          title={t.accounts.overview.sectionAssets}>
          {activeAssets.map((view) => (
            <AssetCard
              key={view.asset.id}
              onOpen={() => openAsset(view.asset.id)}
              onOpenLoan={openLoan}
              rates={rates}
              view={view}
            />
          ))}
        </AccountSection>
      ) : null}

      {ready && activeStandaloneLoans.length > 0 ? (
        <AccountSection
          incompleteLabel={t.accounts.list.summaryIncomplete}
          summary={loansSummary()}
          title={t.accounts.overview.sectionLoans}>
          {activeStandaloneLoans.map((loan) => (
            <LoanOverviewCard key={loan.account.id} loan={loan} onOpen={() => openLoan(loan)} rates={rates} />
          ))}
        </AccountSection>
      ) : null}

      {ready && archivedCount > 0 ? (
        <Pressable
          accessibilityLabel={showArchived ? t.accounts.list.hideArchivedAccounts : t.accounts.list.showArchivedAccounts}
          accessibilityRole="button"
          onPress={() => setShowArchived((value) => !value)}
          style={[styles.filter, { backgroundColor: showArchived ? theme.tintPrimary : theme.elevatedSurface }]}>
          <Text style={[styles.filterText, { color: showArchived ? theme.primaryAction : theme.secondaryText }]}>{showArchived ? t.accounts.list.hideArchived : t.accounts.list.archivedCount(archivedCount)}</Text>
        </Pressable>
      ) : null}

      {ready && showArchived && archivedCount > 0 ? (
        <View style={styles.archivedSection}>
          <Text style={[styles.sectionTitle, { color: theme.primaryText }]}>{t.accounts.list.archivedAccounts}</Text>
          <View accessibilityLabel={t.accounts.list.archivedAccounts} style={styles.accounts}>
            {archivedAccounts.map((account) => <AccountCard account={account} key={account.id} rates={rates} onActions={(selected) => void openActions(selected)} onOpen={account.type === 'credit_card' ? openCard : undefined} />)}
            {archivedAssets.map((view) => (
              // A sold asset shows only its last value; its loans, if still owed, are listed as loans.
              <AssetCard
                key={view.asset.id}
                onOpen={() => openAsset(view.asset.id)}
                onOpenLoan={openLoan}
                rates={rates}
                view={{ ...view, loans: [] }}
              />
            ))}
            {archivedStandaloneLoans.map((loan) => (
              <LoanOverviewCard key={loan.account.id} loan={loan} onOpen={() => openLoan(loan)} rates={rates} />
            ))}
          </View>
        </View>
      ) : null}

      <ActionSheet
        actions={addActions}
        description={t.accounts.overview.addDescription}
        onClose={() => setAddMenuOpen(false)}
        title={t.accounts.overview.addTitle}
        visible={addMenuOpen}
      />
      <ActionSheet
        actions={menu ? menuActions(menu) : []}
        description={menu?.account.isArchived ? t.accounts.list.archivedMenuDescription : t.accounts.list.menuDescription}
        onClose={() => setMenu(null)}
        title={menu?.account.name ?? ''}
        visible={menu !== null}
      />
      <DialogHost dialog={dialog} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md },
  actionError: { ...typography.caption },
  sectionTitle: { ...typography.sectionTitle, fontSize: 15, lineHeight: 20 },
  filter: { alignSelf: 'flex-start', alignItems: 'center', borderRadius: borderRadii.full, justifyContent: 'center', minHeight: 34, paddingHorizontal: spacing.sm + spacing.xs },
  filterText: { ...typography.label },
  accounts: { gap: spacing.sm + spacing.xs },
  archivedSection: { gap: spacing.sm + spacing.xs },
});
