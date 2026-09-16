import { useLocalSearchParams } from 'expo-router';

import { LoanPaymentScreen } from '@/features/loans/components/loan-payment-screen';

export default function LoanPaymentScreenRoute() {
  const { id, mode } = useLocalSearchParams<{ id: string; mode?: string }>();
  return <LoanPaymentScreen accountId={id} mode={mode} />;
}
