import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/button';
import { DateField } from '@/components/date-field';
import { FixedFooter } from '@/components/fixed-footer';
import { Overline } from '@/components/overline';
import { ScreenHeader } from '@/components/screen-header';
import { borderRadii, borderWidths, fonts, spacing, typography } from '@/constants/theme';
import { toUserMessage } from '@/errors/user-error';
import { currencyName, formatMoneyEntry, formatMoneyWithSymbol, getCurrency, parseMoney, sanitizeMoneyEntry } from '@/features/currency/currency';
import { bogotaToday, formatTransactionDate } from '@/features/transactions/transaction-date';
import { useAppTheme } from '@/hooks/use-app-theme';
import { useMessages } from '@/i18n/use-messages';
import { assetService, isAssetValidationError } from '../assets';
import type { AssetValidationErrors } from '../asset.types';
import { useAssetDetails } from '../use-assets';

export function AssetValuationForm({ assetId }: { assetId: string }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useAppTheme();
  const t = useMessages();
  const { view, loading, error } = useAssetDetails(assetId);

  const [value, setValue] = useState('');
  const [valuationDate, setValuationDate] = useState(bogotaToday);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<AssetValidationErrors>({});
  const [generalError, setGeneralError] = useState<string>();
  const [saving, setSaving] = useState(false);

  if (loading && !view) {
    return (
      <View accessibilityLabel={t.assets.details.loading} style={[styles.center, { backgroundColor: theme.appBackground }]}>
        <ActivityIndicator color={theme.primaryAction} />
      </View>
    );
  }

  if (error || !view) {
    return (
      <View style={[styles.center, { backgroundColor: theme.appBackground, padding: spacing.lg }]}>
        <Text style={[styles.title, { color: theme.primaryText }]}>{t.assets.valuationForm.loadError}</Text>
        <Text style={[styles.caption, { color: theme.secondaryText }]}>{error ?? t.assets.errors.notFound}</Text>
        <Button label={t.assets.valuationForm.goBack} onPress={() => router.back()} variant="primary" />
      </View>
    );
  }

  const { asset, latestValuation } = view;
  const currency = asset.currency;
  const fractional = getCurrency(currency).fractionDigits > 0;

  async function save() {
    setErrors({});
    setGeneralError(undefined);
    const parsed = parseMoney(value.trim(), currency);
    if (!parsed.ok) {
      setErrors({ value: t.assets.valuationForm.invalidAmount });
      return;
    }
    setSaving(true);
    try {
      await assetService.recordValuation({
        assetId,
        valueMinor: parsed.minor,
        valuationDate,
        note: note.trim() ? note.trim() : null,
      });
      router.back();
    } catch (cause) {
      if (isAssetValidationError(cause)) setErrors(cause.fields);
      else setGeneralError(toUserMessage(cause, t.assets.valuationForm.saveError));
    } finally {
      setSaving(false);
    }
  }

  const inputStyle = (invalid: boolean) => [
    styles.input,
    { backgroundColor: theme.surface, borderColor: invalid ? theme.destructive : theme.hairline, color: theme.primaryText },
  ];

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={[styles.flex, { backgroundColor: theme.appBackground, paddingTop: insets.top }]}>
      <ScreenHeader
        leading="close"
        leadingAccessibilityLabel={t.assets.valuationForm.close}
        subtitle={asset.name}
        title={t.assets.valuationForm.title}
      />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={[styles.caption, { color: theme.secondaryText }]}>{t.assets.valuationForm.explanation}</Text>
        {generalError ? (
          <Text accessibilityLiveRegion="assertive" style={[styles.caption, { color: theme.destructive }]}>{generalError}</Text>
        ) : null}

        <View style={styles.field}>
          <Overline color={theme.mutedText}>{t.assets.valuationForm.value(currency)}</Overline>
          <TextInput
            accessibilityLabel={t.assets.valuationForm.valueAccessibility(currencyName(currency))}
            autoFocus
            keyboardType={fractional ? 'decimal-pad' : 'number-pad'}
            onChangeText={(text) => { setValue(sanitizeMoneyEntry(text, currency)); setErrors((current) => ({ ...current, value: undefined })); }}
            placeholder={fractional ? '0.00' : '0'}
            placeholderTextColor={theme.mutedText}
            style={[styles.moneyInput, inputStyle(Boolean(errors.value))]}
            value={formatMoneyEntry(value, currency)}
          />
          {latestValuation ? (
            <Text style={[styles.caption, { color: theme.mutedText }]}>
              {t.assets.valuationForm.previous(formatMoneyWithSymbol(latestValuation.valueMinor, currency), formatTransactionDate(latestValuation.valuationDate))}
            </Text>
          ) : null}
          {errors.value ? <Text accessibilityLiveRegion="polite" style={[styles.caption, { color: theme.destructive }]}>{errors.value}</Text> : null}
        </View>

        <DateField
          error={errors.valuationDate}
          label={t.assets.valuationForm.date}
          maxDate={bogotaToday()}
          onChange={(next) => { setValuationDate(next); setErrors((current) => ({ ...current, valuationDate: undefined })); }}
          value={valuationDate}
        />

        <View style={styles.field}>
          <Overline color={theme.mutedText}>{t.assets.valuationForm.noteOptional}</Overline>
          <TextInput
            accessibilityLabel={t.assets.valuationForm.noteOptional}
            maxLength={200}
            multiline
            onChangeText={(text) => { setNote(text); setErrors((current) => ({ ...current, note: undefined })); }}
            placeholder={t.assets.valuationForm.notePlaceholder}
            placeholderTextColor={theme.mutedText}
            style={[styles.multiline, inputStyle(Boolean(errors.note))]}
            value={note}
          />
          {errors.note ? <Text accessibilityLiveRegion="polite" style={[styles.caption, { color: theme.destructive }]}>{errors.note}</Text> : null}
        </View>
      </ScrollView>

      <FixedFooter bottomInset={insets.bottom}>
        <Button busy={saving} fullWidth label={t.assets.valuationForm.save} onPress={() => void save()} size="lg" variant="primary" />
      </FixedFooter>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', flex: 1, gap: spacing.md, justifyContent: 'center' },
  title: { ...typography.sectionTitle, textAlign: 'center' },
  content: { gap: spacing.lg, padding: spacing.md, paddingBottom: spacing.xl },
  field: { gap: spacing.sm },
  input: { ...typography.body, borderRadius: borderRadii.md, borderWidth: borderWidths.thin, minHeight: 56, paddingHorizontal: spacing.md },
  moneyInput: { fontFamily: fonts.mono.medium },
  multiline: { minHeight: 96, paddingTop: spacing.md, textAlignVertical: 'top' },
  caption: { ...typography.caption },
});
