import { useLocalSearchParams } from 'expo-router';

import { LoanForm } from '@/features/loans/components/loan-form';

export default function LoanFormRoute() {
  const { id, assetId } = useLocalSearchParams<{ id?: string; assetId?: string }>();
  return <LoanForm accountId={id} assetId={assetId} />;
}
