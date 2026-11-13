import { NearbyContent } from '@/features/nearby/nearby-screen';
import { useDataUserId } from '@/features/auth/auth-provider';

export default function NearbyScreen() {
  const userId = useDataUserId();
  return userId ? <NearbyContent key={userId} /> : null;
}
