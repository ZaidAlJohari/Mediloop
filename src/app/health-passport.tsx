import { useDataUserId } from '@/features/auth/auth-provider';
import { PassportScreen } from '@/features/passport/passport-screen';

export default function HealthPassportRoute() {
  const userId = useDataUserId();
  return userId ? <PassportScreen key={userId} userId={userId} /> : null;
}
