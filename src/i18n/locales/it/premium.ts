import type { premium as en } from '../en/premium';

export const premium: typeof en = {
  title: 'Premium',
  badge: 'Premium',
  badgeAccessibilityLabel: 'Funzione Premium',
  intro: 'Money Control è gratis. Premium aggiunge quello che serve per seguire tutto il tuo patrimonio e automatizzare ciò che si ripete.',
  freeTitle: 'Sempre gratis',
  freeBody: 'Conti, entrate, uscite, trasferimenti, carte di credito, categorie, budget, questo mese e il precedente nei report, backup e ripristino, e il blocco app. I tuoi dati sono tuoi: il backup non scade mai.',
  includedTitle: 'Cosa aggiunge Premium',
  features: {
    investments: {
      label: 'Investimenti',
      description: 'Conti di investimento, valutazioni e rendimento stimato.',
    },
    assetsAndLoans: {
      label: 'Beni e prestiti',
      description: 'Immobili, veicoli e debiti dentro il tuo patrimonio netto.',
    },
    recurringTransactions: {
      label: 'Movimenti ricorrenti senza limite',
      description: 'Il piano gratis mantiene 5 regole attive.',
    },
    recurringBudgets: {
      label: 'Budget ricorrenti senza limite',
      description: 'Il piano gratis mantiene 5 budget ricorrenti attivi.',
    },
    csvExport: {
      label: 'Esportazione CSV',
      description: 'File per foglio di calcolo con movimenti, conti, budget e report.',
    },
    extraCurrencies: {
      label: 'Più valute',
      description: 'Il piano gratis usa la tua valuta principale e una in più.',
    },
    reportHistory: {
      label: 'Report più lunghi',
      description: 'Tre mesi, sei mesi, l’anno e periodi personalizzati.',
    },
  },
  locked: {
    investments: 'Gli investimenti fanno parte di Premium.',
    assetsAndLoans: 'Beni e prestiti fanno parte di Premium.',
    recurringTransactions: 'Avere più movimenti ricorrenti attivi fa parte di Premium.',
    recurringBudgets: 'Avere più budget ricorrenti attivi fa parte di Premium.',
    csvExport: 'L’esportazione CSV fa parte di Premium.',
    extraCurrencies: 'Usare più valute fa parte di Premium.',
    reportHistory: 'I periodi più lunghi nei report fanno parte di Premium.',
  },
  limits: {
    recurringTransactions: (limit: number) =>
      `Il piano gratis mantiene ${limit} regole ricorrenti attive. Metti in pausa una per fare spazio, oppure passa a Premium.`,
    recurringBudgets: (limit: number) =>
      `Il piano gratis mantiene ${limit} budget ricorrenti attivi. Mettine uno in pausa per fare spazio, oppure passa a Premium.`,
    extraCurrencies: (limit: number) =>
      `Il piano gratis usa la tua valuta principale e ${limit} in più. I conti che hai già continuano a funzionare.`,
    pausedByLimit: 'In pausa — oltre il piano gratis',
  },
  endsTitle: 'Se Premium finisce',
  endsBody: 'Non viene cancellato né nascosto nulla. Quello che hai creato resta visibile e continua a contare nei saldi e nel patrimonio; si ferma solo ciò che supera i limiti del piano gratis.',
  status: {
    lifetime: 'Premium — a vita',
    annual: 'Premium — attivo',
    activeUntil: (date: string) => `Attivo fino al ${date}`,
    free: 'Sei sul piano gratis',
    overridden: 'Questa versione di prova attiva Premium.',
  },
  purchaseUnavailable: 'Gli acquisti si aprono quando l’app sarà pubblicata su Google Play.',
  seePremium: 'Vedi Premium',
};
