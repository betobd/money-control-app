import type { premium as en } from '../en/premium';

export const premium: typeof en = {
  title: 'Premium',
  badge: 'Premium',
  badgeAccessibilityLabel: 'Función Premium',
  intro: 'Money Control es gratis. Premium agrega lo necesario para seguir todo tu patrimonio y automatizar lo que se repite.',
  freeTitle: 'Siempre gratis',
  freeBody: 'Cuentas, ingresos, gastos, transferencias, tarjetas de crédito, categorías, presupuestos, este mes y el anterior en los informes, copia de seguridad y restauración, y el bloqueo de la app. Tus datos son tuyos: respaldarlos nunca vence.',
  includedTitle: 'Qué agrega Premium',
  features: {
    investments: {
      label: 'Inversiones',
      description: 'Cuentas de inversión, valoraciones y rendimiento estimado.',
    },
    assetsAndLoans: {
      label: 'Activos y préstamos',
      description: 'Propiedades, vehículos y deudas dentro de tu patrimonio neto.',
    },
    recurringTransactions: {
      label: 'Movimientos recurrentes sin límite',
      description: 'El plan gratis mantiene 5 reglas activas.',
    },
    recurringBudgets: {
      label: 'Presupuestos recurrentes sin límite',
      description: 'El plan gratis mantiene 5 presupuestos recurrentes activos.',
    },
    csvExport: {
      label: 'Exportar a CSV',
      description: 'Archivos para hoja de cálculo con movimientos, cuentas, presupuestos e informes.',
    },
    extraCurrencies: {
      label: 'Más monedas',
      description: 'El plan gratis usa tu moneda principal y una más.',
    },
    reportHistory: {
      label: 'Informes más largos',
      description: 'Tres meses, seis meses, el año y rangos personalizados.',
    },
  },
  locked: {
    investments: 'Las inversiones son parte de Premium.',
    assetsAndLoans: 'Los activos y préstamos son parte de Premium.',
    recurringTransactions: 'Tener más movimientos recurrentes activos es parte de Premium.',
    recurringBudgets: 'Tener más presupuestos recurrentes activos es parte de Premium.',
    csvExport: 'Exportar a CSV es parte de Premium.',
    extraCurrencies: 'Usar más monedas es parte de Premium.',
    reportHistory: 'Los periodos más largos en los informes son parte de Premium.',
  },
  limits: {
    recurringTransactions: (limit: number) =>
      `El plan gratis mantiene ${limit} reglas recurrentes activas. Pausa una para hacer espacio, o pasa a Premium.`,
    recurringBudgets: (limit: number) =>
      `El plan gratis mantiene ${limit} presupuestos recurrentes activos. Pausa uno para hacer espacio, o pasa a Premium.`,
    extraCurrencies: (limit: number) =>
      `El plan gratis usa tu moneda principal y ${limit} más. Las cuentas que ya tienes siguen funcionando.`,
    pausedByLimit: 'En pausa — fuera del plan gratis',
  },
  endsTitle: 'Si Premium termina',
  endsBody: 'No se borra ni se oculta nada. Lo que creaste sigue visible y sigue contando en tus saldos y en tu patrimonio; solo se detiene lo que pasa de los límites del plan gratis.',
  status: {
    lifetime: 'Premium — de por vida',
    annual: 'Premium — activo',
    activeUntil: (date: string) => `Activo hasta el ${date}`,
    free: 'Estás en el plan gratis',
    overridden: 'Esta versión de prueba tiene Premium activado.',
  },
  purchaseUnavailable: 'Las compras se abren cuando la app esté publicada en Google Play.',
  seePremium: 'Ver Premium',
};
