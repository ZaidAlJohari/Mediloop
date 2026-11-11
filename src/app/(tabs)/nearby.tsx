import { NearbyContent } from '@/features/nearby/nearby-screen';
import { useAuth } from '@/features/auth/auth-provider';

export default function NearbyScreen() {
  const { session } = useAuth();
  return session ? <NearbyContent key={session.user.id} /> : null;
}
