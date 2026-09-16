import { useLocalSearchParams } from 'expo-router';

import { LoanStatementScreen } from '@/features/loans/components/loan-statement-screen';

export default function LoanStatementScreenRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <LoanStatementScreen accountId={id} />;
}
