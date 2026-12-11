import type { premium as en } from '../en/premium';

export const premium: typeof en = {
  title: 'Premium',
  badge: 'Premium',
  badgeAccessibilityLabel: 'Premium-Funktion',
  intro: 'Money Control ist kostenlos. Premium ergänzt, was du brauchst, um dein ganzes Nettovermögen zu verfolgen und Wiederkehrendes zu automatisieren.',
  freeTitle: 'Immer kostenlos',
  freeBody: 'Konten, Einnahmen, Ausgaben, Umbuchungen, Kreditkarten, Kategorien, Budgets, dieser und letzter Monat in den Berichten, Backup und Wiederherstellen sowie die App-Sperre. Deine Daten gehören dir: ein Backup läuft nie ab.',
  includedTitle: 'Das bringt Premium',
  features: {
    investments: {
      label: 'Geldanlagen',
      description: 'Anlagekonten, Bewertungen und geschätzte Rendite.',
    },
    assetsAndLoans: {
      label: 'Vermögen und Kredite',
      description: 'Immobilien, Fahrzeuge und Schulden in deinem Nettovermögen.',
    },
    recurringTransactions: {
      label: 'Wiederkehrende Buchungen ohne Limit',
      description: 'Kostenlos bleiben 5 aktive Regeln.',
    },
    recurringBudgets: {
      label: 'Wiederkehrende Budgets ohne Limit',
      description: 'Kostenlos bleiben 5 aktive wiederkehrende Budgets.',
    },
    csvExport: {
      label: 'CSV-Export',
      description: 'Tabellendateien für Buchungen, Konten, Budgets und Berichte.',
    },
    extraCurrencies: {
      label: 'Mehr Währungen',
      description: 'Kostenlos nutzt du deine Hauptwährung und eine weitere.',
    },
    reportHistory: {
      label: 'Längere Berichte',
      description: 'Drei Monate, sechs Monate, das Jahr und eigene Zeiträume.',
    },
  },
  locked: {
    investments: 'Geldanlagen gehören zu Premium.',
    assetsAndLoans: 'Vermögen und Kredite gehören zu Premium.',
    recurringTransactions: 'Mehr aktive wiederkehrende Buchungen gehören zu Premium.',
    recurringBudgets: 'Mehr aktive wiederkehrende Budgets gehören zu Premium.',
    csvExport: 'Der CSV-Export gehört zu Premium.',
    extraCurrencies: 'Mehr Währungen gehören zu Premium.',
    reportHistory: 'Längere Zeiträume in Berichten gehören zu Premium.',
  },
  limits: {
    recurringTransactions: (limit: number) =>
      `Kostenlos bleiben ${limit} aktive Regeln. Pausiere eine, um Platz zu schaffen, oder hol dir Premium.`,
    recurringBudgets: (limit: number) =>
      `Kostenlos bleiben ${limit} aktive wiederkehrende Budgets. Pausiere eines, um Platz zu schaffen, oder hol dir Premium.`,
    extraCurrencies: (limit: number) =>
      `Kostenlos nutzt du deine Hauptwährung und ${limit} weitere. Vorhandene Konten laufen weiter.`,
    pausedByLimit: 'Pausiert — über dem kostenlosen Limit',
  },
  endsTitle: 'Wenn Premium endet',
  endsBody: 'Nichts wird gelöscht oder versteckt. Was du angelegt hast, bleibt sichtbar und zählt weiter in Salden und Nettovermögen; es stoppt nur, was über die kostenlosen Limits hinausgeht.',
  status: {
    lifetime: 'Premium — lebenslang',
    annual: 'Premium — aktiv',
    activeUntil: (date: string) => `Aktiv bis ${date}`,
    free: 'Du nutzt die kostenlose Version',
    overridden: 'Diese Testversion schaltet Premium frei.',
  },
  purchaseUnavailable: 'Käufe gibt es, sobald die App bei Google Play veröffentlicht ist.',
  seePremium: 'Premium ansehen',
};
