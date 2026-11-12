import { useAuth } from '@/features/auth/auth-provider';
import { CareCircleScreen } from '@/features/care/care-screen';

export default function CareCircleRoute() {
  const { session } = useAuth();
  return session ? <CareCircleScreen key={session.user.id} /> : null;
}
