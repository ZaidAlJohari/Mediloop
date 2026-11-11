import { ProfileEditor } from '@/components/profile/profile-editor';
import { useAuth } from '@/features/auth/auth-provider';

export default function ProfileScreen() {
  const { session } = useAuth();
  // Remount all form/request state when identity changes so one account's draft
  // can never appear in another account's editor.
  return session ? <ProfileEditor key={session.user.id} /> : null;
}
