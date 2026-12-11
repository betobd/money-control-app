export const premium = {
  title: 'Premium',
  badge: 'Premium',
  badgeAccessibilityLabel: 'Premium feature',
  intro: 'Money Control is free. Premium adds what it takes to follow a whole net worth and to automate what repeats.',
  freeTitle: 'Always free',
  freeBody: 'Accounts, income, expenses, transfers, credit cards, categories, budgets, this month and last month in reports, backup and restore, and App Lock. Your data is yours: backing it up never expires.',
  includedTitle: 'What Premium adds',
  features: {
    investments: {
      label: 'Investments',
      description: 'Investment accounts, valuations and estimated returns.',
    },
    assetsAndLoans: {
      label: 'Assets and loans',
      description: 'Property, vehicles and debts inside your total net worth.',
    },
    recurringTransactions: {
      label: 'Unlimited recurring transactions',
      description: 'The free plan keeps 5 active rules.',
    },
    recurringBudgets: {
      label: 'Unlimited recurring budgets',
      description: 'The free plan keeps 5 active recurring budgets.',
    },
    csvExport: {
      label: 'CSV export',
      description: 'Spreadsheet files for transactions, accounts, budgets and reports.',
    },
    extraCurrencies: {
      label: 'More currencies',
      description: 'The free plan uses your main currency plus one more.',
    },
    reportHistory: {
      label: 'Longer reports',
      description: 'Three months, six months, a year and custom ranges.',
    },
  },
  /** The message a refused action carries. Kept short: it is shown in context. */
  locked: {
    investments: 'Investments are part of Premium.',
    assetsAndLoans: 'Assets and loans are part of Premium.',
    recurringTransactions: 'More active recurring transactions are part of Premium.',
    recurringBudgets: 'More active recurring budgets are part of Premium.',
    csvExport: 'CSV export is part of Premium.',
    extraCurrencies: 'More currencies are part of Premium.',
    reportHistory: 'Longer report periods are part of Premium.',
  },
  limits: {
    recurringTransactions: (limit: number) =>
      `The free plan keeps ${limit} active recurring rules. Pause one to make room, or get Premium.`,
    recurringBudgets: (limit: number) =>
      `The free plan keeps ${limit} active recurring budgets. Pause one to make room, or get Premium.`,
    extraCurrencies: (limit: number) =>
      `The free plan uses your main currency plus ${limit} more. Accounts you already have keep working.`,
    pausedByLimit: 'Paused — beyond the free plan',
  },
  endsTitle: 'If Premium ends',
  endsBody: 'Nothing is deleted or hidden. What you created stays visible and keeps counting in your balances and net worth; only going beyond the free limits stops.',
  status: {
    lifetime: 'Premium — lifetime',
    annual: 'Premium — active',
    activeUntil: (date: string) => `Active until ${date}`,
    free: 'You are on the free plan',
    overridden: 'This test build unlocks Premium.',
  },
  purchaseUnavailable: 'Purchases open once the app is published on Google Play.',
  seePremium: 'See Premium',
};
