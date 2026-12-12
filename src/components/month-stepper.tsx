import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { borderRadii, fonts, spacing, typography } from '@/constants/theme';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useMessages } from '@/i18n/use-messages';

type MonthStepperProps = {
  /** What sits between the arrows, already formatted by the caller. */
  label: string;
  /** The month spoken in full, e.g. "December 2026". */
  accessibilityLabel: string;
  onPrevious: () => void;
  onNext: () => void;
  previousHint?: string;
  nextHint?: string;
  /**
   * `compact` fits the header accessory slot; `default` stands on its own above a
   * list. Only the metrics differ — both are the same control.
   */
  size?: 'compact' | 'default';
};

/**
 * Steps one month back or forward.
 *
 * Home and Budgets each had their own: different heights, different arrow sizes,
 * one in mono and one in Manrope, and arrows of 26×32 with no `hitSlop`, which is
 * well under the 44pt target. They are the same control doing the same job, so
 * there is one of them now (see docs/design-system.md).
 */
export function MonthStepper({
  label,
  accessibilityLabel,
  onPrevious,
  onNext,
  previousHint,
  nextHint,
  size = 'default',
}: MonthStepperProps) {
  const theme = useAppTheme();
  const t = useMessages();
  const compact = size === 'compact';
  const metrics = compact ? compactMetrics : defaultMetrics;

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      style={[styles.pill, metrics.pill, { backgroundColor: theme.elevatedSurface }]}>
      <Pressable
        accessibilityHint={previousHint}
        accessibilityLabel={t.common.date.previousMonth}
        accessibilityRole="button"
        hitSlop={spacing.sm}
        onPress={onPrevious}
        style={metrics.arrow}>
        <SymbolView
          name={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }}
          size={metrics.icon}
          tintColor={theme.secondaryText}
        />
      </Pressable>
      <Text accessibilityLiveRegion="polite" style={[metrics.label, { color: theme.primaryText }]}>
        {label}
      </Text>
      <Pressable
        accessibilityHint={nextHint}
        accessibilityLabel={t.common.date.nextMonth}
        accessibilityRole="button"
        hitSlop={spacing.sm}
        onPress={onNext}
        style={metrics.arrow}>
        <SymbolView
          name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
          size={metrics.icon}
          tintColor={theme.secondaryText}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignItems: 'center',
    borderRadius: borderRadii.full,
    flexDirection: 'row',
  },
  compactPill: { height: 32, paddingHorizontal: spacing.xs },
  compactArrow: { alignItems: 'center', height: 32, justifyContent: 'center', width: 26 },
  compactLabel: {
    fontFamily: fonts.mono.bold,
    fontSize: 12,
    lineHeight: 16,
    minWidth: 62,
    textAlign: 'center',
  },
  defaultPill: { alignSelf: 'center', minHeight: 40 },
  defaultArrow: { alignItems: 'center', height: 40, justifyContent: 'center', width: 40 },
  defaultLabel: {
    ...typography.sectionTitle,
    fontSize: 14,
    lineHeight: 19,
    minWidth: 128,
    textAlign: 'center',
  },
});

const compactMetrics = {
  pill: styles.compactPill,
  arrow: styles.compactArrow,
  label: styles.compactLabel,
  icon: 16,
} as const;

const defaultMetrics = {
  pill: styles.defaultPill,
  arrow: styles.defaultArrow,
  label: styles.defaultLabel,
  icon: 18,
} as const;
