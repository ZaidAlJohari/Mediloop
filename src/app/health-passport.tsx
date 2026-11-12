import { useAuth } from '@/features/auth/auth-provider';
import { PassportScreen } from '@/features/passport/passport-screen';

export default function HealthPassportRoute() {
  const { session } = useAuth();
  return session ? <PassportScreen key={session.user.id} userId={session.user.id} /> : null;
}
