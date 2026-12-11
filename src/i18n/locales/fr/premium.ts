import type { premium as en } from '../en/premium';

export const premium: typeof en = {
  title: 'Premium',
  badge: 'Premium',
  badgeAccessibilityLabel: 'Fonction Premium',
  intro: 'Money Control est gratuit. Premium ajoute de quoi suivre tout votre patrimoine et automatiser ce qui se répète.',
  freeTitle: 'Toujours gratuit',
  freeBody: 'Comptes, revenus, dépenses, virements, cartes de crédit, catégories, budgets, le mois en cours et le mois précédent dans les rapports, sauvegarde et restauration, et le verrouillage de l’app. Vos données vous appartiennent : les sauvegarder n’expire jamais.',
  includedTitle: 'Ce que Premium ajoute',
  features: {
    investments: {
      label: 'Placements',
      description: 'Comptes de placement, valorisations et rendement estimé.',
    },
    assetsAndLoans: {
      label: 'Biens et prêts',
      description: 'Biens immobiliers, véhicules et dettes dans votre patrimoine net.',
    },
    recurringTransactions: {
      label: 'Transactions récurrentes sans limite',
      description: 'La formule gratuite garde 5 règles actives.',
    },
    recurringBudgets: {
      label: 'Budgets récurrents sans limite',
      description: 'La formule gratuite garde 5 budgets récurrents actifs.',
    },
    csvExport: {
      label: 'Export CSV',
      description: 'Fichiers tableur pour transactions, comptes, budgets et rapports.',
    },
    extraCurrencies: {
      label: 'Plus de devises',
      description: 'La formule gratuite utilise votre devise principale et une autre.',
    },
    reportHistory: {
      label: 'Rapports plus longs',
      description: 'Trois mois, six mois, l’année et les périodes personnalisées.',
    },
  },
  locked: {
    investments: 'Les placements font partie de Premium.',
    assetsAndLoans: 'Les biens et les prêts font partie de Premium.',
    recurringTransactions: 'Avoir plus de transactions récurrentes actives fait partie de Premium.',
    recurringBudgets: 'Avoir plus de budgets récurrents actifs fait partie de Premium.',
    csvExport: 'L’export CSV fait partie de Premium.',
    extraCurrencies: 'Utiliser plus de devises fait partie de Premium.',
    reportHistory: 'Les périodes plus longues font partie de Premium.',
  },
  limits: {
    recurringTransactions: (limit: number) =>
      `La formule gratuite garde ${limit} règles récurrentes actives. Mettez-en une en pause pour faire de la place, ou passez à Premium.`,
    recurringBudgets: (limit: number) =>
      `La formule gratuite garde ${limit} budgets récurrents actifs. Mettez-en un en pause pour faire de la place, ou passez à Premium.`,
    extraCurrencies: (limit: number) =>
      `La formule gratuite utilise votre devise principale et ${limit} autre. Les comptes que vous avez déjà continuent de fonctionner.`,
    pausedByLimit: 'En pause — au-delà de la formule gratuite',
  },
  endsTitle: 'Si Premium s’arrête',
  endsBody: 'Rien n’est supprimé ni masqué. Ce que vous avez créé reste visible et continue de compter dans vos soldes et votre patrimoine ; seul ce qui dépasse les limites gratuites s’arrête.',
  status: {
    lifetime: 'Premium — à vie',
    annual: 'Premium — actif',
    activeUntil: (date: string) => `Actif jusqu’au ${date}`,
    free: 'Vous êtes sur la formule gratuite',
    overridden: 'Cette version de test active Premium.',
  },
  purchaseUnavailable: 'Les achats s’ouvriront à la publication de l’app sur Google Play.',
  seePremium: 'Voir Premium',
};
