import { HealthScreenContent } from '@/components/health/health-screen';
import { useDataUserId } from '@/features/auth/auth-provider';

export default function HealthScreen() {
  const userId = useDataUserId();
  return userId ? <HealthScreenContent key={userId} userId={userId} /> : null;
}
