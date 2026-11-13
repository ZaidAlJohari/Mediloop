import { useAuth } from '@/features/auth/auth-provider';
import { GuestLocked } from '@/features/auth/guest-ui';
import { FEATURE_ICONS } from '@/design/ux-model';
import { tr } from '@/i18n';
import { CareCircleScreen } from '@/features/care/care-screen';

export default function CareCircleRoute() {
  const { session, guest } = useAuth();
  if (guest) return <GuestLocked title={tr('Care Circle')} icon={FEATURE_ICONS.careCircle} detail={tr('Care Circle connects you with family or carers you choose. It needs an account so every invitation and permission is tied to a real person.')} />;
  return session ? <CareCircleScreen key={session.user.id} /> : null;
}
