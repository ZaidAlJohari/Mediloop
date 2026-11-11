import { useAuth } from '@/features/auth/auth-provider';
import { ConversationsScreen } from '@/features/medi-ai/conversations-screen';

export default function AIScreen() {
  const { session } = useAuth();
  return session ? <ConversationsScreen key={session.user.id} userId={session.user.id} /> : null;
}
