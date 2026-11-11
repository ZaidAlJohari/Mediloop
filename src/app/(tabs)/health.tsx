import { HealthScreenContent } from '@/components/health/health-screen';
import { useAuth } from '@/features/auth/auth-provider';

export default function HealthScreen() {
  const { session } = useAuth();
  return session ? <HealthScreenContent key={session.user.id} userId={session.user.id} /> : null;
}
