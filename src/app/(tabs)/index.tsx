import { HomeDashboard } from '@/components/home/home-dashboard';
import { useDataUserId } from '@/features/auth/auth-provider';

export default function HomeScreen() {
  const userId = useDataUserId();
  return userId ? <HomeDashboard key={userId} userId={userId} /> : null;
}
