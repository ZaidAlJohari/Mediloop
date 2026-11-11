import { HomeDashboard } from '@/components/home/home-dashboard';
import { useAuth } from '@/features/auth/auth-provider';

export default function HomeScreen() {
  const { session } = useAuth();
  return session ? <HomeDashboard key={session.user.id} userId={session.user.id} /> : null;
}
