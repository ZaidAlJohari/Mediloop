import { ProfileEditor } from '@/components/profile/profile-editor';
import { useDataUserId } from '@/features/auth/auth-provider';

export default function ProfileScreen() {
  const userId = useDataUserId();
  // Remount all form/request state when identity changes so one account's draft
  // can never appear in another account's editor.
  return userId ? <ProfileEditor key={userId} /> : null;
}
