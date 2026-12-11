import type { premium as en } from '../en/premium';

export const premium: typeof en = {
  title: 'Premium',
  badge: 'Premium',
  badgeAccessibilityLabel: 'Recurso Premium',
  intro: 'O Money Control é gratuito. O Premium acrescenta o necessário para acompanhar todo o seu patrimônio e automatizar o que se repete.',
  freeTitle: 'Sempre gratuito',
  freeBody: 'Contas, receitas, despesas, transferências, cartões de crédito, categorias, orçamentos, este mês e o anterior nos relatórios, backup e restauração, e o bloqueio do app. Seus dados são seus: fazer backup nunca expira.',
  includedTitle: 'O que o Premium acrescenta',
  features: {
    investments: {
      label: 'Investimentos',
      description: 'Contas de investimento, avaliações e retorno estimado.',
    },
    assetsAndLoans: {
      label: 'Bens e empréstimos',
      description: 'Imóveis, veículos e dívidas dentro do seu patrimônio líquido.',
    },
    recurringTransactions: {
      label: 'Transações recorrentes sem limite',
      description: 'O plano gratuito mantém 5 regras ativas.',
    },
    recurringBudgets: {
      label: 'Orçamentos recorrentes sem limite',
      description: 'O plano gratuito mantém 5 orçamentos recorrentes ativos.',
    },
    csvExport: {
      label: 'Exportar em CSV',
      description: 'Arquivos de planilha com transações, contas, orçamentos e relatórios.',
    },
    extraCurrencies: {
      label: 'Mais moedas',
      description: 'O plano gratuito usa sua moeda principal e mais uma.',
    },
    reportHistory: {
      label: 'Relatórios mais longos',
      description: 'Três meses, seis meses, o ano e períodos personalizados.',
    },
  },
  locked: {
    investments: 'Os investimentos fazem parte do Premium.',
    assetsAndLoans: 'Bens e empréstimos fazem parte do Premium.',
    recurringTransactions: 'Ter mais transações recorrentes ativas faz parte do Premium.',
    recurringBudgets: 'Ter mais orçamentos recorrentes ativos faz parte do Premium.',
    csvExport: 'Exportar em CSV faz parte do Premium.',
    extraCurrencies: 'Usar mais moedas faz parte do Premium.',
    reportHistory: 'Períodos mais longos nos relatórios fazem parte do Premium.',
  },
  limits: {
    recurringTransactions: (limit: number) =>
      `O plano gratuito mantém ${limit} regras recorrentes ativas. Pause uma para abrir espaço ou assine o Premium.`,
    recurringBudgets: (limit: number) =>
      `O plano gratuito mantém ${limit} orçamentos recorrentes ativos. Pause um para abrir espaço ou assine o Premium.`,
    extraCurrencies: (limit: number) =>
      `O plano gratuito usa sua moeda principal e mais ${limit}. As contas que você já tem continuam funcionando.`,
    pausedByLimit: 'Pausado — fora do plano gratuito',
  },
  endsTitle: 'Se o Premium terminar',
  endsBody: 'Nada é apagado nem escondido. O que você criou continua visível e continua contando nos seus saldos e no seu patrimônio; só para o que passa dos limites do plano gratuito.',
  status: {
    lifetime: 'Premium — vitalício',
    annual: 'Premium — ativo',
    activeUntil: (date: string) => `Ativo até ${date}`,
    free: 'Você está no plano gratuito',
    overridden: 'Esta versão de teste tem o Premium ativado.',
  },
  purchaseUnavailable: 'As compras abrem quando o app for publicado no Google Play.',
  seePremium: 'Ver o Premium',
};
