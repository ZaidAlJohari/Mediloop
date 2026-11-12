import { useLocalSearchParams } from 'expo-router';
import { PublicPassport } from '@/features/passport/public-passport';

// Public share page: reachable signed in or out (not inside any Stack.Protected group).
export default function SharedPassportRoute() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  return <PublicPassport token={typeof token === 'string' ? token : ''} />;
}
