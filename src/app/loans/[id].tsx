import { useLocalSearchParams } from 'expo-router';

import { LoanDetailsScreen } from '@/features/loans/components/loan-details-screen';

export default function LoanDetailsScreenRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <LoanDetailsScreen accountId={id} />;
}
